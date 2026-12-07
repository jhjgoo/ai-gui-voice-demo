import { expect, it } from 'vitest'
import {
  coreToSdkMessageSchema,
  runtimeMessageSchema,
  sdkToCoreMessageSchema,
} from '../src/shared/runtime-protocol.js'
import { pageActionResultSchema } from '../src/shared/page-protocol.js'

const envelope = {
  protocolVersion: 3,
  messageId: 'message-1',
}

it('rejects the retired candidate protocol in both directions', () => {
  expect(sdkToCoreMessageSchema.safeParse({
    ...envelope, type: 'user.confirmation', sessionId: 'session-1',
    confirmationId: 'old-choice', value: 'first',
  }).success).toBe(false)
  expect(coreToSdkMessageSchema.safeParse({
    ...envelope, type: 'candidate.request', sessionId: 'session-1',
    confirmationId: 'old-choice', label: 'Old choice',
    options: [{ id: 'first', label: 'First' }],
  }).success).toBe(false)
})

it('accepts JEV as its own natural-language run mode and rejects missing task input', () => {
  const request = { ...envelope, type: 'run.start', workspaceId: 'workspace-jev',
    mode: 'jev', taskInput: '填写费用申请', model: 'deepseek-v4-flash', thinking: false }
  expect(sdkToCoreMessageSchema.parse(request)).toMatchObject({ mode: 'jev', taskInput: '填写费用申请' })
  expect(sdkToCoreMessageSchema.safeParse({ ...request, taskInput: undefined }).success).toBe(false)
  expect(sdkToCoreMessageSchema.safeParse({ ...request, mode: 'unknown' }).success).toBe(false)
})

const pageObservation = {
  page: {
    runtimeId: 'runtime-1', documentId: 'document-1', observationId: 'observation-1',
    pageRevision: 0, url: 'https://example.test/', title: 'Example',
  },
  state: 'ready' as const,
  content: '',
  elements: [],
  validationErrors: [],
}

it('accepts V3 page.register with only a page ID', () => {
  expect(sdkToCoreMessageSchema.parse({
    ...envelope,
    type: 'page.register',
    pageId: 'page-1',
  })).toMatchObject({ type: 'page.register', pageId: 'page-1' })
})

it('carries optional current regions through V3 tool results while preserving legacy observations', () => {
  const handle = { documentId: 'document-1', observationId: 'observation-1', pageRevision: 0, elementId: 'choice' }
  const region = {
    id: 'r1', members: [handle],
    context: [{ name: 'Unavailable choices', state: { disabled: true, activeDescendant: 'choice-2' } }],
    evidence: { boundary: 'semantic' },
  }
  const result = (observation: unknown) => ({
    ...envelope, type: 'tool.result', sessionId: 'session-1', pageId: 'page-1', requestId: 'request-1', pageRevision: 0,
    payload: { result: { type: 'page.observe.result', payload: { result: { status: 'succeeded', observation } } } },
  })
  expect(sdkToCoreMessageSchema.safeParse(result(pageObservation)).success).toBe(true)
  const current = {
    ...pageObservation,
    elements: [{ handle, tagName: 'button', availableActions: ['click'] }],
    interactionRegions: [region],
  }
  expect(sdkToCoreMessageSchema.parse(result(current))).toMatchObject({
    payload: { result: { payload: { result: { observation: { interactionRegions: [region] } } } } },
  })
  expect(sdkToCoreMessageSchema.safeParse(result({
    ...current, interactionRegions: [{ ...region, members: [{ ...handle, observationId: 'old' }] }],
  })).success).toBe(false)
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
    workspaceId: 'workspace-1',
    mode: 'agent',
    taskInput: 'Fill in the report',
    model: 'deepseek-v4-pro',
    thinking: true,
  })).toMatchObject({ type: 'run.start', mode: 'agent' })

  expect(sdkToCoreMessageSchema.parse({
    ...envelope,
    messageId: 'scripted-start',
    type: 'run.start',
    workspaceId: 'workspace-1',
    mode: 'scripted',
    runRef: 'expense-demo-001',
  })).toMatchObject({ type: 'run.start', mode: 'scripted' })
})

it('carries an independent Gate switch in all execution modes', () => {
  for (const mode of ['agent', 'jev', 'scripted'] as const) {
    const request = mode === 'scripted'
      ? { ...envelope, type: 'run.start', workspaceId: 'w', mode, runRef: 'ref', gateEnabled: true }
      : { ...envelope, type: 'run.start', workspaceId: 'w', mode, taskInput: 'Fill form', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true }
    expect(sdkToCoreMessageSchema.parse(request)).toMatchObject({ mode, gateEnabled: true })
  }
})

