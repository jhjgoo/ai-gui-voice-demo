import { expect, it, vi } from 'vitest'
import { createMaycurExpenseScript } from '../src/demo/maycur-expense-script.js'
import { compileDemoTask } from '../src/demo/demo-task-compiler.js'
import { executePageIntent } from '../src/demo/page-intent.js'
import { demoPageAdapter } from '../src/web/demo-adapter/DemoPageAdapter.js'
import type { FormSession } from '../src/demo/maycur-form-session.js'
import { travelExpenseSessionSchema, type TravelExpenseSession } from '../src/demo/travel-expense-session.js'
import type { PageActionResult, PageObservation, RuntimePageAction } from '../src/shared/page-protocol.js'

const session: FormSession = {
  sessionId: 'scripted-expense-1',
  revision: 1,
  form: { platform: 'maycur-demo', formType: 'expense', schemaVersion: '1' },
  fields: [
    { fieldCode: 'expense_title', value: '客户拜访差旅', assurance: 'verified' },
    { fieldCode: 'legal_entity', value: '每刻科技', assurance: 'verified' },
    { fieldCode: 'expense_department', value: '销售部', assurance: 'verified' },
    { fieldCode: 'project', value: '客户项目', assurance: 'verified' },
    { fieldCode: 'currency', value: '人民币', assurance: 'verified' },
  ],
  subforms: [{
    subformCode: 'expense_details',
    rows: [{ rowId: 'detail-1', fields: [
      { fieldCode: 'expense_type', value: '交通费', assurance: 'verified' },
      { fieldCode: 'expense_date', value: '2026-08-12', assurance: 'verified' },
      { fieldCode: 'amount', value: 268, assurance: 'verified' },
      { fieldCode: 'description', value: '高铁票', assurance: 'verified' },
    ] }],
  }],
  status: 'confirmed',
}

const travelSession: TravelExpenseSession = {
  ...session,
  travel: {
    itineraries: [{ departure: '上海', destination: '杭州', startsOn: '2026-08-12' }],
    paymentAccount: '招商银行（1234）',
    linkedRequest: '差旅申请：上海客户交流',
    loanOffset: 200,
  },
}

it('compiles demo-only travel data into ordinary page intents', () => {
  expect(compileDemoTask(travelSession)).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'activate', label: '添加行程' }),
    expect.objectContaining({ kind: 'set-field', label: '出发地', value: '上海' }),
    expect.objectContaining({ kind: 'choose', label: '收款账户', value: '招商银行（1234）' }),
    expect.objectContaining({ kind: 'choose', label: '关联差旅申请', value: '差旅申请：上海客户交流' }),
  ]))
  expect(compileDemoTask(travelSession)).toContainEqual({ kind: 'activate', label: '费用明细', optional: true })
  expect(compileDemoTask(travelSession).at(-1)).toEqual({
    kind: 'wait-visible', label: '交通费 · 2026-08-12 · 268 · 高铁票', absentLabel: '保存明细',
    allOf: ['交通费', '2026-08-12', '268', '高铁票'],
  })
})

it('retains optional travel data when parsing a scripted demo session', () => {
  expect(travelExpenseSessionSchema.parse(travelSession).travel).toEqual(travelSession.travel)
})

const observation: PageObservation = {
  page: {
    runtimeId: 'runtime-1', documentId: 'document-1', observationId: 'observation-1', pageRevision: 1,
    url: 'http://127.0.0.1:5173/', title: '费用报销单',
  },
  state: 'ready', content: '交通费 · 2026-08-12 · 268 · 高铁票', validationErrors: [],
  elements: ['报销标题', '法人实体', '费用承担部门', '项目', '币种', '添加费用明细', '类型', '日期', '金额', '说明', '保存明细', '提交报销单']
    .map((accessibleName, index) => ({
      handle: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId: String(index) },
      tagName: 'unknown',
      availableActions: ['添加费用明细', '保存明细'].includes(accessibleName)
        ? ['click' as const]
        : ['法人实体', '费用承担部门', '项目', '币种', '类型'].includes(accessibleName)
          ? ['select' as const]
          : ['input' as const],
      accessibleName,
    })),
}

