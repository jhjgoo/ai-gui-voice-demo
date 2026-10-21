import { describe, expect, it, vi } from 'vitest'
import { JevActionGate } from '../src/server/jev-action-gate.js'
import type { JevEvaluator } from '../src/server/jev-client.js'
import type { PageObservation, RuntimePageAction } from '../src/shared/page-protocol.js'

const observation = (revision: number, value = ''): PageObservation => ({
  page: {
    runtimeId: 'runtime', documentId: 'document', observationId: `observation-${revision}`,
    pageRevision: revision, url: 'https://example.test/form', title: 'Generic form',
  },
  state: 'ready', content: '', validationErrors: [],
  elements: [{
    handle: { documentId: 'document', observationId: `observation-${revision}`, pageRevision: revision, elementId: 'field' },
    tagName: 'input', accessibleName: 'Reference', value,
    affordances: [{ action: 'input', source: 'native', evidence: [{ kind: 'native-editable' }] }],
    availableActions: ['input'],
  }],
})

const action = (page: PageObservation, value = '001.2300'): RuntimePageAction => ({
  type: 'input', target: page.elements[0]!.handle, value,
})

const evaluator = (choice: 'retry' | 'reobserve' | 'already_satisfied'): JevEvaluator => vi.fn(async (request) => ({
  model: 'jev-test',
  answers: {
    retry_decision: {
      type: 'choice', choice,
      probabilities: { retry: choice === 'retry' ? 1 : 0, reobserve: choice === 'reobserve' ? 1 : 0, already_satisfied: choice === 'already_satisfied' ? 1 : 0 },
      confidence: 1,
    },
  },
  usage: { input_tokens: JSON.stringify(request).length, output_tokens: 1 },
}))
const actionEvaluator = (repeat: 'needed' | 'redundant' | 'uncertain', risk: 'ordinary' | 'authorization_needed' | 'uncertain' = 'ordinary'): JevEvaluator => vi.fn(async (request) => ({
  model: 'jev-test',
  answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
    const choice = id === 'repeat_judgment' ? repeat : risk
    return [id, { type: 'choice', choice,
      probabilities: Object.fromEntries(Object.keys((question as { criteria?: Record<string, string> }).criteria ?? {}).map(key => [key, key === choice ? 1 : 0])), confidence: 1 }]
  })),
  usage: { input_tokens: JSON.stringify(request).length, output_tokens: 1 },
}))