it('keeps Runtime model selection on the shared Agent whitelist', () => {
  const request = { ...envelope, type: 'run.start', workspaceId: 'workspace-model',
    mode: 'agent', taskInput: '填写费用申请', model: 'mimo-v2.6-pro-ultraspeed', thinking: false }
  expect(sdkToCoreMessageSchema.parse(request)).toMatchObject({ model: 'mimo-v2.6-pro-ultraspeed' })
  expect(sdkToCoreMessageSchema.safeParse({ ...request, model: 'mimo-v2.6' }).success).toBe(false)
})

it('requires a workspace for every run and accepts explicit run controls', () => {
  expect(() => sdkToCoreMessageSchema.parse({
    ...envelope,
    type: 'run.start',
    mode: 'agent',
    taskInput: 'Fill in the report',
    model: 'deepseek-v4-pro',
    thinking: true,
  })).toThrow()

  expect(runtimeMessageSchema.parse({
    ...envelope,
    type: 'task.pause',
    sessionId: 'session-1',
  })).toMatchObject({ type: 'task.pause' })
  expect(runtimeMessageSchema.parse({
    ...envelope,
    type: 'task.cancel',
    sessionId: 'session-1',
  })).toMatchObject({ type: 'task.cancel' })
  expect(coreToSdkMessageSchema.parse({
    ...envelope,
    type: 'task.status',
    sessionId: 'session-1',
    status: 'cancelled',
  })).toMatchObject({ type: 'task.status', status: 'cancelled' })
})

it('accepts a bounded human handoff only on task.resume', () => {
  expect(runtimeMessageSchema.parse({
    ...envelope,
    type: 'task.resume',
    sessionId: 'session-1',
    handoff: {
      entries: [{
        eventType: 'change',
        target: { name: '出发地', role: 'combobox' },
        finalState: '已选择 北京',
      }],
    },
  })).toMatchObject({
    type: 'task.resume',
    handoff: { entries: [{ target: { role: 'combobox' } }] },
  })

  expect(() => runtimeMessageSchema.parse({
    ...envelope,
    messageId: 'overlong-handoff',
    type: 'task.resume',
    sessionId: 'session-1',
    handoff: { entries: Array.from({ length: 21 }, () => ({ eventType: 'input', target: {} })) },
  })).toThrow()
})

it('accepts explicit Agent question and answer messages', () => {
  expect(coreToSdkMessageSchema.parse({
    ...envelope,
    type: 'user.question',
    sessionId: 'session-1',
    questionId: 'amounts',
    question: '请补充金额',
    options: [{ id: 'done', label: '我已填写' }],
    allowFreeText: true,
  })).toMatchObject({ type: 'user.question', questionId: 'amounts' })

  expect(sdkToCoreMessageSchema.parse({
    ...envelope,
    type: 'user.answer',
    sessionId: 'session-1',
    questionId: 'amounts',
    value: '高铁 268，餐饮 186',
    source: 'free_text',
  })).toMatchObject({ type: 'user.answer', source: 'free_text' })

  expect(sdkToCoreMessageSchema.parse({
    ...envelope,
    type: 'user.answer', sessionId: 'session-1', questionId: 'authorize-auth-1',
    value: '允许执行一次', source: 'option', optionId: 'authorize',
  })).toMatchObject({ type: 'user.answer', optionId: 'authorize' })
})

it('accepts an anchored question with business option metadata', () => {
  expect(coreToSdkMessageSchema.parse({
    ...envelope,
    messageId: 'question-anchor',
    type: 'user.question',
    sessionId: 'session-1',
    questionId: 'project',
    question: '这笔差旅费应归属哪个项目？',
    options: [{
      id: 'shanghai',
      label: '上海客户交流',
      description: '客户、城市和费用类型与最近 3 笔一致',
      recommended: true,
    }],
    allowFreeText: true,
    purpose: 'input',
    target: {
      documentId: 'document-1',
      observationId: 'observation-1',
      pageRevision: 2,
      elementId: 'project',
    },
  })).toMatchObject({
    type: 'user.question',
    options: [{
      id: 'shanghai',
      recommended: true,
      description: '客户、城市和费用类型与最近 3 笔一致',
    }],
    target: {
      elementId: 'project',
      pageRevision: 2,
    },
  })
})

it('rejects an invalid anchored question target', () => {
  expect(() => coreToSdkMessageSchema.parse({
    ...envelope,
    messageId: 'question-invalid-anchor',
    type: 'user.question',
    sessionId: 'session-1',
    questionId: 'project',
    question: '这笔差旅费应归属哪个项目？',
    options: [],
    allowFreeText: true,
    target: {
      documentId: 'document-1',
      observationId: 'observation-1',
      pageRevision: -1,
      elementId: 'project',
    },
  })).toThrow()
})

