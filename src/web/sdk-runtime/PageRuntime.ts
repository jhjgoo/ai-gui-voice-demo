import { createUuid } from './Uuid.js'
import type { Affordance, AvailableAction, ElementHandle, ExecutionEvidence, InteractionRegion, PageActionBatchResult, PageActionExecution, PageActionFailureCode, PageActionResult, PageElement, PageObservation, RuntimePageAction } from '../../shared/page-protocol.js'
import type { HumanHandoffEntry } from '../../shared/runtime-protocol.js'
import { createRuntimeLogger, sanitizeRuntimeLogger, type RuntimeLogger } from './RuntimeLogger.js'
import { DomObservation } from './DomObservation.js'
import { DomActionExecutor, type AiActionWindow } from './DomActionExecutor.js'
import { executePageAdapterPlan, type PageAdapter, type PageAdapterPageSupplement, type PageAdapterPrimitive } from './PageAdapter.js'

type BrowserState = { url: string, title: string, header: string, content: string, footer: string }
type HighlightRect = { top: number, left: number, width: number, height: number }
type ControllerFailureCode = PageActionFailureCode
type PostActionSettle = () => Promise<void>
type InitialContentWait = () => Promise<boolean>
type ControllerResult = {
  success: boolean
  status?: 'rejected' | 'blocked' | 'unsupported'
  message: string
  rect?: HighlightRect
  failure?: { code: ControllerFailureCode }
  evidence?: ExecutionEvidence[]
  dispatch?: 'sent' | 'not-sent'
  effect?: 'satisfied' | 'not-observed' | 'not-applicable'
  execution?: PageActionExecution
}

export type InteractiveElementSnapshot = {
  index: number
  documentKey?: string
  tagName: string
  role?: string
  accessibleName?: string
  rowContext?: string
  value?: unknown
  state?: PageElement['state']
  choices?: PageElement['choices']
  control?: PageElement['control']
  optionFor?: string
  type?: string
  parentIndex?: number
  relation?: PageElement['relation']
  unsupportedBoundary?: PageElement['unsupportedBoundary']
  requiresUserAuthorization?: boolean
  availableActions?: AvailableAction[]
  affordances?: Affordance[]
  scroll?: PageElement['scroll']
  scrollOffset?: { x: number, y: number }
  interactionRegion?: import('./DomObservation.js').DomInteractionRegionFact
}

export type HighlightResult = { status: 'succeeded' | 'failed' | 'stale', message: string, rect?: HighlightRect }

export type TargetRect = {
  top: number
  left: number
  width: number
  height: number
}

export type PageControllerPort = {
  getBrowserState(): Promise<BrowserState>
  getInteractiveElements(): Promise<InteractiveElementSnapshot[]>
  waitForInitialContent?: InitialContentWait
  getObservedPageMarker?(): Promise<string>
  getObservedElementMarker?(index: number): Promise<string | undefined>
  getPageMarker?(): Promise<string>
  getElementMarker?(index: number): Promise<string | undefined>
  getElementIdentity?(index: number): Promise<string | undefined>
  getObservedElements?(): ReadonlyArray<{ element: Element, index: number }>
  getPageSupplement?(): PageAdapterPageSupplement | undefined
  isAdapterDisabled?(): boolean
  clickElement(index: number): Promise<ControllerResult>
  inputText(index: number, value: string): Promise<ControllerResult>
  selectOption(index: number, value: string): Promise<ControllerResult>
  scroll(options: { target?: number, direction: 'up' | 'down' | 'left' | 'right', amount: number }): Promise<ControllerResult>
  focusElement?(index: number): Promise<ControllerResult>
  pressKeyElement?(index: number | undefined, key: Extract<RuntimePageAction, { type: 'pressKey' }>['key']): Promise<ControllerResult>
  highlightElement?(index: number): Promise<ControllerResult>
  getElementRect?(index: number): Promise<TargetRect | undefined>
  scrollElementIntoView?(index: number): Promise<boolean>
  getElementIndex?(target: EventTarget | null): number | undefined
  getElementDebugInfo?(index: number): Promise<unknown>
  describeUserInteraction?(target: EventTarget | null): Omit<HumanHandoffEntry, 'eventType'>
  beginPostActionSettle?(): PostActionSettle
  recordActiveControlHint?(index: number): void
}

export type UserTakeoverFact = { pageRevision: number, target: { elementId: string, name?: string } }

type SafetyDescriptor = { tag: string, role?: string, accessibleName?: string, value?: string, type?: string, requiresUserAuthorization?: boolean }
type IndexedElement = { element: HTMLElement, snapshot: InteractiveElementSnapshot }

const isUnsafeControl = ({ tag, type, requiresUserAuthorization }: SafetyDescriptor) =>
  (tag === 'input' && ['file', 'image'].includes(type?.toLowerCase() ?? ''))
  || Boolean(requiresUserAuthorization)

const requiresAuthorization = (descriptor: SafetyDescriptor) =>
  Boolean(descriptor.requiresUserAuthorization)

const completePostActionSettle = async (settle: PostActionSettle | undefined): Promise<void> => {
  try { await settle?.() } catch { /* Settlement evidence must not rewrite the dispatch outcome. */ }
}

const browserTemporalContext = () => {
  const now = new Date()
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const localDate = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
  const weekday = new Intl.DateTimeFormat('zh-CN', { timeZone, weekday: 'long' }).format(now)
  return { localDate, timeZone, weekday }
}

const settleDocumentAnimations = async (document: Document): Promise<void> => {
  const view = document.defaultView
  const getAnimations = document.getAnimations?.bind(document)
  if (!view || !getAnimations) return
  const animations = getAnimations().filter((animation) => animation.playState === 'running'
    && Number.isFinite(animation.effect?.getComputedTiming().endTime))
  if (!animations.length) return
  await Promise.race([
    Promise.allSettled(animations.map((animation) => animation.finished)),
    new Promise<void>((resolve) => view.setTimeout(resolve, 150)),
  ])
}

const INITIAL_CONTENT_MAX_WAIT_MS = 3_000
const INITIAL_CONTENT_POLL_MS = 100

class SameDocumentController implements PageControllerPort {
  private indexedElements: IndexedElement[] = []
  private observedPageMarker = ''
  private readonly observedElementMarkers = new Map<number, string>()
  private latestPageSupplement: PageAdapterPageSupplement | undefined
  private adapterDisabled = false
  private readonly domObservation: DomObservation
  private readonly actionExecutor: DomActionExecutor

