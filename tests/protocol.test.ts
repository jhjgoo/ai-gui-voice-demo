import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import {
  agentEventSchema,
  pageActionBatchResultSchema,
  pageActionSchema,
  pageActionResultSchema,
  pageObservationSchema,
  pageObserveResultSchema,
  runOptionsSchema,
  toolMessageSchema,
} from '../src/shared/protocol.js'
import { formSessionSchema, runRequestSchema } from '../src/demo/maycur-form-session.js'

it('accepts scripted and agent execution options and rejects removed JEV mode', () => {
  for (const mode of ['scripted', 'agent']) {
    expect(runOptionsSchema.parse({ mode, model: 'deepseek-v4-flash', thinking: false }).mode).toBe(mode)
  }
  expect(runOptionsSchema.safeParse({ mode: 'jev', model: 'deepseek-v4-flash', thinking: false }).success).toBe(false)
})

it('keeps the Agent model whitelist explicit', () => {
  for (const model of ['deepseek-v4-pro', 'deepseek-v4-flash', 'glm-5.3-flashx', 'mimo-v2.6-pro-ultraspeed', 'qwen3.8-flash'] as const) {
    expect(runOptionsSchema.parse({ mode: 'agent', model, thinking: true })).toMatchObject({ model })
  }
  expect(runOptionsSchema.safeParse({ mode: 'agent', model: 'glm-5.3', thinking: true }).success).toBe(false)
})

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

it('preserves browser-local temporal facts on a page observation', () => {
  const parsed = pageObservationSchema.parse({
    ...observation,
    page: {
      ...observation.page,
      temporalContext: { localDate: '2026-09-01', timeZone: 'Asia/Shanghai' },
    },
  })

  expect(parsed.page.temporalContext).toEqual({ localDate: '2026-09-01', timeZone: 'Asia/Shanghai' })
})

it('accepts optional evidence-based interaction regions without adding actions', () => {
  const handle = {
    documentId: 'doc-1', observationId: 'obs-1', pageRevision: 2, elementId: 'day-1',
  }

  const parsed = pageObservationSchema.parse({
    ...observation,
    elements: [{
      handle,
      tagName: 'td',
      role: 'gridcell',
      accessibleName: '1',
      availableActions: ['click'],
    }],
    interactionRegions: [{
      id: 'r1',
      members: [handle],
      context: [{ role: 'heading', name: 'Month' }],
      evidence: { boundary: 'popover', focusWithin: true },
    }],
  })

  expect(parsed.interactionRegions).toEqual([{
    id: 'r1',
    members: [handle],
    context: [{ role: 'heading', name: 'Month' }],
    evidence: { boundary: 'popover', focusWithin: true },
  }])
  expect(() => pageObservationSchema.parse({
    ...observation,
    interactionRegions: [{
      id: 'r1',
      members: [{ ...handle, elementId: 'missing' }],
      context: [],
      evidence: { boundary: 'popover', focusWithin: true },
    }],
  })).toThrow()
})

it('requires an observation only for a successful batch', () => {
  const actionResult = pageActionResultSchema.parse({
    status: 'succeeded',
    message: 'Action completed',
    dispatch: 'sent',
    effect: 'satisfied',
    evidence: [{ kind: 'event-dispatched' }],
    observation,
  })

  expect(pageActionBatchResultSchema.safeParse({
    status: 'succeeded',
    results: [actionResult],
    observation: null,
  }).success).toBe(false)
  expect(pageActionBatchResultSchema.safeParse({
    status: 'failed',
    results: [{ status: 'uncertain', message: 'Batch interrupted', observation: null }],
    observation: null,
  }).success).toBe(true)
})

it('rejects stale, cross-document and ambiguous region references at the protocol boundary', () => {
  const handle = { documentId: 'doc-1', observationId: 'obs-1', pageRevision: 2, elementId: 'choice' }
  const region = {
    id: 'r1', members: [handle], context: [], evidence: { boundary: 'semantic' },
  }
  const current = {
    ...observation,
    elements: [{ handle, tagName: 'button', availableActions: ['click'] }],
  }
  expect(pageObservationSchema.safeParse({ ...current, interactionRegions: [region] }).success).toBe(true)
  for (const stale of [
    { ...handle, observationId: 'old' },
    { ...handle, pageRevision: 1 },
  ]) {
    expect(pageObservationSchema.safeParse({
      ...current, interactionRegions: [{ ...region, members: [stale] }],
    }).success).toBe(false)
    expect(pageObservationSchema.safeParse({
      ...current, interactionRegions: [{ ...region, evidence: { boundary: 'semantic', expandedOwner: stale } }],
    }).success).toBe(false)
  }
  expect(pageObservationSchema.safeParse({
    ...current, interactionRegions: [region, region],
  }).success).toBe(false)
  const frameHandle = { ...handle, documentId: 'frame-doc', elementId: 'frame-choice' }
  expect(pageObservationSchema.safeParse({
    ...current,
    elements: [...current.elements, { handle: frameHandle, tagName: 'button', availableActions: ['click'] }],
    interactionRegions: [{ ...region, members: [handle, frameHandle] }],
  }).success).toBe(false)
})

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