const targetName = (action: RuntimePageAction) => {
  const target = 'target' in action ? action.target : undefined
  return target ? observation.elements.find((element) => element.handle.elementId === target.elementId)?.accessibleName : undefined
}

const succeeded = (nextObservation: PageObservation): PageActionResult => ({
  status: 'succeeded', message: 'ok', evidence: [], observation: nextObservation,
  dispatch: 'sent', effect: 'not-applicable',
})

it('compiles a FormSession into UI-agnostic page intents', () => {
  const intents = compileDemoTask(session)
  expect(intents).toEqual(expect.arrayContaining([
    { kind: 'choose', label: '法人实体', value: '每刻科技' },
    { kind: 'activate', label: '添加费用明细' },
    { kind: 'set-field', label: '日期', value: '2026-08-12' },
  ]))
  expect(intents.at(-1)).toEqual({
    kind: 'wait-visible',
    label: '交通费 · 2026-08-12 · 268 · 高铁票',
    absentLabel: '保存明细',
    allOf: ['交通费', '2026-08-12', '268', '高铁票'],
  })
  expect(intents.filter(({ kind }) => kind === 'wait-visible')).toHaveLength(1)
  expect(JSON.stringify(intents)).not.toMatch(/selector|handle|tagName|reactState/i)
})

it('compiles exactly one final detail-save verification after the last detail', () => {
  const secondDetail = {
    rowId: 'detail-2',
    fields: [
      { fieldCode: 'expense_type', value: '餐饮费', assurance: 'verified' as const },
      { fieldCode: 'expense_date', value: '2026-08-13', assurance: 'verified' as const },
      { fieldCode: 'amount', value: 88, assurance: 'verified' as const },
      { fieldCode: 'description', value: '客户午餐', assurance: 'verified' as const },
    ],
  }
  const twoDetails = structuredClone(session)
  twoDetails.subforms[0]!.rows.push(secondDetail)

  const intents = compileDemoTask(twoDetails)

  expect(intents.filter(({ kind }) => kind === 'wait-visible')).toEqual([{
    kind: 'wait-visible',
    label: '餐饮费 · 2026-08-13 · 88 · 客户午餐',
    absentLabel: '保存明细',
    allOf: ['餐饮费', '2026-08-13', '88', '客户午餐'],
  }])
  expect(intents.at(-2)).toEqual({ kind: 'activate', label: '保存明细' })
})

it('converts a confirmed Maycur expense session into ordered non-submit page actions', async () => {
  const actions: RuntimePageAction[] = []
  const saved = structuredClone(observation)
  saved.elements = saved.elements.filter(({ accessibleName }) => accessibleName !== '保存明细')
  await createMaycurExpenseScript(session)({
    observe: async () => observation,
    execute: async (action) => {
      actions.push(action)
      return succeeded(targetName(action) === '保存明细' ? saved : observation)
    },
    activity: () => undefined,
    waitForUser: (message) => { throw new Error(message) },
  })

  expect(targetName(actions[0]!)).toBe('报销标题')
  expect(actions.map(targetName)).toEqual([
    '报销标题', '法人实体', '费用承担部门', '项目', '币种',
    '添加费用明细', '类型', '日期', '金额', '说明', '保存明细',
  ])
  expect(actions.some((action) => action.type === 'click' && targetName(action) === '提交报销单')).toBe(false)
})

it('keeps scripted actions deterministic when control metadata is present and never invokes a model', async () => {
  const run = async (input: FormSession, observed = observation) => {
    const actions: RuntimePageAction[] = []
    const activities: string[] = []
    await createMaycurExpenseScript(input)({
      observe: async () => observed,
      execute: async (action) => {
        actions.push(action)
        return succeeded(action.type === 'click' && targetName(action) === '保存明细'
          ? { ...observation, elements: observation.elements.filter(({ accessibleName }) => accessibleName !== '保存明细') }
          : observation)
      },
      activity: (message) => { activities.push(message) },
      waitForUser: (message) => { throw new Error(message) },
    })
    return { actions, activities }
  }

  const baseline = await run(session)
  const metadataObservation = structuredClone(observation)
  metadataObservation.elements = metadataObservation.elements.map((element, index) => index === 1
    ? { ...element, control: { id: 'stable-1', label: element.accessibleName ?? '法人实体', value: '每刻科技' }, optionFor: 'stable-1' }
    : element)
  const withMetadata = await run(session, metadataObservation)

  expect(withMetadata.actions).toEqual(baseline.actions)
  expect(withMetadata.activities).toEqual(baseline.activities)
})