  constructor(
    private readonly document: Document,
    withAiAction?: AiActionWindow,
    adapter?: PageAdapter,
    private readonly onDocumentsObserved?: (documents: Document[]) => void,
  ) {
    this.domObservation = new DomObservation(document, adapter)
    this.actionExecutor = new DomActionExecutor(document, this.domObservation, withAiAction)
  }

  async getBrowserState(): Promise<BrowserState> {
    const view = this.document.defaultView
    return {
      url: view?.location.href ?? this.document.location.href,
      title: this.document.title,
      header: '',
      content: this.document.body?.innerText?.trim() ?? '',
      footer: '',
    }
  }

  async getInteractiveElements(): Promise<InteractiveElementSnapshot[]> {
    await settleDocumentAnimations(this.document)
    const observation = this.domObservation.observe(this.onDocumentsObserved)
    this.indexedElements = observation.elements
    this.observedPageMarker = observation.pageMarker
    this.latestPageSupplement = observation.pageSupplement
    this.adapterDisabled = Boolean(observation.adapterDisabled)
    this.observedElementMarkers.clear()
    for (const { snapshot, marker } of observation.elements) this.observedElementMarkers.set(snapshot.index, marker)
    return this.indexedElements.map(({ snapshot }) => snapshot)
  }

  async waitForInitialContent(): Promise<boolean> {
    const view = this.document.defaultView
    const startedAt = Date.now()
    while (true) {
      if ((await this.getInteractiveElements()).length > 0) return true
      const remaining = INITIAL_CONTENT_MAX_WAIT_MS - (Date.now() - startedAt)
      if (remaining <= 0) return false
      if (!view) return false
      await new Promise<void>((resolve) => view.setTimeout(
        resolve,
        Math.min(INITIAL_CONTENT_POLL_MS, remaining),
      ))
    }
  }

  async getObservedPageMarker(): Promise<string> { return this.observedPageMarker }

  async getObservedElementMarker(index: number): Promise<string | undefined> {
    return this.observedElementMarkers.get(index)
  }

  async getPageMarker(): Promise<string> {
    return this.domObservation.pageMarker()
  }

  async getElementMarker(index: number): Promise<string | undefined> {
    return this.domObservation.elementMarker(index)
  }

  async getElementIdentity(index: number): Promise<string | undefined> {
    return this.domObservation.elementIdentity(index)
  }

  getObservedElements(): ReadonlyArray<{ element: Element, index: number }> {
    return this.indexedElements.map(({ element, snapshot }) => ({ element, index: snapshot.index }))
  }

  getPageSupplement(): PageAdapterPageSupplement | undefined {
    return this.latestPageSupplement
  }

  isAdapterDisabled(): boolean {
    return this.adapterDisabled
  }

  async clickElement(index: number): Promise<ControllerResult> {
    const result = await this.actionExecutor.click(index)
    if (result.success) this.domObservation.setActiveControl(index)
    else this.domObservation.clearActiveControl()
    return result
  }

  async inputText(index: number, value: string): Promise<ControllerResult> {
    return this.actionExecutor.input(index, value)
  }

  async selectOption(index: number, text: string): Promise<ControllerResult> {
    return this.actionExecutor.select(index, text)
  }

  async scroll({ target, direction, amount }: { target?: number, direction: 'up' | 'down' | 'left' | 'right', amount: number }): Promise<ControllerResult> {
    return this.actionExecutor.scroll(target, direction, amount)
  }

  async focusElement(index: number): Promise<ControllerResult> {
    return this.actionExecutor.focus(index)
  }

  async pressKeyElement(index: number | undefined, key: Extract<RuntimePageAction, { type: 'pressKey' }>['key']): Promise<ControllerResult> {
    return this.actionExecutor.pressKey(index, key)
  }

  async highlightElement(index: number): Promise<ControllerResult> {
    const element = this.elementAt(index)
    if (!element || !this.isActionable(element)) return this.failure('Element is not interactable', 'ELEMENT_NOT_INTERACTABLE')
    element.scrollIntoView({ block: 'center', inline: 'nearest' })
    const { top, left, width, height } = element.getBoundingClientRect()
    return { success: true, message: 'Field highlighted', rect: { top, left, width, height } }
  }

  async scrollElementIntoView(index: number): Promise<boolean> {
    const element = this.elementAt(index)
    if (!element) return false
    element.scrollIntoView({ block: 'center', inline: 'nearest' })
    return true
  }

  async getElementRect(index: number): Promise<TargetRect | undefined> {
    const element = this.elementAt(index)
    if (!element) return undefined
    const { top, left, width, height } = element.getBoundingClientRect()
    return { top, left, width, height }
  }

  getElementIndex(target: EventTarget | null): number | undefined {
    return this.domObservation.elementIndex(target)
  }

  async getElementDebugInfo(index: number): Promise<unknown> {
    const element = this.elementAt(index)
    if (!element) return { available: false, reason: 'Observed element is no longer indexed' }
    const { top, left, width, height } = element.getBoundingClientRect?.() ?? { top: 0, left: 0, width: 0, height: 0 }
    const style = this.document.defaultView?.getComputedStyle?.(element)
    const hit = this.document.elementFromPoint?.(left + width / 2, top + height / 2)
    return {
      available: true,
      connected: element.isConnected,
      tagName: element.tagName.toLowerCase(),
      role: element.getAttribute('role'),
      accessibleName: this.accessibleName(element),
      attributes: Object.fromEntries([...(element.attributes ?? [])].map(({ name, value }) => [name, value])),
      value: element.tagName === 'INPUT' && (element as HTMLInputElement).type === 'password'
        ? '[redacted]' : this.hasValue(element) ? this.valueFor(element) : undefined,
      rectangle: { top, left, width, height },
      style: style ? { display: style.display, visibility: style.visibility, opacity: style.opacity, pointerEvents: style.pointerEvents } : undefined,
      centerPoint: hit instanceof HTMLElement ? {
        tagName: hit.tagName.toLowerCase(), id: hit.id || undefined, className: hit.className || undefined,
        role: hit.getAttribute('role'), accessibleName: this.accessibleName(hit),
      } : undefined,
      outerHTML: (element.outerHTML ?? `<${element.tagName.toLowerCase()}>`).slice(0, 4_000),
    }
  }

