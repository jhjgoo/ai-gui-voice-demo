import { describe, expect, test } from 'vitest'
import { reachedReadyForSubmit } from './e2e/real-llm-completion.js'

describe('real-model completion oracle', () => {
  test('accepts only an actual ready terminal result', () => {
    expect(reachedReadyForSubmit([{ type: 'task.offered' }, { type: 'task.status', status: 'executing' }])).toBe(false)
    expect(reachedReadyForSubmit([{ type: 'task.status', status: 'waiting_user' }])).toBe(false)
    expect(reachedReadyForSubmit([{ type: 'task.failed' }, { type: 'task.status', status: 'ready_for_submit' }])).toBe(false)
    expect(reachedReadyForSubmit([{ type: 'task.status', status: 'failed' }, { type: 'task.status', status: 'ready_for_submit' }])).toBe(false)
    expect(reachedReadyForSubmit([{ type: 'task.ready_for_submit' }, { type: 'task.failed' }])).toBe(false)
    expect(reachedReadyForSubmit([{ type: 'task.status', status: 'ready_for_submit' }])).toBe(true)
    expect(reachedReadyForSubmit([{ type: 'task.ready_for_submit' }])).toBe(true)
  })
})
