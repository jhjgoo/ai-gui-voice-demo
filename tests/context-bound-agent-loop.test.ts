import { expect, it } from 'vitest'
import { HumanMessage, type BaseMessage } from '@langchain/core/messages'
import { ContextExhaustedError, runContextBoundAgentLoop } from '../src/server/context-bound-agent-loop.js'

it('rebuilds the model input after a completed tool call instead of retaining prior tool messages', async () => {
  const inputs: BaseMessage[][] = []
  const executed: string[] = []
  let revision = 0

  await runContextBoundAgentLoop({
    maxTurns: 3,
    project: () => [new HumanMessage(`projection-at-revision-${revision}`)],
    model: {
      invoke: async (input) => {
        inputs.push(input)
        return inputs.length === 1
          ? { tool_calls: [{ id: 'tool-1', name: 'observe_page', args: {} }] }
          : { tool_calls: [] }
      },
    },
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

it('executes a model tool batch in order before requesting the next projection', async () => {
  const executed: string[] = []
  let calls = 0
  await runContextBoundAgentLoop({
    maxTurns: 3,
    project: () => [new HumanMessage('batch projection')],
    model: { invoke: async () => ++calls === 1
      ? { tool_calls: [
        { id: 'one', name: 'execute_page_action', args: { n: 1 } },
        { id: 'two', name: 'execute_page_action', args: { n: 2 } },
      ] }
      : { tool_calls: [] } },
    execute: async (call) => { executed.push(String((call.args as { n: number }).n)) },
  })
  expect(executed).toEqual(['1', '2'])
  expect(calls).toBe(2)
})

it('compacts and retries one overflowing model turn before dispatching a tool', async () => {
  let modelCalls = 0
  let compactions = 0
  const executed: string[] = []

  await runContextBoundAgentLoop({
    maxTurns: 2,
    project: () => [new HumanMessage('bounded projection')],
    model: {
      invoke: async () => {
        modelCalls += 1
        if (modelCalls === 1) throw new Error('context length exceeded')
        return { tool_calls: [] }
      },
    },
    execute: async (call) => { executed.push(call.name) },
    compact: async () => { compactions += 1 },
    isContextLengthError: (error) => error instanceof Error && error.message === 'context length exceeded',
  })

  expect(modelCalls).toBe(2)
  expect(compactions).toBe(1)
  expect(executed).toEqual([])
})

it('ends with CONTEXT_EXHAUSTED after the compacted retry also overflows', async () => {
  let modelCalls = 0
  let compactions = 0
  const executed: string[] = []

  await expect(runContextBoundAgentLoop({
    maxTurns: 2,
    project: () => [new HumanMessage('bounded projection')],
    model: {
      invoke: async () => {
        modelCalls += 1
        throw new Error('context length exceeded')
      },
    },
    execute: async (call) => { executed.push(call.name) },
    compact: async () => { compactions += 1 },
    isContextLengthError: (error) => error instanceof Error && error.message === 'context length exceeded',
  })).rejects.toMatchObject({ code: 'CONTEXT_EXHAUSTED' } satisfies Partial<ContextExhaustedError>)

  expect(modelCalls).toBe(2)
  expect(compactions).toBe(1)
  expect(executed).toEqual([])
})
