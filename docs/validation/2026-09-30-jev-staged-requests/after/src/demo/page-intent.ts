import type { PageActionResult, PageElement, PageObservation, RuntimePageAction } from '../shared/page-protocol.js'

export type PageIntent =
  | { kind: 'set-field'; label: string; value: string }
  | { kind: 'choose'; label: string; value: string }
  | { kind: 'activate'; label: string; optional?: true }
  | { kind: 'wait-visible'; label: string; absentLabel?: string; allOf?: string[] }

export type PageIntentPort = {
  observe(): Promise<PageObservation>
  execute(action: RuntimePageAction): Promise<PageActionResult>
  waitForUser(message: string): void
}

const actionsOf = (element: PageElement) => element.affordances?.map(({ action }) => action) ?? element.availableActions ?? []
const named = (observation: PageObservation, name: string) => observation.elements.find(({ accessibleName }) => accessibleName === name)
const directClickTarget = (elements: PageElement[]) => elements.find((element) => actionsOf(element).includes('click')
  && (element.role !== element.tagName || ['a', 'button', 'input', 'select', 'textarea'].includes(element.tagName)))
  ?? elements.find((element) => actionsOf(element).includes('click')
  && element.affordances?.some(({ action, source }) => action === 'click' && source !== 'inferred'))
  ?? elements.find((element) => actionsOf(element).includes('click'))