it('re-resolves a rejected script action once with the returned observation', async () => {
  const actions: RuntimePageAction[] = []
  const refreshed = structuredClone(observation)
  refreshed.page.observationId = 'observation-2'
  refreshed.page.pageRevision = 2
  refreshed.elements.forEach((element) => {
    element.handle.observationId = 'observation-2'
    element.handle.pageRevision = 2
  })
  let executeCount = 0
  let current = observation

  await createMaycurExpenseScript({ ...session, subforms: [] })({
    observe: async () => current,
    execute: async (action) => {
      actions.push(action)
      executeCount += 1
      current = refreshed
      return executeCount === 1
        ? { status: 'rejected', message: '页面刚更新', failure: { code: 'ELEMENT_NOT_INTERACTABLE' }, evidence: [], observation: refreshed, dispatch: 'not-sent', effect: 'not-applicable' }
        : succeeded(refreshed)
    },
    activity: () => undefined,
    waitForUser: (message) => { throw new Error(message) },
  })

  expect(actions.slice(0, 2).map((action) => ('target' in action ? action.target?.observationId : undefined)))
    .toEqual(['observation-1', 'observation-2'])
})

it('limits a mixed thrown and rejected intent to two technical attempts and one user wait', async () => {
  let executeCount = 0
  const waits: string[] = []
  await createMaycurExpenseScript({ ...session, subforms: [] })({
    observe: async () => observation,
    execute: async () => {
      executeCount += 1
      if (executeCount === 1) throw new Error('channel interrupted')
      return {
        status: 'rejected', message: 'not interactable', failure: { code: 'ELEMENT_NOT_INTERACTABLE' },
        evidence: [], observation, dispatch: 'not-sent', effect: 'not-applicable',
      }
    },
    activity: () => undefined,
    waitForUser: (message) => { waits.push(message) },
  })

  expect(executeCount).toBe(2)
  expect(waits).toHaveLength(1)
  expect(waits[0]).toContain('报销标题')
})

it('re-resolves the next intent from the previous action result observation without another observe', async () => {
  const refreshed = structuredClone(observation)
  refreshed.page.observationId = 'observation-2'
  refreshed.page.pageRevision = 2
  refreshed.elements.forEach((element) => {
    element.handle.observationId = 'observation-2'
    element.handle.pageRevision = 2
  })
  let observeCount = 0
  const targets: string[] = []
  const port = {
    observe: async () => { observeCount += 1; return observation },
    execute: async (action: RuntimePageAction) => {
      if ('target' in action && action.target) targets.push(action.target.observationId)
      return succeeded(refreshed)
    },
    waitForUser: (message: string) => { throw new Error(message) },
  }

  const first = await executePageIntent({ kind: 'set-field', label: '报销标题', value: '新标题' }, port)
  await executePageIntent({ kind: 'choose', label: '法人实体', value: '每刻科技' }, port, first.observation!)

  expect(observeCount).toBe(1)
  expect(targets).toEqual(['observation-1', 'observation-2'])
})

it('actively observes when an intent has no fresh observation from a previous primitive', async () => {
  let observeCount = 0
  const result = await executePageIntent({ kind: 'wait-visible', label: '高铁票' }, {
    observe: async () => { observeCount += 1; return observation },
    execute: async () => { throw new Error('wait-visible must not execute a primitive') },
    waitForUser: (message) => { throw new Error(message) },
  })

  expect(result.completed).toBe(true)
  expect(observeCount).toBe(1)
})

