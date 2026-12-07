import { expect, it } from 'vitest'
import { diffObservation, modelAliasesFor, progressFingerprint, projectAgentPageObservation, projectPageObservation } from '../src/server/model-projection.js'
import type { PageObservation } from '../src/shared/protocol.js'
import { activeCalendarObservation } from './fixtures/active-calendar.js'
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

it('keeps the no-flag compact Agent projection unchanged when observation regions are present', () => {
  const projected = projectAgentPageObservation(activeCalendarObservation() as PageObservation)

  expect(projected.elements.filter(({ role }) => role === 'gridcell')).toHaveLength(0)
  expect(projected.actionSpace).not.toHaveProperty('regions')
})

it('projects a bounded active calendar when the explicit region flag is enabled', () => {
  const projected = projectAgentPageObservation(
    activeCalendarObservation() as PageObservation, [], 'bounded', true,
  )

  expect(projected.elements.filter(({ role }) => role === 'gridcell')).toHaveLength(41)
  expect(projected.elements.map(({ name }) => name)).toContain('Previous month')
  expect(projected.actionSpace).toMatchObject({
    selectedScopeIds: ['r1'],
    regions: [
      { id: 'r1', completeness: 'complete', context: [{ role: 'heading', name: 'Month 2026-11' }] },
    ],
  })
})

it('defers all equal-priority regions when their combined target budget exceeds the cap', () => {
  const current = regionObservation([60, 60])
  const projected = projectAgentPageObservation(current, [], 'bounded', true)

  expect(projected.elements).toHaveLength(0)
  expect(projected.actionSpace?.regions?.map(({ id, completeness, omittedReason }) => ({
    id, completeness, omittedReason,
  }))).toEqual([
    { id: 'r1', completeness: 'deferred', omittedReason: 'budget' },
    { id: 'r2', completeness: 'deferred', omittedReason: 'budget' },
  ])
})

const regionObservation = (counts: number[], active = true): PageObservation => {
  const current = structurallyLargeObservation()
  const page = observation.page
  current.interactionRegions = counts.map((count, regionIndex) => {
    const root = {
      handle: { ...page, elementId: `region-${regionIndex}` },
      tagName: 'div', role: 'grid', accessibleName: `Region ${regionIndex}`, availableActions: [],
    } satisfies PageObservation['elements'][number]
    const rows = Array.from({ length: Math.ceil(count / 20) }, (_, rowIndex) => ({
      handle: { ...root.handle, elementId: `region-${regionIndex}-row-${rowIndex}` },
      parentHandle: root.handle, relation: 'contains' as const,
      tagName: 'div', role: 'row', availableActions: [],
    }))
    const members = Array.from({ length: count }, (_, index) => ({
      handle: { ...root.handle, elementId: `region-${regionIndex}-member-${index}` },
      parentHandle: rows[Math.floor(index / 20)]!.handle, relation: 'contains' as const,
      tagName: 'button', accessibleName: `Choice ${regionIndex}-${index}`,
      availableActions: ['click' as const],
      affordances: [{ action: 'click' as const, source: 'native' as const, evidence: [{ kind: 'native-element' as const }] }],
    }))
    current.elements.push(root, ...rows, ...members)
    return {
      id: `r${regionIndex + 1}`, root: root.handle, role: 'grid', name: root.accessibleName,
      members: members.map(({ handle }) => handle),
      context: [{ role: 'heading', name: 'x' }],
      evidence: { boundary: 'semantic' as const, focusWithin: active },
    }
  })
  return current
}

const projectedRegionBytes = (projection: ReturnType<typeof projectAgentPageObservation>): number => {
  const regions = projection.actionSpace!.regions!.filter(({ completeness }) => completeness === 'complete')
  const memberIds = new Set(regions.flatMap(({ memberIds }) => memberIds))
  return Buffer.byteLength(JSON.stringify({
    regions,
    elements: projection.elements.filter(({ id }) => memberIds.has(id)),
  }), 'utf8')
}

