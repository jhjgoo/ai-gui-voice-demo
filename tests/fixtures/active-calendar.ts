import type { PageObservation } from '../../src/shared/page-protocol.js'

const handle = (elementId: string): PageObservation['elements'][number]['handle'] => ({
  documentId: 'document-1',
  observationId: 'observation-1',
  pageRevision: 1,
  elementId,
})

const input = (elementId: string, name: string, parentHandle: PageObservation['elements'][number]['handle']) => ({
  handle: handle(elementId),
  parentHandle,
  relation: 'contains' as const,
  tagName: 'input',
  accessibleName: name,
  availableActions: ['input' as const],
  affordances: [{ action: 'input' as const, source: 'native' as const, evidence: [{ kind: 'native-editable' as const }] }],
})

export const activeCalendarObservation = (): PageObservation => {
  const scope = (elementId: string, name: string) => ({
    handle: handle(elementId),
    tagName: 'fieldset',
    accessibleName: name,
    availableActions: [],
  })
  const backgroundScopes = [scope('background-1', 'Background section 1'), scope('background-2', 'Background section 2')]
  const background = backgroundScopes.flatMap((parent, sectionIndex) =>
    Array.from({ length: 60 }, (_, fieldIndex) =>
      input(`background-${sectionIndex}-${fieldIndex}`, `Background ${sectionIndex}-${fieldIndex}`, parent.handle)))

  const rows = Array.from({ length: 6 }, (_, rowIndex) => ({
    handle: handle(`calendar-row-${rowIndex}`),
    tagName: 'tr',
    role: 'row',
    availableActions: [],
  }))
  const cells = rows.flatMap((row, rowIndex) =>
    Array.from({ length: 7 }, (_, dayIndex) => {
      const day = rowIndex * 7 + dayIndex
      return {
        handle: handle(`calendar-day-${day}`),
        parentHandle: row.handle,
        relation: 'contains' as const,
        tagName: 'td',
        role: 'gridcell',
        accessibleName: `Day ${day}`,
        state: day === 20 ? { disabled: true } : undefined,
        availableActions: day === 20 ? [] : ['click' as const],
        affordances: day === 20 ? [] : [{ action: 'click' as const, source: 'declared' as const, evidence: [{ kind: 'aria-widget-role' as const }] }],
      }
    }))
  const navigation = [
    {
      handle: handle('calendar-previous'),
      tagName: 'button',
      accessibleName: 'Previous month',
      availableActions: ['click' as const],
      affordances: [{ action: 'click' as const, source: 'native' as const, evidence: [{ kind: 'native-element' as const }] }],
    },
    {
      handle: handle('calendar-next'),
      tagName: 'button',
      accessibleName: 'Next month',
      availableActions: ['click' as const],
      affordances: [{ action: 'click' as const, source: 'native' as const, evidence: [{ kind: 'native-element' as const }] }],
    },
  ]
  const elements = [...backgroundScopes, ...background, ...rows, ...cells, ...navigation]

  return {
    page: {
      runtimeId: 'runtime-1',
      documentId: 'document-1',
      observationId: 'observation-1',
      pageRevision: 1,
      url: 'https://component.test/',
      title: 'Large form',
      temporalContext: { localDate: '2026-11-23', timeZone: 'UTC' },
    },
    state: 'ready',
    content: 'Large form',
    elements,
    validationErrors: [],
    interactionRegions: [{
      id: 'r1',
    members: [
      ...cells.filter(({ availableActions }) => availableActions.length > 0).map(({ handle }) => handle),
      ...navigation.map(({ handle }) => handle),
    ],
      context: [{ role: 'heading', name: 'Month 2026-11' }],
      evidence: { boundary: 'popover', focusWithin: true },
    }],
  }
}
