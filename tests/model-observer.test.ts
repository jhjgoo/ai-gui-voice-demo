import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HumanMessage } from '@langchain/core/messages'
import { afterEach, expect, it, vi } from 'vitest'
import { ModelObserver, jevObservationPurpose } from '../src/server/model-observer.js'
import * as modelObserverApi from '../src/server/model-observer.js'
import { jevBudget } from '../src/server/jev-context.js'
import { malformedDecisionTraceFixture } from './fixtures/agent-malformed-decision-trace.js'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

it.each(['n0', 'e12', 's0', 'private-supplier'])('preserves fixed Jev budget byte distributions and only internal node IDs in summary mode (%s)', async (nodeId) => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const directory = mkdtempSync(join(tmpdir(), 'maycur-observer-budget-'))
  const filePath = join(directory, 'model.jsonl')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'budget-summary', model: 'jev', capturePrompts: false, filePath, fetch })
  const nodes = [{ id: nodeId, label: 'private-supplier', value: 'private-value', authorization: false, 'private-field': 'private-value' }]
  const budget = jevBudget('request', {
    elements: nodes, nodes, state: { task: 'private-task' }, questions: { supplier: {} }, 'private-field': 'private-value',
  }, 12, 2, nodes)
  observer.recordEvent({ event: 'jev.budget', input: { budget }, output: budget })
  await observer.flush()
  const attributes = attributesOf(spansFrom(fetch).find(span => span.name === 'jev.budget'))
  const summarized = JSON.parse(attributes['langfuse.observation.output']!)
  expect(summarized).toMatchObject({
    stage: 'request', limitKind: 'bytes', actual: budget.actual, limit: budget.limit,
    fieldBytes: { elements: budget.fieldBytes.elements, nodes: budget.fieldBytes.nodes, state: budget.fieldBytes.state, questions: budget.fieldBytes.questions },
    nodeFieldBytes: { id: budget.nodeFieldBytes.id, label: budget.nodeFieldBytes.label, value: budget.nodeFieldBytes.value, authorization: budget.nodeFieldBytes.authorization },
    maxNodeBytes: budget.maxNodeBytes,
  })
  expect(JSON.parse(attributes['langfuse.observation.input']!).budget).toMatchObject({ fieldBytes: summarized.fieldBytes, nodeFieldBytes: summarized.nodeFieldBytes })
  if (/^[nes]\d+$/.test(nodeId)) expect(summarized.maxNodeId).toBe(nodeId)
  else expect(summarized).not.toHaveProperty('maxNodeId')
  expect(summarized.fieldBytes).not.toHaveProperty('private-field')
  expect(summarized.nodeFieldBytes).not.toHaveProperty('private-field')
  expect(fetch.mock.calls.map(([, init]) => String(init?.body)).join('\n')).not.toContain('private-')
  expect(readFileSync(filePath, 'utf8')).not.toContain('private-')
  rmSync(directory, { recursive: true, force: true })
})

const spansFrom = (fetch: ReturnType<typeof vi.fn>) => fetch.mock.calls.flatMap(([, init]) =>
  JSON.parse(String(init?.body)).resourceSpans[0].scopeSpans[0].spans)
const attributesOf = (span: { attributes: Array<{ key: string; value: { stringValue: string } }> }): Record<string, string> =>
  Object.fromEntries(span.attributes.map(({ key, value }) => [key, value.stringValue]))

it('correlates failed MiMo decisions and repairs with distinct local calls and remote spans', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'mimo-failure', sessionId: 'session-mimo', model: 'mimo-v2.6-pro-ultraspeed', filePath: false, capturePrompts: true, fetch })
  for (const [index, stage] of ['wire_schema', 'missing_tool_call'].entries()) {
    observer.record({ callIndex: index + 1, model: 'mimo-v2.6-pro-ultraspeed', purpose: 'agent',
      startedAt: new Date(0).toISOString(), endedAt: new Date(100).toISOString(), durationMs: 100,
      inputBytes: 1, outputBytes: 1, toolCalls: [], failure: stage, formatRepairAttempt: index,
      input: { request: index }, output: { response: index }, inputTokens: 10, outputTokens: 5 })
  }
  await observer.flush()
  const generations = spansFrom(fetch).filter(span => span.name === 'llm.agent')
  expect(new Set(generations.map(span => span.spanId)).size).toBe(2)
  generations.forEach((span, index) => {
    const attrs = attributesOf(span)
    expect(JSON.parse(attrs['langfuse.observation.metadata']!)).toMatchObject({ localTraceId: 'mimo-failure', callIndex: index + 1, formatRepairAttempt: index })
    expect(JSON.parse(attrs['langfuse.observation.input']!)).toEqual({ request: index })
    expect(JSON.parse(attrs['langfuse.observation.output']!)).toEqual({ response: index })
    expect(attrs['gen_ai.request.model']).toBe('mimo-v2.6-pro-ultraspeed')
    expect(span.status.code).toBe(2)
  })
})