  describeUserInteraction(target: EventTarget | null): Omit<HumanHandoffEntry, 'eventType'> {
    const element = target instanceof Element ? target.closest('input, textarea, select, button, [role], [contenteditable="true"]') as HTMLElement | null : null
    if (!element || !element.isConnected) return { target: {} }
    const role = element.getAttribute('role') ?? (element.tagName === 'SELECT' ? 'combobox'
      : element.tagName === 'TEXTAREA' || element.tagName === 'INPUT' ? 'textbox'
      : element.tagName === 'BUTTON' ? 'button' : undefined)
    const name = this.accessibleName(element)
    const input = element as HTMLInputElement
    const finalState = element.tagName === 'INPUT' && input.type === 'password' ? '[redacted]'
      : this.hasValue(element) ? (this.valueFor(element) ? '已填写' : '已清空')
      : element.getAttribute('aria-selected') === 'true' || element.getAttribute('aria-checked') === 'true' ? '已选中'
      : element.getAttribute('aria-expanded') === 'true' ? '已展开'
      : undefined
    return {
      target: { ...(name ? { name } : {}), ...(role ? { role } : {}) },
      ...(finalState ? { finalState } : {}),
    }
  }

  beginPostActionSettle(): PostActionSettle {
    const view = this.document.defaultView
    const Observer = view?.MutationObserver
    if (!view || !Observer) return async () => {}
    let lastMutationAt: number | undefined
    const observer = new Observer(() => { lastMutationAt = view.performance.now() })
    let observing = false
    for (const root of this.domObservation.mutationRoots()) {
      try {
        observer.observe(root, { attributes: true, characterData: true, childList: true, subtree: true })
        observing = true
      } catch { /* Keep other observable roots available. */ }
    }
    if (!observing) {
      observer.disconnect()
      return async () => {}
    }
    let settlement: Promise<void> | undefined
    return () => settlement ??= (async () => {
      const quietWindowMs = 150
      const maxSettleMs = 400
      const startedAt = view.performance.now()
      try {
        await Promise.resolve()
        await new Promise<void>((resolve) => view.requestAnimationFrame(() => view.requestAnimationFrame(() => resolve())))
        while (lastMutationAt !== undefined) {
          const now = view.performance.now()
          const quietRemaining = quietWindowMs - (now - lastMutationAt)
          const totalRemaining = maxSettleMs - (now - startedAt)
          if (quietRemaining <= 0 || totalRemaining <= 0) return
          await new Promise<void>((resolve) => view.setTimeout(resolve, Math.min(quietRemaining, totalRemaining)))
        }
      } finally {
        observer.disconnect()
      }
    })()
  }

  private isVisible(element: HTMLElement): boolean {
    if (!element.isConnected || element.closest?.('[hidden], [inert], [aria-hidden="true"]')) return false
    // Minimal/injected Documents used by embedders do not always expose the
    // browser style API. In that case, the structural visibility checks above
    // are still authoritative.
    const style = this.document.defaultView?.getComputedStyle?.(element)
    return style?.display !== 'none' && style?.visibility !== 'hidden'
  }

  private isActionable(element: HTMLElement): boolean { return this.isVisible(element) && !this.isDisabled(element) }

  private isDisabled(element: HTMLElement): boolean {
    return element.getAttribute('aria-disabled') === 'true' || Boolean((element as HTMLButtonElement).disabled)
  }

  private accessibleName(element: HTMLElement): string | undefined {
    const direct = element.getAttribute('aria-label')
    if (direct) return this.compact(direct)
    const labelledBy = element.getAttribute('aria-labelledby')
    if (labelledBy) {
      const text = labelledBy.split(/\s+/)
        .map((id) => this.labelledElement(element, id)?.textContent ?? '')
        .join(' ')
      if (text) return this.compact(text)
    }
    if ('labels' in element && (element as HTMLInputElement).labels?.length) {
      const label = [...(element as HTMLInputElement).labels!].map((item) => item.textContent).join(' ')
      if (label) return this.compact(label)
    }
    const id = element.getAttribute('id')
    if (id) {
      const label = this.document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent
      if (label) return this.compact(label)
    }
    return this.compact(element.getAttribute('name') ?? element.getAttribute('title') ?? element.getAttribute('placeholder') ?? element.textContent ?? '') || undefined
  }

  private hasValue(element: HTMLElement): boolean { return this.acceptsText(element) || this.isContentEditable(element) }
  private valueFor(element: HTMLElement): string { return this.isContentEditable(element) ? element.textContent ?? '' : (element as HTMLInputElement | HTMLTextAreaElement).value }
  private acceptsText(element: HTMLElement): boolean {
    if (element.tagName === 'TEXTAREA') return true
    if (element.tagName !== 'INPUT') return false
    return !['button', 'checkbox', 'radio', 'file', 'hidden', 'image', 'reset', 'submit'].includes((element as HTMLInputElement).type)
  }
  private isContentEditable(element: HTMLElement): boolean { return element.isContentEditable || element.getAttribute('contenteditable') === 'true' }
  private compact(value: string): string { return value.trim().replace(/\s+/g, ' ') }
  private elementAt(index: number): HTMLElement | undefined { return this.indexedElements[index]?.element }
  private failure(message: string, code: ControllerFailureCode): ControllerResult { return { success: false, message, failure: { code } } }
  private labelledElement(element: HTMLElement, id: string): HTMLElement | null {
    const root = typeof element.getRootNode === 'function' ? element.getRootNode() : this.document
    const local = (root as Document | ShadowRoot).getElementById?.(id)
    return (local ?? this.document.getElementById(id)) as HTMLElement | null
  }
}

export class PageRuntime {
  private readonly runtimeId = createUuid()
  private readonly documentId = `document-${this.runtimeId}`
  private pageRevision = 0
  private observationId = ''
  private nextElementId = 0
  private readonly indexByElementId = new Map<string, number>()
  private readonly nameByElementId = new Map<string, string | undefined>()
  private readonly actionsByElementId = new Map<string, AvailableAction[]>()
  private readonly documentIdByElementId = new Map<string, string>()
  private readonly elementByControllerIndex = new Map<number, PageElement>()
  private readonly safetyByElementId = new Map<string, SafetyDescriptor>()
  private readonly pendingAuthorizations = new Map<string, { action: RuntimePageAction, pageRevision: number, expiresAt: number }>()
  private readonly markerByElementId = new Map<string, string | undefined>()
  private readonly identityByElementId = new Map<string, string>()
  private readonly elementByIdentity = new Map<string, PageElement>()
  private readonly scrollOffsetsByIdentity = new Map<string, { x: number, y: number }>()
  private readonly boundaryByElementId = new Map<string, NonNullable<PageElement['unsupportedBoundary']>>()
  private readonly scrollOffsetsByControllerIndex = new Map<number, { x: number, y: number }>()
  private pageMarker: string | undefined
  private latestObservation: PageObservation | undefined
  private adapterActiveForLatestObserve = true
  private readinessUrl: string | undefined
  private latestObservationWasLoading = false
  private readonly logger: RuntimeLogger

