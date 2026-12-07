import { expect, it } from 'vitest'
import { projectContext } from '../src/server/context-projector.js'
import { WorkspaceJournal } from '../src/server/workspace-journal.js'

const observation = (index: number, documentId = 'document-1') => ({
  documentId,
  observationId: `observation-${index}`,
  pageRevision: index,
  elementCount: index,
})

it('serializes each historical transaction once and preserves ordered amendments without active claims', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'digest-once' })
  journal.startRun({ taskId: 'task', sessionId: 'session' })
  journal.recordObservation(observation(0))
  const changes = ['Change amount to 25', 'Change city to Paris', 'Change amount to 10']
  for (let index = 0; index < changes.length; index += 1) {
    journal.recordUserChange({ userTurnId: `turn-${index}`, text: changes[index]!, retiredGoalIds: [] })
    journal.recordAction({ type: 'input', targetId: `target-${index}`, value: `unique-payload-${index}` })
    journal.recordActionResult({ status: index === 1 ? 'uncertain' : 'succeeded', dispatch: index === 1 ? 'unknown' : 'sent', effect: index === 1 ? 'unknown' : 'satisfied' })
    journal.recordObservation(observation(index + 1))
  }
  const taskInput = ['Original request', ...changes].join('\n')
  for (const recentTransactionLimit of [0, 1, 3]) {
    const projection = projectContext({ taskInput, journal, projectionVariant: 'candidate',
      budget: { contextWindowTokens: 10_000, reserveTokens: 100, recentTransactionLimit } })
    const serialized = JSON.stringify(projection)
    for (let index = 0; index < changes.length; index += 1) {
      expect(serialized.split(`unique-payload-${index}`).length - 1).toBe(1)
    }
    expect(projection.agentState).not.toHaveProperty('activeUserModifications')
    expect(projection.agentState.userModificationHistory?.map(change => change.text)).toEqual(changes)
    expect(projection.agentState.userRequest).toBe(taskInput)
    expect(journal.userModifications().map(change => change.text)).toEqual(changes)
  }
})

it('falls back to the exact baseline projection when a candidate digest is invalid', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-1', sessionId: 'session-1' })
  journal.recordObservation(observation(0))
  journal.recordUserChange({
    userTurnId: 'turn-2',
    text: 'keep the second value instead',
    retiredGoalIds: ['field-1'],
  })

  for (let index = 1; index <= 2; index += 1) {
    journal.recordAction({ type: 'input', targetId: `field-${index}`, value: `value-${index}` })
    journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
    journal.recordObservation(observation(index))
  }

  // Represent an invalid legacy/corrupt transaction that cannot be safely summarized.
  journal.recentTransactions(2)[0]!.integrity = undefined

  const input = {
    taskInput: 'complete the current task',
    journal,
    budget: { contextWindowTokens: 4_000, reserveTokens: 200, recentTransactionLimit: 1 },
  }
  const baseline = projectContext({ ...input, projectionVariant: 'baseline' })
  const candidate = projectContext({ ...input, projectionVariant: 'candidate' })

  expect(candidate).toEqual(baseline)
  expect(candidate.agentState).not.toHaveProperty('activeUserModifications')
  expect(candidate.agentState).not.toHaveProperty('userModificationHistory')
  expect(candidate).not.toHaveProperty('historyDigest')
  expect(candidate.agentHistory[0]).not.toHaveProperty('integrity')
  expect(candidate.agentHistory[0]).not.toHaveProperty('userModification')
})

it('falls back to the exact baseline projection when candidate digest construction throws', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-1', sessionId: 'session-1' })
  journal.recordObservation(observation(0))
  for (let index = 1; index <= 2; index += 1) {
    journal.recordAction({ type: 'click', targetId: `button-${index}` })
    journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
    journal.recordObservation(observation(index))
  }

  // A malformed persisted transaction must not make the experimental projection fatal.
  journal.recentTransactions(2)[0]!.entries = undefined as never

  const input = {
    taskInput: 'complete the current task',
    journal,
    budget: { contextWindowTokens: 4_000, reserveTokens: 200, recentTransactionLimit: 1 },
  }
  const baseline = projectContext({ ...input, projectionVariant: 'baseline' })

  expect(projectContext({ ...input, projectionVariant: 'candidate' })).toEqual(baseline)
})

