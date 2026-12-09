import { describe, expect, it } from 'vitest'
import {
  collectSanitizedDomSnapshot,
  computeDomStructureFingerprint,
  DomSnapshotSessionTracker,
} from '../src/web/sdk-runtime/DomSnapshotCollector.js'

type FakeNode = FakeElement | { nodeType: 3; textContent: string }

class FakeElement {
  readonly nodeType = 1
  readonly tagName: string
  readonly attributes: Array<{ name: string; value: string }>
  readonly children: FakeElement[] = []
  readonly childNodes: FakeNode[] = []
  id = ''
  className = ''
  value = ''
  type = ''
  checked = false
  options: Array<{ text: string }> = []
  selectedIndex = -1
  ownerDocument?: FakeDocument

  constructor(
    tag: string,
    attrs: Record<string, string> = {},
    nodes: FakeNode[] = [],
    props: Partial<Pick<FakeElement, 'value' | 'type' | 'checked' | 'selectedIndex' | 'options'>> = {},
  ) {
    this.tagName = tag.toUpperCase()
    this.attributes = Object.entries(attrs).map(([name, value]) => ({ name, value }))
    this.id = attrs.id ?? ''
    this.className = attrs.class ?? ''
    this.type = props.type ?? attrs.type ?? ''
    if (props.value !== undefined) this.value = props.value
    if (props.checked !== undefined) this.checked = props.checked
    if (props.selectedIndex !== undefined) this.selectedIndex = props.selectedIndex
    if (props.options !== undefined) this.options = props.options
    for (const node of nodes) this.append(node)
  }

  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null
  }

  append(node: FakeNode): void {
    this.childNodes.push(node)
    if (node.nodeType === 1) this.children.push(node)
  }

  hasAttribute(name: string): boolean {
    return this.attributes.some((a) => a.name.toLowerCase() === name.toLowerCase())
  }

  getAttribute(name: string): string | null {
    return this.attributes.find((a) => a.name.toLowerCase() === name.toLowerCase())?.value ?? null
  }
}

type FakeDocument = {
  body: FakeElement
  documentElement: FakeElement
  location: { pathname: string; hash: string }
  defaultView: {
    location: { pathname: string; hash: string }
    getComputedStyle: (el: Element) => { display: string; visibility: string }
  }
}

const text = (textContent: string): FakeNode => ({ nodeType: 3, textContent })
const el = (
  tag: string,
  attrs?: Record<string, string>,
  nodes?: FakeNode[],
  props?: Partial<Pick<FakeElement, 'value' | 'type' | 'checked' | 'selectedIndex' | 'options'>>,
) => new FakeElement(tag, attrs, nodes, props)

const makeDoc = (body: FakeElement, pathname = '/ng/travel', hash = '#/apply?ticket=secret'): Document => {
  const doc: FakeDocument = {
    body,
    documentElement: body,
    location: { pathname, hash },
    defaultView: {
      location: { pathname, hash },
      getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    },
  }
  const attach = (node: FakeElement) => {
    node.ownerDocument = doc
    for (const child of node.children) attach(child)
  }
  attach(body)
  return doc as unknown as Document
}

