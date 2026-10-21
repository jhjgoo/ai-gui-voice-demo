import { expect, it } from 'vitest'
import { HumanMessage, type BaseMessage } from '@langchain/core/messages'
import {
  ContextExhaustedError,
  createContextBoundModelPolicy,
  runContextBoundAgentLoop,
} from '../src/server/context-bound-agent-loop.js'

it('composes fast decisions with the Agent policy without putting routing in the execution loop', async () => {
  let revision = 0
  const projected: number[] = []
  const executed: string[] = []
  const agentPolicy = createContextBoundModelPolicy({
    project: () => { projected.push(revision); return [new HumanMessage(String(revision))] },
    model: { invoke: async () => ({ tool_calls: [] }) },
  })

  await runContextBoundAgentLoop({
    maxTurns: 3,
    decide: async () => revision < 2
      ? { tool_calls: [{ id: String(revision), name: 'fast_action', args: {} }] }
      : agentPolicy(),
    execute: async (call) => { executed.push(call.name); revision++ },
  })

  expect(executed).toEqual(['fast_action', 'fast_action'])
  expect(projected).toEqual([2])
})

it('rebuilds the Agent policy input after a completed tool call', async () => {
  const inputs: BaseMessage[][] = []
  const executed: string[] = []
  let revision = 0
  const decide = createContextBoundModelPolicy({
    project: () => [new HumanMessage(`projection-at-revision-${revision}`)],
    model: {
      invoke: async (input) => {
        inputs.push(input)
        return inputs.length === 1
          ? { tool_calls: [{ id: 'tool-1', name: 'observe_page', args: {} }] }
          : { tool_calls: [] }
      },
    },
  })

  await runContextBoundAgentLoop({
    maxTurns: 3,
    decide,
    execute: async (call) => {
      executed.push(call.name)
      revision += 1
    },
  })

  expect(executed).toEqual(['observe_page'])
  expect(inputs.map(([message]) => message?.content)).toEqual([
    'projection-at-revision-0',
    'projection-at-revision-1',
  ])
})

it('executes one policy decision batch in order before requesting the next decision', async () => {
  const executed: string[] = []
  let calls = 0
  await runContextBoundAgentLoop({
    maxTurns: 3,
    decide: async () => ++calls === 1
      ? { tool_calls: [
        { id: 'one', name: 'execute_page_action', args: { n: 1 } },
        { id: 'two', name: 'execute_page_action', args: { n: 2 } },
      ] }
      : { tool_calls: [] },
    execute: async (call) => { executed.push(String((call.args as { n: number }).n)) },
  })
  expect(executed).toEqual(['1', '2'])
  expect(calls).toBe(2)
})

it('compacts and retries one overflowing Agent policy decision', async () => {
  let modelCalls = 0
  let compactions = 0
  const decide = createContextBoundModelPolicy({
    project: () => [new HumanMessage('bounded projection')],
    model: {
      invoke: async () => {
        modelCalls += 1
        if (modelCalls === 1) throw new Error('context length exceeded')
        return { tool_calls: [] }
      },
    },
    compact: async () => { compactions += 1 },
    isContextLengthError: (error) => error instanceof Error && error.message === 'context length exceeded',
  })

  await runContextBoundAgentLoop({ maxTurns: 2, decide, execute: async () => undefined })

  expect(modelCalls).toBe(2)
  expect(compactions).toBe(1)
})

it('ends with CONTEXT_EXHAUSTED after the compacted Agent policy retry also overflows', async () => {
  let modelCalls = 0
  let compactions = 0
  const decide = createContextBoundModelPolicy({
    project: () => [new HumanMessage('bounded projection')],
    model: {
      invoke: async () => {
        modelCalls += 1
        throw new Error('context length exceeded')
      },
    },
    compact: async () => { compactions += 1 },
    isContextLengthError: (error) => error instanceof Error && error.message === 'context length exceeded',
  })

  await expect(runContextBoundAgentLoop({
    maxTurns: 2,
    decide,
    execute: async () => undefined,
  })).rejects.toMatchObject({ code: 'CONTEXT_EXHAUSTED' } satisfies Partial<ContextExhaustedError>)

  expect(modelCalls).toBe(2)
  expect(compactions).toBe(1)
})