it('verifies a saved row from its visible semantic fields when they are not one joined string', async () => {
  const saved = structuredClone(observation)
  saved.content = '餐饮费\n2026-08-13\n¥186.00\n客户工作餐'
  saved.elements = []
  const result = await executePageIntent({
    kind: 'wait-visible', label: '餐饮费 · 2026-08-13 · 186 · 客户工作餐', absentLabel: '保存明细',
    allOf: ['餐饮费', '2026-08-13', '186', '客户工作餐'],
  }, {
    observe: async () => saved,
    execute: async () => { throw new Error('wait-visible must not execute a primitive') },
    waitForUser: (message) => { throw new Error(message) },
  }, saved)

  expect(result.completed).toBe(true)
})

it('completes an activate intent without clicking an already selected ARIA tab', async () => {
  const selectedTab = structuredClone(observation)
  selectedTab.elements = [{
    handle: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId: 'tab-container' },
    tagName: 'div', role: 'div', accessibleName: '行程信息', availableActions: ['click'],
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'onclick-property' }] }],
  }, {
    handle: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId: 'itinerary-tab' },
    tagName: 'div', role: 'tab', accessibleName: '行程信息', availableActions: ['click'], state: { selected: true },
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
  }]
  let executeCount = 0

  const result = await executePageIntent({ kind: 'activate', label: '行程信息' }, {
    observe: async () => selectedTab,
    execute: async () => { executeCount += 1; return succeeded(selectedTab) },
    waitForUser: (message) => { throw new Error(message) },
  })

  expect(result.completed).toBe(true)
  expect(executeCount).toBe(0)
})

it('skips an optional activation when its semantic section is absent', async () => {
  const missing = structuredClone(observation)
  missing.elements = []
  const actions: RuntimePageAction[] = []
  const waits: string[] = []

  const result = await executePageIntent({ kind: 'activate', label: '费用明细', optional: true }, {
    observe: async () => missing,
    execute: async (action) => { actions.push(action); return succeeded(missing) },
    waitForUser: (message) => { waits.push(message) },
  }, missing)

  expect(result.completed).toBe(true)
  expect(actions).toEqual([])
  expect(waits).toEqual([])
})

it('does not complete choose after opening when the option only appears in the next fresh observation', async () => {
  const initial = structuredClone(observation)
  initial.elements = [{
    handle: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId: 'entity' },
    tagName: 'div', role: 'combobox', accessibleName: '法人实体', availableActions: ['click'],
  }]
  const opened = structuredClone(initial)
  opened.page.observationId = 'observation-2'
  opened.page.pageRevision = 2
  opened.elements[0]!.handle.observationId = 'observation-2'
  opened.elements[0]!.handle.pageRevision = 2
  const optionVisible = structuredClone(opened)
  optionVisible.page.observationId = 'observation-3'
  optionVisible.page.pageRevision = 3
  optionVisible.elements.push({
    handle: { documentId: 'document-1', observationId: 'observation-3', pageRevision: 3, elementId: 'option' },
    tagName: 'div', role: 'option', accessibleName: '每刻科技', availableActions: ['click'],
  })
  const actions: RuntimePageAction[] = []
  let observeCount = 0
  const waits: string[] = []
  const result = await executePageIntent({ kind: 'choose', label: '法人实体', value: '每刻科技' }, {
    observe: async () => { observeCount += 1; return optionVisible },
    execute: async (action) => {
      actions.push(action)
      return succeeded(actions.length === 1 ? opened : optionVisible)
    },
    waitForUser: (message) => { waits.push(message) },
  }, initial)

  expect(result.completed).toBe(true)
  expect(observeCount).toBe(1)
  expect(actions).toHaveLength(2)
  expect('target' in actions[1]! ? actions[1].target?.observationId : undefined).toBe('observation-3')
  expect(waits).toEqual([])
})

