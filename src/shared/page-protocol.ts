import { z } from 'zod'

export const elementHandleSchema = z.object({
  documentId: z.string().min(1),
  observationId: z.string().min(1),
  pageRevision: z.number().int().nonnegative(),
  elementId: z.string().min(1),
}).strict()

export type ElementHandle = z.infer<typeof elementHandleSchema>

export const validationErrorSchema = z.object({
  message: z.string().min(1),
}).strict()

export type ValidationError = z.infer<typeof validationErrorSchema>

export const availableActionSchema = z.enum(['click', 'input', 'select', 'scroll', 'pressKey', 'focus'])
export type AvailableAction = z.infer<typeof availableActionSchema>

export const actionEvidenceKindSchema = z.enum([
  'native-element',
  'native-editable',
  'native-scroll-range',
  'aria-widget-role',
  'aria-interaction-state',
  'tab-focusable',
  'onclick-property',
  'pointer-cursor',
  'active-surface',
  'hit-test-contained',
  'repeated-sibling-group',
  'named-local-boundary',
  'legacy-available-action',
])

export const actionEvidenceSchema = z.object({ kind: actionEvidenceKindSchema }).strict()
export type ActionEvidence = z.infer<typeof actionEvidenceSchema>

export const affordanceSchema = z.object({
  action: availableActionSchema,
  source: z.enum(['native', 'declared', 'inferred', 'legacy']),
  evidence: z.array(actionEvidenceSchema).min(1),
}).strict()

export type Affordance = z.infer<typeof affordanceSchema>

const scrollStateSchema = z.object({
  x: z.boolean(),
  y: z.boolean(),
  atStart: z.boolean(),
  atEnd: z.boolean(),
}).strict()

const pageElementStateSchema = z.object({
  disabled: z.boolean().optional(),
  readOnly: z.boolean().optional(),
  checked: z.boolean().optional(),
  selected: z.boolean().optional(),
  expanded: z.boolean().optional(),
  required: z.boolean().optional(),
  activeDescendant: z.string().min(1).optional(),
}).strict()

export const pageElementSchema = z.object({
  handle: elementHandleSchema,
  // Stable DOM/controller instance within the document; execution handles rotate per observation.
  instanceId: z.string().min(1).optional(),
  // Local non-control row text is separate from names and mutable field values.
  rowContext: z.string().min(1).optional(),
  tagName: z.string().min(1),
  inputType: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  accessibleName: z.string().min(1).optional(),
  parentHandle: elementHandleSchema.optional(),
  relation: z.enum(['contains', 'owns', 'controls', 'labelled-by', 'frame']).optional(),
  unsupportedBoundary: z.object({
    code: z.enum(['CROSS_ORIGIN_FRAME', 'CLOSED_SHADOW_ROOT']),
  }).strict().optional(),
  requiresUserAuthorization: z.boolean().optional(),
  value: z.unknown().optional(),
  state: pageElementStateSchema.optional(),
  affordances: z.array(affordanceSchema).optional(),
  availableActions: z.array(availableActionSchema).optional(),
  scroll: scrollStateSchema.optional(),
  choices: z.array(z.object({
    text: z.string().min(1),
    value: z.string(),
    disabled: z.boolean(),
  }).strict()).optional(),
  control: z.object({ id: z.string().min(1), label: z.string().min(1), value: z.string().optional(), groupId: z.string().min(1).optional() }).strict().optional(),
  optionFor: z.string().min(1).optional(),
}).strict().superRefine((element, context) => {
  if (!element.affordances && !element.availableActions) {
    context.addIssue({ code: 'custom', message: 'Element must declare affordances or compatible availableActions' })
  }
}).transform((element): typeof element => {
  const affordances = element.affordances ?? (element.availableActions ?? []).map((action) => ({
    action,
    source: 'legacy' as const,
    evidence: [{ kind: 'legacy-available-action' as const }],
  }))
  return {
    ...element,
    affordances,
    availableActions: [...new Set(affordances.map(({ action }) => action))],
  }
})

export type PageElement = z.infer<typeof pageElementSchema>

export const interactionRegionSchema = z.object({
  id: z.string().min(1),
  root: elementHandleSchema.optional(),
  owner: elementHandleSchema.optional(),
  role: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  members: z.array(elementHandleSchema).min(1),
  context: z.array(z.object({
    role: z.string().min(1).optional(),
    name: z.string().min(1),
    value: z.unknown().optional(),
    state: pageElementStateSchema.optional(),
  }).strict()),
  evidence: z.object({
    boundary: z.enum(['semantic', 'popover', 'positioned']),
    focusWithin: z.boolean().optional(),
    popoverOpen: z.boolean().optional(),
    expandedOwner: elementHandleSchema.optional(),
  }).strict(),
}).strict()