it('admits exactly 100 regional targets and marks 101 partial with real child scopes', () => {
  const atLimit = projectAgentPageObservation(regionObservation([100]), [], 'bounded', true)
  const overLimit = projectAgentPageObservation(regionObservation([101]), ['r1'], 'bounded', true)

  expect(atLimit.elements).toHaveLength(100)
  expect(atLimit.actionSpace?.regions?.[0]?.completeness).toBe('complete')
  expect(overLimit.elements).toHaveLength(0)
  expect(overLimit.actionSpace?.regions?.[0]).toMatchObject({
    completeness: 'partial', omittedReason: 'oversize', candidateCount: 101,
    childScopeIds: expect.any(Array),
  })
  const childScopeId = overLimit.actionSpace!.regions![0]!.childScopeIds[0]!
  expect(overLimit.actionSpace!.scopes.some(({ id }) => id === childScopeId)).toBe(true)
  const inspected = projectAgentPageObservation(regionObservation([101]), [childScopeId], 'bounded', true)
  expect(inspected.elements).toHaveLength(20)
  expect(inspected.actionSpace?.regions?.[0]?.completeness).toBe('partial')
})

it('uses exactly 32768 UTF-8 bytes for serialized region metadata and actual targets', () => {
  const current = regionObservation([20])
  const initial = projectAgentPageObservation(current, [], 'bounded', true)
  const padding = 32768 - projectedRegionBytes(initial)
  current.interactionRegions![0]!.context[0]!.name += '界'.repeat(Math.floor(padding / 3)) + 'x'.repeat(padding % 3)
  const atLimit = projectAgentPageObservation(current, [], 'bounded', true)

  expect(projectedRegionBytes(atLimit)).toBe(32768)
  expect(atLimit.actionSpace?.regions?.[0]?.completeness).toBe('complete')
  expect(atLimit.actionSpace?.budget?.regionBytes).toBe(32768)
  current.interactionRegions![0]!.context[0]!.name += 'x'
  const overLimit = projectAgentPageObservation(current, [], 'bounded', true)
  expect(overLimit.actionSpace?.regions?.[0]).toMatchObject({
    completeness: 'partial', omittedReason: 'oversize', context: [],
  })
  expect(overLimit.elements).toHaveLength(0)
})

it('preserves full long target labels in readonly region context and charges their bytes', () => {
  const current = regionObservation([1])
  const member = current.elements.at(-1)!
  member.accessibleName = '名称'.repeat(120) + ' distinctive suffix'
  const projected = projectAgentPageObservation(current, [], 'bounded', true)
  expect(projected.elements[0]!.name).toHaveLength(160)
  expect(projected.actionSpace?.regions?.[0]?.context).toContainEqual(
    expect.objectContaining({ name: member.accessibleName }),
  )
  member.accessibleName = '界'.repeat(12000)
  expect(projectAgentPageObservation(current, [], 'bounded', true).actionSpace?.regions?.[0])
    .toMatchObject({ completeness: 'partial', omittedReason: 'oversize', context: [] })
})

it('projects a sole visible candidate without inferring its owner', () => {
  const projected = projectAgentPageObservation(regionObservation([42], false), [], 'bounded', true)
  expect(projected.elements).toHaveLength(42)
  expect(projected.actionSpace?.regions?.[0]).toMatchObject({
    completeness: 'complete', activation: 'visible-only',
  })
  expect(projected.actionSpace?.regions?.[0]).not.toHaveProperty('owner')
})

it('inspects an advertised region before equally active competitors without first-region bias', () => {
  const projected = projectAgentPageObservation(regionObservation([60, 60]), ['r2'], 'bounded', true)
  expect(projected.elements).toHaveLength(60)
  expect(projected.elements[0]!.name).toBe('Choice 1-0')
  expect(projected.actionSpace?.regions).toEqual([
    expect.objectContaining({ id: 'r1', completeness: 'deferred', omittedReason: 'budget' }),
    expect.objectContaining({ id: 'r2', completeness: 'complete' }),
  ])
})

it.each(['bounded', 'complete'] as const)('preserves regional context on a small %s page', mode => {
  const current = regionObservation([3])
  current.elements = current.elements.filter(({ handle }) => handle.elementId.startsWith('region-'))
  const projected = projectAgentPageObservation(current, [], mode, true)
  expect(projected.elements).toHaveLength(3)
  expect(projected.actionSpace?.regions?.[0]).toMatchObject({
    completeness: 'complete', context: [{ role: 'heading', name: 'x' }],
  })
  expect(projected.actionSpace?.partial).toBe(false)
})

