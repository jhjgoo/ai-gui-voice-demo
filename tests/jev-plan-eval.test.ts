import { expect, it } from 'vitest'
import data from '../testing/requirements/2026-09-21-jev-mode/2026-09-28-jev-plan-eval.json'
import { checkPlanOutput, checkLocalPlanDecision, planEvaluationPrompt } from '../scripts/evaluate-jev-plan.js'

it('compares identical repair configurations without silently omitting the baseline repair instruction', () => {
  const prompts = { initial: 'Initial contract', patch: 'Patch contract', repairSuffix: 'Repair contract' }
  expect(planEvaluationPrompt(prompts, 'repair')).toBe('Initial contract\n\nRepair contract')
  expect(planEvaluationPrompt({ ...prompts }, 'repair')).toBe(planEvaluationPrompt(prompts, 'repair'))
  expect(planEvaluationPrompt(prompts, 'initial')).toBe('Initial contract')
  expect(planEvaluationPrompt(prompts, 'patch')).toBe('Patch contract')
  expect(planEvaluationPrompt({ initial: 'Legacy', patch: 'Patch' }, 'repair')).toBe('Legacy')
})

it('rejects invented authorization gaps but preserves a independently expected missing-data gap', () => {
  const material = structuredClone(data.fixtures.two_items)
  material.gaps.push({ id: 'authorization', kind: 'user_fact', goalIds: ['g_a'], detail: 'Consent required',
    question: { text: 'May I execute?', options: [] } } as never)
  const calls = [{ name: 'fill_plan', args: material }]
  const row = { id: 'gap-boundary', stage: 'initial', payload: {}, checks: { counts: { gaps: 0 } } }
  expect(checkPlanOutput(row, calls, {}).semanticFailures).toContain('count:gaps')
  expect(checkPlanOutput({ ...row, checks: { counts: { gaps: 1 } } }, calls, {}).semanticVerdict).toBe('pending')
})

it('rejects a schema-legal dangling reference instead of scoring it as a valid PLAN', () => {
  const row = data.cases.find(c => c.id === 'PLAN-EVAL-21')!
  const result = checkPlanOutput(row, [{ name: 'fill_plan', args: row.payload.invalidDraft }], data.fixtures)
  expect(result.structuralValid).toBe(false)
  expect(result.issues?.some(issue => issue.path.includes('question.options'))).toBe(true)
})
it('rejects a stale patch without changing the input fixture', () => {
  const row = data.cases.find(c => c.id === 'PLAN-EVAL-13')!
  const before = structuredClone(data.fixtures)
  const result = checkPlanOutput(row, [{ name: 'fill_plan_patch', args: { baseVersion: 1, values: [], goals: [], gaps: [], resolvedGapIds: [] } }], data.fixtures)
  expect(result.structuralValid).toBe(false)
  expect(data.fixtures).toEqual(before)
})
it('keeps semantic review pending even for structurally valid material', () => {
  const row = data.cases.find(c => c.id === 'PLAN-EVAL-01')!
  const result = checkPlanOutput(row, [{ name: 'fill_plan', args: data.fixtures.two_items }], data.fixtures)
  expect(result.structuralValid).toBe(true)
  expect(result.semanticVerdict).toBe('pending')
})

it('checks required object data independently of generated goal IDs and order', () => {
  const material = structuredClone(data.fixtures.two_items)
  const row = { id: 'object-data', stage: 'initial', payload: {}, checks: { valueGroups: [['Item Alpha', '120'], ['Item Beta', '240']] } }
  // The object labels still appear in prose but are missing from executable data.
  material.goals[0]!.objectRef = 'Item Alpha'; material.goals[1]!.objectRef = 'Item Beta'
  expect(checkPlanOutput(row, [{ name: 'fill_plan', args: material }], {}).semanticVerdict).toBe('fail')
  material.values.push({ id: 'name_a', revision: 1, value: 'Item Alpha', source: 'user-request' },
    { id: 'name_b', revision: 1, value: 'Item Beta', source: 'user-request' })
  material.goals.forEach((goal, index) => {
    const valueRef = index ? 'name_b' : 'name_a'
    goal.valueRefs.push(valueRef); goal.fieldIntents.push({ id: valueRef, meaning: 'Name', valueRef })
  })
  material.goals.reverse()
  expect(checkPlanOutput(row, [{ name: 'fill_plan', args: material }], {}).semanticVerdict).toBe('pending')
  const first = material.goals[0]!, second = material.goals[1]!
  first.valueRefs.push(...second.valueRefs); first.fieldIntents.push(...second.fieldIntents)
  material.goals.splice(1); material.coverage = [{ requirement: 'Create both items', goalIds: [first.id], gapIds: [] }]
  expect(checkPlanOutput(row, [{ name: 'fill_plan', args: material }], {}).semanticVerdict).toBe('fail')
})


it.each(['swapped', 'instruction', 'unresolved'])('rejects semantically wrong %s material even when its schema is valid', kind => {
  const material = structuredClone(data.fixtures.two_items)
  const row = { id: 'semantic-check', stage: 'initial', payload: {}, checks: {
    goalValues: { g_a: ['120'], g_b: ['240'] }, forbiddenValues: ['Please estimate it'], absentGapIds: ['unresolved'],
  } }
  if (kind === 'swapped') material.goals.forEach(goal => { goal.valueRefs = goal.id === 'g_a' ? ['v_b'] : ['v_a']; goal.fieldIntents = goal.fieldIntents.map(intent => ({ ...intent, valueRef: goal.valueRefs[0]! })) })
  else if (kind === 'instruction') material.values[0]!.value = 'Please estimate it'
  else material.gaps.push({ id: 'unresolved', kind: 'generated_value', goalIds: ['g_a'], detail: 'Still blocked' } as never)
  const result = checkPlanOutput(row, [{ name: 'fill_plan', args: material }], {})
  expect(result.structuralValid).toBe(true)
  expect(result.semanticVerdict).toBe('fail')
  expect(result.semanticFailures?.length).toBeGreaterThan(0)
})