it('derives compatible available actions from closed affordance evidence', () => {
  const handle = {
    documentId: 'doc-1', observationId: 'obs-1', pageRevision: 2, elementId: 'target-1',
  }
  const affordances = [
    { action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] },
    { action: 'pressKey', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] },
    { action: 'click', source: 'inferred', evidence: [{ kind: 'named-local-boundary' }] },
  ]

  const parsed = pageObservationSchema.parse({
    ...observation,
    elements: [{ handle, tagName: 'div', accessibleName: 'Open', affordances }],
  })

  expect(parsed.elements[0]).toMatchObject({
    affordances,
    availableActions: ['click', 'pressKey'],
  })
  expect(() => pageObservationSchema.parse({
    ...observation,
    elements: [{
      handle, tagName: 'div', accessibleName: 'Open',
      affordances: [{ action: 'click', source: 'inferred', evidence: [{ kind: 'business-token' }] }],
    }],
  })).toThrow()
})

it('parses explicit unsupported DOM boundaries without fabricating affordances', () => {
  const handle = {
    documentId: 'doc-1', observationId: 'obs-1', pageRevision: 2, elementId: 'frame-1',
  }
  const parsed = pageObservationSchema.parse({
    ...observation,
    elements: [{
      handle,
      tagName: 'iframe',
      role: 'iframe',
      accessibleName: 'External content',
      unsupportedBoundary: { code: 'CROSS_ORIGIN_FRAME' },
      affordances: [],
    }],
  })

  expect(parsed.elements[0]).toMatchObject({
    unsupportedBoundary: { code: 'CROSS_ORIGIN_FRAME' },
    affordances: [],
    availableActions: [],
  })
})

