import { z } from 'zod'

const idSchema = z.string().trim().regex(/^[a-zA-Z0-9_-]{1,64}$/)

export const taskValueSchema = z.object({
  id: idSchema,
  revision: z.number().int().positive(),
  value: z.string().max(8_000).describe('The literal content that the user wants in a field or saved object. When assigning a field to an existing entity, keep that entity name or identifier here, with no shortening or hypothetical identity questions. Empty or unopened option lists do not erase a supplied target value. Locator-only text naming the object being edited is not a value.'),
  source: z.string().trim().min(1).max(500).describe('Short provenance label such as user-request or page-evidence. Do not quote or copy the source sentence.'),
}).strict()

export const taskFieldIntentSchema = z.object({
  id: idSchema,
  meaning: z.string().trim().min(1).max(500),
  valueRef: idSchema,
}).strict()

export const taskGoalSchema = z.object({
  id: idSchema,
  outcome: z.string().trim().min(1).max(1_000),
  objectRef: z.string().trim().min(1).max(500),
  constraints: z.array(z.object({
    text: z.string().trim().min(1).max(500),
    source: z.string().trim().min(1).max(500),
  }).strict()).max(24).optional().describe('Current user constraints on this goal, with short provenance labels. Include [] when none. These govern actions, not field values or missing facts. In a patch, replace the array explicitly; omission preserves previous constraints.'),
  dependsOn: z.array(idSchema).max(24),
  valueRefs: z.array(idSchema).max(24).describe('Every exact user value that must appear in this goal page state. A required value may not exist only in outcome or hints.'),
  fieldIntents: z.array(taskFieldIntentSchema).max(24).optional().describe('Semantic fields required by this goal, each explicitly bound to one valueRef. Omit only for legacy material or action-only goals.'),
  hints: z.array(z.string().trim().min(1).max(500)).max(24).describe('Semantic field-to-value hints. Each value named in a hint must already be present in values and valueRefs; never invent browser operations.'),
  completion: z.enum(['field_state', 'object_state']).optional().describe('field_state: requested field edits or selections, proven by the field value and any selection/readback evidence required by that control. object_state: a requested saved/created record or structural page result. Selecting an existing entity as a field value is field_state, not creating that entity.'),
}).strict()

export const taskGapSchema = z.object({
  id: idSchema,
  goalIds: z.array(idSchema).max(24),
  kind: z.enum(['user_fact', 'page_evidence', 'generated_value', 'plan']),
  detail: z.string().trim().min(1).max(1_000),
  question: z.object({
    text: z.string().trim().min(1).max(500),
    options: z.array(z.object({
      id: idSchema,
      label: z.string().trim().min(1).max(160),
      valueRef: idSchema.optional(),
    }).strict()).max(12),
  }).strict().optional(),
}).strict()

export const taskMaterialSchema = z.object({
  version: z.number().int().positive(),
  request: z.string().trim().min(1).max(8_000),
  values: z.array(taskValueSchema).max(64),
  goals: z.array(taskGoalSchema).min(1).max(64),
  gaps: z.array(taskGapSchema).max(64),
  coverage: z.array(z.object({
    requirement: z.string().trim().min(1).max(1_000),
    goalIds: z.array(idSchema).max(24),
    gapIds: z.array(idSchema).max(24),
  }).strict()).min(1).max(64).describe('Coverage of positive requested outcomes only. Each row must link at least one existing goalId or gapId; the two lists cannot both be empty. Do not add rows for prohibitions, stopping conditions, safeguards or review: preserve those in the affected goal.constraints instead.'),
}).strict()

export type TaskValue = z.infer<typeof taskValueSchema>
export type TaskFieldIntent = z.infer<typeof taskFieldIntentSchema>
export type TaskGoal = z.infer<typeof taskGoalSchema>
export type TaskGap = z.infer<typeof taskGapSchema>
export type TaskMaterial = z.infer<typeof taskMaterialSchema>

export const taskPatchSchema = z.object({
  baseVersion: z.number().int().positive(),
  values: z.array(taskValueSchema).max(64),
  goals: z.array(taskGoalSchema).max(64),
  gaps: z.array(taskGapSchema).max(64),
  resolvedGapIds: z.array(idSchema).max(64),
}).strict()

export type TaskPatch = z.infer<typeof taskPatchSchema>

export type TaskMaterialIssue = { code: string; path: string; message: string; ref?: string }
export class TaskMaterialValidationError extends Error {
  constructor(readonly issues: TaskMaterialIssue[]) { super(issues.map(issue => issue.message).join('; ')) }
}