  constructor(
    private readonly controller: PageControllerPort,
    _withAiAction: AiActionWindow = (fn) => fn(),
    logger: RuntimeLogger = createRuntimeLogger(),
    private readonly adapter?: PageAdapter,
  ) {
    this.logger = sanitizeRuntimeLogger(logger)
  }

  async observe(): Promise<PageObservation> {
    let [state, snapshots] = await Promise.all([this.controller.getBrowserState(), this.controller.getInteractiveElements()])
    let observationState: PageObservation['state'] = 'ready'
    const shouldWaitForInitialContent = !snapshots.length
      && (this.readinessUrl !== state.url || this.latestObservationWasLoading)
    if (shouldWaitForInitialContent) {
      const hasInitialContent = await this.controller.waitForInitialContent?.()
      if (hasInitialContent !== undefined) {
        ;[state, snapshots] = await Promise.all([this.controller.getBrowserState(), this.controller.getInteractiveElements()])
        observationState = hasInitialContent || snapshots.length > 0 ? 'ready' : 'loading'
      }
    }
    this.readinessUrl = state.url
    this.latestObservationWasLoading = observationState === 'loading'
    this.pageRevision += 1
    for (const [authorizationId, pending] of this.pendingAuthorizations) {
      if (pending.pageRevision !== this.pageRevision) this.pendingAuthorizations.delete(authorizationId)
    }
    this.observationId = `observation-${this.pageRevision}`
    this.indexByElementId.clear(); this.nameByElementId.clear(); this.actionsByElementId.clear(); this.documentIdByElementId.clear(); this.elementByControllerIndex.clear(); this.elementByIdentity.clear(); this.identityByElementId.clear(); this.safetyByElementId.clear(); this.markerByElementId.clear(); this.boundaryByElementId.clear(); this.scrollOffsetsByControllerIndex.clear(); this.scrollOffsetsByIdentity.clear()
    this.pageMarker = this.controller.getObservedPageMarker
      ? await this.controller.getObservedPageMarker()
      : await this.controller.getPageMarker?.()
    const identityOccurrences = new Map<string, number>()
    const records = await Promise.all(snapshots.map(async (snapshot) => {
      const elementId = `handle-${++this.nextElementId}`
      const documentId = snapshot.documentKey && snapshot.documentKey !== 'root'
        ? `${this.documentId}:${snapshot.documentKey}` : this.documentId
      const handle: ElementHandle = { documentId, observationId: this.observationId, pageRevision: this.pageRevision, elementId }
      const identityBase = JSON.stringify([documentId, snapshot.tagName.toLowerCase(), snapshot.role ?? '', snapshot.accessibleName ?? '', snapshot.type ?? ''])
      const occurrence = identityOccurrences.get(identityBase) ?? 0
      identityOccurrences.set(identityBase, occurrence + 1)
      const instanceId = await this.controller.getElementIdentity?.(snapshot.index)
      const identity = instanceId ?? `${identityBase}:${occurrence}`
      this.indexByElementId.set(elementId, snapshot.index)
      this.identityByElementId.set(elementId, identity)
      this.documentIdByElementId.set(elementId, documentId)
      this.nameByElementId.set(elementId, snapshot.accessibleName)
      this.actionsByElementId.set(elementId, this.actionsForSnapshot(snapshot))
      const safety = { tag: snapshot.tagName.toLowerCase(), role: snapshot.role, accessibleName: snapshot.accessibleName, value: typeof snapshot.value === 'string' ? snapshot.value : undefined, type: snapshot.type, requiresUserAuthorization: snapshot.requiresUserAuthorization }
      this.safetyByElementId.set(elementId, safety)
      const marker = this.controller.getObservedElementMarker
        ? await this.controller.getObservedElementMarker(snapshot.index)
        : await this.controller.getElementMarker?.(snapshot.index)
      this.markerByElementId.set(elementId, marker)
      if (snapshot.unsupportedBoundary) this.boundaryByElementId.set(elementId, snapshot.unsupportedBoundary)
      if (snapshot.scrollOffset) this.scrollOffsetsByControllerIndex.set(snapshot.index, snapshot.scrollOffset)
      return { handle, snapshot, identity, instanceId }
    }))
    const handlesByIndex = new Map(records.map(({ handle, snapshot }) => [snapshot.index, handle]))
    const elements = records.map(({ handle, snapshot, instanceId }) => {
      const safety = { tag: snapshot.tagName.toLowerCase(), role: snapshot.role, accessibleName: snapshot.accessibleName, value: typeof snapshot.value === 'string' ? snapshot.value : undefined, type: snapshot.type, requiresUserAuthorization: snapshot.requiresUserAuthorization }
      return ({
      handle,
      ...(instanceId ? { instanceId } : {}),
      tagName: snapshot.tagName,
      ...(snapshot.tagName.toLowerCase() === 'input' && snapshot.type ? { inputType: snapshot.type } : {}),
      role: snapshot.role ?? snapshot.tagName.toLowerCase(),
      ...(snapshot.accessibleName ? { accessibleName: snapshot.accessibleName } : {}),
      ...(snapshot.rowContext ? { rowContext: snapshot.rowContext } : {}),
      ...(snapshot.parentIndex !== undefined && handlesByIndex.get(snapshot.parentIndex)
        ? { parentHandle: handlesByIndex.get(snapshot.parentIndex), relation: snapshot.relation ?? 'contains' as const }
        : {}),
      ...(snapshot.unsupportedBoundary ? { unsupportedBoundary: snapshot.unsupportedBoundary } : {}),
      ...(requiresAuthorization(safety) ? { requiresUserAuthorization: true } : {}),
      ...(snapshot.value !== undefined ? { value: snapshot.value } : {}),
      ...(snapshot.state ? { state: snapshot.state } : {}),
      affordances: this.affordancesForSnapshot(snapshot),
      availableActions: this.actionsForSnapshot(snapshot),
      ...(snapshot.scroll ? { scroll: snapshot.scroll } : {}),
      ...(snapshot.choices ? { choices: snapshot.choices } : {}),
      ...(snapshot.control ? { control: snapshot.control } : {}),
      ...(snapshot.optionFor ? { optionFor: snapshot.optionFor } : {}),
      })
    })
    for (let index = 0; index < records.length; index += 1) {
      this.elementByControllerIndex.set(records[index]!.snapshot.index, elements[index]!)
      this.elementByIdentity.set(records[index]!.identity, elements[index]!)
      const offset = records[index]!.snapshot.scrollOffset
      if (offset) this.scrollOffsetsByIdentity.set(records[index]!.identity, offset)
    }
    const interactionRegions = this.interactionRegionsFor(snapshots, handlesByIndex)
    const pageSupplement = this.controller.getPageSupplement?.()
    const adapterDisabled = this.controller.isAdapterDisabled?.() === true
    this.adapterActiveForLatestObserve = !adapterDisabled && pageSupplement?.matched !== false
    if (pageSupplement?.state === 'blocked') {
      observationState = 'blocked'
    } else if (pageSupplement?.state === 'loading' && observationState === 'ready') {
      observationState = 'loading'
    }
    const validationErrors: Array<{ message: string }> = []
    const seenErrors = new Set<string>()
    for (const item of pageSupplement?.validationErrors ?? []) {
      const msg = item.message?.trim()
      if (!msg || seenErrors.has(msg)) continue
      seenErrors.add(msg)
      validationErrors.push({ message: msg })
    }
    if (this.adapter) {
      this.logger.debug('adapter.observe', {
        status: adapterDisabled ? 'disabled_for_document' : 'ready',
        id: this.adapter.manifest?.id ?? this.adapter.platform ?? 'unnamed',
        matched: pageSupplement ? pageSupplement.matched : true,
        state: observationState,
        errorCount: validationErrors.length,
        ...(pageSupplement?.activeLayer ? { activeLayer: pageSupplement.activeLayer.kind } : {}),
      })
    }
    const baseContent = [state.header, state.content, state.footer].filter(Boolean).join('\n')
    const layerPrefix = pageSupplement?.activeLayer?.label ? `[当前层: ${pageSupplement.activeLayer.label}]` : ''
    const content = [layerPrefix, baseContent].filter(Boolean).join('\n')
    const observation = { page: { runtimeId: this.runtimeId, documentId: this.documentId, observationId: this.observationId, pageRevision: this.pageRevision, url: state.url, title: state.title, temporalContext: browserTemporalContext() }, state: observationState, content, elements, ...(interactionRegions ? { interactionRegions } : {}), validationErrors }
    this.latestObservation = observation
    this.logger.debug('page.observe', { observation })
    return observation
  }