it('publishes Agent projection metrics without page or prompt content by default', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'agent-projection', sessionId: 'session-agent', model: 'deepseek-v4-flash', filePath: false, fetch })
  observer.record({
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent',
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 5_000, outputBytes: 1, toolCalls: [], episodeId: 'episode', decisionId: 'decision',
    inputTokens: 1_250, outputTokens: 3, totalTokens: 1_253, pageRevision: 7,
    projectionVariant: 'baseline', projectionEstimatedBytes: 5_000,
    projectionHistoryTransactionCount: 3, projectionHistoryDigestCount: 0,
    projectionOmissionReasons: ['history_budget', 'page_scope'],
  })
  await observer.flush()
  const attributes = attributesOf(spansFrom(fetch).find(span => span.name === 'llm.agent'))
  expect(JSON.parse(attributes['langfuse.observation.metadata']!)).toMatchObject({
    episodeId: 'episode', decisionId: 'decision', projectionVariant: 'baseline',
    projectionEstimatedBytes: 5_000, projectionHistoryTransactionCount: 3,
    projectionHistoryDigestCount: 0, projectionOmissionReasons: ['history_budget', 'page_scope'],
  })
  expect(JSON.parse(attributes['langfuse.observation.usage_details']!)).toEqual({ input: 1_250, output: 3, total: 1_253 })
  expect(JSON.parse(attributes['langfuse.observation.input']!)).toEqual({ messageCount: 0 })
})

it('streams children without a root, then finishes the run exactly once with its full lifetime and IO', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-09-21T00:00:00Z'))
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'lifecycle', taskId: 'task', sessionId: 'session', model: 'jev', filePath: false, capturePrompts: true, fetch })
  vi.setSystemTime(new Date('2026-09-21T00:00:01Z'))
  observer.recordEvent({ event: 'jev.route', details: { localCount: 3 } })
  await Promise.resolve()
  expect(spansFrom(fetch).map(span => span.name)).toEqual(['jev.route'])
  vi.setSystemTime(new Date('2026-09-21T00:00:05Z'))
  observer.finish({ input: { task: 'Fill the synthetic form' }, output: { outcome: 'completed', execution: { jevCallCount: 1 } } })
  observer.finish({ input: { task: 'must not overwrite' } })
  await observer.flush()
  await observer.flush()
  const spans = spansFrom(fetch)
  const roots = spans.filter(span => span.name === 'maycur-agent-run')
  expect(roots).toHaveLength(1)
  expect(roots[0]).toMatchObject({
    startTimeUnixNano: String(Date.parse('2026-09-21T00:00:00Z') * 1_000_000),
    endTimeUnixNano: String(Date.parse('2026-09-21T00:00:05Z') * 1_000_000),
  })
  expect(spans[0].parentSpanId).toBe(roots[0].spanId)
  const attributes = attributesOf(roots[0])
  expect(JSON.parse(attributes['langfuse.observation.input']!)).toMatchObject({ task: 'Fill the synthetic form' })
  expect(JSON.parse(attributes['langfuse.observation.output']!)).toMatchObject({ outcome: 'completed', execution: { jevCallCount: 1 } })
  expect(attributes['langfuse.session.id']).toBe('session')
})

it('flush finalizes an empty run once with an explicit unavailable summary instead of invented IO', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'empty', model: 'jev', filePath: false, fetch })
  await observer.flush()
  await observer.flush()
  const spans = spansFrom(fetch)
  expect(spans).toHaveLength(1)
  const attributes = attributesOf(spans[0])
  expect(JSON.parse(attributes['langfuse.observation.input']!)).toMatchObject({ captureMode: 'summary', contentAvailable: false })
  expect(JSON.parse(attributes['langfuse.observation.output']!)).toMatchObject({ captureMode: 'summary', contentAvailable: false })
})

