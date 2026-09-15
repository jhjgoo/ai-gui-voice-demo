import { expect, it } from 'vitest'
import { diffObservation, modelAliasesFor, progressFingerprint, projectPageObservation } from '../src/server/model-projection.js'
import type { PageObservation } from '../src/shared/protocol.js'
import { cityPickerLoopTraceFixture } from './fixtures/agent-city-picker-loop-trace.js'

const observation: PageObservation = {
  page: {
    runtimeId: 'runtime-1', documentId: 'document-1', observationId: 'observation-1', pageRevision: 7,
    url: 'https://example.test/', title: 'Expense', temporalContext: { localDate: '2026-09-09', timeZone: 'Asia/Shanghai' },
  },
  state: 'ready', content: 'A'.repeat(10_000), validationErrors: [],
  elements: [
    { handle: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 7, elementId: 'container' }, tagName: 'div', accessibleName: 'A'.repeat(2_000), availableActions: ['click'], affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'onclick-property' }] }] },
    { handle: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 7, elementId: 'input-1' }, tagName: 'input', role: 'input', accessibleName: '报销标题', value: '', availableActions: ['input'], affordances: [{ action: 'input', source: 'native', evidence: [{ kind: 'native-editable' }] }] },
  ],
}

it('projects only actionable elements with short aliases and bounded text', () => {
  const projected = projectPageObservation(observation)
  expect(projected.elements).toHaveLength(2)
  expect(projected.elements[0]!.id).toBe('e1')
  expect(projected.elements[0]!.name).toHaveLength(160)
  expect(projected.content).toHaveLength(1_000)
  expect(projected.page.temporalContext).toEqual({ localDate: '2026-09-09', timeZone: 'Asia/Shanghai' })
  expect(JSON.stringify(projected)).not.toContain('affordances')
  expect(JSON.stringify(projected)).not.toContain('parentHandle')
})

it('maps aliases back to the current full handles', () => {
  const aliases = modelAliasesFor(observation)
  expect(aliases.get('e2')).toEqual(observation.elements[1]!.handle)
})

it('does not count observation identity changes as page progress', () => {
  const before = projectPageObservation(observation)
  const after = projectPageObservation({
    ...observation,
    page: { ...observation.page, observationId: 'observation-2', pageRevision: 8 },
    elements: observation.elements.map((element) => ({
      ...element,
      handle: { ...element.handle, observationId: 'observation-2', pageRevision: 8 },
    })),
  })

  expect(progressFingerprint(after)).toBe(progressFingerprint(before))
  expect(diffObservation(before, after)).toEqual({ added: [], removed: [], changed: [] })
})

it('reports a newly added duplicate-named form field by stable ordinal', () => {
  const before = projectPageObservation(observation)
  const addedInput = {
    ...observation.elements[1]!,
    handle: { ...observation.elements[1]!.handle, elementId: 'input-2' },
  }
  const after = projectPageObservation({ ...observation, elements: [...observation.elements, addedInput] })

  const delta = diffObservation(before, after)
  expect(delta.added).toEqual([
    expect.objectContaining({ name: '报销标题', value: '' }),
  ])
  expect(progressFingerprint(after)).not.toBe(progressFingerprint(before))
})

it('reports an input value change without exposing the runtime handle', () => {
  const before = projectPageObservation(observation)
  const after = projectPageObservation({
    ...observation,
    elements: observation.elements.map((element, index) => index === 1
      ? { ...element, value: 'A4打印纸' }
      : element),
  })

  const delta = diffObservation(before, after)
  expect(delta.changed).toEqual([
    expect.objectContaining({ before: '', after: 'A4打印纸' }),
  ])
  expect(JSON.stringify(delta)).not.toContain('input-1')
})

it('keeps city field labels and aliases stable when placeholder text becomes a selected value', () => {
  const [initialObservation, destinationSelected] = cityPickerLoopTraceFixture.observations
  const initial = projectPageObservation(initialObservation)
  const selected = projectPageObservation(destinationSelected)
  type FutureModelElement = typeof initial.elements[number] & {
    field?: { id: string; label: string; value?: string; group?: string }
  }

  for (const [index, field] of [
    { id: 'city-origin', label: '出发地' },
    { id: 'city-destination', label: '目的地' },
  ].entries()) {
    const before = initial.elements[index] as FutureModelElement
    const after = selected.elements[index] as FutureModelElement
    expect(before.id).toBe(`e${index + 1}`)
    expect(after.id).toBe(`e${index + 1}`)
    expect(before.field).toMatchObject({ id: field.id, label: field.label })
    expect(after.field).toMatchObject({ id: field.id, label: field.label })
  }
  expect((selected.elements[1] as FutureModelElement).field).toMatchObject({ value: '杭州市' })
})

it('exposes an owner transition when a remounted gridcell moves from one control to another', () => {
  const gridcell = {
    handle: { ...observation.elements[1]!.handle, elementId: 'date-11' },
    tagName: 'td', role: 'gridcell', accessibleName: '11', optionFor: 'start-control',
    availableActions: ['click'], affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
  } satisfies PageObservation['elements'][number]
  const before = projectPageObservation({ ...observation, elements: [...observation.elements, gridcell] })
  const after = projectPageObservation({
    ...observation,
    page: { ...observation.page, observationId: 'observation-2', pageRevision: 8 },
    elements: [...observation.elements, {
      ...gridcell,
      handle: { ...gridcell.handle, observationId: 'observation-2', pageRevision: 8 },
      optionFor: 'end-control',
    }],
  })

  const delta = diffObservation(before, after)
  const ownerKeys = [...delta.added, ...delta.removed, ...delta.changed].map(({ key }) => key).join('|')
  expect(ownerKeys).toContain('end-control')
})
