import { expect, it, vi } from 'vitest'
import { runtimeMessageSchema, type RuntimeMessage } from '../src/shared/runtime-protocol.js'
import { ExecutionChannel } from '../src/server/execution-channel.js'

type ToolRequestMessage = Extract<RuntimeMessage, { type: 'tool.request' }>
type ToolResultMessage = Extract<RuntimeMessage, { type: 'tool.result' }>

const toolRequest = (pageId = 'page-1'): ToolRequestMessage => runtimeMessageSchema.parse({
  protocolVersion: 3, messageId: 'request-message', type: 'tool.request',
  sessionId: 'session-1', pageId, requestId: 'request-1', pageRevision: 1,
  payload: { command: { type: 'page.observe.request', payload: {} } },
}) as ToolRequestMessage

const toolResult = (pageId = 'page-1'): ToolResultMessage => runtimeMessageSchema.parse({
  protocolVersion: 3, messageId: 'result-message', type: 'tool.result',
  sessionId: 'session-1', pageId, requestId: 'request-1', pageRevision: 1,
  payload: { result: { type: 'page.observe.result', payload: {
    result: { status: 'failed', message: 'not ready', observation: null },
  } } },
}) as ToolResultMessage

const accept = (channel: ExecutionChannel, socketId = 'socket-1', pageId = 'page-1', taskId = 'task-1') => channel.acceptMessage(socketId, {
  protocolVersion: 3, messageId: 'accepted-message', type: 'task.accepted', taskId, pageId,
})

it('sends no session data and routes tools only after V3 task acceptance', () => {
  const send = vi.fn()
  const channel = new ExecutionChannel()
  channel.register('socket-1', 'page-1', send)

  expect(channel.offer('socket-1', 'session-1', 'task-1', '填写费用报销单')).toBe(true)
  expect(channel.sendTool('session-1', toolRequest())).toBe(false)
  expect(accept(channel)).toBe(true)
  expect(channel.sendTool('session-1', toolRequest())).toBe(true)
  expect(send.mock.calls.map(([message]) => message.type)).toEqual(['task.offered', 'tool.request'])
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/session\.assigned|session\.patch|fieldCode/)
})

it('binds acceptance and tool results to the registered page', () => {
  const send = vi.fn()
  const channel = new ExecutionChannel()
  channel.register('socket-1', 'page-1', send)
  channel.offer('socket-1', 'session-1', 'task-1', '填写')

  expect(accept(channel, 'socket-1', 'page-2')).toBe(false)
  expect(accept(channel)).toBe(true)
  expect(channel.receiveResult('socket-1', toolResult('page-2'))).toBeNull()
  expect(channel.receiveResult('socket-1', toolResult())).toEqual(toolResult())
})

it('releases an active task only when explicitly completed or disconnected', () => {
  const send = vi.fn()
  const channel = new ExecutionChannel()
  channel.register('socket-1', 'page-1', send)
  channel.offer('socket-1', 'session-1', 'task-1', '填写')
  expect(accept(channel)).toBe(true)

  expect(channel.complete('session-1')).toBe(true)
  expect(channel.offer('socket-1', 'session-2', 'task-2', '再次填写')).toBe(true)
  expect(channel.close('socket-1')).toEqual([])
})

it('routes each offer only to the socket that initiated it', () => {
  const runtimeSend = vi.fn()
  const bookmarkSend = vi.fn()
  const channel = new ExecutionChannel()
  channel.register('runtime-socket', 'runtime-page', runtimeSend)
  channel.register('bookmark-socket', 'bookmark-page', bookmarkSend)
  expect(channel.offer('runtime-socket', 'session-a', 'task-a', 'runtime')).toBe(true)
  expect(accept(channel, 'runtime-socket', 'runtime-page', 'task-a')).toBe(true)
  expect(channel.complete('session-a')).toBe(true)
  expect(channel.offer('bookmark-socket', 'session-b', 'task-b', 'bookmark')).toBe(true)
  expect(runtimeSend.mock.calls.map(([message]) => message.taskId)).toEqual(['task-a'])
  expect(bookmarkSend.mock.calls.map(([message]) => message.taskId)).toEqual(['task-b'])
  expect(accept(channel, 'bookmark-socket', 'bookmark-page', 'task-b')).toBe(true)
})

it('never falls back to another page for missing, pending, active or closed sources', () => {
  const a = vi.fn(), b = vi.fn()
  const channel = new ExecutionChannel()
  channel.register('a', 'page-a', a)
  channel.register('b', 'page-b', b)
  expect(channel.offer('missing', 's0', 't0', 'missing')).toBe(false)
  expect(channel.offer('a', 's1', 't1', 'pending')).toBe(true)
  expect(channel.offer('a', 's2', 't2', 'busy')).toBe(false)
  expect(accept(channel, 'b', 'page-b', 't1')).toBe(false)
  expect(accept(channel, 'a', 'page-a', 't1')).toBe(true)
  expect(channel.offer('a', 's2', 't2', 'active')).toBe(false)
  expect(channel.offer('b', 's2', 't2', 'independent')).toBe(true)
  expect(channel.close('a')).toEqual(['s1'])
  expect(channel.offer('a', 's3', 't3', 'closed')).toBe(false)
  expect(b.mock.calls.map(([m]) => m.taskId)).toEqual(['t2'])
  expect(accept(channel, 'b', 'page-b', 't2')).toBe(true)
})