it.each([false, true])('publishes readable projection/route IO and protects local and remote business content (capture=%s)', async (capturePrompts) => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const directory = mkdtempSync(join(tmpdir(), 'maycur-observer-privacy-'))
  const filePath = join(directory, 'model.jsonl')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'privacy', model: 'jev', filePath, capturePrompts, fetch })
  observer.recordEvent({
    event: 'jev.route', reasonCode: 'SCOPE_TOO_LARGE',
    details: { stage: 'projection', actual: 250, limit: 180, providerCalled: false },
    input: { task: 'confidential supplier', candidateCount: 250, authorization: 'Bearer forbidden-key', 'confidential supplier': { candidateCount: 10 } },
    output: { nextEngine: 'llm', providerCalled: false, reasonCode: 'SCOPE_TOO_LARGE', label: 'confidential supplier' },
  })
  observer.finish({ input: { task: 'confidential supplier', apiKey: 'forbidden-key' }, output: { outcome: 'completed', execution: { jevCallCount: 0 } } })
  await observer.flush()
  const wire = fetch.mock.calls.map(([, init]) => String(init?.body)).join('\n')
  const local = readFileSync(filePath, 'utf8')
  expect(wire).not.toContain('forbidden-key')
  expect(local).not.toContain('forbidden-key')
  expect(wire.includes('confidential supplier')).toBe(capturePrompts)
  expect(local.includes('confidential supplier')).toBe(capturePrompts)
  const attributes = attributesOf(spansFrom(fetch).find(span => span.name === 'jev.route'))
  expect(JSON.parse(attributes['langfuse.observation.input']!)).toMatchObject({ candidateCount: 250 })
  expect(JSON.parse(attributes['langfuse.observation.output']!)).toMatchObject({ providerCalled: false, nextEngine: 'llm', reasonCode: 'SCOPE_TOO_LARGE' })
  expect(attributes['langfuse.observation.level']).toBe('WARNING')
  expect(attributes['langfuse.observation.status_message']).toContain('SCOPE_TOO_LARGE')
  if (!capturePrompts) {
    expect(JSON.parse(attributes['langfuse.observation.input']!).captureMode).toBe('summary')
    expect(JSON.parse(attributesOf(spansFrom(fetch).find(span => span.name === 'maycur-agent-run'))['langfuse.observation.output']!))
      .toMatchObject({ captureMode: 'summary', outcome: 'completed', execution: { jevCallCount: 0 } })
  }
  rmSync(directory, { recursive: true, force: true })
})

it('keeps safe per-question JEV selection evidence in summary mode without business text', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'selection-summary', model: 'jev', filePath: false, capturePrompts: false, fetch })
  observer.recordEvent({
    event: 'jev.selection',
    output: {
      disposition: 'pending_compiler_validation',
      selections: [{
        questionId: 'slot_name', operationId: 'name', choice: 'c0', status: 'adopted',
        reasonCode: 'ACCEPTED', decisionClass: 'field_target', projectionStage: 'current_state',
        probability: .93, runnerUpProbability: .04, margin: .89, threshold: .8, requiredMargin: .2,
        probabilities: { c0: .93, c1: .04, no_match: .03 },
        reason: 'Secret supplier 987', expectedValue: 'Secret supplier 987', target: { label: 'Secret supplier 987' },
      }],
    },
  })
  await observer.flush()
  const attributes = attributesOf(spansFrom(fetch).find(span => span.name === 'jev.selection'))
  const output = JSON.parse(attributes['langfuse.observation.output']!)
  expect(output).toMatchObject({
    captureMode: 'summary', disposition: 'pending_compiler_validation',
    selections: [{
      questionId: 'slot_name', operationId: 'name', choice: 'c0', status: 'adopted',
      reasonCode: 'ACCEPTED', decisionClass: 'field_target', projectionStage: 'current_state',
      probability: .93, runnerUpProbability: .04, margin: .89, threshold: .8, requiredMargin: .2,
      probabilities: { c0: .93, c1: .04, no_match: .03 },
    }],
  })
  expect(JSON.stringify(output)).not.toContain('Secret supplier 987')
})

it.each(['failed', 'waiting_user', 'stopped'])('uses the actual terminal outcome %s for root status', async (outcome) => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: `terminal-${outcome}`, model: 'jev', filePath: false, fetch })
  observer.finish({ output: { outcome } })
  await observer.flush()
  expect(spansFrom(fetch)[0].status.code).toBe(outcome === 'failed' ? 2 : 1)
})