it('does not let complete mode or an unpartitioned page bypass region budgets', () => {
  const current = regionObservation([101])
  const region = current.interactionRegions![0]!
  current.elements = current.elements.filter(({ handle }) => !handle.elementId.includes('-row-'))
    .map(element => element.handle.elementId === region.root!.elementId
      ? { ...element, role: 'group' }
      : region.members.some(member => member.elementId === element.handle.elementId)
        ? { ...element, parentHandle: region.root } : element)
  const projected = projectAgentPageObservation(current, ['r1'], 'complete', true)
  expect(projected.elements.filter(({ name }) => name?.startsWith('Choice'))).toHaveLength(0)
  expect(projected.actionSpace?.regions?.[0]).toMatchObject({
    completeness: 'partial', omittedReason: 'oversize', childScopeIds: [], inspectable: false,
  })
})

it('maps root, owner and activity evidence only to current executable aliases', () => {
  const current = regionObservation([3])
  const region = current.interactionRegions![0]!
  region.owner = current.elements[2]!.handle
  region.evidence.expandedOwner = region.owner
  const projected = projectAgentPageObservation(current, [], 'bounded', true)
  expect(projected.actionSpace?.regions?.[0]).toMatchObject({
    owner: 'e1', evidence: { expandedOwner: 'e1' },
  })
  expect(projected.actionSpace?.regions?.[0]).not.toHaveProperty('root')
  expect(JSON.stringify(projected.actionSpace?.regions)).not.toContain('elementId')
  expect(projected.actionSpace?.regions?.[0]?.memberIds).toEqual(['e121', 'e122', 'e123'])
  expect(projected.elements.map(({ id }) => id)).toEqual(['e1', 'e121', 'e122', 'e123'])
  expect(projected.actionSpace?.budget?.targetCount).toBe(4)
})

it('charges an associated owner target against the 100 target budget without making it a member', () => {
  const current = regionObservation([100])
  current.interactionRegions![0]!.owner = current.elements[2]!.handle
  const projected = projectAgentPageObservation(current, [], 'bounded', true)
  expect(projected.actionSpace?.regions?.[0]).toMatchObject({
    completeness: 'partial', omittedReason: 'oversize', candidateCount: 100,
  })
})

it('preserves a same-origin frame region in its own document without expanding the background', () => {
  const current = regionObservation([42])
  const rewrite = (handle: PageObservation['elements'][number]['handle']) => ({
    ...handle, documentId: 'same-origin-frame',
  })
  current.elements = current.elements.map(element => element.handle.elementId.startsWith('region-')
    ? { ...element, handle: rewrite(element.handle),
      ...(element.parentHandle ? { parentHandle: rewrite(element.parentHandle) } : {}) }
    : element)
  const region = current.interactionRegions![0]!
  region.members = region.members.map(rewrite)
  region.root = rewrite(region.root!)

  const projected = projectAgentPageObservation(current, [], 'bounded', true)

  expect(projected.actionSpace?.regions?.[0]?.completeness).toBe('complete')
  expect(projected.elements).toHaveLength(42)
  expect(projected.elements.some(({ name }) => name?.startsWith('Field'))).toBe(false)
  expect(projected.elements.map(({ id }) => id)).toEqual(
    Array.from({ length: 42 }, (_, index) => `e${index + 121}`),
  )
})

it('accounts for projected target values when equal-priority regions exceed bytes but not target count', () => {
  const current = regionObservation([1, 1])
  for (const element of current.elements) {
    if (element.handle.elementId.includes('-member-')) element.value = '界'.repeat(5500)
  }
  const projected = projectAgentPageObservation(current, [], 'bounded', true)

  expect(projected.elements).toEqual([])
  expect(projected.actionSpace?.regions?.map(region => [region.completeness, region.omittedReason]))
    .toEqual([['deferred', 'budget'], ['deferred', 'budget']])
})

it('reports actual final page bytes and keeps the complete comparison at least as large', () => {
  for (const current of [regionObservation([42]), regionObservation([101]), regionObservation([60, 60])]) {
    const projected = projectAgentPageObservation(current, [], 'bounded', true)
    const bytes = Buffer.byteLength(JSON.stringify(projected), 'utf8')
    expect(projected.actionSpace?.budget?.pageBytes).toBe(bytes)
    expect(projected.actionSpace!.budget!.completePageBytes).toBeGreaterThanOrEqual(bytes)
  }
})

