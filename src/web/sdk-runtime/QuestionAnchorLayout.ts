export type LayoutRect = {
  top: number
  left: number
  width: number
  height: number
}

export type QuestionPlacementMode = 'right' | 'left' | 'below' | 'viewport-bottom'

export type QuestionPlacement = {
  mode: QuestionPlacementMode
  left: number
  top: number
  width: number
  height: number
}

const right = (rect: LayoutRect): number => rect.left + rect.width
const bottom = (rect: LayoutRect): number => rect.top + rect.height

const intersects = (a: LayoutRect, b: LayoutRect): boolean =>
  a.left < right(b) && right(a) > b.left && a.top < bottom(b) && bottom(a) > b.top

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(Math.max(value, minimum), Math.max(minimum, maximum))

const toRect = (left: number, top: number, width: number, height: number): LayoutRect => ({
  left,
  top,
  width,
  height,
})

export function calculateQuestionPlacement(input: {
  target?: LayoutRect
  prompt: { width: number; height: number }
  viewport: { width: number; height: number }
  margin?: number
  reserved?: LayoutRect[]
}): QuestionPlacement {
  const margin = input.margin ?? 14
  const padding = 16
  const reserved = input.reserved ?? []
  const target = input.target

  if (input.viewport.width <= 480) {
    const mobilePadding = 10
    const mobileMargin = 20
    const width = Math.max(0, input.viewport.width - mobilePadding * 2)
    const maxHeight = Math.min(input.prompt.height, Math.round(input.viewport.height * 0.72))
    const reservedTop = reserved.reduce((value, item) => Math.max(value, item.top), mobilePadding)
    const top = clamp(
      reservedTop - mobileMargin - maxHeight,
      mobilePadding,
      input.viewport.height - mobilePadding - maxHeight,
    )
    return { mode: 'viewport-bottom', left: mobilePadding, top, width, height: maxHeight }
  }

  const placeFallback = (width: number, height: number): QuestionPlacement => {
    const workbench = reserved[0]
    if (workbench) {
      const above = toRect(
        clamp(right(workbench) - width, padding, input.viewport.width - padding - width),
        workbench.top - margin - height,
        width,
        height,
      )
      if (above.top >= padding && !reserved.some((item) => intersects(above, item))) {
        return { mode: 'viewport-bottom', left: above.left, top: above.top, width, height }
      }
      const leftOfWorkbench = toRect(
        workbench.left - margin - width,
        clamp(bottom(workbench) - height, padding, input.viewport.height - padding - height),
        width,
        height,
      )
      if (leftOfWorkbench.left >= padding && !reserved.some((item) => intersects(leftOfWorkbench, item))) {
        return { mode: 'viewport-bottom', left: leftOfWorkbench.left, top: leftOfWorkbench.top, width, height }
      }
    }
    const candidate = toRect(
      clamp(input.viewport.width - padding - width, padding, input.viewport.width - padding - width),
      input.viewport.height - padding - height,
      width,
      height,
    )
    const blocker = reserved.find((item) => intersects(candidate, item))
    const top = blocker
      ? clamp(blocker.top - margin - height, padding, input.viewport.height - padding - height)
      : candidate.top
    return { mode: 'viewport-bottom', left: candidate.left, top, width, height }
  }

  if (
    !target ||
    target.width <= 0 ||
    target.height <= 0 ||
    !Number.isFinite(target.left) ||
    !Number.isFinite(target.top)
  ) {
    const width = Math.min(input.prompt.width, input.viewport.width - padding * 2)
    const height = Math.min(input.prompt.height, input.viewport.height - padding * 2)
    return placeFallback(width, height)
  }

  const width = Math.min(input.prompt.width, input.viewport.width - padding * 2)
  const height = Math.min(input.prompt.height, input.viewport.height - padding * 2)
  const centeredTop = target.top + target.height / 2 - height / 2
  const verticalTop = clamp(centeredTop, 0, input.viewport.height - height)

  const candidates: Array<{ mode: 'right' | 'left' | 'below'; rect: LayoutRect }> = [
    {
      mode: 'right',
      rect: toRect(right(target) + margin, verticalTop, width, height),
    },
    {
      mode: 'left',
      rect: toRect(target.left - margin - width, verticalTop, width, height),
    },
    {
      mode: 'below',
      rect: toRect(
        clamp(target.left, padding, input.viewport.width - padding - width),
        bottom(target) + margin,
        width,
        height,
      ),
    },
  ]

  const fitsViewport = (rect: LayoutRect): boolean =>
    rect.left >= padding &&
    right(rect) <= input.viewport.width - padding &&
    rect.top >= 0 &&
    bottom(rect) <= input.viewport.height

  const available = candidates.find(({ rect }) =>
    fitsViewport(rect) && !reserved.some((item) => intersects(rect, item)),
  )
  if (available) {
    return {
      mode: available.mode,
      left: available.rect.left,
      top: available.rect.top,
      width,
      height,
    }
  }

  return placeFallback(width, height)
}