it('preserves captured Jev request/response JSON and unknown usage without inventing zero token counts', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'jev-real-io', model: 'jev', filePath: false, capturePrompts: true, fetch })
  const input = { state: { candidates: [{ id: 'c1', label: 'Synthetic supplier' }] }, questions: [{ key: 'supplier' }] }
  const output = { answers: { supplier: { choice: 'c1', probabilities: [0.98, 0.02] } } }
  observer.record({
    callIndex: 1, model: 'jev', purpose: 'jev',
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 100, outputBytes: 50, toolCalls: [], input, output,
    episodeId: 'episode', decisionId: 'decision', requestId: 'request',
    taskRevision: 3, goalId: 'g-create', valueRevisions: { amount: 2 },
    evidenceId: 'evidence-1', projectionCoverage: { shownCount: 12, totalCount: 30, omittedCount: 18 },
  })
  await observer.flush()
  const attributes = attributesOf(spansFrom(fetch).find(span => span.name === 'jev.decide'))
  expect(JSON.parse(attributes['langfuse.observation.input']!)).toEqual(input)
  expect(JSON.parse(attributes['langfuse.observation.output']!)).toEqual(output)
  expect(attributes).not.toHaveProperty('langfuse.observation.usage_details')
  expect(JSON.parse(attributes['langfuse.observation.metadata']!)).toMatchObject({
    episodeId: 'episode', decisionId: 'decision', requestId: 'request',
    taskRevision: 3, goalId: 'g-create', valueRevisions: { amount: 2 }, evidenceId: 'evidence-1',
    projectionCoverage: { shownCount: 12, totalCount: 30, omittedCount: 18 },
  })
})

it('publishes one named JEV gate generation with its decision input and output', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'jev-gate-io', model: 'jev', filePath: false, capturePrompts: true, fetch })
  const input = { state: { actionType: 'input', target: 'field' }, questions: { action_gate: { type: 'choice' } } }
  const output = { answers: { action_gate: { choice: 'execute', confidence: .95 } } }
  observer.record({
    model: 'jev', purpose: 'jev_gate', startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(),
    durationMs: 1, inputBytes: 50, outputBytes: 20, toolCalls: [], input, output,
  })
  await observer.flush()
  const generations = spansFrom(fetch).filter(span => span.name === 'jev.gate')
  expect(generations).toHaveLength(1)
  expect(JSON.parse(attributesOf(generations[0])['langfuse.observation.input']!)).toEqual(input)
  expect(JSON.parse(attributesOf(generations[0])['langfuse.observation.output']!)).toEqual(output)
})

it('separates gate, goal-status and action JEV calls by their question contracts', () => {
  expect(jevObservationPurpose({ action_gate: {} })).toBe('jev_gate')
  expect(jevObservationPurpose({ repeat_judgment: {}, risk_judgment: {} })).toBe('jev_gate')
  expect(jevObservationPurpose({ goal_state: {} })).toBe('jev_dispatch_status')
  expect(jevObservationPurpose({ readback_matches_goal: {} })).toBe('jev_dispatch_status')
  expect(jevObservationPurpose({ feasible_c0: {}, feasible_c1: {} })).toBe('jev_dispatch_action')
  expect(jevObservationPurpose({ operation_capability: {} })).toBe('jev_dispatch_action')
  expect(jevObservationPurpose({ target_click: {} })).toBe('jev_dispatch_action')
  expect(jevObservationPurpose({ next_action: {} })).toBe('jev_dispatch_action')
  expect(jevObservationPurpose({ legacy_slot: {} })).toBe('jev')
  const questionKind = (modelObserverApi as unknown as { jevObservationQuestionKind: (questions: Record<string, unknown>) => string }).jevObservationQuestionKind
  expect(questionKind({ action_gate: {} })).toBe('gate')
  expect(questionKind({ goal_state: {} })).toBe('completion')
  expect(questionKind({ next_action: {}, candidate_feasible: {} })).toBe('dispatch')
  expect(questionKind({ scope: {} })).toBe('region')
  expect(questionKind({ slot_department: {} })).toBe('binding')
})

it.each(['satisfied', 'unsatisfied', 'constraint_0_satisfied', 'constraint_12_unsatisfied'])('keeps split result proposition %s observable as a result check', (key) => {
  const questions = { [key]: { type: 'noul', condition: 'the original proposition' } }
  expect(jevObservationPurpose(questions)).toBe('jev_result_check')
  expect(modelObserverApi.jevObservationQuestionKind(questions)).toBe('completion')
})

it('does not reclassify unrelated or Gate questions as split result propositions', () => {
  for (const key of ['constraint_satisfied', 'constraint_x_unsatisfied', 'constraint_0_satisfied_extra']) {
    expect(jevObservationPurpose({ [key]: {} })).toBe('jev')
    expect(modelObserverApi.jevObservationQuestionKind({ [key]: {} })).toBe('binding')
  }
  expect(modelObserverApi.jevObservationQuestionKind({ risk_judgment: { type: 'noul' } })).toBe('gate')
})