it('keeps a dispatched unconfirmed fallback as a succeeded action', () => {
  expect(pageActionResultSchema.parse({
    status: 'succeeded',
    message: 'Fallback click was dispatched',
    dispatch: 'sent',
    effect: 'not-observed',
    execution: { strategy: 'fallback', attempts: 2 },
    evidence: [{ kind: 'event-dispatched' }],
    observation: pageObservation,
  })).toMatchObject({
    status: 'succeeded',
    execution: { strategy: 'fallback', attempts: 2 },
  })
})

it('accepts absolute execution snapshots on activity while keeping legacy activity valid', () => {
  const activity = {
    ...envelope,
    type: 'activity.append',
    sessionId: 'session-1',
    activity: { id: 'activity-1', kind: 'progress', text: '正在执行', at: '2026-09-21T00:00:00.000Z' },
  }
  expect(coreToSdkMessageSchema.parse(activity)).toMatchObject({ activity: { text: '正在执行' } })
  expect(coreToSdkMessageSchema.parse({
    ...activity,
    activity: {
      ...activity.activity,
      execution: {
        sequence: 3, engine: 'llm_recover', jevCalls: 2, jevAccepted: 1, jevActions: 4,
        jevDispatched: 5, jevReadbacks: 4, jevFallbacks: 1,
        llmPlanCalls: 1, llmRecoverCalls: 1, llmVerifyCalls: 0,
        reasonCode: 'LOW_CONFIDENCE', reason: 'JEV 置信度不足，正在恢复',
      },
    },
  })).toMatchObject({ activity: { execution: {
    sequence: 3, engine: 'llm_recover', jevActions: 4, jevDispatched: 5, jevReadbacks: 4, jevFallbacks: 1,
  } } })
  expect(() => coreToSdkMessageSchema.parse({
    ...activity,
    activity: {
      ...activity.activity,
      execution: {
        sequence: 4, engine: 'jev', jevCalls: -1, jevAccepted: 0, jevActions: 0,
        llmPlanCalls: 0, llmRecoverCalls: 0, llmVerifyCalls: 0,
      },
    },
  })).toThrow()
})

it('accepts an authorization-required result and an authorized execute command', () => {
  expect(pageActionResultSchema.parse({
    status: 'authorization_required',
    message: '需要用户授权',
    dispatch: 'not-sent',
    effect: 'not-applicable',
    failure: { code: 'TRUSTED_ACTIVATION_REQUIRED' },
    authorization: {
      authorizationId: 'auth-1',
      target: { elementId: 'handle-1', accessibleName: '提交' },
      actionType: 'click',
      pageRevision: 3,
    },
    evidence: [{ kind: 'user-takeover' }],
    observation: pageObservation,
  })).toMatchObject({ status: 'authorization_required' })

  expect(coreToSdkMessageSchema.parse({
    ...envelope,
    type: 'tool.request',
    sessionId: 'session-1', pageId: 'page-1', requestId: 'request-auth', pageRevision: 3,
    payload: {
      command: {
        type: 'page.execute.authorized.request',
        payload: {
          action: { type: 'click', target: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 3, elementId: 'handle-1' } },
          authorizationId: 'auth-1',
        },
      },
    },
  })).toMatchObject({ type: 'tool.request' })

  expect(coreToSdkMessageSchema.parse({
    ...envelope,
    type: 'tool.request',
    sessionId: 'session-1', pageId: 'page-1', requestId: 'request-prepare', pageRevision: 3,
    payload: { command: {
      type: 'page.authorization.prepare.request',
      payload: { action: { type: 'click', target: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 3, elementId: 'handle-1' } } },
    } },
  })).toMatchObject({ payload: { command: { type: 'page.authorization.prepare.request' } } })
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

it('keeps bounded task amendments separate from question answers', () => {
  const message = { ...envelope, type: 'task.resume', sessionId: 'session-1', amendment: '  Change Amount to 25  ' }
  expect(sdkToCoreMessageSchema.parse(message)).toMatchObject({ amendment: 'Change Amount to 25' })
  for (const amendment of ['', '   ', 'x'.repeat(2001)])
    expect(() => sdkToCoreMessageSchema.parse({ ...message, amendment })).toThrow()
})

it.each(['jev', 'agent', 'scripted'])('accepts Aliyun for %s without accepting secrets from the browser', mode => {
  const request = { ...envelope, type: 'run.start', workspaceId: 'workspace-aliyun', mode,
    jevModel: 'decision-model-preview', gateEnabled: true,
    ...(mode === 'scripted' ? { runRef: 'run-1' } : { taskInput: '填写说明', model: 'deepseek-v4-flash', thinking: false }) }
  expect(sdkToCoreMessageSchema.parse(request)).toMatchObject({ jevModel: 'decision-model-preview' })
  expect(sdkToCoreMessageSchema.safeParse({ ...request, apiKey: 'browser-secret' }).success).toBe(false)
})
