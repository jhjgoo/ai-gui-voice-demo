import { afterEach, expect, it, vi } from 'vitest'
import type { AddressInfo } from 'node:net'
import { createServer, type Server } from 'node:http'
import { WebSocket } from 'ws'
import { randomUUID } from 'node:crypto'
import { readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FakeToolCallingModel } from 'langchain'
import { AIMessage, HumanMessage, SystemMessage } from '@langchain/core/messages'
import { createAgentServer, type AgentServerOptions } from '../src/server/server.js'
import { AgentCore, agentTaskMessage, sanitizeRuntimeUserQuestion, summarizeAgentProgress, systemPrompt, type RuntimeTask } from '../src/server/agent.js'
import { ModelObserver } from '../src/server/model-observer.js'
import { projectContext } from '../src/server/context-projector.js'
import { WorkspaceJournal } from '../src/server/workspace-journal.js'
import { ExecutionChannel } from '../src/server/execution-channel.js'
import { ClientToolGateway } from '../src/server/tool-gateway.js'
import type { AgentEvent, PageAction, PageActionResult, PageObservation, ToolMessage } from '../src/shared/protocol.js'
import type { FormSession } from '../src/demo/maycur-form-session.js'
import { procurementObservation, repeatedAddDecision } from './fixtures/agent-repeated-add-trace.js'
import { cityPickerLoopTraceFixture } from './fixtures/agent-city-picker-loop-trace.js'
import { malformedDecisionTraceFixture } from './fixtures/agent-malformed-decision-trace.js'
import { modelAliasesFor } from '../src/server/model-projection.js'
import type { JevRequest } from '../src/server/jev-client.js'

const session: FormSession = {
  sessionId: 'demo-expense-001',
  revision: 1,
  form: { platform: 'maycur-demo', formType: 'expense', schemaVersion: '1.0' },
  fields: [
    { fieldCode: 'expense_title', value: '上海客户交流差旅报销', assurance: 'verified' },
    { fieldCode: 'legal_entity', value: '每刻科技', assurance: 'verified' },
    { fieldCode: 'expense_department', value: '华东销售部', assurance: 'verified' },
    { fieldCode: 'project', value: '客户 A 交付项目', assurance: 'verified' },
    { fieldCode: 'currency', value: '人民币', assurance: 'verified' },
  ],
  subforms: [{
    subformCode: 'expense_details',
    rows: [
      { rowId: 'traffic-001', fields: [
        { fieldCode: 'expense_type', value: '交通费', assurance: 'verified' },
        { fieldCode: 'expense_date', value: '2026-08-12', assurance: 'verified' },
        { fieldCode: 'amount', value: 268, assurance: 'verified' },
        { fieldCode: 'description', value: '高铁票', assurance: 'verified' },
      ] },
      { rowId: 'meal-001', fields: [
        { fieldCode: 'expense_type', value: '餐饮费', assurance: 'verified' },
        { fieldCode: 'expense_date', value: '2026-08-13', assurance: 'verified' },
        { fieldCode: 'amount', value: 186, assurance: 'verified' },
        { fieldCode: 'description', value: '客户工作餐', assurance: 'verified' },
      ] },
    ],
  }],
  status: 'confirmed',
}

it('records bounded Agent projection metrics on every model call without changing model input', async () => {
  vi.stubEnv('AGENT_CONTEXT_PROJECTION_VARIANT', 'baseline')
  const current = observation('observation-projection-observability')
  const inputs: unknown[] = []
  const responses = [
    { tool_calls: [{ name: 'execute_page_action', id: 'projection-observability', args: { action: { type: 'click', target: current.elements[0]!.handle }, reason: '执行当前动作' } }] },
    {},
  ]
  const model = { bindTools: () => ({ invoke: async (input: unknown) => {
    inputs.push(input)
    return responses.shift()!
  } }) }
  const records: unknown[] = []
  const record = vi.spyOn(ModelObserver.prototype, 'record').mockImplementation(function(this: ModelObserver, value: unknown) {
    records.push(value)
  })
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, event => {
    if (event.type !== 'tool.request') return
    queueMicrotask(() => context.gateway.resolve(resultFor(event.message)))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })
  primeAgentContext(context, current)

  await core.run(context)
  record.mockRestore()

  const agentRecords = records.map(record => record as {
    purpose?: string; projectionVariant?: string; projectionEstimatedBytes?: number; projectionHistoryTransactionCount?: number; projectionHistoryDigestCount?: number; projectionOmissionReasons?: string[]
  }).filter(record => record.purpose === 'agent')
  expect(agentRecords).toHaveLength(2)
  for (const record of agentRecords) {
    expect(record.projectionVariant).toBe('baseline')
    expect(record.projectionEstimatedBytes).toBeGreaterThan(0)
    expect(record.projectionHistoryTransactionCount).toBeGreaterThanOrEqual(0)
    expect(record.projectionHistoryDigestCount).toBe(0)
    expect(record.projectionOmissionReasons).toEqual([])
  }
  expect(inputs).toHaveLength(2)
  expect(inputs.every(messages => Array.isArray(messages) && messages.length === 2)).toBe(true)
  expect(inputs.every(messages => JSON.stringify(messages).includes('estimatedTokens'))).toBe(true)
})

it.each([undefined, 'baseline', 'unrecognized'])('keeps the baseline Agent model input free of candidate history fields (%s)', async variant => {
  vi.stubEnv('AGENT_CONTEXT_PROJECTION_VARIANT', variant)
  const inputs: unknown[] = []
  const core = new AgentCore({
    maxSteps: 1,
    model: { bindTools: () => ({ invoke: async (input: unknown) => {
      inputs.push(input)
      return {}
    } }) } as never,
  })
  const context = core.createRun(session.sessionId, () => {}, {
    mode: 'agent', model: 'deepseek-v4-flash', thinking: false,
  })
  primeAgentContext(context, observation('baseline-current'))
  for (let index = 1; index <= 2; index += 1) {
    context.journal.recordAction({ type: 'input', targetId: `field-${index}`, value: `value-${index}` })
    context.journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
    context.journal.recordObservation({
      documentId: 'document-1', observationId: `baseline-history-${index}`, pageRevision: index + 1, elementCount: 1,
    })
  }
  context.journal.recordUserChange({ userTurnId: 'baseline-amendment', text: '保留最新修改', retiredGoalIds: [] })

  await core.run(context)

  const messages = inputs[0] as Array<{ content?: unknown }>
  const projection = JSON.parse(String(messages[1]?.content)) as {
    agentState: Record<string, unknown>
    agentHistory: unknown[]
    historyDigest?: unknown
  }
  expect(projection.agentHistory).toHaveLength(1)
  expect(projection).not.toHaveProperty('historyDigest')
  expect(projection.agentState).not.toHaveProperty('activeUserModifications')
})

it('preserves the pre-candidate projection shape for explicit baseline including journal history', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-baseline' })
  journal.startRun({ taskId: 'task-baseline', sessionId: 'session-baseline' })
  const initial = { documentId: 'document-1', observationId: 'initial', pageRevision: 1, elementCount: 1 }
  const readback = { ...initial, observationId: 'readback', pageRevision: 2 }
  journal.recordObservation(initial)
  journal.recordUserChange({ userTurnId: 'turn-2', text: 'Use revised value', retiredGoalIds: [] })
  journal.recordAction({ type: 'input', targetId: 'field-1', value: 'revised' })
  journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
  journal.recordObservation(readback)
  journal.annotateLatestTransaction({ semanticIntent: { targetId: 'stale-alias', purpose: 'revise' } })

  const projection = projectContext({
    taskInput: 'Fill field-1 with revised value', journal, projectionVariant: 'baseline',
    budget: { contextWindowTokens: 1_000, reserveTokens: 100, recentTransactionLimit: 1 },
  })

  expect(JSON.parse(JSON.stringify(projection))).toEqual({
    agentState: { userRequest: 'Fill field-1 with revised value', step: { current: 2, max: 1, remaining: 0 } },
    agentHistory: [{
      scope: { workspaceId: 'workspace-baseline', taskId: 'task-baseline', sessionId: 'session-baseline' },
      entries: [
        { type: 'action', sequence: 2, actionType: 'input', targetId: 'field-1', value: 'revised' },
        { type: 'action.result', sequence: 3, status: 'succeeded', dispatch: 'sent', effect: 'satisfied' },
        { type: 'observation', sequence: 4, ...readback },
      ],
      semanticIntent: { purpose: 'revise' },
    }],
    taskBaseline: initial,
    browserState: readback,
    estimatedTokens: expect.any(Number),
    withinBudget: true,
  })
  expect(journal.recentTransactions(1)[0]).toMatchObject({
    integrity: 'complete-action-result-observation', userModification: { text: 'Use revised value' },
  })
})

it.each([
  { name: 'all sent', dispatches: ['sent', 'sent'], completed: 1 },
  { name: 'one not-sent', dispatches: ['sent', 'not-sent'], completed: 0 },
  { name: 'one unknown', dispatches: ['sent', 'unknown'], completed: 0 },
  { name: 'one missing', dispatches: ['sent', undefined], completed: 0 },
] as const)('classifies a candidate digest as completed only when every result dispatch is sent ($name)', ({ dispatches, completed }) => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-dispatch' })
  journal.startRun({ taskId: 'task-dispatch', sessionId: 'session-dispatch' })
  journal.recordObservation({ documentId: 'document-1', observationId: 'initial', pageRevision: 1, elementCount: 2 })
  journal.recordActions([
    { type: 'input', targetId: 'field-1', value: 'one' },
    { type: 'input', targetId: 'field-2', value: 'two' },
  ])
  for (const dispatch of dispatches) {
    journal.recordActionResult({ status: 'succeeded', ...(dispatch ? { dispatch } : {}), effect: 'satisfied' })
  }
  journal.recordObservation({ documentId: 'document-1', observationId: 'first-readback', pageRevision: 2, elementCount: 2 })
  journal.recordAction({ type: 'click', targetId: 'continue' })
  journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
  journal.recordObservation({ documentId: 'document-1', observationId: 'latest-readback', pageRevision: 3, elementCount: 2 })

  const projection = projectContext({
    taskInput: 'Complete both fields', journal, projectionVariant: 'candidate',
    budget: { contextWindowTokens: 1_000, reserveTokens: 100, recentTransactionLimit: 1 },
  })

  expect(projection.historyDigest?.completedTransactions).toHaveLength(completed)
})

it('reports candidate digest transactions and never completes a not-sent result', async () => {
  vi.stubEnv('AGENT_CONTEXT_PROJECTION_VARIANT', 'candidate')
  const inputs: unknown[] = []
  const records: unknown[] = []
  const record = vi.spyOn(ModelObserver.prototype, 'record').mockImplementation(function(this: ModelObserver, value: unknown) {
    records.push(value)
  })
  const core = new AgentCore({
    maxSteps: 1,
    model: { bindTools: () => ({ invoke: async (input: unknown) => {
      inputs.push(input)
      return {}
    } }) } as never,
  })
  const context = core.createRun(session.sessionId, () => {}, {
    mode: 'agent', model: 'deepseek-v4-flash', thinking: false,
  })
  primeAgentContext(context, observation('candidate-current'))
  context.journal.recordAction({ type: 'click', targetId: 'blocked-save' })
  context.journal.recordActionResult({ status: 'succeeded', dispatch: 'not-sent', effect: 'satisfied' })
  context.journal.recordObservation({
    documentId: 'document-1', observationId: 'candidate-blocked', pageRevision: 2, elementCount: 1,
  })
  context.journal.recordAction({ type: 'click', targetId: 'sent-save' })
  context.journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
  context.journal.recordObservation({
    documentId: 'document-1', observationId: 'candidate-sent', pageRevision: 3, elementCount: 1,
  })

  try {
    await core.run(context)
  } finally {
    record.mockRestore()
  }

  const messages = inputs[0] as Array<{ content?: unknown }>
  const projection = JSON.parse(String(messages[1]?.content)) as {
    historyDigest?: { transactions: unknown[]; completedTransactions: unknown[] }
  }
  expect(projection.historyDigest?.transactions).toHaveLength(1)
  expect(projection.historyDigest?.completedTransactions).toEqual([])
  expect(records).toContainEqual(expect.objectContaining({
    purpose: 'agent', projectionVariant: 'candidate', projectionHistoryDigestCount: 1,
  }))
})

const observation = (observationId = 'observation-1'): PageObservation => ({
  page: {
    runtimeId: 'runtime-1', documentId: 'document-1', observationId,
    pageRevision: 1, url: 'http://127.0.0.1:5173/', title: '费用报销单',
  },
  state: 'ready', content: '费用报销单', validationErrors: [],
  elements: [
    '报销标题', '法人实体', '费用承担部门', '项目', '币种', '添加费用明细',
    '类型', '日期', '金额', '说明', '保存明细', '提交报销单',
  ].map((name, index) => ({
    handle: {
      documentId: 'document-1', observationId, pageRevision: 1,
      elementId: `element-${index}`,
    },
    tagName: 'unknown',
    affordances: [
      'click', 'input', 'select', 'scroll', 'pressKey', 'focus',
    ].map((action) => ({ action, source: 'declared', evidence: [{ kind: 'aria-widget-role' }] })) as PageObservation['elements'][number]['affordances'],
    availableActions: ['click', 'input', 'select', 'scroll', 'pressKey', 'focus'],
    accessibleName: name,
  })),
})

const dateRangeObservation = (
  observationId: string,
  pageRevision: number,
  optionFor: string | undefined,
  startValue = '',
  endValue = '',
): PageObservation => {
  const result = observation(observationId)
  result.page.pageRevision = pageRevision
  const control = (id: string, label: string, value: string) => ({
    id, label, ...(value ? { value } : {}), groupId: 'range-group',
  })
  result.elements = [
    {
      ...result.elements[0]!, tagName: 'input', role: 'input', accessibleName: '请选择开始时间',
      value: startValue, control: control('start-control', '请选择开始时间', startValue),
      affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }],
      availableActions: ['click'],
    },
    {
      ...result.elements[1]!, tagName: 'input', role: 'input', accessibleName: '请选择结束时间',
      value: endValue, control: control('end-control', '请选择结束时间', endValue),
      affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }],
      availableActions: ['click'],
    },
    ...(optionFor ? [{
      handle: { documentId: 'document-1', observationId, pageRevision, elementId: 'date-11' },
      tagName: 'td', role: 'gridcell', accessibleName: '11', optionFor,
      affordances: [{ action: 'click' as const, source: 'declared' as const, evidence: [{ kind: 'aria-widget-role' as const }] }],
      availableActions: ['click' as const],
    }] : []),
  ] as PageObservation['elements']
  return result
}

const selectObservation = (observationId = 'observation-1'): PageObservation => {
  const result = observation(observationId)
  result.elements[1] = {
    ...result.elements[1]!,
    choices: [{ text: '每刻科技', value: 'maycur', disabled: false }],
  }
  return result
}

const duplicateNameObservation = (observationId = 'observation-1'): PageObservation => {
  const result = observation(observationId)
  for (const index of [0, 1]) {
    result.elements[index] = {
      ...result.elements[index]!,
      role: 'combobox',
      accessibleName: '项目',
      choices: [{ text: '每刻科技', value: 'maycur', disabled: false }],
    }
  }
  return result
}

const primeAgentContext = (
  context: ReturnType<AgentCore['createRun']>,
  current: PageObservation = observation(),
): void => {
  context.latestObservation = current
  context.modelAliases = modelAliasesFor(current)
  context.observationConsumed = true
  context.journal.recordObservation({
    documentId: current.page.documentId,
    observationId: current.page.observationId,
    pageRevision: current.page.pageRevision,
    elementCount: current.elements.length,
  })
}

const nestedDuplicateActionObservation = (observationId = 'observation-1'): PageObservation => {
  const result = observation(observationId)
  const parent = {
    ...result.elements[9]!,
    tagName: 'div', role: 'div', accessibleName: '说明',
    affordances: [{ action: 'click', source: 'inferred', evidence: [
      { kind: 'active-surface' }, { kind: 'hit-test-contained' }, { kind: 'repeated-sibling-group' },
    ] }],
    availableActions: ['click'],
  } satisfies PageObservation['elements'][number]
  const child = {
    ...parent,
    handle: { ...parent.handle, elementId: 'description-editor' },
    parentHandle: parent.handle,
    relation: 'contains' as const,
    value: '',
    affordances: [
      { action: 'input' as const, source: 'native' as const, evidence: [{ kind: 'native-editable' as const }] },
      { action: 'focus' as const, source: 'native' as const, evidence: [{ kind: 'native-element' as const }] },
      { action: 'click' as const, source: 'inferred' as const, evidence: [
        { kind: 'active-surface' as const }, { kind: 'hit-test-contained' as const }, { kind: 'named-local-boundary' as const },
      ] },
    ],
    availableActions: ['input', 'focus', 'click'] as const,
  } satisfies PageObservation['elements'][number]
  result.elements.splice(9, 1, parent, child)
  return result
}

const cityPickerObservation = (observationId = 'observation-2'): PageObservation => {
  const result = observation(observationId)
  result.elements.push({
    handle: {
      documentId: 'document-1', observationId, pageRevision: 1, elementId: 'city-beijing',
    },
    tagName: 'div', role: 'option', accessibleName: '北京市',
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
    availableActions: ['click'],
  })
  return result
}

const servers: Server[] = []
const defaultRuntimeExecution = { mode: 'scripted', formSession: session } as const
type RuntimeRunExecution = typeof defaultRuntimeExecution | {
  mode: 'agent'
  model: 'deepseek-v4-pro' | 'deepseek-v4-flash'
  thinking: boolean
  taskInput: string
}

it('keeps the page collaboration prompt generic, grounded, efficient, and bounded', () => {
  expect(systemPrompt).toContain('用户任务定义本次目标')
  expect(systemPrompt).toContain('agentState.userRequest 是不可改写的任务契约')
  expect(systemPrompt).toContain('evaluationPreviousGoal、memory、nextGoal、message、reason 和 actions 都不得新增、删除或替换用户明确表达的业务对象、类型和限定词')
  expect(systemPrompt).toContain('候选出现前不得提前补成更具体的业务类型')
  expect(systemPrompt).toContain('候选出现后，可以选择保留用户显式对象词且由其他显式任务上下文唯一支持的候选')
  expect(systemPrompt).toContain('不得仅靠场景联想选择省略或替换该对象词的候选')
  expect(systemPrompt).toContain('返回前逐项与 userRequest 对照')
  expect(systemPrompt).toContain('agentHistory 只是可纠错的执行笔记')
  expect(systemPrompt).toContain('与 userRequest 冲突时以 userRequest 为准')
  expect(systemPrompt).toContain('用户明确提供的对象、类型、动作和约束在理解、记忆、规划和执行中保持原意')
  expect(systemPrompt).toContain('需要把用户原词改写为另一业务类型时 ask_user')
  expect(systemPrompt).toContain('browserState 是当前页面事实')
  expect(systemPrompt).toMatch(/browserState[\s\S]*不可信[\s\S]*userRequest/)
  expect(systemPrompt).toContain('当前 browserState 优先于旧句柄和旧页面状态')
  expect(systemPrompt).toContain('用户明确提供的文本、数值和选项在写入页面时原样保留')
  expect(systemPrompt).toContain('与当前可见字段语义唯一匹配的具体值直接使用')
  expect(systemPrompt).toContain('只在缺少必要信息或存在多个合理映射时 ask_user')
  expect(systemPrompt).toContain('state.required=true 且值未完成时，任务尚未完成')
  expect(systemPrompt).not.toContain('choices 中的 value 或 text')
  expect(systemPrompt).toContain('互不依赖的原生输入和原生下拉动作可以组成一个批次')
  expect(systemPrompt).toMatch(/rejected、stale[\s\S]*不同动作/)
  expect(systemPrompt).toContain('可基于最新页面受控重试一次')
  expect(systemPrompt).toContain('requiresAuthorization=true 的动作只在用户明确要求时提出一次')
  expect(systemPrompt).toContain('不根据按钮文案或具体业务名称硬编码')
  expect(systemPrompt).not.toContain('succeeded 表示动作已经派发')
  expect(systemPrompt).not.toContain('未明确要求高副作用动作时，直接返回 ready_for_submit')
  expect(systemPrompt).toContain('Runtime 的协议、授权和安全结果是最终边界')
  expect(systemPrompt).toContain('不为重复确认而额外操作页面')
  expect(systemPrompt).not.toMatch(/差旅|报销|发票|票据|金额|币种|法人实体|收款账户|业务 Skill|个人 Skill/)
})

it('gives Agent inference only the user task, never the seeded FormSession', () => {
  const prompt = agentTaskMessage('把报销标题改成客户 A 会议差旅')

  expect(prompt).toBe('用户任务：把报销标题改成客户 A 会议差旅')
  expect(prompt).not.toContain('FormSession')
  expect(prompt).not.toContain(session.fields[0]!.value as string)
})

it('adds a generic human handoff as a subordinate prompt hint', () => {
  const prompt = agentTaskMessage('继续填写行程', {
    entries: [{
      eventType: 'change',
      target: { name: '出发地', role: 'combobox' },
      finalState: '已选择 北京',
    }],
  })

  expect(prompt).toContain('人工接管摘要')
  expect(prompt).toContain('当前页面观察和当前句柄优先')
  expect(prompt).toContain('出发地')
  expect(prompt).not.toContain('FormSession')
})

it('creates an Agent run from only a generic runtime session id', () => {
  const core = new AgentCore()
  const context = core.createRun(
    'runtime-session-1' as never,
    () => undefined,
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '观察当前页面并填写用户明确给出的信息',
  )

  expect(context.session).toEqual({
    sessionId: 'runtime-session-1', revision: 0, status: 'executing',
  })
  expect(context.taskInput).toBe('观察当前页面并填写用户明确给出的信息')
})

it('reuses one workspace Journal across runs without allowing stale actions before a new observation', () => {
  const core = new AgentCore()
  const first = core.createRun(
    'runtime-session-a' as never,
    () => undefined,
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    undefined,
    undefined,
    undefined,
    'workspace-1',
    'task-a',
  )
  first.journal.replaceCheckpoint({ revision: 1, completedActions: ['click'] })

  const second = core.createRun(
    'runtime-session-b' as never,
    () => undefined,
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    undefined,
    undefined,
    undefined,
    'workspace-1',
    'task-b',
  )

  expect(second.journal).toBe(first.journal)
  expect(second.journal.checkpoint()).toBeUndefined()
  expect(second.journal.canDispatchAction()).toBe(false)
})

it('summarizes Agent page work as stages instead of one line per tool call', () => {
  expect(summarizeAgentProgress({ executedActions: 7 })).toEqual([
    '已完成页面协作\n已完成 7 项页面操作；请在原页面检查后自行提交',
  ])
})

it('reports Agent page observation and action progress as each tool call runs', async () => {
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle },
        reason: '当前页面中已找到报销标题，点击后可继续填写。',
      }, id: 'click-1' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const activities: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => {
      if (event.type === 'tool.request') requests.push(event.message)
    },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '点击报销标题',
    (text) => activities.push(text),
  )
  primeAgentContext(context)

  const running = core.run(context)
  await waitFor(() => requests.length === 1)
  expect(activities).toContainEqual(expect.stringMatching(
    /^正在点击：报销标题\n证据：declared \/ aria-widget-role\n模型用量：调用 #1；/,
  ))
  expect(activities.join('\n')).not.toContain('点击后可继续填写')

  expect(context.gateway.resolve(resultFor(requests[0]!))).toBe(true)
  await running
  expect(activities).toContain('已完成：点击 报销标题')
})

