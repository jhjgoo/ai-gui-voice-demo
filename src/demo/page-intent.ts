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

export async function executePageIntent(intent: PageIntent, port: PageIntentPort): Promise<boolean> {
  const dispatch = async (action: RuntimePageAction) => {
    const result = await port.execute(action)
    const observation = await port.observe()
    return { result, observation }
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let observation = await port.observe()
    if (intent.kind === 'wait-visible') {
      if (named(observation, intent.label) || observation.content.includes(intent.label)) return true
      continue
    }
    const target = named(observation, intent.label)
    const valueTarget = intent.kind === 'activate' ? undefined : named(observation, intent.value)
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

    if (outcome?.result.status === 'succeeded') return true
    const scrollTarget = observation.elements.find((element) => actionsOf(element).includes('scroll') && element.scroll?.y && !element.scroll.atEnd)
    if (!outcome && scrollTarget) await dispatch({ type: 'scroll', target: scrollTarget.handle, direction: 'down', amount: 320 })
  }
  port.waitForUser(`页面未能完成“${intent.label}”，请检查后继续`)
  return false
}
