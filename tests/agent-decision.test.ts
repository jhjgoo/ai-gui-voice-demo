import { expect, it } from 'vitest'
import { z } from 'zod'
import {
  agentDecisionSchema,
  agentDecisionWireSchema,
  decodeAgentDecision,
} from '../src/shared/agent-decision.js'

const target = {
  documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId: 'element-1',
}

const reflection = {
  evaluationPreviousGoal: 'uncertain',
  memory: '尚未执行页面动作',
  nextGoal: '根据当前页面执行下一步',
}
const emptyDecisionFields = { ...reflection, message: '', actions: [], questionId: '', question: '', options: [], allowFreeText: false }

it.each([
  { ...emptyDecisionFields, kind: 'waiting_user', message: '请补充金额' },
  { ...emptyDecisionFields, kind: 'ready_for_submit', message: '页面已准备好，请检查后提交' },
  { ...emptyDecisionFields, kind: 'ask_user', questionId: 'amounts', question: '请补充金额', options: [{ id: 'done', label: '已填写' }], allowFreeText: true },
  { ...emptyDecisionFields, kind: 'actions', actions: [{ action: { type: 'click', target }, reason: '打开费用明细' }] },
] as const)('accepts a valid $kind decision', decision => {
  expect(agentDecisionSchema.parse(decision)).toEqual(decision)
})

it('rejects an action reason nested inside the page action', () => {
  expect(() => agentDecisionSchema.parse({
    ...reflection,
    kind: 'actions',
    actions: [{ action: { type: 'click', target, reason: '错误嵌套' } }],
  })).toThrow()
})

it('rejects unknown decision fields and empty action batches', () => {
  expect(() => agentDecisionSchema.parse({ ...emptyDecisionFields, kind: 'ready_for_submit', extra: true })).toThrow()
  expect(() => agentDecisionSchema.parse({ ...emptyDecisionFields, kind: 'actions', actions: [] })).toThrow()
})

it('rejects malformed batch items with provider-only fields', () => {
  expect(() => agentDecisionSchema.parse({
    ...reflection,
    kind: 'actions',
    actions: [{ action: { type: 'click', target }, type2: {}, reason: '点击' }],
  })).toThrow()
})

it('requires Page-Agent-style reflection fields and rejects an observe decision', () => {
  expect(() => agentDecisionSchema.parse({ ...emptyDecisionFields, kind: 'observe' })).toThrow()
  expect(() => agentDecisionSchema.parse({ ...emptyDecisionFields, kind: 'ready_for_submit', evaluationPreviousGoal: undefined })).toThrow()
})

const wireDecision = {
  ...reflection,
  kind: 'actions',
  message: '',
  actions: [{ type: 'click', target: 'e1', value: '', direction: '', amount: 0, key: '', reason: '打开费用明细' }],
  target: '',
  questionId: '',
  question: '',
  options: [],
  allowFreeText: false,
}

const wireSchemaObjects = (schema: unknown): Array<Record<string, unknown>> => {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return []
  const record = schema as Record<string, unknown>
  return [record, ...Object.values(record.properties ?? {}).flatMap(wireSchemaObjects), ...wireSchemaObjects(record.items)]
}

it('emits a DeepSeek strict-compatible wire JSON Schema', () => {
  const schema = z.toJSONSchema(agentDecisionWireSchema) as Record<string, unknown>
  const actions = (schema.properties as Record<string, Record<string, unknown>>).actions

  expect(schema).toMatchObject({ type: 'object', additionalProperties: false, required: expect.arrayContaining(Object.keys(wireDecision)) })
  expect(actions).toMatchObject({
    type: 'array',
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'target', 'value', 'direction', 'amount', 'key', 'reason'],
    },
  })
  expect(JSON.stringify(schema)).not.toMatch(/"(?:oneOf|nullable|minLength|maxLength|minItems|maxItems)"/)
  for (const objectSchema of wireSchemaObjects(schema)) {
    if (objectSchema.type !== 'object') continue
    expect(objectSchema.additionalProperties).toBe(false)
    expect(objectSchema.required).toEqual(Object.keys(objectSchema.properties as Record<string, unknown>))
  }
})