it('waits and re-observes when expected page content has not loaded', async () => {
  const shell = observation('observation-shell')
  shell.content = '差旅申请单编辑页'
  shell.elements = shell.elements.slice(0, 1).map((element) => ({
    ...element,
    availableActions: ['click'],
    affordances: (element.affordances ?? []).filter((item) => item.action === 'click'),
  }))
  const loaded = observation('observation-loaded')
  const core = new AgentCore({
    pageWaitMs: 1,
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'wait_page', args: {}, id: 'wait-travel-form' }],
      [{ name: 'finish_task', args: { kind: 'ready_for_submit', message: '页面已加载' }, id: 'finish-after-wait' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(
    session.sessionId,
    (event) => {
      if (event.type !== 'tool.request') return
      requests.push(event.message)
      queueMicrotask(() => context.gateway.resolve({
        protocolVersion: 1,
        sessionId: event.message.sessionId,
        requestId: event.message.requestId,
        type: 'page.observe.result',
        payload: { result: { status: 'succeeded', observation: loaded } },
      }))
    },
    { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
    '创建差旅申请',
  )
  primeAgentContext(context, shell)

  await core.run(context)

  expect(requests.map((request) => request.type)).toEqual(['page.observe.request'])
  expect(context.latestObservation?.page.observationId).toBe('observation-loaded')
  expect(context.observationConsumed).toBe(true)
})

it('supports wait_page in structured Agent decisions', async () => {
  const shell = observation('structured-shell')
  const loaded = observation('structured-loaded')
  let modelCalls = 0
  const decision = () => {
    modelCalls += 1
    return {
      evaluationPreviousGoal: 'success',
      memory: '页面刚进入差旅申请编辑页',
      nextGoal: modelCalls === 1 ? '等待表单加载' : '继续填写表单',
      kind: modelCalls === 1 ? 'wait_page' as const : 'ready_for_submit' as const,
      message: modelCalls === 1 ? '' : '页面已加载',
      actions: [],
      target: '',
      questionId: '',
      question: '',
      options: [],
      allowFreeText: false,
    }
  }
  const core = new AgentCore({
    structuredDecisions: true,
    pageWaitMs: 1,
    model: {
      bindTools: vi.fn(() => ({
        invoke: async () => ({
          tool_calls: [{
            name: 'agent_decision',
            args: JSON.stringify(decision()),
          }],
        }),
      })),
    } as never,
  })
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(
    session.sessionId,
    (event) => {
      if (event.type !== 'tool.request') return
      requests.push(event.message)
      queueMicrotask(() => context.gateway.resolve({
        protocolVersion: 1,
        sessionId: event.message.sessionId,
        requestId: event.message.requestId,
        type: 'page.observe.result',
        payload: { result: { status: 'succeeded', observation: loaded } },
      }))
    },
    { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
    '创建差旅申请',
  )
  primeAgentContext(context, shell)

  await core.run(context)

  expect(requests).toHaveLength(1)
  expect(context.latestObservation?.page.observationId).toBe('structured-loaded')
})

it('executes a valid page action when the model omits its optional explanation', async () => {
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-without-reason' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle },
      }, id: 'click-without-reason' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '点击报销标题',
  )

  const running = core.run(context)
  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve(resultFor(requests[0]!))).toBe(true)
  await waitFor(() => requests.length === 2)
  expect(requests[1]?.type).toBe('page.execute.request')
  expect(context.gateway.resolve(resultFor(requests[1]!))).toBe(true)
  await expect(running).resolves.toBeUndefined()
})

it('shows the model call usage beneath the activity it selected', async () => {
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle }, reason: '点击标题',
      }, id: 'usage-action' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const activities: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '观察当前页面',
    (text) => activities.push(text),
  )
  primeAgentContext(context)
  const running = core.run(context)

  await waitFor(() => requests.length === 1)
  expect(activities).toContainEqual(expect.stringMatching(
    /^正在点击：报销标题\n证据：declared \/ aria-widget-role\n模型用量：调用 #1；耗时 \d+(?:\.\d)?s；输入 .+；输出 .+；Token 用量未返回；上下文 \d+ 条$/,
  ))
  expect(context.gateway.resolve(resultFor(requests[0]!))).toBe(true)
  await running
})

it('uses provider token metadata when LangChain puts it on the response message', async () => {
  const model = new FakeToolCallingModel()
  const generate = vi.spyOn(FakeToolCallingModel.prototype, '_generate').mockResolvedValueOnce({
    generations: [{
      text: '',
      message: new AIMessage({
        content: '',
        tool_calls: [{ name: 'execute_page_action', args: {
          action: { type: 'click', target: observation().elements[0]!.handle }, reason: '点击标题',
        }, id: 'provider-usage-action' }],
        usage_metadata: { input_tokens: 321, output_tokens: 45, total_tokens: 366 },
      }),
    }],
    llmOutput: {},
  })
  const core = new AgentCore({ model })
  const requests: ToolMessage[] = []
  const activities: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '观察当前页面',
    (text) => activities.push(text),
  )
  primeAgentContext(context)
  const running = core.run(context)

  try {
    await waitFor(() => requests.length === 1)
    expect(activities).toContainEqual(expect.stringMatching(
      /^正在点击：报销标题\n证据：declared \/ aria-widget-role\n模型用量：调用 #1；耗时 \d+(?:\.\d)?s；输入 321 tokens；输出 45 tokens；累计 366 tokens/,
    ))
    expect(context.gateway.resolve(resultFor(requests[0]!))).toBe(true)
    await running
  } finally {
    generate.mockRestore()
  }
})

it('reports the final model usage when the agent finishes without a page operation', async () => {
  const core = new AgentCore({ model: new FakeToolCallingModel({ toolCalls: [[]] }) })
  const activities: string[] = []
  const context = core.createRun(
    session.sessionId,
    () => undefined,
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '观察当前页面',
    (text) => activities.push(text),
  )
  primeAgentContext(context)

  await core.run(context)

  expect(activities).toContainEqual(expect.stringMatching(
    /^模型判断完成 1 次\n调用 #1 \d+(?:\.\d)?s$/,
  ))
})

it('records the input usage when a model call fails before producing output', async () => {
  const model = new FakeToolCallingModel()
  const generate = vi.spyOn(FakeToolCallingModel.prototype, '_generate')
    .mockRejectedValueOnce(new Error('model service unavailable'))
  const core = new AgentCore({ model })
  const activities: string[] = []
  const events: AgentEvent[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => events.push(event),
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '观察当前页面',
    (text) => activities.push(text),
  )
  primeAgentContext(context)

  try {
    await core.run(context)
  } finally {
    generate.mockRestore()
  }

  expect(activities).toContainEqual(expect.stringMatching(
    /^模型调用失败\n模型用量：调用 #1；耗时 \d+(?:\.\d)?s；输入 .+；输出未产生；请求失败：model service unavailable；上下文 \d+ 条$/,
  ))
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.failed', message: 'model service unavailable' }))
})

it('compacts the Journal checkpoint and retries one context-length model failure without dispatching a page tool', async () => {
  const invoke = vi.fn()
    .mockRejectedValueOnce(new Error('context length exceeded'))
    .mockResolvedValueOnce({ tool_calls: [] })
  const summarize = vi.fn().mockResolvedValue({
    content: JSON.stringify({
      goal: 'Complete the current page task',
      confirmedState: 'No page tool has been dispatched',
      completedActions: [],
      blockedOrFailedActions: [],
      pendingWork: ['Observe the page'],
      nextStep: 'Observe the current page',
    }),
  })
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke }), invoke: summarize } as never,
  })
  const events: AgentEvent[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => events.push(event),
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '观察当前页面',
  )
  primeAgentContext(context)

  await core.run(context)

  expect(invoke).toHaveBeenCalledTimes(2)
  expect(summarize).toHaveBeenCalledTimes(1)
  expect(events.filter((event) => event.type === 'tool.request')).toEqual([])
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
  expect(context.journal.checkpoint()).toMatchObject({
    revision: 1,
    goal: 'Complete the current page task',
  })
})

it('publishes CONTEXT_EXHAUSTED after the compacted retry also overflows', async () => {
  const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const invoke = vi.fn().mockRejectedValue(new Error('context length exceeded'))
  const core = new AgentCore({
    model: {
      bindTools: () => ({ invoke }),
      invoke: async () => ({ content: JSON.stringify({
        goal: 'Complete the current page task', confirmedState: '', completedActions: [],
        blockedOrFailedActions: [], pendingWork: [], nextStep: 'Observe the current page',
      }) }),
    } as never,
  })
  const events: AgentEvent[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => events.push(event),
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '观察当前页面',
  )
  primeAgentContext(context)

  try {
    await core.run(context)

    expect(invoke).toHaveBeenCalledTimes(2)
    expect(events).toContainEqual(expect.objectContaining({ type: 'task.failed', message: 'Model context is exhausted after one compaction retry' }))
    const logged = write.mock.calls.map(([line]) => JSON.parse(String(line)))
    expect(logged).toContainEqual(expect.objectContaining({
      event: 'run.terminal', status: 'failed', failureCode: 'CONTEXT_EXHAUSTED',
    }))
  } finally {
    write.mockRestore()
  }
})

it('routes a same-named structural menu to its unique clickable menu item', async () => {
  const current = observation('observation-menu')
  const menu = {
    ...current.elements[0]!, handle: { ...current.elements[0]!.handle, elementId: 'expense-menu' },
    tagName: 'ul', role: 'menu', accessibleName: '新建费用',
    affordances: [{ action: 'pressKey' as const, source: 'declared' as const, evidence: [{ kind: 'aria-widget-role' as const }] }],
    availableActions: ['pressKey' as const],
  }
  const item = {
    ...menu, handle: { ...menu.handle, elementId: 'new-expense' },
    tagName: 'li', role: 'menuitem', parentHandle: menu.handle, relation: 'contains' as const,
    affordances: [{ action: 'click' as const, source: 'declared' as const, evidence: [{ kind: 'aria-widget-role' as const }] }],
    availableActions: ['click' as const],
  }
  current.elements = [menu, item]
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-menu' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: menu.handle },
        reason: '菜单中出现新建费用入口。',
      }, id: 'new-expense' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '新建费用',
  )
  const running = core.run(context)

  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[0]!.requestId,
    type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: current } },
  })).toBe(true)
  await waitFor(() => requests.length === 2)
  expect(requests[1]!.payload).toMatchObject({ action: { type: 'click', target: item.handle } })
  expect(context.gateway.resolve(resultFor(requests[1]!))).toBe(true)
  await running
})

it('terminates a swallowed repeated-observe tool error instead of requesting more model turns', async () => {
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-loop-1' }],
      [{ name: 'observe_page', args: {}, id: 'observe-loop-2' }],
      [{ name: 'observe_page', args: {}, id: 'observe-loop-3' }],
      [{ name: 'observe_page', args: {}, id: 'observe-loop-4' }],
      [{ name: 'observe_page', args: {}, id: 'observe-loop-5' }],
    ] }),
  })
  const requests: ToolMessage[] = []
  const events: AgentEvent[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => {
      events.push(event)
      if (event.type === 'tool.request') requests.push(event.message)
    },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '观察当前页面',
  )
  primeAgentContext(context)

  await core.run(context)

  expect(requests).toHaveLength(0)
  expect(events).toContainEqual(expect.objectContaining({
    type: 'task.failed',
    message: '模型在同一页面状态重复观察，已停止无效循环',
  }))
})

it('repairs a malformed decision once with error feedback and only the agent_decision tool', async () => {
  const validWireDecision = {
    evaluationPreviousGoal: 'success', memory: '页面已经检查', nextGoal: '',
    kind: 'ready_for_submit', message: '页面已准备好', actions: [], target: '', questionId: '', question: '', options: [], allowFreeText: false,
  }
  const structuredInvoke = vi.fn<(input: unknown) => Promise<unknown>>()
    .mockResolvedValueOnce(malformedDecisionTraceFixture.response.raw)
    .mockResolvedValueOnce({ tool_calls: [{ id: 'decision-repaired', name: 'agent_decision', args: JSON.stringify(validWireDecision) }] })
  const bindTools = vi.fn((_tools: unknown[], _options?: unknown) => ({ invoke: structuredInvoke }))
  const withStructuredOutput = vi.fn()
  const core = new AgentCore({
    structuredDecisions: true,
    model: {
      withStructuredOutput,
      bindTools,
    } as never,
  })
  const requests: ToolMessage[] = []
  const events: AgentEvent[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => {
      events.push(event)
      if (event.type === 'tool.request') requests.push(event.message)
    },
    { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
    '观察当前页面',
  )

  const running = core.run(context)
  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve(resultFor(requests[0]!))).toBe(true)
  await running

  expect(structuredInvoke).toHaveBeenCalledTimes(2)
  expect(withStructuredOutput).not.toHaveBeenCalled()
  expect(bindTools).toHaveBeenCalledTimes(1)
  expect(bindTools.mock.calls[0]![0]).toEqual([expect.objectContaining({ name: 'agent_decision' })])
  expect(bindTools.mock.calls[0]![1]).toMatchObject({ tool_choice: 'agent_decision' })
  const firstInput = structuredInvoke.mock.calls[0]![0]
  const secondInput = structuredInvoke.mock.calls[1]![0] as HumanMessage[]
  expect(secondInput).not.toEqual(firstInput)
  expect(String(secondInput.at(-1)!.content)).toContain('invalid_json')
  expect(String(secondInput.at(-1)!.content)).toContain(malformedDecisionTraceFixture.rawArguments)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('binds the decision tool with auto while thinking is enabled, since DeepSeek rejects a forced tool choice', async () => {
  const wire = {
    evaluationPreviousGoal: 'success', memory: '已观察', nextGoal: '',
    kind: 'ready_for_submit', message: '页面已准备好', actions: [], target: '', questionId: '', question: '', options: [], allowFreeText: false,
  }
  const invoke = vi.fn(async () => ({ tool_calls: [{ id: 'thinking-auto', name: 'agent_decision', args: JSON.stringify(wire) }] }))
  const bindTools = vi.fn((_tools: unknown[], _options?: unknown) => ({ invoke }))
  const core = new AgentCore({ structuredDecisions: true, pageWaitMs: 1, model: { bindTools } as never })
  const context = core.createRun(
    session.sessionId,
    (event) => {
      if (event.type !== 'tool.request') return
      queueMicrotask(() => context.gateway.resolve(resultFor(event.message)))
    },
    { mode: 'agent', model: 'deepseek-v4-flash', thinking: true },
    '观察当前页面',
  )

  await core.run(context)

  expect(bindTools.mock.calls.filter(call => (call[1] as { tool_choice?: string } | undefined)?.tool_choice === 'auto')).toHaveLength(2)
  expect(bindTools.mock.calls.every(call => (call[1] as { tool_choice?: string } | undefined)?.tool_choice === 'auto')).toBe(true)
})


it('fails after one structured repair attempt without dispatching a page action', async () => {
  const structuredInvoke = vi.fn<(input: unknown) => Promise<unknown>>()
    .mockResolvedValue(malformedDecisionTraceFixture.response.raw)
  const bindTools = vi.fn((_tools: unknown[], _options?: unknown) => ({ invoke: structuredInvoke }))
  const withStructuredOutput = vi.fn()
  const core = new AgentCore({
    structuredDecisions: true,
    model: { withStructuredOutput, bindTools } as never,
  })
  const requests: ToolMessage[] = []
  const events: AgentEvent[] = []
  const context = core.createRun(session.sessionId, (event) => {
    events.push(event)
    if (event.type === 'tool.request') requests.push(event.message)
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })

  const running = core.run(context)
  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve(resultFor(requests[0]!))).toBe(true)
  await running

  expect(structuredInvoke).toHaveBeenCalledTimes(2)
  expect(withStructuredOutput).not.toHaveBeenCalled()
  expect(bindTools).toHaveBeenCalledTimes(1)
  expect(requests.filter((request) => request.type !== 'page.observe.request')).toEqual([])
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('awaits pending model observations at an Agent terminal boundary', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const releases: Array<() => void> = []
  const fetch = vi.fn(() => new Promise<Response>((resolve) => {
    releases.push(() => resolve(new Response('{}', { status: 200 })))
  }))
  vi.stubGlobal('fetch', fetch)
  const decision = {
    evaluationPreviousGoal: 'success', memory: '页面已经检查', nextGoal: '',
    kind: 'ready_for_submit', message: '页面已准备好', actions: [], target: '', questionId: '', question: '', options: [], allowFreeText: false,
  }
  const core = new AgentCore({
    structuredDecisions: true,
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{ id: 'terminal', name: 'agent_decision', args: JSON.stringify(decision) }] }) }) } as never,
  })
  const context = core.createRun(session.sessionId, () => {}, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })
  primeAgentContext(context)
  let settled = false
  const running = core.run(context).then(() => { settled = true })

  await waitFor(() => fetch.mock.calls.length === 2)
  expect(settled).toBe(false)
  releases.forEach(release => release())
  await running
  expect(settled).toBe(true)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('records a structured provider failure once', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  vi.stubGlobal('fetch', fetch)
  const core = new AgentCore({
    structuredDecisions: true,
    model: { bindTools: () => ({ invoke: async () => { throw new Error('provider unavailable') } }) } as never,
  })
  const context = core.createRun(session.sessionId, () => {}, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })
  primeAgentContext(context)

  await core.run(context)

  expect(fetch).toHaveBeenCalledTimes(2)
  expect(String(fetch.mock.calls[0]![0])).toContain('/api/public/otel/v1/traces')
  const payload = JSON.parse(String(fetch.mock.calls[0]![1]?.body)) as {
    resourceSpans?: Array<{ scopeSpans?: Array<{ spans?: Array<{ name?: string; status?: { code?: number; message?: string } }> }> }>
  }
  const spans = payload.resourceSpans?.flatMap((resource) => resource.scopeSpans ?? [])
    .flatMap((scope) => scope.spans ?? []) ?? []
  expect(spans.filter(span => span.name === 'llm.agent')).toHaveLength(1)
  const rootPayload = JSON.parse(String(fetch.mock.calls[1]![1]?.body))
  expect(rootPayload.resourceSpans[0].scopeSpans[0].spans).toEqual([expect.objectContaining({ name: 'maycur-agent-run', status: expect.objectContaining({ code: 2 }) })])
  expect(spans).toContainEqual(expect.objectContaining({
    name: 'llm.agent',
    status: expect.objectContaining({ code: 2, message: 'provider unavailable' }),
  }))
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('reaches the Agent terminal state when model ingestion stalls', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  vi.stubEnv('LANGFUSE_INGESTION_TIMEOUT_MS', '10')
  let signal: AbortSignal | undefined
  vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
    signal = init?.signal ?? undefined
    return new Promise<Response>(() => {})
  }))
  const decision = {
    evaluationPreviousGoal: 'success', memory: '页面已经检查', nextGoal: '',
    kind: 'ready_for_submit', message: '页面已准备好', actions: [], target: '', questionId: '', question: '', options: [], allowFreeText: false,
  }
  const events: AgentEvent[] = []
  const core = new AgentCore({
    structuredDecisions: true,
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{ id: 'terminal-stalled', name: 'agent_decision', args: JSON.stringify(decision) }] }) }) } as never,
  })
  const context = core.createRun(session.sessionId, (event) => events.push(event), { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })
  primeAgentContext(context)

  const result = await Promise.race([
    core.run(context).then(() => 'settled'),
    new Promise<'timed-out'>((resolve) => setTimeout(() => resolve('timed-out'), 200)),
  ])

  expect(result).toBe('settled')
  expect(signal?.aborted).toBe(true)
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('reports an unconfirmed effect as an executed action with its latest observation', async () => {
  const first = observation('observation-1')
  const picker = cityPickerObservation()
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: first.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: first.elements[0]!.handle, key: 'expanded', equals: true },
        }, reason: '点击后查看最新页面的可操作元素。',
      }, id: 'open-picker' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const activities: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '打开城市选择器',
    (text) => activities.push(text),
  )
  primeAgentContext(context, first)
  const running = core.run(context)

  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[0]!.requestId,
    type: 'page.execute.result',
    payload: { result: {
      status: 'succeeded', message: 'Action completed', dispatch: 'sent', effect: 'not-observed',
      execution: { strategy: 'fallback', attempts: 2 },
      evidence: [{ kind: 'event-dispatched' }], observation: picker,
    } },
  })).toBe(true)
  await running

  expect(context.latestObservation).toStrictEqual(picker)
  expect(activities).toContain('已执行：点击 报销标题\n常规方式未派发；已改用兼容交互方式。\n预期变化尚未从 DOM 确认，正基于最新页面继续判断')
  expect(activities).not.toContain('未完成：点击 报销标题')
})

it('does not describe opening a combobox as completing a choice', async () => {
  const first = observation('observation-1')
  first.elements[6] = {
    ...first.elements[6]!, role: 'combobox', state: { expanded: false },
  }
  const expanded = observation('observation-2')
  expanded.elements[6] = {
    ...expanded.elements[6]!, role: 'combobox', state: { expanded: true },
  }
  expanded.elements.push({
    handle: { documentId: 'document-1', observationId: 'observation-2', pageRevision: 1, elementId: 'traffic-option' },
    tagName: 'div', role: 'option', accessibleName: '交通费',
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
    availableActions: ['click'],
  })
  const plannedCalls = [
      [{ name: 'observe_page', args: {}, id: 'observe-combobox' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'pressKey', target: first.elements[6]!.handle, key: 'Enter' },
        reason: '类型控件可接收键盘动作。',
      }, id: 'open-combobox' }],
      [],
    ]
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: plannedCalls.shift() }) }) } as never,
  })
  const requests: ToolMessage[] = []
  const activities: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '选择交通费',
    (text) => activities.push(text),
  )
  const running = core.run(context)

  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[0]!.requestId,
    type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: first } },
  })).toBe(true)
  await waitFor(() => requests.length === 2)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[1]!.requestId,
    type: 'page.execute.result',
    payload: { result: {
      status: 'succeeded', message: 'Action completed', dispatch: 'sent', effect: 'not-applicable',
      evidence: [{ kind: 'event-dispatched' }], observation: expanded,
    } },
  })).toBe(true)
  await running

  expect(requests).toHaveLength(2)
  expect(activities).toContainEqual(expect.stringMatching(/^已调整操作：类型\n键盘操作不适用，改为点击以打开候选项/))
  expect(activities).toContainEqual(expect.stringMatching(/^已打开候选项：类型\n请从最新页面中的选项完成选择/))
  expect(context.waitingForUser).toBe(true)
})

it('recovers a combobox key request by clicking the uniquely task-named visible option', async () => {
  const initial = observation('observation-initial')
  initial.elements[6] = {
    ...initial.elements[6]!, role: 'combobox', state: { expanded: false },
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
    availableActions: ['click'],
  }
  const current = observation('observation-options')
  current.elements[6] = {
    ...current.elements[6]!, role: 'combobox', state: { expanded: true },
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
    availableActions: ['click'],
  }
  const dining = {
    handle: { documentId: 'document-1', observationId: 'observation-options', pageRevision: 1, elementId: 'dining-option' },
    tagName: 'div', role: 'option', accessibleName: '餐饮费',
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
    availableActions: ['click'],
  } satisfies PageObservation['elements'][number]
  current.elements.push(dining)
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-options' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: initial.elements[6]!.handle },
        reason: '点击类型以显示可选费用。',
      }, id: 'open-combobox' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'pressKey', target: current.elements[6]!.handle, key: 'Enter' },
        reason: '尝试用键盘选择餐饮费。',
      }, id: 'invalid-combobox-key' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '选择餐饮费',
  )
  const running = core.run(context)

  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[0]!.requestId,
    type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: initial } },
  })).toBe(true)
  await waitFor(() => requests.length === 2)
  expect(requests[1]).toMatchObject({ payload: { action: {
    type: 'click', target: initial.elements[6]!.handle,
  } } })
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[1]!.requestId,
    type: 'page.execute.result', payload: { result: {
      status: 'succeeded', message: 'Action completed', dispatch: 'sent', effect: 'not-applicable',
      evidence: [{ kind: 'event-dispatched' }], observation: current,
    } },
  })).toBe(true)
  await waitFor(() => requests.length === 3)
  expect(requests[2]).toMatchObject({ payload: { action: {
    type: 'click', target: dining.handle,
  } } })
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[2]!.requestId,
    type: 'page.execute.result', payload: { result: {
      status: 'succeeded', message: 'Action completed', dispatch: 'sent', effect: 'not-applicable',
      evidence: [{ kind: 'event-dispatched' }], observation: observation('observation-selected'),
    } },
  })).toBe(true)
  await running
})

it('chooses the uniquely task-named option instead of re-clicking an expanded combobox', async () => {
  const expanded = observation('observation-expanded')
  expanded.elements[6] = {
    ...expanded.elements[6]!, role: 'combobox', state: { expanded: true },
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
    availableActions: ['click'],
  }
  const dining = {
    handle: { documentId: 'document-1', observationId: 'observation-expanded', pageRevision: 1, elementId: 'dining-option' },
    tagName: 'div', role: 'option', accessibleName: '餐饮费',
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
    availableActions: ['click'],
  } satisfies PageObservation['elements'][number]
  expanded.elements.push(dining)
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-expanded-combobox' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: expanded.elements[6]!.handle },
        reason: '尝试继续选择餐饮费。',
      }, id: 'repeat-expanded-combobox' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '选择餐饮费',
  )
  const running = core.run(context)

  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[0]!.requestId,
    type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: expanded } },
  })).toBe(true)
  await waitFor(() => requests.length === 2)
  expect(requests[1]).toMatchObject({ payload: { action: { type: 'click', target: dining.handle } } })
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[1]!.requestId,
    type: 'page.execute.result', payload: { result: {
      status: 'succeeded', message: 'Action completed', dispatch: 'sent', effect: 'not-applicable',
      evidence: [{ kind: 'event-dispatched' }], observation: observation('observation-selected'),
    } },
  })).toBe(true)
  await running
})

