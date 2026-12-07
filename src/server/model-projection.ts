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

export type ModelInteractionRegion = {
  id: string
  role?: string
  name?: string
  root?: string
  owner?: string
  candidateCount: number
  childScopeIds: string[]
  inspectable: boolean
  activation: 'active' | 'visible-only' | 'inactive'
  memberIds: string[]
  context: NonNullable<PageObservation['interactionRegions']>[number]['context']
  evidence: Omit<NonNullable<PageObservation['interactionRegions']>[number]['evidence'], 'expandedOwner'> & {
    expandedOwner?: string
  }
  completeness: 'complete' | 'partial' | 'deferred'
  omittedReason?: 'budget' | 'oversize' | 'inactive'
}

export type AgentPageProjection = ModelPageProjection & {
  actionSpace?: {
    mode: 'scoped' | 'complete'
    partial: boolean
    originalCount: number
    shownCount: number
    omittedCount: number
    selectedScopeIds: string[]
    scopes: ModelActionScope[]
    regions?: ModelInteractionRegion[]
    budget?: {
      targetLimit: number
      byteLimit: number
      targetCount: number
      regionBytes: number
      backgroundBytes: number
      pageBytes: number
      completePageBytes: number
      fallbackReason?: 'compact-not-smaller'
    }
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
const ACTIVE_REGION_TARGET_BUDGET = 100
const ACTIVE_REGION_BYTES_BUDGET = 32 * 1_024

const projectionBytes = (value: unknown): number => Buffer.byteLength(JSON.stringify(value), 'utf8')
const projectionHandleKey = (handle: ElementHandle): string =>
  JSON.stringify([handle.documentId, handle.observationId, handle.pageRevision, handle.elementId])

const projectAgentRegions = (
  observation: PageObservation,
  index: ReturnType<typeof buildPageActionIndex>,
  complete: ModelPageProjection,
  selectedScopeIds: string[],
  mode: AgentPageProjectionMode,
): AgentPageProjection | undefined => {
  const elementsByHandle = new Map(observation.elements.map(element => [projectionHandleKey(element.handle), element]))
  const aliases = new Map(index.targets.map(target => [projectionHandleKey(target.element.handle), target.id]))
  const modelElements = new Map(complete.elements.map(element => [element.id, element]))
  const sourceElements = new Map(index.targets.map(target => [target.id, target.element]))
  const currentHandle = (handle: ElementHandle): boolean =>
    handle.observationId === observation.page.observationId
    && handle.pageRevision === observation.page.pageRevision
    && elementsByHandle.has(projectionHandleKey(handle))
  const aliasFor = (handle: ElementHandle | undefined): string | undefined => {
    const alias = handle && currentHandle(handle) ? aliases.get(projectionHandleKey(handle)) : undefined
    return alias && modelElements.has(alias) ? alias : undefined
  }
  const groups = new Map<string, string[]>()
  const unscoped = new Set<string>()
  for (const target of index.targets) {
    if (!modelElements.has(target.id)) continue
    const scope = index.nearestScope(target.element)
    if (!scope) unscoped.add(target.id)
    else groups.set(scope.id, [...(groups.get(scope.id) ?? []), target.id])
  }
  const fullNames = (memberIds: string[]): ModelInteractionRegion['context'] =>
    memberIds.flatMap(id => {
      const source = sourceElements.get(id)!
      const context: ModelInteractionRegion['context'] = []
      if (source.accessibleName && source.accessibleName.length > 160) context.push({
        ...(source.role ? { role: source.role } : {}),
        name: source.accessibleName,
        ...(source.value !== undefined ? { value: source.value } : {}),
        ...(source.state ? { state: source.state } : {}),
      })
      for (const [choiceIndex, choice] of (source.choices ?? []).entries()) {
        if (choiceIndex >= 20 || choice.text.length > 120) context.push({
          role: 'option', name: choice.text, value: choice.value, state: { disabled: choice.disabled },
        })
      }
      return context
    })
  const regions: ModelInteractionRegion[] = (observation.interactionRegions ?? []).flatMap((region, regionIndex) => {
    if (![...region.members, ...(region.root ? [region.root] : []), ...(region.owner ? [region.owner] : []),
      ...(region.evidence.expandedOwner ? [region.evidence.expandedOwner] : [])].every(handle =>
      currentHandle(handle) && handle.documentId === region.members[0]?.documentId)) return []
    const root = aliasFor(region.root)
    const owner = aliasFor(region.owner)
    const expandedOwner = aliasFor(region.evidence.expandedOwner)
    const memberIds = [...new Set(region.members.flatMap(handle => aliasFor(handle) ?? []))]
    const projectedIds = [...new Set([
      ...memberIds,
      ...(root ? [root] : []), ...(owner ? [owner] : []), ...(expandedOwner ? [expandedOwner] : []),
    ])]
    const members = new Set(memberIds)
    const childScopeIds = [...groups].filter(([, ids]) =>
      ids.length > 0 && ids.length < members.size
      && ids.every(id => members.has(id))).map(([id]) => id)
    const { expandedOwner: rawOwner, ...evidence } = region.evidence
    return [{
      id: `r${regionIndex + 1}`,
      ...(region.role ? { role: region.role } : {}),
      ...(region.name ? { name: region.name } : {}),
      ...(root ? { root } : {}),
      ...(owner ? { owner } : {}),
      candidateCount: memberIds.length,
      childScopeIds,
      inspectable: true,
      activation: evidence.focusWithin || evidence.popoverOpen || rawOwner ? 'active' : 'inactive',
      memberIds,
      context: [...region.context, ...fullNames(projectedIds)],
      evidence: { ...evidence, ...(expandedOwner ? { expandedOwner } : {}) },
      completeness: 'complete',
    }]
  })
  if (!regions.length) return undefined

  const regionTargetIds = (region: ModelInteractionRegion): string[] => [
    ...region.memberIds,
    ...(region.root ? [region.root] : []),
    ...(region.owner ? [region.owner] : []),
    ...(region.evidence.expandedOwner ? [region.evidence.expandedOwner] : []),
  ]
  const contentFor = (entries: ModelInteractionRegion[]) => {
    const ids = new Set(entries.flatMap(regionTargetIds))
    return { regions: entries, elements: complete.elements.filter(element => ids.has(element.id)) }
  }
  const fits = (entries: ModelInteractionRegion[]): boolean => {
    const content = contentFor(entries)
    return content.elements.length <= ACTIVE_REGION_TARGET_BUDGET && projectionBytes(content) <= ACTIVE_REGION_BYTES_BUDGET
  }
  const compactRegions = regions.filter(region => fits([region]))
  if (compactRegions.length === 1 && !regions.some(region => region.activation === 'active')) {
    compactRegions[0]!.activation = 'visible-only'
  }
  const allRegionIds = new Set(regions.flatMap(regionTargetIds))
  const fullBackground = mode === 'complete' || complete.elements.length <= AGENT_COMPACT_TARGET_THRESHOLD
    || groups.size < 2 || unscoped.size > AGENT_COMPACT_TARGET_THRESHOLD
  const visibleIds = new Set(fullBackground
    ? complete.elements.filter(element => !allRegionIds.has(element.id) || unscoped.has(element.id)).map(element => element.id)
    : unscoped)
  const requested = new Set(selectedScopeIds)
  const admitted = new Map<string, ModelInteractionRegion>()
  const directory = new Map<string, ModelInteractionRegion>(regions.map(region => [region.id, {
    ...region,
    ...(region.name ? { name: region.name.slice(0, 160) } : {}),
    memberIds: [],
    context: [],
    completeness: fits([region]) ? 'deferred' : 'partial',
    omittedReason: fits([region]) ? 'inactive' : 'oversize',
  } satisfies ModelInteractionRegion]))
  const admitBatch = (batch: ModelInteractionRegion[]): boolean => {
    if (!batch.length) return true
    const next = new Map(admitted)
    for (const region of batch) next.set(region.id, region)
    if (!fits([...next.values()])) {
      for (const region of batch) {
        if (directory.get(region.id)!.omittedReason !== 'oversize') directory.get(region.id)!.omittedReason = 'budget'
      }
      return false
    }
    for (const region of batch) {
      admitted.set(region.id, region)
      directory.set(region.id, region)
    }
    return true
  }
  admitBatch(compactRegions.filter(region => requested.has(region.id)))
  const selectedScopes: string[] = []
  const partials = new Map<string, ModelInteractionRegion>()
  for (const [scopeId, ids] of groups) {
    if (!requested.has(scopeId)) continue
    selectedScopes.push(scopeId)
    for (const id of ids) if (!allRegionIds.has(id)) visibleIds.add(id)
    for (const region of regions) {
      if (admitted.has(region.id)) continue
      if (!ids.some(id => regionTargetIds(region).includes(id))) continue
      const included = ids.filter(id => region.memberIds.includes(id))
      const memberIds = [...new Set([...(partials.get(region.id)?.memberIds ?? []), ...included])]
      const partial: ModelInteractionRegion = {
        ...directory.get(region.id)!,
        completeness: 'partial',
        memberIds,
      }
      partial.context = fullNames(regionTargetIds(partial))
      partials.set(region.id, partial)
    }
  }
  if (!admitBatch([...partials.values()])) selectedScopes.splice(0, selectedScopes.length)
  admitBatch(compactRegions.filter(region =>
    !requested.has(region.id) && !admitted.has(region.id) && region.activation !== 'inactive'))
  admitBatch(compactRegions.filter(region =>
    !requested.has(region.id) && !admitted.has(region.id)
    && (region.role === 'dialog' || region.role === 'alertdialog')))
  if (fullBackground) {
    admitBatch(compactRegions.filter(region =>
      !requested.has(region.id) && !admitted.has(region.id) && region.activation === 'inactive'))
  }
  for (const region of regions) {
    const entry = directory.get(region.id)!
    entry.childScopeIds = entry.completeness === 'complete'
      ? []
      : entry.childScopeIds.filter(scopeId => {
          const memberIds = groups.get(scopeId)!
          const partial: ModelInteractionRegion = { ...entry, completeness: 'partial', memberIds }
          partial.context = fullNames(regionTargetIds(partial))
          return fits([partial])
        })
    entry.inspectable = entry.completeness === 'complete' || fits([region]) || entry.childScopeIds.length > 0
  }
  for (const region of admitted.values()) for (const id of regionTargetIds(region)) visibleIds.add(id)
  const neededChildScopes = new Set([...directory.values()].flatMap(region => region.childScopeIds))
  const scopes: ModelActionScope[] = index.scopes.flatMap(scope => {
    const ids = groups.get(scope.id)
    if (!ids) return []
    if (fullBackground && !neededChildScopes.has(scope.id) && ids.every(id => visibleIds.has(id))) return []
    const actions: Record<string, number> = {}
    for (const id of ids) for (const action of modelElements.get(id)!.actions) actions[action] = (actions[action] ?? 0) + 1
    return [{
      id: scope.id,
      ...(scope.element.role ? { role: scope.element.role } : {}),
      tagName: scope.element.tagName,
      ...(scope.element.accessibleName ? { name: scope.element.accessibleName.slice(0, 160) } : {}),
      ...(scope.element.rowContext ? { rowContext: scope.element.rowContext.slice(0, 160) } : {}),
      candidateCount: ids.length,
      actions,
    }]
  })
  const makeProjection = (
    elements: ModelElement[],
    entries: ModelInteractionRegion[],
    actionScopes: ModelActionScope[],
  ): AgentPageProjection => ({
    ...complete,
    elements,
    actionSpace: {
      mode: elements.length === complete.elements.length ? 'complete' : 'scoped',
      partial: elements.length !== complete.elements.length || entries.some(region => region.completeness !== 'complete'),
      originalCount: complete.elements.length,
      shownCount: elements.length,
      omittedCount: complete.elements.length - elements.length,
      selectedScopeIds: [...selectedScopes, ...admitted.keys()],
      scopes: actionScopes,
      regions: entries,
    },
  })
  const fullProjection = makeProjection(complete.elements, regions, [])
  let result = makeProjection(complete.elements.filter(element => visibleIds.has(element.id)), [...directory.values()], scopes)
  const budget = {
    targetLimit: ACTIVE_REGION_TARGET_BUDGET,
    byteLimit: ACTIVE_REGION_BYTES_BUDGET,
    targetCount: contentFor([...admitted.values()]).elements.length,
    regionBytes: admitted.size ? projectionBytes(contentFor([...admitted.values()])) : 0,
    backgroundBytes: 0,
    pageBytes: 0,
    completePageBytes: 0,
  }
  result.actionSpace!.budget = { ...budget }
  fullProjection.actionSpace!.budget = { ...budget }
  if (projectionBytes(result) >= projectionBytes(fullProjection)
    && regions.every(region => admitted.get(region.id)?.completeness === 'complete')) {
    result = { ...fullProjection, actionSpace: { ...fullProjection.actionSpace!, budget: { ...budget } } }
    result.actionSpace!.budget!.fallbackReason = 'compact-not-smaller'
  }
  const admittedIds = new Set(contentFor([...admitted.values()]).elements.map(element => element.id))
  const finalBudget = result.actionSpace!.budget!
  finalBudget.backgroundBytes = projectionBytes({
    ...result,
    elements: result.elements.filter(element => !admittedIds.has(element.id)),
    actionSpace: {
      ...result.actionSpace,
      regions: result.actionSpace!.regions!.filter(region => !admitted.has(region.id)),
      budget: undefined,
    },
  })
  fullProjection.actionSpace!.budget = { ...finalBudget }
  const syncPageBytes = () => {
    for (let pass = 0; pass < 4; pass++) {
      finalBudget.completePageBytes = projectionBytes(fullProjection)
      fullProjection.actionSpace!.budget!.completePageBytes = finalBudget.completePageBytes
      fullProjection.actionSpace!.budget!.pageBytes = finalBudget.completePageBytes
      finalBudget.pageBytes = projectionBytes(result)
    }
  }
  syncPageBytes()
  if (finalBudget.pageBytes > finalBudget.completePageBytes && result.actionSpace!.scopes.length > 0) {
    result.actionSpace!.scopes = []
    result.actionSpace!.regions = result.actionSpace!.regions!.map(region => region.completeness === 'complete'
      ? region
      : { ...region, childScopeIds: [], inspectable: fits([regions.find(candidate => candidate.id === region.id)!]) })
    syncPageBytes()
  }
  if (finalBudget.pageBytes > finalBudget.completePageBytes) {
    throw new Error('Interaction region projection exceeds the complete page size; user inspection is required')
  }
  return result
}

/**
 * AgentPolicy view of a complete action index. Large pages are reduced only
 * when real structural ancestors form at least two disjoint target groups.
 * The caller can expand advertised scope IDs without another page observation.
 */
export const projectAgentPageObservation = (
  observation: PageObservation,
  selectedScopeIds: string[] = [],
  mode: AgentPageProjectionMode = 'bounded',
  projectInteractionRegions = false,
): AgentPageProjection => {
  const index = buildPageActionIndex(observation)
  const complete = projectPageObservationFromIndex(observation, index)
  if (projectInteractionRegions) {
    const regions = projectAgentRegions(observation, index, complete, selectedScopeIds, mode)
    if (regions) return regions
  }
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