  async execute(action: RuntimePageAction, options: { observeAfter?: boolean, authorizationId?: string, prepareAuthorization?: boolean } = {}): Promise<PageActionResult> {
    let primitives: PageAdapterPrimitive[] | undefined
    if (this.adapterActiveForLatestObserve) {
      try {
        primitives = this.latestObservation && this.adapter?.plan?.(action, this.latestObservation)
      } catch {
        primitives = undefined
      }
    }
    if (!primitives?.length) return this.executeCore(action, options)
    const planned = await executePageAdapterPlan(
      { observe: () => this.observe(), execute: (primitive) => this.executeCore(primitive) },
      primitives,
      () => this.executeCore(action, options),
      this.latestObservation,
    )
    return planned.result ?? this.executeCore(action, options)
  }

  async executeAuthorized(action: RuntimePageAction, authorizationId: string): Promise<PageActionResult> {
    return this.executeCore(action, { authorizationId })
  }

  getObservedElementIds(): ReadonlyMap<Element, string> {
    const entries = this.controller.getObservedElements?.()
    if (!entries?.length) return new Map()
    const idByIndex = new Map<number, string>()
    for (const [elementId, index] of this.indexByElementId.entries()) idByIndex.set(index, elementId)
    const result = new Map<Element, string>()
    for (const { element, index } of entries) {
      const elementId = idByIndex.get(index)
      if (elementId) result.set(element, elementId)
    }
    return result
  }

  async prepareAuthorization(action: RuntimePageAction): Promise<PageActionResult> {
    return this.executeCore(action, { prepareAuthorization: true })
  }

  async executeBatch(actions: RuntimePageAction[]): Promise<PageActionBatchResult> {
    const results: PageActionResult[] = []
    let stoppedAt = 0
    for (const action of actions) {
      let result: PageActionResult
      try {
        result = await this.execute(action, { observeAfter: false })
      } catch (error) {
        result = {
          status: 'uncertain',
          message: error instanceof Error ? error.message : 'Page action did not complete',
          observation: null,
        }
      }
      results.push(result)
      if (result.status !== 'succeeded') {
        stoppedAt = results.length - 1
        break
      }
      if (result.dispatch !== 'sent') {
        stoppedAt = results.length
        break
      }
      stoppedAt = results.length
    }
    const observation = await this.observe().catch(() => null)
    const normalizedResults = results.map((result) => result.status === 'succeeded' && observation ? { ...result, observation } : result)
    const allSucceeded = normalizedResults.length === actions.length
      && normalizedResults.every((result) => result.status === 'succeeded')
      && observation !== null
    return {
      status: allSucceeded ? 'succeeded' : normalizedResults.length > 0 ? 'partial' : 'failed',
      results: normalizedResults,
      observation,
      ...(allSucceeded ? {} : { stoppedAt: Math.min(stoppedAt, actions.length - 1) }),
    }
  }

