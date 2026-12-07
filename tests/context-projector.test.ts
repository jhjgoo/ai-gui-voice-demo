import { expect, it } from 'vitest'
import { projectContext } from '../src/server/context-projector.js'
import { WorkspaceJournal } from '../src/server/workspace-journal.js'
import type { PageObservation } from '../src/shared/page-protocol.js'

const observation = (index: number) => ({
  documentId: 'document-1', observationId: `observation-${index}`, pageRevision: index, elementCount: index,
})

it('bounds a long Journal projection while preserving the latest observation', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-1', sessionId: 'session-1' })
  journal.recordObservation(observation(0))
  for (let index = 1; index <= 20; index += 1) {
    journal.recordAction({ type: 'click', targetId: `element-${index}` })
    journal.recordActionResult({ status: 'succeeded', effect: 'satisfied' })
    journal.recordObservation(observation(index))
  }

  const projection = projectContext({
    taskInput: 'complete the current page task',
    journal,
    budget: { contextWindowTokens: 120, reserveTokens: 20, recentTransactionLimit: 20 },
  })

  expect(projection.estimatedTokens).toBeLessThanOrEqual(100)
  expect(projection.browserState).toMatchObject({ observationId: 'observation-20' })
  expect(projection.agentHistory.length).toBeLessThan(20)
  expect(projection.agentState).toMatchObject({ userRequest: 'complete the current page task' })
  expect(JSON.stringify(projection)).not.toContain('observation-1')
})

it('does not split an action, result, and observation across projection history or digest boundaries', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-integrity', sessionId: 'session-1' })
  journal.recordObservation(observation(0))
  for (let index = 1; index <= 3; index += 1) {
    journal.recordAction({ type: 'input', targetId: `field-${index}`, value: `value-${index}` })
    journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
    journal.recordObservation(observation(index))
  }

  const projection = projectContext({
    taskInput: 'complete all three fields',
    journal,
    budget: { contextWindowTokens: 1_000, reserveTokens: 100, recentTransactionLimit: 1 },
  })
  const projected = projection as unknown as {
    historyDigest?: {
      omittedTransactionCount?: number
      transactions?: unknown[]
      unknownDispatches?: unknown[]
      completedTransactions?: number[][]
    }
  }

  expect(projected.historyDigest?.omittedTransactionCount).toBe(2)
  expect(projected.historyDigest?.transactions).toEqual(expect.arrayContaining([
    expect.objectContaining({
      sourceTransactionSequences: [2, 3, 4],
      integrity: 'complete-action-result-observation',
      actionTargetIds: ['field-1'],
      resultDispatches: ['sent'],
      observationIds: ['observation-1'],
    }),
    expect.objectContaining({
      sourceTransactionSequences: [5, 6, 7],
      integrity: 'complete-action-result-observation',
      actionTargetIds: ['field-2'],
      resultDispatches: ['sent'],
      observationIds: ['observation-2'],
    }),
  ]))
  expect(projection.agentHistory.flatMap((transaction) => transaction.entries.map((entry) => entry.type))).toEqual([
    'action',
    'action.result',
    'observation',
  ])
})

it('keeps user modification and unknown dispatch facts separate from completed digests', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-special-facts', sessionId: 'session-1' })
  journal.recordObservation(observation(0))
  for (let index = 1; index <= 2; index += 1) {
    journal.recordAction({ type: 'input', targetId: `field-${index}`, value: `value-${index}` })
    journal.recordActionResult({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
    journal.recordObservation(observation(index))
  }
  journal.recordAction({ type: 'click', targetId: 'save' })
  journal.recordActionResult({ status: 'uncertain', dispatch: 'unknown', effect: 'unknown', message: 'Timeout after dispatch' })
  journal.recordObservation({ ...observation(3), observationId: 'readback-unknown-save' })
  journal.recordUserChange({ userTurnId: 'turn-2', text: '第二项删除，其他不变', retiredGoalIds: ['field-2'] })
  journal.retireGoals(4, ['field-2'], 'turn-2')

  const projection = projectContext({
    taskInput: 'complete the current task, then apply the latest user modification',
    journal,
    budget: { contextWindowTokens: 1_000, reserveTokens: 100, recentTransactionLimit: 1 },
  })
  const projected = projection as unknown as {
    agentState: { userModificationHistory?: unknown }
    historyDigest?: {
      unknownDispatches?: unknown[]
      completedTransactions?: number[][]
    }
  }

  expect(projected.agentState.userModificationHistory).toEqual([
    { userTurnId: 'turn-2', text: '第二项删除，其他不变', retiredGoalIds: ['field-2'] },
  ])
  expect(projected.historyDigest?.unknownDispatches).toEqual([[8, 9, 10]])
  expect(projected.historyDigest?.completedTransactions?.every(
    (sequences) => !sequences.includes(8),
  )).toBe(true)
})

it('does not preserve arbitrary page content in Journal-backed projections', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-1', sessionId: 'session-1' })
  journal.recordObservation({
    ...observation(1),
    content: 'UNIQUE_PAGE_CONTENT_SECRET',
    elements: [{ accessibleName: 'UNIQUE_ACCESSIBLE_NAME_SECRET', value: 'UNIQUE_VALUE_SECRET' }],
  } as never)

  const projection = projectContext({
    taskInput: 'complete the current page task',
    journal,
    budget: { contextWindowTokens: 1_000, reserveTokens: 100, recentTransactionLimit: 1 },
  })

  expect(JSON.stringify(projection)).not.toMatch(/UNIQUE_(PAGE_CONTENT|ACCESSIBLE_NAME|VALUE)_SECRET/)
})

