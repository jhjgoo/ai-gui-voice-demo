import type { PageObservation, RuntimePageAction } from '../shared/protocol.js'

export type SemanticIntent = {
  kind: 'input' | 'select' | 'owned-option' | 'open' | 'click' | 'unknown'
  controlId?: string
  value?: string
  targetId?: string
}

export type SemanticProgress = 'changed' | 'unchanged' | 'unknown'

const ancestorIdentity = (page: PageObservation, leaf: PageObservation['elements'][number]): string => {
  const byId = new Map(page.elements.map(element => [element.handle.elementId, element]))
  const seen = new Set<string>()
  const ancestors: unknown[] = []
  let parent = leaf.parentHandle?.elementId
  while (parent && !seen.has(parent)) {
    seen.add(parent)
    const element = byId.get(parent)
    if (!element) { ancestors.push('missing-parent'); break }
    const row = element.role === 'row' || element.tagName === 'tr'
    ancestors.push([element.instanceId, element.role, row ? [element.rowContext, element.accessibleName] : undefined])
    parent = element.parentHandle?.elementId
  }
  return JSON.stringify(ancestors)
}

/** Progress is not correctness: only a readback of the expected value confirms a write. */
export function evaluateSemanticConfirmation(intent: SemanticIntent, before: PageObservation | undefined, after: PageObservation | undefined): 'satisfied' | 'not-observed' | 'unknown' {
  if (!before || !after || before.page.documentId !== after.page.documentId) return 'unknown'
  if (!['input', 'select', 'owned-option'].includes(intent.kind) || intent.value === undefined) return 'unknown'
  const previous = before.elements.filter(e => intent.controlId
    ? e.control?.id === intent.controlId : e.handle.elementId === intent.targetId)
  const instanceId = previous.length === 1 ? previous[0]!.instanceId : undefined
  const current = after.elements.filter(e => intent.controlId ? e.control?.id === intent.controlId
    : instanceId ? e.instanceId === instanceId : e.handle.elementId === intent.targetId)
  if (previous.length !== 1 || current.length !== 1) return 'unknown'
  const b = previous[0]!, a = current[0]!
  if (b.handle.documentId !== a.handle.documentId) return 'unknown'
  if (b.instanceId || a.instanceId) {
    if (!b.instanceId || b.instanceId !== a.instanceId) return 'unknown'
  } else if (!intent.controlId && b.handle.elementId !== a.handle.elementId) return 'unknown'
  if (b.control?.groupId !== a.control?.groupId || b.control?.label !== a.control?.label) return 'unknown'
  if (ancestorIdentity(before, b) !== ancestorIdentity(after, a)) return 'unknown'
  const value = a.control?.value ?? a.value
  return value === undefined ? 'unknown' : String(value) === intent.value ? 'satisfied' : 'not-observed'
}

const elementByHandle = (observation: PageObservation | undefined, action: RuntimePageAction) =>
  action.target && observation?.elements.find(e => e.handle.elementId === action.target!.elementId)

export function semanticIntentFor(action: RuntimePageAction, before?: PageObservation): SemanticIntent {
  const target = elementByHandle(before, action)
  const controlId = target?.control?.id ?? target?.optionFor
  if (action.type === 'input' || action.type === 'select') return { kind: action.type, controlId, value: action.value, targetId: target?.handle.elementId }
  if (target?.role === 'option' || target?.optionFor) return { kind: 'owned-option', controlId, value: target.accessibleName ?? (target.value != null ? String(target.value) : undefined), targetId: target?.handle.elementId }
  if ((action.type === 'click' || action.type === 'pressKey') && target?.role === 'combobox') return { kind: 'open', controlId: target.control?.id, targetId: target.handle.elementId }
  return { kind: action.type === 'click' ? 'click' : 'unknown', controlId, targetId: target?.handle.elementId }
}

export function evaluateSemanticProgress(intent: SemanticIntent, before: PageObservation | undefined, after: PageObservation | undefined): SemanticProgress {
  if (!before || !after) return 'unknown'
  const control = intent.controlId
  if (control) {
    const b = before.elements.find(e => e.control?.id === control)
    const a = after.elements.find(e => e.control?.id === control)
    if (intent.kind === 'input' || intent.kind === 'select' || intent.kind === 'owned-option') {
      const previous = b?.control?.value ?? b?.value, current = a?.control?.value ?? a?.value
      if (previous === undefined || current === undefined) return 'unknown'
      if (current !== previous) return 'changed'
      return 'unchanged'
    }
    if (intent.kind === 'open') {
      if (b?.state?.expanded !== true && a?.state?.expanded === true) return 'changed'
      const beforeOwned = before.elements.filter(e => e.optionFor === control).map(e => e.accessibleName ?? e.handle.elementId)
      const afterOwned = after.elements.filter(e => e.optionFor === control).map(e => e.accessibleName ?? e.handle.elementId)
      if (afterOwned.some(v => !beforeOwned.includes(v))) return 'changed'
      return 'unchanged'
    }
  }
  if (intent.kind === 'open') {
    const b = before.elements.find(e => e.handle.elementId === intent.targetId)
    const a = after.elements.find(e => e.handle.elementId === intent.targetId)
    if (b?.state?.expanded !== true && a?.state?.expanded === true) return 'changed'
    if (before.page.documentId === after.page.documentId && before.content !== after.content) return 'changed'
    if ((after.interactionRegions?.length ?? 0) > (before.interactionRegions?.length ?? 0)) return 'changed'
    return 'unchanged'
  }
  if (intent.kind === 'click') {
    if (before.page.documentId !== after.page.documentId) return 'unknown'
    return before.content !== after.content ? 'changed' : 'unchanged'
  }
  return 'unknown'
}
