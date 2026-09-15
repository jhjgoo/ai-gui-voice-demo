import { expect, it } from 'vitest'
import {
  ContextCompactionError,
  compactContext,
} from '../src/server/context-compactor.js'

const validSummary = {
  goal: 'Complete the current page task',
  confirmedState: 'The page has been observed',
  completedActions: ['observe'],
  blockedOrFailedActions: [],
  pendingWork: ['Choose the next page action'],
  nextStep: 'Inspect the current observation',
}

it('replaces the checkpoint with one schema-validated model summary', async () => {
  const checkpoint = await compactContext({
    currentCheckpoint: { revision: 3, completedActions: ['click'] },
    transactions: [{ scope: { workspaceId: 'workspace-1', taskId: 'task-1', sessionId: 'session-1' }, entries: [] }],
    summarize: async () => validSummary,
  })

  expect(checkpoint).toEqual({ revision: 4, ...validSummary })
})

it('rejects an invalid model summary instead of synthesizing a checkpoint', async () => {
  await expect(compactContext({
    currentCheckpoint: { revision: 0, completedActions: [] },
    transactions: [],
    summarize: async () => ({ ...validSummary, extra: 'not allowed' }),
  })).rejects.toBeInstanceOf(ContextCompactionError)
})