  private async executeCore(action: RuntimePageAction, options: { observeAfter?: boolean, authorizationId?: string, prepareAuthorization?: boolean } = {}): Promise<PageActionResult> {
    const target = action.target
    const effectTarget = action.expectedEffect && 'target' in action.expectedEffect ? action.expectedEffect.target : undefined
    const effectIdentity = effectTarget ? this.identityByElementId.get(effectTarget.elementId) : undefined
    const previousScrollOffsets = new Map(this.scrollOffsetsByIdentity)
    const evidence = target && this.logger.debugEnabled?.()
      ? await this.controller.getElementDebugInfo?.(this.indexByElementId.get(target.elementId) ?? -1) : undefined
    if (!await this.isCurrent(target) || !await this.isCurrent(effectTarget)) return this.logExecution(action, await this.observedResult('stale', 'Element handle is no longer current', [{ kind: 'preflight-rejected' }]), evidence)
    const boundary = target ? this.boundaryByElementId.get(target.elementId) : undefined
    if (boundary) return this.logExecution(action, await this.observedResult(
      'unsupported', 'The target is inside an unsupported DOM boundary', [{ kind: 'unsupported-boundary' }], boundary,
    ), evidence)
    if (target && !this.actionsByElementId.get(target.elementId)?.includes(action.type)) {
      return this.logExecution(action, await this.rejectedResult('Element does not support this action', this.unsupportedActionCode(action.type, target.elementId), [{ kind: 'preflight-rejected' }]), evidence)
    }
    const safety = action.target ? this.safetyByElementId.get(action.target.elementId) ?? { tag: '' } : { tag: '' }
    const pending = options.authorizationId ? this.pendingAuthorizations.get(options.authorizationId) : undefined
    if (options.authorizationId && (!pending || pending.expiresAt < Date.now() || pending.pageRevision !== this.pageRevision
      || JSON.stringify(pending.action) !== JSON.stringify(action))) {
      return this.logExecution(action, await this.rejectedResult('Authorization is invalid or expired', 'TRUSTED_ACTIVATION_REQUIRED', [{ kind: 'preflight-rejected' }]), evidence)
    }
    if (options.prepareAuthorization) {
      if (!action.target) return this.logExecution(action, await this.rejectedResult('Authorization requires an explicit target', 'TRUSTED_ACTIVATION_REQUIRED'), evidence)
      const authorizationId = createUuid()
      this.pendingAuthorizations.set(authorizationId, { action, pageRevision: this.pageRevision, expiresAt: Date.now() + 120_000 })
      return this.logExecution(action, await this.authorizationResult(action, authorizationId, safety), evidence)
    }
    const activationAction = action.type === 'click' || action.type === 'pressKey' && Boolean(action.target)
    if (activationAction && isUnsafeControl(safety) && !(options.authorizationId && pending && requiresAuthorization(safety))) {
      if (requiresAuthorization(safety)) {
        const authorizationId = createUuid()
        this.pendingAuthorizations.set(authorizationId, { action, pageRevision: this.pageRevision, expiresAt: Date.now() + 120_000 })
        return this.logExecution(action, await this.authorizationResult(action as Extract<RuntimePageAction, { type: 'click' | 'pressKey' }>, authorizationId, safety), evidence)
      }
      return this.logExecution(action, await this.observedResult('blocked', 'This action requires a user to complete it', [{ kind: 'user-takeover' }], { code: 'TRUSTED_ACTIVATION_REQUIRED' }), evidence)
    }
    if (options.authorizationId) this.pendingAuthorizations.delete(options.authorizationId)
    if (this.alreadySatisfied(action, effectIdentity)) {
      return this.logExecution(action, {
        status: 'succeeded',
        message: 'Current page already satisfies this action',
        observation: this.latestObservation!,
        dispatch: 'not-sent',
        effect: 'satisfied',
        evidence: [{ kind: 'already-satisfied' }],
      }, evidence)
    }
    let settle: PostActionSettle | undefined
    try {
      const timingStart = this.logger.debugEnabled?.() ? performance.now() : undefined
      const revisionBeforeDispatch = this.pageRevision
      settle = this.controller.beginPostActionSettle?.()
      const result = await this.dispatch(action)
      const dispatchEndedAt = timingStart === undefined ? undefined : performance.now()
      await completePostActionSettle(settle)
      const settleEndedAt = timingStart === undefined ? undefined : performance.now()
      if (this.pageRevision !== revisionBeforeDispatch && (result.success || result.dispatch === 'sent')) {
        return this.logExecution(action, await this.uncertainResult(
          'Page changed while the dispatched action was settling',
        ), evidence)
      }
      if (!result.success && result.dispatch !== 'sent') {
        const pageResult = result.status === 'blocked'
          ? await this.observedResult('blocked', result.message, result.evidence ?? [{ kind: 'preflight-rejected' }], result.failure)
          : result.status === 'unsupported'
          ? await this.observedResult('unsupported', result.message, result.evidence ?? [{ kind: 'unsupported-boundary' }], result.failure)
          : result.failure
          ? await this.rejectedResult(result.message, result.failure.code, result.evidence)
          : await this.observedResult('unsupported', result.message, [{ kind: 'unsupported-boundary' }], { code: 'DOCUMENT_UNAVAILABLE' })
        return this.logExecution(action, pageResult, evidence)
      }
      let observation = options.observeAfter === false ? this.latestObservation! : await this.observe()
      if (options.observeAfter !== false && observation.state === 'loading') {
        for (let attempt = 0; attempt < 3 && observation.state === 'loading'; attempt += 1) {
          await new Promise<void>((resolve) => setTimeout(resolve, 300))
          observation = await this.observe()
        }
      }
      const observeEndedAt = timingStart === undefined ? undefined : performance.now()
      const effect = action.expectedEffect
        ? this.expectedEffectSatisfied(action, effectIdentity, previousScrollOffsets)
        ? 'satisfied' as const
        : 'not-observed' as const
        : result.effect
      const effectCheckEndedAt = timingStart === undefined ? undefined : performance.now()
      const timing = timingStart === undefined || dispatchEndedAt === undefined || settleEndedAt === undefined
        || observeEndedAt === undefined || effectCheckEndedAt === undefined
        ? undefined
        : {
            dispatchMs: dispatchEndedAt - timingStart,
            settleMs: settleEndedAt - dispatchEndedAt,
            observeMs: observeEndedAt - settleEndedAt,
            effectCheckMs: effectCheckEndedAt - observeEndedAt,
            totalMs: effectCheckEndedAt - timingStart,
          }
      return this.logExecution(action, {
        status: 'succeeded', message: result.message || 'Action completed', observation,
        dispatch: 'sent',
        effect: effect ?? 'not-applicable',
        execution: result.execution,
        evidence: result.evidence ?? [{ kind: 'event-dispatched' }],
      }, evidence, timing)
    } catch (error) {
      await completePostActionSettle(settle)
      return this.logExecution(action, await this.observedResult(
        'unsupported',
        error instanceof Error ? error.message : 'Page action did not complete',
        [{ kind: 'unsupported-boundary' }],
        { code: 'DOCUMENT_UNAVAILABLE' },
      ), evidence)
    }
  }

  invalidateForUserTakeover(target: EventTarget | null = null): UserTakeoverFact {
    this.pendingAuthorizations.clear()
    const index = this.controller.getElementIndex?.(target)
    const elementId = index === undefined ? undefined : [...this.indexByElementId.entries()].find(([, value]) => value === index)?.[0]
    const name = elementId ? this.nameByElementId.get(elementId) : undefined
    this.pageRevision += 1; this.observationId = ''; this.indexByElementId.clear(); this.nameByElementId.clear(); this.actionsByElementId.clear(); this.documentIdByElementId.clear(); this.elementByControllerIndex.clear(); this.elementByIdentity.clear(); this.identityByElementId.clear(); this.safetyByElementId.clear(); this.markerByElementId.clear(); this.boundaryByElementId.clear(); this.pageMarker = undefined; this.latestObservation = undefined
    return { pageRevision: this.pageRevision, target: { elementId: elementId ?? `takeover-${createUuid()}`, ...(name ? { name } : {}) } }
  }

