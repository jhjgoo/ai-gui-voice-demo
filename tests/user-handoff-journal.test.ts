import { expect, it } from 'vitest'
import { HumanHandoffJournal } from '../src/web/sdk-runtime/HumanHandoffJournal.js'

type Target = { name?: string, role?: string, finalState?: string }

it('merges repeated interaction for one target and keeps the most recent twenty targets', () => {
  const journal = new HumanHandoffJournal((target) => {
    const entry = target as Target
    return {
      target: { ...(entry.name ? { name: entry.name } : {}), ...(entry.role ? { role: entry.role } : {}) },
      ...(entry.finalState ? { finalState: entry.finalState } : {}),
    }
  })
  const city = { name: '出发地', role: 'combobox', finalState: '北京' }
  journal.record({ eventType: 'pointerdown', target: city as unknown as EventTarget })
  journal.record({ eventType: 'change', target: city as unknown as EventTarget })
  for (let index = 0; index < 25; index += 1) {
    journal.record({ eventType: 'input', target: { name: `字段 ${index}` } as unknown as EventTarget })
  }

  const handoff = journal.freeze()

  expect(handoff.entries).toHaveLength(20)
  expect(handoff.entries).not.toContainEqual(expect.objectContaining({ target: { name: '出发地' } }))
  expect(handoff.entries.at(-1)).toMatchObject({ eventType: 'input', target: { name: '字段 24' } })
})

it('stores one password fact rather than individual keystrokes', () => {
  const journal = new HumanHandoffJournal(() => ({
    target: { name: '密码', role: 'textbox' }, finalState: '[redacted]',
  }))

  for (const key of ['a', 'b', 'c']) journal.record({ eventType: 'input', target: { key } as unknown as EventTarget })

  expect(journal.freeze()).toEqual({
    entries: [{ eventType: 'input', target: { name: '密码', role: 'textbox' }, finalState: '[redacted]' }],
  })
})
