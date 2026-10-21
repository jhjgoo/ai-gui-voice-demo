import { expect, it } from 'vitest'
import { consumeLocalComparison, consumeLocalResult, localComparisonRequest, localResultRequest } from '../src/server/jev-local-primitives.js'
const policy = { model: 'bocha-jev-v1', positiveMin: .95, negativeMax: .05, evidence: 'test-policy' }
const response = (yes: number, no: number) => ({ model: policy.model, usage: { input_tokens: 1, output_tokens: 0 },
  answers: { satisfied: { type: 'noul', noul: yes }, unsatisfied: { type: 'noul', noul: no } } })
it.each([[.99, .01, 'satisfied'], [.01, .99, 'unsatisfied'], [.01, .01, 'unknown'], [.99, .99, 'unknown'], [.5, .5, 'unknown'], [.94, .01, 'unknown']] as const)('consumes evidence probabilities %s/%s as %s', (yes, no, status) => {
  expect(consumeLocalResult(localResultRequest({ task: { intent: 'Set Code to X', value: 'X' } }), response(yes, no), policy).status).toBe(status)
})
it('does not reuse one provider calibration for another response model', () => {
  expect(() => consumeLocalResult(localResultRequest({ task: { intent: 'Set Code to X', value: 'X' } }), { ...response(1, 0), model: 'unknown-model' }, policy)).toThrow('Uncalibrated')
})
it('rejects missing answers, wrong types, invalid policies and malformed probability', () => {
  const request = localResultRequest({ task: { intent: 'Set Code to X', value: 'X' } })
  const incomplete = response(1, 0); delete (incomplete.answers as any).unsatisfied
  expect(() => consumeLocalResult(request, incomplete, policy)).toThrow()
  expect(() => consumeLocalResult(request, response(2, 0), policy)).toThrow()
  expect(() => consumeLocalResult(request, response(1, 0), { ...policy, evidence: '' })).toThrow()
  expect(() => consumeLocalResult(request, response(1, 0), { ...policy, negativeMax: .96 })).toThrow()
})
it('preserves all score distributions including ties and all-unsuitable; produces no winner action', () => {
  const request = localComparisonRequest({ task: 'choose an observed target' }, ['n0', 'n1'])
  const raw = { model: policy.model, usage: { input_tokens: 1, output_tokens: 0 }, answers: Object.fromEntries(Object.entries(request.questions).map(([id, q]) => [id, {
    type: 'score', score: .2, confidence: .8, probabilities: { 0: .8, 1: .2, 2: 0, 3: 0 }, legend: Object.fromEntries(q.criteria.map((text, i) => [i, text])),
  }])) }
  const scores = consumeLocalComparison(request, raw)
  expect(scores.map(s => s.score)).toEqual([.2, .2])
  expect(scores.map(s => s.candidate)).toEqual(['n0', 'n1'])
  expect(scores.some(s => 'action' in s || 'accepted' in s)).toBe(false)
})

const constrainedState = { task: { intent: 'Set second Code to X', value: 'X', constraints: ['Keep first record unchanged', 'Keep the editor open'] } }
const conditionResponse = (first: [number, number], second: [number, number]) => ({ ...response(1, 0), answers: {
  ...response(1, 0).answers,
  constraint_0_satisfied: { type: 'noul', noul: first[0] }, constraint_0_unsatisfied: { type: 'noul', noul: first[1] },
  constraint_1_satisfied: { type: 'noul', noul: second[0] }, constraint_1_unsatisfied: { type: 'noul', noul: second[1] },
} })
it('asks for each explicit constraint separately without combining it with the primary outcome', () => {
  const request = localResultRequest(constrainedState)
  expect(Object.keys(request.questions)).toEqual(['satisfied', 'unsatisfied', 'constraint_0_satisfied', 'constraint_0_unsatisfied', 'constraint_1_satisfied', 'constraint_1_unsatisfied'])
  expect(request.questions.satisfied!.instructions).not.toContain('Keep first')
  expect(request.questions.constraint_0_satisfied!.instructions).toContain('Keep first record unchanged')
  expect(request.questions.constraint_0_satisfied!.instructions).not.toContain('Keep the editor')
  expect(Object.values(request.questions).every(q => q.type === 'noul')).toBe(true)
})
it.each([
  [[1, 0], [1, 0], 'satisfied'], [[0, 1], [1, 0], 'unsatisfied'],
  [[1, 0], [0, 1], 'unsatisfied'], [[.5, .5], [1, 0], 'unknown'],
  [[1, 0], [1, 1], 'unknown'], [[.5, .5], [0, 1], 'unsatisfied'],
] as const)('does not let a satisfied primary outcome hide constraint results %j/%j', (first, second, status) => {
  const result = consumeLocalResult(localResultRequest(constrainedState), conditionResponse([...first], [...second]), policy)
  expect(result.status).toBe(status)
  expect(result).toMatchObject({ conditions: [
    { id: 'outcome', status: 'satisfied' },
    { id: 'constraint_0', probabilities: { satisfied: first[0], unsatisfied: first[1] } },
    { id: 'constraint_1', probabilities: { satisfied: second[0], unsatisfied: second[1] } },
  ] })
})
it('rejects missing constraint answers rather than accepting the primary outcome', () => {
  expect(() => consumeLocalResult(localResultRequest(constrainedState), response(1, 0), policy)).toThrow()
})
it('rejects a question set that disagrees with the task conditions even when all questions have answers', () => {
  const request = localResultRequest(structuredClone(constrainedState))
  ;(request.state as any).task = { ...constrainedState.task, constraints: [] }
  expect(() => consumeLocalResult(request, conditionResponse([0, 1], [1, 0]), policy)).toThrow()
})

