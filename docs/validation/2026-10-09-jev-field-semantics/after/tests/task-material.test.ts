import { describe, expect, it } from 'vitest'
import {
  applyTaskPatch,
  legacyPlanToTaskMaterial,
  readyTaskGoals,
  taskMaterialSchema,
  taskMaterialToExecutionGoals,
  type TaskMaterial,
  validateTaskMaterial,
} from '../src/server/task-material.js'

const material = (): TaskMaterial => ({
  version: 1,
  request: '创建两条对象，第一条金额 553，第二条金额 480',
  values: [
    { id: 'v-first', revision: 1, value: '553', source: 'user' },
    { id: 'v-second', revision: 1, value: '480', source: 'user' },
  ],
  goals: [
    { id: 'g-first', outcome: '第一条对象金额为 553', objectRef: '第一条对象', dependsOn: [], valueRefs: ['v-first'], fieldIntents: [{ id: 'intent-first', meaning: '第一条对象金额', valueRef: 'v-first' }], hints: ['金额'] },
    { id: 'g-second', outcome: '第二条对象金额为 480', objectRef: '第二条对象', dependsOn: ['g-first'], valueRefs: ['v-second'], fieldIntents: [{ id: 'intent-second', meaning: '第二条对象金额', valueRef: 'v-second' }], hints: ['金额'] },
  ],
  gaps: [],
  coverage: [
    { requirement: '创建第一条对象', goalIds: ['g-first'], gapIds: [] },
    { requirement: '创建第二条对象', goalIds: ['g-second'], gapIds: [] },
  ],
})

