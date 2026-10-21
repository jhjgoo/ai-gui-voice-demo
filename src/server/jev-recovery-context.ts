import type { PageObservation } from '../shared/page-protocol.js'
import { modelAliasesFor, projectPageObservation } from './model-projection.js'

/** Filter after projection: re-numbering a subset would send actions to the wrong full-page handles. */
export function projectJevRecoveryPage(observation: PageObservation, candidateIds: string[]) {
  const selected = new Set(candidateIds)
  const owners = new Set(observation.elements.filter(e => selected.has(e.handle.elementId))
    .flatMap(e => [e.control?.id, e.optionFor].filter((id): id is string => Boolean(id))))
  for (const element of observation.elements) {
    if (element.control && owners.has(element.control.id) || element.optionFor && owners.has(element.optionFor)) selected.add(element.handle.elementId)
  }
  const byId = new Map(observation.elements.map(e => [e.handle.elementId, e]))
  for (const id of [...selected]) {
    const seen = new Set<string>()
    let parent = byId.get(id)?.parentHandle?.elementId
    while (parent && !seen.has(parent)) {
      seen.add(parent); selected.add(parent)
      parent = byId.get(parent)?.parentHandle?.elementId
    }
  }
  const aliases = new Set([...modelAliasesFor(observation)].filter(([, handle]) => selected.has(handle.elementId)).map(([id]) => id))
  const { content: _content, ...page } = projectPageObservation(observation)
  return { ...page, elements: page.elements.filter(element => aliases.has(element.id)) }
}
