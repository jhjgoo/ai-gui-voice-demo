import type { Affordance, AvailableAction, ElementHandle, ExecutionEvidence, PageActionFailureCode, PageActionResult, PageElement, PageObservation, RuntimePageAction } from '../../shared/page-protocol.js'
import { createRuntimeLogger, type RuntimeLogger } from './RuntimeLogger.js'
import { DomObservation } from './DomObservation.js'
import { DomActionExecutor } from './DomActionExecutor.js'
import { executePageAdapterPlan, type PageAdapter } from './PageAdapter.js'

type BrowserState = { url: string, title: string, header: string, content: string, footer: string }
type HighlightRect = { top: number, left: number, width: number, height: number }
type ControllerFailureCode = PageActionFailureCode
type ControllerResult = {
  success: boolean
  status?: 'rejected' | 'blocked' | 'unsupported'
  message: string
  rect?: HighlightRect
  failure?: { code: ControllerFailureCode }
  evidence?: ExecutionEvidence[]
  dispatch?: 'sent' | 'not-sent'
  effect?: 'satisfied' | 'not-observed' | 'not-applicable'
}

export type InteractiveElementSnapshot = {
  index: number
  documentKey?: string
  tagName: string
  role?: string
  accessibleName?: string
  value?: unknown
  state?: PageElement['state']
  choices?: PageElement['choices']
  type?: string
  parentIndex?: number
  relation?: PageElement['relation']
  unsupportedBoundary?: PageElement['unsupportedBoundary']
  availableActions?: AvailableAction[]
  affordances?: Affordance[]
  scroll?: PageElement['scroll']
  scrollOffset?: { x: number, y: number }
}

export type HighlightResult = { status: 'succeeded' | 'failed' | 'stale', message: string, rect?: HighlightRect }

export type PageControllerPort = {
  getBrowserState(): Promise<BrowserState>
  getInteractiveElements(): Promise<InteractiveElementSnapshot[]>
  getPageMarker?(): Promise<string>
  getElementMarker?(index: number): Promise<string | undefined>
  getElementIdentity?(index: number): Promise<string | undefined>
  clickElement(index: number): Promise<ControllerResult>
  inputText(index: number, value: string): Promise<ControllerResult>
  selectOption(index: number, value: string): Promise<ControllerResult>
  scroll(options: { target?: number, direction: 'up' | 'down' | 'left' | 'right', amount: number }): Promise<ControllerResult>
  focusElement?(index: number): Promise<ControllerResult>
  pressKeyElement?(index: number | undefined, key: Extract<RuntimePageAction, { type: 'pressKey' }>['key']): Promise<ControllerResult>
  highlightElement?(index: number): Promise<ControllerResult>
  getElementIndex?(target: EventTarget | null): number | undefined
  getElementDebugInfo?(index: number): Promise<unknown>
}

export type UserTakeoverFact = { pageRevision: number, target: { elementId: string, name?: string } }

type AiActionWindow = <T>(fn: () => T) => T
type SafetyDescriptor = { tag: string, role?: string, accessibleName?: string, value?: string, type?: string }
type IndexedElement = { element: HTMLElement, snapshot: InteractiveElementSnapshot }

const isUnsafeControl = ({ tag, role, accessibleName, value, type }: SafetyDescriptor) =>
  (tag === 'input' && ['file', 'image'].includes(type?.toLowerCase() ?? ''))
  || ((tag === 'button' || tag === 'input') && type?.toLowerCase() === 'submit')

class SameDocumentController implements PageControllerPort {
  private indexedElements: IndexedElement[] = []
  private readonly domObservation: DomObservation
  private readonly actionExecutor: DomActionExecutor
  private readonly elementIds = new WeakMap<HTMLElement, number>()
  private nextElementId = 0

