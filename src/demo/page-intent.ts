import type { PageActionResult, PageElement, PageObservation, RuntimePageAction } from '../shared/page-protocol.js'

export type PageIntent =
  | { kind: 'set-field'; label: string; value: string }
  | { kind: 'choose'; label: string; value: string }
  | { kind: 'activate'; label: string }
  | { kind: 'wait-visible'; label: string }

export type PageIntentPort = {
  observe(): Promise<PageObservation>
  execute(action: RuntimePageAction): Promise<PageActionResult>
  waitForUser(message: string): void
}

const actionsOf = (element: PageElement) => element.affordances?.map(({ action }) => action) ?? element.availableActions ?? []
const named = (observation: PageObservation, name: string) => observation.elements.find(({ accessibleName }) => accessibleName === name)

export type PageIntentExecution = { completed: boolean; observation?: PageObservation }

export async function executePageIntent(intent: PageIntent, port: PageIntentPort, freshObservation?: PageObservation): Promise<PageIntentExecution> {
  const dispatch = async (action: RuntimePageAction) => {
    const result = await port.execute(action)
    const observation = result.observation ?? await port.observe()
    return { result, observation }
  }

  let latestObservation = freshObservation
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
    let observation = attempt === 0 && latestObservation ? latestObservation : await port.observe()
    latestObservation = observation
    if (intent.kind === 'wait-visible') {
      if (named(observation, intent.label) || observation.content.includes(intent.label)) return { completed: true, observation }
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 180))
      continue
    }
    const matchingTargets = observation.elements.filter(({ accessibleName }) => accessibleName === intent.label)
    const target = intent.kind === 'set-field'
      ? matchingTargets.find((element) => actionsOf(element).includes('input')) ?? matchingTargets[0]
      : intent.kind === 'activate'
        ? matchingTargets.find((element) => actionsOf(element).includes('click')) ?? matchingTargets[0]
        : matchingTargets.find((element) => actionsOf(element).includes('select'))
          ?? matchingTargets.find((element) => element.role === 'combobox' && actionsOf(element).includes('click'))
          ?? matchingTargets.find((element) => actionsOf(element).includes('input'))
          ?? matchingTargets.find((element) => actionsOf(element).includes('click'))
          ?? matchingTargets[0]
    const valueTarget = intent.kind === 'activate'
      ? undefined
      : observation.elements.find((element) => element.accessibleName === intent.value && actionsOf(element).includes('click'))
    let outcome: Awaited<ReturnType<typeof dispatch>> | undefined

    if (intent.kind === 'activate' && target) {
      const actions = actionsOf(target)
      if (actions.includes('click')) outcome = await dispatch({ type: 'click', target: target.handle })
      else if (actions.includes('pressKey')) outcome = await dispatch({ type: 'pressKey', target: target.handle, key: 'Enter' })
    } else if (intent.kind === 'set-field') {
      if (target && actionsOf(target).includes('input')) outcome = await dispatch({ type: 'input', target: target.handle, value: intent.value })
      else if (valueTarget && actionsOf(valueTarget).includes('click')) outcome = await dispatch({ type: 'click', target: valueTarget.handle })
    } else if (intent.kind === 'choose') {
      if (target && actionsOf(target).includes('select')) {
        outcome = await dispatch({ type: 'select', target: target.handle, value: intent.value })
      } else if (valueTarget && actionsOf(valueTarget).includes('click')) {
        outcome = await dispatch({ type: 'click', target: valueTarget.handle })
      } else if (target?.role === 'combobox' && actionsOf(target).includes('click')) {
        outcome = await dispatch({ type: 'click', target: target.handle })
        observation = outcome.observation
        const option = named(observation, intent.value)
        if (outcome.result.status === 'succeeded' && option && actionsOf(option).includes('click')) outcome = await dispatch({ type: 'click', target: option.handle })
      } else if (target && actionsOf(target).includes('input')) {
        outcome = await dispatch({ type: 'input', target: target.handle, value: intent.value })
        observation = outcome.observation
        const option = named(observation, intent.value)
        if (outcome.result.status === 'succeeded' && option && actionsOf(option).includes('click')) outcome = await dispatch({ type: 'click', target: option.handle })
      } else if (target && actionsOf(target).includes('click')) {
        outcome = await dispatch({ type: 'click', target: target.handle })
        observation = outcome.observation
        const option = named(observation, intent.value)
        if (outcome.result.status === 'succeeded' && option && actionsOf(option).includes('click')) outcome = await dispatch({ type: 'click', target: option.handle })
      }
    }

    if (outcome) latestObservation = outcome.observation
    if (outcome?.result.status === 'succeeded') return { completed: true, observation: outcome.observation }
    const scrollTarget = observation.elements.find((element) => actionsOf(element).includes('scroll') && element.scroll?.y && !element.scroll.atEnd)
    if (!outcome && scrollTarget) await dispatch({ type: 'scroll', target: scrollTarget.handle, direction: 'down', amount: 320 })
    } catch {
      continue
    }
  }
  port.waitForUser(`页面未能完成“${intent.label}”，请检查后继续`)
  return { completed: false, ...(latestObservation ? { observation: latestObservation } : {}) }
}
