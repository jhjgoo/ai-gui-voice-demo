import type { PageObservation, RuntimePageAction } from '../shared/protocol.js'

export type SemanticIntent = {
  kind: 'input' | 'select' | 'owned-option' | 'open' | 'click' | 'unknown'
  controlId?: string
  value?: string
  targetId?: string
}

export type SemanticProgress = 'changed' | 'unchanged' | 'unknown'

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
      if (!b?.control || !a?.control || a.control.value === undefined || b.control.value === undefined) return 'unknown'
      if (a?.control?.value !== undefined && a.control.value !== b?.control?.value) return 'changed'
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
    return b?.state?.expanded !== true && a?.state?.expanded === true ? 'changed' : 'unchanged'
  }
  return 'unknown'
}