describe('TaskMaterial', () => {
  it('accepts stable goal/value references and preserves exact string values', () => {
    const parsed = validateTaskMaterial(material())
    expect(parsed.values.map(({ value }) => value)).toEqual(['553', '480'])
    expect(taskMaterialToExecutionGoals(parsed)).toEqual([
      expect.objectContaining({ id: 'g-first', value: '553' }),
      expect.objectContaining({ id: 'g-second', value: '480' }),
    ])
  })

  it.each([
    ['missing value reference', () => ({ ...material(), goals: [{ ...material().goals[0]!, valueRefs: ['missing'] }] })],
    ['missing dependency', () => ({ ...material(), goals: [{ ...material().goals[0]!, dependsOn: ['missing'] }] })],
    ['dependency cycle', () => ({ ...material(), goals: material().goals.map((goal, index) => ({ ...goal, dependsOn: [material().goals[1 - index]!.id] })) })],
    ['uncovered requirement', () => ({ ...material(), coverage: [{ requirement: 'orphan', goalIds: [], gapIds: [] }] })],
  ])('rejects %s', (_name, input) => {
    expect(() => validateTaskMaterial(input())).toThrow()
  })

  it('accepts explicit field intents that bind each semantic field to a goal value', () => {
    const input = material()
    input.goals[0]!.fieldIntents = [{ id: 'intent-first-amount', meaning: 'first object amount', valueRef: 'v-first' }]
    input.goals[1]!.fieldIntents = [{ id: 'intent-second-amount', meaning: 'second object amount', valueRef: 'v-second' }]

    expect(validateTaskMaterial(input).goals).toEqual([
      expect.objectContaining({ fieldIntents: [{ id: 'intent-first-amount', meaning: 'first object amount', valueRef: 'v-first' }] }),
      expect.objectContaining({ fieldIntents: [{ id: 'intent-second-amount', meaning: 'second object amount', valueRef: 'v-second' }] }),
    ])
  })

  it.each([
    ['unknown intent value', () => {
      const input = material()
      input.goals[0]!.fieldIntents = [{ id: 'intent-amount', meaning: 'amount', valueRef: 'missing' }]
      return input
    }],
    ['intent value outside its goal', () => {
      const input = material()
      input.goals[0]!.fieldIntents = [{ id: 'intent-amount', meaning: 'amount', valueRef: 'v-second' }]
      return input
    }],
    ['duplicate intent id across goals', () => {
      const input = material()
      input.goals[0]!.fieldIntents = [{ id: 'intent-amount', meaning: 'first amount', valueRef: 'v-first' }]
      input.goals[1]!.fieldIntents = [{ id: 'intent-amount', meaning: 'second amount', valueRef: 'v-second' }]
      return input
    }],
    ['orphan value hidden outside goal references', () => {
      const input = material()
      input.goals[0]!.valueRefs = []
      return input
    }],
  ])('rejects inconsistent field intent material: %s', (_name, input) => {
    expect(() => validateTaskMaterial(input())).toThrow()
  })

  it('lets independent goals proceed while a separate goal waits for a user fact', () => {
    const input = material()
    input.goals[1]!.dependsOn = []
    input.gaps.push({
      id: 'gap-second-date', goalIds: ['g-second'], kind: 'user_fact' as const,
      detail: '第二条对象缺少日期',
      question: { text: '第二条对象日期是什么？', options: [] },
    })
    input.coverage[1]!.gapIds.push('gap-second-date')
    const parsed = validateTaskMaterial(input)

    expect(readyTaskGoals(parsed, new Set(), new Set()).map(({ id }) => id)).toEqual(['g-first'])
    expect(readyTaskGoals(parsed, new Set(), new Set(['gap-second-date'])).map(({ id }) => id)).toEqual(['g-first', 'g-second'])
  })

  it('keeps page-evidence gaps executable because live observation resolves them', () => {
    const input = material()
    input.gaps.push({
      id: 'gap-option', goalIds: ['g-first'], kind: 'page_evidence',
      detail: '目标选项是否存在需要打开下拉后观察',
    })
    input.coverage[0]!.gapIds.push('gap-option')

    expect(readyTaskGoals(validateTaskMaterial(input), new Set(), new Set()).map(({ id }) => id))
      .toEqual(['g-first'])
  })

  it('does not block on a one-option question that only restates an existing value', () => {
    const input = material()
    input.gaps.push({
      id: 'gap-format', goalIds: ['g-first'], kind: 'user_fact', detail: '格式再次确认',
      question: { text: '是否按原值填写？', options: [{ id: 'same', label: '按原值填写', valueRef: 'v-first' }] },
    })
    input.coverage[0]!.gapIds.push('gap-format')

    expect(readyTaskGoals(validateTaskMaterial(input), new Set(), new Set()).map(({ id }) => id))
      .toEqual(['g-first'])
  })

  it('does not let an unanswerable speculative user gap block an action-only goal', () => {
    const input = material()
    input.values = []
    input.goals = [{ id: 'g-create', outcome: '创建一条记录', objectRef: '记录', dependsOn: [], valueRefs: [], hints: [] }]
    input.gaps = [{ id: 'gap-content', goalIds: ['g-create'], kind: 'user_fact', detail: '可能还需要未说明的数据' }]
    input.coverage = [{ requirement: '创建一条记录', goalIds: ['g-create'], gapIds: ['gap-content'] }]

    expect(readyTaskGoals(validateTaskMaterial(input), new Set(), new Set()).map(({ id }) => id))
      .toEqual(['g-create'])

    input.gaps[0]!.question = { text: '记录名称是什么？', options: [] }
    expect(readyTaskGoals(validateTaskMaterial(input), new Set(), new Set())).toEqual([])
  })

  it('converts legacy operations into goals without exposing an execution operation whitelist', () => {
    const converted = legacyPlanToTaskMaterial({
      goal: '填写并打开下一段',
      facts: [{ id: 'v-name', value: 'Alice', dataType: 'string', source: 'user' }],
      operations: [
        { id: 'g-name', kind: 'fill_field', semanticName: 'Name', scope: 'form', dependsOn: [], valueRef: 'v-name' },
        { id: 'g-next', kind: 'open_section', semanticName: 'Details', scope: 'form', dependsOn: ['g-name'], expected: { kind: 'section_visible', semanticName: 'Details section' } },
      ],
      unresolved: [],
    })

    expect(taskMaterialSchema.parse(converted)).not.toHaveProperty('operations')
    expect(converted.goals).toEqual([
      expect.objectContaining({
        id: 'g-name', objectRef: 'Name', valueRefs: ['v-name'],
        fieldIntents: [{ id: 'intent_g-name', meaning: 'Name', valueRef: 'v-name' }],
      }),
      expect.objectContaining({ id: 'g-next', objectRef: 'Details', valueRefs: [] }),
    ])
  })

  it('applies versioned local patches and invalidates only the changed goal dependency closure', () => {
    const input = material()
    input.version = 2
    input.gaps.push({ id: 'gap2', goalIds: ['g-second'], kind: 'user_fact', detail: '第二条金额待确认' })
    input.coverage[1]!.gapIds.push('gap2')

    expect(applyTaskPatch(validateTaskMaterial(input), {
      baseVersion: 1, values: [], goals: [], gaps: [], resolvedGapIds: [],
    })).toEqual({ kind: 'stale' })
    const patched = applyTaskPatch(validateTaskMaterial(input), {
      baseVersion: 2,
      values: [{ id: 'v-second', revision: 2, value: '480', source: 'user' }],
      goals: [], gaps: [], resolvedGapIds: ['gap2'],
    })
    expect(patched).toMatchObject({ kind: 'applied', changedGoalIds: ['g-second'], material: { version: 3 } })
    if (patched.kind === 'applied') {
      expect(patched.material.gaps).toEqual([])
      expect(patched.material.values.find(value => value.id === 'v-second')?.revision).toBe(2)
    }
  })

  it('propagates a changed value through dependent goals without invalidating independent goals', () => {
    const input = material()
    input.goals.push({ id: 'g-independent', outcome: '备注存在', objectRef: '备注', dependsOn: [], valueRefs: [], hints: ['备注'] })
    input.coverage.push({ requirement: '备注存在', goalIds: ['g-independent'], gapIds: [] })
    const patched = applyTaskPatch(validateTaskMaterial(input), {
      baseVersion: 1,
      values: [{ id: 'v-first', revision: 2, value: '554', source: 'user correction' }],
      goals: [], gaps: [], resolvedGapIds: [],
    })
    expect(patched).toMatchObject({ kind: 'applied', changedGoalIds: ['g-first', 'g-second'] })
  })

  it('keeps a gap-only requirement covered by its goal after the user answers', () => {
    const input = material()
    input.gaps.push({
      id: 'gap-title', goalIds: ['g-first'], kind: 'user_fact', detail: '需要标题',
      question: { text: '标题是什么？', options: [{ id: 'suggested', label: '第一条对象' }] },
    })
    input.coverage.push({ requirement: '标题文本', goalIds: [], gapIds: ['gap-title'] })
    const parsed = validateTaskMaterial(input)
    const patch = { baseVersion: parsed.version, values: [], goals: [], gaps: [], resolvedGapIds: ['gap-title'] }

    const result = applyTaskPatch(parsed, patch!)

    expect(result).toMatchObject({ kind: 'applied', material: {
      gaps: [], coverage: expect.arrayContaining([{ requirement: '标题文本', goalIds: ['g-first'], gapIds: [] }]),
    } })
  })


})


