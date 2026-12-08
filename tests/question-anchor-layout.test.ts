import { describe, expect, it } from 'vitest'
import { calculateQuestionPlacement, type LayoutRect } from '../src/web/sdk-runtime/QuestionAnchorLayout.js'

const rect = (left: number, top: number, width: number, height: number): LayoutRect => ({
  left,
  top,
  width,
  height,
})

describe('calculateQuestionPlacement', () => {
  it('prefers the right side when it fits', () => {
    expect(calculateQuestionPlacement({
      target: rect(100, 100, 160, 32),
      prompt: { width: 340, height: 220 },
      viewport: { width: 800, height: 600 },
    })).toEqual({ mode: 'right', left: 274, top: 6, width: 340, height: 220 })
  })

  it('uses the left side when the right side overflows', () => {
    expect(calculateQuestionPlacement({
      target: rect(620, 100, 160, 32),
      prompt: { width: 340, height: 220 },
      viewport: { width: 800, height: 600 },
    })).toEqual({ mode: 'left', left: 266, top: 6, width: 340, height: 220 })
  })

  it('uses below when neither side fits', () => {
    expect(calculateQuestionPlacement({
      target: rect(220, 80, 360, 32),
      prompt: { width: 340, height: 180 },
      viewport: { width: 760, height: 600 },
    })).toEqual({ mode: 'below', left: 220, top: 126, width: 340, height: 180 })
  })

  it('uses a bottom sheet on mobile', () => {
    expect(calculateQuestionPlacement({
      target: rect(20, 80, 200, 32),
      prompt: { width: 340, height: 260 },
      viewport: { width: 390, height: 844 },
      reserved: [rect(10, 724, 370, 110)],
    })).toEqual({ mode: 'viewport-bottom', left: 10, top: 444, width: 370, height: 260 })
  })

  it('falls back when the target is zero-sized', () => {
    expect(calculateQuestionPlacement({
      target: rect(100, 100, 0, 0),
      prompt: { width: 340, height: 220 },
      viewport: { width: 800, height: 600 },
    }).mode).toBe('viewport-bottom')
  })

  it('avoids a desktop workbench rectangle when another placement is available', () => {
    expect(calculateQuestionPlacement({
      target: rect(500, 430, 160, 32),
      prompt: { width: 340, height: 180 },
      viewport: { width: 900, height: 600 },
      reserved: [rect(520, 404, 364, 180)],
    }).mode).toBe('left')
  })

  it('places an unanchored prompt directly above a compact bottom-right workbench', () => {
    expect(calculateQuestionPlacement({
      prompt: { width: 360, height: 220 },
      viewport: { width: 1440, height: 900 },
      reserved: [rect(1060, 764, 364, 120)],
    })).toEqual({ mode: 'viewport-bottom', left: 1064, top: 530, width: 360, height: 220 })
  })

  it('places an unanchored prompt beside a tall expanded workbench instead of the far left edge', () => {
    expect(calculateQuestionPlacement({
      prompt: { width: 360, height: 260 },
      viewport: { width: 1440, height: 900 },
      reserved: [rect(1060, 120, 364, 704)],
    })).toEqual({ mode: 'viewport-bottom', left: 686, top: 564, width: 360, height: 260 })
  })
})