it('rejects object completion for a fixture that explicitly asks only for field edits', () => {
  const material = structuredClone(data.fixtures.two_items)
  material.goals[0]!.completion = 'object_state'
  const result = checkPlanOutput({ id: 'field-edits-only', stage: 'initial', payload: {}, checks: { allowedCompletions: ['field_state'] } }, [{ name: 'fill_plan', args: material }], {})
  expect(result.structuralValid).toBe(true)
  expect(result.semanticVerdict).toBe('fail')
  expect(result.semanticFailures).toContain('completion:g_a')
})


it.each([
  { value: '301', bounds: { min: 100, max: 300, integer: true }, valid: false },
  { value: '150.5', bounds: { min: 100, max: 300, integer: true }, valid: false },
  { value: '100到300', bounds: { min: 100, max: 300, integer: true }, valid: false },
  { value: '', bounds: { min: 0, max: 300 }, valid: false },
  { value: '0xB4', bounds: { min: 100, max: 300, integer: true }, valid: false },
  { value: '1.8e2', bounds: { min: 100, max: 300, integer: true }, valid: true },
  { value: '180', bounds: { min: 100, max: 300, integer: true }, valid: true },
  { value: '季度检查计划', bounds: { maxLength: 4 }, valid: false },
  { value: '设备检查', bounds: { maxLength: 4 }, valid: true },
])('checks generated value $value against task bounds', ({ value, bounds, valid }) => {
  const material = structuredClone(data.fixtures.two_items)
  material.values[0]!.value = value
  const row = { id: 'generation-bound', stage: 'initial', payload: {}, checks: {
    valueBounds: [{ goalId: 'g_a', ...bounds }],
  } }
  const result = checkPlanOutput(row, [{ name: 'fill_plan', args: material }], {})
  expect(result.structuralValid).toBe(true)
  expect(result.semanticVerdict).toBe(valid ? 'pending' : 'fail')
})

it('does not pass a bound for a missing goal or an empty value set', () => {
  const row = { id: 'missing-generated-value', stage: 'initial', payload: {}, checks: {
    valueBounds: [{ goalId: 'missing', maxLength: 4 }],
  } }
  expect(checkPlanOutput(row, [{ name: 'fill_plan', args: data.fixtures.two_items }], {}).semanticVerdict).toBe('fail')
})

it('checks required values without forcing a single goal or a fixed field grouping', () => {
  const material = structuredClone(data.fixtures.two_items)
  const firstValue = material.values.find(value => material.goals[0]!.valueRefs.includes(value.id))!
  const secondValue = material.values.find(value => material.goals[1]!.valueRefs.includes(value.id))!
  const row = { id: 'independent-fields', stage: 'initial', payload: {}, checks: { requiredValues: [firstValue.value, secondValue.value] } }
  expect(checkPlanOutput(row, [{ name: 'fill_plan', args: material }], {}).semanticVerdict).toBe('pending')
  secondValue.value = 'different value'
  expect(checkPlanOutput(row, [{ name: 'fill_plan', args: material }], {}).semanticFailures).toContain(`requiredValue:${row.checks.requiredValues[1]}`)
})

it('checks local task target/value ownership independently instead of accepting a valid but swapped batch', async () => {
  const { checkLocalPlanOutput } = await import('../scripts/evaluate-jev-plan.js')
  const { pageObservationSchema } = await import('../src/shared/page-protocol.js')
  const observation = pageObservationSchema.parse({
    page: { runtimeId: 'r', documentId: 'd', observationId: 'o1', pageRevision: 1, url: 'https://example.test', title: 'Items' },
    state: 'ready', content: 'Items', validationErrors: [], elements: ['first', 'second'].map(elementId => ({
      handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId }, tagName: 'input', availableActions: ['input'],
    })),
  })
  const expected = [{ target: 'first', value: '007' }, { target: 'second', value: '012' }]
  const calls = [{ name: 'fill_plan', args: { tasks: [
    { target: 'first', intent: 'Set first reference', value: '012' },
    { target: 'second', intent: 'Set second reference', value: '007' },
  ] } }]
  expect(checkLocalPlanOutput(observation, calls, expected).semanticFailures).toEqual(['targetValue:first', 'targetValue:second'])
  calls[0]!.args.tasks[0]!.value = '007'; calls[0]!.args.tasks[1]!.value = '012'
  expect(checkLocalPlanOutput(observation, calls, expected)).toMatchObject({ structuralValid: true, semanticVerdict: 'pending', semanticFailures: [] })
  const finish = [{ name: 'finish_task', args: { kind: 'ready_for_submit', message: 'Done' } }]
  expect(checkLocalPlanDecision(observation, finish, 'batch', expected)).toMatchObject({ structuralValid: true, semanticVerdict: 'fail', semanticFailures: ['controlExit:batch'] })
  expect(checkLocalPlanDecision(observation, finish, 'complete')).toMatchObject({ structuralValid: true, semanticVerdict: 'pending', semanticFailures: [] })
})
