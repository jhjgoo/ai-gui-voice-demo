import type { PageAdapterPrimitive } from '../sdk-runtime/PageAdapter.js'
import type { PageElement, RuntimePageAction } from '../../shared/page-protocol.js'

const named = (elements: PageElement[], name: string) => elements.find(({ accessibleName }) => accessibleName === name)

export const descriptionDriver = (action: RuntimePageAction, logicalTarget: PageElement): PageAdapterPrimitive[] | undefined => {
  if (action.type !== 'input' || logicalTarget.accessibleName !== '说明') return undefined
  return [
    (freshObservation) => {
      const nativeTarget = named(freshObservation.elements, '说明输入')
      return nativeTarget ? { ...action, target: nativeTarget.handle } : undefined
    },
  ]
}
