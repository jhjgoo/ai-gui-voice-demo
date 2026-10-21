import type { PageElement, PageObservation, RuntimePageAction } from '../shared/page-protocol.js'
import type { AgentActionEntry } from '../shared/agent-decision.js'

/** The reason a model action list was cut at a safety boundary. */
export type ActionBatchBoundary =
  | 'batch-prefix'
  | 'state-boundary'
  | 'duplicate-target'
  | 'unsafe-input'
  | 'dynamic-select'
  | 'click'
  | 'single-action'

export type CompiledActionPlan =
  | {
      kind: 'atomic'
      action: AgentActionEntry
      deferredCount: number
      boundary: ActionBatchBoundary
    }
  | {
      kind: 'batch'
      actions: AgentActionEntry[]
      deferredCount: number
      boundary: ActionBatchBoundary
    }

const handleKey = (handle: PageElement['handle']): string =>
  `${handle.documentId}:${handle.observationId}:${handle.pageRevision}:${handle.elementId}`

const isElementHandle = (value: unknown): value is PageElement['handle'] =>
  Boolean(value && typeof value === 'object'
    && typeof (value as Record<string, unknown>).documentId === 'string'
    && typeof (value as Record<string, unknown>).observationId === 'string'
    && typeof (value as Record<string, unknown>).pageRevision === 'number'
    && typeof (value as Record<string, unknown>).elementId === 'string')

const targetFor = (observation: PageObservation, action: RuntimePageAction): PageElement | undefined => {
  if (!isElementHandle(action.target)) return undefined
  const key = handleKey(action.target)
  return observation.elements.find((element) => handleKey(element.handle) === key)
}

const nativeAffordance = (element: PageElement | undefined, action: RuntimePageAction['type']): boolean =>
  element?.affordances?.some((affordance) => affordance.action === action && affordance.source === 'native') ?? false

const hasControlBoundary = (observation: PageObservation, element: PageElement): boolean => {
  if (element.role === 'combobox' || element.state?.expanded === true) return true
  if (element.relation === 'controls') return true
  return observation.elements.some((candidate) =>
    candidate.parentHandle && handleKey(candidate.parentHandle) === handleKey(element.handle)
      && candidate.relation === 'controls')
}

const inputEligible = (observation: PageObservation, action: RuntimePageAction): boolean => {
  if (action.type !== 'input') return false
  const target = targetFor(observation, action)
  if (!target || !['input', 'textarea'].includes(target.tagName.toLowerCase())) return false
  if (target.state?.disabled === true || target.state?.readOnly === true) return false
  if (hasControlBoundary(observation, target)) return false
  return nativeAffordance(target, 'input')
}

const selectEligible = (observation: PageObservation, action: RuntimePageAction): boolean => {
  if (action.type !== 'select') return false
  const target = targetFor(observation, action)
  if (!target || target.tagName.toLowerCase() !== 'select') return false
  if (target.state?.disabled === true || target.state?.readOnly === true) return false
  if (!target.choices || target.choices.length === 0) return false
  return nativeAffordance(target, 'select')
}

const safeAction = (observation: PageObservation, action: RuntimePageAction): boolean =>
  inputEligible(observation, action) || selectEligible(observation, action)

/**
 * Compile model actions into the largest safe prefix. Only native editable
 * controls and native selects can share a Runtime batch. Any action which may
 * open a surface, mutate structure, or otherwise cross a state boundary is
 * kept atomic and causes the remaining actions to be deferred.
 */
export function compileActionPlan(
  actions: AgentActionEntry[],
  observation: PageObservation,
): CompiledActionPlan {
  if (actions.length === 0) throw new Error('Cannot compile an empty action plan')

  const prefix: AgentActionEntry[] = []
  const targets = new Set<string>()
  let boundary: ActionBatchBoundary = 'batch-prefix'

  for (const entry of actions) {
    const action = entry.action
    if (!isElementHandle(action.target) || !safeAction(observation, action as RuntimePageAction)) {
      boundary = action.type === 'click' ? 'click'
        : action.type === 'select' ? 'dynamic-select'
        : prefix.length === 0 ? 'unsafe-input' : 'state-boundary'
      break
    }
    const target = isElementHandle(action.target) ? action.target : undefined
    const key = target ? handleKey(target) : ''
    if (!key || targets.has(key)) {
      boundary = 'duplicate-target'
      break
    }
    targets.add(key)
    prefix.push(entry)
  }

  if (prefix.length >= 2) {
    return {
      kind: 'batch',
      actions: prefix,
      deferredCount: actions.length - prefix.length,
      boundary: actions.length === prefix.length ? 'batch-prefix' : boundary,
    }
  }

  return {
    kind: 'atomic',
    action: actions[0]!,
    deferredCount: Math.max(0, actions.length - 1),
    boundary: actions.length === 1 ? 'single-action' : boundary,
  }
}
