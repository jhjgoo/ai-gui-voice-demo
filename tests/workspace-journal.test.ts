import { expect, it } from 'vitest'
import { WorkspaceJournal } from '../src/server/workspace-journal.js'

const observation = (index: number) => ({
  documentId: 'document-1', observationId: `observation-${index}`, pageRevision: index, elementCount: index,
})

it('keeps missing readback facts and their policy separate across resume and the next action', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-missing-readback' })
  journal.startRun({ taskId: 'task', sessionId: 'before' })
  journal.recordAction({ type: 'scroll' })
  journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', message: 'prior' })
  journal.recordObservation(observation(1))
  const prior = structuredClone(journal.recentTransactions(1)[0])
  journal.recordActions([{ type: 'input', value: 'first' }, { type: 'input', value: 'second' }])
  journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', message: 'prefix' })
  journal.recordActionResult({ status: 'uncertain', dispatch: 'unknown', message: 'unknown' })
  journal.recordObservation(null)
  journal.annotateLatestBatchPolicy({ actionCount: 2, executedCount: 1, attemptedCount: 2, deferredCount: 0, boundary: 'batch' })
  const incomplete = structuredClone(journal.recentTransactions(1)[0])
  expect(incomplete).toMatchObject({ integrity: 'action-result-without-observation', batchPolicy: { actionCount: 2 } })
  expect(incomplete!.entries.some(entry => entry.type === 'observation')).toBe(false)
  expect(journal.latestObservation()).toBeUndefined()
  expect(journal.canDispatchAction()).toBe(false)

  journal.startRun({ taskId: 'task', sessionId: 'resumed' })
  journal.recordObservation(observation(2))
  journal.recordAction({ type: 'scroll' })
  journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', message: 'next' })
  journal.recordObservation(observation(3))
  expect(journal.recentTransactions(10)).toHaveLength(3)
  expect(journal.recentTransactions(10).slice(0, 2)).toEqual([prior, incomplete])
  journal.startRun({ taskId: 'another-task', sessionId: 'new' })
  expect(journal.recentTransactions(10)).toEqual([])
})

it('keeps an action, its result, and its following observation in one complete transaction', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-1', sessionId: 'session-1' })
  journal.recordObservation({ documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementCount: 3 })
  journal.recordAction({ type: 'click', targetId: 'element-1' })
  journal.recordActionResult({ status: 'succeeded', effect: 'satisfied' })
  journal.recordObservation({ documentId: 'document-1', observationId: 'observation-2', pageRevision: 2, elementCount: 4 })

  expect(journal.recentTransactions(1)).toEqual([
    expect.objectContaining({
      entries: [
        expect.objectContaining({ type: 'action' }),
        expect.objectContaining({ type: 'action.result' }),
        expect.objectContaining({ type: 'observation' }),
      ],
    }),
  ])
})

it('retains a checkpoint across sessions of the same task but requires the resumed run to observe before dispatch', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-a', sessionId: 'session-a' })
  journal.recordObservation({ documentId: 'document-a', observationId: 'observation-a', pageRevision: 1, elementCount: 3 })
  journal.replaceCheckpoint({ revision: 1, completedActions: ['click'] })

  journal.startRun({ taskId: 'task-a', sessionId: 'session-b' })

  expect(journal.checkpoint()).toEqual({ revision: 1, completedActions: ['click'] })
  expect(journal.canDispatchAction()).toBe(false)
  expect(journal.latestObservation()).toBeUndefined()

  journal.recordObservation({ documentId: 'document-b', observationId: 'observation-b', pageRevision: 2, elementCount: 4 })

  expect(journal.canDispatchAction()).toBe(true)
  expect(journal.latestObservation()).toMatchObject({ observationId: 'observation-b' })
})

it('keeps the first observation as the current task baseline', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-a', sessionId: 'session-a' })

  journal.recordObservation({ documentId: 'document-a', observationId: 'observation-1', pageRevision: 1, elementCount: 3 })
  journal.recordObservation({ documentId: 'document-a', observationId: 'observation-2', pageRevision: 2, elementCount: 4 })

  expect(journal.baseline()).toMatchObject({ observationId: 'observation-1', pageRevision: 1 })
})