// Pair only observed identities, never names or equal values.
it('presents before/current values together and distinguishes empty from missing', async () => {
  const { projectLocalResultEvidence } = await import('../src/server/jev-local-primitives.js')
  const state = { task: { intent: 'Clear a field' }, page: { anchor: 'n1', nodes: [
    { id: 'n1', name: 'Code', value: '', parent: 'n3' }, { id: 'n2', name: 'Code' }, { id: 'n3', name: 'Group' } ] },
    before: { content: 'Earlier', nodes: [{ id: 'p1', name: 'Code', value: 'old' }, { id: 'p2', name: 'Removed', value: 'same' }], retainedInstances: [{ before: 'p1', current: 'n1' }] } }
  const original = structuredClone(state)
  const result = projectLocalResultEvidence(state)
  expect(result.observationsByInstance).toEqual([{ beforeIndex: 0, currentIndex: 0, before: { id: 'p1', name: 'Code', valueReadback: { status: 'observed', value: 'old', characterCount: 3 } }, current: { id: 'n1', name: 'Code', parent: 'n3', valueReadback: { status: 'observed', value: '', characterCount: 0 } } }])
  expect(result.unpairedCurrent[0]!.node).toMatchObject({ id: 'n2', valueReadback: { status: 'not_observed' } })
  expect(result.unpairedBefore[0]!.node).toMatchObject({ id: 'p2' })
  expect(result.page).not.toHaveProperty('nodes')
  expect(result.before).not.toHaveProperty('nodes')
  expect(state).toEqual(original)
})
it('does not invent history or pair ambiguous identity links', async () => {
  const { projectLocalResultEvidence } = await import('../src/server/jev-local-primitives.js')
  const page = { nodes: [{ id: 'n1', name: 'Same', value: 'X' }] }
  const noBefore = projectLocalResultEvidence({ page })
  expect(noBefore.observationsByInstance).toEqual([])
  expect(noBefore.unpairedCurrent).toHaveLength(1)
  const ambiguous = projectLocalResultEvidence({ page, before: { nodes: [{ id: 'p1', value: 'X' }, { id: 'p2', value: 'X' }], retainedInstances: [{ before: 'p1', current: 'n1' }, { before: 'p2', current: 'n1' }] } })
  expect(ambiguous.observationsByInstance).toEqual([])
  expect(ambiguous.unpairedBefore).toHaveLength(2)
})

it('describes literal length without trimming or treating whitespace as empty', async () => {
 const { projectLocalResultEvidence } = await import('../src/server/jev-local-primitives.js')
 const result = projectLocalResultEvidence({ page: { nodes: [{id: 'a', value: ' '}, {id: 'b', value: '🔍'}, {id: 'c', value: undefined}] } })
 expect(result.unpairedCurrent.map(p => p.node.valueReadback)).toEqual([{status:'observed',value:' ',characterCount:1},{status:'observed',value:'🔍',characterCount:1},{status:'not_observed'}])
})
