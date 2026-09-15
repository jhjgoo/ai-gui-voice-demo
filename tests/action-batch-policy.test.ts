import { describe, expect, it } from 'vitest'
import type { AgentActionEntry } from '../src/shared/agent-decision.js'
import type { PageObservation, PageElement } from '../src/shared/page-protocol.js'
import { compileActionPlan } from '../src/server/action-batch-policy.js'

const handle = (id: string) => ({ documentId: 'doc', observationId: 'obs', pageRevision: 1, elementId: id })
const action = (type: 'input' | 'select' | 'click', target: string, value = 'x'): AgentActionEntry => ({
  action: type === 'input' ? { type, target: handle(target), value }
    : type === 'select' ? { type, target: handle(target), value }
      : { type, target: handle(target) },
  reason: 'test',
})
const element = (id: string, overrides: Partial<PageElement> = {}): PageElement => ({
  handle: handle(id), tagName: 'input', accessibleName: id,
  state: {}, affordances: [{ action: 'input', source: 'native', evidence: [{ kind: 'native-editable' }] }],
  availableActions: ['input'], ...overrides,
})
const observation = (elements: PageElement[]): PageObservation => ({
  page: { runtimeId: 'runtime', documentId: 'doc', observationId: 'obs', pageRevision: 1, url: 'https://example.test/', title: 'test' },
  state: 'ready', content: '', elements, validationErrors: [],
})
describe('compileActionPlan', () => {
  it.each([
    ['two independent native inputs', [element('a'), element('b')], [action('input', 'a'), action('input', 'b')], 'batch'],
    ['two native selects', [
      element('a', { tagName: 'select', choices: [{ text: 'x', value: 'x', disabled: false }], affordances: [{ action: 'select', source: 'native', evidence: [{ kind: 'native-element' }] }], availableActions: ['select'] }),
      element('b', { tagName: 'select', choices: [{ text: 'y', value: 'y', disabled: false }], affordances: [{ action: 'select', source: 'native', evidence: [{ kind: 'native-element' }] }], availableActions: ['select'] }),
    ], [action('select', 'a'), action('select', 'b')], 'batch'],
  ])('%s', (_name, elements, actions, kind) => {
    expect(compileActionPlan(actions, observation(elements)).kind).toBe(kind)
  })

  it.each([
    ['readonly input', element('a', { state: { readOnly: true } }), 'unsafe-input'],
    ['disabled input', element('a', { state: { disabled: true } }), 'unsafe-input'],
    ['combobox input', element('a', { role: 'combobox' }), 'unsafe-input'],
  ])('%s remains atomic', (_name, target, boundary) => {
    const result = compileActionPlan([action('input', 'a'), action('input', 'b')], observation([target, element('b')]))
    expect(result).toMatchObject({ kind: 'atomic', deferredCount: 1, boundary })
  })

  it('does not batch duplicate targets', () => {
    expect(compileActionPlan([action('input', 'a'), action('input', 'a')], observation([element('a')]))).toMatchObject({ kind: 'atomic', deferredCount: 1, boundary: 'duplicate-target' })
  })

  it('compiles only the safe prefix before a click', () => {
    const result = compileActionPlan([action('input', 'a'), action('input', 'b'), action('click', 'c')], observation([element('a'), element('b'), element('c', { tagName: 'button', affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }], availableActions: ['click'] })]))
    expect(result).toMatchObject({ kind: 'batch', deferredCount: 1, boundary: 'click' })
    expect(result.kind === 'batch' && result.actions).toHaveLength(2)
  })

  it('keeps clicks atomic and defers the rest', () => {
    const result = compileActionPlan([action('click', 'a'), action('click', 'b')], observation([element('a'), element('b')]))
    expect(result).toMatchObject({ kind: 'atomic', deferredCount: 1, boundary: 'click' })
  })

  it('does not batch controls in the same composite group', () => {
    const a = element('a', { control: { id: 'origin', label: 'Origin', groupId: 'travel' } })
    const b = element('b', { control: { id: 'destination', label: 'Destination', groupId: 'travel' } })
    expect(compileActionPlan([action('click', 'a'), action('click', 'b')], observation([a, b]))).toMatchObject({ kind: 'atomic', deferredCount: 1 })
  })

  it('defers stale option actions after a candidate click', () => {
    const option = element('option', { tagName: 'div', role: 'option', optionFor: 'origin', affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }], availableActions: ['click'] })
    const result = compileActionPlan([action('click', 'option'), action('input', 'a')], observation([option, element('a')]))
    expect(result).toMatchObject({ kind: 'atomic', deferredCount: 1, boundary: 'click' })
  })
})
