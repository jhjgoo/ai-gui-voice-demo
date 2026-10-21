import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  autonomyScenarios,
  createScenarioFaultState,
  dispatchWithScenarioFaults,
  expandScenarioRuns,
  scenarioRunContent,
} from '../fixtures/jev-autonomy-scenarios.js'

describe('JEV autonomy scenario runs', () => {
  it('expands every scenario into one base run plus executable variants', () => {
    const scenarios = autonomyScenarios
    const runs = expandScenarioRuns(scenarios)
    expect(runs).toHaveLength(scenarios.length + scenarios.reduce((total, scenario) => total + scenario.variants.length, 0))
    expect(runs.filter(run => run.variantId === 'base')).toHaveLength(scenarios.length)
    expect(new Set(runs.map(run => run.runId)).size).toBe(runs.length)
  })

  it('makes each declared variant change page, input, or transport behavior', () => {
    const variants = autonomyScenarios.flatMap(scenario => scenario.variants)

    expect(variants.length).toBeGreaterThanOrEqual(4)
    expect(variants.every(variant =>
      'initialHtml' in variant
      || 'userTurns' in variant
      || 'userAnswers' in variant
      || 'faults' in variant && Array.isArray(variant.faults) && variant.faults.length > 0,
    )).toBe(true)

    const byId = new Map(variants.map(variant => [variant.id, variant]))
    expect(byId.get('non-button-menu-item')?.initialHtml).toContain('<div id="new" role="menuitem"')
    expect(byId.get('delayed-results')?.initialHtml).toContain('},180)')
    expect(byId.get('objects-reordered')?.faults).toContainEqual({ kind: 'reorder_repeated_objects', afterAction: 2 })
    expect(byId.get('lost-result')?.faults).toContainEqual({ kind: 'drop_dispatch_result_after_effect', count: 1 })
  })

  it('hashes the effective variant content rather than only the base case', () => {
    const runs = expandScenarioRuns([autonomyScenarios.find(scenario => scenario.id === 'async-search')!])
    const hashes = runs.map(run => createHash('sha256').update(JSON.stringify(scenarioRunContent(run))).digest('hex'))
    expect(new Set(hashes).size).toBe(runs.length)
  })

  it('fires generic faults by request kind and action ordinal without case IDs', () => {
    const state = createScenarioFaultState([
      { kind: 'delay_readback', ms: 25 },
      { kind: 'drop_dispatch_result_after_effect', count: 1 },
      { kind: 'reorder_repeated_objects', afterAction: 2 },
      { kind: 'remount_surface', afterAction: 3 },
    ])

    expect(state.afterRequest('page.observe.request')).toEqual({
      delayMs: 25, dropResult: false, reorderRepeatedObjects: false, remountSurface: false,
    })
    expect(state.afterRequest('page.execute.request')).toEqual({
      delayMs: 25, dropResult: true, reorderRepeatedObjects: false, remountSurface: false,
    })
    expect(state.afterRequest('page.execute.request')).toEqual({
      delayMs: 25, dropResult: false, reorderRepeatedObjects: true, remountSurface: false,
    })
    expect(state.afterRequest('page.execute.batch.request')).toEqual({
      delayMs: 25, dropResult: false, reorderRepeatedObjects: false, remountSurface: true,
    })
  })

  it('drops an execution result only after the page effect and fault mutation occurred', async () => {
    const order: string[] = []

    const state = createScenarioFaultState([{ kind: 'drop_dispatch_result_after_effect', count: 1 }])
    await expect(dispatchWithScenarioFaults(
      state,
      'page.execute.request',
      async () => { order.push('page-effect'); return 'result' },
      async () => { order.push('fault-mutation') },
    )).rejects.toMatchObject({ name: 'ScenarioDispatchResultDroppedError' })
    expect(order).toEqual(['page-effect', 'fault-mutation'])
  })

  it('does not consume a drop fault when execution failed without confirmed readback', async () => {
    const state = createScenarioFaultState([{ kind: 'drop_dispatch_result_after_effect', count: 1 }])
    const confirmed = (result: { status: string; readback?: unknown }) =>
      result.status === 'succeeded' && result.readback !== undefined

    await expect(dispatchWithScenarioFaults(
      state,
      'page.execute.request',
      async () => ({ status: 'failed' }),
      async () => {},
      confirmed,
    )).resolves.toEqual({ status: 'failed' })
    await expect(dispatchWithScenarioFaults(
      state,
      'page.execute.request',
      async () => ({ status: 'succeeded', readback: { count: 1 } }),
      async () => {},
      confirmed,
    )).rejects.toMatchObject({ name: 'ScenarioDispatchResultDroppedError' })
  })

  it('declares generic browser probe steps for the high-risk runnable variants', () => {
    const probes = new Map(autonomyScenarios.map(scenario => [scenario.id, Reflect.get(scenario, 'smokeProbe')]))

    expect(probes.get('unknown-dispatch-result')).toBeTruthy()
    expect(probes.get('mid-run-modification')).toBeTruthy()
    expect(probes.get('async-search')).toBeTruthy()
    expect(probes.get('menu-to-dialog')).toBeTruthy()
    const lostResult = autonomyScenarios.find(scenario => scenario.id === 'unknown-dispatch-result')
      ?.variants.find(variant => variant.id === 'lost-result')
    expect(Reflect.get(lostResult ?? {}, 'smokeProbe')).toMatchObject({
      steps: [{ operation: 'click', expectResult: 'dropped' }],
    })
  })
})