it('passes selected Agent scope IDs into the compact browser projection', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-1', sessionId: 'session-1' })
  const handle = (elementId: string) => ({ documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId })
  const scopes = ['a', 'b'].map((id) => ({ handle: handle(`${id}-scope`), tagName: 'fieldset', accessibleName: id, instanceId: id, availableActions: [] }))
  const elements = scopes.flatMap((scope, scopeIndex) => Array.from({ length: 60 }, (_, index) => ({
    handle: handle(`${scopeIndex}-${index}`), parentHandle: scope.handle, relation: 'contains' as const,
    tagName: 'input', accessibleName: `${scopeIndex}-${index}`, availableActions: ['input' as const],
  })))

  const projection = projectContext({
    taskInput: 'complete the current page task', journal,
    latestObservation: {
      page: { runtimeId: 'runtime-1', ...handle('page'), url: 'https://example.test', title: '' },
      state: 'ready', content: '', validationErrors: [], elements: [...scopes, ...elements],
    },
    agentScopeIds: ['s2'],
    budget: { contextWindowTokens: 128_000, reserveTokens: 8_000, recentTransactionLimit: 1 },
  })

  expect(projection.browserState).toMatchObject({
    actionSpace: { mode: 'scoped', selectedScopeIds: ['s2'], shownCount: 60, omittedCount: 60 },
  })
  expect((projection.browserState as { elements?: Array<{ id: string }> }).elements?.[0]).toMatchObject({ id: 'e61' })
})

it('passes the Agent active-region opt-in to page projection', () => {
  const journal = new WorkspaceJournal({ workspaceId: 'workspace-1' })
  journal.startRun({ taskId: 'task-1', sessionId: 'session-1' })
  const handle = (elementId: string) => ({ documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId })
  const scopes = ['a', 'b'].map(id => ({
    handle: handle(id), tagName: 'fieldset', accessibleName: id, availableActions: [],
  }))
  const elements = [
    ...Array.from({ length: 120 }, (_, index) => ({
      handle: handle(`field-${index}`), parentHandle: scopes[Math.floor(index / 60)]!.handle, relation: 'contains' as const,
      tagName: 'input', accessibleName: `Field ${index}`, availableActions: ['input' as const],
    })),
  ]
  const current: PageObservation = {
    page: { runtimeId: 'runtime-1', ...handle('page'), url: 'https://example.test', title: 'Form' },
    state: 'ready' as const, content: '', validationErrors: [], elements: [...scopes, ...elements],
    interactionRegions: [{
      id: 'r1', members: [handle('field-0')], context: [{ name: 'Context' }],
      evidence: { boundary: 'popover' as const, focusWithin: true },
    }],
  }
  const input = {
    taskInput: 'complete the current page task', journal, latestObservation: current,
    budget: { contextWindowTokens: 128_000, reserveTokens: 8_000, recentTransactionLimit: 1 },
  }

  const off = projectContext(input)
  const on = projectContext({ ...input, activeRegionProjection: true })

  expect((off.browserState as { elements?: unknown[] }).elements).toHaveLength(0)
  expect(on.browserState).toMatchObject({
    actionSpace: { regions: [{ id: 'r1', completeness: 'complete' }] },
  })
  expect((on.browserState as { elements?: unknown[] }).elements).toHaveLength(1)
})