it('reveals one cascader parent whose label prefixes the requested leaf', async () => {
  const initial = structuredClone(observation)
  initial.elements = [{
    handle: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId: 'project' },
    tagName: 'input', role: 'combobox', accessibleName: '项目', availableActions: ['click'],
  }]
  const parentVisible = structuredClone(initial)
  parentVisible.page.observationId = 'observation-2'
  parentVisible.page.pageRevision = 2
  parentVisible.elements.push({
    handle: { documentId: 'document-1', observationId: 'observation-2', pageRevision: 2, elementId: 'customer-parent' },
    tagName: 'li', role: 'option', accessibleName: '客户', availableActions: ['click'],
  })
  const leafVisible = structuredClone(parentVisible)
  leafVisible.page.observationId = 'observation-3'
  leafVisible.page.pageRevision = 3
  leafVisible.elements.push({
    handle: { documentId: 'document-1', observationId: 'observation-3', pageRevision: 3, elementId: 'customer-a' },
    tagName: 'li', role: 'option', accessibleName: '客户 A 交付项目', availableActions: ['click'],
  })
  const actions: RuntimePageAction[] = []
  const result = await executePageIntent({ kind: 'choose', label: '项目', value: '客户 A 交付项目' }, {
    observe: async () => parentVisible,
    execute: async (action) => {
      actions.push(action)
      return succeeded('target' in action && action.target?.elementId === 'customer-parent' ? leafVisible : parentVisible)
    },
    waitForUser: (message) => { throw new Error(message) },
  }, initial)

  expect(result.completed).toBe(true)
  expect(actions.map((action) => action.type)).toEqual(['click', 'click', 'click'])
  expect(actions.at(-1)).toMatchObject({ type: 'click', target: leafVisible.elements[2]!.handle })
})

it('closes a still-expanded combobox after choosing its current option', async () => {
  const initial = structuredClone(observation)
  initial.elements = [{
    handle: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId: 'currency' },
    tagName: 'input', role: 'combobox', accessibleName: '币种', availableActions: ['click', 'pressKey'], state: { expanded: false },
  }]
  const opened = structuredClone(initial)
  opened.page.observationId = 'observation-2'
  opened.page.pageRevision = 2
  opened.elements[0]!.handle.observationId = 'observation-2'
  opened.elements[0]!.handle.pageRevision = 2
  opened.elements[0]!.state = { expanded: true }
  opened.elements.push({
    handle: { documentId: 'document-1', observationId: 'observation-2', pageRevision: 2, elementId: 'currency-cny' },
    tagName: 'div', role: 'div', accessibleName: '人民币', availableActions: ['click'],
  })
  const actions: RuntimePageAction[] = []

  const result = await executePageIntent({ kind: 'choose', label: '币种', value: '人民币' }, {
    observe: async () => opened,
    execute: async (action) => {
      actions.push(action)
      return succeeded(opened)
    },
    waitForUser: (message) => { throw new Error(message) },
  }, initial)

  expect(result.completed).toBe(true)
  expect(actions.map(({ type }) => type)).toEqual(['click', 'click', 'pressKey'])
  expect(actions.at(-1)).toMatchObject({ type: 'pressKey', key: 'Escape' })
})

it('closes an expanded editable combobox after setting its value', async () => {
  const initial = structuredClone(observation)
  initial.elements = [{
    handle: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId: 'date' },
    tagName: 'input', role: 'combobox', accessibleName: '开始日期', availableActions: ['input', 'pressKey'], state: { expanded: false },
  }]
  const opened = structuredClone(initial)
  opened.page.observationId = 'observation-2'
  opened.page.pageRevision = 2
  opened.elements[0]!.handle.observationId = 'observation-2'
  opened.elements[0]!.handle.pageRevision = 2
  opened.elements[0]!.state = { expanded: true }
  const actions: RuntimePageAction[] = []

  const result = await executePageIntent({ kind: 'set-field', label: '开始日期', value: '2026-08-12' }, {
    observe: async () => opened,
    execute: async (action) => {
      actions.push(action)
      return succeeded(opened)
    },
    waitForUser: (message) => { throw new Error(message) },
  }, initial)

  expect(result.completed).toBe(true)
  expect(actions.map(({ type }) => type)).toEqual(['input', 'pressKey'])
  expect(actions.at(-1)).toMatchObject({ type: 'pressKey', key: 'Escape' })
})