const referencedValueIds = (material: Pick<TaskMaterial, 'goals' | 'gaps'>) => new Set([
  ...material.goals.flatMap(goal => goal.valueRefs),
  ...material.gaps.flatMap(gap => gap.question?.options.flatMap(option => option.valueRef ? [option.valueRef] : []) ?? []),
])

export const validateTaskMaterial = (input: unknown): TaskMaterial => {
  const parsed = taskMaterialSchema.safeParse(input)
  if (!parsed.success) throw new TaskMaterialValidationError(parsed.error.issues.map(issue => ({
    code: issue.code, path: issue.path.join('.'), message: issue.message,
  })))
  const material = parsed.data
  const issues: TaskMaterialIssue[] = []
  const issue = (code: string, path: string, message: string, ref?: string) => issues.push({ code, path, message, ...(ref ? { ref } : {}) })
  const unique = (name: string, entries: Array<{ id: string }>) => {
    const seen = new Set<string>()
    entries.forEach((entry, index) => {
      if (seen.has(entry.id)) issue('DUPLICATE_ID', `${name}.${index}.id`, `Duplicate ${name} id`, entry.id)
      seen.add(entry.id)
    })
  }
  unique('value', material.values); unique('goal', material.goals); unique('gap', material.gaps)
  unique('field intent', material.goals.flatMap(goal => goal.fieldIntents ?? []))
  const values = new Set(material.values.map(value => value.id))
  const goals = new Map(material.goals.map(goal => [goal.id, goal]))
  const gaps = new Set(material.gaps.map(gap => gap.id))
  material.goals.forEach((goal, gi) => {
    if (goal.completion === 'field_state' && !goal.valueRefs.length
      && !material.gaps.some(gap => !gap.goalIds.length || gap.goalIds.includes(goal.id)))
      issue('EMPTY_FIELD_STATE', `goals.${gi}.valueRefs`, 'Field-state goal has no value or gap; express a real field value or an observable structural outcome', goal.id)
    goal.valueRefs.forEach((ref, ri) => { if (!values.has(ref)) issue('UNKNOWN_VALUE_REF', `goals.${gi}.valueRefs.${ri}`, `Unknown value reference in ${goal.id}`, ref) })
    goal.fieldIntents?.forEach((intent, ii) => {
      if (!values.has(intent.valueRef)) issue('UNKNOWN_VALUE_REF', `goals.${gi}.fieldIntents.${ii}.valueRef`, `Unknown field intent value reference in ${goal.id}`, intent.valueRef)
      if (!goal.valueRefs.includes(intent.valueRef)) issue('INTENT_OUTSIDE_GOAL', `goals.${gi}.fieldIntents.${ii}.valueRef`, `Field intent value is outside ${goal.id}`, intent.valueRef)
    })
    if (goal.fieldIntents && goal.valueRefs.some(ref => !goal.fieldIntents!.some(intent => intent.valueRef === ref)))
      issue('MISSING_INTENT', `goals.${gi}.fieldIntents`, `Missing field intent in ${goal.id}`)
    goal.dependsOn.forEach((ref, ri) => { if (!goals.has(ref)) issue('UNKNOWN_GOAL_REF', `goals.${gi}.dependsOn.${ri}`, `Unknown goal dependency in ${goal.id}`, ref) })
  })
  material.gaps.forEach((gap, gi) => {
    gap.goalIds.forEach((ref, ri) => { if (!goals.has(ref)) issue('UNKNOWN_GOAL_REF', `gaps.${gi}.goalIds.${ri}`, `Unknown goal reference in ${gap.id}`, ref) })
    gap.question?.options.forEach((option, oi) => {
      if (option.valueRef && !values.has(option.valueRef)) issue('UNKNOWN_QUESTION_VALUE_REF', `gaps.${gi}.question.options.${oi}.valueRef`, `Unknown question value reference in ${gap.id}`, option.valueRef)
    })
  })
  material.coverage.forEach((row, ri) => {
    if (!row.goalIds.length && !row.gapIds.length) issue('UNCOVERED_REQUIREMENT', `coverage.${ri}`, `Uncovered requirement: ${row.requirement}`)
    if (row.goalIds.some(ref => !goals.has(ref)) || row.gapIds.some(ref => !gaps.has(ref))) issue('INVALID_COVERAGE_REF', `coverage.${ri}`, `Invalid coverage reference: ${row.requirement}`)
  })
  const referenced = referencedValueIds(material)
  material.values.forEach((value, index) => { if (!referenced.has(value.id)) issue('UNREFERENCED_VALUE', `values.${index}.id`, 'Unreferenced task value', value.id) })
  const complete = new Set<string>()
  const visit = (id: string, path: Set<string>): void => {
    if (path.has(id)) { issue('CYCLIC_GOAL_DEPENDENCY', 'goals', `Cyclic goal dependency: ${id}`, id); return }
    if (complete.has(id) || !goals.has(id)) return
    const next = new Set(path).add(id)
    for (const ref of goals.get(id)!.dependsOn) visit(ref, next)
    complete.add(id)
  }
  for (const id of goals.keys()) visit(id, new Set())
  if (issues.length) throw new TaskMaterialValidationError(issues)
  return material
}