it.each([
  [{ type: 'click', target: 'e1', value: '', direction: '', amount: 0, key: '', reason: '点击' }, { type: 'click', target: 'e1' }],
  [{ type: 'input', target: 'e1', value: '差旅费', direction: '', amount: 0, key: '', reason: '填写' }, { type: 'input', target: 'e1', value: '差旅费' }],
  [{ type: 'select', target: 'e1', value: 'CNY', direction: '', amount: 0, key: '', reason: '选择' }, { type: 'select', target: 'e1', value: 'CNY' }],
  [{ type: 'scroll', target: '', value: '', direction: 'down', amount: 240, key: '', reason: '滚动' }, { type: 'scroll', direction: 'down', amount: 240 }],
  [{ type: 'pressKey', target: '', value: '', direction: '', amount: 0, key: 'Enter', reason: '确认' }, { type: 'pressKey', key: 'Enter' }],
  [{ type: 'focus', target: 'e1', value: '', direction: '', amount: 0, key: '', reason: '聚焦' }, { type: 'focus', target: 'e1' }],
] as const)('decodes %s actions from their flat wire sentinels', (action, expectedAction) => {
  const decision = decodeAgentDecision({ ...wireDecision, actions: [action] })

  expect(decision.actions).toEqual([{ action: expectedAction, reason: action.reason }])
})

it('decodes anchored question metadata without reintroducing optional wire fields', () => {
  const decision = decodeAgentDecision({
    ...wireDecision,
    kind: 'ask_user',
    actions: [],
    target: 'e1',
    questionId: 'project',
    question: '这笔差旅费应归属哪个项目？',
    options: [{
      id: 'shanghai',
      label: '上海客户交流',
      description: '与最近 3 笔费用一致',
      recommended: true,
    }],
    allowFreeText: true,
  })

  expect(decision).toMatchObject({
    kind: 'ask_user',
    target: 'e1',
    options: [{
      id: 'shanghai',
      label: '上海客户交流',
      description: '与最近 3 笔费用一致',
      recommended: true,
    }],
  })

  const schema = z.toJSONSchema(agentDecisionWireSchema) as Record<string, unknown>
  const optionSchema = wireSchemaObjects(schema)
    .find((object) => Object.keys(object.properties ?? {}).join(',') === 'id,label,description,recommended')
  expect(optionSchema?.required).toEqual(['id', 'label', 'description', 'recommended'])
  expect(schema).toMatchObject({ properties: { target: { type: 'string' } } })
})

it.each([
  { ...wireDecision, actions: [{ ...wireDecision.actions[0], value: 'must be inactive' }] },
  { ...wireDecision, actions: [{ ...wireDecision.actions[0], direction: 'up' }] },
  { ...wireDecision, actions: [{ ...wireDecision.actions[0], amount: 1 }] },
  { ...wireDecision, actions: [{ ...wireDecision.actions[0], key: 'Enter' }] },
])('rejects action data with an invalid inactive sentinel', input => {
  expect(() => decodeAgentDecision(input)).toThrow()
})

it('rejects malformed wire data before it can reach the domain decision', () => {
  const { reason: _reason, ...missingReason } = wireDecision.actions[0]!

  expect(() => decodeAgentDecision({ ...wireDecision, extra: true })).toThrow()
  expect(() => decodeAgentDecision({ ...wireDecision, actions: [missingReason] })).toThrow()
  expect(() => decodeAgentDecision({ ...wireDecision, actions: [{ ...wireDecision.actions[0], action: { reason: '错误层级' } }] })).toThrow()
})

it('retains domain limits and terminal validation after wire decoding', () => {
  expect(() => decodeAgentDecision({ ...wireDecision, actions: [] })).toThrow()
  expect(() => decodeAgentDecision({ ...wireDecision, actions: Array.from({ length: 13 }, () => wireDecision.actions[0]) })).toThrow()
  expect(() => decodeAgentDecision({ ...wireDecision, kind: 'ready_for_submit', message: '' })).toThrow()
})