it('does not complete a virtual choose merely because input or scroll succeeded without the option', async () => {
  const initial = structuredClone(observation)
  initial.elements = [{
    handle: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId: 'project-input' },
    tagName: 'input', role: 'textbox', accessibleName: '项目', availableActions: ['input'],
  }]
  const virtual = structuredClone(initial)
  virtual.page.observationId = 'observation-2'
  virtual.page.pageRevision = 2
  virtual.elements[0]!.handle.observationId = 'observation-2'
  virtual.elements[0]!.handle.pageRevision = 2
  virtual.elements.push({
    handle: { documentId: 'document-1', observationId: 'observation-2', pageRevision: 2, elementId: 'virtual-list' },
    tagName: 'div', accessibleName: '项目候选', availableActions: ['scroll'],
    scroll: { x: false, y: true, atStart: true, atEnd: false },
  })
  const actions: RuntimePageAction[] = []
  const waits: string[] = []
  const result = await executePageIntent({ kind: 'choose', label: '项目', value: '窗口外项目' }, {
    observe: async () => virtual,
    execute: async (action) => { actions.push(action); return succeeded(virtual) },
    waitForUser: (message) => { waits.push(message) },
  }, initial)

  expect(actions.some(({ type }) => type === 'scroll')).toBe(true)
  expect(result.completed).toBe(false)
  expect(waits).toHaveLength(1)
})

it('uses the native description target without a second adapter rewrite', () => {
  expect(demoPageAdapter.plan).toBeUndefined()
})

it('completes a bare FormSession after exactly one public page synchronization', async () => {
  const activities: string[] = []
  const waits: string[] = []
  let observeCount = 0
  await createMaycurExpenseScript({ ...session, fields: [], subforms: [] })({
    observe: async () => { observeCount += 1; return observation },
    execute: async () => { throw new Error('bare session must not execute') },
    activity: (message) => { activities.push(message) },
    waitForUser: (message) => { waits.push(message) },
  })

  expect(observeCount).toBe(1)
  expect(waits).toEqual([])
  expect(activities.at(-1)).toContain('已完成填写')
})

it.each([
  ['ordinary blocked', '报销标题', undefined],
  ['ordinary blocked', '费用承担部门', undefined],
  ['USER_TAKEOVER', '报销标题', 'USER_TAKEOVER'],
  ['USER_TAKEOVER', '费用承担部门', 'USER_TAKEOVER'],
  ['CROSS_ORIGIN_FRAME', '报销标题', 'CROSS_ORIGIN_FRAME'],
  ['CROSS_ORIGIN_FRAME', '费用承担部门', 'CROSS_ORIGIN_FRAME'],
] as const)('stops at a first or middle %s result for %s and waits once', async (_case, blockedLabel, failureCode) => {
  const activities: string[] = []
  const waits: string[] = []
  const actions: RuntimePageAction[] = []
  await createMaycurExpenseScript({ ...session, subforms: [] })({
    observe: async () => observation,
    execute: async (action) => {
      actions.push(action)
      if (targetName(action) !== blockedLabel) return succeeded(observation)
      return {
        status: 'blocked', message: `${blockedLabel} needs the user`, evidence: [], observation,
        dispatch: 'not-sent', effect: 'not-applicable',
        ...(failureCode ? { failure: { code: failureCode } } : {}),
      }
    },
    activity: (message) => { activities.push(message) },
    waitForUser: (message) => { waits.push(message) },
  })

  const expectedTargets = ['报销标题', '法人实体', '费用承担部门', '项目', '币种']
  expect(actions.map(targetName)).toEqual(expectedTargets.slice(0, expectedTargets.indexOf(blockedLabel) + 1))
  expect(waits).toEqual([`${blockedLabel} needs the user`])
  expect(activities.some((message) => message.includes('已完成填写'))).toBe(false)
})

