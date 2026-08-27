import { expect, it } from 'vitest'
import {
  coreToSdkMessageSchema,
  runtimeMessageSchema,
  sdkToCoreMessageSchema,
} from '../src/shared/runtime-protocol.js'

const envelope = {
  protocolVersion: 3,
  messageId: 'message-1',
}

it('accepts V3 page.register with only a page ID', () => {
  expect(sdkToCoreMessageSchema.parse({
    ...envelope,
    type: 'page.register',
    pageId: 'page-1',
  })).toMatchObject({ type: 'page.register', pageId: 'page-1' })
})

it('rejects execution settings on V3 page.register', () => {
  expect(() => sdkToCoreMessageSchema.parse({
    ...envelope,
    type: 'page.register',
    pageId: 'page-1',
    execution: { mode: 'agent' },
  })).toThrow()
})

it('accepts both V3 run.start variants', () => {
  expect(sdkToCoreMessageSchema.parse({
    ...envelope,
    messageId: 'agent-start',
    type: 'run.start',
    mode: 'agent',
    taskInput: 'Fill in the report',
    model: 'deepseek-v4-pro',
    thinking: true,
  })).toMatchObject({ type: 'run.start', mode: 'agent' })

  expect(sdkToCoreMessageSchema.parse({
    ...envelope,
    messageId: 'scripted-start',
    type: 'run.start',
    mode: 'scripted',
    runRef: 'expense-demo-001',
  })).toMatchObject({ type: 'run.start', mode: 'scripted' })
})

it('uses generic V3 page tool contracts', () => {
  expect(coreToSdkMessageSchema.parse({
    ...envelope,
    type: 'tool.request',
    sessionId: 'session-1',
    pageId: 'page-1',
    requestId: 'request-1',
    pageRevision: 3,
    payload: {
      command: {
        type: 'page.execute.request',
        payload: {
          action: {
            type: 'select',
            target: {
              documentId: 'document-1',
              observationId: 'observation-1',
              pageRevision: 3,
              elementId: 'expense-type',
            },
            value: 'travel',
          },
        },
      },
    },
  })).toMatchObject({ type: 'tool.request' })
})

it('passes generic M2D actions through the V3 Runtime contract', () => {
  const handle = {
    documentId: 'document-1', observationId: 'observation-1', pageRevision: 3, elementId: 'option-1',
  }
  expect(coreToSdkMessageSchema.parse({
    ...envelope,
    type: 'tool.request',
    sessionId: 'session-1', pageId: 'page-1', requestId: 'request-1', pageRevision: 3,
    payload: { command: { type: 'page.execute.request', payload: {
      action: { type: 'focus', target: handle, expectedEffect: { kind: 'state', target: handle, key: 'selected', equals: true } },
    } } },
  })).toMatchObject({ type: 'tool.request', payload: { command: { payload: { action: { type: 'focus' } } } } })
})

it('passes pressKey through the V3 Runtime contract', () => {
  const handle = {
    documentId: 'document-1', observationId: 'observation-1', pageRevision: 3, elementId: 'treeitem-1',
  }
  expect(coreToSdkMessageSchema.parse({
    ...envelope,
    type: 'tool.request',
    sessionId: 'session-1', pageId: 'page-1', requestId: 'request-1', pageRevision: 3,
    payload: { command: { type: 'page.execute.request', payload: {
      action: { type: 'pressKey', target: handle, key: 'ArrowRight' },
    } } },
  })).toMatchObject({
    type: 'tool.request',
    payload: { command: { payload: { action: { type: 'pressKey', key: 'ArrowRight' } } } },
  })
})

it('accepts Core task.status messages with a V3 session status', () => {
  expect(coreToSdkMessageSchema.parse({
    ...envelope,
    type: 'task.status',
    sessionId: 'session-1',
    status: 'waiting_user',
  })).toMatchObject({ type: 'task.status', status: 'waiting_user' })
})

it('rejects V2 and removed FormSession business messages in the SDK schema', () => {
  const formSession = {
    sessionId: 'session-1',
    revision: 1,
    form: { platform: 'maycur-demo', formType: 'expense', schemaVersion: '1' },
    fields: [{ fieldCode: 'expense_type', value: 'travel' }],
    subforms: [],
    status: 'executing',
  }

  expect(() => sdkToCoreMessageSchema.parse({
    ...envelope,
    protocolVersion: 2,
    type: 'page.register',
    pageId: 'page-1',
  })).toThrow()
  expect(() => sdkToCoreMessageSchema.parse({
    ...envelope,
    type: 'page.register',
    pageId: 'page-1',
    formSession,
  })).toThrow()
  expect(() => sdkToCoreMessageSchema.parse({
    ...envelope,
    type: 'page.register',
    pageId: 'page-1',
    fieldCode: 'expense_type',
  })).toThrow()
  expect(() => runtimeMessageSchema.parse({
    ...envelope,
    type: 'session.patch',
    sessionId: 'session-1',
    payload: { ops: [{ type: 'set-field', fieldCode: 'expense_type', value: 'travel' }] },
  })).toThrow()
  expect(() => runtimeMessageSchema.parse({
    ...envelope,
    type: 'session.assigned',
    session: formSession,
  })).toThrow()
})
