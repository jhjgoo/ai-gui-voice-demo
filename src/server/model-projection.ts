import type { ElementHandle, PageObservation } from '../shared/page-protocol.js'
import { createHash } from 'node:crypto'
import { buildPageActionIndex } from './page-action-index.js'

export type ModelElement = {
  id: string
  role?: string
  inputType?: string
  name?: string
  value?: unknown
  state?: PageObservation['elements'][number]['state']
  actions: string[]
  source?: string
  parent?: string
  choices?: PageObservation['elements'][number]['choices']
  field?: PageObservation['elements'][number]['control']
  optionFor?: string
  requiresAuthorization?: true
}

export type ModelPageProjection = {
  page: {
    url: string
    title: string
    revision: number
    documentId: string
    observationId: string
    temporalContext?: PageObservation['page']['temporalContext']
  }
  state: PageObservation['state']
  content?: string
  elements: ModelElement[]
}

export type ModelActionScope = {
  id: string
  role?: string
  tagName: string
  name?: string
  rowContext?: string
  candidateCount: number
  actions: Partial<Record<string, number>>
}

export type AgentPageProjection = ModelPageProjection & {
  actionSpace?: {
    mode: 'scoped'
    partial: true
    originalCount: number
    shownCount: number
    omittedCount: number
    selectedScopeIds: string[]
    scopes: ModelActionScope[]
  }
}

export type AgentPageProjectionMode = 'bounded' | 'complete'

export type ObservationDelta = {
  added: Array<{ key: string; role?: string; name?: string; value?: unknown }>
  removed: Array<{ key: string; role?: string; name?: string }>
  changed: Array<{ key: string; before?: unknown; after?: unknown }>
}

const modelActions = new Set(['click', 'input', 'select', 'scroll', 'pressKey', 'focus'])

export const isModelElement = (element: PageObservation['elements'][number]): boolean =>
  (element.availableActions ?? []).some((action) => modelActions.has(action))

const projectPageObservationFromIndex = (
  observation: PageObservation,
  index: ReturnType<typeof buildPageActionIndex>,
): ModelPageProjection => {
  const targets = index.targets.filter(({ actions }) => actions.some((action) => modelActions.has(action)))
  const visibleIds = new Set(targets.map(({ id }) => id))
  const targetIdsByElement = new Map(targets.map(({ id, element }) => [
    `${element.handle.documentId}:${element.handle.elementId}`,
    id,
  ]))
  const elements = targets.map(({ id, element, actions }) => {
    const parent = element.parentHandle
      ? targetIdsByElement.get(`${element.parentHandle.documentId}:${element.parentHandle.elementId}`)
      : undefined
    return {
      id,
      ...(element.role && element.role !== element.tagName ? { role: element.role } : {}),
      ...(element.inputType ? { inputType: element.inputType } : {}),
      ...(element.accessibleName ? { name: element.accessibleName.slice(0, 160) } : {}),
      ...(element.value !== undefined ? { value: element.value } : {}),
      ...(element.state && Object.keys(element.state).length ? { state: element.state } : {}),
      actions: actions.filter((action) => modelActions.has(action)),
      ...(element.affordances?.[0]?.source ? { source: element.affordances[0].source } : {}),
      ...(parent && visibleIds.has(parent) ? { parent } : {}),
      ...(element.choices?.length ? { choices: element.choices.slice(0, 20).map((choice) => ({ ...choice, text: choice.text.slice(0, 120) })) } : {}),
      ...(element.control ? { field: element.control } : {}),
      ...(element.optionFor ? { optionFor: element.optionFor } : {}),
      ...(element.requiresUserAuthorization === true ? { requiresAuthorization: true as const } : {}),
    } satisfies ModelElement
  })
  return {
    page: {
      url: observation.page.url,
      title: observation.page.title,
      revision: observation.page.pageRevision,
      documentId: observation.page.documentId,
      observationId: observation.page.observationId,
      ...(observation.page.temporalContext ? { temporalContext: observation.page.temporalContext } : {}),
    },
    state: observation.state,
    ...(observation.content ? { content: observation.content.slice(0, 1_000) } : {}),
    elements,
  }
}

export const projectPageObservation = (observation: PageObservation): ModelPageProjection =>
  projectPageObservationFromIndex(observation, buildPageActionIndex(observation))

const AGENT_COMPACT_TARGET_THRESHOLD = 100

/**
 * AgentPolicy view of a complete action index. Large pages are reduced only
 * when real structural ancestors form at least two disjoint target groups.
 * The caller can expand advertised scope IDs without another page observation.
 */