describe('JevActionGate retry decisions', () => {
  it('judges repetition and risk as independent heads before allowing an action', async () => {
    const current = observation(2)
    const evaluate: JevEvaluator = vi.fn(async request => ({
      model: 'jev-test', usage: { input_tokens: 1, output_tokens: 1 },
      answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
        const choice = id === 'repeat_judgment' ? 'needed' : 'ordinary'
        return [id, { type: 'choice', choice, confidence: 1,
          probabilities: Object.fromEntries(Object.keys((question as { criteria?: Record<string, string> }).criteria ?? {}).map(key => [key, key === choice ? 1 : 0])) }]
      })),
    }))
    const gate = new JevActionGate({ evaluate })
    await expect(gate.decide({
      action: action(current), goal: 'Set reference', observation: current,
      history: { dispatch: 'not-sent', effect: 'not-applicable', hasReadback: true },
      taskVersion: 1, goalVersion: 1, valueVersions: {}, targetIdentity: 'logical-field-1',
      authorization: { requiredByHost: false },
    })).resolves.toMatchObject({ verdict: 'execute', source: 'jev' })
    expect(Object.keys((evaluate as ReturnType<typeof vi.fn>).mock.calls[0]![0].questions)).toEqual(['repeat_judgment', 'risk_judgment'])
  })
  it('lets a semantic judge allow a legitimate repeated action', async () => {
    const current = observation(2)
    const evaluate = evaluator('retry')
    const gate = new JevActionGate({ evaluate })

    await expect(gate.decideRetry({
      action: action(current), goal: 'Set the exact reference value', observation: current,
      history: { requestId: 'request-1', dispatch: 'sent', effect: 'not-applicable', hasReadback: true },
    })).resolves.toMatchObject({ decision: 'retry', source: 'jev' })
    expect(evaluate).toHaveBeenCalledOnce()
  })

  it('does not resend a value that the current page already contains', async () => {
    const current = observation(2, '001.2300')
    const evaluate = evaluator('retry')
    const gate = new JevActionGate({ evaluate })

    await expect(gate.decideRetry({
      action: action(current), goal: 'Set the exact reference value', observation: current,
      history: { requestId: 'request-1', dispatch: 'sent', effect: 'satisfied', hasReadback: true },
    })).resolves.toMatchObject({ decision: 'already_satisfied', source: 'evidence' })
    expect(evaluate).not.toHaveBeenCalled()
  })

  it('requires a new observation while the previous dispatch outcome is unknown even when JEV is confident', async () => {
    const current = observation(2)
    const evaluate = evaluator('retry')
    const gate = new JevActionGate({ evaluate })

    await expect(gate.decideRetry({
      action: action(current), goal: 'Set the exact reference value', observation: current,
      history: { requestId: 'request-1', dispatch: 'unknown', effect: 'unknown', hasReadback: false },
    })).resolves.toMatchObject({ decision: 'reobserve', source: 'evidence' })
    expect(evaluate).not.toHaveBeenCalled()
  })

  it('reuses a decision only for identical evidence and reevaluates after evidence changes', async () => {
    const evaluate = evaluator('retry')
    const gate = new JevActionGate({ evaluate })
    const first = observation(2)
    const input = {
      action: action(first), goal: 'Set the exact reference value', observation: first,
      history: { requestId: 'request-1', dispatch: 'sent' as const, effect: 'not-applicable' as const, hasReadback: true },
    }

    await gate.decideRetry(input)
    await gate.decideRetry(input)
    const changed = observation(3)
    await gate.decideRetry({ ...input, observation: changed, action: action(changed) })

    expect(evaluate).toHaveBeenCalledTimes(2)
  })

  it('keeps Agent mode usable without a JEV key through its existing LLM judgment', async () => {
    const current = observation(2)
    const fallback = vi.fn(async () => 'retry' as const)
    const gate = new JevActionGate({ fallback })

    await expect(gate.decideRetry({
      action: action(current), goal: 'Set the exact reference value', observation: current,
      history: { requestId: 'request-1', dispatch: 'sent', effect: 'not-applicable', hasReadback: true },
    })).resolves.toMatchObject({ decision: 'retry', source: 'llm' })
    expect(fallback).toHaveBeenCalledOnce()
  })

  it('does not reuse a full-action verdict when only the input value changes', async () => {
    const current = observation(2)
    const evaluate = actionEvaluator('needed')
    const gate = new JevActionGate({ evaluate })
    const base = {
      goal: 'Set reference', observation: current,
      history: { requestId: 'request-1', dispatch: 'sent' as const, effect: 'not-applicable' as const, hasReadback: true },
      taskVersion: 1, goalVersion: 1, valueVersions: { reference: 1 }, targetIdentity: 'logical-field-1',
      authorization: { requiredByHost: false },
    }
    await gate.decide({ ...base, action: action(current, 'first') })
    await gate.decide({ ...base, action: action(current, 'second') })
    expect(evaluate).toHaveBeenCalledTimes(2)
  })

  it('reevaluates an identical action when the proposing goal changes', async () => {
    const current = observation(2)
    const evaluate = actionEvaluator('needed')
    const gate = new JevActionGate({ evaluate })
    const base = {
      action: action(current), observation: current,
      history: { dispatch: 'not-sent' as const, effect: 'not-applicable' as const, hasReadback: true },
      taskVersion: 1, goalVersion: 1, valueVersions: {}, targetIdentity: 'logical-field-1',
      authorization: { requiredByHost: false },
    }
    await gate.decide({ ...base, goal: 'First object' })
    await gate.decide({ ...base, goal: 'Second object' })
    expect(evaluate).toHaveBeenCalledTimes(2)
  })

  it('gives the semantic gate compact current page evidence for side-effect decisions', async () => {
    const current = observation(2)
    current.elements.push({
      handle: { documentId: 'document', observationId: 'observation-2', pageRevision: 2, elementId: 'summary' },
      tagName: 'li', accessibleName: 'Created record 001.2300', availableActions: [],
    })
    const evaluate = actionEvaluator('redundant')
    const gate = new JevActionGate({ evaluate })

    await expect(gate.decide({
      action: action(current), goal: 'Create record 001.2300', observation: current,
      history: { dispatch: 'sent', effect: 'not-observed', hasReadback: true },
      taskVersion: 1, goalVersion: 1, valueVersions: {}, targetIdentity: 'create-record',
      authorization: { requiredByHost: false },
    })).resolves.toMatchObject({ verdict: 'replan', source: 'jev', reasonCode: 'JEV_REDUNDANT_ACTION' })
    expect(evaluate).toHaveBeenCalledWith(expect.objectContaining({
      state: expect.objectContaining({
        currentEvidence: expect.arrayContaining([expect.objectContaining({ label: 'Created record 001.2300' })]),
      }),
    }), undefined)
  })

  it('keeps the proposed target in Gate evidence even on a long page', async () => {
    const current = observation(2)
    current.elements = [...Array.from({ length: 140 }, (_, index) => ({
      ...current.elements[0]!,
      handle: { ...current.elements[0]!.handle, elementId: `other-${index}` },
      accessibleName: `Other ${index}`,
    })), ...current.elements]
    const evaluate = actionEvaluator('needed')
    const gate = new JevActionGate({ evaluate })
    await gate.decide({
      action: { type: 'input', target: current.elements.at(-1)!.handle, value: 'value' }, goal: 'Set reference', observation: current,
      history: { dispatch: 'not-sent', effect: 'not-applicable', hasReadback: true },
      taskVersion: 1, goalVersion: 1, valueVersions: {}, targetIdentity: 'reference',
      authorization: { requiredByHost: false },
    })
    const state = (evaluate as ReturnType<typeof vi.fn>).mock.calls[0]![0].state as { currentEvidence: Array<{ label: string }> }
    expect(state.currentEvidence.some(item => item.label === 'Reference')).toBe(true)
  })

  it('reobserves once before asking the user when JEV confidence stays low', async () => {
    const current = observation(2)
    current.elements[0]!.instanceId = 'same-dom-input'
    const evaluate: JevEvaluator = vi.fn(async request => ({
      model: 'jev-test', usage: { input_tokens: JSON.stringify(request).length, output_tokens: 1 },
      answers: {
        repeat_judgment: { type: 'choice', choice: 'redundant', confidence: .5,
          probabilities: { needed: .25, redundant: .51, uncertain: .24 } },
        risk_judgment: { type: 'choice', choice: 'ordinary', confidence: 1,
          probabilities: { ordinary: 1, authorization_needed: 0, uncertain: 0 } },
      },
    }))
    const gate = new JevActionGate({ evaluate })

    const base = {
      action: { ...action(current), expectedEffect: { kind: 'value' as const, target: current.elements[0]!.handle, equals: '001.2300' } }, goal: 'Set reference', observation: current,
      history: { dispatch: 'not-sent', effect: 'not-applicable', hasReadback: true },
      taskVersion: 1, goalVersion: 1, valueVersions: {}, targetIdentity: 'logical-field-1',
      authorization: { requiredByHost: false },
    } as const

    await expect(gate.decide(base)).resolves.toMatchObject({
      kind: 'reobserve', verdict: 'reobserve', source: 'jev', reasonCode: 'JEV_LOW_CONFIDENCE',
    })

    const refreshed = observation(3)
    refreshed.elements[0]!.instanceId = 'same-dom-input'
    refreshed.elements[0]!.handle.elementId = 'new-handle'
    await expect(gate.decide({ ...base, observation: refreshed, action: { ...action(refreshed), expectedEffect: { kind: 'value', target: refreshed.elements[0]!.handle, equals: '001.2300' } } })).resolves.toMatchObject({
      kind: 'ask_user', verdict: 'authorize', reason: 'LOW_CONFIDENCE', reasonCode: 'JEV_LOW_CONFIDENCE',
    })
    expect(evaluate).toHaveBeenCalledTimes(2)
  })

  it('asks the user instead of auto-executing when the gate provider is unavailable', async () => {
    const current = observation(2)
    const gate = new JevActionGate({ evaluate: vi.fn().mockRejectedValue(new Error('unavailable')) })
    await expect(gate.decide({
      action: action(current), goal: 'Set reference', observation: current,
      history: { dispatch: 'not-sent', effect: 'not-applicable', hasReadback: true },
      taskVersion: 1, goalVersion: 1, valueVersions: {}, targetIdentity: 'logical-field-1',
      authorization: { requiredByHost: false },
    })).resolves.toMatchObject({
      kind: 'ask_user', verdict: 'authorize', reason: 'SERVICE_UNAVAILABLE', reasonCode: 'JEV_UNAVAILABLE',
    })
  })

  it('denies replay only when current readback proves the same side effect already happened', async () => {
    const current = observation(2)
    const evaluate = actionEvaluator('needed')
    const gate = new JevActionGate({ evaluate })

    await expect(gate.decide({
      action: action(current), goal: 'Set reference', observation: current,
      history: { dispatch: 'sent', effect: 'satisfied', hasReadback: true },
      taskVersion: 1, goalVersion: 1, valueVersions: {}, targetIdentity: 'logical-field-1',
      authorization: { requiredByHost: false },
    })).resolves.toMatchObject({
      kind: 'deny', verdict: 'already_satisfied', reason: 'OBSERVED_DUPLICATE',
    })
    expect(evaluate).not.toHaveBeenCalled()
  })

  it('denies the exact pending action when the user rejects its one-time approval', async () => {
    const current = observation(2)
    const evaluate = actionEvaluator('needed')
    const gate = new JevActionGate({ evaluate })

    await expect(gate.decide({
      action: action(current), goal: 'Set reference', observation: current,
      history: { dispatch: 'not-sent', effect: 'not-applicable', hasReadback: true },
      taskVersion: 1, goalVersion: 1, valueVersions: {}, targetIdentity: 'logical-field-1',
      authorization: { requiredByHost: false, userDecision: 'rejected' },
    })).resolves.toMatchObject({ kind: 'deny', reason: 'USER_REJECTED', verdict: 'replan' })
    expect(evaluate).not.toHaveBeenCalled()
  })

  it('does not confuse equal labels on different observed objects with a duplicate action', async () => {
    const current = observation(2)
    current.elements.push({
      ...current.elements[0]!,
      handle: { ...current.elements[0]!.handle, elementId: 'field-2' },
    })
    const evaluate = actionEvaluator('needed')
    const gate = new JevActionGate({ evaluate })
    const base = {
      goal: 'Set both references', observation: current,
      history: { dispatch: 'sent' as const, effect: 'not-observed' as const, hasReadback: true },
      taskVersion: 1, goalVersion: 1, valueVersions: {}, authorization: { requiredByHost: false },
    }

    await expect(gate.decide({ ...base, action: action(current), targetIdentity: 'object-1/reference' }))
      .resolves.toMatchObject({ kind: 'allow' })
    await expect(gate.decide({ ...base,
      action: { ...action(current), target: current.elements[1]!.handle }, targetIdentity: 'object-2/reference',
    })).resolves.toMatchObject({ kind: 'allow' })
    expect(evaluate).toHaveBeenCalledTimes(2)
  })

  it('requires authorization from explicit host context without asking JEV or executing', async () => {
    const current = observation(2)
    const evaluate = evaluator('retry')
    const gate = new JevActionGate({ evaluate })
    await expect(gate.decide({
      action: action(current), goal: 'Apply change', observation: current,
      history: { dispatch: 'not-sent', effect: 'not-applicable', hasReadback: true },
      taskVersion: 1, goalVersion: 1, valueVersions: {}, targetIdentity: 'logical-field-1',
      authorization: { requiredByHost: true },
    })).resolves.toMatchObject({ verdict: 'authorize', source: 'evidence', evidenceId: expect.any(String) })
    expect(evaluate).not.toHaveBeenCalled()
  })

  it('reobserves an unknown dispatch before considering another action', async () => {
    const current = observation(2)
    const gate = new JevActionGate({ evaluate: evaluator('retry') })
    await expect(gate.decide({
      action: action(current), goal: 'Set reference', observation: current,
      history: { dispatch: 'unknown', effect: 'unknown', hasReadback: false },
      taskVersion: 1, goalVersion: 1, valueVersions: {}, targetIdentity: 'logical-field-1',
      authorization: { requiredByHost: false },
    })).resolves.toMatchObject({ verdict: 'reobserve', source: 'evidence' })
  })
})
