import { describe, expect, it } from 'vitest'
import { autonomyScenarios, evaluateScenarioState } from './jev-autonomy-scenarios.js'

describe('JEV autonomy scenario catalog', () => {
  it('keeps one uniquely identified scenario for every planned behavior class', () => {
    expect(autonomyScenarios.map(({ id }) => id)).toEqual([
      'five-field-owned-combobox',
      'two-object-create',
      'dependent-cascade',
      'async-search',
      'menu-to-dialog',
      'mid-run-modification',
      'unknown-dispatch-result',
      'large-candidate-set',
      'authorization-boundary',
      'debug-missing-value-supplement',
      'native-date-input',
      'missing-value-amendment',
      'synonym-and-mixed-controls',
    ])
  })

  it('keeps a held-out cohort that is not used while tuning the controller', () => {
    const debug = autonomyScenarios.filter(({ cohort }) => cohort === 'debug')
    const heldout = autonomyScenarios.filter(({ cohort }) => cohort === 'heldout')

    expect(debug.length).toBeGreaterThanOrEqual(6)
    expect(heldout.length).toBeGreaterThanOrEqual(3)
    expect(new Set([...debug, ...heldout].map(({ id }) => id)).size).toBe(autonomyScenarios.length)
  })

  it('separates model-visible task text from the independent expected state', () => {
    for (const scenario of autonomyScenarios) {
      expect(scenario.task.trim().length).toBeGreaterThan(0)
      expect(scenario.initialHtml).toContain('<!doctype html>')
      expect(scenario.expectedState).not.toBe(scenario.task)
      expect(scenario.task).not.toContain(JSON.stringify(scenario.expectedState))
    }
  })

  it('models a user correction as a later turn instead of changing the initial oracle', () => {
    const modification = autonomyScenarios.find(({ id }) => id === 'mid-run-modification')
    expect(modification?.userTurns).toEqual([
      { after: 'first_object_saved', text: '第二条工作餐金额改成 480 元，第一条高铁票保持不变；修改后再确认金额。', kind: 'correction' },
    ])
    expect(modification?.expectedState).toMatchObject({
      objects: [
        { logicalId: 'first', amount: '553' },
        { logicalId: 'second', amount: '480' },
      ],
      counters: { confirmed: 1 },
    })
  })

  it('keeps a debug-cohort user supplement without consuming the held-out amendment case', () => {
    const supplement = autonomyScenarios.find(({ id }) => id === 'debug-missing-value-supplement')
    const heldout = autonomyScenarios.find(({ id }) => id === 'missing-value-amendment')

    expect(supplement).toMatchObject({
      cohort: 'debug',
      userTurns: [],
      userAnswers: [{ purpose: 'input', value: '金额补充为 66 元，请继续完成。' }],
      expectedState: { fields: { description: '项目茶歇', amount: '66' } },
    })
    expect(heldout?.cohort).toBe('heldout')
  })

  it('models explicit authorization as a user answer instead of silently granting it', () => {
    const authorization = autonomyScenarios.find(({ id }) => id === 'authorization-boundary')
    expect(authorization?.userAnswers).toEqual([
      { purpose: 'action_authorization', optionId: 'authorize', value: '确认执行' },
    ])
  })
})


it('judges logical object contents independently of creation order and rejects exchanged values', () => {
  const expected = { objects: [{ logicalId: 'first', amount: '31' }, { logicalId: 'second', amount: '47' }] }
  expect(evaluateScenarioState(expected, {}, { objects: [...expected.objects].reverse() }).every(c => c.matched)).toBe(true)
  expect(evaluateScenarioState(expected, {}, { objects: [{ logicalId: 'first', amount: '47' }, { logicalId: 'second', amount: '31' }] }).every(c => c.matched)).toBe(false)
  expect(evaluateScenarioState(expected, {}, { objects: [expected.objects[0], expected.objects[0]] }).every(c => c.matched)).toBe(false)
})

it('distinguishes fill-only and saved endpoints even with identical displayed fields', () => {
  const values = { name: 'Nora' }
  const fill = { fields: values, counters: { saved: 0 } }
  const save = { fields: values, savedObject: values, counters: { saved: 1 } }
  expect(evaluateScenarioState(fill, values, { saved: 0 }).every(c => c.matched)).toBe(true)
  expect(evaluateScenarioState(fill, values, { saved: 1, savedObject: values }).every(c => c.matched)).toBe(false)
  expect(evaluateScenarioState(save, values, { saved: 0 }).every(c => c.matched)).toBe(false)
  expect(evaluateScenarioState(save, values, { saved: 1, savedObject: values }).every(c => c.matched)).toBe(true)
})
