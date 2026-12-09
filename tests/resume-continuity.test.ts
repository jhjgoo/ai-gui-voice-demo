import { describe, expect, it } from 'vitest'
import { agentTaskMessage } from '../src/server/agent.js'
import { WorkspaceJournal } from '../src/server/workspace-journal.js'

describe('resume progress continuity', () => {
  it('includes recent completed journal steps in resumed agentTaskMessage so the agent continues from the breakpoint', () => {
    const journal = new WorkspaceJournal({ workspaceId: 'ws-1' })
    journal.startRun({ taskId: 'task-1', sessionId: 'sess-1' })
    journal.recordObservation({ documentId: 'doc-1', observationId: 'obs-1', pageRevision: 1, elementCount: 10 })
    journal.recordAction({ type: 'click', targetId: 'el-1', targetName: '我的账本' })
    journal.recordActionResult({ status: 'succeeded', dispatch: 'sent' })
    journal.recordObservation({ documentId: 'doc-1', observationId: 'obs-2', pageRevision: 2, elementCount: 12 })
    journal.recordAction({ type: 'input', targetId: 'el-2', targetName: '金额', value: '90' })
    journal.recordActionResult({ status: 'succeeded', dispatch: 'sent' })
    journal.recordObservation({ documentId: 'doc-1', observationId: 'obs-3', pageRevision: 3, elementCount: 12 })

    const message = agentTaskMessage('帮我创建火车费用', undefined, journal)
    expect(message).toContain('此前已执行步骤')
    expect(message).toContain('click(我的账本)->succeeded')
    expect(message).toContain('input(金额=90)->succeeded')
  })

  it('omits history section when journal has no prior transactions', () => {
    const journal = new WorkspaceJournal({ workspaceId: 'ws-1' })
    const message = agentTaskMessage('帮我创建火车费用', undefined, journal)
    expect(message).toBe('用户任务：帮我创建火车费用')
  })
})