it('keeps JEV lifecycle diagnostics locally but shows one generation node remotely', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const directory = mkdtempSync(join(tmpdir(), 'maycur-observer-lifecycle-'))
  const filePath = join(directory, 'model.jsonl')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'jev-lifecycle', model: 'jev', filePath, capturePrompts: true, fetch })
  observer.recordEvent({ event: 'jev.decide.started', decisionId: 'd1', details: { providerCalled: true } })
  observer.record({ callIndex: 1, model: 'jev', purpose: 'jev', startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1, inputBytes: 1, outputBytes: 1, toolCalls: [], input: { question: 'q' }, output: { answer: 'a' }, decisionId: 'd1' })
  observer.recordEvent({ event: 'jev.decide.completed', decisionId: 'd1', details: { acceptedCount: 1 } })
  await observer.flush()
  expect(readFileSync(filePath, 'utf8')).toContain('jev.decide.started')
  expect(readFileSync(filePath, 'utf8')).toContain('jev.decide.completed')
  expect(spansFrom(fetch).filter(span => span.name.startsWith('jev.decide')).map(span => span.name)).toEqual(['jev.decide'])
  rmSync(directory, { recursive: true, force: true })
})

it('serializes one completed generation per JEV request id with question and projection metadata', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'jev-request-once', model: 'jev', filePath: false, capturePrompts: true, fetch })
  const projection = { questionKind: 'dispatch' as const, observationId: 'o7', included: { elements: 2, candidates: 2, values: 1 }, omitted: [{ region: 'page.background', reason: 'irrelevant' as const, expandable: true }], inputBytes: 320 }
  const record = {
    callIndex: 7, model: 'jev', purpose: 'jev_dispatch_action' as const,
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 320, outputBytes: 80, toolCalls: [], requestId: 'request-7',
    questionKind: 'dispatch' as const, projectionSummary: projection,
    details: { questionKind: 'dispatch', projection },
    input: { goal: { id: 'g1' }, questions: [{ id: 'next_action' }], projection },
    output: { selection: 'c1', probability: .61, margin: .03, disposition: 'rejected', reasonCode: 'LOW_CONFIDENCE' },
  }
  observer.record(record)
  observer.record(record)
  await observer.flush()

  const generations = spansFrom(fetch).filter(span => span.name === 'jev.dispatch.action')
  expect(generations).toHaveLength(1)
  expect(generations[0]).toMatchObject({
    startTimeUnixNano: String(Date.parse(record.startedAt) * 1_000_000),
    endTimeUnixNano: String(Date.parse(record.endedAt) * 1_000_000),
  })
  expect(JSON.parse(attributesOf(generations[0])['langfuse.observation.metadata']!)).toMatchObject({
    requestId: 'request-7', questionKind: 'dispatch', projectionSummary: projection,
    details: { questionKind: 'dispatch', projection },
  })
})

it('merges execution lifecycle events into one compact tool node', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'execution-merge', model: 'jev', filePath: false, capturePrompts: true, fetch })
  observer.recordEvent({ event: 'execution.adopted', decisionId: 'd1', details: { proposedActionCount: 2, adoptedActionCount: 1, source: 'jev' } })
  observer.recordEvent({ event: 'execution.result', decisionId: 'd1', reasonCode: 'APPLIED', details: { status: 'succeeded', executedActionCount: 1, privatePayload: 'omit-me' } })
  observer.recordEvent({ event: 'execution.readback', decisionId: 'd1', details: { confirmedActionCount: 1 } })
  await observer.flush()
  const executions = spansFrom(fetch).filter(span => span.name === 'execution')
  expect(executions).toHaveLength(1)
  expect(executions.every(span => attributesOf(span)['langfuse.observation.type'] === 'tool')).toBe(true)
  expect(fetch.mock.calls.map(([, init]) => String(init?.body)).join('\n')).not.toContain('privatePayload')
})

it('flushes one pending execution node when no later semantic readback arrives', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'execution-pending', model: 'jev', filePath: false, fetch })
  observer.recordEvent({ event: 'execution.adopted', decisionId: 'd1', details: { source: 'jev', attempted: 1 } })
  observer.recordEvent({ event: 'execution.result', decisionId: 'd1', details: { status: 'succeeded', sent: 1, confirmed: 0, businessReadback: 'pending' } })
  await observer.flush()

  const executions = spansFrom(fetch).filter(span => span.name === 'execution')
  expect(executions).toHaveLength(1)
  expect(JSON.parse(attributesOf(executions[0])['langfuse.observation.output']!)).toMatchObject({
    stage: 'result', status: 'succeeded', sent: 1, confirmed: 0,
  })
})

it.each([
  ['LOW_CONFIDENCE', 'confidence'],
  ['SCOPE_TOO_LARGE', 'budget'],
  ['accepted', undefined],
])('uses readable warnings for rejected decisions without flagging successful routing (%s)', async (reasonCode, explanation) => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'warning', model: 'jev', filePath: false, fetch })
  observer.recordEvent({ event: 'jev.route', reasonCode })
  await observer.flush()
  const attributes = attributesOf(spansFrom(fetch).find(span => span.name === 'jev.route'))
  if (explanation) {
    expect(attributes['langfuse.observation.level']).toBe('WARNING')
    expect(attributes['langfuse.observation.status_message']).toContain(explanation)
  } else expect(attributes).not.toHaveProperty('langfuse.observation.level')
})