it('rejects a field-state goal without values or a genuine missing-value gap', () => {
  const input = material()
  input.goals.push({ id: 'unchanged', outcome: 'Keep note unchanged', objectRef: 'note', dependsOn: [], valueRefs: [], hints: [], completion: 'field_state' })
  expect(() => validateTaskMaterial(input)).toThrow('Field-state goal has no value or gap')
})

it('preserves, replaces and explicitly clears goal constraints through a partial patch', () => {
  const initial = material()
  initial.goals[1]!.dependsOn = []
  const constraints = [{ text: 'Use Workspace A only', source: 'user-request' }]
  const parsed = validateTaskMaterial({ ...initial, goals: [
    { ...initial.goals[0]!, constraints }, initial.goals[1]!,
  ] })
  const { constraints: _constraints, ...oldFormatGoal } = parsed.goals[0]!
  const keep = applyTaskPatch(parsed, {
    baseVersion: 1, goals: [{ ...oldFormatGoal, outcome: 'Update first object amount' }],
    values: [], gaps: [], resolvedGapIds: [],
  })
  expect(keep.kind).toBe('applied')
  if (keep.kind !== 'applied') return
  expect(keep.material.goals[0]!.constraints).toEqual(constraints)
  const replacement = [{ text: 'Use Workspace B only', source: 'user-answer' }]
  const updated = applyTaskPatch(keep.material, {
    baseVersion: 2, goals: [{ ...keep.material.goals[0]!, constraints: replacement }],
    values: [], gaps: [], resolvedGapIds: [],
  })
  expect(updated.kind).toBe('applied')
  if (updated.kind !== 'applied') return
  expect(updated.material.goals[0]!.constraints).toEqual(replacement)
  expect(updated.changedGoalIds).toEqual(['g-first'])
  expect(updated.material.goals[1]).toEqual(parsed.goals[1])
  expect(applyTaskPatch(updated.material, { baseVersion: 1, goals: [], values: [], gaps: [], resolvedGapIds: [] })).toEqual({ kind: 'stale' })
  const cleared = applyTaskPatch(updated.material, {
    baseVersion: 3, goals: [{ ...updated.material.goals[0]!, constraints: [] }],
    values: [], gaps: [], resolvedGapIds: [],
  })
  expect(cleared.kind === 'applied' && cleared.material.goals[0]!.constraints).toEqual([])
})