  describeUserInteraction(target: EventTarget | null): Omit<HumanHandoffEntry, 'eventType'> {
    return this.controller.describeUserInteraction?.(target) ?? { target: {} }
  }

  async highlight(target: ElementHandle): Promise<HighlightResult> {
    if (!await this.isCurrent(target)) return { status: 'stale', message: 'Element handle is no longer current' }
    try {
      const result = await this.controller.highlightElement?.(this.indexByElementId.get(target.elementId)!) ?? { success: false, message: 'Element cannot be highlighted' }
      return { status: result.success ? 'succeeded' : 'failed', message: result.message, ...(result.rect ? { rect: result.rect } : {}) }
    } catch (error) { return { status: 'failed', message: error instanceof Error ? error.message : 'Element cannot be highlighted' } }
  }

  async getTargetRect(
    target: ElementHandle,
    { scrollIntoView = true }: { scrollIntoView?: boolean } = {},
  ): Promise<HighlightResult> {
    if (!await this.isCurrent(target)) return { status: 'stale', message: 'Element handle is no longer current' }
    const index = this.indexByElementId.get(target.elementId)
    if (index === undefined) return { status: 'stale', message: 'Element handle is no longer current' }
    try {
      if (scrollIntoView && !(await this.controller.scrollElementIntoView?.(index))) {
        return { status: 'failed', message: 'Element cannot be scrolled into view' }
      }
      const rect = await this.controller.getElementRect?.(index)
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        return { status: 'failed', message: 'Element has no visible geometry' }
      }
      return { status: 'succeeded', message: 'Target geometry resolved', rect }
    } catch (error) {
      return { status: 'failed', message: error instanceof Error ? error.message : 'Element geometry cannot be resolved' }
    }
  }

  private async isCurrent(target: ElementHandle | undefined): Promise<boolean> {
    if (this.pageMarker !== undefined && await this.controller.getPageMarker?.() !== this.pageMarker) return false
    if (!target) return true
    if (target.documentId !== this.documentIdByElementId.get(target.elementId) || target.observationId !== this.observationId || target.pageRevision !== this.pageRevision || !this.indexByElementId.has(target.elementId)) return false
    const expected = this.markerByElementId.get(target.elementId)
    return expected === undefined || await this.controller.getElementMarker?.(this.indexByElementId.get(target.elementId)!) === expected
  }

  private actionsForSnapshot(snapshot: InteractiveElementSnapshot): AvailableAction[] {
    if (snapshot.affordances) return [...new Set(snapshot.affordances.map(({ action }) => action))]
    if (snapshot.availableActions) return snapshot.availableActions
    const tag = snapshot.tagName.toLowerCase()
    if (tag === 'select') return ['click', 'select', 'focus']
    if (tag === 'textarea' || tag === 'input') {
      return snapshot.type === 'file' ? ['click', 'focus'] : ['click', 'input', 'focus']
    }
    if (tag === 'button' || tag === 'a') return ['click', 'focus']
    return []
  }

  private interactionRegionsFor(
    snapshots: InteractiveElementSnapshot[],
    handlesByIndex: Map<number, ElementHandle>,
  ): InteractionRegion[] | undefined {
    const facts = snapshots
      .map(({ interactionRegion }) => interactionRegion)
      .filter((interactionRegion): interactionRegion is NonNullable<InteractiveElementSnapshot['interactionRegion']> => Boolean(interactionRegion))
    const dedupedFacts = [...new Map(facts.map((fact) => [
      JSON.stringify(fact),
      fact,
    ])).values()]
    const regions = dedupedFacts
      .filter(fact => {
        const indexes = [...fact.memberIndexes, fact.rootIndex, fact.ownerIndex, fact.evidence.expandedOwnerIndex]
          .filter((index): index is number => index !== undefined)
        return indexes.every(index => handlesByIndex.has(index))
          && new Set(indexes.map(index => handlesByIndex.get(index)!.documentId)).size === 1
      })
      .map((interactionRegion, index) => {
        const members = [...new Set(interactionRegion.memberIndexes)]
          .map((memberIndex) => handlesByIndex.get(memberIndex))
          .filter((handle): handle is ElementHandle => Boolean(handle))
        const expandedOwner = interactionRegion.evidence.expandedOwnerIndex === undefined
          ? undefined
          : handlesByIndex.get(interactionRegion.evidence.expandedOwnerIndex)
        const root = interactionRegion.rootIndex === undefined ? undefined : handlesByIndex.get(interactionRegion.rootIndex)
        const owner = interactionRegion.ownerIndex === undefined ? undefined : handlesByIndex.get(interactionRegion.ownerIndex)
        return {
          id: `r${index + 1}`,
          ...(root ? { root } : {}),
          ...(owner ? { owner } : {}),
          ...(interactionRegion.role ? { role: interactionRegion.role } : {}),
          ...(interactionRegion.name ? { name: interactionRegion.name } : {}),
          members,
          context: interactionRegion.context,
          evidence: {
            boundary: interactionRegion.evidence.boundary,
            ...(interactionRegion.evidence.focusWithin === undefined ? {} : { focusWithin: interactionRegion.evidence.focusWithin }),
            ...(interactionRegion.evidence.popoverOpen === undefined ? {} : { popoverOpen: interactionRegion.evidence.popoverOpen }),
            ...(expandedOwner ? { expandedOwner } : {}),
          },
        }
      })
      .filter((region) => region.members.length > 0)
    return regions.length ? regions : undefined
  }
  private affordancesForSnapshot(snapshot: InteractiveElementSnapshot): Affordance[] {
    if (snapshot.affordances) return snapshot.affordances
    return this.actionsForSnapshot(snapshot).map((action) => ({
      action,
      source: 'legacy' as const,
      evidence: [{ kind: 'legacy-available-action' as const }],
    }))
  }
  private async observedResult(
    status: 'stale' | 'blocked' | 'unsupported',
    message: string,
    evidence: ExecutionEvidence[],
    failure?: { code: ControllerFailureCode },
  ): Promise<PageActionResult> {
    return {
      status,
      message,
      dispatch: 'not-sent',
      effect: 'not-applicable',
      evidence,
      observation: await this.observe(),
      ...(status !== 'stale' && failure ? { failure } : {}),
    }
  }

  private async authorizationResult(action: RuntimePageAction, authorizationId: string, descriptor: SafetyDescriptor): Promise<PageActionResult> {
    if (!action.target) return this.rejectedResult('Authorization requires an explicit target', 'TRUSTED_ACTIVATION_REQUIRED')
    return {
      status: 'authorization_required',
      message: 'This action requires explicit user authorization',
      dispatch: 'not-sent',
      effect: 'not-applicable',
      failure: { code: 'TRUSTED_ACTIVATION_REQUIRED' },
      authorization: {
        authorizationId,
        target: {
          elementId: action.target!.elementId,
          ...(descriptor.accessibleName ? { accessibleName: descriptor.accessibleName } : {}),
          ...(descriptor.role ? { role: descriptor.role } : {}),
        },
        actionType: action.type,
        pageRevision: this.pageRevision,
      },
      evidence: [{ kind: 'user-takeover' }],
      observation: this.latestObservation!,
    }
  }
  private async rejectedResult(message: string, code: ControllerFailureCode, evidence: ExecutionEvidence[] = [{ kind: 'preflight-rejected' }]): Promise<PageActionResult> {
    return { status: 'rejected', message, failure: { code }, dispatch: 'not-sent', effect: 'not-applicable', evidence, observation: await this.observe() }
  }
  private async uncertainResult(message: string): Promise<PageActionResult> {
    try { await this.observe() } catch { /* Keep uncertain responses free of a possibly stale observation. */ }
    return { status: 'uncertain', message, observation: null }
  }

  private unsupportedActionCode(action: AvailableAction, elementId: string): ControllerFailureCode {
    const tag = this.safetyByElementId.get(elementId)?.tag
    if (action === 'input') return ['input', 'textarea'].includes(tag ?? '') ? 'ELEMENT_NOT_INTERACTABLE' : 'ELEMENT_TYPE_MISMATCH'
    if (action === 'select') return tag === 'select' ? 'ELEMENT_NOT_INTERACTABLE' : 'ELEMENT_TYPE_MISMATCH'
    if (action === 'scroll') return 'SCROLL_NOT_MOVED'
    if (action === 'pressKey') return 'ACTION_NOT_AVAILABLE'
    if (action === 'focus') return 'FOCUS_NOT_APPLIED'
    return 'ELEMENT_NOT_INTERACTABLE'
  }

  private expectedEffectSatisfied(
    action: RuntimePageAction,
    effectIdentity: string | undefined,
    previousScrollOffsets: Map<string, { x: number, y: number }>,
  ): boolean {
    const effect = action.expectedEffect
    if (!effect) return true
    if (effect.kind === 'scroll') {
      if (action.type !== 'scroll') return false
      const axis = action.direction === 'left' || action.direction === 'right' ? 'x' : 'y'
      if (effect.target) {
        const before = effectIdentity === undefined ? undefined : previousScrollOffsets.get(effectIdentity)
        const after = effectIdentity === undefined ? undefined : this.scrollOffsetsByIdentity.get(effectIdentity)
        if (!before || !after) return false
        return effect.moved === 'either'
          ? before.x !== after.x || before.y !== after.y
          : before[effect.moved] !== after[effect.moved]
      }
      return effect.moved === 'either' || effect.moved === axis
    }
    const element = effectIdentity === undefined ? undefined : this.elementByIdentity.get(effectIdentity)
    if (!element) return false
    if (effect.kind === 'value') return element.value === effect.equals
    return element.state?.[effect.key] === effect.equals
  }
  private alreadySatisfied(action: RuntimePageAction, effectIdentity: string | undefined): boolean {
    if (action.type === 'input' || action.type === 'select') {
      const element = this.elementByIdentity.get(this.identityByElementId.get(action.target.elementId) ?? '')
      if (element?.value === action.value) return true
      return false
    }
    return action.expectedEffect?.kind !== 'scroll'
      && action.expectedEffect !== undefined
      && this.expectedEffectSatisfied(action, effectIdentity, new Map())
  }
  private dispatch(action: RuntimePageAction): Promise<ControllerResult> {
    switch (action.type) {
      case 'click': return this.controller.clickElement(this.indexByElementId.get(action.target.elementId)!)
      case 'input': return this.controller.inputText(this.indexByElementId.get(action.target.elementId)!, action.value)
      case 'select': return this.controller.selectOption(this.indexByElementId.get(action.target.elementId)!, action.value)
      case 'scroll': return this.controller.scroll({
        ...(action.target ? { target: this.indexByElementId.get(action.target.elementId)! } : {}),
        direction: action.direction,
        amount: action.amount,
      })
      case 'pressKey': return this.controller.pressKeyElement?.(
        action.target ? this.indexByElementId.get(action.target.elementId)! : undefined,
        action.key,
      ) ?? Promise.resolve(this.failureForRuntime('Keyboard input is not supported', 'ACTION_NOT_AVAILABLE'))
      case 'focus': return this.controller.focusElement?.(this.indexByElementId.get(action.target.elementId)!)
        ?? Promise.resolve(this.failureForRuntime('Focus is not supported', 'FOCUS_NOT_APPLIED'))
    }
  }

  private failureForRuntime(message: string, code: ControllerFailureCode): ControllerResult { return { success: false, message, failure: { code } } }

  private logExecution(
    action: RuntimePageAction,
    result: PageActionResult,
    evidence: unknown,
    timing?: { dispatchMs: number, settleMs: number, observeMs: number, effectCheckMs: number, totalMs: number },
  ): PageActionResult {
    const details = { action, evidence, result, ...(timing ? { timing } : {}) }
    const execution = 'execution' in result ? result.execution : undefined
    this.logger.debug(`page.execute.strategy.${execution?.strategy ?? 'primary'}`, {
      action,
      execution,
      dispatch: 'dispatch' in result ? result.dispatch : undefined,
      verification: 'effect' in result ? result.effect : undefined,
      ...(timing ? { timing } : {}),
    })
    if (result.status === 'succeeded') this.logger.debug('page.execute.succeeded', details)
    else this.logger.error(`page.execute.${result.status}`, details)
    return result
  }
}

export const createPageRuntime = async (
  document: Document = window.document,
  withAiAction?: AiActionWindow,
  logger?: RuntimeLogger,
  adapter?: PageAdapter,
  onDocumentsObserved?: (documents: Document[]) => void,
): Promise<PageRuntime> => new PageRuntime(
  new SameDocumentController(document, withAiAction, adapter, onDocumentsObserved),
  withAiAction,
  logger,
  adapter,
)