export const readyTaskGoals = (
  material: TaskMaterial,
  completedGoalIds: ReadonlySet<string>,
  resolvedGapIds: ReadonlySet<string>,
): TaskGoal[] => {
  const valueIds = new Set(material.values.map(({ id }) => id))
  return material.goals.filter((goal) =>
    !completedGoalIds.has(goal.id)
    && goal.dependsOn.every((id) => completedGoalIds.has(id))
    && material.gaps.every((gap) => gap.kind === 'page_evidence'
      || gap.kind === 'user_fact' && !gap.question && goal.valueRefs.length === 0
      || gap.question?.options.length === 1 && Boolean(gap.question.options[0]?.valueRef && valueIds.has(gap.question.options[0].valueRef))
      || !gap.goalIds.includes(goal.id)
      || resolvedGapIds.has(gap.id)))
}

export type TaskExecutionGoal = TaskGoal & {
  value?: string
  valueSource?: string
}

export const taskMaterialToExecutionGoals = (material: TaskMaterial): TaskExecutionGoal[] => {
  const values = new Map(material.values.map((value) => [value.id, value]))
  return material.goals.map((goal) => {
    const primary = goal.valueRefs.length === 1 ? values.get(goal.valueRefs[0]!) : undefined
    return {
      ...goal,
      ...(primary ? { value: primary.value, valueSource: primary.source } : {}),
    }
  })
}

const upsertById = <T extends { id: string }>(current: T[], patch: T[]): T[] => {
  const values = new Map(current.map(value => [value.id, value]))
  for (const value of patch) values.set(value.id, value)
  return [...values.values()]
}

export type TaskPatchResult =
  | { kind: 'stale' }
  | { kind: 'applied'; material: TaskMaterial; changedGoalIds: string[] }

export const applyTaskPatch = (material: TaskMaterial, patch: TaskPatch): TaskPatchResult => {
  if (patch.baseVersion !== material.version) return { kind: 'stale' }
  const oldValues = new Map(material.values.map(value => [value.id, value]))
  for (const value of patch.values) {
    const previous = oldValues.get(value.id)
    if (previous && value.revision <= previous.revision && JSON.stringify(value) !== JSON.stringify(previous)) {
      throw new TaskMaterialValidationError([{ code: 'STALE_VALUE_REVISION', path: `values.${patch.values.indexOf(value)}.revision`, message: `Value revision must increase: ${value.id}`, ref: value.id }])
    }
  }
  const resolved = new Set(patch.resolvedGapIds)
  const goals = upsertById(material.goals, patch.goals.map(goal => {
    const previous = material.goals.find(candidate => candidate.id === goal.id)
    return goal.constraints === undefined && previous?.constraints !== undefined
      ? { ...goal, constraints: previous.constraints } : goal
  }))
  const mergedGaps = upsertById(material.gaps, patch.gaps)
  const gaps = mergedGaps.filter(gap => !resolved.has(gap.id))
  const previousRefs = referencedValueIds(material)
  const currentRefs = referencedValueIds({ goals, gaps })
  const explicitValues = new Set(patch.values.map(value => value.id))
  // Whole-goal/gap replacement can retire a value's last reference. Do not hide
  // new or explicitly reintroduced orphan values from the validator.
  const values = upsertById(material.values, patch.values).filter(value =>
    !previousRefs.has(value.id) || currentRefs.has(value.id) || explicitValues.has(value.id))
  const oldGoalIds = new Set(material.goals.map(goal => goal.id))
  const oldGapIds = new Set(material.gaps.map(gap => gap.id))
  const gapsById = new Map(mergedGaps.map(gap => [gap.id, gap]))
  const coverage = material.coverage.map(row => ({
    ...row,
    goalIds: [...new Set([...row.goalIds, ...row.gapIds
      .filter(id => resolved.has(id))
      .flatMap(id => gapsById.get(id)?.goalIds ?? [])])],
    gapIds: row.gapIds.filter(id => !resolved.has(id)),
  }))
  for (const goal of patch.goals) {
    if (!oldGoalIds.has(goal.id)) coverage.push({ requirement: goal.outcome, goalIds: [goal.id], gapIds: [] })
  }
  for (const gap of patch.gaps) {
    if (!oldGapIds.has(gap.id) && !resolved.has(gap.id)) coverage.push({ requirement: gap.detail, goalIds: [], gapIds: [gap.id] })
  }
  const next = validateTaskMaterial({ ...material, version: material.version + 1, values, goals, gaps, coverage })
  const changedValues = new Set(patch.values.filter(value => JSON.stringify(oldValues.get(value.id)) !== JSON.stringify(value)).map(value => value.id))
  const changed = new Set<string>()
  for (const goal of next.goals) {
    const old = material.goals.find(candidate => candidate.id === goal.id)
    if (!old || JSON.stringify(old) !== JSON.stringify(goal) || goal.valueRefs.some(id => changedValues.has(id))) changed.add(goal.id)
  }
  for (const gap of material.gaps) if (resolved.has(gap.id)) gap.goalIds.forEach(id => changed.add(id))
  for (const gap of patch.gaps) gap.goalIds.forEach(id => changed.add(id))
  for (let index = 0; index < next.goals.length; index++) {
    for (const goal of next.goals) if (goal.dependsOn.some(id => changed.has(id))) changed.add(goal.id)
  }
  return { kind: 'applied', material: next, changedGoalIds: next.goals.filter(goal => changed.has(goal.id)).map(goal => goal.id) }
}

