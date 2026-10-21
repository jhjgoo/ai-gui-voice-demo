import { expect, it } from 'vitest'
import { diffObservation, modelAliasesFor, progressFingerprint, projectAgentPageObservation, projectPageObservation } from '../src/server/model-projection.js'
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

it('projects every model-addressable action type including focus', () => {
  const focusTarget = {
    ...observation.elements[0]!,
    handle: { ...observation.elements[0]!.handle, elementId: 'focus-target' },
    availableActions: ['focus' as const],
    affordances: [{ action: 'focus' as const, source: 'native' as const, evidence: [{ kind: 'tab-focusable' as const }] }],
  }
  const current = { ...observation, elements: [focusTarget] }

  expect(projectPageObservation(current).elements).toEqual([
    expect.objectContaining({ id: 'e1', actions: ['focus'] }),
  ])
  expect(modelAliasesFor(current).get('e1')).toEqual(focusTarget.handle)
})

it('shows the input type to the Agent so it can prepare a compatible value', () => {
  const current = { ...observation, elements: observation.elements.map((element, index) =>
    index === 1 ? { ...element, inputType: 'number', accessibleName: '金额' } : element) }

  expect(projectPageObservation(current).elements[1]).toMatchObject({ name: '金额', inputType: 'number' })
})

it('keeps parent aliases when an actionable child is observed before its parent', () => {
  const child = {
    ...observation.elements[0]!,
    handle: { ...observation.elements[0]!.handle, elementId: 'child' },
    parentHandle: { ...observation.elements[0]!.handle, elementId: 'parent' },
  }
  const parent = {
    ...observation.elements[0]!,
    handle: { ...observation.elements[0]!.handle, elementId: 'parent' },
  }

  expect(projectPageObservation({ ...observation, elements: [child, parent] }).elements[0])
    .toMatchObject({ id: 'e1', parent: 'e2' })
})

it('projects the Runtime authorization fact without relying on control text', () => {
  const authorized = {
    ...observation,
    elements: observation.elements.map((element, index) => index === 0
      ? { ...element, accessibleName: 'Continue', requiresUserAuthorization: true }
      : element),
  }

  expect(projectPageObservation(authorized).elements[0]).toMatchObject({
    name: 'Continue',
    requiresAuthorization: true,
  })
})

it('includes authorization changes in the progress fingerprint', () => {
  const authorized = {
    ...observation,
    elements: observation.elements.map((element, index) => index === 0
      ? { ...element, requiresUserAuthorization: true }
      : element),
  }

  expect(progressFingerprint(projectPageObservation(observation)))
    .not.toBe(progressFingerprint(projectPageObservation(authorized)))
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

const structurallyLargeObservation = (): PageObservation => {
  const scopes = ['alpha', 'beta'].map((name) => ({
    handle: { ...observation.page, elementId: `${name}-fieldset` },
    tagName: 'fieldset', accessibleName: `${name} section`, instanceId: `${name}-scope`, availableActions: [],
  })) satisfies PageObservation['elements']
  const fields = scopes.flatMap((scope, scopeIndex) => Array.from({ length: 60 }, (_, index) => ({
    handle: { ...observation.page, elementId: `field-${scopeIndex}-${index}` },
    parentHandle: scope.handle,
    relation: 'contains' as const,
    tagName: 'input', accessibleName: `Field ${scopeIndex}-${index}`, availableActions: ['input' as const],
    affordances: [{ action: 'input' as const, source: 'native' as const, evidence: [{ kind: 'native-editable' as const }] }],
  })))
  return { ...observation, content: 'Large generic form', elements: [...scopes, ...fields] }
}

it('projects a large structured page as complete scope summaries with explicit omission counts', () => {
  const projected = projectAgentPageObservation(structurallyLargeObservation())

  expect(projected.elements).toEqual([])
  expect(projected.actionSpace).toMatchObject({
    mode: 'scoped', partial: true, originalCount: 120, shownCount: 0, omittedCount: 120,
    selectedScopeIds: [],
    scopes: [
      { id: 's1', name: 'alpha section', candidateCount: 60 },
      { id: 's2', name: 'beta section', candidateCount: 60 },
    ],
  })
})

it('expands selected scopes from the same observation without renumbering target aliases', () => {
  const projected = projectAgentPageObservation(structurallyLargeObservation(), ['s2'])

  expect(projected.elements).toHaveLength(60)
  expect(projected.elements[0]).toMatchObject({ id: 'e61', name: 'Field 1-0', actions: ['input'] })
  expect(projected.actionSpace).toMatchObject({ shownCount: 60, omittedCount: 60, selectedScopeIds: ['s2'] })
})

it('keeps the complete Agent projection when no safe structural partition exists', () => {
  const flat = {
    ...observation,
    elements: Array.from({ length: 120 }, (_, index) => ({
      ...observation.elements[1]!,
      handle: { ...observation.elements[1]!.handle, elementId: `flat-${index}` },
      accessibleName: `Flat ${index}`,
    })),
  }

  const projected = projectAgentPageObservation(flat)

  expect(projected.elements).toHaveLength(120)
  expect(projected.actionSpace).toBeUndefined()
})
