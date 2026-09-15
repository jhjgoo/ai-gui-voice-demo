import type { ElementHandle, PageObservation } from '../shared/page-protocol.js'
import { createHash } from 'node:crypto'

export type ModelElement = {
  id: string
  role?: string
  name?: string
  value?: unknown
  state?: PageObservation['elements'][number]['state']
  actions: string[]
  source?: string
  parent?: string
  choices?: PageObservation['elements'][number]['choices']
  field?: PageObservation['elements'][number]['control']
  optionFor?: string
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

export type ObservationDelta = {
  added: Array<{ key: string; role?: string; name?: string; value?: unknown }>
  removed: Array<{ key: string; role?: string; name?: string }>
  changed: Array<{ key: string; before?: unknown; after?: unknown }>
}

const modelActions = new Set(['click', 'input', 'select', 'scroll', 'pressKey'])

export const isModelElement = (element: PageObservation['elements'][number]): boolean =>
  (element.availableActions ?? []).some((action) => modelActions.has(action))

export const projectPageObservation = (observation: PageObservation): ModelPageProjection => {
  const aliases = new Map<string, string>()
  const elements = observation.elements.filter(isModelElement).map((element, index) => {
    const id = `e${index + 1}`
    aliases.set(element.handle.elementId, id)
    return {
      id,
      ...(element.role && element.role !== element.tagName ? { role: element.role } : {}),
      ...(element.accessibleName ? { name: element.accessibleName.slice(0, 160) } : {}),
      ...(element.value !== undefined ? { value: element.value } : {}),
      ...(element.state && Object.keys(element.state).length ? { state: element.state } : {}),
      actions: [...new Set((element.availableActions ?? []).filter((action) => modelActions.has(action)))],
      ...(element.affordances?.[0]?.source ? { source: element.affordances[0].source } : {}),
      ...(element.parentHandle && aliases.has(element.parentHandle.elementId) ? { parent: aliases.get(element.parentHandle.elementId) } : {}),
      ...(element.choices?.length ? { choices: element.choices.slice(0, 20).map((choice) => ({ ...choice, text: choice.text.slice(0, 120) })) } : {}),
      ...(element.control ? { field: element.control } : {}),
      ...(element.optionFor ? { optionFor: element.optionFor } : {}),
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

export const modelAliasesFor = (observation: PageObservation): Map<string, ElementHandle> => {
  const aliases = new Map<string, ElementHandle>()
  observation.elements.filter(isModelElement).forEach((element, index) => aliases.set(`e${index + 1}`, element.handle))
  return aliases
}

type StableElement = {
  key: string
  role?: string
  name?: string
  value?: unknown
  state?: ModelElement['state']
  actions: string[]
  choices?: ModelElement['choices']
  field?: ModelElement['field']
  optionFor?: string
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
      ...(element.name ? { name: element.name } : {}),
      ...(element.value !== undefined ? { value: element.value } : {}),
      ...(element.state ? { state: element.state } : {}),
      actions: element.actions,
      ...(element.choices ? { choices: element.choices } : {}),
      ...(element.field ? { field: element.field } : {}),
      ...(element.optionFor ? { optionFor: element.optionFor } : {}),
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
      const previousState = { value: previous.value, state: previous.state, actions: previous.actions, choices: previous.choices, field: previous.field, optionFor: previous.optionFor }
      const currentState = { value: element.value, state: element.state, actions: element.actions, choices: element.choices, field: element.field, optionFor: element.optionFor }
      return JSON.stringify(previousState) === JSON.stringify(currentState)
        ? []
        : [{ key: element.key, before: previous.value, after: element.value }]
    })
    .slice(0, 20)
  return { added, removed, changed }
}