it('opens a closed combobox by clicking it when the model requests an unavailable key action', async () => {
  const current = observation('observation-closed-combobox')
  current.elements[6] = {
    ...current.elements[6]!, role: 'combobox', state: { expanded: false },
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
    availableActions: ['click'],
  }
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-closed-combobox' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'pressKey', target: current.elements[6]!.handle, key: 'Enter' },
        reason: '尝试打开类型候选项。',
      }, id: 'open-combobox-with-key' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '选择餐饮费',
  )
  const running = core.run(context)

  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[0]!.requestId,
    type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: current } },
  })).toBe(true)
  await waitFor(() => requests.length === 2)
  expect(requests[1]).toMatchObject({ payload: { action: {
    type: 'click', target: current.elements[6]!.handle,
  } } })
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[1]!.requestId,
    type: 'page.execute.result', payload: { result: {
      status: 'succeeded', message: 'Action completed', dispatch: 'sent', effect: 'not-applicable',
      evidence: [{ kind: 'event-dispatched' }], observation: observation('observation-options-open'),
    } },
  })).toBe(true)
  await running
})

it('does not send an action that is absent from the target affordances', async () => {
  const observed = observation()
  observed.elements[0] = {
    ...observed.elements[0]!,
    affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }],
    availableActions: ['click'],
  }
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-affordance' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: observed.elements[0]!.handle, value: 'x' }, reason: '尝试不支持的动作。',
      }, id: 'invalid-affordance' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
  )
  const running = core.run(context)
  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[0]!.requestId,
    type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observed } },
  })).toBe(true)
  await running

  expect(requests).toHaveLength(1)
})

it('allows an untargeted page scroll to reach the runtime', async () => {
  const current = observation('observation-scroll')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-scroll' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'scroll', direction: 'down', amount: 480 },
        reason: '当前内容未完全展示，向下滚动页面继续查看。',
      }, id: 'scroll-page' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: current })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  const execute = events.filter((event) => event.type === 'tool.request')[1]!.message!
  expect(execute).toMatchObject({ payload: { action: { type: 'scroll', direction: 'down', amount: 480 } } })
  expect(await postToolResult(baseUrl, execute, {
    status: 'succeeded', message: '页面已滚动', observation: current,
  })).toMatchObject({ status: 204 })

  await done
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('rejects an untargeted key press before it reaches the runtime', async () => {
  const current = observation('observation-key')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-key' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'pressKey', key: 'Enter' },
        reason: '尝试发送无目标按键。',
      }, id: 'press-key-page' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: current })).toMatchObject({ status: 204 })
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(1)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('hands unsupported execution back to the user', async () => {
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-unsupported' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle }, reason: '测试能力边界。',
      }, id: 'execute-unsupported' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const statuses: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    undefined,
    undefined,
    (status) => statuses.push(status),
  )
  const running = core.run(context)
  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve(resultFor(requests[0]!))).toBe(true)
  await waitFor(() => requests.length === 2)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[1]!.requestId,
    type: 'page.execute.result', payload: { result: {
      status: 'unsupported', message: 'closed boundary', failure: { code: 'CLOSED_SHADOW_ROOT' },
      dispatch: 'not-sent', effect: 'not-applicable', evidence: [{ kind: 'unsupported-boundary' }], observation: observation('observation-2'),
    } },
  })).toBe(true)
  await running

  expect(context.waitingForUser).toBe(true)
  expect(statuses).toContain('waiting_user')
})

it('hands an observed unsupported DOM boundary back without requesting execution', async () => {
  const current = observation()
  current.elements = [{
    ...current.elements[0]!,
    tagName: 'iframe',
    affordances: [],
    availableActions: [],
    unsupportedBoundary: { code: 'CROSS_ORIGIN_FRAME' },
  }]
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-boundary' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: current.elements[0]!.handle }, reason: '尝试进入外部内容。',
      }, id: 'execute-boundary' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const statuses: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    undefined,
    undefined,
    (status) => statuses.push(status),
  )

  const running = core.run(context)
  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[0]!.requestId,
    type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: current } },
  })).toBe(true)
  await running

  expect(requests).toHaveLength(1)
  expect(context.waitingForUser).toBe(true)
  expect(statuses).toContain('waiting_user')
})

it('does not expose business confirmation behavior from AgentCore', () => {
  const core = new AgentCore()
  expect('registerRuntimeConfirmation' in core).toBe(false)
  expect('confirmRuntimeTask' in core).toBe(false)
})

it('labels an Agent runtime offer with the user task instead of the seeded form', () => {
  const channel = {
    offer: vi.fn(() => true),
    sendTool: vi.fn(() => true),
    sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true),
    pause: vi.fn(),
    resume: vi.fn(),
  }
  const core = new AgentCore()

  core.offerRuntimeTask('socket-1', session.sessionId, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false }, channel, '把报销标题改为客户 A 会议差旅')

  expect(channel.offer).toHaveBeenCalledWith(
    'socket-1',
    session.sessionId,
    expect.any(String),
    '协作任务：把报销标题改为客户 A 会议差旅',
  )
})

it('publishes the terminal runtime failure reason before its failed status', async () => {
  const channel = {
    offer: vi.fn(() => true),
    sendTool: vi.fn(() => true),
    sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true),
    pause: vi.fn(),
    resume: vi.fn(),
  }
  const core = new AgentCore()
  const task = core.offerRuntimeTask(
    'socket-1',
    session.sessionId,
    { mode: 'scripted', model: 'deepseek-v4-pro', thinking: false },
    channel,
  )

  await core.runScripted(task!.context, async () => { throw new Error('页面工具调用超时') })

  expect(channel.sendActivity).toHaveBeenCalledWith(session.sessionId, '协作未完成\n页面工具调用超时')
  expect(channel.sendStatus).toHaveBeenCalledWith(session.sessionId, 'failed')
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))))
})

const start = async (options: AgentServerOptions = { toolTimeoutMs: 1_000 }) => {
  const server = createAgentServer({ ...options, structuredDecisions: options.structuredDecisions ?? false })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

it('creates one opaque scripted run reference from raw JSON and rejects invalid input', async () => {
  const baseUrl = await start()
  const valid = await fetch(`${baseUrl}/demo/scripted-runs`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ formSession: JSON.stringify(session) }),
  })
  const payload = await valid.json() as { runRef: string }
  expect(valid.status).toBe(201)
  expect(payload.runRef).toMatch(/^[0-9a-f-]{36}$/)

  const invalid = await fetch(`${baseUrl}/demo/scripted-runs`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ formSession: '{bad json' }),
  })
  expect(invalid.status).toBe(400)
})

const runtimeClient = async (
  baseUrl: string,
  token: string | null = 'accepted',
  origin = 'http://127.0.0.1:5173',
) => {
  const tokenQuery = token === null ? '' : `?token=${encodeURIComponent(token)}`
  const socket = new WebSocket(
    `${baseUrl.replace('http', 'ws')}/runtime${tokenQuery}`,
    { origin },
  )
  const messages: Array<Record<string, unknown>> = []
  socket.on('message', (data) => messages.push(JSON.parse(data.toString()) as Record<string, unknown>))
  await new Promise<void>((resolve, reject) => {
    socket.once('open', resolve)
    socket.once('error', reject)
    socket.once('unexpected-response', (_request, response) => reject(new Error(`Unexpected response: ${response.statusCode}`)))
  })
  return { socket, messages }
}

const rejectedRuntimeClient = async (...args: Parameters<typeof runtimeClient>) => {
  const client = await runtimeClient(...args)
  const closed = new Promise<void>((resolve) => client.socket.once('close', () => resolve()))
  client.socket.close()
  await closed
  throw new Error('Runtime upgrade unexpectedly succeeded')
}

it('logs protocol validation issues before closing an invalid Runtime client', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const baseUrl = await start({ toolTimeoutMs: 1_000, validateBootstrapToken: () => true })
  const { socket } = await runtimeClient(baseUrl)
  try {
    const closed = new Promise<{ code: number, reason: string }>((resolve) => socket.once('close', (code, reason) => resolve({
      code, reason: reason.toString(),
    })))
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'invalid-hello', type: 'sdk.hello', sdkVersion: 'test',
      page: { url: 'https://example.test', title: 'Invalid viewport', viewport: { width: 1280.5, height: 720 } },
    }))

    await expect(closed).resolves.toEqual({ code: 1008, reason: 'invalid runtime message' })
    expect(error).toHaveBeenCalledWith('[MaycurAgentRuntime][protocol.invalid]', expect.objectContaining({
      phase: 'hello', issues: expect.any(Array),
    }))
    expect(JSON.stringify(error.mock.calls[0]?.[1])).toContain('width')
  } finally {
    socket.close()
    error.mockRestore()
  }
})

const waitForRuntime = async (
  messages: Array<Record<string, unknown>>,
  predicate: (message: Record<string, unknown>) => boolean,
  timeoutMs = 1_000,
) => {
  const deadline = Date.now() + timeoutMs
  while (!messages.some(predicate)) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for Runtime message')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  return messages.find(predicate)!
}

const startRuntimeRun = async (
  baseUrl: string,
  socket: WebSocket,
  messages: Array<Record<string, unknown>>,
  pageId: string,
  execution: RuntimeRunExecution = defaultRuntimeExecution,
) => {
  socket.send(JSON.stringify({
    protocolVersion: 3, messageId: `${pageId}-hello`, type: 'sdk.hello', sdkVersion: 'test',
    page: { url: 'http://127.0.0.1:5173/', title: '费用报销单', viewport: { width: 1280, height: 720 } },
  }))
  socket.send(JSON.stringify({ protocolVersion: 3, messageId: `${pageId}-register`, type: 'page.register', pageId }))
  await waitForRuntime(messages, (message) => message.type === 'page.registered' && message.pageId === pageId)
  if (execution.mode === 'agent') {
    socket.send(JSON.stringify({ protocolVersion: 3, messageId: `${pageId}-start`, type: 'run.start', workspaceId: `${pageId}-workspace`, ...execution }))
  } else {
    const response = await fetch(`${baseUrl}/demo/scripted-runs`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ formSession: JSON.stringify(execution.formSession) }),
    })
    const { runRef } = await response.json() as { runRef: string }
    socket.send(JSON.stringify({ protocolVersion: 3, messageId: `${pageId}-start`, type: 'run.start', workspaceId: `${pageId}-workspace`, mode: 'scripted', runRef }))
  }
  return waitForRuntime(messages, (message) => message.type === 'task.offered')
}

it('offers the seeded Runtime task before tools, then resolves its first observe result', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-1')
    expect(messages).toEqual([
      expect.objectContaining({ type: 'page.registered', pageId: 'page-1' }),
      offered,
    ])
    expect(messages).not.toContainEqual(expect.objectContaining({ type: 'tool.request' }))

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'accept-1', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-1',
    }))
    const firstTool = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    expect(firstTool).toMatchObject({
      type: 'tool.request', sessionId: session.sessionId, pageId: 'page-1',
      payload: { command: { type: 'page.observe.request', payload: {} } },
    })

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'result-1', type: 'tool.result',
      sessionId: firstTool.sessionId, pageId: firstTool.pageId, requestId: firstTool.requestId, pageRevision: firstTool.pageRevision,
      payload: { result: { type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observation() } } } },
    }))
    const nextTool = await waitForRuntime(messages, (message) => message.type === 'tool.request' && message.requestId !== firstTool.requestId)
    expect(nextTool).toMatchObject({ type: 'tool.request', payload: { command: { type: 'page.execute.request' } } })
  } finally {
    socket.close()
  }
})

it('relays a Runtime task failure reason to the SDK', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-failure')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failure-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-failure',
    }))
    const firstTool = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failure-result', type: 'tool.result',
      sessionId: firstTool.sessionId, pageId: firstTool.pageId, requestId: firstTool.requestId, pageRevision: firstTool.pageRevision,
      payload: { result: { type: 'page.observe.result', payload: { result: {
        status: 'failed', message: '页面观察失败', observation: null,
      } } } },
    }))

    await expect.poll(() => messages.find((message) => message.type === 'task.status' && message.status === 'failed')).toMatchObject({
      type: 'task.status', status: 'failed',
    })
  } finally {
    socket.close()
  }
})

it('cancels an active Runtime task without closing its registered page connection', async () => {
  const baseUrl = await start({ toolTimeoutMs: 1_000, validateBootstrapToken: (token) => token === 'accepted' })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-cancel')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'cancel-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-cancel',
    }))
    const tool = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    socket.send(JSON.stringify({ protocolVersion: 3, messageId: 'cancel-run', type: 'task.cancel', sessionId: tool.sessionId }))

    await expect.poll(() => messages.find((message) => message.type === 'task.status' && message.status === 'cancelling'))
      .toMatchObject({ type: 'task.status', status: 'cancelling' })
    expect(messages).not.toContainEqual(expect.objectContaining({ type: 'task.status', status: 'cancelled' }))
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'cancel-result', type: 'tool.result',
      sessionId: tool.sessionId, pageId: tool.pageId, requestId: tool.requestId, pageRevision: tool.pageRevision,
      payload: { result: { type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observation() } } } },
    }))
    await expect.poll(() => messages.find((message) => message.type === 'task.status' && message.status === 'cancelled'))
      .toMatchObject({ type: 'task.status', status: 'cancelled' })
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'next-start', type: 'run.start', workspaceId: 'page-cancel-workspace',
      mode: 'agent', model: 'deepseek-v4-flash', thinking: false, taskInput: '开始下一项任务',
    }))
    await expect.poll(() => messages.filter((message) => message.type === 'task.offered')).toHaveLength(2)
  } finally {
    socket.close()
  }
})

it('pauses only after the in-flight page tool has returned', async () => {
  const baseUrl = await start({ toolTimeoutMs: 1_000, validateBootstrapToken: (token) => token === 'accepted' })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-pause')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'pause-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-pause',
    }))
    const tool = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    socket.send(JSON.stringify({ protocolVersion: 3, messageId: 'pause-run', type: 'task.pause', sessionId: tool.sessionId }))
    await expect.poll(() => messages.find((message) => message.type === 'task.status' && message.status === 'pausing'))
      .toMatchObject({ type: 'task.status', status: 'pausing' })
    expect(messages).not.toContainEqual(expect.objectContaining({ type: 'task.status', status: 'paused' }))

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'pause-result', type: 'tool.result',
      sessionId: tool.sessionId, pageId: tool.pageId, requestId: tool.requestId, pageRevision: tool.pageRevision,
      payload: { result: { type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observation() } } } },
    }))
    await expect.poll(() => messages.find((message) => message.type === 'task.status' && message.status === 'paused'))
      .toMatchObject({ type: 'task.status', status: 'paused' })
  } finally {
    socket.close()
  }
})

it('resumes a normally paused Runtime task from a fresh observation', async () => {
  const baseUrl = await start({ toolTimeoutMs: 1_000, validateBootstrapToken: (token) => token === 'accepted' })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-pause-resume')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'pause-resume-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-pause-resume',
    }))
    const tool = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    socket.send(JSON.stringify({ protocolVersion: 3, messageId: 'pause-resume-pause', type: 'task.pause', sessionId: tool.sessionId }))
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'pause-resume-result', type: 'tool.result',
      sessionId: tool.sessionId, pageId: tool.pageId, requestId: tool.requestId, pageRevision: tool.pageRevision,
      payload: { result: { type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observation() } } } },
    }))
    await expect.poll(() => messages.find((message) => message.type === 'task.status' && message.status === 'paused'))
      .toMatchObject({ type: 'task.status', status: 'paused' })

    socket.send(JSON.stringify({ protocolVersion: 3, messageId: 'pause-resume-resume', type: 'task.resume', sessionId: tool.sessionId }))
    const recovery = await waitForRuntime(messages, (message) => message.type === 'tool.request' && message.requestId !== tool.requestId)
    expect(recovery).toMatchObject({
      type: 'tool.request', sessionId: tool.sessionId,
      payload: { command: { type: 'page.observe.request' } },
    })
  } finally {
    socket.close()
  }
})

it('does not label a deliberate Runtime pause as a model invocation failure', async () => {
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [[{ name: 'observe_page', args: {}, id: 'observe-pause' }]] }),
  })
  const requests: ToolMessage[] = []
  const activities: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '填写费用单',
    (text) => activities.push(text),
  )
  const running = core.run(context)

  await waitFor(() => requests.length === 1)
  core.pauseRuntimeTask({ taskId: 'task-pause', context }, {
    offer: () => true,
    sendTool: () => true,
    sendStatus: () => true,
    sendActivity: () => true,
    pause: () => undefined,
    resume: () => undefined,
  })
  await running

  expect(activities.join('\n')).not.toContain('模型调用失败')
})

it('uses execution settings from run.start for the offered Runtime task', async () => {
  const offerRuntimeTask = vi.spyOn(AgentCore.prototype, 'offerRuntimeTask')
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  const execution = {
    mode: 'agent', model: 'deepseek-v4-flash', thinking: true, taskInput: '填写客户拜访费用报销单',
  } as const

  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-execution', execution)
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'execution-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-execution',
    }))
    await new Promise((resolve) => setTimeout(resolve, 0))

    const task = offerRuntimeTask.mock.results[0]?.value
    expect(task).not.toBeNull()
    expect(task?.context.runOptions).toEqual({ mode: 'agent', model: 'deepseek-v4-flash', thinking: true, gateEnabled: false })
    expect(task?.context.taskInput).toBe('填写客户拜访费用报销单')
  } finally {
    socket.close()
    offerRuntimeTask.mockRestore()
  }
})

it('rejects invalid bootstrap tokens and Runtime protocol order', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  await expect(runtimeClient(baseUrl, 'rejected')).rejects.toThrow('Unexpected response: 401')

  const { socket } = await runtimeClient(baseUrl)
  try {
    const closed = new Promise<{ code: number, reason: string }>((resolve) => socket.once('close', (code, reason) => resolve({
      code,
      reason: reason.toString(),
    })))
    socket.send(JSON.stringify({ protocolVersion: 3, messageId: 'out-of-order', type: 'page.register', pageId: 'page-1' }))
    await expect(closed).resolves.toEqual({ code: 1008, reason: 'unexpected message page.register during hello' })
  } finally {
    socket.close()
  }
})

it('rejects cross-origin Runtime upgrades and fails closed without a token validator', async () => {
  const securedBaseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  await expect(rejectedRuntimeClient(securedBaseUrl, 'accepted', 'https://untrusted.example'))
    .rejects.toThrow('Unexpected response: 403')

  const previousToken = process.env.MAYCUR_RUNTIME_BOOTSTRAP_TOKEN
  delete process.env.MAYCUR_RUNTIME_BOOTSTRAP_TOKEN
  try {
    const defaultBaseUrl = await start({ toolTimeoutMs: 1_000 })
    await expect(rejectedRuntimeClient(defaultBaseUrl, 'demo-bootstrap-token'))
      .rejects.toThrow('Unexpected response: 401')
  } finally {
    if (previousToken === undefined) delete process.env.MAYCUR_RUNTIME_BOOTSTRAP_TOKEN
    else process.env.MAYCUR_RUNTIME_BOOTSTRAP_TOKEN = previousToken
  }
})

it('requires a token unless the explicit Demo switch is disabled', async () => {
  vi.stubEnv('DEMO_RUNTIME_AUTH', '')
  try {
    const securedBaseUrl = await start({
      toolTimeoutMs: 1_000,
      validateBootstrapToken: (token) => token === 'accepted',
    })

    await expect(rejectedRuntimeClient(securedBaseUrl, null)).rejects.toThrow('Unexpected response: 401')
  } finally {
    vi.unstubAllEnvs()
  }
})

it('allows empty Runtime tokens only for the allowed origin when Demo auth is explicitly disabled', async () => {
  vi.stubEnv('DEMO_RUNTIME_AUTH', 'disabled')
  let socket: WebSocket | undefined
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    ;({ socket } = await runtimeClient(baseUrl, null))

    await expect(rejectedRuntimeClient(baseUrl, null, 'https://untrusted.example'))
      .rejects.toThrow('Unexpected response: 403')
  } finally {
    socket?.close()
    vi.unstubAllEnvs()
  }
})

it('allows any Runtime origin only when both Demo switches are explicit', async () => {
  vi.stubEnv('DEMO_RUNTIME_AUTH', 'disabled')
  vi.stubEnv('DEMO_ALLOW_ANY_ORIGIN', '1')
  let socket: WebSocket | undefined
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    ;({ socket } = await runtimeClient(baseUrl, null, 'https://external.example'))
  } finally {
    socket?.close()
    vi.unstubAllEnvs()
  }
})

it('returns wildcard CORS only when both Demo switches are explicit', async () => {
  vi.stubEnv('DEMO_RUNTIME_AUTH', 'disabled')
  vi.stubEnv('DEMO_ALLOW_ANY_ORIGIN', '1')
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/demo/scripted-runs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://external.example',
      },
      body: JSON.stringify({ formSession: JSON.stringify(session) }),
    })

    expect(response.status).toBe(201)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
  } finally {
    vi.unstubAllEnvs()
  }
})

const resultFor = (request: ToolMessage): ToolMessage => {
  if (request.type === 'page.observe.request') {
    return {
      protocolVersion: 1, sessionId: request.sessionId, requestId: request.requestId,
      type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observation() } },
    }
  }
  if (request.type === 'page.execute.request') {
    const submit = request.payload.action.type === 'click'
      && request.payload.action.target.elementId === 'element-11'
    return {
      protocolVersion: 1, sessionId: request.sessionId, requestId: request.requestId,
      type: 'page.execute.result',
      payload: { result: submit
        ? {
          status: 'blocked', message: '提交必须由用户完成', dispatch: 'not-sent', effect: 'not-applicable',
          evidence: [{ kind: 'preflight-rejected' }], observation: observation(),
        }
        : {
          status: 'succeeded', message: '已完成', dispatch: 'sent', effect: 'not-applicable',
          evidence: [{ kind: 'event-dispatched' }], observation: observation(),
        } },
    }
  }
  throw new Error('Only tool requests are expected from AgentCore')
}

type ToolResultResponder = (request: ToolMessage) => ToolMessage

const createScriptedResultResponder = (formSession: FormSession = session): ToolResultResponder => {
  let observationSequence = 0
  let modalOpen = false
  let savedRows = 0
  let latestObservation: PageObservation | undefined
  const modalElementNames = new Set(['类型', '日期', '金额', '说明', '保存明细'])
  const rowLabels = formSession.subforms[0]!.rows.map((row) => {
    const value = (fieldCode: string) => String(row.fields.find((field) => field.fieldCode === fieldCode)?.value ?? '')
    return `${value('expense_type')} · ${value('expense_date')} · ${value('amount')} · ${value('description')}`
  })
  const freshObservation = (): PageObservation => {
    observationSequence += 1
    const next = observation(`observation-${observationSequence}`)
    next.page.pageRevision = observationSequence
    next.elements = next.elements
      .filter((element) => modalOpen || !modalElementNames.has(element.accessibleName ?? ''))
      .map((element) => ({
        ...element,
        handle: { ...element.handle, pageRevision: observationSequence },
      }))
    const visibleRows = rowLabels.slice(0, savedRows)
    next.elements.push(...visibleRows.map((label, index) => ({
      handle: {
        documentId: next.page.documentId,
        observationId: next.page.observationId,
        pageRevision: next.page.pageRevision,
        elementId: `saved-row-${index}`,
      },
      tagName: 'div', role: 'row', accessibleName: label,
      affordances: [], availableActions: [],
    })))
    next.content = ['费用报销单', ...visibleRows].join('\n')
    latestObservation = next
    return next
  }
  return (request) => {
    if (request.type === 'page.observe.request') {
      return {
        protocolVersion: 1, sessionId: request.sessionId, requestId: request.requestId,
        type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: freshObservation() } },
      }
    }
    if (request.type === 'page.execute.request') {
      const { action } = request.payload
      const targetName = action.target
        ? latestObservation?.elements.find((element) => (
          element.handle.elementId === action.target!.elementId
          && element.handle.observationId === action.target!.observationId
        ))?.accessibleName
        : undefined
      const submit = action.type === 'click' && targetName === '提交报销单'
      if (!submit && action.type === 'click' && targetName === '添加费用明细') modalOpen = true
      if (!submit && action.type === 'click' && targetName === '保存明细') {
        savedRows = Math.min(savedRows + 1, rowLabels.length)
        modalOpen = false
      }
      return {
        protocolVersion: 1, sessionId: request.sessionId, requestId: request.requestId,
        type: 'page.execute.result',
        payload: { result: submit
          ? {
            status: 'blocked', message: '提交必须由用户完成', dispatch: 'not-sent', effect: 'not-applicable',
            evidence: [{ kind: 'preflight-rejected' }], observation: freshObservation(),
          }
          : {
            status: 'succeeded', message: '已完成', dispatch: 'sent', effect: 'not-applicable',
            evidence: [{ kind: 'event-dispatched' }], observation: freshObservation(),
          } },
      }
    }
    throw new Error('Only tool requests are expected from AgentCore')
  }
}