it.each([{ text: '', source: 'user-request' }, { text: 'Use A', source: '' }, { text: 'x'.repeat(501), source: 'user-request' }])(
  'rejects malformed goal constraints without accepting an unconstrained replacement: %j', constraint => {
    const input = material()
    expect(() => validateTaskMaterial({ ...input, goals: [{ ...input.goals[0], constraints: [constraint] }, input.goals[1]] })).toThrow()
  },
)

it.each(['last-reference', 'other-goal', 'question-option', 'explicit-orphan', 'new-orphan'] as const)(
  'retires an old value only when PLAN explicitly removes its last reference: %s', kind => {
    const input = material()
    if (kind === 'other-goal') {
      input.goals[1]!.valueRefs.push('v-first')
      input.goals[1]!.fieldIntents!.push({ id: 'alias', meaning: 'Other field', valueRef: 'v-first' })
    }
    if (kind === 'question-option') input.gaps.push({ id: 'gap', goalIds: ['g-second'], kind: 'user_fact', detail: 'Choose existing value',
      question: { text: 'Which value?', options: [{ id: 'first', label: 'First', valueRef: 'v-first' }] } })
    const original = validateTaskMaterial(input)
    const snapshot = structuredClone(original)
    const patch = { baseVersion: 1, goals: [{ ...input.goals[0]!, valueRefs: ['v-second'],
      fieldIntents: [{ id: 'intent-first', meaning: 'Amount', valueRef: 'v-second' }] }],
      values: kind === 'explicit-orphan' ? [input.values[0]!] : kind === 'new-orphan' ? [{ id: 'unused', revision: 1, value: 'x', source: 'plan' }] : [],
      gaps: [], resolvedGapIds: [] }
    if (kind === 'explicit-orphan' || kind === 'new-orphan') expect(() => applyTaskPatch(original, patch)).toThrow('Unreferenced task value')
    else {
      const result = applyTaskPatch(original, patch)
      expect(result.kind).toBe('applied')
      if (result.kind === 'applied') expect(result.material.values.map(v => v.id)).toEqual(kind === 'last-reference' ? ['v-second'] : ['v-first', 'v-second'])
    }
    expect(original).toEqual(snapshot)
  },
)