export const projectAgentPageObservation = (
  observation: PageObservation,
  selectedScopeIds: string[] = [],
  mode: AgentPageProjectionMode = 'bounded',
): AgentPageProjection => {
  const index = buildPageActionIndex(observation)
  const complete = projectPageObservationFromIndex(observation, index)
  if (mode === 'complete') return complete
  if (complete.elements.length <= AGENT_COMPACT_TARGET_THRESHOLD) return complete

  const modelIds = new Set(complete.elements.map(({ id }) => id))
  const groups = new Map<string, string[]>()
  const unscoped = new Set<string>()
  for (const target of index.targets) {
    if (!modelIds.has(target.id)) continue
    const scope = index.nearestScope(target.element)
    if (!scope) {
      unscoped.add(target.id)
      continue
    }
    const ids = groups.get(scope.id) ?? []
    ids.push(target.id)
    groups.set(scope.id, ids)
  }
  if (groups.size < 2 || unscoped.size > AGENT_COMPACT_TARGET_THRESHOLD) return complete

  const scopeById = new Map(index.scopes.map((scope) => [scope.id, scope]))
  const validSelectedScopeIds = [...new Set(selectedScopeIds)].filter((id) => groups.has(id))
  const visibleIds = new Set(unscoped)
  for (const scopeId of validSelectedScopeIds) {
    for (const id of groups.get(scopeId) ?? []) visibleIds.add(id)
  }
  const modelElementById = new Map(complete.elements.map((element) => [element.id, element]))
  const scopes = [...groups].map(([id, candidateIds]) => {
    const element = scopeById.get(id)!.element
    const actions: Record<string, number> = {}
    for (const candidateId of candidateIds) {
      const candidate = modelElementById.get(candidateId)
      for (const action of candidate?.actions ?? []) actions[action] = (actions[action] ?? 0) + 1
    }
    return {
      id,
      ...(element.role ? { role: element.role } : {}),
      tagName: element.tagName,
      ...(element.accessibleName ? { name: element.accessibleName.slice(0, 160) } : {}),
      ...(element.rowContext ? { rowContext: element.rowContext.slice(0, 160) } : {}),
      candidateCount: candidateIds.length,
      actions,
    }
  })
  const elements = complete.elements.filter(({ id }) => visibleIds.has(id))
  const scoped: AgentPageProjection = {
    ...complete,
    elements,
    actionSpace: {
      mode: 'scoped', partial: true,
      originalCount: complete.elements.length,
      shownCount: elements.length,
      omittedCount: complete.elements.length - elements.length,
      selectedScopeIds: validSelectedScopeIds,
      scopes,
    },
  }
  return Buffer.byteLength(JSON.stringify(scoped), 'utf8') < Buffer.byteLength(JSON.stringify(complete), 'utf8')
    ? scoped
    : complete
}

export const modelAliasesFor = (observation: PageObservation): Map<string, ElementHandle> => {
  const index = buildPageActionIndex(observation)
  return new Map(index.targets
    .filter(({ actions }) => actions.some((action) => modelActions.has(action)))
    .map(({ id, element }) => [id, element.handle]))
}

type StableElement = {
  key: string
  role?: string
  inputType?: string
  name?: string
  value?: unknown
  state?: ModelElement['state']
  actions: string[]
  choices?: ModelElement['choices']
  field?: ModelElement['field']
  optionFor?: string
  requiresAuthorization?: true
}

const stableElements = (projection: ModelPageProjection): StableElement[] => {
  const occurrences = new Map<string, number>()
  return projection.elements.map((element) => {
    const fact = JSON.stringify([element.role ?? '', element.field?.id ?? element.optionFor ?? element.name ?? ''])
    const ordinal = occurrences.get(fact) ?? 0
    occurrences.set(fact, ordinal + 1)
    return {
      key: `${fact}:${ordinal}`,
      ...(element.role ? { role: element.role } : {}),
      ...(element.inputType ? { inputType: element.inputType } : {}),
      ...(element.name ? { name: element.name } : {}),
      ...(element.value !== undefined ? { value: element.value } : {}),
      ...(element.state ? { state: element.state } : {}),
      actions: element.actions,
      ...(element.choices ? { choices: element.choices } : {}),
      ...(element.field ? { field: element.field } : {}),
      ...(element.optionFor ? { optionFor: element.optionFor } : {}),
      ...(element.requiresAuthorization ? { requiresAuthorization: true as const } : {}),
    }
  })
}

const stableProjection = (projection: ModelPageProjection) => ({
  url: projection.page.url,
  title: projection.page.title,
  state: projection.state,
  content: projection.content,
  elements: stableElements(projection),
})

export const progressFingerprint = (projection: ModelPageProjection): string =>
  createHash('sha256').update(JSON.stringify(stableProjection(projection))).digest('hex')

export const diffObservation = (
  before: ModelPageProjection,
  after: ModelPageProjection,
): ObservationDelta => {
  const beforeElements = new Map(stableElements(before).map((element) => [element.key, element]))
  const afterElements = new Map(stableElements(after).map((element) => [element.key, element]))
  const added = [...afterElements.values()]
    .filter((element) => !beforeElements.has(element.key))
    .slice(0, 20)
    .map(({ key, role, name, value }) => ({ key, ...(role ? { role } : {}), ...(name ? { name } : {}), ...(value !== undefined ? { value } : {}) }))
  const removed = [...beforeElements.values()]
    .filter((element) => !afterElements.has(element.key))
    .slice(0, 20)
    .map(({ key, role, name }) => ({ key, ...(role ? { role } : {}), ...(name ? { name } : {}) }))
  const changed = [...afterElements.values()]
    .flatMap((element) => {
      const previous = beforeElements.get(element.key)
      if (!previous) return []
      const previousState = { inputType: previous.inputType, value: previous.value, state: previous.state, actions: previous.actions, choices: previous.choices, field: previous.field, optionFor: previous.optionFor, requiresAuthorization: previous.requiresAuthorization }
      const currentState = { inputType: element.inputType, value: element.value, state: element.state, actions: element.actions, choices: element.choices, field: element.field, optionFor: element.optionFor, requiresAuthorization: element.requiresAuthorization }
      return JSON.stringify(previousState) === JSON.stringify(currentState)
        ? []
        : [{ key: element.key, before: previous.value, after: element.value }]
    })
    .slice(0, 20)
  return { added, removed, changed }
}