it('persists a model call summary and sends optional Langfuse generation data', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'maycur-model-observer-'))
  const filePath = join(directory, 'model.jsonl')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({
    traceId: 'trace-1', model: 'deepseek-v4-flash', filePath, capturePrompts: true, fetch,
  })
  const messages = [new HumanMessage('observe the page')]
  observer.record({
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent',
    startedAt: new Date(0).toISOString(), endedAt: new Date(100).toISOString(), durationMs: 100,
    inputBytes: 20, outputBytes: 30,
    toolCalls: [{ id: 'call-1', name: 'observe_page', args: {} }],
    decisionParseStatus: 'succeeded', formatRepairAttempt: 0, stepIndex: 1,
    input: observer.input(messages), output: { tool_calls: [{ name: 'observe_page' }] },
  })
  expect(JSON.parse(readFileSync(filePath, 'utf8'))).toMatchObject({
    traceId: 'trace-1', toolCalls: [{ name: 'observe_page' }],
    decisionParseStatus: 'succeeded', formatRepairAttempt: 0, stepIndex: 1,
  })
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(fetch).not.toHaveBeenCalled()
  rmSync(directory, { recursive: true, force: true })
})

it('preserves raw malformed decision evidence needed to record an invalid_json failure', () => {
  const observer = new ModelObserver({
    traceId: 'trace-malformed', model: 'deepseek-v4-flash', filePath: false, capturePrompts: true,
  })

  expect(malformedDecisionTraceFixture.source).toBe('synthetic')
  expect(malformedDecisionTraceFixture.expectedFailure).toEqual({
    stage: 'invalid_json', message: 'Unexpected end of JSON input', issuePaths: [],
  })
  expect(observer.output(malformedDecisionTraceFixture.response)).toMatchObject({
    raw: {
      response_metadata: { finish_reason: 'tool_calls' },
      invalid_tool_calls: [{
        name: 'agent_decision',
        args: malformedDecisionTraceFixture.rawArguments,
        error: 'Unexpected end of JSON input',
      }],
      additional_kwargs: {
        tool_calls: [expect.objectContaining({
          function: expect.objectContaining({ name: 'agent_decision', arguments: malformedDecisionTraceFixture.rawArguments }),
        })],
      },
    },
  })
})

it('records failure diagnostics while capturing raw arguments only when enabled', () => {
  const directory = mkdtempSync(join(tmpdir(), 'maycur-model-observer-failure-'))
  const rawArguments = '{"kind":"actions"'
  const capturedPath = join(directory, 'captured.jsonl')
  const summarizedPath = join(directory, 'summarized.jsonl')
  const baseRecord = {
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent' as const,
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: rawArguments.length, toolCalls: [],
    failure: 'Unexpected end of JSON input', failureStage: 'invalid_json' as const,
    issuePaths: ['actions.0.target'], rawArguments,
  }

  new ModelObserver({ traceId: 'captured', model: 'deepseek-v4-flash', filePath: capturedPath, capturePrompts: true }).record(baseRecord)
  new ModelObserver({ traceId: 'summarized', model: 'deepseek-v4-flash', filePath: summarizedPath, capturePrompts: false }).record(baseRecord)

  const captured = JSON.parse(readFileSync(capturedPath, 'utf8'))
  const summarized = JSON.parse(readFileSync(summarizedPath, 'utf8'))
  expect(captured).toMatchObject({
    failureStage: 'invalid_json', issuePaths: ['actions.0.target'], rawArgumentBytes: Buffer.byteLength(rawArguments),
    rawArguments,
  })
  expect(captured.rawArgumentHash).toMatch(/^[a-f0-9]{64}$/)
  expect(summarized).not.toHaveProperty('rawArguments')
  expect(summarized).toMatchObject({ rawArgumentBytes: captured.rawArgumentBytes, rawArgumentHash: captured.rawArgumentHash })
  rmSync(directory, { recursive: true, force: true })
})