it('accepts only the supported pressKey keys', () => {
  const target = {
    documentId: 'doc-1', observationId: 'obs-1', pageRevision: 2, elementId: 'target-1',
  }
  for (const key of ['Enter', 'Space', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as const) {
    expect(pageActionSchema.parse({ type: 'pressKey', target, key })).toMatchObject({ type: 'pressKey', key })
  }
  expect(pageActionSchema.parse({ type: 'pressKey', key: 'Escape' })).toMatchObject({ type: 'pressKey', key: 'Escape' })
  expect(() => pageActionSchema.parse({ type: 'pressKey', target, key: 'A' })).toThrow()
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

it('rejects unknown keys in click actions and their targets', () => {
  const message = {
    protocolVersion: 1,
    sessionId: 's-1',
    requestId: 'r-1',
    type: 'page.execute.request',
    payload: {
      action: {
        type: 'click',
        target: {
          documentId: 'doc-1',
          observationId: 'obs-1',
          pageRevision: 2,
          elementId: 'e-3',
        },
      },
    },
  }

  expect(() => toolMessageSchema.parse({
    ...message,
    payload: { action: { ...message.payload.action, extra: true } },
  })).toThrow()
  expect(() => toolMessageSchema.parse({
    ...message,
    payload: {
      action: {
        ...message.payload.action,
        target: { ...message.payload.action.target, extra: true },
      },
    },
  })).toThrow()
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

it('requires explicit mechanical outcome facts for known action outcomes', () => {
  for (const status of ['succeeded', 'stale', 'blocked', 'unsupported'] as const) {
    expect(() =>
      pageActionResultSchema.parse({
        status,
        message: status,
        observation,
      }),
    ).toThrow()
  }

  expect(pageActionResultSchema.parse({
    status: 'succeeded', message: 'sent', dispatch: 'sent', effect: 'not-observed',
    evidence: [{ kind: 'event-dispatched' }], observation,
  })).toMatchObject({ status: 'succeeded', dispatch: 'sent', effect: 'not-observed' })
  expect(pageActionResultSchema.parse({
    status: 'unsupported', message: 'closed shadow root', dispatch: 'not-sent', effect: 'not-applicable',
    evidence: [{ kind: 'unsupported-boundary' }], observation,
  })).toMatchObject({ status: 'unsupported', dispatch: 'not-sent' })

  expect(
    pageActionResultSchema.parse({
      status: 'uncertain',
      message: 'write may have reached the page',
      observation: null,
    }),
  ).toMatchObject({ status: 'uncertain', observation: null })
})

it('accepts rejected action results with every allowlisted failure code', () => {
  for (const code of [
    'OPTION_NOT_AVAILABLE',
    'ELEMENT_NOT_INTERACTABLE',
    'ELEMENT_TYPE_MISMATCH',
    'VALUE_NOT_APPLIED',
    'SCROLL_NOT_MOVED',
    'FOCUS_NOT_APPLIED',
  ] as const) {
    expect(pageActionResultSchema.parse({
      status: 'rejected',
      message: 'The requested action was rejected',
      failure: { code },
      dispatch: 'not-sent',
      effect: 'not-applicable',
      evidence: [{ kind: 'preflight-rejected' }],
      observation,
    })).toMatchObject({
      status: 'rejected',
      failure: { code },
    })
  }
})

it('rejects action results with an unknown failure code', () => {
  expect(() => pageActionResultSchema.parse({
    status: 'rejected',
    message: 'The requested option is unavailable',
    failure: { code: 'UNKNOWN' },
    dispatch: 'not-sent', effect: 'not-applicable', evidence: [{ kind: 'preflight-rejected' }],
    observation,
  })).toThrow()
})

it('rejects the removed surface expected effect and effect-only failure code', () => {
  const handle = {
    documentId: 'doc-1', observationId: 'obs-1', pageRevision: 2, elementId: 'target-1',
  }

  expect(() => pageActionSchema.parse({
    type: 'click', target: handle,
    expectedEffect: { kind: 'surface', changed: true },
  })).toThrow()

  expect(() => pageActionResultSchema.parse({
    status: 'rejected', message: 'Effect was not observed',
    failure: { code: 'EFFECT_NOT_OBSERVED' }, dispatch: 'not-sent', effect: 'not-applicable',
    evidence: [{ kind: 'preflight-rejected' }], observation,
  })).toThrow()

  expect(pageActionResultSchema.parse({
    status: 'succeeded', message: 'Action completed', dispatch: 'sent', observation,
    effect: 'not-observed', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 'succeeded', effect: 'not-observed' })
})

it('parses generic selectable elements and their accessibility state', () => {
  const value = pageObservationSchema.parse({
    ...observation,
    elements: [{
      handle: {
        documentId: 'doc-1',
        observationId: 'obs-1',
        pageRevision: 2,
        elementId: 'expense-type',
      },
      tagName: 'button',
      role: 'combobox',
      accessibleName: 'Expense type',
      value: 'travel',
      state: { required: true, expanded: false },
      availableActions: ['click', 'focus'],
      choices: [
        { text: 'Travel', value: 'travel', disabled: false },
        { text: 'Entertainment', value: 'entertainment', disabled: true },
      ],
    }],
  })

  expect(value.elements[0]).toMatchObject({
    accessibleName: 'Expense type',
    affordances: [
      { action: 'click', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
      { action: 'focus', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
    ],
    state: { required: true, expanded: false },
    choices: [
      { text: 'Travel', value: 'travel', disabled: false },
      { text: 'Entertainment', value: 'entertainment', disabled: true },
    ],
  })
})

it('parses DOM-derived node relations, actions, and scroll facts', () => {
  const handle = {
    documentId: 'doc-1', observationId: 'obs-1', pageRevision: 2, elementId: 'listbox-1',
  }
  const value = pageObservationSchema.parse({
    ...observation,
    elements: [{
      handle,
      tagName: 'div',
      role: 'listbox',
      accessibleName: 'Available choices',
      availableActions: ['click', 'scroll', 'focus'],
      scroll: { x: false, y: true, atStart: true, atEnd: false },
    }, {
      handle: { ...handle, elementId: 'option-1' },
      tagName: 'div',
      role: 'option',
      parentHandle: handle,
      relation: 'contains',
      accessibleName: 'First option',
      availableActions: ['click', 'focus'],
    }],
  })

  expect(value.elements[1]).toMatchObject({
    parentHandle: handle,
    relation: 'contains',
    availableActions: ['click', 'focus'],
  })
})

it('parses a child-document handle related to its iframe host', () => {
  const frame = {
    documentId: 'doc-1', observationId: 'obs-1', pageRevision: 2, elementId: 'frame-1',
  }
  const child = { ...frame, documentId: 'doc-1:frame-1', elementId: 'child-1' }

  const value = pageObservationSchema.parse({
    ...observation,
    elements: [
      { handle: frame, tagName: 'iframe', accessibleName: 'Embedded content', availableActions: [] },
      {
        handle: child, tagName: 'button', accessibleName: 'Frame action', availableActions: ['click'],
        parentHandle: frame, relation: 'frame',
      },
    ],
  })

  expect(value.elements[1]).toMatchObject({ parentHandle: frame, relation: 'frame' })
})

it('parses focus and target-aware scroll with generic expected effects', () => {
  const handle = {
    documentId: 'doc-1', observationId: 'obs-1', pageRevision: 2, elementId: 'target-1',
  }

  expect(pageActionSchema.parse({
    type: 'focus', target: handle,
    expectedEffect: { kind: 'state', target: handle, key: 'expanded', equals: true },
  })).toMatchObject({ type: 'focus', expectedEffect: { kind: 'state' } })
  expect(pageActionSchema.parse({
    type: 'scroll', target: handle, direction: 'right', amount: 80,
    expectedEffect: { kind: 'scroll', target: handle, moved: 'x' },
  })).toMatchObject({ type: 'scroll', direction: 'right' })
  expect(() => pageActionSchema.parse({
    type: 'click', target: handle,
    expectedEffect: { kind: 'state', target: handle, key: 'fieldCode', equals: true },
  })).toThrow()
})

it('requires every observed element to carry its DOM tag and available actions', () => {
  const handle = {
    documentId: 'doc-1', observationId: 'obs-1', pageRevision: 2, elementId: 'target-1',
  }

  expect(() => pageObservationSchema.parse({
    ...observation,
    elements: [{ handle, tagName: 'input' }],
  })).toThrow()
  expect(() => pageObservationSchema.parse({
    ...observation,
    elements: [{ handle, availableActions: ['input'] }],
  })).toThrow()
})

it('rejects legacy field bindings and validation field codes', () => {
  expect(() => pageObservationSchema.parse({
    ...observation,
    elements: [{
      handle: {
        documentId: 'doc-1',
        observationId: 'obs-1',
        pageRevision: 2,
        elementId: 'expense-type',
      },
      fieldBinding: { fieldCode: 'expense_type', lastWriter: 'ai' },
    }],
  })).toThrow()

  expect(() => pageObservationSchema.parse({
    ...observation,
    validationErrors: [{ fieldCode: 'expense_type', message: 'Required' }],
  })).toThrow()
})

it('rejects legacy element names and states', () => {
  const handle = {
    documentId: 'doc-1',
    observationId: 'obs-1',
    pageRevision: 2,
    elementId: 'expense-type',
  }

  expect(() => pageObservationSchema.parse({
    ...observation,
    elements: [{ handle, name: 'Expense type' }],
  })).toThrow()
  expect(() => pageObservationSchema.parse({
    ...observation,
    elements: [{ handle, states: ['required'] }],
  })).toThrow()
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

it('accepts allowlisted per-run execution and model options', () => {
  const fixtureUrl = new URL('../fixtures/form-session.json', import.meta.url)
  const session = JSON.parse(readFileSync(fixtureUrl, 'utf8'))

  expect(runOptionsSchema.parse({
    mode: 'scripted',
    model: 'deepseek-v4-flash',
    thinking: false,
  })).toEqual({
    mode: 'scripted',
    model: 'deepseek-v4-flash',
    thinking: false,
  })
  expect(runRequestSchema.parse({
    session,
    options: { mode: 'scripted', model: 'deepseek-v4-flash', thinking: false },
  })).toMatchObject({
    options: { mode: 'scripted', model: 'deepseek-v4-flash', thinking: false },
  })
})

it('rejects unallowlisted per-run model options', () => {
  expect(() => runOptionsSchema.parse({
    mode: 'scripted',
    model: 'arbitrary-model',
    thinking: false,
  })).toThrow()
})

it('rejects unallowlisted per-run execution modes', () => {
  expect(() => runOptionsSchema.parse({
    mode: 'browser-rpa',
    model: 'deepseek-v4-flash',
    thinking: false,
  })).toThrow()
})

it('rejects unknown fields in per-run options and requests', () => {
  const fixtureUrl = new URL('../fixtures/form-session.json', import.meta.url)
  const session = JSON.parse(readFileSync(fixtureUrl, 'utf8'))
  const options = {
    mode: 'scripted',
    model: 'deepseek-v4-flash',
    thinking: false,
  }

  expect(() => runOptionsSchema.parse({ ...options, extra: true })).toThrow()
  expect(() => runRequestSchema.parse({ session, options, extra: true })).toThrow()
})