it('does not reuse region members with a previous observation version', () => {
  const current = regionObservation([3])
  current.interactionRegions![0]!.members[0]!.observationId = 'old-observation'
  const projected = projectAgentPageObservation(current, ['r1'], 'bounded', true)
  expect(projected.actionSpace?.regions).toBeUndefined()
  expect(projected.actionSpace?.selectedScopeIds ?? []).not.toContain('r1')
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

it('does not throw when full-background scopes coexist with an oversize region', () => {
  const base = regionObservation([101])
  const background = Array.from({ length: 80 }, (_, section) => {
    const scopeHandle = { ...base.elements[0]!.handle, elementId: `bg-sec-${section}` }
    return [
      {
        handle: scopeHandle,
        tagName: 'fieldset',
        accessibleName: `Background section ${section} ${'详情'.repeat(70)}`,
        availableActions: [],
      },
      {
        handle: { ...scopeHandle, elementId: `bg-input-${section}` },
        parentHandle: scopeHandle,
        relation: 'contains' as const,
        tagName: 'input',
        accessibleName: `B${section}`,
        availableActions: ['input' as const],
        affordances: [{ action: 'input' as const, source: 'native' as const, evidence: [{ kind: 'native-editable' as const }] }],
      },
    ]
  }).flat()
  const regionElements = base.elements.filter(({ handle }) => handle.elementId.startsWith('region-'))
  const current: PageObservation = { ...base, elements: [...background, ...regionElements] }
  const projected = projectAgentPageObservation(current, [], 'complete', true)
  const bytes = Buffer.byteLength(JSON.stringify(projected), 'utf8')
  expect(projected.actionSpace?.budget?.pageBytes).toBe(bytes)
  expect(projected.actionSpace!.budget!.completePageBytes).toBeGreaterThanOrEqual(bytes)
  expect(projected.actionSpace?.regions?.[0]).toMatchObject({ completeness: 'partial', omittedReason: 'oversize' })
})

it('admits an active region within budget in complete mode even when inactive regions would exceed the combined limit', () => {
  const current = regionObservation([73, 10, 80], false)
  current.interactionRegions![2]!.evidence = { boundary: 'semantic', focusWithin: true }
  const projected = projectAgentPageObservation(current, [], 'complete', true)
  expect(projected.actionSpace?.regions).toEqual([
    expect.objectContaining({ id: 'r1', activation: 'inactive', completeness: 'deferred', omittedReason: 'budget' }),
    expect.objectContaining({ id: 'r2', activation: 'inactive', completeness: 'deferred', omittedReason: 'budget' }),
    expect.objectContaining({ id: 'r3', activation: 'active', completeness: 'complete' }),
  ])
  expect(projected.elements.filter(({ name }) => name?.startsWith('Choice 2-'))).toHaveLength(80)
})

it('prioritizes a visible semantic dialog over inactive background regions even when focus momentarily leaves the dialog', () => {
  const current = regionObservation([73, 10, 20], false)
  current.interactionRegions![2]!.role = 'dialog'
  current.interactionRegions![2]!.evidence = { boundary: 'semantic' }
  const projected = projectAgentPageObservation(current, [], 'complete', true)
  expect(projected.actionSpace?.regions).toEqual([
    expect.objectContaining({ id: 'r1', activation: 'inactive', completeness: 'deferred', omittedReason: 'budget' }),
    expect.objectContaining({ id: 'r2', activation: 'inactive', completeness: 'deferred', omittedReason: 'budget' }),
    expect.objectContaining({ id: 'r3', role: 'dialog', completeness: 'complete' }),
  ])
  expect(projected.elements.filter(({ name }) => name?.startsWith('Choice 2-'))).toHaveLength(20)
})

it('does not advertise childScopeIds on a region that is already complete', () => {
  const projected = projectAgentPageObservation(regionObservation([42]), [], 'complete', true)
  expect(projected.actionSpace?.regions?.[0]).toMatchObject({
    id: 'r1', completeness: 'complete', childScopeIds: [],
  })
})