  constructor(private readonly document: Document, adapter?: PageAdapter) {
    this.domObservation = new DomObservation(document, adapter)
    this.actionExecutor = new DomActionExecutor(document, this.domObservation)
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
    this.indexedElements = this.domObservation.observe()
    return this.indexedElements.map(({ snapshot }) => snapshot)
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

  async clickElement(index: number): Promise<ControllerResult> {
    return this.actionExecutor.click(index)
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

  private snapshot(index: number, element: HTMLElement, indexByElement = new Map<HTMLElement, number>()): InteractiveElementSnapshot {
    const tagName = element.tagName.toLowerCase()
    const input = tagName === 'input' ? element as HTMLInputElement : undefined
    const select = tagName === 'select' ? element as HTMLSelectElement : undefined
    const state = this.stateFor(element)
    const scroll = this.scrollStateFor(element)
    const relation = this.relationFor(element, indexByElement)
    return {
      index,
      tagName,
      role: element.getAttribute('role') ?? tagName,
      ...(this.accessibleName(element) ? { accessibleName: this.accessibleName(element) } : {}),
      ...(select ? { value: select.value, choices: [...select.options].map((option) => ({ text: option.text, value: option.value, disabled: option.disabled })) } : {}),
      ...(!select && this.hasValue(element) ? { value: input?.type === 'password' ? '[redacted]' : this.valueFor(element) } : {}),
      ...(state ? { state } : {}),
      ...(input ? { type: input.type } : tagName === 'button' && this.buttonIsSubmit(element as HTMLButtonElement) ? { type: 'submit' } : {}),
      availableActions: this.availableActionsFor(element),
      ...(scroll ? { scroll, scrollOffset: { x: element.scrollLeft, y: element.scrollTop } } : {}),
      ...(relation ? { parentIndex: relation.parentIndex, relation: relation.relation } : {}),
    }
  }

  private activeSurface(): HTMLElement | undefined {
    return this.collectElements().filter((element) => this.matches(element, 'dialog:modal')
      || element.getAttribute('aria-modal') === 'true'
      || ['dialog', 'alertdialog'].includes(element.getAttribute('role') ?? ''))
      .filter((element) => this.isVisible(element))
      .at(-1)
  }

  private modalSurface(): HTMLElement | undefined {
    return this.collectElements().filter((element) => this.matches(element, 'dialog:modal')
      || element.getAttribute('aria-modal') === 'true')
      .filter((element) => this.isVisible(element))
      .at(-1)
  }

  private isInteractive(element: HTMLElement, surface: HTMLElement | undefined): boolean {
    if (this.inRuntimeRoot(element) || !this.isVisible(element)) return false
    if (surface && !this.composedContains(surface, element)) return false
    return this.hasInteractionEvidence(element)
  }

  private collectElements(): HTMLElement[] {
    const collected: HTMLElement[] = []
    const visit = (root: Document | ShadowRoot) => {
      for (const element of root.querySelectorAll<HTMLElement>('*')) {
        collected.push(element)
        if (element.shadowRoot?.mode === 'open') visit(element.shadowRoot)
      }
    }
    visit(this.document)
    return collected
  }

  private hasInteractionEvidence(element: HTMLElement): boolean {
    const role = element.getAttribute('role')
    const namedRole = new Set([
      'button', 'link', 'checkbox', 'radio', 'switch', 'combobox', 'listbox', 'option',
      'menu', 'menubar', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'tablist',
      'textbox', 'searchbox', 'slider', 'spinbutton', 'tree', 'treeitem', 'grid', 'row', 'gridcell', 'dialog',
    ])
    const native = this.isNativeInteractive(element)
    const style = this.document.defaultView?.getComputedStyle?.(element)
    return native
      || Boolean(role && namedRole.has(role))
      || element.tabIndex >= 0
      || element.hasAttribute('onclick')
      || style?.cursor === 'pointer'
      || this.isPlainResultItem(element)
      || this.scrollStateFor(element) !== undefined
  }

  private availableActionsFor(element: HTMLElement): AvailableAction[] {
    const actions: AvailableAction[] = []
    if (!this.isActionable(element)) return actions
    if (this.canClick(element)) actions.push('click')
    if (!this.isReadOnly(element) && (this.acceptsText(element) || this.isContentEditable(element))) actions.push('input')
    if (element.tagName === 'SELECT') actions.push('select')
    if (this.scrollStateFor(element)) actions.push('scroll')
    if (this.canFocus(element)) actions.push('focus')
    return actions
  }

  private canClick(element: HTMLElement): boolean {
    const role = element.getAttribute('role')
    const clickRoles = new Set(['button', 'link', 'checkbox', 'radio', 'switch', 'option', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'treeitem', 'gridcell'])
    const native = this.isNativeClickable(element)
    const style = this.document.defaultView?.getComputedStyle?.(element)
    return native || Boolean(role && clickRoles.has(role)) || element.hasAttribute('onclick') || style?.cursor === 'pointer' || this.isPlainResultItem(element)
  }

  /**
   * Framework event delegation (for example React) leaves no per-row DOM
   * listener for a search result. Keep this narrow: only repeated, visible
   * rows inside a nearby list or scroll result surface become click targets.
   */
  private isPlainResultItem(element: HTMLElement): boolean {
    const parent = this.composedParent(element)
    if (!parent || !this.hasRepeatedTextSiblings(element, parent)) return false
    let current: HTMLElement | undefined = parent
    for (let depth = 0; current && depth < 5; depth += 1) {
      const role = current.getAttribute('role')
      if (['listbox', 'menu', 'tree', 'grid'].includes(role ?? '') || this.scrollStateFor(current)) return true
      current = this.composedParent(current)
    }
    return false
  }

  private hasRepeatedTextSiblings(element: HTMLElement, parent: HTMLElement): boolean {
    const siblings = [...parent.children].filter((candidate): candidate is HTMLElement => candidate instanceof HTMLElement)
      .filter((candidate) => candidate.tagName === element.tagName && this.isVisible(candidate) && Boolean(this.compact(candidate.textContent ?? '')))
    return siblings.length >= 2
  }

  private canFocus(element: HTMLElement): boolean {
    return element.tabIndex >= 0 || this.isNativeInteractive(element)
  }

  private isNativeInteractive(element: HTMLElement): boolean {
    const tag = element.tagName.toLowerCase()
    if (tag === 'input') return (element as HTMLInputElement).type !== 'hidden'
    return ['a', 'area', 'button', 'textarea', 'select'].includes(tag) || this.isContentEditable(element)
  }

  private isNativeClickable(element: HTMLElement): boolean {
    const tag = element.tagName.toLowerCase()
    return ['a', 'area', 'button', 'input', 'select'].includes(tag)
  }

  private matches(element: HTMLElement, selector: string): boolean {
    return typeof element.matches === 'function' && element.matches(selector)
  }

  private scrollStateFor(element: HTMLElement): PageElement['scroll'] | undefined {
    const style = this.document.defaultView?.getComputedStyle?.(element)
    const canScrollY = Boolean(style && /auto|scroll|overlay/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 4)
    const canScrollX = Boolean(style && /auto|scroll|overlay/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 4)
    if (!canScrollX && !canScrollY) return undefined
    return {
      x: canScrollX,
      y: canScrollY,
      atStart: (!canScrollY || element.scrollTop <= 0) && (!canScrollX || element.scrollLeft <= 0),
      atEnd: (!canScrollY || element.scrollTop >= element.scrollHeight - element.clientHeight - 1)
        && (!canScrollX || element.scrollLeft >= element.scrollWidth - element.clientWidth - 1),
    }
  }

  private scrollContainerFor(element: HTMLElement): HTMLElement | undefined {
    let current: HTMLElement | undefined = element
    for (let depth = 0; current && depth < 10; depth += 1) {
      if (this.scrollStateFor(current)) return current
      current = this.composedParent(current)
    }
    return undefined
  }

  private parentIndexFor(element: HTMLElement, indexByElement: Map<HTMLElement, number>): number | undefined {
    let parent = this.composedParent(element)
    while (parent) {
      const index = indexByElement.get(parent)
      if (index !== undefined) return index
      parent = this.composedParent(parent)
    }
    return undefined
  }

  private relationFor(element: HTMLElement, indexByElement: Map<HTMLElement, number>): { parentIndex: number, relation: NonNullable<PageElement['relation']> } | undefined {
    const id = element.id
    if (id) {
      for (const [owner, parentIndex] of indexByElement) {
        if (this.rootFor(owner) !== this.rootFor(element)) continue
        for (const [attribute, relation] of [
          ['aria-owns', 'owns'], ['aria-controls', 'controls'], ['aria-labelledby', 'labelled-by'],
        ] as const) {
          if (this.idRefs(owner, attribute).includes(id)) return { parentIndex, relation }
        }
      }
    }
    const parentIndex = this.parentIndexFor(element, indexByElement)
    return parentIndex === undefined ? undefined : { parentIndex, relation: 'contains' }
  }

  private idRefs(element: HTMLElement, attribute: string): string[] {
    return (element.getAttribute(attribute) ?? '').trim().split(/\s+/).filter(Boolean)
  }

  private rootFor(element: HTMLElement): Node {
    return typeof element.getRootNode === 'function' ? element.getRootNode() : this.document
  }

  private composedParent(element: HTMLElement): HTMLElement | undefined {
    if (element.parentElement) return element.parentElement
    if (typeof element.getRootNode !== 'function') return undefined
    const root = element.getRootNode()
    return root instanceof ShadowRoot && root.host instanceof HTMLElement ? root.host : undefined
  }

  private composedContains(ancestor: HTMLElement, descendant: HTMLElement): boolean {
    let current: HTMLElement | undefined = descendant
    while (current) {
      if (current === ancestor) return true
      current = this.composedParent(current)
    }
    return false
  }

  private inRuntimeRoot(element: HTMLElement): boolean {
    let current: HTMLElement | undefined = element
    while (current) {
      if (this.hasAttribute(current, 'data-maycur-ai-runtime')) return true
      current = this.composedParent(current)
    }
    return false
  }

  private focusedElement(): HTMLElement | undefined {
    let active = this.document.activeElement as HTMLElement | null
    while (active?.shadowRoot?.activeElement instanceof HTMLElement) active = active.shadowRoot.activeElement
    return active ?? undefined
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

  private isReadOnly(element: HTMLElement): boolean {
    return element.getAttribute('aria-readonly') === 'true' || ['INPUT', 'TEXTAREA'].includes(element.tagName) && Boolean((element as HTMLInputElement).readOnly)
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

  private stateFor(element: HTMLElement): PageElement['state'] | undefined {
    const tag = element.tagName.toLowerCase()
    const input = tag === 'input' ? element as HTMLInputElement : undefined
    const select = tag === 'select' ? element as HTMLSelectElement : undefined
    const state: NonNullable<PageElement['state']> = {}
    if (['button', 'input', 'textarea', 'select', 'option'].includes(tag) || this.hasAttribute(element, 'aria-disabled')) state.disabled = this.isDisabled(element)
    if (['input', 'textarea'].includes(tag) || this.hasAttribute(element, 'aria-readonly')) state.readOnly = Boolean((element as HTMLInputElement).readOnly) || element.getAttribute('aria-readonly') === 'true'
    if (input?.type === 'checkbox' || input?.type === 'radio' || this.hasAttribute(element, 'aria-checked')) state.checked = input?.checked ?? element.getAttribute('aria-checked') === 'true'
    if (tag === 'option' || this.hasAttribute(element, 'aria-selected')) state.selected = (element as HTMLOptionElement).selected ?? element.getAttribute('aria-selected') === 'true'
    if (this.hasAttribute(element, 'aria-expanded')) state.expanded = element.getAttribute('aria-expanded') === 'true'
    if (this.hasAttribute(element, 'aria-activedescendant')) state.activeDescendant = element.getAttribute('aria-activedescendant') ?? undefined
    if (['input', 'textarea', 'select'].includes(tag) || this.hasAttribute(element, 'aria-required')) state.required = Boolean((element as HTMLInputElement | HTMLSelectElement).required) || element.getAttribute('aria-required') === 'true'
    return Object.keys(state).length ? state : undefined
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
  private hasAttribute(element: HTMLElement, name: string): boolean { return element.getAttribute(name) !== null }
  private buttonIsSubmit(element: HTMLButtonElement): boolean {
    return element.type === 'submit' || (!element.getAttribute('type') && Boolean(element.form || element.closest('form')))
  }
  private semanticFingerprint(element: HTMLElement): string {
    const snapshot = this.snapshot(-1, element)
    return JSON.stringify({
      tagName: snapshot.tagName,
      role: snapshot.role,
      accessibleName: snapshot.accessibleName,
      type: snapshot.type,
      state: snapshot.state,
      value: this.markerValue(element),
    })
  }
  private markerValue(element: HTMLElement): string | undefined {
    if (element.tagName === 'SELECT') return (element as HTMLSelectElement).value
    if (element.tagName === 'INPUT' && (element as HTMLInputElement).type === 'password') return `password:${this.redactedFingerprint((element as HTMLInputElement).value)}`
    if (this.hasValue(element)) return this.valueFor(element)
    return element.getAttribute('aria-valuenow') ?? element.getAttribute('value') ?? undefined
  }
  private redactedFingerprint(value: string): string {
    let hash = 5381
    for (let index = 0; index < value.length; index += 1) hash = (hash * 33) ^ value.charCodeAt(index)
    return (hash >>> 0).toString(36)
  }
  private elementAt(index: number): HTMLElement | undefined { return this.indexedElements[index]?.element }
  private failure(message: string, code: ControllerFailureCode): ControllerResult { return { success: false, message, failure: { code } } }
  private dispatchBeforeInput(element: HTMLElement, value: string): boolean {
    const view = this.document.defaultView
    const EventType = view?.InputEvent
    const event = EventType
      ? new EventType('beforeinput', { bubbles: true, cancelable: true, data: value, inputType: 'insertText' })
      : new Event('beforeinput', { bubbles: true, cancelable: true })
    return element.dispatchEvent(event)
  }
  private dispatchInputEvents(element: HTMLElement): void {
    element.dispatchEvent(new Event('input', { bubbles: true }))
    element.dispatchEvent(new Event('change', { bubbles: true }))
  }
  private dispatchClickSequence(element: HTMLElement): boolean {
    const view = this.document.defaultView
    const mouseEvent = (type: string) => new (view?.MouseEvent ?? MouseEvent)(type, { bubbles: true, cancelable: true, view })
    const pointerEvent = (type: string) => view?.PointerEvent
      ? new view.PointerEvent(type, { bubbles: true, cancelable: true, view })
      : mouseEvent(type)
    return [pointerEvent('pointerdown'), mouseEvent('mousedown'), pointerEvent('pointerup'), mouseEvent('mouseup')]
      .every((event) => element.dispatchEvent(event))
  }
  private labelledElement(element: HTMLElement, id: string): HTMLElement | null {
    const root = typeof element.getRootNode === 'function' ? element.getRootNode() : this.document
    const local = (root as Document | ShadowRoot).getElementById?.(id)
    return (local ?? this.document.getElementById(id)) as HTMLElement | null
  }
  private hitTarget(element: HTMLElement): HTMLElement | undefined {
    if (typeof element.getBoundingClientRect !== 'function' || !this.document.elementFromPoint) return element
    const { top, left, width, height } = element.getBoundingClientRect()
    const hit = this.document.elementFromPoint(left + width / 2, top + height / 2)
    if (!(hit instanceof HTMLElement)) return undefined
    if (this.composedContains(element, hit)) return hit
    // The SDK panel is not host-page content. It must not prevent the SDK
    // from applying an already-authorized action to the host beneath it.
    return this.inRuntimeRoot(hit) ? element : undefined
  }
  private setNativeValue(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set
    if (setter) setter.call(element, value)
    else element.value = value
  }
  private setNativeSelectedIndex(select: HTMLSelectElement, index: number): void {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(select), 'selectedIndex')?.set
    if (setter) setter.call(select, index)
    else select.selectedIndex = index
  }
  private async settle(): Promise<void> {
    const view = this.document.defaultView
    await new Promise<void>((resolve) => {
      const afterTask = () => view?.requestAnimationFrame ? view.requestAnimationFrame(() => resolve()) : resolve()
      if (view) view.setTimeout(afterTask, 0)
      else queueMicrotask(afterTask)
    })
  }
  private elementId(element: HTMLElement): number {
    const existing = this.elementIds.get(element)
    if (existing !== undefined) return existing
    const id = ++this.nextElementId
    this.elementIds.set(element, id)
    return id
  }
}

export class PageRuntime {
  private readonly runtimeId = crypto.randomUUID()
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
  private readonly markerByElementId = new Map<string, string | undefined>()
  private readonly identityByElementId = new Map<string, string>()
  private readonly elementByIdentity = new Map<string, PageElement>()
  private readonly scrollOffsetsByIdentity = new Map<string, { x: number, y: number }>()
  private readonly boundaryByElementId = new Map<string, NonNullable<PageElement['unsupportedBoundary']>>()
  private readonly scrollOffsetsByControllerIndex = new Map<number, { x: number, y: number }>()
  private pageMarker: string | undefined
  private latestObservation: PageObservation | undefined

  constructor(
    private readonly controller: PageControllerPort,
    private readonly withAiAction: AiActionWindow = (fn) => fn(),
    private readonly logger: RuntimeLogger = createRuntimeLogger(),
    private readonly adapter?: PageAdapter,
  ) {}

  async observe(): Promise<PageObservation> {
    const [state, snapshots] = await Promise.all([this.controller.getBrowserState(), this.controller.getInteractiveElements()])
    this.pageRevision += 1
    this.observationId = `observation-${this.pageRevision}`
    this.indexByElementId.clear(); this.nameByElementId.clear(); this.actionsByElementId.clear(); this.documentIdByElementId.clear(); this.elementByControllerIndex.clear(); this.elementByIdentity.clear(); this.identityByElementId.clear(); this.safetyByElementId.clear(); this.markerByElementId.clear(); this.boundaryByElementId.clear(); this.scrollOffsetsByControllerIndex.clear(); this.scrollOffsetsByIdentity.clear()
    this.pageMarker = await this.controller.getPageMarker?.()
    const identityOccurrences = new Map<string, number>()
    const records = await Promise.all(snapshots.map(async (snapshot) => {
      const elementId = `handle-${++this.nextElementId}`
      const documentId = snapshot.documentKey && snapshot.documentKey !== 'root'
        ? `${this.documentId}:${snapshot.documentKey}` : this.documentId
      const handle: ElementHandle = { documentId, observationId: this.observationId, pageRevision: this.pageRevision, elementId }
      const identityBase = JSON.stringify([documentId, snapshot.tagName.toLowerCase(), snapshot.role ?? '', snapshot.accessibleName ?? '', snapshot.type ?? ''])
      const occurrence = identityOccurrences.get(identityBase) ?? 0
      identityOccurrences.set(identityBase, occurrence + 1)
      const identity = await this.controller.getElementIdentity?.(snapshot.index) ?? `${identityBase}:${occurrence}`
      this.indexByElementId.set(elementId, snapshot.index)
      this.identityByElementId.set(elementId, identity)
      this.documentIdByElementId.set(elementId, documentId)
      this.nameByElementId.set(elementId, snapshot.accessibleName)
      this.actionsByElementId.set(elementId, this.actionsForSnapshot(snapshot))
      this.safetyByElementId.set(elementId, { tag: snapshot.tagName.toLowerCase(), role: snapshot.role, accessibleName: snapshot.accessibleName, value: typeof snapshot.value === 'string' ? snapshot.value : undefined, type: snapshot.type })
      this.markerByElementId.set(elementId, await this.controller.getElementMarker?.(snapshot.index))
      if (snapshot.unsupportedBoundary) this.boundaryByElementId.set(elementId, snapshot.unsupportedBoundary)
      if (snapshot.scrollOffset) this.scrollOffsetsByControllerIndex.set(snapshot.index, snapshot.scrollOffset)
      return { handle, snapshot, identity }
    }))
    const handlesByIndex = new Map(records.map(({ handle, snapshot }) => [snapshot.index, handle]))
    const elements = records.map(({ handle, snapshot }) => ({
      handle,
      tagName: snapshot.tagName,
      role: snapshot.role ?? snapshot.tagName.toLowerCase(),
      ...(snapshot.accessibleName ? { accessibleName: snapshot.accessibleName } : {}),
      ...(snapshot.parentIndex !== undefined && handlesByIndex.get(snapshot.parentIndex)
        ? { parentHandle: handlesByIndex.get(snapshot.parentIndex), relation: snapshot.relation ?? 'contains' as const }
        : {}),
      ...(snapshot.unsupportedBoundary ? { unsupportedBoundary: snapshot.unsupportedBoundary } : {}),
      ...(snapshot.value !== undefined ? { value: snapshot.value } : {}),
      ...(snapshot.state ? { state: snapshot.state } : {}),
      affordances: this.affordancesForSnapshot(snapshot),
      availableActions: this.actionsForSnapshot(snapshot),
      ...(snapshot.scroll ? { scroll: snapshot.scroll } : {}),
      ...(snapshot.choices ? { choices: snapshot.choices } : {}),
    }))
    for (let index = 0; index < records.length; index += 1) {
      this.elementByControllerIndex.set(records[index]!.snapshot.index, elements[index]!)
      this.elementByIdentity.set(records[index]!.identity, elements[index]!)
      const offset = records[index]!.snapshot.scrollOffset
      if (offset) this.scrollOffsetsByIdentity.set(records[index]!.identity, offset)
    }
    const observation = { page: { runtimeId: this.runtimeId, documentId: this.documentId, observationId: this.observationId, pageRevision: this.pageRevision, url: state.url, title: state.title }, state: 'ready' as const, content: [state.header, state.content, state.footer].filter(Boolean).join('\n'), elements, validationErrors: [] }
    this.latestObservation = observation
    this.logger.debug('page.observe', { observation })
    return observation
  }

  async execute(action: RuntimePageAction): Promise<PageActionResult> {
    const primitives = this.latestObservation && this.adapter?.plan?.(action, this.latestObservation)
    if (!primitives?.length) return this.executeCore(action)
    const planned = await executePageAdapterPlan(
      { observe: () => this.observe(), execute: (primitive) => this.executeCore(primitive) },
      primitives,
      () => this.executeCore(action),
      this.latestObservation,
    )
    return planned.result ?? this.executeCore(action)
  }

  private async executeCore(action: RuntimePageAction): Promise<PageActionResult> {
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
    if (action.type === 'click' && isUnsafeControl(this.safetyByElementId.get(action.target.elementId) ?? { tag: '' })) {
      return this.logExecution(action, await this.observedResult('blocked', 'This action requires a user to complete it', [{ kind: 'user-takeover' }], { code: 'TRUSTED_ACTIVATION_REQUIRED' }), evidence)
    }
    try {
      const timingStart = this.logger.debugEnabled?.() ? performance.now() : undefined
      const result = await this.withAiAction(() => this.dispatch(action))
      const dispatchEndedAt = timingStart === undefined ? undefined : performance.now()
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
      const observation = await this.observe()
      const observeEndedAt = timingStart === undefined ? undefined : performance.now()
      const effect = action.expectedEffect
        ? this.expectedEffectSatisfied(action, effectIdentity, previousScrollOffsets)
        ? 'satisfied' as const
        : 'not-observed' as const
        : result.effect
      const effectCheckEndedAt = timingStart === undefined ? undefined : performance.now()
      const timing = timingStart === undefined || dispatchEndedAt === undefined || observeEndedAt === undefined || effectCheckEndedAt === undefined
        ? undefined
        : {
            dispatchMs: dispatchEndedAt - timingStart,
            observeMs: observeEndedAt - dispatchEndedAt,
            effectCheckMs: effectCheckEndedAt - observeEndedAt,
            totalMs: effectCheckEndedAt - timingStart,
          }
      return this.logExecution(action, {
        status: 'succeeded', message: result.message || 'Action completed', observation,
        dispatch: 'sent',
        effect: effect ?? 'not-applicable',
        evidence: result.evidence ?? [{ kind: 'event-dispatched' }],
      }, evidence, timing)
    } catch (error) {
      return this.logExecution(action, await this.observedResult(
        'unsupported',
        error instanceof Error ? error.message : 'Page action did not complete',
        [{ kind: 'unsupported-boundary' }],
        { code: 'DOCUMENT_UNAVAILABLE' },
      ), evidence)
    }
  }

  invalidateForUserTakeover(target: EventTarget | null = null): UserTakeoverFact {
    const index = this.controller.getElementIndex?.(target)
    const elementId = index === undefined ? undefined : [...this.indexByElementId.entries()].find(([, value]) => value === index)?.[0]
    const name = elementId ? this.nameByElementId.get(elementId) : undefined
    this.pageRevision += 1; this.observationId = ''; this.indexByElementId.clear(); this.nameByElementId.clear(); this.actionsByElementId.clear(); this.documentIdByElementId.clear(); this.elementByControllerIndex.clear(); this.elementByIdentity.clear(); this.identityByElementId.clear(); this.safetyByElementId.clear(); this.markerByElementId.clear(); this.boundaryByElementId.clear(); this.pageMarker = undefined; this.latestObservation = undefined
    return { pageRevision: this.pageRevision, target: { elementId: elementId ?? `takeover-${crypto.randomUUID()}`, ...(name ? { name } : {}) } }
  }

  async highlight(target: ElementHandle): Promise<HighlightResult> {
    if (!await this.isCurrent(target)) return { status: 'stale', message: 'Element handle is no longer current' }
    try {
      const result = await this.controller.highlightElement?.(this.indexByElementId.get(target.elementId)!) ?? { success: false, message: 'Element cannot be highlighted' }
      return { status: result.success ? 'succeeded' : 'failed', message: result.message, ...(result.rect ? { rect: result.rect } : {}) }
    } catch (error) { return { status: 'failed', message: error instanceof Error ? error.message : 'Element cannot be highlighted' } }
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
  private affordancesForSnapshot(snapshot: InteractiveElementSnapshot): Affordance[] {
    if (snapshot.affordances) return snapshot.affordances
    const tag = snapshot.tagName.toLowerCase()
    return this.actionsForSnapshot(snapshot).map((action) => {
      if (action === 'input') return { action, source: 'native' as const, evidence: [{ kind: 'native-editable' as const }] }
      if (action === 'scroll') return { action, source: 'native' as const, evidence: [{ kind: 'native-scroll-range' as const }] }
      if (['input', 'textarea', 'select', 'button', 'a'].includes(tag)) {
        return { action, source: 'native' as const, evidence: [{ kind: 'native-element' as const }] }
      }
      return { action, source: 'declared' as const, evidence: [{ kind: 'aria-widget-role' as const }] }
    })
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
    timing?: { dispatchMs: number, observeMs: number, effectCheckMs: number, totalMs: number },
  ): PageActionResult {
    const details = { action, evidence, result, ...(timing ? { timing } : {}) }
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
): Promise<PageRuntime> => new PageRuntime(new SameDocumentController(document, adapter), withAiAction, logger, adapter)
