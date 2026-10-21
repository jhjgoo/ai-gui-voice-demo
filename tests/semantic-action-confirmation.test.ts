import { expect, it } from 'vitest'
import { evaluateSemanticConfirmation, evaluateSemanticProgress, semanticIntentFor } from '../src/server/semantic-action-progress.js'
import { pageObservationSchema } from '../src/shared/page-protocol.js'

const observation = (value: string, controlValue: string | undefined = value, documentId = 'doc') => pageObservationSchema.parse({
  page: { runtimeId: 'r', documentId, observationId: 'o', pageRevision: 1, url: 'https://example.test', title: 'Form' },
  state: 'ready', content: '', validationErrors: [],
  elements: [{ handle: { documentId, observationId: 'o', pageRevision: 1, elementId: 'field' }, tagName: 'input', role: 'textbox',
    accessibleName: 'Title', value, control: { id: 'title', label: 'Title', ...(controlValue === undefined ? {} : { value: controlValue }) }, availableActions: ['input'] }],
})

it('reads explicit empty element values when an older SDK omitted control.value', () => {
  const before = observation('')
  delete before.elements[0]!.control!.value
  const after = observation('Invoice')
  const intent = semanticIntentFor({ type: 'input', target: before.elements[0]!.handle, value: 'Invoice' }, before)
  expect(evaluateSemanticProgress(intent, before, after)).toBe('changed')
  expect(evaluateSemanticConfirmation(intent, before, after)).toBe('satisfied')
})

it('does not mistake a changed but incorrect field value for expected-value confirmation', () => {
  const before = observation('')
  const intent = semanticIntentFor({ type: 'input', target: before.elements[0]!.handle, value: 'Invoice' }, before)
  expect(evaluateSemanticProgress(intent, before, observation('Wrong'))).toBe('changed')
  expect(evaluateSemanticConfirmation(intent, before, observation('Wrong'))).toBe('not-observed')
})

it('requires the same document and control instance when confirming a write', () => {
  const before = observation('')
  Object.assign(before.elements[0]!, { instanceId: 'dom-1' })
  const intent = semanticIntentFor({ type: 'input', target: before.elements[0]!.handle, value: 'Invoice' }, before)
  expect(evaluateSemanticConfirmation(intent, before, observation('Invoice', 'Invoice', 'new-doc'))).toBe('unknown')
  const replacement = observation('Invoice')
  Object.assign(replacement.elements[0]!, { instanceId: 'dom-2' })
  replacement.elements[0]!.handle.elementId = 'replacement'
  expect(evaluateSemanticConfirmation(intent, before, replacement)).toBe('unknown')
})

it('accepts fresh observation handles for the same stable DOM instance', () => {
  const before = observation(''), after = observation('Invoice')
  Object.assign(before.elements[0]!, { instanceId: 'dom-1' })
  Object.assign(after.elements[0]!, { instanceId: 'dom-1' })
  after.elements[0]!.handle.elementId = 'new-handle'
  const intent = semanticIntentFor({ type: 'input', target: before.elements[0]!.handle, value: 'Invoice' }, before)
  expect(evaluateSemanticConfirmation(intent, before, after)).toBe('satisfied')
})

it('confirms a plain native input by its handle without requiring synthesized control metadata', () => {
  const before = observation(''); const after = observation('Invoice')
  delete before.elements[0]!.control; delete after.elements[0]!.control
  const intent = semanticIntentFor({ type: 'input', target: before.elements[0]!.handle, value: 'Invoice' }, before)
  expect(evaluateSemanticConfirmation(intent, before, after)).toBe('satisfied')
})

it('confirms owned option selection from the owner readback, not from a disappearing option', () => {
  const before = observation('')
  before.elements[0]!.role = 'combobox'
  before.elements.push({ handle: { ...before.elements[0]!.handle, elementId: 'option' }, tagName: 'div', role: 'option', accessibleName: 'Market', optionFor: 'title', availableActions: ['click'] })
  const action = { type: 'click' as const, target: before.elements[1]!.handle }
  const intent = semanticIntentFor(action, before)
  expect(evaluateSemanticConfirmation(intent, before, observation('Market'))).toBe('satisfied')
  expect(evaluateSemanticConfirmation(intent, before, observation('Research'))).toBe('not-observed')
})

it('confirms unnamed native inputs across rotating handles using stable DOM identity', () => {
  const before = observation(''), after = observation('Invoice')
  delete before.elements[0]!.control; delete after.elements[0]!.control
  before.elements[0]!.instanceId = after.elements[0]!.instanceId = 'dom-native'
  after.elements[0]!.handle.elementId = 'fresh-handle'
  const intent = semanticIntentFor({ type: 'input', target: before.elements[0]!.handle, value: 'Invoice' }, before)
  expect(evaluateSemanticConfirmation(intent, before, after)).toBe('satisfied')
})

it.each(['rowContext', 'accessibleName'] as const)('rejects delayed readback after row %s changes', changed => {
  const before = observation(''), after = observation('Invoice')
  for (const [page, context] of [[before, 'Shanghai'], [after, 'Beijing']] as const) {
    const rowHandle = { ...page.elements[0]!.handle, elementId: 'row' }
    page.elements[0]!.instanceId = 'same-leaf'
    page.elements[0]!.parentHandle = rowHandle
    page.elements.push({ handle: rowHandle, instanceId: 'same-row', tagName: 'div', role: 'row', rowContext: changed === 'rowContext' ? context : 'Details', ...(changed === 'accessibleName' ? { accessibleName: context } : {}) })
  }
  const intent = semanticIntentFor({ type: 'input', target: before.elements[0]!.handle, value: 'Invoice' }, before)
  expect(evaluateSemanticConfirmation(intent, before, after)).toBe('unknown')
})