describe('DomSnapshotCollector', () => {
  it('strips scripts, styles, svg paths, hidden nodes, runtime root, and redacts sensitive inputs', () => {
    const cityInput = el('input', { id: 'city', type: 'text', placeholder: '请选择城市' }, [], { value: '上海星巴克客户拜访' })
    const body = el('body', {}, [
      el('div', { id: 'ng-app', class: 'maycur-shell' }, [
        el('script', {}, [text('window.__secret = "abc"')]),
        el('style', {}, [text('.foo { color: red; }')]),
        el('div', { 'data-maycur-ai-runtime-root': 'true' }, [el('span', {}, [text('AI Overlay Should Not Appear')])]),
        el('div', { style: 'display: none' }, [text('Hidden Secret')]),
        el('form', { class: 'mc-form', 'data-form-code': 'TRAVEL', 'data-auth-token': 'should-drop' }, [
          el('label', { for: 'city' }, [text('出发城市')]),
          cityInput,
          el('input', { id: 'pwd', type: 'password' }, [], { value: 'SuperSecret123!' }),
          el('textarea', { id: 'note' }, [], { value: '机密预算备注' }),
          el('a', { href: '/ng/travel?token=secret123#edit' }, [text('打开')]),
          el('svg', { class: 'mc-icon', 'aria-label': '日历' }, [el('path', { d: 'M0 0 L100 100' })]),
          el('span', {}, [text('联系 user@example.com 或 13812345678')]),
        ]),
      ]),
    ])

    const doc = makeDoc(body)
    const elementIds = new Map<Element, string>([[cityInput as unknown as Element, 'el-7']])
    const result = collectSanitizedDomSnapshot(doc, { elementIds })

    expect(result.truncated).toBe(false)
    expect(result.route).toEqual({ pathname: '/ng/travel', hash: '#/apply?[redacted]' })
    expect(result.skeleton).toContain('id="ng-app" class="maycur-shell"')
    expect(result.skeleton).toContain('obs="el-7"')
    expect(result.skeleton).toContain('出发城市')
    expect(result.skeleton).toContain('data-form-code="TRAVEL"')
    expect(result.skeleton).toContain('val="[len=9]"')
    expect(result.skeleton).toContain('val="[redacted]"')
    expect(result.skeleton).toContain('val="[len=6]"')
    expect(result.skeleton).toContain('href="/ng/travel?[redacted]#edit"')
    expect(result.skeleton).toContain('<svg class="mc-icon" aria-label="日历"></svg>')
    expect(result.skeleton).toContain('[email]')
    expect(result.skeleton).toContain('[num]')

    expect(result.skeleton).not.toContain('window.__secret')
    expect(result.skeleton).not.toContain('AI Overlay Should Not Appear')
    expect(result.skeleton).not.toContain('Hidden Secret')
    expect(result.skeleton).not.toContain('should-drop')
    expect(result.skeleton).not.toContain('上海星巴克客户拜访')
    expect(result.skeleton).not.toContain('SuperSecret123!')
    expect(result.skeleton).not.toContain('机密预算备注')
    expect(result.skeleton).not.toContain('secret123')
    expect(result.skeleton).not.toContain('<path')
    expect(result.skeleton).not.toContain('user@example.com')
    expect(result.skeleton).not.toContain('13812345678')
  })

  it('truncates oversized DOM trees at maxBytes and sets truncated=true', () => {
    const rows = Array.from({ length: 120 }, (_, i) =>
      el('div', { class: `row-${i}` }, [el('span', {}, [text(`字段标题 ${i}`)]), el('input', { type: 'text' })]),
    )
    const doc = makeDoc(el('body', {}, [el('div', { class: 'big-form' }, rows)]))

    const result = collectSanitizedDomSnapshot(doc, { maxBytes: 1024 })
    expect(result.truncated).toBe(true)
    expect(result.bytes).toBeLessThanOrEqual(1024)
    expect(result.skeleton.length).toBeGreaterThan(0)
  })

  it('triggers on initial frame, structure change (modal/dropdown open), and action failure, while deduplicating unchanged frames', () => {
    const body = el('body', {}, [el('div', { id: 'app' }, [el('form', {}, [el('input', { type: 'text' })])])])
    const doc = makeDoc(body)
    const tracker = new DomSnapshotSessionTracker()

    expect(tracker.decideTrigger(doc)).toBe('initial')
    expect(tracker.decideTrigger(doc)).toBeUndefined()

    body.append(el('div', { role: 'dialog', class: 'ant-modal' }, [el('div', {}, [text('费用明细')])]))

    const fpBefore = computeDomStructureFingerprint(doc)
    expect(tracker.decideTrigger(doc)).toBe('structure_change')
    expect(tracker.decideTrigger(doc)).toBeUndefined()
    expect(tracker.decideTrigger(doc, { actionFailed: true })).toBe('action_failure')
    expect(computeDomStructureFingerprint(doc)).toBe(fpBefore)
  })

  it('bounds fingerprint length even when a page has many overlays with long class names', () => {
    const overlays = Array.from({ length: 30 }, (_, i) =>
      el('div', {
        role: 'dialog',
        class: `maycur-very-long-modal-container-wrapper-class-name-${i} ant-modal-wrap-extra-long-identifier-${i}`,
      }),
    )
    const doc = makeDoc(el('body', {}, overlays), '/ng/very/long/pathname/segment/for/expense/form', '#/travel/apply/edit/123456')
    const fp = computeDomStructureFingerprint(doc)
    expect(fp.length).toBeGreaterThan(0)
    expect(fp.length).toBeLessThanOrEqual(400)
  })
})