it('retries the initial observe once and reaches ready after the second attempt succeeds', async () => {
  const activities: string[] = []
  const waits: string[] = []
  let observeCount = 0
  await createMaycurExpenseScript({ ...session, fields: [], subforms: [] })({
    observe: async () => {
      observeCount += 1
      if (observeCount === 1) throw new Error('initial channel interruption')
      return observation
    },
    execute: async () => { throw new Error('bare session must not execute') },
    activity: (message) => { activities.push(message) },
    waitForUser: (message) => { waits.push(message) },
  })

  expect(observeCount).toBe(2)
  expect(waits).toEqual([])
  expect(activities.at(-1)).toContain('已完成填写')
})

it('waits once without throwing or reaching ready after two failed initial observes', async () => {
  const activities: string[] = []
  const waits: string[] = []
  let observeCount = 0
  await createMaycurExpenseScript({ ...session, fields: [], subforms: [] })({
    observe: async () => {
      observeCount += 1
      throw new Error(`initial channel interruption ${observeCount}`)
    },
    execute: async () => { throw new Error('bare session must not execute') },
    activity: (message) => { activities.push(message) },
    waitForUser: (message) => { waits.push(message) },
  })

  expect(observeCount).toBe(2)
  expect(waits).toHaveLength(1)
  expect(activities.some((message) => message.includes('已完成填写'))).toBe(false)
})

it('does not reach ready until the final saved row is visible and the detail modal is closed', async () => {
  vi.useFakeTimers()
  try {
    const activities: string[] = []
    const waits: string[] = []
    const actions: RuntimePageAction[] = []
    const pendingSave = structuredClone(observation)
    pendingSave.content = '正在保存费用明细'
    const saved = structuredClone(observation)
    saved.elements = saved.elements.filter(({ accessibleName }) => accessibleName !== '保存明细')
    let observeCount = 0

    const run = createMaycurExpenseScript(session)({
      observe: async () => {
        observeCount += 1
        return observeCount === 1 ? observation : saved
      },
      execute: async (action) => {
        actions.push(action)
        return succeeded(targetName(action) === '保存明细' ? pendingSave : observation)
      },
      activity: (message) => { activities.push(message) },
      waitForUser: (message) => { waits.push(message) },
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(actions.map(targetName)).toContain('保存明细')
    expect(activities.some((message) => message.includes('已完成填写'))).toBe(false)

    await vi.advanceTimersByTimeAsync(180)
    await run
    expect(observeCount).toBe(2)
    expect(waits).toEqual([])
    expect(activities.at(-1)).toContain('已完成填写')
  } finally {
    vi.useRealTimers()
  }
})

it('waits once for an asynchronously settling activation target before using its second attempt', async () => {
  const missing = structuredClone(observation)
  missing.elements = []
  const visible = structuredClone(observation)
  visible.elements = [observation.elements.find(({ accessibleName }) => accessibleName === '添加费用明细')!]
  let settled = false
  const timer = setTimeout(() => { settled = true }, 20)
  const actions: RuntimePageAction[] = []
  const waits: string[] = []
  const result = await executePageIntent({ kind: 'activate', label: '添加费用明细' }, {
    observe: async () => settled ? visible : missing,
    execute: async (action) => { actions.push(action); return succeeded(visible) },
    waitForUser: (message) => { waits.push(message) },
  }, missing)
  clearTimeout(timer)

  expect(result.completed).toBe(true)
  expect(actions).toHaveLength(1)
  expect(waits).toEqual([])
})

it('waits through a closing overlay transition before retrying an activation target', async () => {
  const missing = structuredClone(observation)
  missing.elements = []
  const visible = structuredClone(observation)
  visible.elements = [observation.elements.find(({ accessibleName }) => accessibleName === '添加费用明细')!]
  let settled = false
  const timer = setTimeout(() => { settled = true }, 180)
  const actions: RuntimePageAction[] = []
  const waits: string[] = []
  const result = await executePageIntent({ kind: 'activate', label: '添加费用明细' }, {
    observe: async () => settled ? visible : missing,
    execute: async (action) => { actions.push(action); return succeeded(visible) },
    waitForUser: (message) => { waits.push(message) },
  }, missing)
  clearTimeout(timer)

  expect(result.completed).toBe(true)
  expect(actions).toHaveLength(1)
  expect(waits).toEqual([])
})
