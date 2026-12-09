import { describe, expect, it, vi } from 'vitest'
import { isMaycurNgDocument, maycurWebPageAdapter } from '../src/web/maycur-adapter/MaycurWebPageAdapter.js'
import { executePageAdapterPlan, validatePageAdapter } from '../src/web/sdk-runtime/PageAdapter.js'
import type { PageActionResult, PageElement, PageObservation } from '../src/shared/page-protocol.js'
import {
  GENERIC_ANTD_NON_MAYCUR_HTML,
  MAYCUR_NG_SKELETON_LOADING_HTML,
  MAYCUR_NG_TRAVEL_MODAL_HTML,
} from './fixtures/maycur-web/ng-travel-fixtures.js'

type MiniEl = {
  tagName: string
  classes: Set<string>
  attrs: Record<string, string>
  text: string
  parent: MiniEl | null
  children: MiniEl[]
  ownerDocument?: MiniDoc
  matches(selector: string): boolean
  closest(selector: string): MiniEl | null
  querySelector(selector: string): MiniEl | null
  querySelectorAll(selector: string): MiniEl[]
  hasAttribute(name: string): boolean
  getAttribute(name: string): string | null
  readonly textContent: string
}

type MiniDoc = {
  querySelector(selector: string): MiniEl | null
  querySelectorAll(selector: string): MiniEl[]
  defaultView: { getComputedStyle: () => { display: string; visibility: string } }
}

const matchesSingleSelector = (el: MiniEl, rawSelector: string): boolean => {
  const selector = rawSelector.trim()
  if (!selector) return false
  // Handle simple descendant selector "A B"
  const parts = selector.split(/\s+/)
  if (parts.length > 1) {
    const tail = parts[parts.length - 1]!
    if (!matchesSingleSelector(el, tail)) return false
    const prefix = parts.slice(0, -1).join(' ')
    let cur = el.parent
    while (cur) {
      if (matchesSingleSelector(cur, prefix)) return true
      cur = cur.parent
    }
    return false
  }
  let rest = selector
  const tagMatch = rest.match(/^([a-zA-Z][a-zA-Z0-9-]*)/)
  if (tagMatch) {
    if (el.tagName.toLowerCase() !== tagMatch[1]!.toLowerCase()) return false
    rest = rest.slice(tagMatch[0].length)
  }
  for (const attrMatch of rest.matchAll(/\[([^\]=^]+)(\^?=)"([^"]+)"\]/g)) {
    const [, name, op, expected] = attrMatch
    const actual = el.getAttribute(name!)
    if (op === '^=') {
      if (!actual || !actual.startsWith(expected!)) return false
    } else if (actual !== expected) {
      return false
    }
  }
  rest = rest.replace(/\[[^\]]+\]/g, '')
  for (const clsMatch of rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
    if (!el.classes.has(clsMatch[1]!)) return false
  }
  return true
}

const matchesSelectorList = (el: MiniEl, selectorList: string): boolean => (
  selectorList.split(',').some((s) => matchesSingleSelector(el, s))
)