type LegacyPlan = {
  goal: string
  facts?: Array<{ id: string; value: string; dataType?: string; source: string }>
  operations?: Array<{
    id: string
    kind?: string
    semanticName: string
    scope?: string
    dependsOn: string[]
    valueRef?: string
    status?: string
    expected?: { kind?: string; semanticName?: string }
  }>
  slots?: Array<{
    id: string
    semanticName: string
    scope?: string
    value: string
    source?: string
    dependsOn: string[]
    status?: string
  }>
  unresolved: string[]
}

/** Compatibility is one-way: legacy operations become goals and are discarded. */
export const legacyPlanToTaskMaterial = (plan: LegacyPlan, request = plan.goal): TaskMaterial => {
  const values = new Map<string, TaskValue>()
  for (const fact of plan.facts ?? []) {
    values.set(fact.id, { id: fact.id, revision: 1, value: fact.value, source: fact.source })
  }
  const sourceGoals = plan.operations ?? plan.slots ?? []
  const goals: TaskGoal[] = sourceGoals.map((item) => {
    let valueRefs: string[] = []
    if ('valueRef' in item && item.valueRef) valueRefs = [item.valueRef]
    else if ('value' in item && item.value !== '') {
      const valueId = `value_${item.id}`
      values.set(valueId, { id: valueId, revision: 1, value: item.value, source: item.source || 'legacy-plan' })
      valueRefs = [valueId]
    }
    const expected = 'expected' in item ? item.expected?.semanticName : undefined
    return {
      id: item.id,
      outcome: expected ? `${expected} visible` : valueRefs.length ? `${item.semanticName} has the prepared value` : item.semanticName,
      objectRef: item.semanticName,
      dependsOn: item.dependsOn,
      valueRefs,
      ...(valueRefs.length ? { fieldIntents: [{
        id: `intent_${item.id}`.slice(0, 64),
        meaning: item.semanticName,
        valueRef: valueRefs[0]!,
      }] } : {}),
      hints: [...(item.scope ? [item.scope] : []), ...(expected ? [expected] : [])],
    }
  })
  const gaps: TaskGap[] = plan.unresolved.map((detail, index) => ({
    id: `legacy_gap_${index + 1}`,
    goalIds: [],
    kind: 'plan',
    detail,
  }))
  return validateTaskMaterial({
    version: 1,
    request,
    values: [...values.values()],
    goals,
    gaps,
    coverage: [
      ...goals.map((goal) => ({ requirement: goal.outcome, goalIds: [goal.id], gapIds: [] })),
      ...gaps.map((gap) => ({ requirement: gap.detail, goalIds: [], gapIds: [gap.id] })),
    ],
  })
}