const waitFor = async (predicate: () => boolean, timeoutMs = 1_000) => {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for SSE event')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

const streamEvents = (response: Response) => {
  const events: Array<{ type: string; message?: ToolMessage; [key: string]: unknown }> = []
  const done = (async () => {
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += value
      const chunks = buffer.split('\n\n')
      buffer = chunks.pop() ?? ''
      for (const chunk of chunks) {
        events.push(JSON.parse(chunk.slice('data: '.length)))
      }
    }
  })()
  return { events, done }
}

const postResult = (baseUrl: string, message: ToolMessage, respond: ToolResultResponder = resultFor) => fetch(
  `${baseUrl}/api/sessions/${session.sessionId}/tool-results`,
  {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(respond(message)),
  },
)

const completeCoreObservation = async (
  baseUrl: string,
  events: Array<{ type: string; message?: ToolMessage; [key: string]: unknown }>,
  current: PageObservation = observation(),
): Promise<void> => {
  await waitFor(() => events.some((event) => event.type === 'tool.request'))
  const request = events.find((event) => event.type === 'tool.request')!.message!
  expect(request.type).toBe('page.observe.request')
  expect((await postToolResult(baseUrl, request, { status: 'succeeded', observation: current })).status).toBe(204)
}

const postToolResult = (baseUrl: string, request: ToolMessage, result: unknown) => {
  if (request.type !== 'page.observe.request' && request.type !== 'page.execute.request') {
    throw new Error('Only tool requests can receive a tool result')
  }
  const normalized = request.type === 'page.execute.request' && result && typeof result === 'object'
    ? (() => {
      const value = result as Record<string, unknown>
      if (value.status === 'uncertain' || 'dispatch' in value) return value
      return value.status === 'succeeded'
        ? { ...value, dispatch: 'sent', effect: value.effect ?? 'not-applicable', evidence: [{ kind: 'event-dispatched' }] }
        : { ...value, dispatch: 'not-sent', effect: 'not-applicable', evidence: [{ kind: value.status === 'unsupported' ? 'unsupported-boundary' : 'preflight-rejected' }] }
    })()
    : result
  return fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      protocolVersion: 1,
      sessionId: request.sessionId,
      requestId: request.requestId,
      type: request.type === 'page.observe.request' ? 'page.observe.result' : 'page.execute.result',
      payload: { result: normalized },
    }),
  })
}

const runtimeResultFor = (request: Record<string, unknown>, respond: ToolResultResponder = resultFor) => {
  const command = (request.payload as { command: { type: string, payload: unknown } }).command
  const result = respond({
    protocolVersion: 1,
    sessionId: request.sessionId as string,
    requestId: request.requestId as string,
    type: command.type,
    payload: command.payload,
  } as ToolMessage)
  return {
    protocolVersion: 3,
    messageId: `result-${request.requestId as string}`,
    type: 'tool.result',
    sessionId: request.sessionId,
    pageId: request.pageId,
    requestId: request.requestId,
    pageRevision: request.pageRevision,
    payload: { result: { type: result.type, payload: result.payload } },
  }
}

it('keeps the M1 SSE harness compatible with a bare FormSession', async () => {
  const baseUrl = await start({ toolTimeoutMs: 1_000 })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(session),
  })
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toContain('text/event-stream')

  const { events, done } = streamEvents(response)
  const respond = createScriptedResultResponder()
  for (let completed = 0; completed < 18; completed += 1) {
    await waitFor(() => events.filter((event) => event.type === 'tool.request').length > completed)
    const request = events.filter((event) => event.type === 'tool.request')[completed]!.message!
    expect((await postResult(baseUrl, request, respond)).status).toBe(204)
  }
  await done

  expect(events[0]?.type).toBe('task.started')
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
})

it('pauses Runtime tasks on decline and socket close, aborting their gateways', async () => {
  const pause = vi.spyOn(AgentCore.prototype, 'pauseRuntimeTask')
  const abort = vi.spyOn(ClientToolGateway.prototype, 'abort')
  try {
    const declinedBaseUrl = await start({
      toolTimeoutMs: 1_000,
      validateBootstrapToken: (token) => token === 'accepted',
    })
    const declined = await runtimeClient(declinedBaseUrl)
    const offered = await startRuntimeRun(declinedBaseUrl, declined.socket, declined.messages, 'page-decline')
    declined.socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'decline-task', type: 'task.declined', taskId: offered.taskId, pageId: 'page-decline',
    }))
    await waitForRuntime(declined.messages, (message) => message.type === 'task.paused')
    expect(abort).toHaveBeenCalledWith(session.sessionId, expect.objectContaining({ message: 'Execution channel unavailable' }))
    declined.socket.close()

    const connectedBaseUrl = await start({
      toolTimeoutMs: 1_000,
      validateBootstrapToken: (token) => token === 'accepted',
    })
    const connected = await runtimeClient(connectedBaseUrl)
    const closeOffer = await startRuntimeRun(connectedBaseUrl, connected.socket, connected.messages, 'page-close')
    connected.socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'close-accept', type: 'task.accepted', taskId: closeOffer.taskId, pageId: 'page-close',
    }))
    await waitForRuntime(connected.messages, (message) => message.type === 'tool.request')
    const closed = new Promise<void>((resolve) => connected.socket.once('close', () => resolve()))
    connected.socket.close()
    await closed
    await waitFor(() => pause.mock.calls.length >= 2 && abort.mock.calls.length >= 2)
    expect(abort.mock.calls.filter(([sessionId]) => sessionId === session.sessionId)).toHaveLength(2)
  } finally {
    pause.mockRestore()
    abort.mockRestore()
  }
})

it('releases the Runtime channel binding after a normal task completion', async () => {
  const complete = vi.spyOn(
    ExecutionChannel.prototype as unknown as { complete: (sessionId: string) => boolean },
    'complete',
  )
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const respond = createScriptedResultResponder()
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-complete')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'complete-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-complete',
    }))
    for (let completed = 0; completed < 18; completed += 1) {
      await waitForRuntime(messages, (message) => message.type === 'tool.request'
        && messages.filter((item) => item.type === 'tool.request').indexOf(message) === completed)
      const request = messages.filter((message) => message.type === 'tool.request')[completed]!
      socket.send(JSON.stringify(runtimeResultFor(request, respond)))
    }
    await waitFor(() => complete.mock.calls.some(([sessionId]) => sessionId === session.sessionId))
  } finally {
    socket.close()
    complete.mockRestore()
  }
})

it('keeps the Runtime in its result state after normal completion until the user starts a new task', async () => {
  const complete = vi.spyOn(
    ExecutionChannel.prototype as unknown as { complete: (sessionId: string) => boolean },
    'complete',
  )
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const respond = createScriptedResultResponder()
    const firstOffer = await startRuntimeRun(baseUrl, socket, messages, 'page-second')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'second-first-accept', type: 'task.accepted', taskId: firstOffer.taskId, pageId: 'page-second',
    }))
    for (let completed = 0; completed < 18; completed += 1) {
      await waitForRuntime(messages, (message) => message.type === 'tool.request'
        && messages.filter((item) => item.type === 'tool.request').indexOf(message) === completed)
      socket.send(JSON.stringify(runtimeResultFor(
        messages.filter((message) => message.type === 'tool.request')[completed]!,
        respond,
      )))
    }
    await waitFor(() => complete.mock.calls.some(([sessionId]) => sessionId === session.sessionId))
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(messages.filter((message) => message.type === 'task.offered')).toHaveLength(1)
  } finally {
    socket.close()
    complete.mockRestore()
  }
})

it('pauses on user takeover and resumes with one observe without replaying the old execution loop', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-takeover')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'takeover-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-takeover',
    }))
    const oldObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request')

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'takeover-1', type: 'user.takeover',
      sessionId: oldObserve.sessionId, pageId: 'page-takeover', pageRevision: 2,
      eventType: 'input', isTrusted: false, target: { elementId: 'project-field', name: '项目' },
    }))
    await waitForRuntime(messages, (message) => message.type === 'task.paused')
    expect(await waitForRuntime(messages, (message) => message.type === 'task.status' && message.status === 'waiting_user'))
      .toMatchObject({ sessionId: oldObserve.sessionId })
    expect(messages).toContainEqual(expect.objectContaining({
      sessionId: oldObserve.sessionId,
      activity: expect.objectContaining({ text: '用户已接管页面：输入 项目，AI 已暂停' }),
    }))
    expect(messages.filter((message) => message.type === 'tool.request')).toHaveLength(1)

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'resume-1', type: 'task.resume', sessionId: oldObserve.sessionId,
    }))
    const resumedObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== oldObserve.requestId)
    expect(resumedObserve).toMatchObject({
      sessionId: oldObserve.sessionId,
      payload: { command: { type: 'page.observe.request', payload: {} } },
    })
    socket.send(JSON.stringify(runtimeResultFor(resumedObserve)))
    expect(await waitForRuntime(messages, (message) => message.type === 'task.status' && message.status === 'waiting_user'))
      .toMatchObject({ sessionId: oldObserve.sessionId })
    expect(await waitForRuntime(messages, (message) => message.type === 'activity.append'
      && (message.activity as { text: string }).text === '已重新观察，请继续填写或发起新任务'))
      .toMatchObject({ sessionId: oldObserve.sessionId })
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(messages.filter((message) => message.type === 'tool.request')).toHaveLength(2)
  } finally {
    socket.close()
  }
})

it('drops a late execute result while paused without closing the Runtime socket', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  let closed = false
  socket.once('close', () => { closed = true })
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-late')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'late-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-late',
    }))
    const observe = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    socket.send(JSON.stringify(runtimeResultFor(observe)))
    const oldExecute = await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== observe.requestId
      && (message.payload as { command: { type: string } }).command.type === 'page.execute.request')

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'late-takeover', type: 'user.takeover',
      sessionId: oldExecute.sessionId, pageId: 'page-late', pageRevision: 2,
      eventType: 'input', isTrusted: false, target: { elementId: 'title-field', name: '报销标题' },
    }))
    await waitForRuntime(messages, (message) => message.type === 'task.paused')
    socket.send(JSON.stringify(runtimeResultFor(oldExecute)))
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(closed).toBe(false)

    socket.send(JSON.stringify({ protocolVersion: 3, messageId: 'late-resume', type: 'task.resume', sessionId: oldExecute.sessionId }))
    const resumedObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== observe.requestId && message.requestId !== oldExecute.requestId)
    expect(resumedObserve).toMatchObject({ payload: { command: { type: 'page.observe.request' } } })
    socket.send(JSON.stringify(runtimeResultFor(resumedObserve)))
    await waitForRuntime(messages, (message) => message.type === 'task.status' && message.status === 'waiting_user')
    expect(closed).toBe(false)
    const close = new Promise<void>((resolve) => socket.once('close', () => resolve()))
    socket.send(JSON.stringify({ ...runtimeResultFor(oldExecute), messageId: 'late-duplicate-result' }))
    await close
    expect(closed).toBe(true)
  } finally {
    socket.close()
  }
})

it('returns to waiting after a failed resume observation so the user can resume again', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-failed-resume')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failed-resume-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-failed-resume',
    }))
    const oldObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failed-resume-takeover', type: 'user.takeover',
      sessionId: oldObserve.sessionId, pageId: 'page-failed-resume', pageRevision: 2,
      eventType: 'input', isTrusted: true, target: { elementId: 'project-field' },
    }))
    await waitForRuntime(messages, (message) => message.type === 'task.paused')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failed-resume-1', type: 'task.resume', sessionId: oldObserve.sessionId,
    }))
    const failedObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== oldObserve.requestId)
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failed-resume-result', type: 'tool.result',
      sessionId: failedObserve.sessionId, pageId: failedObserve.pageId, requestId: failedObserve.requestId,
      pageRevision: failedObserve.pageRevision,
      payload: { result: { type: 'page.observe.result', payload: { result: {
        status: 'failed', message: '页面暂不可观察', observation: null,
      } } } },
    }))
    expect(await waitForRuntime(messages, (message) => message.type === 'task.status' && message.status === 'waiting_user'))
      .toMatchObject({ sessionId: oldObserve.sessionId })
    expect(await waitForRuntime(messages, (message) => message.type === 'activity.append'
      && (message.activity as { text: string }).text === '重新观察未完成，请继续填写或发起新任务'))
      .toMatchObject({ sessionId: oldObserve.sessionId })

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failed-resume-2', type: 'task.resume', sessionId: oldObserve.sessionId,
    }))
    const secondObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== oldObserve.requestId && message.requestId !== failedObserve.requestId)
    expect(secondObserve).toMatchObject({ payload: { command: { type: 'page.observe.request' } } })
  } finally {
    socket.close()
  }
})

it('aborts the in-flight resume observation immediately when its Runtime socket closes', async () => {
  const abort = vi.spyOn(ClientToolGateway.prototype, 'abort')
  const baseUrl = await start({
    toolTimeoutMs: 30_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-resume-close')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'resume-close-accept', taskId: offered.taskId, type: 'task.accepted', pageId: 'page-resume-close',
    }))
    const oldObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'resume-close-takeover', type: 'user.takeover', sessionId: oldObserve.sessionId,
      pageId: 'page-resume-close', pageRevision: 2, eventType: 'input', isTrusted: true, target: { elementId: 'project-field' },
    }))
    await waitForRuntime(messages, (message) => message.type === 'task.paused')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'resume-close-resume', type: 'task.resume', sessionId: oldObserve.sessionId,
    }))
    await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== oldObserve.requestId)
    const abortsBeforeClose = abort.mock.calls.length
    const closed = new Promise<void>((resolve) => socket.once('close', () => resolve()))
    socket.close()
    await closed
    await waitFor(() => abort.mock.calls.length > abortsBeforeClose, 150)
    expect(abort.mock.calls.at(-1)).toEqual([oldObserve.sessionId, expect.any(Error)])
  } finally {
    socket.close()
    abort.mockRestore()
  }
})

it('rejects an SDK attempt to mutate a Runtime session directly', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-patch')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'patch-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-patch',
    }))
    const firstTool = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    const closed = new Promise<number>((resolve) => socket.once('close', (code) => resolve(code)))
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'sdk-patch', type: 'session.patch', sessionId: firstTool.sessionId,
      baseRevision: 1, revision: 2, payload: { ops: [{ type: 'set-field', fieldCode: 'project', value: 'tampered' }] },
    }))
    expect(await closed).toBe(1008)
  } finally {
    socket.close()
    error.mockRestore()
  }
})

it('rejects an unmodeled user confirmation from the generic Runtime channel', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-confirmation')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'confirmation-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-confirmation',
    }))
    const firstTool = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    const closed = new Promise<number>((resolve) => socket.once('close', (code) => resolve(code)))
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'confirmation-1', type: 'user.confirmation', sessionId: firstTool.sessionId,
      confirmationId: 'unknown-confirmation', value: 'untrusted client value',
    }))
    expect(await closed).toBe(1008)
  } finally {
    socket.close()
  }
})

it('streams exactly one pending page request at a time and stops after blocked submission', async () => {
  const baseUrl = await start({ toolTimeoutMs: 1_000 })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:5173' },
    body: JSON.stringify({
      session,
      options: { mode: 'scripted', model: 'deepseek-v4-pro', thinking: false },
    }),
  })
  expect(response.status).toBe(200)
  expect(response.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:5173')
  expect(response.body).not.toBeNull()

  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  const events: Array<{ type: string; message?: ToolMessage }> = []
  let buffer = ''
  let inFlight = false
  let submitRequests = 0
  const respond = createScriptedResultResponder()

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += value
    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() ?? ''
    for (const chunk of chunks) {
      const event = JSON.parse(chunk.slice('data: '.length)) as { type: string; message?: ToolMessage }
      events.push(event)
      if (event.type !== 'tool.request') continue

      expect(inFlight).toBe(false)
      inFlight = true
      expect(event.message).toBeDefined()
      if (event.message!.type === 'page.execute.request' && event.message!.payload.action.type === 'click'
        && event.message!.payload.action.target.elementId === 'element-11') submitRequests += 1

      const posted = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(respond(event.message!)),
      })
      expect(posted.status).toBe(204)
      inFlight = false
    }
  }

  expect(events[0]?.type).toBe('task.started')
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(18)
  expect(events.filter((event) => event.type === 'tool.result')).toHaveLength(18)
  expect(submitRequests).toBe(0)
})

it('advertises unavailable Agent inference without exposing provider configuration', async () => {
  const previousApiKey = process.env.OPENAI_API_KEY
  const previousBaseUrl = process.env.OPENAI_BASE_URL
  delete process.env.OPENAI_API_KEY
  delete process.env.OPENAI_BASE_URL
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const health = await fetch(`${baseUrl}/health`, {
      headers: { origin: 'http://127.0.0.1:5173' },
    })

    expect(health.status).toBe(200)
    expect(health.headers.get('access-control-allow-methods')).toContain('GET')
    expect(await health.json()).toEqual({ agentAvailable: false, jevAvailable: false })
  } finally {
    if (previousApiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousApiKey
    if (previousBaseUrl === undefined) delete process.env.OPENAI_BASE_URL
    else process.env.OPENAI_BASE_URL = previousBaseUrl
  }
})

it('rejects shaped Agent inference before opening SSE when no provider is available', async () => {
  const previousApiKey = process.env.OPENAI_API_KEY
  const previousBaseUrl = process.env.OPENAI_BASE_URL
  delete process.env.OPENAI_API_KEY
  delete process.env.OPENAI_BASE_URL
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        session,
        options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
      }),
    })

    expect(response.status).toBe(409)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(await response.json()).toEqual({ message: 'Agent inference is unavailable' })
  } finally {
    if (previousApiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousApiKey
    if (previousBaseUrl === undefined) delete process.env.OPENAI_BASE_URL
    else process.env.OPENAI_BASE_URL = previousBaseUrl
  }
})

it('rejects invalid run bodies and unmatched tool results', async () => {
  const baseUrl = await start()
  const invalid = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
  })
  expect(invalid.status).toBe(400)

  const unallowlisted = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...session, options: { mode: 'agent', model: 'arbitrary-model', thinking: false } }),
  })
  expect(unallowlisted.status).toBe(400)

  const malformedRunRequest = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'arbitrary-model', thinking: false },
    }),
  })
  expect(malformedRunRequest.status).toBe(400)

  const unknown = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      protocolVersion: 1, sessionId: session.sessionId, requestId: 'not-active',
      type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observation() } },
    }),
  })
  expect(unknown.status).toBe(409)
})

it('waits for the user after an uncertain action instead of issuing another page request', async () => {
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-1' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle },
        reason: '测试页面操作。',
      }, id: 'execute-1' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    }),
  })
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  const events: Array<{ type: string; message?: ToolMessage }> = []
  let buffer = ''

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += value
    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() ?? ''
    for (const chunk of chunks) {
      const event = JSON.parse(chunk.slice('data: '.length)) as { type: string; message?: ToolMessage }
      events.push(event)
      if (event.type !== 'tool.request') continue
      const message = event.message!
      const uncertain = message.type === 'page.execute.request'
      const result = uncertain
        ? {
          protocolVersion: 1, sessionId: message.sessionId, requestId: message.requestId,
          type: 'page.execute.result' as const,
          payload: { result: { status: 'uncertain' as const, message: '页面状态不确定', observation: null } },
        }
        : resultFor(message)
      const posted = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(result),
      })
      expect(posted.status).toBe(204)
    }
  }

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(2)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('uses the observation returned by a stale action without another observe request', async () => {
  const first = observation('observation-1')
  const refreshed = observation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: first.elements[0]!.handle },
        reason: '测试过期句柄。',
      }, id: 'stale-1' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: refreshed.elements[1]!.handle },
        reason: '使用 stale 结果中的最新页面继续。',
      }, id: 'continue-refreshed' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.some((event) => event.type === 'tool.request'))
  const initialObserve = events.find((event) => event.type === 'tool.request')!.message!
  expect(initialObserve.type).toBe('page.observe.request')
  expect((await postToolResult(baseUrl, initialObserve, { status: 'succeeded', observation: first })).status).toBe(204)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  const action = events.filter((event) => event.type === 'tool.request')[1]!.message!
  expect(action.type).toBe('page.execute.request')
  const stale = {
    protocolVersion: 1,
    sessionId: action.sessionId,
    requestId: action.requestId,
    type: 'page.execute.result' as const,
    payload: { result: {
      status: 'stale' as const, message: '页面已变化', dispatch: 'not-sent', effect: 'not-applicable',
      evidence: [{ kind: 'preflight-rejected' as const }], observation: refreshed,
    } },
  }
  const posted = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(stale),
  })
  expect(posted.status).toBe(204)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  const continued = events.filter((event) => event.type === 'tool.request')[2]!.message!
  expect(continued.type).toBe('page.execute.request')
  expect((await postToolResult(baseUrl, continued, { status: 'succeeded', message: '已继续', observation: refreshed })).status).toBe(204)
  await done
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
})

it('allows a newly observed handle to retry an action that previously went stale', async () => {
  const first = selectObservation('observation-1')
  const refreshed = selectObservation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: first.elements[1]!.handle, value: '每刻科技' }, reason: '首次选择。',
      }, id: 'select-stale' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: refreshed.elements[1]!.handle, value: '每刻科技' }, reason: '使用新句柄重试。',
      }, id: 'select-refreshed' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'stale', message: '页面已变化', observation: refreshed,
  })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[2]!.message!, {
    status: 'succeeded', message: '已选择', observation: refreshed,
  })).toMatchObject({ status: 204 })
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(3)
})

it('sends the first Agent action only after the Core observation completes', async () => {
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle }, reason: '未经观察直接点击。',
      }, id: 'unobserved-click' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  const observe = events.find((event) => event.type === 'tool.request')!.message!
  expect(observe.type).toBe('page.observe.request')
  expect(await postToolResult(baseUrl, observe, { status: 'succeeded', observation: observation() })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  const action = events.filter((event) => event.type === 'tool.request')[1]!.message!
  expect(action.type).toBe('page.execute.request')
  expect(await postToolResult(baseUrl, action, { status: 'succeeded', message: '已点击', observation: observation() })).toMatchObject({ status: 204 })
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(2)
})

