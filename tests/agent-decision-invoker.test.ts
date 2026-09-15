import { HumanMessage, type BaseMessage } from '@langchain/core/messages'
import { describe, expect, it, vi } from 'vitest'
import { AgentDecisionInvoker } from '../src/server/agent-decision-invoker.js'

const wireDecision = (overrides: Record<string, unknown> = {}) => ({
  evaluationPreviousGoal: 'success',
  memory: '页面已检查',
  nextGoal: '填写金额',
  kind: 'actions',
  message: '',
  target: '',
  actions: [{
    type: 'input', target: 'e1', value: '100', direction: '', amount: 0, key: '', reason: '填写用户要求的金额。',
  }],
  questionId: '',
  question: '',
  options: [],
  allowFreeText: false,
  ...overrides,
})

const response = (argumentsValue: string) => ({
  tool_calls: [{ id: 'call-1', name: 'agent_decision', args: argumentsValue }],
})

const modelFor = (...responses: unknown[]) => {
  const invoke = vi.fn(async (_messages: BaseMessage[]) => responses.shift())
  const bindTools = vi.fn((_tools: unknown[], _options?: unknown) => ({ invoke }))
  return { model: { bindTools } as never, bindTools, invoke }
}

describe('AgentDecisionInvoker', () => {
  it('decodes a valid agent_decision tool call from raw arguments', async () => {
    const { model, bindTools } = modelFor(response(JSON.stringify(wireDecision())))

    const attempt = await new AgentDecisionInvoker(model).invoke([new HumanMessage('decide')])

    expect(attempt.failure).toBeUndefined()
    expect(attempt.decision).toMatchObject({
      kind: 'actions',
      actions: [{ action: { type: 'input', target: 'e1', value: '100' }, reason: '填写用户要求的金额。' }],
    })
    expect(bindTools).toHaveBeenCalledTimes(1)
    expect(bindTools.mock.calls[0]![0]).toEqual([expect.objectContaining({ name: 'agent_decision' })])
    expect(bindTools.mock.calls[0]![1]).toMatchObject({ tool_choice: 'agent_decision' })
  })

  it.each([
    ['missing_tool_call', { content: '', tool_calls: [] }],
    ['invalid_json', response('{"kind":"actions"')],
    ['wire_schema', response(JSON.stringify({ kind: 'actions' }))],
    ['domain_schema', response(JSON.stringify(wireDecision({ actions: [] })))],
  ] as const)('classifies %s failures', async (stage, raw) => {
    const { model } = modelFor(raw)

    const attempt = await new AgentDecisionInvoker(model).invoke([new HumanMessage('decide')])

    expect(attempt.decision).toBeUndefined()
    expect(attempt.failure).toMatchObject({ stage })
    if (stage !== 'missing_tool_call') expect(attempt.failure?.rawArguments).toBeTypeOf('string')
  })

  it('reads malformed arguments from invalid_tool_calls and provider additional_kwargs', async () => {
    const rawArguments = '{"kind":"actions","actions":['
    const { model } = modelFor({
      invalid_tool_calls: [{ id: 'bad-1', name: 'agent_decision', args: rawArguments, error: 'Unexpected end of JSON input' }],
      additional_kwargs: { tool_calls: [{ id: 'bad-1', type: 'function', function: { name: 'agent_decision', arguments: rawArguments } }] },
    })

    const attempt = await new AgentDecisionInvoker(model).invoke([new HumanMessage('decide')])

    expect(attempt.failure).toMatchObject({ stage: 'invalid_json', rawArguments })
  })

  it('repairs once with bounded error evidence and the same single tool binding', async () => {
    const rawArguments = '{"kind":"actions","actions":['
    const { model, bindTools, invoke } = modelFor(
      response(rawArguments),
      response(JSON.stringify(wireDecision({ kind: 'ready_for_submit', nextGoal: '', message: '请检查后提交', actions: [] }))),
    )
    const invoker = new AgentDecisionInvoker(model)
    const messages = [new HumanMessage('decide')]
    const first = await invoker.invoke(messages)

    const repaired = await invoker.repair(messages, first.failure!)

    expect(repaired.decision).toMatchObject({ kind: 'ready_for_submit' })
    expect(invoke).toHaveBeenCalledTimes(2)
    const firstInput = invoke.mock.calls[0]![0]
    const secondInput = invoke.mock.calls[1]![0] as HumanMessage[]
    expect(secondInput).not.toEqual(firstInput)
    expect(secondInput).toHaveLength(messages.length + 1)
    expect(String(secondInput.at(-1)!.content)).toContain('invalid_json')
    expect(String(secondInput.at(-1)!.content)).toContain('issuePaths')
    expect(String(secondInput.at(-1)!.content)).toContain(rawArguments)
    expect(bindTools).toHaveBeenCalledTimes(1)
    expect(bindTools.mock.calls[0]![0]).toEqual([expect.objectContaining({ name: 'agent_decision' })])
  })

  it('bounds the complete repair feedback for a large malformed wire decision', async () => {
    const malformed = wireDecision({
      actions: Array.from({ length: 1_000 }, () => ({ type: 'input', target: 42 })),
    })
    const { model, invoke } = modelFor(
      response(JSON.stringify(malformed)),
      response(JSON.stringify(wireDecision({ kind: 'ready_for_submit', nextGoal: '', message: '请检查后提交', actions: [] }))),
    )
    const invoker = new AgentDecisionInvoker(model)
    const messages = [new HumanMessage('decide')]
    const first = await invoker.invoke(messages)

    await invoker.repair(messages, first.failure!)

    const repairInput = invoke.mock.calls[1]![0]
    const feedback = String(repairInput.at(-1)!.content)
    expect(Buffer.byteLength(feedback, 'utf8')).toBeLessThanOrEqual(12 * 1024)
    expect(feedback).toContain('failureStage: wire_schema')
    expect(feedback).toContain(first.failure!.issuePaths[0]!)
    expect(feedback).toContain('showing 20 of')
    expect(feedback).toMatch(/omitted \d+/)
  })
})
