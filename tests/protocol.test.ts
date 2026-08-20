import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import {
  agentEventSchema,
  formSessionSchema,
  pageActionResultSchema,
  pageObserveResultSchema,
  toolMessageSchema,
} from '../src/shared/protocol.js'

const observation = {
  page: {
    runtimeId: 'runtime-1',
    documentId: 'doc-1',
    observationId: 'obs-1',
    pageRevision: 2,
    url: 'http://127.0.0.1:5173/',
    title: '费用报销单',
  },
  state: 'ready',
  content: '费用报销单',
  elements: [],
  validationErrors: [],
}

it('accepts an execute request with a versioned temporary handle', () => {
  const value = toolMessageSchema.parse({
    protocolVersion: 1,
    sessionId: 's-1',
    requestId: 'r-1',
    type: 'page.execute.request',
    payload: {
      action: {
        type: 'input',
        target: {
          documentId: 'doc-1',
          observationId: 'obs-1',
          pageRevision: 2,
          elementId: 'e-3',
        },
        value: '上海客户交流差旅报销',
      },
    },
  })

  expect(value.type).toBe('page.execute.request')
})

it('rejects a payload for the wrong message type', () => {
  expect(() =>
    toolMessageSchema.parse({
      protocolVersion: 1,
      sessionId: 's-1',
      requestId: 'r-1',
      type: 'page.execute.request',
      payload: { observation },
    }),
  ).toThrow()
})

it('accepts valid lifecycle and tool events', () => {
  expect(agentEventSchema.parse({ type: 'task.started', sessionId: 's-1' })).toMatchObject({
    type: 'task.started',
  })
  expect(
    agentEventSchema.parse({
      type: 'tool.request',
      message: {
        protocolVersion: 1,
        sessionId: 's-1',
        requestId: 'r-1',
        type: 'page.observe.request',
        payload: {},
      },
    }),
  ).toMatchObject({ type: 'tool.request' })
})

it('rejects events with an unknown type or invalid tool message payload', () => {
  expect(() => agentEventSchema.parse({ type: 'task.completed', sessionId: 's-1' })).toThrow()
  expect(() =>
    agentEventSchema.parse({
      type: 'tool.request',
      message: {
        protocolVersion: 1,
        sessionId: 's-1',
        requestId: 'r-1',
        type: 'page.execute.request',
        payload: {},
      },
    }),
  ).toThrow()
})

it('rejects tool events with the message direction reversed', () => {
  const observeResult = {
    protocolVersion: 1,
    sessionId: 's-1',
    requestId: 'r-1',
    type: 'page.observe.result',
    payload: { result: { status: 'failed', message: 'unavailable', observation: null } },
  }
  const observeRequest = {
    protocolVersion: 1,
    sessionId: 's-1',
    requestId: 'r-1',
    type: 'page.observe.request',
    payload: {},
  }

  expect(() => agentEventSchema.parse({ type: 'tool.request', message: observeResult })).toThrow()
  expect(() => agentEventSchema.parse({ type: 'tool.result', message: observeRequest })).toThrow()
})

it('accepts only the two observation result states', () => {
  expect(
    pageObserveResultSchema.parse({ status: 'succeeded', observation }),
  ).toMatchObject({ status: 'succeeded' })
  expect(
    pageObserveResultSchema.parse({
      status: 'failed',
      message: 'controller unavailable',
      observation: null,
    }),
  ).toMatchObject({ status: 'failed' })
  expect(() =>
    pageObserveResultSchema.parse({
      status: 'uncertain',
      message: 'invalid for read only work',
      observation: null,
    }),
  ).toThrow()
})

it('requires an observation for known action outcomes', () => {
  for (const status of ['succeeded', 'failed', 'stale', 'blocked'] as const) {
    expect(() =>
      pageActionResultSchema.parse({
        status,
        message: status,
        observation: null,
      }),
    ).toThrow()
  }

  expect(
    pageActionResultSchema.parse({
      status: 'uncertain',
      message: 'write may have reached the page',
      observation: null,
    }),
  ).toMatchObject({ status: 'uncertain', observation: null })
})

it('validates the confirmed expense fixture with two detail rows', () => {
  const fixtureUrl = new URL('../fixtures/form-session.json', import.meta.url)
  const fixture = JSON.parse(readFileSync(fixtureUrl, 'utf8'))
  const session = formSessionSchema.parse(fixture)

  expect(session).toMatchObject({
    sessionId: 'demo-expense-001',
    revision: 1,
    form: { platform: 'maycur-demo', formType: 'expense' },
    status: 'confirmed',
  })
  expect(session.fields).toHaveLength(5)
  expect(session.subforms[0]?.rows).toHaveLength(2)
  expect(session.subforms[0]?.rows.map(({ rowId }) => rowId)).toEqual([
    'traffic-001',
    'meal-001',
  ])
})
