import type { Affordance, ElementHandle, PageElement } from '../../shared/page-protocol.js'
import type { PageAdapter, PageAdapterSupplement } from '../sdk-runtime/PageAdapter.js'
import { descriptionDriver } from './component-drivers.js'

const clickAffordance: Affordance = { action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }
const inputAffordance: Affordance = { action: 'input', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }

const sameHandle = (left: ElementHandle, right: ElementHandle) => left.documentId === right.documentId
  && left.observationId === right.observationId
  && left.pageRevision === right.pageRevision
  && left.elementId === right.elementId

const isAdversarialElement = (element: Element) => Boolean(
  element.closest('[data-demo-fixture="adversarial"]')
  || element.closest('[data-detail-overlay][data-demo-fixture="adversarial"]'),
)

const patchFor = (element: Element): PageAdapterSupplement | undefined => {
  if (!isAdversarialElement(element)) return undefined
  if (element.matches('.add-detail-tile, [data-detail-type-card], .currency-cards > div, .adversarial-action, [data-project-virtual-list] > div')) {
    return { accessibleName: element.textContent?.trim() || undefined, role: 'button', affordances: [clickAffordance] }
  }
  if (element.matches('[data-demo-description-control]')) return { accessibleName: '说明', role: 'textbox', affordances: [inputAffordance] }
  if (element.matches('[data-demo-description-input]')) return { accessibleName: '说明输入', role: 'textbox', affordances: [inputAffordance] }
  return undefined
}

export const demoPageAdapter: PageAdapter = {
  platform: 'maycur-adversarial-demo-adapter',
  supplement(element) {
    return patchFor(element)
  },
  plan(action, observation) {
    const actionTarget = 'target' in action ? action.target : undefined
    const logicalTarget = actionTarget
      ? observation.elements.find(({ handle }) => sameHandle(handle, actionTarget))
      : undefined
    return logicalTarget ? descriptionDriver(action, logicalTarget as PageElement) : undefined
  },
}

export const loadDemoPageAdapter = (document: Document): PageAdapter => {
  document.documentElement.dataset.demoAdapterLoaded = 'true'
  return demoPageAdapter
}
