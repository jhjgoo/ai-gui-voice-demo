import { expect, it } from 'vitest'
import { buildPageActionIndex } from '../src/server/page-action-index.js'
import type { PageElement, PageObservation } from '../src/shared/page-protocol.js'

const handle = (elementId: string) => ({
  documentId: 'document-1',
  observationId: 'observation-1',
  pageRevision: 4,
  elementId,
})

const element = (elementId: string, overrides: Partial<PageElement> = {}): PageElement => ({
  handle: handle(elementId),
  tagName: 'button',
  accessibleName: elementId,
  availableActions: ['click'],
  ...overrides,
})

const page = (elements: PageElement[]): PageObservation => ({
  page: {
    runtimeId: 'runtime-1',
    documentId: 'document-1',
    observationId: 'observation-1',
    pageRevision: 4,
    url: 'https://example.test/form',
    title: 'Generic form',
  },
  state: 'ready',
  content: '',
  elements,
  validationErrors: [],
})

it('keeps every actionable target in the server index without provider truncation', () => {
  const observation = page(Array.from({ length: 300 }, (_, index) => element(`action-${index}`)))

  const index = buildPageActionIndex(observation)

  expect(index.targets).toHaveLength(300)
  expect(index.target('e300')?.element.handle).toEqual(handle('action-299'))
  expect(index.aliases.get('e300')).toEqual(handle('action-299'))
})

it('resolves structural containment when a child appears before its parent', () => {
  const field = element('field', {
    tagName: 'input',
    availableActions: ['input'],
    parentHandle: handle('form'),
  })
  const form = element('form', {
    tagName: 'form',
    role: 'form',
    availableActions: [],
  })

  const index = buildPageActionIndex(page([field, form]))

  expect(index.scopes).toHaveLength(1)
  expect(index.contains(field, form)).toBe(true)
  expect(index.scopes[0]).toMatchObject({ element: form, candidateIds: ['e1'] })
  expect(index.idFor(field)).toBe('e1')
})

it('derives target actions from generic affordances and ignores non-actionable structure', () => {
  const input = element('input', {
    tagName: 'input',
    availableActions: [],
    affordances: [{ action: 'input', source: 'native', evidence: [{ kind: 'native-editable' }] }],
  })
  const group = element('group', { role: 'group', availableActions: [] })

  const index = buildPageActionIndex(page([input, group]))

  expect(index.targets.map(({ id, actions }) => ({ id, actions }))).toEqual([{ id: 'e1', actions: ['input'] }])
  expect(index.scopes.map(({ element: scope }) => scope.handle.elementId)).toEqual(['group'])
})

it('indexes native fieldset and table rows as scopes without explicit roles', () => {
  const fieldset = element('fieldset', { tagName: 'fieldset', availableActions: [] })
  const field = element('field', {
    tagName: 'input',
    availableActions: ['input'],
    parentHandle: handle('fieldset'),
  })
  const row = element('row', { tagName: 'tr', availableActions: [] })
  const rowAction = element('row-action', { parentHandle: handle('row') })

  const index = buildPageActionIndex(page([field, fieldset, rowAction, row]))

  expect(index.scopes.map(({ element: scope, candidateIds }) => ({
    tagName: scope.tagName,
    candidateIds,
  }))).toEqual([
    { tagName: 'fieldset', candidateIds: ['e1'] },
    { tagName: 'tr', candidateIds: ['e2'] },
  ])
})

it('returns the nearest structural scope for nested targets', () => {
  const field = element('field', { tagName: 'input', availableActions: ['input'], parentHandle: handle('fieldset') })
  const fieldset = element('fieldset', { tagName: 'fieldset', availableActions: [], parentHandle: handle('form') })
  const form = element('form', { tagName: 'form', availableActions: [] })

  const index = buildPageActionIndex(page([field, form, fieldset]))

  expect(index.nearestScope(field)?.element).toBe(fieldset)
})

it('resolves a semantic target to the latest handle after reorder and rejects a remounted instance', () => {
  const row = (id: string, instanceId: string, childId: string, childInstanceId: string) => {
    const owner = element(id, { instanceId, tagName: 'tr', role: 'row', rowContext: instanceId, availableActions: [] })
    const field = element(childId, {
      instanceId: childInstanceId,
      tagName: 'input', role: 'textbox', accessibleName: 'Amount', availableActions: ['input'],
      parentHandle: owner.handle,
    })
    return [owner, field] as const
  }
  const [firstOwner, firstField] = row('row-a-old', 'record-a', 'amount-a-old', 'amount-a')
  const [, secondField] = row('row-b-old', 'record-b', 'amount-b-old', 'amount-b')
  const original = buildPageActionIndex(page([firstOwner, firstField, ...row('row-b-old', 'record-b', 'amount-b-old', 'amount-b')]))
  const targetIdentity = original.targetIdentity(firstField)
  const objectIdentity = original.objectIdentity(firstField)
  const [secondOwnerNew, secondFieldNew] = row('row-b-new', 'record-b', 'amount-b-new', 'amount-b')
  const [firstOwnerNew, firstFieldNew] = row('row-a-new', 'record-a', 'amount-a-new', 'amount-a')
  const reordered = buildPageActionIndex(page([secondOwnerNew, secondFieldNew, firstOwnerNew, firstFieldNew]))

  expect(reordered.targetByIdentity(targetIdentity, objectIdentity)?.element.handle.elementId).toBe('amount-a-new')
  const [, remountedField] = row('row-a-remount', 'record-a', 'amount-a-remount', 'amount-a-new-instance')
  const remounted = buildPageActionIndex(page([firstOwnerNew, remountedField, secondOwnerNew, secondField]))
  expect(remounted.targetByIdentity(targetIdentity, objectIdentity)).toBeUndefined()
})