export type InteractionRegion = z.infer<typeof interactionRegionSchema>

export const pageObservationSchema = z.object({
  page: z.object({
    runtimeId: z.string().min(1),
    documentId: z.string().min(1),
    observationId: z.string().min(1),
    pageRevision: z.number().int().nonnegative(),
    url: z.string().url(),
    title: z.string(),
    temporalContext: z.object({
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      timeZone: z.string().min(1),
      weekday: z.string().min(1).optional(),
    }).strict().optional(),
  }),
  state: z.enum(['ready', 'loading', 'blocked']),
  content: z.string(),
  elements: z.array(pageElementSchema),
  interactionRegions: z.array(interactionRegionSchema).optional(),
  validationErrors: z.array(validationErrorSchema),
}).strict().superRefine((observation, context) => {
  const handleKey = (handle: ElementHandle) => JSON.stringify([
    handle.documentId, handle.observationId, handle.pageRevision, handle.elementId,
  ])
  const handles = new Set(observation.elements.map(({ handle }) => handleKey(handle)))
  const regionIds = new Set<string>()
  for (const [regionIndex, region] of observation.interactionRegions?.entries() ?? []) {
    if (regionIds.has(region.id)) {
      context.addIssue({ code: 'custom', path: ['interactionRegions', regionIndex, 'id'], message: 'Region IDs must be unique within an observation' })
    }
    regionIds.add(region.id)
    const documentId = region.members[0]?.documentId
    const references = [
      ...region.members.map((member, index) => ({ handle: member, path: ['members', index] })),
      ...(region.root ? [{ handle: region.root, path: ['root'] }] : []),
      ...(region.owner ? [{ handle: region.owner, path: ['owner'] }] : []),
      ...(region.evidence.expandedOwner ? [{ handle: region.evidence.expandedOwner, path: ['evidence', 'expandedOwner'] }] : []),
    ]
    for (const reference of references) {
      if (!handles.has(handleKey(reference.handle))
        || reference.handle.observationId !== observation.page.observationId
        || reference.handle.pageRevision !== observation.page.pageRevision
        || reference.handle.documentId !== documentId) {
        context.addIssue({
          code: 'custom',
          path: ['interactionRegions', regionIndex, ...reference.path],
          message: 'Region references must belong to the current observation and the same document',
        })
      }
    }
  }
})

export type PageObservation = z.infer<typeof pageObservationSchema>

export const expectedEffectSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('value'), target: elementHandleSchema, equals: z.string() }).strict(),
  z.object({
    kind: z.literal('state'), target: elementHandleSchema,
    key: z.enum(['checked', 'selected', 'expanded']), equals: z.boolean(),
  }).strict(),
  z.object({
    kind: z.literal('scroll'), target: elementHandleSchema.optional(),
    moved: z.enum(['x', 'y', 'either']),
  }).strict(),
])

export type ExpectedEffect = z.infer<typeof expectedEffectSchema>

const withExpectedEffect = <T extends z.ZodRawShape>(shape: T) => z.object({
  ...shape,
  expectedEffect: expectedEffectSchema.optional(),
}).strict()

export const pageActionSchema = z.discriminatedUnion('type', [
  withExpectedEffect({ type: z.literal('click'), target: elementHandleSchema }),
  withExpectedEffect({
    type: z.literal('input'),
    target: elementHandleSchema,
    value: z.string(),
  }),
  withExpectedEffect({
    type: z.literal('select'),
    target: elementHandleSchema,
    value: z.string(),
  }),
  withExpectedEffect({
    type: z.literal('scroll'), target: elementHandleSchema.optional(),
    direction: z.enum(['up', 'down', 'left', 'right']),
    amount: z.number().positive(),
  }),
  withExpectedEffect({
    type: z.literal('pressKey'),
    target: elementHandleSchema.optional(),
    key: z.enum(['Enter', 'Space', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']),
  }),
  withExpectedEffect({ type: z.literal('focus'), target: elementHandleSchema }),
])

export type RuntimePageAction = z.infer<typeof pageActionSchema>
type RuntimePressKeyAction = Extract<RuntimePageAction, { type: 'pressKey' }>

/** Legacy source-compatible action type; runtime schema inputs may omit a pressKey target. */
export type PageAction = Exclude<RuntimePageAction, { type: 'pressKey' }>
  | (RuntimePressKeyAction & { target: ElementHandle })

export const pageObserveResultSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('succeeded'), observation: pageObservationSchema }).strict(),
  z.object({ status: z.literal('failed'), message: z.string().min(1), observation: z.null() }).strict(),
])

