import { expect, it } from 'vitest'
import { consumeSseEvent } from '../src/web/agent-ui/AgentPanel.js'

it('rejects another session tool SSE event without forwarding it to the panel', () => {
  const event = {
    type: 'tool.request',
    message: {
      protocolVersion: 1,
      sessionId: 'other-session',
      requestId: 'r-1',
      type: 'page.observe.request',
      payload: {},
    },
  }
  const forwarded: unknown[] = []

  expect(() => consumeSseEvent(JSON.stringify(event), 'demo-expense-001', (value) => forwarded.push(value)))
    .toThrow('其他会话')
  expect(forwarded).toEqual([])
})