export type PageIntentExecution = { completed: boolean; blocked?: boolean; observation?: PageObservation }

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
      const expectedVisible = (intent.allOf ?? [intent.label]).every((term) => named(observation, term) || observation.content.includes(term))
      const expectedAbsent = !intent.absentLabel
        || (!named(observation, intent.absentLabel) && !observation.content.includes(intent.absentLabel))
      if (expectedVisible && expectedAbsent) return { completed: true, observation }
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 180))
      continue
    }
    const matchingTargets = observation.elements.filter(({ accessibleName }) => accessibleName === intent.label)
    const target = intent.kind === 'set-field'
      ? matchingTargets.find((element) => actionsOf(element).includes('input')) ?? matchingTargets[0]
      : intent.kind === 'activate'
        ? directClickTarget(matchingTargets) ?? matchingTargets[0]
        : matchingTargets.find((element) => actionsOf(element).includes('select'))
          ?? matchingTargets.find((element) => element.role === 'combobox' && actionsOf(element).includes('click'))
          ?? matchingTargets.find((element) => actionsOf(element).includes('input'))
          ?? matchingTargets.find((element) => actionsOf(element).includes('click'))
          ?? matchingTargets[0]
    const valueTarget = intent.kind === 'activate'
      ? undefined
      : observation.elements.find((element) => element.accessibleName === intent.value && actionsOf(element).includes('click'))
    let outcome: Awaited<ReturnType<typeof dispatch>> | undefined
    let chooseCompleted = false

    if (intent.kind === 'activate' && !target && intent.optional) {
      return { completed: true, observation }
    } else if (intent.kind === 'activate' && (target?.state?.selected || target?.state?.expanded)) {
      return { completed: true, observation }
    } else if (intent.kind === 'activate' && target) {
      const actions = actionsOf(target)
      if (actions.includes('click')) outcome = await dispatch({ type: 'click', target: target.handle })
      else if (actions.includes('pressKey')) outcome = await dispatch({ type: 'pressKey', target: target.handle, key: 'Enter' })
    } else if (intent.kind === 'set-field') {
      if (target && actionsOf(target).includes('input')) {
        outcome = await dispatch({ type: 'input', target: target.handle, value: intent.value })
        observation = outcome.observation
        const expandedCombobox = outcome.result.status === 'succeeded' && observation.elements.find((element) => element.accessibleName === intent.label
          && element.role === 'combobox' && element.state?.expanded && actionsOf(element).includes('pressKey'))
        if (expandedCombobox) {
          outcome = await dispatch({ type: 'pressKey', target: expandedCombobox.handle, key: 'Escape' })
          observation = outcome.observation
        }
      }
      else if (valueTarget && actionsOf(valueTarget).includes('click')) outcome = await dispatch({ type: 'click', target: valueTarget.handle })
    } else if (intent.kind === 'choose') {
      if (target && actionsOf(target).includes('select')) {
        outcome = await dispatch({ type: 'select', target: target.handle, value: intent.value })
        chooseCompleted = outcome.result.status === 'succeeded'
      } else if (valueTarget && actionsOf(valueTarget).includes('click')) {
        outcome = await dispatch({ type: 'click', target: valueTarget.handle })
        chooseCompleted = outcome.result.status === 'succeeded'
      } else {
        const revealAction: RuntimePageAction | undefined = target?.role === 'combobox' && actionsOf(target).includes('click')
          ? { type: 'click', target: target.handle }
          : target && actionsOf(target).includes('input')
            ? { type: 'input', target: target.handle, value: intent.value }
            : target && actionsOf(target).includes('click')
              ? { type: 'click', target: target.handle }
              : undefined
        if (revealAction) {
          outcome = await dispatch(revealAction)
          observation = outcome.observation
          if (outcome.result.status === 'succeeded') {
            let option = observation.elements.find((element) => element.accessibleName === intent.value && actionsOf(element).includes('click'))
            if (!option) {
              const parentOption = observation.elements.find((element) => element.accessibleName
                && intent.value.startsWith(element.accessibleName)
                && element.accessibleName !== intent.value
                && actionsOf(element).includes('click'))
              if (parentOption) {
                outcome = await dispatch({ type: 'click', target: parentOption.handle })
                observation = outcome.observation
                if (outcome.result.status === 'succeeded') {
                  option = observation.elements.find((element) => element.accessibleName === intent.value && actionsOf(element).includes('click'))
                }
              }
            }
            if (!option) {
              const scrollTarget = observation.elements.find((element) => actionsOf(element).includes('scroll') && element.scroll?.y && !element.scroll.atEnd)
              if (scrollTarget) {
                outcome = await dispatch({ type: 'scroll', target: scrollTarget.handle, direction: 'down', amount: 320 })
                observation = outcome.observation
                if (outcome.result.status === 'succeeded') option = observation.elements.find((element) => element.accessibleName === intent.value && actionsOf(element).includes('click'))
              }
            }
            if (option) {
              outcome = await dispatch({ type: 'click', target: option.handle })
              chooseCompleted = outcome.result.status === 'succeeded'
              observation = outcome.observation
              const expandedCombobox = chooseCompleted && observation.elements.find((element) => element.accessibleName === intent.label
                && element.role === 'combobox' && element.state?.expanded && actionsOf(element).includes('pressKey'))
              if (expandedCombobox) {
                outcome = await dispatch({ type: 'pressKey', target: expandedCombobox.handle, key: 'Escape' })
                observation = outcome.observation
                chooseCompleted = outcome.result.status === 'succeeded'
              }
            }
          }
        }
      }
    }

    if (outcome) latestObservation = outcome.observation
    if (outcome?.result.status === 'blocked' || outcome?.result.status === 'authorization_required') {
      port.waitForUser(outcome.result.message)
      return { completed: false, blocked: true, observation: outcome.observation }
    }
    if (intent.kind === 'choose' ? chooseCompleted : outcome?.result.status === 'succeeded') {
      return { completed: true, observation: outcome!.observation }
    }
    const scrollTarget = observation.elements.find((element) => actionsOf(element).includes('scroll') && element.scroll?.y && !element.scroll.atEnd)
    if (!outcome && scrollTarget) {
      const scrollOutcome = await dispatch({ type: 'scroll', target: scrollTarget.handle, direction: 'down', amount: 320 })
      latestObservation = scrollOutcome.observation
    } else if (!outcome && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 360))
    }
    } catch {
      continue
    }
  }
  port.waitForUser(`页面未能完成“${intent.label}”，请检查后继续`)
  return { completed: false, ...(latestObservation ? { observation: latestObservation } : {}) }
}