it('preserves digest provenance and keeps non-completed dispatches out of completed history', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-1', sessionId: 'session-1' })
  journal.recordObservation(observation(0, 'document-root'))

  const transactions = [
    { targetId: 'field-complete', status: 'succeeded', dispatch: 'sent', effect: 'satisfied', documentId: 'document-a' },
    { targetId: 'field-not-sent', status: 'succeeded', dispatch: 'not-sent', effect: 'satisfied', documentId: 'document-b' },
    { targetId: 'field-unknown', status: 'uncertain', dispatch: 'unknown', effect: 'unknown', documentId: 'document-c' },
    { targetId: 'field-incomplete', status: 'failed', dispatch: 'sent', effect: 'unsatisfied', documentId: 'document-d' },
  ]
  transactions.forEach((transaction, index) => {
    journal.recordAction({
      type: 'input',
      targetId: transaction.targetId,
      targetName: `Field ${index + 1}`,
      value: `value-${index + 1}`,
    })
    journal.recordActionResult({
      status: transaction.status,
      dispatch: transaction.dispatch,
      effect: transaction.effect,
    })
    journal.recordObservation(observation(index + 1, transaction.documentId))
  })

  const projection = projectContext({
    taskInput: 'complete the current task',
    journal,
    projectionVariant: 'candidate',
    budget: { contextWindowTokens: 8_000, reserveTokens: 200, recentTransactionLimit: 0 },
  })
  const digest = projection.historyDigest

  expect(digest?.transactions).toEqual([
    expect.objectContaining({
      sourceTransactionSequences: [2, 3, 4],
      executable: false,
      actionTypes: ['input'],
      actionTargetIds: ['field-complete'],
      actionTargetNames: ['Field 1'],
      actionValues: ['value-1'],
      resultStatuses: ['succeeded'],
      resultDispatches: ['sent'],
      resultEffects: ['satisfied'],
      observationIds: ['observation-1'],
      documentIds: ['document-a'],
      pageRevisions: [1],
    }),
    expect.objectContaining({
      sourceTransactionSequences: [5, 6, 7],
      executable: false,
      actionTargetIds: ['field-not-sent'],
      resultDispatches: ['not-sent'],
      resultEffects: ['satisfied'],
      observationIds: ['observation-2'],
      documentIds: ['document-b'],
    }),
    expect.objectContaining({
      sourceTransactionSequences: [8, 9, 10],
      executable: false,
      integrity: 'atomic-unknown-dispatch',
      actionTargetIds: ['field-unknown'],
      resultDispatches: ['unknown'],
      resultEffects: ['unknown'],
      observationIds: ['observation-3'],
      documentIds: ['document-c'],
    }),
    expect.objectContaining({
      sourceTransactionSequences: [11, 12, 13],
      executable: false,
      actionTargetIds: ['field-incomplete'],
      resultStatuses: ['failed'],
      resultDispatches: ['sent'],
      resultEffects: ['unsatisfied'],
      observationIds: ['observation-4'],
      documentIds: ['document-d'],
    }),
  ])
  expect(digest?.completedTransactions).toEqual([[2, 3, 4]])
  expect(digest?.unknownDispatches).toEqual([[8, 9, 10]])
})

it('keeps user modifications within one task and clears them with history for a new task', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-a', sessionId: 'session-1' })
  journal.recordObservation(observation(0))
  journal.recordAction({ type: 'input', targetId: 'field-a', value: 'old-value' })
  journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
  journal.recordObservation(observation(1))
  journal.recordUserChange({
    userTurnId: 'turn-2',
    text: 'replace the old value',
    retiredGoalIds: ['field-a'],
  })

  journal.startRun({ taskId: 'task-a', sessionId: 'session-2' })
  journal.recordObservation(observation(2))
  const sameTask = projectContext({
    taskInput: 'continue task A',
    journal,
    projectionVariant: 'candidate',
    budget: { contextWindowTokens: 4_000, reserveTokens: 200, recentTransactionLimit: 0 },
  })

  expect(sameTask.agentState.userModificationHistory).toEqual([
    { userTurnId: 'turn-2', text: 'replace the old value', retiredGoalIds: ['field-a'] },
  ])
  expect(sameTask.historyDigest?.transactions).toHaveLength(1)

  journal.startRun({ taskId: 'task-b', sessionId: 'session-3' })
  journal.recordObservation(observation(0, 'document-task-b'))
  const newTask = projectContext({
    taskInput: 'start task B',
    journal,
    projectionVariant: 'candidate',
    budget: { contextWindowTokens: 4_000, reserveTokens: 200, recentTransactionLimit: 0 },
  })

  expect(newTask.agentHistory).toEqual([])
  expect(newTask.agentState).not.toHaveProperty('activeUserModifications')
  expect(newTask.agentState).not.toHaveProperty('userModificationHistory')
  expect(newTask).not.toHaveProperty('historyDigest')
  expect(newTask.taskBaseline).toEqual(observation(0, 'document-task-b'))
})

it('places stable prefix fields before volatile per-turn step and browserState in candidate mode without altering baseline order', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'cache-prefix' })
  journal.startRun({ taskId: 'task-cache', sessionId: 'session-1' })
  journal.recordObservation(observation(0))
  journal.recordAction({ type: 'input', targetId: 'field-1', value: 'alpha' })
  journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
  journal.recordObservation(observation(1))

  const turn1Candidate = projectContext({
    taskInput: 'fill all fields',
    journal,
    projectionVariant: 'candidate',
    budget: { contextWindowTokens: 10_000, reserveTokens: 200, recentTransactionLimit: 10 },
  })
  const turn1Baseline = projectContext({
    taskInput: 'fill all fields',
    journal,
    projectionVariant: 'baseline',
    budget: { contextWindowTokens: 10_000, reserveTokens: 200, recentTransactionLimit: 10 },
  })

  journal.recordAction({ type: 'input', targetId: 'field-2', value: 'beta' })
  journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
  journal.recordObservation(observation(2))

  const turn2Candidate = projectContext({
    taskInput: 'fill all fields',
    journal,
    projectionVariant: 'candidate',
    budget: { contextWindowTokens: 10_000, reserveTokens: 200, recentTransactionLimit: 10 },
  })

  expect(Object.keys(turn1Baseline).slice(0, 2)).toEqual(['agentState', 'checkpoint'])
  const candidateKeys = Object.keys(turn1Candidate)
  expect(candidateKeys.indexOf('taskBaseline')).toBeLessThan(candidateKeys.indexOf('agentState'))
  expect(candidateKeys.indexOf('agentHistory')).toBeLessThan(candidateKeys.indexOf('agentState'))
  expect(candidateKeys.indexOf('agentState')).toBeLessThan(candidateKeys.indexOf('browserState'))

  const s1 = JSON.stringify(turn1Candidate)
  const s2 = JSON.stringify(turn2Candidate)
  const stablePrefix = s1.slice(0, s1.indexOf(',"agentState":') - 1)
  expect(s2.startsWith(stablePrefix)).toBe(true)
})
