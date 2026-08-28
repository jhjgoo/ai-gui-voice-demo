import { expect, it } from 'vitest'
import { createMaycurExpenseScript } from '../src/demo/maycur-expense-script.js'
import { compileDemoTask } from '../src/demo/demo-task-compiler.js'
import type { FormSession } from '../src/demo/maycur-form-session.js'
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
  expect(intents.at(-1)).toEqual({ kind: 'wait-visible', label: '交通费 · 2026-08-12 · 268 · 高铁票' })
  expect(JSON.stringify(intents)).not.toMatch(/selector|handle|tagName|reactState/i)
})

it('converts a confirmed Maycur expense session into ordered non-submit page actions', async () => {
  const actions: RuntimePageAction[] = []
  await createMaycurExpenseScript(session)({
    observe: async () => observation,
    execute: async (action) => {
      actions.push(action)
      return succeeded(observation)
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