it('returns a rejected select observation to the Agent so a different valid choice can continue', async () => {
  const first = selectObservation('observation-1')
  const refreshed = selectObservation('observation-2')
  const model = new FakeToolCallingModel({ toolCalls: [
    [{ name: 'observe_page', args: {}, id: 'observe-select' }],
    [{ name: 'execute_page_action', args: {
      action: { type: 'select', target: first.elements[1]!.handle, value: 'not-available' },
      reason: '测试不可用选项。',
    }, id: 'reject-select' }],
    [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: refreshed.elements[1]!.handle, value: '每刻科技' },
        reason: '测试可用选项。',
    }, id: 'valid-select' }],
    [],
  ] })
  const generate = vi.spyOn(
    FakeToolCallingModel.prototype as unknown as { _generate: (...args: unknown[]) => unknown },
    '_generate',
  )
  const baseUrl = await start({
    model,
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  const observe = events[1]!.message!
  expect(await postToolResult(baseUrl, observe, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  const rejected = events.filter((event) => event.type === 'tool.request')[1]!.message!
  expect(rejected).toMatchObject({ payload: { action: { type: 'select', value: 'not-available' } } })
  expect(await postToolResult(baseUrl, rejected, {
    status: 'rejected',
    message: '当前选项不可用',
    failure: { code: 'OPTION_NOT_AVAILABLE' },
    observation: refreshed,
  })).toMatchObject({ status: 204 })

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  const valid = events.filter((event) => event.type === 'tool.request')[2]!.message!
  expect(valid).toMatchObject({ payload: { action: { type: 'select', value: '每刻科技' } } })
  expect(await postToolResult(baseUrl, valid, {
    status: 'succeeded', message: '已选择', observation: refreshed,
  })).toMatchObject({ status: 204 })

  await done
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  expect(generate.mock.calls.some(([messages]) => {
    const history = JSON.stringify(messages)
    return history.includes('rejected')
      && history.includes('choices')
      && history.includes('每刻科技')
  })).toBe(true)
  generate.mockRestore()
})

it('lets the Agent reconsider an action after an unconfirmed effect when Gate is off', async () => {
  const first = observation('observation-1')
  const refreshed = observation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-effect' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: first.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: first.elements[0]!.handle, key: 'expanded', equals: true },
        }, reason: '先验证展开状态。',
      }, id: 'reject-effect' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: refreshed.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: refreshed.elements[0]!.handle, key: 'expanded', equals: false },
        }, reason: '根据当前状态调整操作。',
      }, id: 'accept-effect' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'succeeded', message: '展开状态尚未确认', observation: refreshed, effect: 'not-observed',
  })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  const afterRetry = observation('observation-3')
  afterRetry.page.pageRevision = 2
  const reply = await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[2]!.message!, {
    status: 'succeeded', message: '重试已派发', observation: afterRetry,
  })
  expect(reply.status, await reply.text()).toBe(204)
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(3)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('lets the Agent retry an unconfirmed action when Gate is off', async () => {
  const first = observation('observation-1')
  const refreshed = observation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-effect-retry' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: first.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: first.elements[0]!.handle, key: 'expanded', equals: true },
        }, reason: '首次打开选择器。',
      }, id: 'effect-not-observed' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: refreshed.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: refreshed.elements[0]!.handle, key: 'expanded', equals: true },
        }, reason: '根据刷新后的页面重新尝试。',
      }, id: 'retry-after-effect-not-observed' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'succeeded', message: '页面变化尚未确认', observation: refreshed, effect: 'not-observed',
  })).toMatchObject({ status: 204 })

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  const afterRetry = observation('observation-3')
  afterRetry.page.pageRevision = 2
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[2]!.message!, {
    status: 'succeeded', message: '重试已派发', observation: afterRetry,
  })).toMatchObject({ status: 204 })

  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(3)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('does not impose a local retry cap when Gate is off', async () => {
  const first = observation('observation-progressive-retry-1')
  first.elements[5] = { ...first.elements[5]!, accessibleName: '添加费用' }
  const afterFirst = observation('observation-progressive-retry-2')
  afterFirst.elements[5] = { ...afterFirst.elements[5]!, accessibleName: '添加费用' }
  afterFirst.content = '申请明细（1）'
  const afterSecond = observation('observation-progressive-retry-3')
  afterSecond.elements[5] = { ...afterSecond.elements[5]!, accessibleName: '添加费用' }
  afterSecond.content = '申请明细（2）'
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-progressive-retry' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: first.elements[5]!.handle }, reason: '打开第二笔费用。',
      }, id: 'progressive-retry-first' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: afterFirst.elements[5]!.handle }, reason: '页面有进展但弹层未出现，受控重试一次。',
      }, id: 'progressive-retry-second' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: afterSecond.elements[5]!.handle }, reason: '不应继续第三次重试。',
      }, id: 'progressive-retry-third' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'succeeded', message: '已派发打开动作', observation: afterFirst,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[2]!.message!, {
    status: 'succeeded', message: '受控重试已派发', observation: afterSecond,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 4)
  const afterThird = observation('observation-progressive-retry-4')
  afterThird.page.pageRevision = 2
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[3]!.message!, {
    status: 'succeeded', message: '第三次动作已派发', observation: afterThird,
  })).toMatchObject({ status: 204 })

  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(4)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('lets a new Agent decision after wait proceed when Gate is off', async () => {
  const first = observation('observation-retry-cap-1')
  first.elements[5] = { ...first.elements[5]!, accessibleName: '添加费用' }
  const afterFirst = observation('observation-retry-cap-2')
  afterFirst.elements[5] = { ...afterFirst.elements[5]!, accessibleName: '添加费用' }
  afterFirst.content = '中间态 1'
  const afterSecond = observation('observation-retry-cap-3')
  afterSecond.elements[5] = { ...afterSecond.elements[5]!, accessibleName: '添加费用' }
  afterSecond.content = '中间态 2'
  const drifted = observation('observation-retry-cap-4')
  drifted.elements[5] = { ...drifted.elements[5]!, accessibleName: '添加费用' }
  drifted.content = '异步页面漂移'
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-retry-cap' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: first.elements[5]!.handle }, reason: '首次打开。',
      }, id: 'retry-cap-first' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: afterFirst.elements[5]!.handle }, reason: '受控重试。',
      }, id: 'retry-cap-second' }],
      [{ name: 'wait_page', args: {}, id: 'retry-cap-wait' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: drifted.elements[5]!.handle }, reason: '不应被页面漂移解除的第三次。',
      }, id: 'retry-cap-third' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
    pageWaitMs: 0,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)
  const requests = () => events.filter((event) => event.type === 'tool.request').map((event) => event.message!)

  await waitFor(() => requests().length === 1)
  expect(await postToolResult(baseUrl, requests()[0]!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 2)
  expect(await postToolResult(baseUrl, requests()[1]!, {
    status: 'succeeded', message: '首次派发', observation: afterFirst,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 3)
  expect(await postToolResult(baseUrl, requests()[2]!, {
    status: 'succeeded', message: '第二次派发', observation: afterSecond,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 4)
  expect(requests()[3]).toMatchObject({ type: 'page.observe.request' })
  expect(await postToolResult(baseUrl, requests()[3]!, { status: 'succeeded', observation: drifted })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 5)
  const afterThird = observation('observation-retry-cap-5')
  afterThird.page.pageRevision = 2
  expect(await postToolResult(baseUrl, requests()[4]!, { status: 'succeeded', message: '等待后动作已派发', observation: afterThird })).toMatchObject({ status: 204 })
  await done

  expect(requests().filter((request) => request.type === 'page.execute.request')).toHaveLength(3)
})

it('treats same-named date choices for different controls as distinct actions', async () => {
  const initial = dateRangeObservation('range-1', 1, 'start-control')
  const afterStart = dateRangeObservation('range-2', 2, 'end-control', '2026-09-11')
  const afterEnd = dateRangeObservation('range-3', 3, undefined, '2026-09-11', '2026-09-11')
  let modelCalls = 0
  const model = {
    bindTools: () => ({
      invoke: async () => {
        modelCalls += 1
        if (modelCalls === 1) return { tool_calls: [{ name: 'observe_page', args: {}, id: 'observe-range' }] }
        if (modelCalls === 2) return { tool_calls: [{ name: 'execute_page_action', args: {
          action: { type: 'click', target: initial.elements[2]!.handle }, reason: '选择开始日期。',
        }, id: 'select-start' }] }
        if (modelCalls === 3) return { tool_calls: [{ name: 'execute_page_action', args: {
          action: { type: 'click', target: afterStart.elements[2]!.handle }, reason: '选择结束日期。',
        }, id: 'select-end' }] }
        return {}
      },
    }),
  }
  const requests: ToolMessage[] = []
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  let executeCount = 0
  context = core.createRun(session.sessionId, (event) => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    const response = event.message.type === 'page.observe.request'
      ? {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.observe.result' as const,
        payload: { result: { status: 'succeeded' as const, observation: initial } },
      }
      : {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result' as const,
        payload: { result: {
          status: 'succeeded' as const, message: '日期已选择',
          observation: executeCount++ === 0 ? afterStart : afterEnd,
          dispatch: 'sent' as const, effect: 'not-applicable' as const,
          evidence: [{ kind: 'event-dispatched' as const }],
        } },
      }
    queueMicrotask(() => context.gateway.resolve(response))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })

  await core.run(context)

  expect(requests.filter((request) => request.type === 'page.execute.request')).toHaveLength(2)
  expect(modelCalls).toBe(4)
  expect(context.waitingForUser).toBe(false)
})

it('correlates Agent page execution with its decision and runtime request', async () => {
  const logFile = join(tmpdir(), `agent-execution-correlation-${randomUUID()}.jsonl`)
  const previousLogFile = process.env.MODEL_LOG_FILE
  process.env.MODEL_LOG_FILE = logFile
  const before = observation('agent-correlation-before')
  before.elements[0] = {
    ...before.elements[0]!,
    control: { id: 'title', label: '报销标题', value: '' },
    value: '',
    availableActions: ['input'],
  }
  const after: PageObservation = structuredClone(before)
  after.page = { ...after.page, observationId: 'agent-correlation-after', pageRevision: 2 }
  after.elements = after.elements.map((element) => ({
    ...element,
    handle: { ...element.handle, observationId: after.page.observationId, pageRevision: after.page.pageRevision },
  }))
  after.elements[0] = {
    ...after.elements[0]!,
    control: { id: 'title', label: '报销标题', value: '上海差旅' },
    value: '上海差旅',
  }
  let modelCalls = 0
  const model = {
    bindTools: () => ({ invoke: async () => {
      modelCalls++
      if (modelCalls === 1) return { tool_calls: [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: before.elements[0]!.handle, value: '上海差旅' }, reason: '填写标题',
      }, id: 'execute-agent-correlation' }] }
      return { tool_calls: [{ name: 'finish_task', args: { kind: 'ready_for_submit', message: '完成' }, id: 'finish-agent-correlation' }] }
    } }),
  }
  const requests: ToolMessage[] = []
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  const context = core.createRun('agent-correlation', (event) => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, '填写报销标题')
  primeAgentContext(context, before)

  try {
    const running = core.run(context)
    await waitFor(() => requests.length === 1)
    const executeRequest = requests[0]!
    expect(executeRequest.type).toBe('page.execute.request')
    expect(context.gateway.resolve({
      protocolVersion: 1, sessionId: executeRequest.sessionId, requestId: executeRequest.requestId,
      type: 'page.execute.result', payload: { result: {
        status: 'succeeded', message: '已填写', observation: after,
        dispatch: 'sent', effect: 'not-applicable',
        evidence: [{ kind: 'event-dispatched' }],
      } },
    })).toBe(true)
    await running
    const rows = readFileSync(logFile, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    const execution = rows.find(row => row.event === 'execution.result' && row.details?.requestId === executeRequest?.requestId)
    expect(execution).toMatchObject({
      sessionId: 'agent-correlation',
      decisionId: expect.any(String),
      details: { requestId: executeRequest?.requestId, source: 'llm', status: 'succeeded' },
    })
  } finally {
    if (previousLogFile === undefined) delete process.env.MODEL_LOG_FILE
    else process.env.MODEL_LOG_FILE = previousLogFile
    rmSync(logFile, { force: true })
  }
})

it('does not apply a local semantic veto to a repeated date choice when Gate is off', async () => {
  const current = dateRangeObservation('range-1', 1, 'end-control')
  let modelCalls = 0
  const model = {
    bindTools: () => ({
      invoke: async () => {
        modelCalls += 1
        return modelCalls <= 2 ? { tool_calls: [{ name: 'execute_page_action', args: {
          action: { type: 'click', target: current.elements[2]!.handle }, reason: '重复选择结束日期。',
        }, id: `repeat-date-${modelCalls}` }] } : { tool_calls: [] }
      },
    }),
  }
  const requests: ToolMessage[] = []
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, (event) => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve(event.message.type === 'page.observe.request'
      ? {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.observe.result' as const,
        payload: { result: { status: 'succeeded' as const, observation: current } },
      }
      : {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result' as const,
        payload: { result: {
          status: 'succeeded' as const, message: '日期已选择', observation: current,
          dispatch: 'sent' as const, effect: 'not-applicable' as const,
          evidence: [{ kind: 'event-dispatched' as const }],
        } },
      }))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })
  await core.run(context)

  expect(requests.filter((request) => request.type === 'page.execute.request')).toHaveLength(2)
})

it('allows the same logical atomic action after a different successful action advances the page task', async () => {
  const first = observation('observation-1')
  const afterFirstClick = observation('observation-2')
  const afterDifferentInput = observation('observation-3')
  const afterRepeatedClick = observation('observation-4')
  const generate = vi.spyOn(
    FakeToolCallingModel.prototype as unknown as { _generate: (...args: unknown[]) => unknown },
    '_generate',
  )
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-reusable-atomic' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: first.elements[5]!.handle },
        reason: '首次添加费用明细。',
      }, id: 'first-add-detail' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: afterFirstClick.elements[7]!.handle, value: '2026-08-12' },
        reason: '填写当前明细日期。',
      }, id: 'fill-detail-date' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: afterDifferentInput.elements[5]!.handle },
        reason: '继续添加下一条费用明细。',
      }, id: 'second-add-detail' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)
  const requests = () => events.filter((event) => event.type === 'tool.request')

  await waitFor(() => requests().length === 1)
  expect(await postToolResult(baseUrl, requests()[0]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 2)
  expect(await postToolResult(baseUrl, requests()[1]!.message!, {
    status: 'succeeded', message: '已打开第一条明细', observation: afterFirstClick,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 3)
  expect(await postToolResult(baseUrl, requests()[2]!.message!, {
    status: 'succeeded', message: '已填写日期', observation: afterDifferentInput,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })

  await waitFor(() => requests().length === 4 || generate.mock.calls.length >= 5)
  expect(requests()).toHaveLength(4)
  expect(requests()[3]!.message).toMatchObject({
    type: 'page.execute.request',
    payload: { action: { type: 'click', target: afterDifferentInput.elements[5]!.handle } },
  })
  expect(await postToolResult(baseUrl, requests()[3]!.message!, {
    status: 'succeeded', message: '已打开第二条明细', observation: afterRepeatedClick,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })
  await done

  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  generate.mockRestore()
})

it('lets the Agent retry after changing an expected-effect target when Gate is off', async () => {
  const first = duplicateNameObservation('observation-1')
  const refreshed = duplicateNameObservation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-effect-target' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: first.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: first.elements[0]!.handle, key: 'expanded', equals: true },
        }, reason: '先验证第一个项目。',
      }, id: 'reject-first-effect-target' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: refreshed.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: refreshed.elements[1]!.handle, key: 'expanded', equals: true },
        }, reason: '改为验证第二个项目。',
      }, id: 'accept-second-effect-target' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'succeeded', message: '第一个后置条件尚未确认', observation: refreshed, effect: 'not-observed',
  })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  const afterRetry = duplicateNameObservation('observation-3')
  afterRetry.page.pageRevision = 2
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[2]!.message!, {
    status: 'succeeded', message: '已重新派发', observation: afterRetry,
  })).toMatchObject({ status: 204 })
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(3)
})

it('lets the Agent reconsider a rejected recovery action when Gate is off', async () => {
  const first = selectObservation('observation-1')
  const refreshed = selectObservation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-duplicate' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: first.elements[1]!.handle, value: '每刻科技' },
        reason: '测试首次恢复。',
      }, id: 'reject-duplicate' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: refreshed.elements[1]!.handle, value: '每刻科技' },
        reason: '测试重复恢复。',
      }, id: 'duplicate-action' }],
      [],
    ] }),
    toolTimeoutMs: 50,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'rejected',
    message: '页面拒绝重复选择',
    failure: { code: 'OPTION_NOT_AVAILABLE' },
    observation: refreshed,
  })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  const afterRetry = selectObservation('observation-3')
  afterRetry.page.pageRevision = 2
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[2]!.message!, {
    status: 'succeeded', message: '已按新决策重试', observation: afterRetry,
  })).toMatchObject({ status: 204 })
  await done
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(3)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('does not send a stale old-handle recovery action to the page gateway twice', async () => {
  const first = selectObservation('observation-1')
  const refreshed = selectObservation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-old-handle' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: first.elements[1]!.handle, value: '每刻科技' },
        reason: '测试旧句柄首次恢复。',
      }, id: 'reject-old-handle' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: first.elements[1]!.handle, value: '每刻科技' },
        reason: '测试旧句柄重复恢复。',
      }, id: 'repeat-old-handle' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'stale', message: '页面已变化', observation: refreshed,
  })).toMatchObject({ status: 204 })

  await done
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(2)
})

it('keeps same-name controls distinct when tracking recovered Agent actions', async () => {
  const first = duplicateNameObservation('observation-1')
  const refreshed = duplicateNameObservation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-duplicate-names' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: first.elements[0]!.handle, value: '每刻科技' },
        reason: '测试同名控件的首次选择。',
      }, id: 'reject-first-project' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: refreshed.elements[1]!.handle, value: '每刻科技' },
        reason: '测试同名控件的第二次选择。',
      }, id: 'execute-second-project' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'rejected', message: '第一个项目不可用', failure: { code: 'OPTION_NOT_AVAILABLE' }, observation: refreshed,
  })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[2]!.message!, {
    status: 'succeeded', message: '第二个项目已选择', observation: refreshed,
  })).toMatchObject({ status: 204 })

  await done
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(3)
})

it('routes a same-name action to its unique compatible descendant', async () => {
  const current = nestedDuplicateActionObservation()
  const generate = vi.spyOn(
    FakeToolCallingModel.prototype as unknown as { _generate: (...args: unknown[]) => unknown },
    '_generate',
  )
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-nested-duplicate' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: current.elements[9]!.handle, value: '客户工作餐' },
        reason: '填写当前明细说明。',
      }, id: 'input-nested-duplicate' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)
  const requests = () => events.filter((event) => event.type === 'tool.request')

  await waitFor(() => requests().length === 1)
  expect(await postToolResult(baseUrl, requests()[0]!.message!, { status: 'succeeded', observation: current })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 2 || generate.mock.calls.length >= 3)

  expect(requests()).toHaveLength(2)
  expect(requests()[1]!.message).toMatchObject({
    type: 'page.execute.request',
    payload: { action: {
      type: 'input', target: current.elements[10]!.handle, value: '客户工作餐',
    } },
  })
  expect(await postToolResult(baseUrl, requests()[1]!.message!, {
    status: 'succeeded', message: '说明已填写', observation: current,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })
  await done

  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it.each([
  ['the source exposes actions beyond click', (current: PageObservation) => {
    current.elements[9]!.affordances!.push({
      action: 'focus', source: 'native', evidence: [{ kind: 'native-element' }],
    })
    current.elements[9]!.availableActions!.push('focus')
  }],
  ['the compatible target is related by controls instead of contains', (current: PageObservation) => {
    current.elements[10]!.relation = 'controls'
  }],
  ['the source is an unsupported DOM boundary', (current: PageObservation) => {
    current.elements[9]!.unsupportedBoundary = { code: 'CROSS_ORIGIN_FRAME' }
  }],
  ['more than one compatible contained descendant exists', (current: PageObservation) => {
    current.elements.push({
      ...current.elements[10]!,
      handle: { ...current.elements[10]!.handle, elementId: 'second-description-editor' },
    })
  }],
] as const)('does not retarget a same-name action when %s', async (_case, arrange) => {
  const current = nestedDuplicateActionObservation()
  arrange(current)
  const generate = vi.spyOn(
    FakeToolCallingModel.prototype as unknown as { _generate: (...args: unknown[]) => unknown },
    '_generate',
  )
  const callsBeforeRun = generate.mock.calls.length
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-unsafe-retarget' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: current.elements[9]!.handle, value: '客户工作餐' },
        reason: '填写当前明细说明。',
      }, id: 'input-unsafe-retarget' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)
  const requests = () => events.filter((event) => event.type === 'tool.request')

  await waitFor(() => requests().length === 1)
  expect(await postToolResult(baseUrl, requests()[0]!.message!, { status: 'succeeded', observation: current })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 2 || generate.mock.calls.length >= callsBeforeRun + 2)
  if (requests()[1]) {
    expect(await postToolResult(baseUrl, requests()[1]!.message!, {
      status: 'succeeded', message: '不应派发的动作', observation: current,
      dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
    })).toMatchObject({ status: 204 })
  }
  await done

  expect(requests()).toHaveLength(1)
})

it('does not accumulate recoverable failures across action types for one target', async () => {
  const first = observation('observation-1')
  const second = observation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-cross-action-recovery' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: first.elements[0]!.handle },
        reason: '测试点击恢复失败。',
      }, id: 'recover-click' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: second.elements[0]!.handle, value: '新的报销标题' },
        reason: '测试输入恢复失败。',
      }, id: 'recover-input' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  for (const [index, current] of [second, observation('observation-3')].entries()) {
    await waitFor(() => events.filter((event) => event.type === 'tool.request').length === index + 2)
    const request = events.filter((event) => event.type === 'tool.request')[index + 1]!.message!
    expect(await postToolResult(baseUrl, request, {
      status: 'rejected',
      message: '当前策略不可用',
      failure: { code: 'ELEMENT_NOT_INTERACTABLE' },
      observation: current,
    })).toMatchObject({ status: 204 })
  }

  await done
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(3)
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('waits for the user after two different same-action recovery strategies fail with one cause', async () => {
  const first = observation('observation-1')
  const second = observation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-recovery-limit' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: first.elements[0]!.handle, value: 'bad-one' },
        reason: '测试第一次输入恢复失败。',
      }, id: 'recover-one' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: second.elements[0]!.handle, value: 'bad-two' },
        reason: '测试第二次输入恢复失败。',
      }, id: 'recover-two' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  for (const [index, current] of [second, observation('observation-3')].entries()) {
    await waitFor(() => events.filter((event) => event.type === 'tool.request').length === index + 2)
    const request = events.filter((event) => event.type === 'tool.request')[index + 1]!.message!
    expect(await postToolResult(baseUrl, request, {
      status: 'rejected',
      message: '仍不能填写',
      failure: { code: 'ELEMENT_NOT_INTERACTABLE' },
      observation: current,
    })).toMatchObject({ status: 204 })
  }

  await done
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(3)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('reports a resolved failed resume observation as incomplete', async () => {
  const core = new AgentCore()
  let task: ReturnType<AgentCore['offerRuntimeTask']>
  const channel = {
    offer: vi.fn(() => true),
    sendTool: vi.fn((_sessionId: string, message: ToolMessage) => {
      queueMicrotask(() => core.resolveRuntimeToolResult(task!, {
        protocolVersion: 1,
        sessionId: message.sessionId,
        requestId: message.requestId,
        type: 'page.observe.result',
        payload: { result: { status: 'failed', message: '页面暂不可观察', observation: null } },
      }))
      return true
    }),
    sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true),
    pause: vi.fn(),
    resume: vi.fn(),
  }
  task = core.offerRuntimeTask('socket-1', session.sessionId, {
    mode: 'scripted', model: 'deepseek-v4-pro', thinking: false,
  }, channel)
  expect(task).not.toBeNull()
  core.takeoverRuntimeTask(task!, 2, channel)

  await core.resumeRuntimeTask(task!, channel)

  expect(channel.sendActivity).toHaveBeenLastCalledWith(
    session.sessionId,
    '重新观察未完成，请继续填写或发起新任务',
  )
})

it('continues the Agent ReAct loop from a fresh observation after user takeover resume', async () => {
  const resumed = observation('observation-after-takeover')
  const handoff = {
    entries: [{
      eventType: 'change' as const,
      target: { name: '出发地', role: 'combobox' },
      finalState: '已填写',
    }],
  }
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'resume-agent-observe' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: resumed.elements[0]!.handle },
        reason: '根据人工操作后的页面状态继续填写。',
      }, id: 'resume-agent-click' }],
      [],
    ] }),
  })
  let task: ReturnType<AgentCore['offerRuntimeTask']>
  const requests: ToolMessage[] = []
  const channel = {
    offer: vi.fn(() => true),
    sendTool: vi.fn((_sessionId: string, message: ToolMessage) => {
      requests.push(message)
      queueMicrotask(() => {
        const result = message.type === 'page.observe.request'
          ? { status: 'succeeded', observation: resumed }
          : { status: 'succeeded', message: 'Action completed', dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }], observation: resumed }
        core.resolveRuntimeToolResult(task!, {
          protocolVersion: 1, sessionId: message.sessionId, requestId: message.requestId,
          type: message.type === 'page.observe.request' ? 'page.observe.result' : 'page.execute.result',
          payload: { result },
        })
      })
      return true
    }),
    sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true),
    pause: vi.fn(),
    resume: vi.fn(),
  }
  task = core.offerRuntimeTask('socket-1', session.sessionId, {
    mode: 'agent', model: 'deepseek-v4-pro', thinking: false,
  }, channel, '点击报销标题')
  expect(task).not.toBeNull()
  core.takeoverRuntimeTask(task!, 2, channel)

  await core.resumeRuntimeTask(task!, channel, handoff)

  expect(requests.filter((request) => request.type === 'page.observe.request')).toHaveLength(2)
  expect(requests.at(-1)).toMatchObject({
    type: 'page.execute.request', payload: { action: { type: 'click', target: resumed.elements[0]!.handle } },
  })
  expect(channel.sendActivity).toHaveBeenCalledWith(
    session.sessionId,
    '已记录人工处理\n出发地：已填写',
  )
})

it('keeps a resumed task amendment in the next candidate Agent model input', async () => {
  vi.stubEnv('AGENT_CONTEXT_PROJECTION_VARIANT', 'candidate')
  const fresh = observation('amendment-fresh-observation')
  const inputs: unknown[] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async (input: unknown) => {
      inputs.push(input)
      return {}
    } }) } as never,
    toolTimeoutMs: 1_000,
  })
  let task: ReturnType<AgentCore['offerRuntimeTask']>
  const channel = {
    offer: vi.fn(() => true),
    sendTool: vi.fn((_sessionId: string, message: ToolMessage) => {
      queueMicrotask(() => core.resolveRuntimeToolResult(task!, {
        protocolVersion: 1,
        sessionId: message.sessionId,
        requestId: message.requestId,
        type: 'page.observe.result',
        payload: { result: { status: 'succeeded', observation: fresh } },
      }))
      return true
    }),
    sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true),
    pause: vi.fn(),
    resume: vi.fn(),
  }
  task = core.offerRuntimeTask('socket-amendment', session.sessionId, {
    mode: 'agent', model: 'deepseek-v4-pro', thinking: false,
  }, channel, '填写当前表单')
  expect(task).not.toBeNull()
  primeAgentContext(task!.context, observation('amendment-before-takeover'))
  core.takeoverRuntimeTask(task!, 2, channel)

  await core.resumeRuntimeTask(task!, channel, undefined, undefined, '金额改成 480')

  const messages = inputs[0] as Array<{ content?: unknown }>
  const projection = JSON.parse(String(messages[1]?.content)) as {
    agentState: { userModificationHistory?: unknown[] }
  }
  expect(projection.agentState.userModificationHistory).toEqual([
    expect.objectContaining({ text: '金额改成 480', retiredGoalIds: [] }),
  ])
})

