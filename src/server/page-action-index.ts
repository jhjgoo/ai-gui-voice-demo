import type { AvailableAction, ElementHandle, PageElement, PageObservation } from '../shared/page-protocol.js'

const structuralRoles = new Set(['form', 'group', 'row', 'dialog', 'alertdialog', 'tabpanel', 'section'])
const structuralTags = new Set(['form', 'fieldset', 'tr', 'section'])

const elementKey = ({ documentId, elementId }: Pick<ElementHandle, 'documentId' | 'elementId'>): string =>
  `${documentId}:${elementId}`

const actionsFor = (element: PageElement): AvailableAction[] =>
  [...new Set((element.affordances?.map(({ action }) => action) ?? element.availableActions ?? []))]

export type PageActionTarget = {
  id: string
  element: PageElement
  actions: AvailableAction[]
}

export type PageActionScope = {
  id: string
  element: PageElement
  candidateIds: string[]
}

export type PageActionIndex = {
  revision: number
  targets: PageActionTarget[]
  scopes: PageActionScope[]
  aliases: Map<string, ElementHandle>
  target: (id: string) => PageActionTarget | undefined
  idFor: (element: PageElement) => string | undefined
  contains: (element: PageElement, scope: PageElement) => boolean
  nearestScope: (element: PageElement) => PageActionScope | undefined
  objectIdentity: (element: PageElement) => string
  targetIdentity: (element: PageElement) => string
  targetByIdentity: (targetIdentity: string, objectIdentity: string) => PageActionTarget | undefined
}

export const buildPageActionIndex = (observation: PageObservation): PageActionIndex => {
  const elements = new Map(observation.elements.map((element) => [elementKey(element.handle), element]))
  const targets = observation.elements.flatMap((element) => {
    const actions = actionsFor(element)
    return actions.length ? [{ id: '', element, actions }] : []
  })
  targets.forEach((target, index) => { target.id = `e${index + 1}` })

  const ids = new Map(targets.map((target) => [elementKey(target.element.handle), target.id]))
  const aliases = new Map(targets.map((target) => [target.id, target.element.handle]))
  const targetById = new Map(targets.map((target) => [target.id, target]))
  const contains = (element: PageElement, scope: PageElement): boolean => {
    const scopeKey = elementKey(scope.handle)
    const seen = new Set<string>()
    let current: PageElement | undefined = element
    while (current) {
      const key = elementKey(current.handle)
      if (key === scopeKey) return true
      if (seen.has(key)) return false
      seen.add(key)
      current = current.parentHandle ? elements.get(elementKey(current.parentHandle)) : undefined
    }
    return false
  }
  const scopes = observation.elements
    .filter((element) => structuralTags.has(element.tagName.toLowerCase()) || structuralRoles.has(element.role ?? ''))
    .map((element, index) => ({ id: `s${index + 1}`, element, candidateIds: [] as string[] }))
  const scopesByElement = new Map(scopes.map((scope) => [elementKey(scope.element.handle), scope]))
  const nearestScopes = new Map<string, PageActionScope>()
  for (const target of targets) {
    const seen = new Set<string>()
    let current: PageElement | undefined = target.element
    while (current) {
      const key = elementKey(current.handle)
      if (seen.has(key)) break
      seen.add(key)
      const scope = scopesByElement.get(key)
      if (scope) {
        if (!nearestScopes.has(elementKey(target.element.handle))) {
          nearestScopes.set(elementKey(target.element.handle), scope)
        }
        scope.candidateIds.push(target.id)
      }
      current = current.parentHandle ? elements.get(elementKey(current.parentHandle)) : undefined
    }
  }
  const nearestScope = (element: PageElement): PageActionScope | undefined => {
    const cached = nearestScopes.get(elementKey(element.handle))
    if (cached) return cached
    const seen = new Set<string>()
    let current: PageElement | undefined = element
    while (current) {
      const key = elementKey(current.handle)
      if (seen.has(key)) return undefined
      seen.add(key)
      const scope = scopesByElement.get(key)
      if (scope) return scope
      current = current.parentHandle ? elements.get(elementKey(current.parentHandle)) : undefined
    }
    return undefined
  }
  const semanticNodeIdentity = (element: PageElement): string => JSON.stringify(element.instanceId
    ? [element.handle.documentId, 'instance', element.instanceId, element.role, element.tagName.toLowerCase()]
    : [
        element.handle.documentId,
        `handle:${element.handle.elementId}`,
        element.control?.id,
        element.control?.label ?? element.accessibleName,
        element.control?.groupId,
        element.role,
        element.tagName.toLowerCase(),
        element.relation,
        element.optionFor,
      ])
  const objectIdentity = (element: PageElement): string => {
    const owner = nearestScope(element)?.element
    return owner ? semanticNodeIdentity(owner) : JSON.stringify([element.handle.documentId, 'document'])
  }
  const targetIdentity = (element: PageElement): string => JSON.stringify([
    objectIdentity(element),
    semanticNodeIdentity(element),
  ])
  const targetByIdentity = (expectedTarget: string, expectedObject: string): PageActionTarget | undefined => {
    const matches = targets.filter(({ element }) =>
      objectIdentity(element) === expectedObject && targetIdentity(element) === expectedTarget)
    return matches.length === 1 ? matches[0] : undefined
  }

  return {
    revision: observation.page.pageRevision,
    targets,
    scopes,
    aliases,
    target: (id) => targetById.get(id),
    idFor: (element) => ids.get(elementKey(element.handle)),
    contains,
    nearestScope,
    objectIdentity,
    targetIdentity,
    targetByIdentity,
  }
}