const parseMiniHtml = (html: string): MiniDoc => {
  const root: MiniEl = makeMiniEl('root', {}, null)
  const stack: MiniEl[] = [root]
  const tokenRe = /<(\/)?([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)(\/)?>|([^<]+)/g
  for (const m of html.matchAll(tokenRe)) {
    const [, closing, tag, attrStr, selfClosing, text] = m
    const current = stack[stack.length - 1]!
    if (text !== undefined) {
      current.text += text
      continue
    }
    if (closing) {
      if (stack.length > 1) stack.pop()
      continue
    }
    const attrs: Record<string, string> = {}
    for (const am of (attrStr ?? '').matchAll(/([a-zA-Z0-9_-]+)(?:="([^"]*)")?/g)) {
      attrs[am[1]!.toLowerCase()] = am[2] ?? ''
    }
    const node = makeMiniEl(tag!, attrs, current)
    current.children.push(node)
    if (!selfClosing && tag!.toLowerCase() !== 'input') stack.push(node)
  }

  const allNodes = (node: MiniEl): MiniEl[] => {
    const result: MiniEl[] = []
    for (const child of node.children) {
      result.push(child, ...allNodes(child))
    }
    return result
  }

  const doc: MiniDoc = {
    querySelector: (sel) => allNodes(root).find((el) => matchesSelectorList(el, sel)) ?? null,
    querySelectorAll: (sel) => allNodes(root).filter((el) => matchesSelectorList(el, sel)),
    defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible' }) },
  }
  for (const node of allNodes(root)) node.ownerDocument = doc
  return doc
}

const makeMiniEl = (tagName: string, attrs: Record<string, string>, parent: MiniEl | null): MiniEl => {
  const el: MiniEl = {
    tagName: tagName.toUpperCase(),
    classes: new Set((attrs.class ?? '').split(/\s+/).filter(Boolean)),
    attrs,
    text: '',
    parent,
    children: [],
    matches: (sel) => matchesSelectorList(el, sel),
    closest: (sel) => {
      let cur: MiniEl | null = el
      while (cur) {
        if (matchesSelectorList(cur, sel)) return cur
        cur = cur.parent
      }
      return null
    },
    querySelector: (sel) => el.querySelectorAll(sel)[0] ?? null,
    querySelectorAll: (sel) => {
      const out: MiniEl[] = []
      const walk = (node: MiniEl) => {
        for (const c of node.children) {
          if (matchesSelectorList(c, sel)) out.push(c)
          walk(c)
        }
      }
      walk(el)
      return out
    },
    hasAttribute: (name) => Object.prototype.hasOwnProperty.call(el.attrs, name.toLowerCase()),
    getAttribute: (name) => el.attrs[name.toLowerCase()] ?? null,
    get textContent() {
      return `${el.text}${el.children.map((c) => c.textContent).join('')}`
    },
  }
  return el
}

const makeObservation = (pageRevision: number, elements: PageElement[]): PageObservation => ({
  page: {
    runtimeId: 'rt-1',
    documentId: 'doc-1',
    observationId: `obs-${pageRevision}`,
    pageRevision,
    url: 'https://ng.maycur.example/formrender/#/home/application/edit/null/FT1',
    title: '每刻报销',
  },
  state: 'ready',
  content: '',
  elements,
  validationErrors: [],
})

const makeHandle = (pageRevision: number, elementId: string) => ({
  documentId: 'doc-1',
  observationId: `obs-${pageRevision}`,
  pageRevision,
  elementId,
})

describe('MaycurWebPageAdapter', () => {
  it('passes manifest validation with apiVersion 1', () => {
    const validated = validatePageAdapter(maycurWebPageAdapter)
    expect(validated.adapter).toBe(maycurWebPageAdapter)
    expect(maycurWebPageAdapter.manifest).toEqual({
      id: 'maycur-ng-web',
      version: '0.1.0',
      apiVersion: 1,
    })
  })

  it('returns matched=false on generic AntD pages without Maycur NG markers', () => {
    const doc = parseMiniHtml(GENERIC_ANTD_NON_MAYCUR_HTML) as unknown as Document
    expect(isMaycurNgDocument(doc)).toBe(false)
    expect(maycurWebPageAdapter.observePage?.(doc)).toEqual({ matched: false })
  })

  it('detects Maycur NG skeleton loading state in observePage', () => {
    const doc = parseMiniHtml(MAYCUR_NG_SKELETON_LOADING_HTML) as unknown as Document
    expect(isMaycurNgDocument(doc)).toBe(true)
    expect(maycurWebPageAdapter.observePage?.(doc)).toEqual({
      matched: true,
      state: 'loading',
      activeLayer: { kind: 'main' },
    })
  })

  it('detects active modal layer and visible validation errors, and supplements date, city-pair, and AntD v3 select controls', () => {
    const doc = parseMiniHtml(MAYCUR_NG_TRAVEL_MODAL_HTML) as unknown as Document
    expect(maycurWebPageAdapter.observePage?.(doc)).toEqual({
      matched: true,
      activeLayer: { kind: 'modal', label: '新建行程（主表已保存 0 条行程）' },
      validationErrors: [{ message: '请选择费用承担部门' }],
    })

    const departure = doc.querySelector('.mkbs-city-pair-field_departure .mkbs-city-field-display-value')!
    const destination = doc.querySelector('.mkbs-city-pair-field_destination .mkbs-city-field-display-value')!
    const dateInput = doc.querySelector('input.ant-calendar-picker-input')!
    const selectBox = doc.querySelector('.ant-select-selection[role="combobox"]')!

    expect(maycurWebPageAdapter.supplement?.(departure, { role: 'generic', affordances: [] })).toMatchObject({
      accessibleName: '起止城市 - 出发地',
      role: 'combobox',
    })
    expect(maycurWebPageAdapter.supplement?.(destination, { role: 'generic', affordances: [] })).toMatchObject({
      accessibleName: '起止城市 - 目的地',
      role: 'combobox',
    })
    expect(maycurWebPageAdapter.supplement?.(dateInput, { role: 'textbox', affordances: [] })).toMatchObject({
      accessibleName: '开始时间',
      role: 'combobox',
    })
    expect(maycurWebPageAdapter.supplement?.(selectBox, { role: 'combobox', affordances: [], accessibleName: 'null往返' })).toMatchObject({
      accessibleName: '单程往返',
      role: 'combobox',
    })
  })

  it('plans a 2-step click sequence for Maycur date picker and executes through core primitives', async () => {
    const obs1 = makeObservation(1, [{
      handle: makeHandle(1, 'el-date'),
      tagName: 'input',
      role: 'combobox',
      accessibleName: '开始时间',
      state: { readOnly: true },
      availableActions: ['click', 'select'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }])
    const obs2 = makeObservation(2, [
      ...obs1.elements,
      {
        handle: makeHandle(2, 'el-day-9'),
        tagName: 'td',
        role: 'gridcell',
        accessibleName: '2026年12月9日',
        availableActions: ['click'],
        affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }],
      },
    ])

    const primitives = maycurWebPageAdapter.plan?.({
      type: 'select',
      target: obs1.elements[0]!.handle,
      value: '2026-12-09',
    }, obs1)
    expect(primitives?.length).toBeGreaterThanOrEqual(2)

    const executed: unknown[] = []
    const result = await executePageAdapterPlan(
      {
        observe: async () => obs1,
        execute: async (act): Promise<PageActionResult> => {
          executed.push(act)
          return {
            status: 'succeeded',
            message: 'ok',
            dispatch: 'sent',
            effect: 'not-applicable',
            evidence: [{ kind: 'event-dispatched' }],
            observation: executed.length === 1 ? obs2 : obs2,
          }
        },
      },
      primitives!,
      vi.fn(),
      obs1,
    )

    expect(result.handled).toBe(true)
    expect(executed).toEqual([
      { type: 'click', target: obs1.elements[0]!.handle },
      { type: 'click', target: obs2.elements[1]!.handle },
    ])
  })

  it('plans a 2-step select sequence for AntD v3 combobox and does not replay generic fallback after partial dispatch', async () => {
    const obs1 = makeObservation(1, [{
      handle: makeHandle(1, 'el-select'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '单程往返',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }])
    const obs2Missing = makeObservation(2, obs1.elements)

    const primitives = maycurWebPageAdapter.plan?.({
      type: 'select',
      target: obs1.elements[0]!.handle,
      value: '单程',
    }, obs1)
    expect(primitives?.length).toBeGreaterThanOrEqual(2)

    const genericFallback = vi.fn()
    const res = await executePageAdapterPlan(
      {
        observe: async () => obs1,
        execute: async (): Promise<PageActionResult> => ({
          status: 'succeeded',
          message: 'opened',
          dispatch: 'sent',
          effect: 'not-applicable',
          evidence: [{ kind: 'event-dispatched' }],
          observation: obs2Missing,
        }),
      },
      primitives!,
      genericFallback,
      obs1,
    )

    expect(res.handled).toBe(true)
    expect(genericFallback).not.toHaveBeenCalled()
  })

  it('clicks the visible gridcell directly when the calendar popup is already open (avoids occluded trigger click)', () => {
    const obsOpen = makeObservation(10, [
      {
        handle: makeHandle(10, 'el-end-date'),
        tagName: 'input',
        role: 'combobox',
        accessibleName: '结束时间',
        state: { readOnly: true },
        availableActions: ['click', 'select'],
        affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
      },
      {
        handle: makeHandle(10, 'el-day-9'),
        tagName: 'td',
        role: 'gridcell',
        accessibleName: '2026年12月9日',
        availableActions: ['click'],
        affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }],
      },
    ])

    const primitives = maycurWebPageAdapter.plan?.({
      type: 'select',
      target: obsOpen.elements[0]!.handle,
      value: '2026-12-09',
    }, obsOpen)
    expect(primitives).toHaveLength(1)
    expect(primitives![0]!(obsOpen)).toEqual({ type: 'click', target: obsOpen.elements[1]!.handle })
  })

  it('executes a one-shot 4-step city-pair plan ("杭州->上海") matching plain div city items with 市 suffix', async () => {
    const pairEl: PageElement = {
      handle: makeHandle(1, 'el-pair'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '起止城市（出发地->目的地）',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'select', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const depSlot: PageElement = {
      handle: makeHandle(1, 'el-dep'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '起止城市 - 出发地',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const dstSlot: PageElement = {
      handle: makeHandle(1, 'el-dst'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '起止城市 - 目的地',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const obs1 = makeObservation(1, [pairEl, depSlot, dstSlot])
    const obs2 = makeObservation(2, [
      pairEl, depSlot, dstSlot,
      {
        handle: makeHandle(2, 'el-hz'),
        tagName: 'div',
        accessibleName: '杭州市',
        availableActions: ['click'],
        affordances: [{ action: 'click', source: 'inferred', evidence: [{ kind: 'pointer-cursor' }] }],
      },
    ])
    const obs3 = makeObservation(3, [pairEl, depSlot, dstSlot])
    const obs4 = makeObservation(4, [
      pairEl, depSlot, dstSlot,
      {
        handle: makeHandle(4, 'el-sh'),
        tagName: 'div',
        accessibleName: '上海市',
        availableActions: ['click'],
        affordances: [{ action: 'click', source: 'inferred', evidence: [{ kind: 'pointer-cursor' }] }],
      },
    ])

    const primitives = maycurWebPageAdapter.plan?.({
      type: 'select',
      target: pairEl.handle,
      value: '杭州->上海',
    }, obs1)
    expect(primitives).toHaveLength(6)

    const clicked: string[] = []
    const seqObs = [obs2, obs3, obs4, obs4]
    const result = await executePageAdapterPlan(
      {
        observe: async () => obs1,
        execute: async (act): Promise<PageActionResult> => {
          clicked.push((act as { target: { elementId: string } }).target.elementId)
          return {
            status: 'succeeded',
            message: 'ok',
            dispatch: 'sent',
            effect: 'not-applicable',
            evidence: [{ kind: 'event-dispatched' }],
            observation: seqObs[clicked.length - 1]!,
          }
        },
      },
      primitives!,
      vi.fn(),
      obs1,
    )

    expect(result.handled).toBe(true)
    expect(clicked).toEqual(['el-dep', 'el-hz', 'el-dst', 'el-sh'])
  })

  it('falls back to city search input for non-hot cities ("台州->诸暨") and matches path-qualified search results', async () => {
    const pairEl: PageElement = {
      handle: makeHandle(1, 'el-pair'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '起止城市（出发地->目的地）',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'select', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const depSlot: PageElement = {
      handle: makeHandle(1, 'el-dep'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '起止城市 - 出发地',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const dstSlot: PageElement = {
      handle: makeHandle(1, 'el-dst'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '起止城市 - 目的地',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const searchInput = (rev: number): PageElement => ({
      handle: makeHandle(rev, 'el-city-search'),
      tagName: 'input',
      role: 'textbox',
      accessibleName: '中国城市名称/拼音',
      availableActions: ['input', 'click'],
      affordances: [{ action: 'input', source: 'native', evidence: [{ kind: 'native-editable' }] }],
    })
    const hotCity = (rev: number, id: string, name: string): PageElement => ({
      handle: makeHandle(rev, id),
      tagName: 'div',
      accessibleName: name,
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'inferred', evidence: [{ kind: 'pointer-cursor' }] }],
    })

    const obs1 = makeObservation(1, [pairEl, depSlot, dstSlot])
    const obs2HotOnly = makeObservation(2, [pairEl, depSlot, dstSlot, searchInput(2), hotCity(2, 'el-bj', '北京市')])
    const obs3TzResult = makeObservation(3, [pairEl, depSlot, dstSlot, searchInput(3), hotCity(3, 'el-tz', '台州市')])
    const obs4Closed = makeObservation(4, [pairEl, depSlot, dstSlot])
    const obs5HotOnly = makeObservation(5, [pairEl, depSlot, dstSlot, searchInput(5), hotCity(5, 'el-bj', '北京市')])
    const obs6ZjResult = makeObservation(6, [
      pairEl, depSlot, dstSlot, searchInput(6),
      hotCity(6, 'el-zj', '诸暨市中国大陆及港澳台/浙江/绍兴市/诸暨市'),
    ])

    const primitives = maycurWebPageAdapter.plan?.({
      type: 'select',
      target: pairEl.handle,
      value: '台州->诸暨',
    }, obs1)
    expect(primitives).toHaveLength(6)

    const actions: Array<{ type: string; id: string; value?: string }> = []
    const seqObs = [obs2HotOnly, obs3TzResult, obs4Closed, obs5HotOnly, obs6ZjResult, obs6ZjResult]
    const result = await executePageAdapterPlan(
      {
        observe: async () => obs1,
        execute: async (act): Promise<PageActionResult> => {
          actions.push({
            type: act.type,
            id: (act as { target: { elementId: string } }).target.elementId,
            ...(act.type === 'input' ? { value: act.value } : {}),
          })
          return {
            status: 'succeeded',
            message: 'ok',
            dispatch: 'sent',
            effect: 'not-applicable',
            evidence: [{ kind: 'event-dispatched' }],
            observation: seqObs[actions.length - 1]!,
          }
        },
      },
      primitives!,
      vi.fn(),
      obs1,
    )

    expect(result.handled).toBe(true)
    expect(actions).toEqual([
      { type: 'click', id: 'el-dep' },
      { type: 'input', id: 'el-city-search', value: '台州' },
      { type: 'click', id: 'el-tz' },
      { type: 'click', id: 'el-dst' },
      { type: 'input', id: 'el-city-search', value: '诸暨' },
      { type: 'click', id: 'el-zj' },
    ])
  })

  it('waits once and re-observes when non-hot city search results arrive asynchronously after debounce', async () => {
    const depSlot: PageElement = {
      handle: makeHandle(1, 'el-dep'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '起止城市 - 出发地',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const searchInput = (rev: number): PageElement => ({
      handle: makeHandle(rev, 'el-city-search'),
      tagName: 'input',
      role: 'textbox',
      accessibleName: '中国城市名称/拼音',
      availableActions: ['input', 'click'],
      affordances: [{ action: 'input', source: 'native', evidence: [{ kind: 'native-editable' }] }],
    })
    const obs1 = makeObservation(1, [depSlot])
    const obs2Open = makeObservation(2, [depSlot, searchInput(2)])
    const obs3Debouncing = makeObservation(3, [depSlot, searchInput(3)])
    const obs4Arrived = makeObservation(4, [
      depSlot,
      searchInput(4),
      {
        handle: makeHandle(4, 'el-dz'),
        tagName: 'div',
        accessibleName: '德州市',
        availableActions: ['click'],
        affordances: [{ action: 'click', source: 'inferred', evidence: [{ kind: 'pointer-cursor' }] }],
      },
    ])

    const primitives = maycurWebPageAdapter.plan?.({
      type: 'select',
      target: depSlot.handle,
      value: '德州',
    }, obs1)
    expect(primitives).toHaveLength(3)

    const actions: Array<{ type: string; id: string; value?: string }> = []
    let observeCalls = 0
    const result = await executePageAdapterPlan(
      {
        observe: async () => {
          observeCalls += 1
          return obs4Arrived
        },
        execute: async (act): Promise<PageActionResult> => {
          actions.push({
            type: act.type,
            id: (act as { target: { elementId: string } }).target.elementId,
            ...(act.type === 'input' ? { value: act.value } : {}),
          })
          return {
            status: 'succeeded',
            message: 'ok',
            dispatch: 'sent',
            effect: 'not-applicable',
            evidence: [{ kind: 'event-dispatched' }],
            observation: actions.length === 1 ? obs2Open : actions.length === 2 ? obs3Debouncing : obs4Arrived,
          }
        },
      },
      primitives!,
      vi.fn(),
      obs1,
    )

    expect(result.handled).toBe(true)
    expect(observeCalls).toBe(1)
    expect(actions).toEqual([
      { type: 'click', id: 'el-dep' },
      { type: 'input', id: 'el-city-search', value: '德州' },
      { type: 'click', id: 'el-dz' },
    ])
  })

  it('matches county-level cities ("婺源" -> "婺源县...") across up to 2 bounded re-observe polls', async () => {
    const depSlot: PageElement = {
      handle: makeHandle(1, 'el-dep'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '起止城市 - 出发地',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const searchInput = (rev: number): PageElement => ({
      handle: makeHandle(rev, 'el-city-search'),
      tagName: 'input',
      role: 'textbox',
      accessibleName: '中国城市名称/拼音',
      availableActions: ['input', 'click'],
      affordances: [{ action: 'input', source: 'native', evidence: [{ kind: 'native-editable' }] }],
    })
    const obs1 = makeObservation(1, [depSlot])
    const obs2Open = makeObservation(2, [depSlot, searchInput(2)])
    const obs3StillLoading = makeObservation(3, [depSlot, searchInput(3)])
    const obs4StillLoading = makeObservation(4, [depSlot, searchInput(4)])
    const obs5Arrived = makeObservation(5, [
      depSlot,
      searchInput(5),
      {
        handle: makeHandle(5, 'el-wy'),
        tagName: 'div',
        accessibleName: '婺源县中国大陆及港澳台/江西/上饶市/婺源县',
        availableActions: ['click'],
        affordances: [{ action: 'click', source: 'inferred', evidence: [{ kind: 'pointer-cursor' }] }],
      },
    ])

    const primitives = maycurWebPageAdapter.plan?.({
      type: 'select',
      target: depSlot.handle,
      value: '婺源',
    }, obs1)
    expect(primitives).toHaveLength(3)

    let observeCalls = 0
    const actions: string[] = []
    const result = await executePageAdapterPlan(
      {
        observe: async () => {
          observeCalls += 1
          return observeCalls === 1 ? obs4StillLoading : obs5Arrived
        },
        execute: async (act): Promise<PageActionResult> => {
          actions.push(`${act.type}:${(act as { target: { elementId: string } }).target.elementId}`)
          return {
            status: 'succeeded',
            message: 'ok',
            dispatch: 'sent',
            effect: 'not-applicable',
            evidence: [{ kind: 'event-dispatched' }],
            observation: actions.length === 1 ? obs2Open : actions.length === 2 ? obs3StillLoading : obs5Arrived,
          }
        },
      },
      primitives!,
      vi.fn(),
      obs1,
    )

    expect(result.handled).toBe(true)
    expect(observeCalls).toBe(2)
    expect(actions).toEqual(['click:el-dep', 'input:el-city-search', 'click:el-wy'])
  })

  it('surfaces saved trip count and prefilled city slot value after clicking continue-add', () => {
    const html = `
      <div id="root">
        <section class="maycur-layout">
          <div data-test="receipt-travelRouteList">
            <div class="list-title-header"><span>行程（1）</span></div>
          </div>
        </section>
        <div class="ant-modal-wrap travel-detail-wrapper" role="dialog">
          <div class="ant-modal">
            <div class="ant-modal-header"><div class="ant-modal-title">新建行程</div></div>
            <div class="ant-modal-body">
              <div class="mkbs-form-item">
                <div class="mkbs-form-item-label">起止城市</div>
                <div class="mkbs-city-pair-field">
                  <div class="mkbs-city-pair-field_departure">
                    <div class="mkbs-city-field-display-value"><span class="city-names">景德镇市</span></div>
                  </div>
                  <div class="mkbs-city-pair-field_destination">
                    <div class="mkbs-city-field-display-value"><span class="placeholder">目的地</span></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `
    const doc = parseMiniHtml(html) as unknown as Document
    expect(maycurWebPageAdapter.observePage?.(doc)).toEqual({
      matched: true,
      activeLayer: { kind: 'modal', label: '新建行程（主表已保存 1 条行程）' },
    })

    const dep = doc.querySelector('.mkbs-city-pair-field_departure .mkbs-city-field-display-value')!
    const dst = doc.querySelector('.mkbs-city-pair-field_destination .mkbs-city-field-display-value')!
    expect(maycurWebPageAdapter.supplement?.(dep, { role: 'generic', affordances: [] })).toMatchObject({
      accessibleName: '起止城市 - 出发地（当前：景德镇市）',
      role: 'combobox',
    })
    expect(maycurWebPageAdapter.supplement?.(dst, { role: 'generic', affordances: [] })).toMatchObject({
      accessibleName: '起止城市 - 目的地',
      role: 'combobox',
    })
  })

  it('labels TooltipCopy receipt number triggers as copy-only buttons', () => {
    const html = `
      <div id="root">
        <section class="maycur-layout">
          <span class="copy-popover-TooltipCopy"><span>MK26120021</span></span>
        </section>
      </div>
    `
    const doc = parseMiniHtml(html) as unknown as Document
    const copyEl = doc.querySelector('.copy-popover-TooltipCopy')!
    expect(maycurWebPageAdapter.supplement?.(copyEl, { role: 'generic', affordances: [], accessibleName: 'MK26120021' })).toMatchObject({
      accessibleName: '复制单据号 MK26120021（仅复制文本，非打开详情）',
      role: 'button',
    })
  })

  it('supplements staff, dept, entity, fee-type, transfer search, and receipt-table pickers', () => {
    const html = `
      <div id="root">
        <section class="maycur-layout">
          <div class="ant-form-item">
            <div class="ant-form-item-label"><label>承担人</label></div>
            <div class="mkbs-staff-field-select"><div class="user-info"><span>张三</span></div></div>
          </div>
          <div class="ant-form-item">
            <div class="ant-form-item-label"><label>承担部门</label></div>
            <div class="department-field-select"><div class="ant-view-input"><span class="view-field-full-name-popover">测试公司</span></div></div>
          </div>
          <div class="ant-form-item">
            <div class="ant-form-item-label"><label>公司抬头</label></div>
            <div class="mkbs-select"><div class="mkbs-select-field">示例测试公司</div></div>
          </div>
          <div class="fee-type-picker">
            <div class="mkbs-select"><input class="ant-input mkbs-select-field" placeholder="请选择费用类型" readonly type="text" /></div>
          </div>
          <button type="button" class="maycur-btn"><span>关联申请单</span></button>
          <div class="mkbs-department-picker-transfer">
            <div class="search-box"><input placeholder="输入员工姓名，按回车搜索" type="text" /></div>
          </div>
          <div class="receipt-table-receipt-table">
            <span class="receipt-table-receipt-table-search"><input placeholder="事由、提单人、单据号" type="text" /></span>
            <table>
              <tbody>
                <tr>
                  <td class="ant-table-selection-column"><label class="ant-checkbox-wrapper"><input type="checkbox" /></label></td>
                  <td>差旅申请单</td>
                  <td>MK26120021</td>
                </tr>
                <tr>
                  <td class="ant-table-selection-column"><label class="ant-checkbox-wrapper ant-checkbox-checked"><input type="checkbox" /></label></td>
                  <td>差旅申请单</td>
                  <td>MK26120022</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `
    const doc = parseMiniHtml(html) as unknown as Document

    expect(maycurWebPageAdapter.supplement?.(doc.querySelector('.mkbs-staff-field-select')!, { role: 'generic', affordances: [] })).toMatchObject({
      accessibleName: '承担人（当前：张三）',
      value: '张三',
      role: 'combobox',
    })
    expect(maycurWebPageAdapter.supplement?.(doc.querySelector('.department-field-select')!, { role: 'generic', affordances: [] })).toMatchObject({
      accessibleName: '承担部门（当前：测试公司）',
      value: '测试公司',
      role: 'combobox',
    })
    expect(maycurWebPageAdapter.supplement?.(doc.querySelector('.ant-form-item .mkbs-select')!, { role: 'generic', affordances: [] })).toMatchObject({
      accessibleName: '公司抬头（当前：示例测试公司）',
      value: '示例测试公司',
      role: 'combobox',
    })
    expect(maycurWebPageAdapter.supplement?.(doc.querySelector('.fee-type-picker input.mkbs-select-field')!, { role: 'textbox', affordances: [] })).toMatchObject({
      accessibleName: '费用类型',
      role: 'combobox',
    })
    expect(maycurWebPageAdapter.supplement?.(doc.querySelector('button.maycur-btn')!, { role: 'button', affordances: [] })).toMatchObject({
      accessibleName: '关联申请单',
      role: 'button',
      affordances: expect.arrayContaining([expect.objectContaining({ action: 'select' })]),
    })
    expect(maycurWebPageAdapter.supplement?.(doc.querySelector('.search-box input')!, { role: 'textbox', affordances: [], accessibleName: '输入员工姓名，按回车搜索' })).toMatchObject({
      role: 'textbox',
      affordances: expect.arrayContaining([expect.objectContaining({ action: 'pressKey' })]),
    })
    expect(maycurWebPageAdapter.supplement?.(doc.querySelector('.receipt-table-receipt-table-search input')!, { role: 'textbox', affordances: [] })).toMatchObject({
      accessibleName: '搜索单据（事由、提单人、单据号）',
      role: 'combobox',
    })

    const checkboxes = doc.querySelectorAll('.ant-table-selection-column .ant-checkbox-wrapper')
    expect(maycurWebPageAdapter.supplement?.(checkboxes[0]!, { role: 'generic', affordances: [] })).toMatchObject({
      role: 'checkbox',
      accessibleName: expect.stringContaining('MK26120021'),
    })
    expect(maycurWebPageAdapter.supplement?.(checkboxes[0]!, { role: 'generic', affordances: [] })?.accessibleName).toContain('未勾选')
    expect(maycurWebPageAdapter.supplement?.(checkboxes[1]!, { role: 'generic', affordances: [] })?.accessibleName).toContain('已勾选')
  })

  it('plans linked receipt picker end-to-end (open -> search -> check inner checkbox -> confirm)', async () => {
    const trigger: PageElement = {
      handle: makeHandle(1, 'el-link-btn'),
      tagName: 'button',
      role: 'button',
      accessibleName: '关联申请单',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'select', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const searchInput: PageElement = {
      handle: makeHandle(2, 'el-receipt-search'),
      tagName: 'input',
      role: 'combobox',
      accessibleName: '搜索单据（事由、提单人、单据号）',
      availableActions: ['click', 'input', 'select', 'pressKey'],
      affordances: [{ action: 'input', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const searchIcon: PageElement = {
      handle: makeHandle(2, 'el-search-icon'),
      tagName: 'i',
      accessibleName: '图标: search',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const rowTd: PageElement = {
      handle: makeHandle(4, 'el-row-td'),
      tagName: 'td',
      role: 'checkbox',
      accessibleName: '选择单据 差旅申请单 MK26120021（未勾选）',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const rowLabel: PageElement = {
      handle: makeHandle(4, 'el-row-check'),
      tagName: 'label',
      role: 'checkbox',
      accessibleName: '选择单据 差旅申请单 MK26120021（未勾选）',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const confirmBtn: PageElement = {
      handle: makeHandle(4, 'el-confirm'),
      tagName: 'button',
      role: 'button',
      accessibleName: '确 定',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }],
    }

    const obs1 = makeObservation(1, [trigger])
    const obs2Modal = makeObservation(2, [trigger, searchInput, searchIcon, confirmBtn])
    const obs3Typed = makeObservation(3, [trigger, searchInput, searchIcon, confirmBtn])
    const obs4Found = makeObservation(4, [trigger, searchInput, searchIcon, rowTd, rowLabel, confirmBtn])

    const primitives = maycurWebPageAdapter.plan?.({
      type: 'select',
      target: trigger.handle,
      value: 'MK26120021',
    }, obs1)
    expect(primitives).toBeDefined()

    const steps: string[] = []
    const seq = [obs2Modal, obs3Typed, obs4Found, obs4Found, obs4Found]
    const result = await executePageAdapterPlan(
      {
        observe: async () => obs4Found,
        execute: async (act): Promise<PageActionResult> => {
          steps.push(`${act.type}:${(act as { target: { elementId: string } }).target.elementId}`)
          return {
            status: 'succeeded',
            message: 'ok',
            dispatch: 'sent',
            effect: 'not-applicable',
            evidence: [{ kind: 'event-dispatched' }],
            observation: seq[steps.length - 1]!,
          }
        },
      },
      primitives!,
      vi.fn(),
      obs1,
    )

    expect(result.handled).toBe(true)
    expect(steps).toEqual([
      'click:el-link-btn',
      'input:el-receipt-search',
      'click:el-search-icon',
      'click:el-row-check',
      'click:el-confirm',
    ])
  })

  it('plans staff transfer modal (open -> clear -> search -> click icon -> pick staff -> confirm)', async () => {
    const trigger: PageElement = {
      handle: makeHandle(1, 'el-staff'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '承担人（当前：张三）',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'select', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const clearBtn: PageElement = {
      handle: makeHandle(2, 'el-clear'),
      tagName: 'span',
      accessibleName: '清空',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const searchInput: PageElement = {
      handle: makeHandle(2, 'el-staff-search'),
      tagName: 'input',
      role: 'textbox',
      accessibleName: '输入员工姓名，按回车搜索',
      availableActions: ['click', 'input', 'pressKey'],
      affordances: [{ action: 'input', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const searchIcon: PageElement = {
      handle: makeHandle(2, 'el-search-icon'),
      tagName: 'i',
      accessibleName: '图标: search',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const staffItem: PageElement = {
      handle: makeHandle(5, 'el-wuke'),
      tagName: 'div',
      accessibleName: '吴柯250022',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const confirmBtn: PageElement = {
      handle: makeHandle(5, 'el-confirm'),
      tagName: 'button',
      role: 'button',
      accessibleName: '确 定',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }],
    }

    const obs1 = makeObservation(1, [trigger])
    const obs2Open = makeObservation(2, [trigger, clearBtn, searchInput, searchIcon, confirmBtn])
    const obs3Cleared = makeObservation(3, [trigger, searchInput, searchIcon, confirmBtn])
    const obs4Typed = makeObservation(4, [trigger, searchInput, searchIcon, confirmBtn])
    const obs5Found = makeObservation(5, [trigger, searchInput, searchIcon, staffItem, confirmBtn])

    const primitives = maycurWebPageAdapter.plan?.({
      type: 'select',
      target: trigger.handle,
      value: '吴柯',
    }, obs1)
    expect(primitives).toBeDefined()

    const steps: string[] = []
    const seq = [obs2Open, obs3Cleared, obs4Typed, obs5Found, obs5Found, obs5Found]
    const result = await executePageAdapterPlan(
      {
        observe: async () => obs5Found,
        execute: async (act): Promise<PageActionResult> => {
          steps.push(`${act.type}:${(act as { target: { elementId: string } }).target.elementId}`)
          return {
            status: 'succeeded',
            message: 'ok',
            dispatch: 'sent',
            effect: 'not-applicable',
            evidence: [{ kind: 'event-dispatched' }],
            observation: seq[steps.length - 1]!,
          }
        },
      },
      primitives!,
      vi.fn(),
      obs1,
    )

    expect(result.handled).toBe(true)
    expect(steps).toEqual([
      'click:el-staff',
      'click:el-clear',
      'input:el-staff-search',
      'pressKey:el-staff-search',
      'click:el-wuke',
      'click:el-confirm',
    ])
  })

  it('plans dept direct pick with confirm and entity/fee-type dropdown picking shortest leaf option', async () => {
    const deptTrigger: PageElement = {
      handle: makeHandle(1, 'el-dept'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '承担部门（当前：示例公司）',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'select', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const deptSearch: PageElement = {
      handle: makeHandle(2, 'el-dept-search'),
      tagName: 'input',
      role: 'textbox',
      accessibleName: '如果找不到部门，可尝试搜索',
      availableActions: ['click', 'input', 'pressKey'],
      affordances: [{ action: 'input', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const deptItem: PageElement = {
      handle: makeHandle(2, 'el-ai-dept'),
      tagName: 'div',
      accessibleName: 'AI研发部',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const confirmBtn: PageElement = {
      handle: makeHandle(2, 'el-confirm'),
      tagName: 'button',
      role: 'button',
      accessibleName: '确 定',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }],
    }
    const obsDept1 = makeObservation(1, [deptTrigger])
    const obsDept2 = makeObservation(2, [deptTrigger, deptSearch, deptItem, confirmBtn])
    const deptSteps: string[] = []
    const deptPlan = maycurWebPageAdapter.plan?.({ type: 'select', target: deptTrigger.handle, value: 'AI研发部' }, obsDept1)
    const deptRes = await executePageAdapterPlan(
      {
        observe: async () => obsDept2,
        execute: async (act): Promise<PageActionResult> => {
          deptSteps.push(`${act.type}:${(act as { target: { elementId: string } }).target.elementId}`)
          return { status: 'succeeded', message: 'ok', dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }], observation: obsDept2 }
        },
      },
      deptPlan!,
      vi.fn(),
      obsDept1,
    )
    expect(deptRes.handled).toBe(true)
    expect(deptSteps).toEqual(['click:el-dept', 'click:el-ai-dept', 'click:el-confirm'])

    // Entity dropdown: shortest leaf option preferred over enclosing group container
    const entityTrigger: PageElement = {
      handle: makeHandle(1, 'el-entity'),
      tagName: 'div',
      role: 'combobox',
      accessibleName: '公司抬头（当前：测试公司）',
      availableActions: ['click', 'select'],
      affordances: [{ action: 'select', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const groupContainer: PageElement = {
      handle: makeHandle(2, 'el-group'),
      tagName: 'div',
      accessibleName: '杭州每刻科技有限公司 示例测试公司',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const leafOption: PageElement = {
      handle: makeHandle(2, 'el-leaf'),
      tagName: 'div',
      accessibleName: '杭州每刻科技有限公司',
      availableActions: ['click'],
      affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }],
    }
    const obsEnt1 = makeObservation(1, [entityTrigger])
    const obsEnt2 = makeObservation(2, [entityTrigger, groupContainer, leafOption])
    const entSteps: string[] = []
    const entPlan = maycurWebPageAdapter.plan?.({ type: 'select', target: entityTrigger.handle, value: '杭州每刻' }, obsEnt1)
    const entRes = await executePageAdapterPlan(
      {
        observe: async () => obsEnt2,
        execute: async (act): Promise<PageActionResult> => {
          entSteps.push(`${act.type}:${(act as { target: { elementId: string } }).target.elementId}`)
          return { status: 'succeeded', message: 'ok', dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }], observation: obsEnt2 }
        },
      },
      entPlan!,
      vi.fn(),
      obsEnt1,
    )
    expect(entRes.handled).toBe(true)
    expect(entSteps).toEqual(['click:el-entity', 'click:el-leaf'])
  })
})
