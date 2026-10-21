import { describe, expect, it } from 'vitest'
import { pairedArmOrder, pairedComparisonOrder } from './jev-benchmark-schedule.js'

describe('JEV benchmark schedule', () => {
  it('is reproducible for a recorded seed', () => {
    expect(pairedArmOrder('release-42', 'async-search', 1))
      .toEqual(pairedArmOrder('release-42', 'async-search', 1))
  })

  it('crosses the arm order within every two repeats', () => {
    const first = pairedArmOrder('release-42', 'async-search', 1)
    const second = pairedArmOrder('release-42', 'async-search', 2)

    expect(second).toEqual([...first].reverse())
    expect(new Set([...first, ...second])).toEqual(new Set(['shared-agent', 'plan-jev']))
  })

  it('crosses any declared pair without changing its members', () => {
    const first = pairedComparisonOrder('release-42', 'menu-to-dialog', 1, ['plan-deterministic', 'plan-jev'])
    const second = pairedComparisonOrder('release-42', 'menu-to-dialog', 2, ['plan-deterministic', 'plan-jev'])

    expect(second).toEqual([...first].reverse())
    expect(new Set([...first, ...second])).toEqual(new Set(['plan-deterministic', 'plan-jev']))
  })
})