it('resumes an Agent after an ask_user answer and observes before continuing', async () => {
  const current = observation('ask-user-observation')
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'ask-observe' }],
      [{ name: 'ask_user', args: { questionId: 'amounts', question: '请补充金额', options: [], allowFreeText: true }, id: 'ask-amounts' }],
      [{ name: 'finish_task', args: { kind: 'ready_for_submit', message: '用户已补充信息' }, id: 'ask-finish' }],
    ] }),
  })
  let task: ReturnType<AgentCore['offerRuntimeTask']>
  const requests: ToolMessage[] = []
  const channel = {
    offer: vi.fn(() => true),
    sendTool: vi.fn((_sessionId: string, message: ToolMessage) => {
      requests.push(message)
      queueMicrotask(() => core.resolveRuntimeToolResult(task!, {
        protocolVersion: 1, sessionId: message.sessionId, requestId: message.requestId,
        type: message.type === 'page.observe.request' ? 'page.observe.result' : 'page.execute.result',
        payload: { result: message.type === 'page.observe.request' ? { status: 'succeeded', observation: current } : { status: 'succeeded', message: 'Action completed', dispatch: 'sent', effect: 'satisfied', evidence: [{ kind: 'event-dispatched' }], observation: current } },
      }))
      return true
    }),
    sendQuestion: vi.fn(() => true),
    sendStatus: vi.fn(() => true), sendActivity: vi.fn(() => true), pause: vi.fn(), resume: vi.fn(),
  }
  task = core.offerRuntimeTask('socket-1', session.sessionId, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false }, channel, '补充费用金额')
  await core.run(task!.context)
  expect(channel.sendQuestion).toHaveBeenCalledWith(session.sessionId, expect.objectContaining({ questionId: 'amounts' }))
  expect(task!.context.waitingForUser).toBe(true)
  await core.resumeRuntimeTask(task!, channel, undefined, { questionId: 'amounts', value: '高铁268，餐饮186', source: 'free_text' })
  expect(requests.filter((request) => request.type === 'page.observe.request')).toHaveLength(2)
  expect(channel.sendStatus).toHaveBeenCalledWith(session.sessionId, 'waiting_user')
})

it('turns a waiting_user finish decision into a resumable input question', async () => {
  const current = observation('finish-waiting-user')
  const questions: Array<import('../src/server/agent.js').RuntimeUserQuestion> = []
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [[{
      name: 'finish_task',
      args: { kind: 'waiting_user', message: '请补充费用金额后继续。' },
      id: 'finish-waiting',
    }]] }),
  })
  const context = core.createRun(
    'finish-waiting-user-session',
    () => {},
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '补充费用金额',
    undefined,
    undefined,
    undefined,
    undefined,
    question => { questions.push(question); return true },
  )
  primeAgentContext(context, current)
  await core.run(context)
  expect(questions).toHaveLength(1)
  expect(questions[0]).toMatchObject({
    question: '请补充费用金额后继续。',
    options: [],
    allowFreeText: true,
    purpose: 'input',
  })
  expect(context.waitingForUser).toBe(true)
})

it('preserves the duplicate dispatch budget across an ordinary resume', async () => {
  const current = observation('resume-duplicate-budget')
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [[]] }),
    toolTimeoutMs: 1_000,
  })
  let task: ReturnType<AgentCore['offerRuntimeTask']>
  const channel = {
    offer: vi.fn(() => true),
    sendTool: vi.fn((_sessionId: string, message: ToolMessage) => {
      queueMicrotask(() => core.resolveRuntimeToolResult(task!, {
        protocolVersion: 1, sessionId: message.sessionId, requestId: message.requestId,
        type: 'page.observe.result',
        payload: { result: { status: 'succeeded', observation: current } },
      }))
      return true
    }),
    sendStatus: vi.fn(() => true), sendActivity: vi.fn(() => true), pause: vi.fn(), resume: vi.fn(),
  }
  task = core.offerRuntimeTask('socket-duplicate-budget', session.sessionId, {
    mode: 'agent', model: 'deepseek-v4-pro', thinking: false,
  }, channel, '继续当前任务')
  expect(task).not.toBeNull()
  task!.context.lastDispatchedAtomicSignature = 'click:target:'
  task!.context.lastDispatchedMadeProgress = true
  task!.context.consecutiveAtomicDispatches = 2
  core.takeoverRuntimeTask(task!, 2, channel)

  await core.resumeRuntimeTask(task!, channel)

  expect(task!.context).toMatchObject({
    lastDispatchedAtomicSignature: 'click:target:',
    lastDispatchedMadeProgress: true,
    consecutiveAtomicDispatches: 2,
  })
})

it('resolves a structured ask_user target alias and preserves option metadata', async () => {
  const current = observation('ask-user-anchor-observation')
  const questions: Array<import('../src/server/agent.js').RuntimeUserQuestion> = []
  const wireDecision = {
    evaluationPreviousGoal: 'success',
    memory: '项目字段缺少业务判断',
    nextGoal: '询问项目归属',
    kind: 'ask_user',
    message: '',
    actions: [],
    target: 'e1',
    questionId: 'title',
    question: '这笔差旅费应归属哪个项目？',
    options: [{
      id: 'marketing',
      label: '市场活动费用',
      description: '页面上下文显示该费用用于市场活动',
      recommended: true,
    }],
    allowFreeText: true,
  }
  const core = new AgentCore({
    structuredDecisions: true,
    model: {
      bindTools: () => ({
        invoke: async () => ({
          tool_calls: [{ name: 'agent_decision', id: 'anchored-question', args: JSON.stringify(wireDecision) }],
        }),
      }),
    } as never,
    toolTimeoutMs: 1_000,
  })
  const context = core.createRun(
    session.sessionId,
    () => undefined,
    { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
    '确认项目归属',
    undefined,
    undefined,
    undefined,
    undefined,
    (question) => { questions.push(question); return true },
  )
  primeAgentContext(context, current)

  await core.run(context)

  expect(questions[0]).toMatchObject({
    questionId: 'title',
    target: current.elements[0]!.handle,
    options: [{
      id: 'marketing',
      label: '市场活动费用',
      description: '页面上下文显示该费用用于市场活动',
      recommended: true,
    }],
  })
})

it('emits a terminal failure when a page tool times out', async () => {
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [[{ name: 'observe_page', args: {}, id: 'timeout-1' }]] }),
    toolTimeoutMs: 10,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    }),
  })
  const { events, done } = streamEvents(response)

  await done
  expect(events.at(-1)).toMatchObject({ type: 'task.failed', message: 'Tool request timed out' })
})

it('emits a terminal failure before issuing page tool request beyond the step limit', async () => {
  const maxSteps = 2
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'execute_page_action', args: { action: { type: 'click', target: observation().elements[0]!.handle }, reason: '测试步数限制' }, id: 'step-1' }],
      [{ name: 'execute_page_action', args: { action: { type: 'click', target: observation().elements[1]!.handle }, reason: '超过步数的第二个动作' }, id: 'step-2' }],
    ] }),
    toolTimeoutMs: 1_000,
    maxSteps,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    }),
  })
  const { events, done } = streamEvents(response)

  for (let completed = 0; completed < maxSteps; completed += 1) {
    await waitFor(() => events.filter((event) => event.type === 'tool.request').length > completed)
    const request = events.filter((event) => event.type === 'tool.request')[completed]!.message!
    expect((await postResult(baseUrl, request)).status).toBe(204)
  }
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(maxSteps)
  expect(events.at(-1)).toMatchObject({
    type: 'task.failed', message: `超过最大执行步数 ${maxSteps}`,
  })
})

it('restricts CORS to the demo origin and returns 405 for unsupported methods', async () => {
  const baseUrl = await start()
  const route = `${baseUrl}/api/sessions/${session.sessionId}/runs`
  const allowed = await fetch(route, {
    method: 'OPTIONS', headers: { origin: 'http://127.0.0.1:5173' },
  })
  expect(allowed.status).toBe(204)
  expect(allowed.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:5173')

  const denied = await fetch(route, {
    method: 'OPTIONS', headers: { origin: 'https://untrusted.example' },
  })
  expect(denied.status).toBe(204)
  expect(denied.headers.get('access-control-allow-origin')).toBeNull()

  const unsupported = await fetch(route, { method: 'GET' })
  expect(unsupported.status).toBe(405)
})

it('uses the request execution mode with an injected Agent model', async () => {
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [[]] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    }),
  })
  const { events, done } = streamEvents(response)
  await completeCoreObservation(baseUrl, events)
  await done
  expect(events.at(-1)).toEqual({ type: 'task.ready_for_submit', sessionId: session.sessionId })
})

it('sends disabled thinking to an OpenAI-compatible provider', async () => {
  const previousApiKey = process.env.OPENAI_API_KEY
  const previousBaseUrl = process.env.OPENAI_BASE_URL
  let requestUrl = ''
  let requestBody: unknown
  const provider = createServer(async (request, response) => {
    requestUrl = request.url ?? ''
    let body = ''
    for await (const chunk of request) body += chunk
    requestBody = JSON.parse(body)
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({
      id: 'chatcmpl-demo', object: 'chat.completion', created: 0, model: 'deepseek-v4-pro',
      choices: [{ index: 0, message: { role: 'assistant', content: '已完成' }, finish_reason: 'stop' }],
    }))
  })
  servers.push(provider)
  await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve))
  const providerPort = (provider.address() as AddressInfo).port
  process.env.OPENAI_API_KEY = 'test-key'
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${providerPort}`
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        session,
        options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
      }),
    })
    const { events, done } = streamEvents(response)
    await completeCoreObservation(baseUrl, events)
    await done
    expect(requestUrl).toContain('/chat/completions')
    expect(requestBody).toMatchObject({ thinking: { type: 'disabled' } })
    expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  } finally {
    if (previousApiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousApiKey
    if (previousBaseUrl === undefined) delete process.env.OPENAI_BASE_URL
    else process.env.OPENAI_BASE_URL = previousBaseUrl
  }
})

it('uses the allowlisted per-run DeepSeek model', async () => {
  const previousApiKey = process.env.OPENAI_API_KEY
  const previousBaseUrl = process.env.OPENAI_BASE_URL
  let requestBody: unknown
  const provider = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    requestBody = JSON.parse(body)
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({
      id: 'chatcmpl-demo', object: 'chat.completion', created: 0, model: 'deepseek-v4-flash',
      choices: [{ index: 0, message: { role: 'assistant', content: '已完成' }, finish_reason: 'stop' }],
    }))
  })
  servers.push(provider)
  await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve))
  const providerPort = (provider.address() as AddressInfo).port
  process.env.OPENAI_API_KEY = 'test-key'
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${providerPort}`
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        session,
        options: { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
      }),
    })
    expect(response.status).toBe(200)
    const { events, done } = streamEvents(response)
    await completeCoreObservation(baseUrl, events)
    await done
    expect(requestBody).toMatchObject({
      model: 'deepseek-v4-flash',
      thinking: { type: 'disabled' },
    })
    expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  } finally {
    if (previousApiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousApiKey
    if (previousBaseUrl === undefined) delete process.env.OPENAI_BASE_URL
    else process.env.OPENAI_BASE_URL = previousBaseUrl
  }
})