it('uses a stable generation id for the same trace and call index', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'trace-stable', taskId: 'task-stable', sessionId: 'session-stable', model: 'deepseek-v4-flash', filePath: false, fetch })
  const record = {
    callIndex: 2, model: 'deepseek-v4-flash', purpose: 'agent' as const,
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: 1, toolCalls: [],
  }

  observer.record({ ...record, pageRevision: 3, lastActionType: 'click', staleRecovery: true })
  observer.record({ ...record, pageRevision: 4, lastActionType: 'input', staleRecovery: false })
  await observer.flush()

  for (const [input, init] of fetch.mock.calls) {
    expect(String(input)).toContain('/api/public/otel/v1/traces')
    expect(new Headers(init?.headers).get('x-langfuse-ingestion-version')).toBe('4')
  }
  const spans = spansFrom(fetch)
  const generations = spans.filter(span => span.name === 'llm.agent')
  const generationIds = generations.map(span => span.spanId)
  expect(generationIds).toHaveLength(2)
  expect(generationIds[0]).toBe(generationIds[1])
  const roots = spans.filter(span => span.name === 'maycur-agent-run')
  expect(roots).toHaveLength(1)
  expect(generations[0]).toMatchObject({ traceId: generations[1].traceId, parentSpanId: roots[0].spanId })
  const metadata = attributesOf(generations[0])
  expect(metadata).toMatchObject({
    'langfuse.session.id': 'session-stable',
    'langfuse.observation.metadata.pageRevision': '3',
    'langfuse.observation.metadata.lastActionType': 'click',
    'langfuse.observation.metadata.staleRecovery': 'true',
  })
  vi.unstubAllEnvs()
})

it('persists run correlation on calls and records routing events without consuming call indices', () => {
  const directory = mkdtempSync(join(tmpdir(), 'maycur-model-observer-events-'))
  const filePath = join(directory, 'model.jsonl')
  const observer = new ModelObserver({
    traceId: 'trace-events', taskId: 'task-events', sessionId: 'session-events',
    model: 'deepseek-v4-flash', filePath,
  })

  expect(observer.nextCall()).toBe(1)
  observer.recordEvent({
    event: 'jev.route', episodeId: 'episode-1', decisionId: 'decision-route',
    reasonCode: 'candidate_limit', details: { actual: 250, limit: 180 },
  })
  expect(observer.nextCall()).toBe(2)
  observer.record({
    callIndex: 2, model: 'deepseek-v4-flash', purpose: 'llm_recover',
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: 1, toolCalls: [], episodeId: 'episode-1',
    decisionId: 'decision-model', requestId: 'request-1', details: { candidateCount: 12 },
  })

  const [event, call] = readFileSync(filePath, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  expect(event).toMatchObject({
    traceId: 'trace-events', sessionId: 'session-events', taskId: 'task-events',
    event: 'jev.route', episodeId: 'episode-1', decisionId: 'decision-route',
    reasonCode: 'candidate_limit', details: { actual: 250, limit: 180 },
  })
  expect(event).not.toHaveProperty('callIndex')
  expect(call).toMatchObject({
    traceId: 'trace-events', sessionId: 'session-events', taskId: 'task-events', callIndex: 2,
    episodeId: 'episode-1', decisionId: 'decision-model', requestId: 'request-1',
    details: { candidateCount: 12 },
  })
  rmSync(directory, { recursive: true, force: true })
})

it.each([
  ['jev_plan', 'jev.plan'],
  ['jev', 'jev.decide'],
  ['llm_recover', 'llm.recover'],
  ['llm_verify', 'llm.verify'],
  ['agent', 'llm.agent'],
  ['compaction', 'llm.compaction'],
] as const)('names %s generations %s and maps known token usage', async (purpose, expectedName) => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: `trace-${purpose}`, model: 'deepseek-v4-flash', filePath: false, fetch })
  observer.record({
    callIndex: 1, model: 'deepseek-v4-flash', purpose,
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: 1, toolCalls: [], inputTokens: 11, outputTokens: 7, totalTokens: 18,
  })
  await observer.flush()

  const spans = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)).resourceSpans[0].scopeSpans[0].spans
  const generation = spans[0]
  const attributes = generation.attributes.reduce((result: Record<string, string>, item: { key: string, value: { stringValue?: string } }) => ({ ...result, [item.key]: item.value.stringValue }), {})
  expect(generation.name).toBe(expectedName)
  expect(attributes['langfuse.observation.type']).toBe('generation')
  expect(JSON.parse(attributes['langfuse.observation.usage_details'])).toEqual({ input: 11, output: 7, total: 18 })
  vi.unstubAllEnvs()
})

it('forwards cachedInputTokens as input_cache_read in Langfuse usage_details', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'trace-cache-usage', model: 'deepseek-v4-flash', filePath: false, fetch })
  observer.record({
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent',
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: 1, toolCalls: [], inputTokens: 20_000, cachedInputTokens: 16_000, outputTokens: 400, totalTokens: 20_400,
  })
  await observer.flush()

  const spans = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)).resourceSpans[0].scopeSpans[0].spans
  const attributes = spans[0].attributes.reduce((result: Record<string, string>, item: { key: string, value: { stringValue?: string } }) => ({ ...result, [item.key]: item.value.stringValue }), {})
  expect(JSON.parse(attributes['langfuse.observation.usage_details'])).toEqual({
    input: 20_000, input_cache_read: 16_000, output: 400, total: 20_400,
  })
  vi.unstubAllEnvs()
})