export type PageObserveResult = z.infer<typeof pageObserveResultSchema>

export const executionEvidenceKindSchema = z.enum([
  'handle-current',
  'element-attached',
  'element-visible',
  'element-stable',
  'element-enabled',
  'element-editable',
  'scrolled-into-view',
  'hit-test-contained',
  'event-dispatched',
  'value-applied',
  'selection-applied',
  'focus-applied',
  'scroll-moved',
  'effect-not-observed',
  'already-satisfied',
  'preflight-rejected',
  'user-takeover',
  'unsupported-boundary',
])

export const executionEvidenceSchema = z.object({ kind: executionEvidenceKindSchema }).strict()
export type ExecutionEvidence = z.infer<typeof executionEvidenceSchema>

export const pageActionExecutionSchema = z.object({
  strategy: z.enum(['primary', 'fallback']),
  attempts: z.number().int().min(1).max(2),
}).strict()
export type PageActionExecution = z.infer<typeof pageActionExecutionSchema>

export const pageActionFailureCodeSchema = z.enum([
  'OPTION_NOT_AVAILABLE',
  'ELEMENT_NOT_INTERACTABLE',
  'ELEMENT_TYPE_MISMATCH',
  'VALUE_NOT_APPLIED',
  'SCROLL_NOT_MOVED',
  'FOCUS_NOT_APPLIED',
  'ELEMENT_NOT_STABLE',
  'ELEMENT_NOT_VISIBLE',
  'ELEMENT_NOT_ATTACHED',
  'ELEMENT_DISABLED',
  'ELEMENT_READ_ONLY',
  'ACTION_NOT_AVAILABLE',
  'USER_TAKEOVER',
  'CROSS_ORIGIN_FRAME',
  'CLOSED_SHADOW_ROOT',
  'TRUSTED_ACTIVATION_REQUIRED',
  'DOCUMENT_UNAVAILABLE',
])
export type PageActionFailureCode = z.infer<typeof pageActionFailureCodeSchema>

export const actionAuthorizationSchema = z.object({
  authorizationId: z.string().min(1),
  target: z.object({
    elementId: z.string().min(1),
    accessibleName: z.string().min(1).optional(),
    role: z.string().min(1).optional(),
  }).strict(),
  actionType: availableActionSchema,
  pageRevision: z.number().int().nonnegative(),
}).strict()

export type ActionAuthorization = z.infer<typeof actionAuthorizationSchema>

const knownActionResultFields = {
  message: z.string().min(1),
  evidence: z.array(executionEvidenceSchema),
  observation: pageObservationSchema,
  execution: pageActionExecutionSchema.optional(),
}

export const pageActionResultSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('succeeded'),
    ...knownActionResultFields,
    dispatch: z.enum(['sent', 'not-sent']),
    effect: z.enum(['satisfied', 'not-observed', 'not-applicable']),
  }).strict(),
  z.object({
    status: z.literal('rejected'),
    ...knownActionResultFields,
    dispatch: z.literal('not-sent'),
    effect: z.literal('not-applicable'),
    failure: z.object({ code: pageActionFailureCodeSchema }).strict(),
  }).strict(),
  z.object({
    status: z.literal('stale'),
    ...knownActionResultFields,
    dispatch: z.literal('not-sent'),
    effect: z.literal('not-applicable'),
  }).strict(),
  z.object({
    status: z.literal('blocked'),
    ...knownActionResultFields,
    dispatch: z.literal('not-sent'),
    effect: z.literal('not-applicable'),
    failure: z.object({ code: pageActionFailureCodeSchema }).strict().optional(),
  }).strict(),
  z.object({
    status: z.literal('authorization_required'),
    ...knownActionResultFields,
    dispatch: z.literal('not-sent'),
    effect: z.literal('not-applicable'),
    failure: z.object({ code: pageActionFailureCodeSchema }).strict(),
    authorization: actionAuthorizationSchema,
  }).strict(),
  z.object({
    status: z.literal('unsupported'),
    ...knownActionResultFields,
    dispatch: z.literal('not-sent'),
    effect: z.literal('not-applicable'),
    failure: z.object({ code: pageActionFailureCodeSchema }).strict().optional(),
  }).strict(),
  z.object({ status: z.literal('uncertain'), message: z.string().min(1), observation: z.null() }).strict(),
])