it('keeps every action and result from one batch in a complete transaction', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-a', sessionId: 'session-a' })
  journal.recordObservation(observation(1))

  journal.recordReflection({
    evaluationPreviousGoal: 'success',
    memory: '初始页面已有一条空白明细',
    nextGoal: '填写新明细',
  })
  journal.recordActions([
    { type: 'input', targetId: 'name-1', value: 'A4打印纸' },
    { type: 'input', targetId: 'name-2', value: '签字笔' },
  ])
  journal.recordActionResult({ status: 'succeeded', effect: 'satisfied' })
  journal.recordActionResult({ status: 'succeeded', effect: 'satisfied' })
  journal.recordObservation(observation(2))

  const entries = journal.recentTransactions(1)[0]!.entries
  expect(entries.filter((entry) => entry.type === 'action')).toHaveLength(2)
  expect(entries.filter((entry) => entry.type === 'action.result')).toHaveLength(2)
  expect(entries.at(-1)).toMatchObject({ type: 'observation', observationId: 'observation-2' })
  expect(journal.recentTransactions(1)[0]!.reflection).toEqual({
    evaluationPreviousGoal: 'success',
    memory: '初始页面已有一条空白明细',
    nextGoal: '填写新明细',
  })
})

it('records dispatched, attempted, and deferred counts for a partial batch', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-partial', sessionId: 'session-partial' })
  journal.recordObservation(observation(1))
  journal.recordActions([
    { type: 'input', targetId: 'first', value: 'one' },
    { type: 'input', targetId: 'second', value: 'two' },
    { type: 'click', targetId: 'after-boundary' },
  ])
  journal.recordActionResult({ status: 'succeeded', dispatch: 'sent' })
  journal.recordActionResult({ status: 'stale', dispatch: 'not-sent', message: 'Element handle is no longer current' })
  journal.recordObservation(observation(2))
  journal.annotateLatestBatchPolicy({
    actionCount: 3,
    executedCount: 1,
    attemptedCount: 2,
    deferredCount: 1,
    boundary: 'state-boundary',
  })

  expect(journal.recentTransactions(1)[0]).toMatchObject({
    batchPolicy: {
      actionCount: 3,
      executedCount: 1,
      attemptedCount: 2,
      deferredCount: 1,
      boundary: 'state-boundary',
      batchBoundary: 'state-boundary',
    },
  })
})

it('keeps a user modification attached to the transaction it modifies', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-modification', sessionId: 'session-1' })
  journal.recordObservation(observation(1))
  journal.recordUserChange({ userTurnId: 'turn-2', text: '金额改成 480', retiredGoalIds: ['amount-1'] })
  journal.recordAction({ type: 'input', targetId: 'amount-1', value: '520' })
  journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
  journal.recordObservation(observation(2))
  journal.retireGoals(2, ['amount-1'], 'turn-2')

  const transaction = journal.recentTransactions(1)[0]!
  expect((transaction as unknown as { userModification?: unknown }).userModification).toEqual({
    userTurnId: 'turn-2',
    text: '金额改成 480',
    retiredGoalIds: ['amount-1'],
    appliedToTransactionSequence: expect.any(Number),
  })
  expect(journal.recentTransactions(0)).toEqual([])
})

it('keeps an unknown dispatch with its action, result, and readback observation', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-unknown' })
  journal.startRun({ taskId: 'task-unknown', sessionId: 'session-1' })
  journal.recordObservation(observation(1))
  journal.recordAction({ type: 'click', targetId: 'save' })
  journal.recordActionResult({
    status: 'uncertain',
    dispatch: 'unknown',
    effect: 'unknown',
    message: 'Request timeout after dispatch',
  })
  journal.recordObservation({
    ...observation(2),
    observationId: 'readback-after-unknown-dispatch',
  })

  const transaction = journal.recentTransactions(1)[0]!
  expect((transaction as unknown as { integrity?: unknown }).integrity).toEqual('atomic-unknown-dispatch')
  expect(transaction.entries.map((entry) => entry.type)).toEqual([
    'action',
    'action.result',
    'observation',
  ])
  // A later digest or tail trim must consume this transaction as a unit.
  expect(journal.recentTransactions(1)).toHaveLength(1)
})