it('sends routing events as non-generation observations with distinct span ids', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'trace-route', taskId: 'task-route', sessionId: 'session-route', model: 'deepseek-v4-flash', filePath: false, fetch })

  observer.recordEvent({ event: 'jev.route', reasonCode: 'scope_changed', details: { localCount: 5 } })
  observer.recordEvent({ event: 'jev.route', reasonCode: 'scope_changed', details: { localCount: 5 } })
  await observer.flush()

  const eventSpans = spansFrom(fetch).filter(span => span.name === 'jev.route')
  expect(eventSpans.map(span => span.name)).toEqual(['jev.route', 'jev.route'])
  expect(eventSpans.map(span => span.spanId)[0]).not.toBe(eventSpans.map(span => span.spanId)[1])
  for (const span of eventSpans) {
    const attributes = span.attributes.reduce((result: Record<string, string>, item: { key: string, value: { stringValue?: string } }) => ({ ...result, [item.key]: item.value.stringValue }), {})
    expect(attributes).toMatchObject({
      'langfuse.observation.type': 'event',
      'langfuse.session.id': 'session-route',
      'langfuse.observation.metadata.taskId': 'task-route',
      'langfuse.observation.metadata.reasonCode': 'scope_changed',
    })
  }
  vi.unstubAllEnvs()
})

it('flush waits for pending Langfuse ingestion and absorbs observability failures', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const releases: Array<() => void> = []
  const fetch = vi.fn(() => new Promise<Response>((resolve) => {
    releases.push(() => resolve(new Response('{}', { status: 200 })))
  }))
  const observer = new ModelObserver({ traceId: 'trace-flush', model: 'deepseek-v4-flash', filePath: false, fetch })
  observer.record({
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent',
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: 1, toolCalls: [],
  })
  let flushed = false
  const pending = observer.flush().then(() => { flushed = true })
  await Promise.resolve()
  expect(flushed).toBe(false)
  releases.forEach(release => release())
  await pending
  expect(flushed).toBe(true)

  const failing = new ModelObserver({
    traceId: 'trace-failure', model: 'deepseek-v4-flash', filePath: false,
    fetch: vi.fn(async () => { throw new Error('observability unavailable') }),
  })
  failing.record({
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent',
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: 1, toolCalls: [],
  })
  await expect(failing.flush()).resolves.toBeUndefined()
  vi.unstubAllEnvs()
})

it('aborts stalled ingestion and lets flush finish within its configured deadline', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  let signal: AbortSignal | undefined
  const fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
    signal = init?.signal ?? undefined
    return new Promise<Response>(() => {})
  })
  const observer = new ModelObserver({
    traceId: 'trace-stalled', model: 'deepseek-v4-flash', filePath: false, fetch, ingestionTimeoutMs: 10,
  })
  observer.record({
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent',
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: 1, toolCalls: [],
  })

  const result = await Promise.race([
    observer.flush().then(() => 'flushed'),
    new Promise<'timed-out'>((resolve) => setTimeout(() => resolve('timed-out'), 200)),
  ])

  expect(result).toBe('flushed')
  expect(signal?.aborted).toBe(true)
  vi.unstubAllEnvs()
})


it('exports PLAN issue paths and recovery direction without exposing draft values in summary mode', async () => {
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public'); vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'plan-validation', model: 'test', capturePrompts: false, filePath: false, fetch })
  observer.recordEvent({ event: 'jev.plan.invalid', reasonCode: 'PLAN_INVALID', details: {
    nextEngine: 'plan', issues: [{ code: 'UNKNOWN_VALUE_REF', path: 'goals.0.valueRefs.0', message: 'confidential supplier missing', ref: 'confidential-supplier' }],
  } })
  await observer.flush()
  const spans = spansFrom(fetch)
  const attributes = attributesOf(spans.find(span => span.name === 'jev.plan.invalid'))
  expect(JSON.parse(attributes['langfuse.observation.metadata.details']!)).toMatchObject({ nextEngine: 'plan', issues: [{ code: 'UNKNOWN_VALUE_REF', path: 'goals.0.valueRefs.0' }] })
  expect(JSON.stringify(spans)).not.toContain('confidential')
  expect(attributes['langfuse.observation.status_message']).toContain('Task material validation failed')
})