export type PageActionResult = z.infer<typeof pageActionResultSchema>

export const pageActionBatchResultSchema = z.object({
  status: z.enum(['succeeded', 'partial', 'failed']),
  results: z.array(pageActionResultSchema).min(1),
  observation: pageObservationSchema.nullable(),
  stoppedAt: z.number().int().nonnegative().optional(),
}).strict().refine(({ status, observation }) => status !== 'succeeded' || observation !== null, {
  message: 'A successful batch requires an observation',
  path: ['observation'],
})

export type PageActionBatchResult = z.infer<typeof pageActionBatchResultSchema>

const envelopeSchema = z.object({
  protocolVersion: z.literal(1),
  sessionId: z.string().min(1),
  requestId: z.string().min(1),
})

const pageObserveRequestMessageSchema = envelopeSchema.extend({
  type: z.literal('page.observe.request'),
  payload: z.object({}).strict(),
})

const pageObserveResultMessageSchema = envelopeSchema.extend({
  type: z.literal('page.observe.result'),
  payload: z.object({ result: pageObserveResultSchema }).strict(),
})

const pageExecuteRequestMessageSchema = envelopeSchema.extend({
  type: z.literal('page.execute.request'),
  payload: z.object({ action: pageActionSchema }).strict(),
})

const pageAuthorizationPrepareRequestMessageSchema = envelopeSchema.extend({
  type: z.literal('page.authorization.prepare.request'),
  payload: z.object({ action: pageActionSchema }).strict(),
})

const pageExecuteAuthorizedRequestMessageSchema = envelopeSchema.extend({
  type: z.literal('page.execute.authorized.request'),
  payload: z.object({ action: pageActionSchema, authorizationId: z.string().min(1) }).strict(),
})

const pageExecuteBatchRequestMessageSchema = envelopeSchema.extend({
  type: z.literal('page.execute.batch.request'),
  payload: z.object({ actions: z.array(pageActionSchema).min(2).max(12) }).strict(),
})

const pageExecuteResultMessageSchema = envelopeSchema.extend({
  type: z.literal('page.execute.result'),
  payload: z.object({ result: pageActionResultSchema }).strict(),
})

const pageExecuteBatchResultMessageSchema = envelopeSchema.extend({
  type: z.literal('page.execute.batch.result'),
  payload: z.object({ result: pageActionBatchResultSchema }).strict(),
})

export const toolRequestMessageSchema = z.discriminatedUnion('type', [
  pageObserveRequestMessageSchema,
  pageExecuteRequestMessageSchema,
  pageAuthorizationPrepareRequestMessageSchema,
  pageExecuteAuthorizedRequestMessageSchema,
  pageExecuteBatchRequestMessageSchema,
])

export type ToolRequestMessage = z.infer<typeof toolRequestMessageSchema>

export const toolResultMessageSchema = z.discriminatedUnion('type', [
  pageObserveResultMessageSchema,
  pageExecuteResultMessageSchema,
  pageExecuteBatchResultMessageSchema,
])

export type ToolResultMessage = z.infer<typeof toolResultMessageSchema>

export const toolMessageSchema = z.discriminatedUnion('type', [
  pageObserveRequestMessageSchema,
  pageObserveResultMessageSchema,
  pageExecuteRequestMessageSchema,
  pageAuthorizationPrepareRequestMessageSchema,
  pageExecuteAuthorizedRequestMessageSchema,
  pageExecuteBatchRequestMessageSchema,
  pageExecuteResultMessageSchema,
  pageExecuteBatchResultMessageSchema,
])

export type ToolMessage = z.infer<typeof toolMessageSchema>

export const agentEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('task.started'), sessionId: z.string().min(1) }),
  z.object({ type: z.literal('tool.request'), message: toolRequestMessageSchema }),
  z.object({ type: z.literal('tool.result'), message: toolResultMessageSchema }),
  z.object({ type: z.literal('task.ready_for_submit'), sessionId: z.string().min(1) }),
  z.object({ type: z.literal('task.failed'), sessionId: z.string().min(1), message: z.string().min(1) }),
])

export type AgentEvent = z.infer<typeof agentEventSchema>