it('explicitly enables DeepSeek thinking for an Agent run', async () => {
  const previousApiKey = process.env.OPENAI_API_KEY
  const previousBaseUrl = process.env.OPENAI_BASE_URL
  let requestBody: unknown
  const provider = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    requestBody = JSON.parse(body)
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({
      id: 'chatcmpl-demo', object: 'chat.completion', created: 0, model: 'deepseek-v4-pro',
      choices: [{ index: 0, message: { role: 'assistant', content: '已完成' }, finish_reason: 'stop' }],
    }))
  })
  servers.push(provider)
  await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve))
  const providerPort = (provider.address() as AddressInfo).port
  process.env.OPENAI_API_KEY = 'test-key'
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${providerPort}`
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        session,
        options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: true },
      }),
    })
    const { events, done } = streamEvents(response)
    await completeCoreObservation(baseUrl, events)
    await done
    expect(requestBody).toMatchObject({ thinking: { type: 'enabled' } })
    expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  } finally {
    if (previousApiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousApiKey
    if (previousBaseUrl === undefined) delete process.env.OPENAI_BASE_URL
    else process.env.OPENAI_BASE_URL = previousBaseUrl
  }
})

it('writes correlated Runtime socket open and close events without browser payloads', async () => {
  const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const baseUrl = await start({ toolTimeoutMs: 1_000, validateBootstrapToken: () => true })
  const { socket } = await runtimeClient(baseUrl)
  const closed = new Promise<void>((resolve) => socket.once('close', () => resolve()))
  socket.close()
  await closed
  await waitFor(() => write.mock.calls.length === 2)

  const events = write.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
  expect(events).toContainEqual(expect.objectContaining({ event: 'runtime.socket.open' }))
  expect(events).toContainEqual(expect.objectContaining({ event: 'runtime.socket.closed' }))
})

it('writes task offer, acceptance, and tool dispatch with the same Runtime session', async () => {
  const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: () => true,
    model: new FakeToolCallingModel({ toolCalls: [[{ name: 'observe_page', args: {}, id: 'observe-1' }]] }),
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-observability', {
      mode: 'agent', model: 'deepseek-v4-pro', thinking: false, taskInput: 'UNIQUE_TASK_SECRET',
    })
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'accept-observability', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-observability',
    }))
    await waitForRuntime(messages, (message) => message.type === 'tool.request')
    await waitFor(() => write.mock.calls.length >= 5)

    const events = write.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ event: 'run.offered', taskId: offered.taskId, sessionId: expect.any(String) }),
      expect.objectContaining({ event: 'run.accepted', taskId: offered.taskId, sessionId: expect.any(String) }),
      expect.objectContaining({ event: 'tool.dispatched', sessionId: expect.any(String), pageId: 'page-observability' }),
    ]))
    expect(JSON.stringify(events)).not.toContain('UNIQUE_TASK_SECRET')
  } finally {
    socket.close()
  }
})

it('instructs the Agent to ground relative dates in browser temporal facts', () => {
  expect(systemPrompt).toContain('browserState.page.temporalContext')
  expect(systemPrompt).toContain('localDate')
  expect(systemPrompt).toContain('timeZone')
})

it('turns an authorization-required page result into a one-shot user question', async () => {
  const current = observation('observation-authorization')
  const submit = current.elements.at(-1)!
  const events: AgentEvent[] = []
  const questions: Array<import('../src/server/agent.js').RuntimeUserQuestion> = []
  const model = {
    bindTools: () => ({ invoke: async () => ({ tool_calls: [{
      name: 'execute_page_action', id: 'authorize-submit', args: {
        action: { type: 'click', target: submit.handle }, reason: '提交当前页面单据',
      },
    }] }) }),
  }
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(
    'authorization-session',
    (event) => {
      events.push(event)
      if (event.type !== 'tool.request') return
      queueMicrotask(() => context.gateway.resolve({
        protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result', payload: { result: {
          status: 'authorization_required',
          message: '需要用户授权',
          dispatch: 'not-sent', effect: 'not-applicable',
          failure: { code: 'TRUSTED_ACTIVATION_REQUIRED' },
          authorization: {
            authorizationId: 'auth-submit-1', target: { elementId: submit.handle.elementId, accessibleName: '提交报销单' },
            actionType: 'click', pageRevision: current.page.pageRevision,
          },
          evidence: [{ kind: 'user-takeover' }], observation: current,
        } },
      }))
    },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '提交报销单', undefined, undefined, undefined, undefined,
    (question) => { questions.push(question); return true },
  )
  primeAgentContext(context, current)

  await core.run(context)

  expect(questions[0]).toMatchObject({
    purpose: 'action_authorization',
    question: '是否点击「提交报销单」？',
    target: submit.handle,
    options: [
      {
        id: 'cancel',
        label: '暂不执行',
        description: '保留当前页面状态，AI 不执行该动作',
        recommended: true,
      },
      {
        id: 'authorize',
        label: '确认执行',
        description: 'AI 将点击该按钮一次',
      },
    ],
  })
  expect(questions[0]!.question).not.toContain('click')
  expect(events.some((event) => event.type === 'task.ready_for_submit')).toBe(false)
  expect(context.waitingForUser).toBe(true)
})

it('describes authorization questions without technical action enums', async () => {
  const cases = [
    {
      name: 'role-only click target',
      authorization: { authorizationId: 'auth-role-1', target: { elementId: 'submit-role', role: 'button' }, actionType: 'click' as const },
      expected: '是否点击该按钮？',
    },
    {
      name: 'pressKey without a named target',
      authorization: { authorizationId: 'auth-key-1', target: { elementId: 'key-target' }, actionType: 'pressKey' as const },
      expected: '是否执行按键操作？',
    },
  ]
  for (const item of cases) {
    const current = observation(`observation-${item.name.replace(/\W+/g, '-')}`)
    const element = current.elements.at(-1)!
    const questions: Array<import('../src/server/agent.js').RuntimeUserQuestion> = []
    const model = {
      bindTools: () => ({ invoke: async () => ({ tool_calls: [{
        name: 'execute_page_action', id: `authorize-${item.authorization.authorizationId}`, args: {
          action: { type: item.authorization.actionType, target: element.handle, ...(item.authorization.actionType === 'pressKey' ? { key: 'Enter' as const } : {}) }, reason: '验证授权文案',
        },
      }] }) }),
    }
    const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
    let context: ReturnType<AgentCore['createRun']>
    context = core.createRun(
      `authorization-copy-${item.authorization.authorizationId}`,
      (event) => {
        if (event.type !== 'tool.request') return
        queueMicrotask(() => context.gateway.resolve({
          protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
          type: 'page.execute.result', payload: { result: {
            status: 'authorization_required',
            message: '需要用户授权',
            dispatch: 'not-sent', effect: 'not-applicable',
            failure: { code: 'TRUSTED_ACTIVATION_REQUIRED' },
            authorization: { ...item.authorization, target: { ...item.authorization.target, elementId: element.handle.elementId }, pageRevision: current.page.pageRevision },
            evidence: [{ kind: 'user-takeover' }], observation: current,
          } },
        }))
      },
      { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
      '验证授权文案', undefined, undefined, undefined, undefined,
      (question) => { questions.push(question); return true },
    )
    primeAgentContext(context, current)

    await core.run(context)

    expect(questions[0]!.question, item.name).toBe(item.expected)
    expect(questions[0]!.question, item.name).not.toMatch(/click|pressKey|button/)
  }
})

it('does not infer an authorization action from a visible control when the model finishes', async () => {
  const current = observation('observation-ready-authorization')
  const submit = { ...current.elements.at(-1)!, tagName: 'button', role: 'button', requiresUserAuthorization: true }
  current.elements[current.elements.length - 1] = submit
  const questions: Array<import('../src/server/agent.js').RuntimeUserQuestion> = []
  const model = {
    bindTools: () => ({ invoke: async () => ({ tool_calls: [{ name: 'finish_task', id: 'ready-too-early', args: { kind: 'ready_for_submit', message: '已完成' } }] }) }),
  }
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(
    'ready-authorization-session',
    (event) => {
      if (event.type !== 'tool.request') return
      queueMicrotask(() => context.gateway.resolve({
        protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result', payload: { result: {
          status: 'authorization_required', message: '需要用户授权', dispatch: 'not-sent', effect: 'not-applicable',
          failure: { code: 'TRUSTED_ACTIVATION_REQUIRED' },
          authorization: { authorizationId: 'auth-ready-1', target: { elementId: submit.handle.elementId, accessibleName: '提交报销单' }, actionType: 'click', pageRevision: current.page.pageRevision },
          evidence: [{ kind: 'user-takeover' }], observation: current,
        } },
      }))
    },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '请填写并提交', undefined, undefined, undefined, undefined,
    (question) => { questions.push(question); return true },
  )
  primeAgentContext(context, current)

  await core.run(context)

  expect(questions).toHaveLength(0)
  expect(context.waitingForUser).toBe(false)
  expect(context.outcome).toBe('ready_for_submit')
})

it('blocks submit authorization until visible required fields are complete', async () => {
  const current = observation('observation-required-before-authorization')
  current.elements[0] = {
    ...current.elements[0]!, value: '', state: { required: true },
  }
  const submit = { ...current.elements.at(-1)!, tagName: 'button', role: 'button', requiresUserAuthorization: true }
  current.elements[current.elements.length - 1] = submit
  const requests: ToolMessage[] = []
  const questions: Array<import('../src/server/agent.js').RuntimeUserQuestion> = []
  const activities: string[] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{
      name: 'finish_task', id: 'required-before-authorization-ready', args: { kind: 'ready_for_submit', message: '已完成' },
    }] }) }) } as never,
    toolTimeoutMs: 1_000,
  })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(
    session.sessionId,
    (event) => {
      if (event.type !== 'tool.request') return
      requests.push(event.message)
      queueMicrotask(() => context.gateway.resolve({
        protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result', payload: { result: {
          status: 'authorization_required', message: '需要用户授权', dispatch: 'not-sent', effect: 'not-applicable',
          failure: { code: 'TRUSTED_ACTIVATION_REQUIRED' },
          authorization: {
            authorizationId: 'auth-required-1', target: { elementId: submit.handle.elementId, accessibleName: '提交报销单' },
            actionType: 'click', pageRevision: current.page.pageRevision,
          },
          evidence: [{ kind: 'user-takeover' }], observation: current,
        } },
      }))
    },
    { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
    '填写并提交当前页面',
    (text) => activities.push(text),
    undefined, undefined, undefined,
    (question) => { questions.push(question); return true },
  )
  primeAgentContext(context, current)

  await core.run(context)

  expect(requests).toHaveLength(0)
  expect(questions).toHaveLength(0)
  expect(activities).toContain('以下必填项尚未完成：报销标题')
})

it('executes the exact authorized action after the user selects allow once', async () => {
  const current = observation('observation-authorization-resume')
  const action = { type: 'click' as const, target: current.elements.at(-1)!.handle }
  const events: AgentEvent[] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{ name: 'finish_task', id: 'done', args: { kind: 'ready_for_submit', message: '授权动作完成' } }] }) }) } as never,
    toolTimeoutMs: 1_000,
  })
  let task: RuntimeTask
  const channel = {
    offer: () => true,
    sendTool: () => true,
    sendStatus: vi.fn(() => true), sendActivity: vi.fn(() => true), pause: vi.fn(), resume: vi.fn(),
  }
  const context = core.createRun('authorization-resume', (event) => {
    events.push(event)
    if (event.type !== 'tool.request') return
    queueMicrotask(() => task.recovery?.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: {
        status: 'succeeded', message: 'authorized click', dispatch: 'sent', effect: 'not-applicable',
        evidence: [{ kind: 'event-dispatched' }], observation: current,
      } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false })
  primeAgentContext(context, current)
  context.coordinator.takeover(current.page.pageRevision)
  context.session = context.coordinator.snapshot()
  context.pendingAuthorization = { questionId: 'authorize-auth-1', authorizationId: 'auth-1', action }
  task = { taskId: 'task-authorization-resume', context }

  await core.resumeRuntimeTask(task, channel, undefined, {
    questionId: 'authorize-auth-1', value: '允许执行一次', source: 'option', optionId: 'authorize',
  })

  expect(events.map((event) => event.type === 'tool.request' ? event.message?.type : event.type)).toContain('page.execute.authorized.request')
  expect(channel.sendStatus).toHaveBeenCalledWith('authorization-resume', 'executing')
})

it('dispatches no page action when the user rejects a prepared authorization', async () => {
  const current = observation('observation-authorization-rejected')
  const action = { type: 'click' as const, target: current.elements.at(-1)!.handle }
  const events: AgentEvent[] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [] }) }) } as never,
    toolTimeoutMs: 1_000,
  })
  const context = core.createRun('authorization-rejected', event => events.push(event), {
    mode: 'agent', model: 'deepseek-v4-pro', thinking: false,
  })
  primeAgentContext(context, current)
  context.coordinator.takeover(current.page.pageRevision)
  context.session = context.coordinator.snapshot()
  context.pendingAuthorization = { questionId: 'authorize-auth-rejected', authorizationId: 'auth-rejected', action }
  const task: RuntimeTask = { taskId: 'task-authorization-rejected', context }
  const channel = {
    offer: () => true, sendTool: () => true, sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true), pause: vi.fn(), resume: vi.fn(),
  }

  await core.resumeRuntimeTask(task, channel, undefined, {
    questionId: 'authorize-auth-rejected', value: '暂不执行', source: 'option', optionId: 'cancel',
  })

  expect(events.filter(event => event.type === 'tool.request')).toHaveLength(0)
  expect(channel.sendStatus).toHaveBeenCalledWith('authorization-rejected', 'waiting_user')
})

it('lets SDK reject an expired targeted authorization without invalidating it by observing first', async () => {
  const current = observation('gate-approval-before')
  const changed = observation('gate-approval-after')
  changed.page.pageRevision = current.page.pageRevision + 1
  const action = { type: 'click' as const, target: current.elements[0]!.handle }
  const events: AgentEvent[] = []
  const core = new AgentCore({ toolTimeoutMs: 1_000 })
  let task: RuntimeTask
  const context = core.createRun('gate-approval-stale', event => {
    events.push(event)
    if (event.type !== 'tool.request') return
    if (event.message.type !== 'page.execute.authorized.request') return
    queueMicrotask(() => task.recovery?.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: {
        status: 'rejected', message: 'Authorization is invalid or expired', observation: changed,
        dispatch: 'not-sent', effect: 'not-applicable', evidence: [],
        failure: { code: 'TRUSTED_ACTIVATION_REQUIRED' },
      } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true })
  primeAgentContext(context, current)
  context.coordinator.takeover(current.page.pageRevision)
  context.session = context.coordinator.snapshot()
  context.pendingAuthorization = { questionId: 'gate-auth', authorizationId: 'gate-auth', action,
    documentId: current.page.documentId, pageRevision: current.page.pageRevision }
  task = { taskId: 'gate-approval-stale', context }
  const channel = { offer: () => true, sendTool: () => true, sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true), pause: vi.fn(), resume: vi.fn() }
  await core.resumeRuntimeTask(task, channel, undefined, {
    questionId: 'gate-auth', value: '允许一次', source: 'option', optionId: 'authorize',
  })
  expect(events.filter(event => event.type === 'tool.request').map(event => event.message.type)).toEqual(['page.execute.authorized.request'])
  expect(channel.sendStatus).toHaveBeenCalledWith('gate-approval-stale', 'waiting_user')
})

it('prepares authorization before dispatching any action from a mixed batch', async () => {
  const current = observation('observation-batch-authorization')
  current.elements[1] = { ...current.elements[1]!, requiresUserAuthorization: true }
  const questions: Array<import('../src/server/agent.js').RuntimeUserQuestion> = []
  const requests: ToolMessage[] = []
  const model = {
    bindTools: () => ({ invoke: async () => ({ tool_calls: [{
      name: 'execute_page_actions', id: 'batch-with-authorization', args: { actions: [
        { action: { type: 'input', target: current.elements[0]!.handle, value: '普通输入' }, reason: '填写普通字段' },
        { action: { type: 'click', target: current.elements[1]!.handle }, reason: '执行需要确认的动作' },
      ] },
    }] }) }),
  }
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun('batch-authorization', event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: {
        status: 'authorization_required', message: '需要用户授权', dispatch: 'not-sent', effect: 'not-applicable',
        failure: { code: 'TRUSTED_ACTIVATION_REQUIRED' },
        authorization: {
          authorizationId: 'auth-batch-1', target: { elementId: current.elements[1]!.handle.elementId },
          actionType: 'click', pageRevision: current.page.pageRevision,
        },
        evidence: [{ kind: 'user-takeover' }], observation: current,
      } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false }, '填写并执行当前操作', undefined, undefined, undefined, undefined,
  question => { questions.push(question); return true })
  primeAgentContext(context, current)

  await core.run(context)

  expect(requests.map(request => request.type)).toEqual(['page.authorization.prepare.request'])
  expect(questions).toHaveLength(1)
})

it('rebuilds each AgentCore model call from the current projection instead of accumulating tool transcripts', async () => {
  const current = observation('observation-projection')
  const inputs: unknown[] = []
  const responses = [
    { tool_calls: [{ name: 'observe_page', args: {}, id: 'observe-projection' }] },
    { tool_calls: [{ name: 'execute_page_action', args: {
      action: { type: 'click', target: current.elements[0]!.handle }, reason: '当前页面元素可执行点击。',
    }, id: 'execute-projection' }] },
    {},
  ]
  const model = {
    bindTools: () => ({
      invoke: async (input: unknown) => {
        inputs.push(input)
        const response = responses.shift()!
        return response
      },
    }),
  }
  const requests: ToolMessage[] = []
  const events: AgentEvent[] = []
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(
    session.sessionId,
    (event) => {
      events.push(event)
      if (event.type === 'tool.request') {
        requests.push(event.message)
        queueMicrotask(() => {
          context.gateway.resolve(resultFor(event.message))
        })
      }
    },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
  )
  await core.run(context)
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  expect(requests).toHaveLength(1)
  expect(inputs).toHaveLength(3)
  expect(inputs.every((messages) => Array.isArray(messages) && messages.length === 2)).toBe(true)
  expect(inputs.every((messages) => Array.isArray(messages)
    && messages[0] instanceof SystemMessage
    && messages[0].content === systemPrompt)).toBe(true)
  expect(JSON.stringify(inputs)).not.toContain('tool_call_id')
})

it('projects the actual second dispatch when Gate is off', async () => {
  const current = observation('observation-save-detail')
  const saveDetail = current.elements[10]!
  const inputs: unknown[] = []
  let modelCall = 0
  const repeatedSave = {
    name: 'execute_page_action',
    args: {
      action: { type: 'click', target: saveDetail.handle },
      reason: '当前明细已经填写完成，保存这条明细。',
    },
  }
  const model = {
    bindTools: () => ({
      invoke: async (input: unknown) => {
        inputs.push(input)
        modelCall += 1
        if (modelCall === 1) return { tool_calls: [{ name: 'observe_page', args: {}, id: 'observe-save-detail' }] }
        if (modelCall === 2) return { tool_calls: [{ ...repeatedSave, id: 'save-detail' }] }
        if (modelCall === 3) return { tool_calls: [{ ...repeatedSave, id: 'repeat-save-detail' }] }
        return {}
      },
    }),
  }
  const requests: ToolMessage[] = []
  const events: AgentEvent[] = []
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(
    session.sessionId,
    (event) => {
      events.push(event)
      if (event.type !== 'tool.request') return
      requests.push(event.message)
      queueMicrotask(() => {
        const result = event.message.type === 'page.observe.request'
          ? {
            protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
            type: 'page.observe.result' as const,
            payload: { result: { status: 'succeeded' as const, observation: current } },
          }
          : {
            protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
            type: 'page.execute.result' as const,
            payload: { result: {
              status: 'succeeded' as const, message: '保存点击已派发', observation: current,
              dispatch: 'sent' as const, effect: 'not-applicable' as const,
              evidence: [{ kind: 'event-dispatched' as const }],
            } },
          }
        context.gateway.resolve(result)
      })
    },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
  )

  await core.run(context)

  expect(requests).toHaveLength(3)
  expect(modelCall).toBe(3)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  expect(context.journal.recentTransactions(1)[0]?.entries).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: 'action', targetName: '保存明细' }),
    expect.objectContaining({ type: 'action.result', dispatch: 'sent' }),
  ]))
})

it('observes before the first model decision and does not expose observe_page as a model tool', async () => {
  const current = procurementObservation(1, 1)
  let modelCalls = 0
  let boundToolNames: string[] = []
  const inputs: unknown[] = []
  const model = {
    bindTools: (tools: Array<{ name: string }>) => {
      boundToolNames = tools.map((tool) => tool.name)
      return {
        invoke: async (input: unknown) => {
          inputs.push(input)
          modelCalls += 1
          return modelCalls === 1
            ? { tool_calls: [repeatedAddDecision(current, 'add-after-core-observe')] }
            : {}
        },
      }
    },
  }
  const requests: ToolMessage[] = []
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, (event) => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve(event.message.type === 'page.observe.request'
      ? {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.observe.result' as const,
        payload: { result: { status: 'succeeded' as const, observation: current } },
      }
      : {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result' as const,
        payload: { result: {
          status: 'succeeded' as const, message: 'Action completed', observation: current,
          dispatch: 'sent' as const, effect: 'not-applicable' as const,
          evidence: [{ kind: 'event-dispatched' as const }],
        } },
      }))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })

  await core.run(context)

  expect(boundToolNames).not.toContain('observe_page')
  expect(requests.map((request) => request.type)).toEqual([
    'page.observe.request',
    'page.execute.request',
  ])
  const firstProjection = JSON.parse(String((inputs[0] as Array<{ content?: unknown }>)[1]!.content))
  expect(firstProjection.browserState.page.revision).toBe(1)
})

it('keeps Gate-off retries under the Agent model generation limit', async () => {
  const initial = procurementObservation(1, 1)
  const added = procurementObservation(2, 2)
  let modelCalls = 0
  const model = {
    bindTools: () => ({
      invoke: async () => {
        modelCalls += 1
        return { tool_calls: [repeatedAddDecision(modelCalls === 1 ? initial : added, `add-${modelCalls}`)] }
      },
    }),
  }
  const requests: ToolMessage[] = []
  const events: AgentEvent[] = []
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000, maxSteps: 4 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, (event) => {
    events.push(event)
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve(event.message.type === 'page.observe.request'
      ? {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.observe.result' as const,
        payload: { result: { status: 'succeeded' as const, observation: initial } },
      }
      : {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result' as const,
        payload: { result: {
          status: 'succeeded' as const, message: 'Action completed', observation: added,
          dispatch: 'sent' as const, effect: 'not-applicable' as const,
          evidence: [{ kind: 'event-dispatched' as const }],
        } },
      }))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, '帮我随便加一个采购明细，并填充内容')

  await core.run(context)

  expect(requests.filter((request) => request.type === 'page.execute.request')).toHaveLength(3)
  expect(modelCalls).toBeLessThanOrEqual(4)
  expect(context.waitingForUser).toBe(true)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('keeps every batch action and result in the next model projection', async () => {
  const current = procurementObservation(2, 2)
  const filled = procurementObservation(2, 3)
  filled.elements[1]!.value = 'A4打印纸'
  filled.elements[2]!.value = '签字笔'
  const inputs: unknown[] = []
  let modelCalls = 0
  const model = {
    bindTools: () => ({
      invoke: async (input: unknown) => {
        inputs.push(input)
        modelCalls += 1
        if (modelCalls === 1) return { tool_calls: [{ name: 'observe_page', args: {}, id: 'observe-batch-history' }] }
        if (modelCalls === 2) return { tool_calls: [{ name: 'execute_page_actions', id: 'fill-batch', args: { actions: [
          { action: { type: 'input', target: current.elements[1]!.handle, value: 'A4打印纸' }, reason: '填写第一行' },
          { action: { type: 'input', target: current.elements[2]!.handle, value: '签字笔' }, reason: '填写第二行' },
        ] } }] }
        return {}
      },
    }),
  }
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, (event) => {
    if (event.type !== 'tool.request') return
    queueMicrotask(() => context.gateway.resolve(event.message.type === 'page.observe.request'
      ? {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.observe.result' as const,
        payload: { result: { status: 'succeeded' as const, observation: current } },
      }
      : {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.batch.result' as const,
        payload: { result: {
          status: 'succeeded' as const,
          results: event.message.type === 'page.execute.batch.request'
            ? event.message.payload.actions.map(() => ({
              status: 'succeeded' as const, message: 'Action completed', observation: filled,
              dispatch: 'sent' as const, effect: 'satisfied' as const,
              evidence: [{ kind: 'event-dispatched' as const }],
            }))
            : [],
          observation: filled,
        } },
      }))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })
  context.lastDispatchedAtomicSignature = 'click:old-target:'
  context.lastDispatchedMadeProgress = true
  context.consecutiveAtomicDispatches = 2

  await core.run(context)

  const projection = JSON.parse(String((inputs[2] as Array<{ content?: unknown }>)[1]!.content))
  const actions = projection.agentHistory.flatMap((transaction: { entries: Array<{ type: string }> }) =>
    transaction.entries.filter((entry) => entry.type === 'action'))
  const results = projection.agentHistory.flatMap((transaction: { entries: Array<{ type: string }> }) =>
    transaction.entries.filter((entry) => entry.type === 'action.result'))
  expect(actions).toHaveLength(2)
  expect(results).toHaveLength(2)
  expect(projection.agentHistory.at(-1)).toMatchObject({
    progress: 'changed',
    pageDelta: { changed: expect.arrayContaining([
      expect.objectContaining({ after: 'A4打印纸' }),
      expect.objectContaining({ after: '签字笔' }),
    ]) },
  })
  expect(context).toMatchObject({
    lastDispatchedAtomicSignature: undefined,
    lastDispatchedMadeProgress: false,
    consecutiveAtomicDispatches: 0,
  })
})

it('does not force an extra observation after a Gate-off repeat', async () => {
  const current = procurementObservation(1, 1)
  let modelCalls = 0
  const responses = [
    { tool_calls: [{ name: 'observe_page', args: {}, id: 'observe-first' }] },
    { tool_calls: [repeatedAddDecision(current, 'add-first')] },
    { tool_calls: [repeatedAddDecision(current, 'add-duplicate')] },
    { tool_calls: [{ name: 'observe_page', args: {}, id: 'observe-after-duplicate' }] },
    {},
  ]
  const model = { bindTools: () => ({ invoke: async () => {
    modelCalls += 1
    return responses.shift()!
  } }) }
  const requests: ToolMessage[] = []
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, (event) => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve(event.message.type === 'page.observe.request'
      ? {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.observe.result' as const,
        payload: { result: { status: 'succeeded' as const, observation: current } },
      }
      : {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result' as const,
        payload: { result: {
          status: 'succeeded' as const, message: 'Action completed', observation: current,
          dispatch: 'sent' as const, effect: 'not-applicable' as const,
          evidence: [{ kind: 'event-dispatched' as const }],
        } },
      }))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })

  await core.run(context)

  expect(requests.filter((request) => request.type === 'page.observe.request')).toHaveLength(1)
  expect(modelCalls).toBe(3)
})

it('does not accept ready_for_submit immediately after a rejected action', async () => {
  const current = procurementObservation(1, 1)
  let modelCalls = 0
  const model = { bindTools: () => ({ invoke: async () => {
    modelCalls += 1
    if (modelCalls === 1) return { tool_calls: [{ name: 'execute_page_action', id: 'invalid-action', args: {
      action: { type: 'select', target: current.elements[0]!.handle, value: '不存在' },
      reason: '尝试不存在的动作',
    } }] }
    return { tool_calls: [{ name: 'finish_task', id: 'false-ready', args: {
      kind: 'ready_for_submit', message: '任务完成',
    } }] }
  } }) }
  const events: AgentEvent[] = []
  const requests: ToolMessage[] = []
  const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, (event) => {
    events.push(event)
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.observe.result' as const,
      payload: { result: { status: 'succeeded' as const, observation: current } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })

  await core.run(context)

  expect(context.waitingForUser).toBe(true)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
  expect(requests).toHaveLength(1)
})

it('does not accept ready_for_submit while a visible required field is empty', async () => {
  const current = observation('observation-required-empty')
  current.elements[0] = {
    ...current.elements[0]!, value: '', state: { required: true },
  }
  const events: AgentEvent[] = []
  const activities: string[] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{
      name: 'finish_task', id: 'required-empty-ready', args: { kind: 'ready_for_submit', message: '已完成' },
    }] }) }) } as never,
  })
  const context = core.createRun(
    session.sessionId,
    (event) => events.push(event),
    { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
    '填写当前页面',
    (text) => activities.push(text),
  )
  primeAgentContext(context, current)

  await core.run(context)

  expect(context.waitingForUser).toBe(true)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
  expect(activities).toContain('以下必填项尚未完成：报销标题')
})

it('does not accept ready_for_submit while a combobox still has an expanded option list', async () => {
  const current = observation('observation-expanded-before-ready')
  current.elements[0] = {
    ...current.elements[0]!, role: 'combobox', value: '上海示例供应商', state: { expanded: true },
  }
  current.elements.push({
    handle: { documentId: 'document-1', observationId: current.page.observationId, pageRevision: 1, elementId: 'supplier-option' },
    tagName: 'button', role: 'option', accessibleName: '上海示例供应商', optionFor: current.elements[0]!.handle.elementId,
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
    availableActions: ['click'],
  })
  const events: AgentEvent[] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{
      name: 'finish_task', id: 'expanded-combobox-ready', args: { kind: 'ready_for_submit', message: '已完成' },
    }] }) }) } as never,
  })
  const context = core.createRun(
    session.sessionId,
    (event) => events.push(event),
    { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
    '搜索并选择上海示例供应商',
  )
  primeAgentContext(context, current)

  await core.run(context)

  expect(context.waitingForUser).toBe(true)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('does not auto-complete without tool calls while a visible required field is empty', async () => {
  const current = observation('observation-required-auto-finish')
  current.elements[0] = {
    ...current.elements[0]!, value: '  ', state: { required: true },
  }
  const events: AgentEvent[] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [] }) }) } as never,
  })
  const context = core.createRun(
    session.sessionId,
    (event) => events.push(event),
    { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
  )
  primeAgentContext(context, current)

  await core.run(context)

  expect(context.waitingForUser).toBe(true)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('treats an unchecked required choice as incomplete even when it has a DOM value', async () => {
  const current = observation('observation-required-unchecked')
  current.elements[0] = {
    ...current.elements[0]!, role: 'input', value: 'on', state: { required: true, checked: false },
  }
  const events: AgentEvent[] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{
      name: 'finish_task', id: 'required-unchecked-ready', args: { kind: 'ready_for_submit', message: '已完成' },
    }] }) }) } as never,
  })
  const context = core.createRun(
    session.sessionId,
    (event) => events.push(event),
    { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
  )
  primeAgentContext(context, current)

  await core.run(context)

  expect(context.waitingForUser).toBe(true)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('allows completion when required values are valid or their controls are disabled', async () => {
  const current = observation('observation-required-complete')
  current.elements[0] = {
    ...current.elements[0]!, value: 0, state: { required: true },
  }
  current.elements[1] = {
    ...current.elements[1]!, value: '', state: { required: true, disabled: true },
  }
  current.elements[2] = {
    ...current.elements[2]!, value: '', state: { required: false },
  }
  const events: AgentEvent[] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{
      name: 'finish_task', id: 'required-complete-ready', args: { kind: 'ready_for_submit', message: '已完成' },
    }] }) }) } as never,
  })
  const context = core.createRun(
    session.sessionId,
    (event) => events.push(event),
    { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
  )
  primeAgentContext(context, current)

  await core.run(context)

  expect(context.waitingForUser).toBe(false)
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('keeps scripted completion independent from the Agent required-field guard', async () => {
  const current = observation('observation-scripted-required-empty')
  current.elements[0] = {
    ...current.elements[0]!, value: '', state: { required: true },
  }
  const events: AgentEvent[] = []
  const core = new AgentCore()
  const context = core.createRun(
    session.sessionId,
    (event) => events.push(event),
    { mode: 'scripted', model: 'deepseek-v4-flash', thinking: false },
  )
  primeAgentContext(context, current)

  await core.runScripted(context, async () => {})

  expect(context.waitingForUser).toBe(false)
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('executes a valid serialized page action returned by the model', async () => {
  const current = observation('observation-serialized-action')
  const responses = [
    { tool_calls: [{ name: 'observe_page', args: {}, id: 'observe-serialized-action' }] },
    { tool_calls: [{ name: 'execute_page_action', args: {
      action: JSON.stringify({ type: 'click', target: current.elements[5]!.handle }),
      reason: '当前页面提供添加费用明细入口。',
    }, id: 'execute-serialized-action' }] },
    {},
  ]
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => responses.shift()! }) } as never,
    toolTimeoutMs: 1_000,
  })
  const requests: ToolMessage[] = []
  const events: AgentEvent[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(
    session.sessionId,
    (event) => {
      events.push(event)
      if (event.type !== 'tool.request') return
      requests.push(event.message)
      queueMicrotask(() => {
        const result = event.message.type === 'page.observe.request'
          ? {
            protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
            type: 'page.observe.result' as const, payload: { result: { status: 'succeeded' as const, observation: current } },
          }
          : resultFor(event.message)
        context.gateway.resolve(result)
      })
    },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
  )

  await core.run(context)

  expect(events).toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
  expect(requests).toHaveLength(2)
  expect(requests[1]!.payload).toMatchObject({ action: {
    type: 'click', target: current.elements[5]!.handle,
  } })
})

it.each(['failed', 'partial'] as const)('parks a %s batch with null observation without replay or fabricated readback', async status => {
  const current = observation('before-null-batch')
  const returnedResults: PageActionResult[] = [
    { status: 'uncertain', message: 'execution and readback unavailable', observation: null },
  ]
  if (status === 'partial') returnedResults.unshift({
    status: 'succeeded', dispatch: 'sent', effect: 'satisfied', evidence: [], message: 'prefix completed', observation: current,
  })
  const responses = [
    { tool_calls: [{ name: 'execute_page_actions', args: { actions: [
      { action: { type: 'click', target: current.elements[5]!.handle }, reason: 'first' },
      { action: { type: 'click', target: current.elements[6]!.handle }, reason: 'second' },
    ] }, id: 'null-batch' }] },
    { tool_calls: [{ name: 'finish_task', args: { kind: 'ready_for_submit', message: 'done' }, id: 'false-completion' }] },
  ]
  const invoke = vi.fn(async () => responses.shift()!)
  const core = new AgentCore({ model: { bindTools: () => ({ invoke }) } as never, toolTimeoutMs: 1_000 })
  const requests: ToolMessage[] = []
  const activities: string[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(`null-batch-${status}`, event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    context.lastBatchPolicy = { proposedActionCount: 2, deferredActionCount: 0, batchBoundary: 'fixture-batch' }
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.batch.result', payload: { result: { status,
        results: returnedResults, stoppedAt: returnedResults.length - 1, observation: null } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false }, 'Click both', text => activities.push(text))
  primeAgentContext(context, current)
  context.journal.recordAction({ type: 'click', targetId: 'earlier-action' })
  context.journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
  context.journal.recordObservation({
    documentId: current.page.documentId, observationId: current.page.observationId,
    pageRevision: current.page.pageRevision, elementCount: current.elements.length,
  })
  context.journal.annotateLatestBatchPolicy({ actionCount: 1, executedCount: 1, attemptedCount: 1, deferredCount: 0, boundary: 'earlier' })
  const earlier = structuredClone(context.journal.recentTransactions(1)[0])
  await core.run(context)
  expect(context.waitingForUser).toBe(true)
  expect(context.outcome).not.toBe('ready_for_submit')
  expect(context.latestObservation).toBeUndefined()
  expect(context.modelAliases.size).toBe(0)
  expect(invoke).toHaveBeenCalledOnce()
  expect(requests.map(request => request.type)).toEqual(['page.execute.batch.request'])
  expect(activities.some(text => text.includes('重新观察'))).toBe(true)
  const history = context.journal.recentTransactions(10)
  expect(history[0]).toEqual(earlier)
  expect(history).toHaveLength(2)
  expect(history[1]).toMatchObject({
    integrity: 'action-result-without-observation',
    batchPolicy: { attemptedCount: returnedResults.length, executedCount: status === 'partial' ? 1 : 0 },
  })
  expect(history[1]!.entries.filter(entry => entry.type === 'action.result').map(entry => entry.status))
    .toEqual(returnedResults.map(result => result.status))
  expect(history[1]!.entries.some(entry => entry.type === 'observation')).toBe(false)
  const resumed = core.createRun(`resume-null-batch-${status}`, () => {}, context.runOptions,
    context.taskInput, undefined, undefined, `null-batch-${status}`, context.taskId)
  expect(resumed.journal.recentTransactions(10)).toEqual(history)
  expect(resumed.journal.canDispatchAction()).toBe(false)
  const baseline = projectContext({ taskInput: 'Click both', journal: resumed.journal, projectionVariant: 'baseline',
    budget: { contextWindowTokens: 10_000, reserveTokens: 100, recentTransactionLimit: 1 } })
  expect(baseline.agentHistory[0]?.entries).toEqual(history[1]!.entries)
  expect(baseline).not.toHaveProperty('historyDigest')
  const projection = projectContext({ taskInput: 'Click both', journal: resumed.journal, projectionVariant: 'candidate',
    budget: { contextWindowTokens: 10_000, reserveTokens: 100, recentTransactionLimit: 0 } })
  expect(projection.historyDigest?.transactions).toContainEqual(expect.objectContaining({
    integrity: 'action-result-without-observation', resultStatuses: returnedResults.map(result => result.status),
    observationIds: [],
  }))
  expect(projection.historyDigest?.unknownDispatches).toContainEqual(history[1]!.entries.map(entry => entry.sequence))
})

it('dispatches a model-provided action batch as one Runtime request', async () => {
  const current = observation('observation-batch')
  const responses = [
    { tool_calls: [{ name: 'observe_page', args: {}, id: 'observe-batch' }] },
    { tool_calls: [{ name: 'execute_page_actions', args: {
      actions: [
        { action: { type: 'click', target: current.elements[5]!.handle }, reason: '第一步' },
        { action: { type: 'click', target: current.elements[6]!.handle }, reason: '第二步' },
      ],
    }, id: 'execute-batch' }] },
    {},
  ]
  const core = new AgentCore({ model: { bindTools: () => ({ invoke: async () => responses.shift()! }) } as never, toolTimeoutMs: 1_000 })
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, (event) => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => {
      const result = event.message.type === 'page.observe.request'
        ? { protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId, type: 'page.observe.result' as const, payload: { result: { status: 'succeeded' as const, observation: current } } }
        : event.message.type === 'page.execute.batch.request'
        ? { protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId, type: 'page.execute.batch.result' as const, payload: { result: { status: 'succeeded' as const, results: event.message.payload.actions.map(() => ({ status: 'succeeded' as const, message: 'batch action', observation: current, dispatch: 'sent' as const, effect: 'satisfied' as const, evidence: [{ kind: 'event-dispatched' as const }] })), observation: current } } }
        : resultFor(event.message)
      context.gateway.resolve(result)
    })
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false })
  await core.run(context)
  expect(requests).toHaveLength(2)
  const batch = requests[1] as Extract<ToolMessage, { type: 'page.execute.batch.request' }>
  expect(batch.type).toBe('page.execute.batch.request')
  expect(batch.payload.actions).toHaveLength(2)
})

it.each([0, 1])('shows zero-based batch stop %i as the corresponding human action number', async stoppedAt => {
  const current = observation('batch-stop')
  const responses = [
    { tool_calls: [{ name: 'execute_page_actions', args: { actions: [
      { action: { type: 'click', target: current.elements[5]!.handle }, reason: 'first' },
      { action: { type: 'click', target: current.elements[6]!.handle }, reason: 'second' },
    ] }, id: 'stopped-batch' }] },
    { tool_calls: [{ name: 'finish_task', args: { kind: 'ready_for_submit', message: 'done' }, id: 'finish' }] },
  ]
  const core = new AgentCore({ model: { bindTools: () => ({ invoke: async () => responses.shift()! }) } as never })
  const activities: string[] = []
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(`stopped-batch-${stoppedAt}`, event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.batch.result', payload: { result: { status: stoppedAt === 0 ? 'failed' : 'partial',
        results: [
          ...Array.from({ length: stoppedAt }, () => ({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied', message: 'done', evidence: [], observation: current })),
          { status: 'rejected', dispatch: 'not-sent', effect: 'not-applicable', message: 'stopped', failure: { code: 'ACTION_NOT_AVAILABLE' }, evidence: [], observation: current },
        ], observation: current, stoppedAt } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false }, 'Click both', text => activities.push(text))
  primeAgentContext(context, current)
  await core.run(context)
  expect(activities).toContain(`批量执行在第 ${stoppedAt + 1} 项停止`)
  expect(context.waitingForUser).toBe(true)
  expect(requests.map(request => request.type)).toEqual(['page.execute.batch.request'])
})

it('normalizes provider batch fields before the Runtime wire schema', async () => {
  const current = observation('observation-batch-normalize')
  const responses = [
    { tool_calls: [{ name: 'observe_page', args: {}, id: 'observe-batch-normalize' }] },
    { tool_calls: [{ name: 'execute_page_actions', args: {
      actions: [
        { action: { type: 'click', target: current.elements[5]!.handle, reason: '嵌套原因' }, type2: {}, reason: '第一步' },
        { action: { type: 'click', target: current.elements[6]!.handle }, reason: '第二步' },
      ],
    }, id: 'execute-batch-normalize' }] },
    {},
  ]
  const core = new AgentCore({ model: { bindTools: () => ({ invoke: async () => responses.shift()! }) } as never, toolTimeoutMs: 1_000 })
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, (event) => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => {
      const result = event.message.type === 'page.observe.request'
        ? { protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId, type: 'page.observe.result' as const, payload: { result: { status: 'succeeded' as const, observation: current } } }
        : event.message.type === 'page.execute.batch.request'
        ? { protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId, type: 'page.execute.batch.result' as const, payload: { result: { status: 'succeeded' as const, results: event.message.payload.actions.map(() => ({ status: 'succeeded' as const, message: 'batch action', observation: current, dispatch: 'sent' as const, effect: 'satisfied' as const, evidence: [{ kind: 'event-dispatched' as const }] })), observation: current } } }
        : resultFor(event.message)
      context.gateway.resolve(result)
    })
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false })
  await core.run(context)
  const batch = requests[1] as Extract<ToolMessage, { type: 'page.execute.batch.request' }>
  expect(batch.payload.actions[0]).not.toHaveProperty('reason')
  expect(batch.payload.actions[0]).not.toHaveProperty('type2')
  expect(batch.payload.actions).toHaveLength(2)
})

it('emits an Agent question and enters waiting_user without reporting completion', async () => {
  const askUser = vi.fn(() => true)
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{
      name: 'ask_user', id: 'ask-amounts', args: {
        questionId: 'amounts', question: '请补充费用金额', options: [{ id: 'done', label: '我已在页面填写' }], allowFreeText: true,
      },
    }] }) }) } as never,
  })
  const events: AgentEvent[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => events.push(event),
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '填写费用明细',
    undefined,
    undefined,
    session.sessionId,
    session.sessionId,
    askUser,
  )
  primeAgentContext(context)
  await core.run(context)
  expect(askUser).toHaveBeenCalledWith(expect.objectContaining({ questionId: 'amounts', allowFreeText: true }))
  expect(context.waitingForUser).toBe(true)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('keeps only directly selectable ask_user answers and falls back to free text', () => {
  expect(sanitizeRuntimeUserQuestion({
    questionId: 'expense-details',
    question: '请补充费用明细',
    options: [
      { id: 'process', label: '我来分别填写两条明细的日期和金额' },
      { id: 'provide', label: '由我补充具体日期和金额' },
      { id: 'today', label: '两条明细日期都使用 2026-09-09' },
      { id: 'today-duplicate', label: '两条明细日期都使用 2026-09-09' },
    ],
    allowFreeText: false,
  })).toEqual({
    questionId: 'expense-details',
    question: '请补充费用明细',
    options: [{ id: 'today', label: '两条明细日期都使用 2026-09-09' }],
    allowFreeText: false,
  })

  expect(sanitizeRuntimeUserQuestion({
    questionId: 'expense-amounts',
    question: '请补充金额',
    options: [{ id: 'provide', label: '我直接提供各明细的金额' }],
    allowFreeText: false,
  })).toMatchObject({ options: [], allowFreeText: true })

  expect(sanitizeRuntimeUserQuestion({
    questionId: 'meal-type',
    question: '第二条明细是否按餐饮费填写？',
    options: [
      { id: 'leave-blank', label: '按餐饮费填写，金额和日期留空', recommended: true },
      { id: 'provide-values', label: '我提供金额和日期', recommended: false },
    ],
    allowFreeText: true,
  })).toMatchObject({
    options: [{ id: 'leave-blank', label: '按餐饮费填写，金额和日期留空', recommended: true }],
    allowFreeText: true,
  })
})

it('requires bounded alternatives to be emitted as quick options and keeps element IDs distinct from scope IDs', () => {
  expect(systemPrompt).toContain('问题中存在明确备选答案时，必须把每个备选答案放入 options')
  expect(systemPrompt).toContain('recommended=true')
  expect(systemPrompt).toContain('browserState.elements 的短 id 不是 scope ID')
})

it('uses the JEV action gate instead of locally vetoing a repeated action', async () => {
  const current = procurementObservation(1, 1)
  let modelCalls = 0
  const model = {
    bindTools: () => ({
      invoke: async (input?: { tool_calls?: Array<{ args?: unknown }> }) => {
        modelCalls += 1
        return modelCalls <= 2
          ? { tool_calls: [repeatedAddDecision(current, `gated-add-${modelCalls}`)] }
          : { tool_calls: [] }
      },
    }),
  }
  const jevEvaluate = vi.fn(async (request: JevRequest) => {
    return {
      model: 'jev-test',
      answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
        const choice = id === 'repeat_judgment' ? 'needed' : 'ordinary'
        return [id, { type: 'choice', choice, confidence: 1,
          probabilities: Object.fromEntries(Object.keys(question.criteria ?? {}).map(key => [key, key === choice ? 1 : 0])) }]
      })),
      usage: { input_tokens: 1, output_tokens: 1 },
    }
  })
  const requests: ToolMessage[] = []
  const core = new AgentCore({ model: model as never, jevEvaluate, toolTimeoutMs: 1_000, maxSteps: 4 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, (event) => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve(event.message.type === 'page.observe.request'
      ? {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.observe.result' as const,
        payload: { result: { status: 'succeeded' as const, observation: current } },
      }
      : {
        protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result' as const,
        payload: { result: {
          status: 'succeeded' as const, message: 'Action completed', observation: current,
          dispatch: 'sent' as const, effect: 'not-applicable' as const,
          evidence: [{ kind: 'event-dispatched' as const }],
        } },
      }))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false, gateEnabled: true }, '新增两条采购明细')

  await core.run(context)

  expect(requests.filter((request) => request.type === 'page.execute.request')).toHaveLength(2)
  expect(jevEvaluate).toHaveBeenCalledTimes(3)
})

it('reobserves once at the common Agent dispatch seam before asking on persistent low Gate confidence', async () => {
  const first = observation('gate-low-o1')
  const refreshed = observation('gate-low-o2')
  refreshed.page.pageRevision = 2
  refreshed.elements.forEach(element => {
    element.handle.pageRevision = 2
    element.handle.observationId = refreshed.page.observationId
  })
  const evaluate = vi.fn(async (request: JevRequest) => ({
    model: 'jev-test', usage: { input_tokens: 1, output_tokens: 1 },
    answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
      const choice = id === 'repeat_judgment' ? 'needed' : 'ordinary'
      return [id, { type: 'choice', choice, confidence: .5,
        probabilities: Object.fromEntries(Object.keys(question.criteria ?? {}).map(key => [key, key === choice ? .51 : .245])) }]
    })),
  }))
  const requests: ToolMessage[] = []
  const questions: Array<import('../src/server/agent.js').RuntimeUserQuestion> = []
  const core = new AgentCore({ jevEvaluate: evaluate, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun('agent-gate-low', event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    if (event.message.type !== 'page.observe.request') return
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: refreshed } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true }, 'Fill reference',
  undefined, undefined, undefined, undefined, question => { questions.push(question); return true })
  context.latestObservation = first

  await core.runScripted(context, async port => {
    await port.execute({ type: 'input', target: first.elements[0]!.handle, value: 'value' })
  })

  expect(requests.map(request => request.type)).toEqual(['page.observe.request'])
  expect(evaluate).toHaveBeenCalledTimes(2)
  expect(questions).toHaveLength(1)
  expect(context.waitingForUser).toBe(true)
})

it('keeps scripted execution on the product-default Gate-off path', async () => {
  const current = observation('scripted-gate-default')
  const evaluate = vi.fn()
  const requests: ToolMessage[] = []
  const core = new AgentCore({ jevEvaluate: evaluate, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun('scripted-gate-default', event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve(resultFor(event.message)))
  }, { mode: 'scripted', model: 'deepseek-v4-pro', thinking: false })
  context.latestObservation = current

  await core.runScripted(context, async port => {
    await port.execute({ type: 'input', target: current.elements[0]!.handle, value: 'value' })
  })

  expect(evaluate).not.toHaveBeenCalled()
  expect(requests.map(request => request.type)).toEqual(['page.execute.request'])
})

it('rebinds a user-approved Gate action to the fresh observation before its one-time dispatch', async () => {
  const current = observation('gate-approved-old')
  const fresh = observation('gate-approved-fresh')
  current.elements[0]!.instanceId = 'approved-input'
  fresh.elements[0]!.instanceId = 'approved-input'
  fresh.elements[0]!.handle.elementId = 'rotated-approved-handle'
  const action = { type: 'input' as const, target: current.elements[0]!.handle, value: 'value',
    expectedEffect: { kind: 'value' as const, target: current.elements[0]!.handle, equals: 'value' } }
  const requests: ToolMessage[] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{ name: 'finish_task', id: 'done', args: {
      kind: 'ready_for_submit', message: 'done',
    } }] }) }) } as never,
    toolTimeoutMs: 1_000,
  })
  let task!: RuntimeTask
  const context = core.createRun('gate-approved-fresh', event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => task.recovery?.gateway.resolve(event.message.type === 'page.observe.request'
      ? { protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.observe.result' as const, payload: { result: { status: 'succeeded' as const, observation: fresh } } }
      : { protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result' as const, payload: { result: { status: 'succeeded' as const, message: 'done',
          dispatch: 'sent' as const, effect: 'satisfied' as const, evidence: [], observation: fresh } } }))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true }, 'Fill reference')
  context.latestObservation = current
  context.coordinator.takeover(current.page.pageRevision)
  context.session = context.coordinator.snapshot()
  context.waitingForUser = true
  context.pendingAuthorization = { questionId: 'gate-approved', authorizationId: 'gate-approved', action, gateOnly: true,
    documentId: current.page.documentId, pageRevision: current.page.pageRevision,
    pageFingerprint: JSON.stringify({
      documentId: current.page.documentId, url: current.page.url, title: current.page.title,
      state: current.state, content: current.content,
      elements: current.elements.map(element => ({ tagName: element.tagName, role: element.role,
        accessibleName: element.accessibleName, value: element.control?.value ?? element.value,
        state: element.state, availableActions: element.availableActions, choices: element.choices,
        requiresUserAuthorization: element.requiresUserAuthorization })),
    }) }
  task = { taskId: 'gate-approved-fresh', context }
  const channel = { offer: () => true, sendTool: () => true, sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true), pause: vi.fn(), resume: vi.fn() }

  await core.resumeRuntimeTask(task, channel, undefined, {
    questionId: 'gate-approved', value: '确认执行一次', source: 'option', optionId: 'authorize',
  })

  const dispatched = requests.find(request => request.type === 'page.execute.request')
  if (dispatched?.type === 'page.execute.request') expect(dispatched.payload.action).toMatchObject({
    target: fresh.elements[0]!.handle, expectedEffect: { target: fresh.elements[0]!.handle },
  })
  expect(dispatched?.type === 'page.execute.request' ? dispatched.payload.action.target?.observationId : undefined)
    .toBe(fresh.page.observationId)
})

it('normalizes anchored question options and keeps only the first recommendation', () => {
  expect(sanitizeRuntimeUserQuestion({
    questionId: 'project',
    question: '这笔差旅费应归属哪个项目？',
    options: [
      { id: 'beijing', label: '北京客户交流', description: '  ' },
      { id: 'shanghai', label: '上海客户交流', description: '与最近 3 笔费用一致', recommended: true },
      { id: 'east', label: '华东区域市场活动', description: '活动预算 MKT-EA-2026-091', recommended: true },
    ],
    allowFreeText: true,
    target: {
      documentId: 'document-1',
      observationId: 'observation-1',
      pageRevision: 2,
      elementId: 'project',
    },
  })).toEqual({
    questionId: 'project',
    question: '这笔差旅费应归属哪个项目？',
    options: [{
      id: 'shanghai',
      label: '上海客户交流',
      description: '与最近 3 笔费用一致',
      recommended: true,
    }, {
      id: 'beijing',
      label: '北京客户交流',
    }, {
      id: 'east',
      label: '华东区域市场活动',
      description: '活动预算 MKT-EA-2026-091',
    }],
    allowFreeText: true,
    target: {
      documentId: 'document-1',
      observationId: 'observation-1',
      pageRevision: 2,
      elementId: 'project',
    },
  })
})

it('accepts a model explanation nested inside an otherwise valid strict page action', async () => {
  const current = observation('observation-nested-reason')
  const responses = [
    { tool_calls: [{ name: 'observe_page', args: {}, id: 'observe-nested-reason' }] },
    { tool_calls: [{ name: 'execute_page_action', args: {
      action: {
        type: 'click', target: current.elements[5]!.handle,
        reason: '当前页面提供添加费用明细入口。',
      },
    }, id: 'execute-nested-reason' }] },
    {},
  ]
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => responses.shift()! }) } as never,
    toolTimeoutMs: 1_000,
  })
  const requests: ToolMessage[] = []
  const events: AgentEvent[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(
    session.sessionId,
    (event) => {
      events.push(event)
      if (event.type !== 'tool.request') return
      requests.push(event.message)
      queueMicrotask(() => {
        const result = event.message.type === 'page.observe.request'
          ? {
            protocolVersion: 1 as const, sessionId: event.message.sessionId, requestId: event.message.requestId,
            type: 'page.observe.result' as const,
            payload: { result: { status: 'succeeded' as const, observation: current } },
          }
          : resultFor(event.message)
        context.gateway.resolve(result)
      })
    },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
  )

  await core.run(context)

  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  expect(requests).toHaveLength(2)
  expect(requests[1]!.payload).toEqual({ action: { type: 'click', target: current.elements[5]!.handle } })
})

it('keeps rejecting serialized page actions that fail the existing action schema', async () => {
  const current = observation('observation-invalid-serialized-action')
  const responses = [
    { tool_calls: [{ name: 'observe_page', args: {}, id: 'observe-invalid-serialized-action' }] },
    { tool_calls: [{ name: 'execute_page_action', args: {
      action: JSON.stringify({ type: 'click', target: current.elements[5]!.handle, unexpected: true }),
      reason: '当前页面提供添加费用明细入口。',
    }, id: 'execute-invalid-serialized-action' }] },
  ]
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async () => responses.shift()! }) } as never,
    toolTimeoutMs: 1_000,
  })
  const events: AgentEvent[] = []
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(
    session.sessionId,
    (event) => {
      events.push(event)
      if (event.type !== 'tool.request') return
      requests.push(event.message)
      queueMicrotask(() => {
        context.gateway.resolve({
          protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
          type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: current } },
        })
      })
    },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
  )

  await core.run(context)

  expect(requests).toHaveLength(1)
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('does not send two candidate-opening city clicks as one Runtime batch', async () => {
  const [initial, destinationSelected] = cityPickerLoopTraceFixture.observations
  const domainDecisions = [
    {
      evaluationPreviousGoal: 'success', memory: '已观察城市字段', nextGoal: '分别打开城市候选层',
      kind: 'actions' as const, message: '', actions: [
        { action: { type: 'click' as const, target: initial.elements[0]!.handle }, reason: '打开出发地候选项。' },
        { action: { type: 'click' as const, target: initial.elements[1]!.handle }, reason: '打开目的地候选项。' },
      ], target: '', questionId: '', question: '', options: [], allowFreeText: false,
    },
    {
      evaluationPreviousGoal: 'success', memory: '候选层已处理', nextGoal: '',
      kind: 'ready_for_submit' as const, message: '等待用户检查', actions: [], target: '', questionId: '', question: '', options: [], allowFreeText: false,
    },
  ]
  const wireDecisions = [
    {
      evaluationPreviousGoal: 'success', memory: '已观察城市字段', nextGoal: '分别打开城市候选层',
      kind: 'actions', message: '', actions: [
        { type: 'click', target: 'e1', value: '', direction: '', amount: 0, key: '', reason: '打开出发地候选项。' },
        { type: 'click', target: 'e2', value: '', direction: '', amount: 0, key: '', reason: '打开目的地候选项。' },
      ], target: '', questionId: '', question: '', options: [], allowFreeText: false,
    },
    {
      evaluationPreviousGoal: 'success', memory: '候选层已处理', nextGoal: '',
      kind: 'ready_for_submit', message: '等待用户检查', actions: [], target: '', questionId: '', question: '', options: [], allowFreeText: false,
    },
  ]
  const requests: ToolMessage[] = []
  const bindTools = vi.fn(() => ({
    invoke: async () => ({ tool_calls: [{ name: 'agent_decision', id: 'wire-city-batch', args: JSON.stringify(wireDecisions.shift()) }] }),
  }))
  const core = new AgentCore({
    structuredDecisions: true,
    model: {
      withStructuredOutput: () => ({ invoke: async () => ({ raw: {}, parsed: domainDecisions.shift() }) }),
      bindTools,
    } as never,
    toolTimeoutMs: 1_000,
  })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, (event) => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => {
      if (event.message.type === 'page.execute.batch.request') {
        context.gateway.resolve({
          protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
          type: 'page.execute.batch.result',
          payload: { result: {
            status: 'succeeded', observation: destinationSelected,
            results: event.message.payload.actions.map(() => ({
              status: 'succeeded' as const, message: 'opened candidate layer', observation: destinationSelected,
              dispatch: 'sent' as const, effect: 'not-applicable' as const,
              evidence: [{ kind: 'event-dispatched' as const }],
            })),
          } },
        })
        return
      }
      context.gateway.resolve({
        protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result',
        payload: { result: {
          status: 'succeeded', message: 'opened candidate layer', observation: destinationSelected,
          dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
        } },
      })
    })
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false })
  primeAgentContext(context, initial)

  await core.run(context)

  expect(requests).not.toContainEqual(expect.objectContaining({ type: 'page.execute.batch.request' }))
})

it('bounds dispatches and model generations when an owned city option leaves its control value unchanged', async () => {
  const { unchangedOriginOptionAttempts } = cityPickerLoopTraceFixture
  let current = unchangedOriginOptionAttempts[0]!
  let modelCalls = 0
  const domainDecision = () => ({
    evaluationPreviousGoal: 'uncertain', memory: '出发地仍为杭州市', nextGoal: '重试选择杭州市',
    kind: 'actions' as const, message: '', actions: [{
      action: { type: 'click' as const, target: current.elements[2 + ((modelCalls - 1) % 2)]!.handle },
      reason: '选择出发地候选项杭州市。',
    }], target: '', questionId: '', question: '', options: [], allowFreeText: false,
  })
  const wireDecision = () => ({
    evaluationPreviousGoal: 'uncertain', memory: '出发地仍为杭州市', nextGoal: '重试选择杭州市',
    kind: 'actions', message: '', actions: [{
      type: 'click', target: `e${3 + ((modelCalls - 1) % 2)}`, value: '', direction: '', amount: 0, key: '', reason: '选择出发地候选项杭州市。',
    }], target: '', questionId: '', question: '', options: [], allowFreeText: false,
  })
  const model = {
    withStructuredOutput: () => ({ invoke: async () => {
      modelCalls += 1
      return { raw: {}, parsed: domainDecision() }
    } }),
    bindTools: () => ({
      invoke: async () => {
        modelCalls += 1
        return { tool_calls: [{ name: 'agent_decision', id: `wire-city-loop-${modelCalls}`, args: JSON.stringify(wireDecision()) }] }
      },
    }),
  }
  const requests: ToolMessage[] = []
  const core = new AgentCore({ structuredDecisions: true, model: model as never, maxSteps: 6, toolTimeoutMs: 1_000 })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(session.sessionId, (event) => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => {
      current = current === unchangedOriginOptionAttempts[1]
        ? unchangedOriginOptionAttempts[2]!
        : unchangedOriginOptionAttempts[1]!
      if (event.message.type === 'page.execute.batch.request') {
        context.gateway.resolve({
          protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
          type: 'page.execute.batch.result',
          payload: { result: {
            status: 'succeeded', observation: current,
            results: event.message.payload.actions.map(() => ({
              status: 'succeeded' as const, message: 'city value unchanged', observation: current,
              dispatch: 'sent' as const, effect: 'not-applicable' as const,
              evidence: [{ kind: 'event-dispatched' as const }],
            })),
          } },
        })
        return
      }
      context.gateway.resolve({
        protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result',
        payload: { result: {
          status: 'succeeded', message: 'city value unchanged', observation: current,
          dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
        } },
      })
    })
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, '把出发地改成杭州市')
  primeAgentContext(context, current)

  await core.run(context)

  const dispatches = requests.filter((request) => request.type === 'page.execute.request')
  expect(dispatches.length).toBeGreaterThanOrEqual(1)
  expect(dispatches.length).toBeLessThanOrEqual(2)
  expect(modelCalls).toBeLessThanOrEqual(3)
  expect(context.waitingForUser).toBe(true)
})
