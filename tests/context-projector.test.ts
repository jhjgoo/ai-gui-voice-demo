import { expect, it } from 'vitest'
import { projectContext } from '../src/server/context-projector.js'
import { WorkspaceJournal } from '../src/server/workspace-journal.js'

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
