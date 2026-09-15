import type { PageObservation } from '../../src/shared/protocol.js'

type FutureControl = { id: string; label: string; value?: string; groupId?: string }
type FutureElement = PageObservation['elements'][number] & { control?: FutureControl; optionFor?: string }

type CityField = {
  elementId: 'city-origin' | 'city-destination'
  display: string
  control: FutureControl
}

const cityField = (
  observationId: string,
  pageRevision: number,
  { elementId, display, control }: CityField,
): FutureElement => ({
  handle: { documentId: 'travel-document-redacted', observationId, pageRevision, elementId },
  tagName: 'div',
  role: 'combobox',
  // This is the rendered placeholder/value from trace 2419…, not a stable label.
  accessibleName: display,
  state: { expanded: false },
  affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
  availableActions: ['click'],
  // Task 4 protocol metadata, kept through this narrow test-only future type.
  control,
})

const ownedOption = (observationId: string, pageRevision: number, ordinal: number): FutureElement => ({
  handle: { documentId: 'travel-document-redacted', observationId, pageRevision, elementId: `city-origin-hangzhou-option-${pageRevision}-${ordinal}` },
  tagName: 'div',
  role: 'option',
  accessibleName: '杭州市',
  affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
  availableActions: ['click'],
  // Task 4 protocol metadata, kept through this narrow test-only future type.
  optionFor: 'city-origin',
})

const observation = (
  revision: number,
  origin: string,
  destination: string,
  { includeOption = false, retryMarker }: { includeOption?: boolean; retryMarker?: string } = {},
): PageObservation => {
  const observationId = `city-observation-${revision}`
  const elements: FutureElement[] = [
    cityField(observationId, revision, {
      elementId: 'city-origin', display: origin,
      control: { id: 'city-origin', label: '出发地', ...(origin === '出发地' ? {} : { value: origin }), groupId: 'travel-city-pair' },
    }),
    cityField(observationId, revision, {
      elementId: 'city-destination', display: destination,
      control: { id: 'city-destination', label: '目的地', ...(destination === '目的地' ? {} : { value: destination }), groupId: 'travel-city-pair' },
    }),
  ]
  if (includeOption) elements.push(ownedOption(observationId, revision, 1), ownedOption(observationId, revision, 2))
  return {
    page: {
      runtimeId: 'travel-runtime-redacted',
      documentId: 'travel-document-redacted',
      observationId,
      pageRevision: revision,
      url: 'https://example.invalid/travel',
      title: '行程信息',
    },
    state: 'ready',
    // The retry marker models unrelated overlay/revision churn, never a field-value change.
    content: `${origin}~${destination}${retryMarker ? `~${retryMarker}` : ''}`,
    validationErrors: [],
    elements: elements as PageObservation['elements'],
  }
}

/** Sanitized minimum state sequence from trace 2419…; it contains no people, URL, or company data. */
export const cityPickerLoopTraceFixture = {
  source: 'sanitized-trace' as const,
  traceReference: '2419…',
  observations: [
    observation(1, '出发地', '目的地'),
    observation(2, '出发地', '杭州市'),
    observation(3, '上海市', '杭州市'),
    observation(4, '杭州市', '杭州市'),
  ],
  unchangedOriginOptionAttempts: [
    observation(5, '杭州市', '杭州市', { includeOption: true, retryMarker: 'overlay-1' }),
    observation(6, '杭州市', '杭州市', { includeOption: true, retryMarker: 'overlay-2' }),
    observation(7, '杭州市', '杭州市', { includeOption: true, retryMarker: 'overlay-3' }),
  ],
} as const