it('clears task history when a different task starts in the same workspace', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-a', sessionId: 'session-a' })
  journal.recordObservation(observation(1))
  journal.recordAction({ type: 'click', targetId: 'add-detail' })
  journal.recordActionResult({ status: 'succeeded' })
  journal.recordObservation(observation(2))
  journal.replaceCheckpoint({ revision: 1, completedActions: ['click'] })

  journal.startRun({ taskId: 'task-b', sessionId: 'session-b' })

  expect(journal.recentTransactions(10)).toEqual([])
  expect(journal.checkpoint()).toBeUndefined()
  expect(journal.baseline()).toBeUndefined()
})

it('retires goals only from an explicitly recorded user withdrawal and retains the evidence', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-a', sessionId: 'session-a' })
  journal.recordUserChange({ userTurnId: 'turn-2', text: '第二条不用创建了', retiredGoalIds: ['g-second'] })

  expect(journal.retireGoals(3, ['g-second'], 'unknown')).toBe(false)
  expect(journal.retireGoals(3, ['g-first'], 'turn-2')).toBe(false)
  expect(journal.retireGoals(3, ['g-second'], 'turn-2')).toBe(true)
  expect(journal.retiredGoals()).toEqual([{
    materialVersion: 3,
    goalIds: ['g-second'],
    userTurnId: 'turn-2',
    userText: '第二条不用创建了',
  }])
})

it('retains object binding evidence across runs of the same task and clears it for a different task', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-a', sessionId: 'session-a' })
  journal.recordObservation(observation(1))

  expect(journal.recordObjectBinding({
    materialVersion: 1,
    goalId: 'g-second',
    objectRef: '第二条费用',
    ownerIdentity: 'row-second-v1',
    ownerInstanceId: 'row-second-instance',
    ownerContext: '工作餐 520',
    anchors: ['工作餐', '520'],
  })).toBe(true)

  journal.startRun({ taskId: 'task-a', sessionId: 'session-b' })
  expect(journal.objectBinding('g-second')).toMatchObject({
    materialVersion: 1,
    goalId: 'g-second',
    objectRef: '第二条费用',
    documentId: 'document-1',
    pageRevision: 1,
    ownerIdentity: 'row-second-v1',
    ownerInstanceId: 'row-second-instance',
    ownerContext: '工作餐 520',
    anchors: ['工作餐', '520'],
    transactionSequence: expect.any(Number),
  })
  expect(journal.objectBindingHistory()).toHaveLength(1)

  journal.recordObservation(observation(2))
  expect(journal.recordObjectBinding({
    materialVersion: 2,
    goalId: 'g-second',
    objectRef: '第二条费用',
    ownerIdentity: 'row-second-v2',
    ownerContext: '工作餐 480',
    anchors: ['工作餐', '480'],
  })).toBe(true)
  expect(journal.objectBinding('g-second')).toMatchObject({
    materialVersion: 2,
    ownerIdentity: 'row-second-v2',
    anchors: ['工作餐', '480'],
  })
  expect(journal.objectBindingHistory()).toHaveLength(2)

  journal.startRun({ taskId: 'task-b', sessionId: 'session-c' })
  expect(journal.objectBinding('g-second')).toBeUndefined()
  expect(journal.objectBindingHistory()).toEqual([])
})

it('does not record an object binding without current observation evidence', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-a', sessionId: 'session-a' })

  expect(journal.recordObjectBinding({
    materialVersion: 1,
    goalId: 'g-second',
    objectRef: '第二条费用',
    ownerIdentity: 'row-second',
    anchors: ['520'],
  })).toBe(false)
  expect(journal.objectBinding('g-second')).toBeUndefined()
})
