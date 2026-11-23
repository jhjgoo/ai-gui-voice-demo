import { HumanMessage } from '@langchain/core/messages'
import { expect, it } from 'vitest'
import {
  ContextExhaustedError,
  createContextBoundModelPolicy,
  runContextBoundAgentLoop,
} from '../src/server/context-bound-agent-loop.js'
import { projectContext, type ContextProjection } from '../src/server/context-projector.js'
import { WorkspaceJournal } from '../src/server/workspace-journal.js'

const contextLengthError = new Error('context length exceeded')
const isContextLengthError = (error: unknown): boolean =>
  error instanceof Error && error.message.includes('context length')

it('keeps projection failures out of provider context-length recovery', async () => {
  const projectionError = new Error('context length metadata is invalid while projecting')
  let providerCalls = 0
  let compactions = 0
  let projections = 0
  const decide = createContextBoundModelPolicy({
    project: () => {
      projections += 1
      throw projectionError
    },
    model: {
      invoke: async () => {
        providerCalls += 1
        return { tool_calls: [] }
      },
    },
    compact: async () => { compactions += 1 },
    isContextLengthError,
  })

  await expect(decide()).rejects.toBe(projectionError)
  expect(projections).toBe(1)
  expect(providerCalls).toBe(0)
  expect(compactions).toBe(0)
})

it('does not replay an executed tool when the next decision exhausts context recovery', async () => {
  let providerCalls = 0
  let compactions = 0
  const executed: string[] = []
  const decide = createContextBoundModelPolicy({
    project: () => [new HumanMessage('current projection')],
    model: {
      invoke: async () => {
        providerCalls += 1
        if (providerCalls === 1) {
          return { tool_calls: [{ id: 'page-action-1', name: 'execute_page_action', args: { targetId: 'field-1' } }] }
        }
        throw contextLengthError
      },
    },
    compact: async () => { compactions += 1 },
    isContextLengthError,
  })

  await expect(runContextBoundAgentLoop({
    maxTurns: 3,
    decide,
    execute: async call => { executed.push(call.id) },
  })).rejects.toMatchObject({ code: 'CONTEXT_EXHAUSTED' } satisfies Partial<ContextExhaustedError>)

  expect(executed).toEqual(['page-action-1'])
  expect(providerCalls).toBe(3)
  expect(compactions).toBe(1)
})

it('preserves required task and page facts in over-budget fallback before provider recovery', async () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-1', sessionId: 'session-1' })
  journal.recordObservation({
    documentId: 'document-start',
    observationId: 'observation-start',
    pageRevision: 1,
    elementCount: 41,
  })
  journal.recordAction({ type: 'input', targetId: 'field-1', targetName: 'Field 1', value: 'saved value' })
  journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
  journal.recordObservation({
    documentId: 'document-current',
    observationId: 'observation-current',
    pageRevision: 7,
    elementCount: 42,
  })
  journal.recordUserChange({
    userTurnId: 'turn-2',
    text: 'retain this user correction',
    retiredGoalIds: ['field-1'],
  })

  const projections: ContextProjection[] = []
  let providerCalls = 0
  let compactions = 0
  const decide = createContextBoundModelPolicy({
    project: () => {
      const projection = projectContext({
        taskInput: 'retain this required task instruction',
        journal,
        projectionVariant: 'candidate',
        budget: { contextWindowTokens: 1, reserveTokens: 1, recentTransactionLimit: 0 },
      })
      projections.push(projection)
      return [new HumanMessage(JSON.stringify(projection))]
    },
    model: {
      invoke: async () => {
        providerCalls += 1
        if (providerCalls === 1) throw contextLengthError
        return { tool_calls: [] }
      },
    },
    compact: async () => { compactions += 1 },
    isContextLengthError,
  })

  await runContextBoundAgentLoop({ maxTurns: 1, decide, execute: async () => undefined })

  expect(projections).toHaveLength(2)
  for (const projection of projections) {
    expect(projection.withinBudget).toBe(false)
    expect(projection.agentState.userRequest).toBe('retain this required task instruction')
    expect(projection.agentState).not.toHaveProperty('activeUserModifications')
    expect(projection).not.toHaveProperty('historyDigest')
    expect(projection.browserState).toMatchObject({
      documentId: 'document-current',
      observationId: 'observation-current',
      pageRevision: 7,
    })
  }
  expect(providerCalls).toBe(2)
  expect(compactions).toBe(1)
})
