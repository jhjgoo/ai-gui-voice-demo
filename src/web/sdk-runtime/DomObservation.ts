import type { Affordance, AvailableAction, PageElement } from '../../shared/page-protocol.js'
import type { PageAdapter } from './PageAdapter.js'

export type DomElementSnapshot = {
  index: number
  documentKey: string
  tagName: string
  role?: string
  accessibleName?: string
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
  affordances: Affordance[]
  availableActions: AvailableAction[]
  scroll?: PageElement['scroll']
  scrollOffset?: { x: number, y: number }
}

export type ObservedDomElement = { element: HTMLElement, snapshot: DomElementSnapshot, marker: string }
export type DomObservationResult = { elements: ObservedDomElement[], pageMarker: string }
type DocumentContext = {
  document: Document
  key: string
  elements: HTMLElement[]
  activeSurfaceRoots: HTMLElement[]
  editableElementsByName: Map<string, HTMLElement[]>
  affordancesByElement: WeakMap<HTMLElement, Affordance[]>
}

const clickRoles = new Set([
  'button', 'link', 'checkbox', 'radio', 'switch', 'option', 'menuitem',
  'menuitemcheckbox', 'menuitemradio', 'tab', 'treeitem', 'gridcell', 'combobox',
])
const keyRoles = new Set([
  ...[...clickRoles].filter((role) => role !== 'combobox'), 'textbox', 'searchbox', 'listbox', 'menu', 'tree', 'grid',
])
const widgetRoles = new Set([
  ...keyRoles, 'menubar', 'tablist', 'slider', 'spinbutton', 'row', 'dialog', 'alertdialog',
])
const structuralRoles = new Set(['listbox', 'menu', 'tree', 'grid', 'menubar', 'tablist', 'dialog', 'alertdialog'])

export class DomObservation {
  private readonly stableIds = new WeakMap<HTMLElement, number>()
  private nextStableId = 0
  private observed: ObservedDomElement[] = []
  private unsupportedBoundaries = new WeakMap<HTMLElement, NonNullable<PageElement['unsupportedBoundary']>>()
  private sameOriginFrameHosts = new WeakSet<HTMLElement>()
  private frameParents = new WeakMap<Document, HTMLIFrameElement>()
  private observedMutationRoots: Node[] = []
  private controlIds = new Map<string, string>()
  private controlLabels = new Map<string, string>()
  private activeControlId?: string
  private activeControlEvidence = false
  private readonly existingChoices = new Set<HTMLElement>()
  private activeControlScope?: HTMLElement
  private controlDocumentRoot?: HTMLElement
  private controlDocument?: Document

  constructor(private readonly document: Document, private readonly adapter?: PageAdapter) {}

  observe(onDocumentsObserved?: (documents: Document[]) => void): DomObservationResult {
    if (this.controlDocument !== this.document || this.controlDocumentRoot !== this.document.documentElement) {
      this.controlIds.clear()
      this.controlLabels.clear()
      this.clearActiveControl()
      this.controlDocument = this.document
      this.controlDocumentRoot = this.document.documentElement
    }
    this.unsupportedBoundaries = new WeakMap()
    this.sameOriginFrameHosts = new WeakSet()
    this.frameParents = new WeakMap()
    const contexts = this.collectDocumentContexts()
    const mutationRoots = new Set<Node>()
    for (const context of contexts) {
      mutationRoots.add(context.document)
      for (const element of context.elements) mutationRoots.add(element.getRootNode?.() ?? context.document)
    }
    this.observedMutationRoots = [...mutationRoots]
    onDocumentsObserved?.(contexts.map(({ document }) => document))
    const allElements = contexts.flatMap((context) =>
      context.elements.map((element) => ({ context, documentKey: context.key, element })))
    const candidates = allElements.filter(({ context, element }) => {
      const surfaces = context.activeSurfaceRoots
      if (this.unsupportedBoundaries.has(element)) return this.isVisible(element) && !this.inRuntimeRoot(element)
      if (this.isReachable(element, surfaces) && this.affordancesFor(element, context).length > 0) return true
      if (this.sameOriginFrameHosts.has(element)) return this.isVisible(element) && !this.inRuntimeRoot(element)
      return structuralRoles.has(element.getAttribute('role') ?? '')
        && element.isConnected
        && !this.inRuntimeRoot(element)
        && !element.closest?.('[hidden], [inert], [aria-hidden="true"]')
        && (!surfaces.length || surfaces.some((surface) => this.composedContains(surface, element)))
    })
    const indexByElement = new Map(candidates.map(({ element }, index) => [element, index]))
    this.observed = candidates.map(({ context, documentKey, element }, index) => {
      const snapshot = this.snapshot(index, documentKey, element, context, indexByElement)
      return { element, snapshot, marker: this.markerFor(element, snapshot) }
    })
    this.clearActiveControl(true)
    return { elements: this.observed, pageMarker: this.pageMarkerFor(contexts[0]!) }
  }

  elementAt(index: number): HTMLElement | undefined { return this.observed[index]?.element }

  mutationRoots(): Node[] { return [...this.observedMutationRoots] }
  setActiveControl(index: number | undefined): void {
    const element = index === undefined ? undefined : this.observed[index]?.element
    const previousScope = this.activeControlScope
    const clickedControl = element ? this.controlFor(element) : undefined
    this.clearActiveControl()
    const scope = this.interactionScopeFor(element) ?? previousScope
    const popupTrigger = this.activePopupTrigger(clickedControl?.label, scope)
    this.activeControlId = popupTrigger?.control?.id ?? clickedControl?.id
    this.activeControlScope = popupTrigger?.scope ?? scope
    this.activeControlEvidence = Boolean(popupTrigger)
      || Boolean(element && !this.isReadOnly(element) && this.acceptsText(element) && element.hasAttribute('aria-expanded'))
    if (this.activeControlId) {
      for (const observed of this.observed) {
        if (observed.snapshot.role === 'option' || observed.snapshot.role === 'gridcell') this.existingChoices.add(observed.element)
      }
    }
  }

  clearActiveControl(preserveScope = false): void {
    this.activeControlId = undefined
    if (!preserveScope) this.activeControlScope = undefined
    this.activeControlEvidence = false
    this.existingChoices.clear()
  }

  private interactionScopeFor(element: HTMLElement | undefined): HTMLElement | undefined {
    let current = element
    while (current) {
      const role = current.getAttribute('role')
      if (current.tagName === 'DIALOG' || role === 'dialog' || role === 'alertdialog') return current
      current = this.composedParent(current)
    }
    return undefined
  }

  private activeChoiceSurfaceFor(element: HTMLElement | null): HTMLElement | undefined {
    let current = element ?? undefined
    while (current) {
      const role = current.getAttribute('role')
      if (['listbox', 'menu', 'tree', 'grid'].includes(role ?? '') && this.isVisible(current)) return current
      if (this.isVisible(current) && this.isOverlayPortal(current)) return current
      current = this.composedParent(current)
    }
    return undefined
  }

  private activePopupTrigger(
    expectedLabel?: string,
    preferredScope?: HTMLElement,
  ): { control: PageElement['control'], scope?: HTMLElement } | undefined {
    const active = this.document.activeElement as HTMLElement | null
    if (!active || !this.isVisible(active) || this.isReadOnly(active)
      || !(this.acceptsText(active) || this.isContentEditable(active))) return undefined
    const label = this.accessibleName(active)
    if (!label || expectedLabel && label !== expectedLabel) return undefined
    const readOnlyTriggers = this.collectComposedElements(active.ownerDocument)
      .filter((candidate) => candidate !== active && this.isVisible(candidate) && this.isReadOnly(candidate))
      .filter((candidate) => (this.acceptsText(candidate) || ['textbox', 'searchbox'].includes(candidate.getAttribute('role') ?? '')))
      .filter((candidate) => this.accessibleName(candidate) === label)
    const scopedTriggers = readOnlyTriggers.filter((candidate) => this.interactionScopeFor(candidate) === preferredScope)
    if (scopedTriggers.length !== 1) return undefined
    const control = this.controlFor(scopedTriggers[0]!)
    return control ? { control, scope: this.interactionScopeFor(scopedTriggers[0]!) } : undefined
  }

  elementIndex(target: EventTarget | null): number | undefined {
    if (!target || typeof (target as Node).nodeType !== 'number') return undefined
    let current: Node | null = target as Node
    while (current) {
      const index = this.observed.findIndex(({ element }) => element === current)
      if (index >= 0) return index
      current = current.parentNode ?? ((current as ShadowRoot).host ?? null)
    }
    return undefined
  }

  pageMarker(): string {
    return this.pageMarkerFor(this.documentContext(this.document, 'root'))
  }

  elementMarker(index: number): string | undefined {
    const element = this.elementAt(index)
    if (!element) return undefined
    const document = element.ownerDocument
    const snapshot = this.snapshot(-1, '', element, this.documentContext(document, ''), new Map())
    return this.markerFor(element, snapshot)
  }

  private markerFor(element: HTMLElement, snapshot: DomElementSnapshot): string {
    const connected = element.isConnected && element.ownerDocument.documentElement?.contains(element)
    return `${this.stableId(element)}:${connected ? 'connected' : 'disconnected'}:${JSON.stringify({
      tagName: snapshot.tagName,
      role: snapshot.role,
      accessibleName: snapshot.accessibleName,
      type: snapshot.type,
      state: snapshot.state,
      value: this.markerValue(element),
    })}`
  }

  private pageMarkerFor(context: DocumentContext): string {
    return `${context.document.defaultView?.location.href ?? context.document.location.href}|${context.activeSurfaceRoots.map((surface) => this.stableId(surface)).join(',')}`
  }

  elementIdentity(index: number): string | undefined {
    const element = this.elementAt(index)
    return element ? `dom-${this.stableId(element)}` : undefined
  }

  accessibleName(element: HTMLElement): string | undefined {
    const direct = element.getAttribute('aria-label')
    if (direct) return this.compact(direct)
    const labelledBy = this.idRefs(element, 'aria-labelledby')
    if (labelledBy.length) {
      const root = this.relationRoot(element)
      const text = labelledBy.map((id) => root.getElementById?.(id)?.textContent ?? '').join(' ')
      if (this.compact(text)) return this.compact(text)
    }
    if ('labels' in element && (element as HTMLInputElement).labels?.length) {
      const label = [...(element as HTMLInputElement).labels!].map((item) => item.textContent).join(' ')
      if (this.compact(label)) return this.compact(label)
    }
    const id = element.id
    if (id) {
      const root = this.relationRoot(element)
      const label = root.querySelector?.(`label[for="${CSS.escape(id)}"]`)?.textContent
      if (label && this.compact(label)) return this.compact(label)
    }
    return this.compact(element.getAttribute('name') ?? element.getAttribute('title')
      ?? element.getAttribute('placeholder') ?? element.textContent ?? '') || undefined
  }

  composedContains(ancestor: HTMLElement, descendant: HTMLElement): boolean {
    let current: HTMLElement | undefined = descendant
    while (current) {
      if (current === ancestor) return true
      current = this.composedParent(current)
    }
    return false
  }

  deepShadowHit(candidate: Element, x: number, y: number): Element {
    let hit = candidate
    while (hit && 'shadowRoot' in hit && (hit as HTMLElement).shadowRoot?.mode === 'open') {
      const nested = (hit as HTMLElement).shadowRoot!.elementFromPoint?.(x, y)
      if (!nested || nested === hit) break
      hit = nested
    }
    return hit
  }

  composedParent(element: HTMLElement): HTMLElement | undefined {
    if (element.assignedSlot) return element.assignedSlot
    if (element.parentElement) return element.parentElement
    const root = element.getRootNode?.() as ShadowRoot | Document | undefined
    return root && 'host' in root ? root.host as HTMLElement : undefined
  }

  isVisible(element: HTMLElement): boolean {
    if (!element.isConnected || element.closest?.('[hidden], [inert], [aria-hidden="true"]')) return false
    const style = element.ownerDocument.defaultView?.getComputedStyle?.(element)
    if (style && (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0)) return false
    const rect = element.getBoundingClientRect?.()
    return !rect || rect.width > 0 && rect.height > 0
  }

  private isSurfacePresent(element: HTMLElement): boolean {
    if (!element.isConnected || element.closest?.('[hidden], [inert], [aria-hidden="true"]')) return false
    const style = element.ownerDocument.defaultView?.getComputedStyle?.(element)
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false
    const rect = element.getBoundingClientRect?.()
    return !rect || rect.width > 0 && rect.height > 0
  }

  isDisabled(element: HTMLElement): boolean {
    return element.getAttribute('aria-disabled') === 'true' || Boolean((element as HTMLButtonElement).disabled)
  }

  isReadOnly(element: HTMLElement): boolean {
    return element.getAttribute('aria-readonly') === 'true'
      || ['INPUT', 'TEXTAREA'].includes(element.tagName) && Boolean((element as HTMLInputElement).readOnly)
  }

  isOnActiveSurface(element: HTMLElement): boolean {
    return this.isReachable(element, this.activeSurfaceRoots(element.ownerDocument))
  }

  scrollStateFor(element: HTMLElement): PageElement['scroll'] | undefined {
    const style = element.ownerDocument.defaultView?.getComputedStyle?.(element)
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

  private collectDocumentContexts(): DocumentContext[] {
    const pending: Array<{ document: Document, key: string }> = [{ document: this.document, key: 'root' }]
    const contexts: DocumentContext[] = []
    const seen = new Set<Document>()
    for (let cursor = 0; cursor < pending.length; cursor += 1) {
      const current = pending[cursor]!
      if (seen.has(current.document)) continue
      seen.add(current.document)
      const elements = this.collectComposedElements(current.document)
      for (const element of elements) {
        if (element.tagName !== 'IFRAME') continue
        try {
          const frame = element as HTMLIFrameElement
          const source = frame.getAttribute('src')
          const sourceUrl = source ? new URL(source, current.document.baseURI) : undefined
          const inheritsOrigin = frame.hasAttribute('srcdoc')
            || sourceUrl?.protocol === 'about:' && ['blank', 'srcdoc'].includes(sourceUrl.pathname)
          if (sourceUrl && !inheritsOrigin && sourceUrl.origin !== current.document.location.origin) {
            this.unsupportedBoundaries.set(element, { code: 'CROSS_ORIGIN_FRAME' })
            continue
          }
          const child = frame.contentDocument
          if (child?.documentElement) {
            this.sameOriginFrameHosts.add(frame)
            this.frameParents.set(child, frame)
            pending.push({ document: child, key: `${current.key}/frame-${this.stableId(element)}` })
          }
          else this.unsupportedBoundaries.set(element, { code: 'CROSS_ORIGIN_FRAME' })
        } catch { this.unsupportedBoundaries.set(element, { code: 'CROSS_ORIGIN_FRAME' }) }
      }
      contexts.push(this.documentContext(current.document, current.key, elements))
    }
    return contexts
  }

  private documentContext(document: Document, key: string, elements = this.collectComposedElements(document)): DocumentContext {
    const editableElementsByName = new Map<string, HTMLElement[]>()
    for (const element of elements) {
      if (!(this.acceptsText(element) || this.isContentEditable(element))) continue
      const name = this.accessibleName(element)
      if (!name) continue
      const named = editableElementsByName.get(name) ?? []
      named.push(element)
      editableElementsByName.set(name, named)
    }
    return {
      document,
      key,
      elements,
      activeSurfaceRoots: this.activeSurfaceRoots(document, elements),
      editableElementsByName,
      affordancesByElement: new WeakMap(),
    }
  }

  private collectComposedElements(document: Document): HTMLElement[] {
    const elements: HTMLElement[] = []
    const visited = new Set<HTMLElement>()
    const visit = (element: HTMLElement) => {
      if (visited.has(element)) return
      visited.add(element)
      elements.push(element)
      // A page-injected IIFE cannot observe a pre-existing closed ShadowRoot.
      // Never patch host prototypes or fabricate a boundary the platform did not expose.
      const shadow = element.shadowRoot?.mode === 'open' ? element.shadowRoot : undefined
      if (shadow) {
        for (const child of [...shadow.children] as HTMLElement[]) visit(child)
        return
      }
      if (element.tagName === 'SLOT') {
        const assigned = (element as HTMLSlotElement).assignedElements?.({ flatten: true }) as HTMLElement[]
        if (assigned?.length) {
          for (const child of assigned) visit(child)
          return
        }
      }
      for (const child of [...element.children] as HTMLElement[]) visit(child)
    }
    if (document.documentElement) visit(document.documentElement)
    return elements
  }

  private activeSurfaceRoots(document: Document, elements = this.collectComposedElements(document)): HTMLElement[] {
    const popovers = elements.filter((element) => this.isVisible(element) && this.matches(element, ':popover-open'))
    const nativeModal = elements.filter((element) => element.tagName === 'DIALOG'
      && this.matches(element, ':modal') && this.isVisible(element)).at(-1)
    if (nativeModal) return [nativeModal, ...popovers.filter((popover) => !this.composedContains(nativeModal, popover))]
    const custom = elements.filter((element) => ['dialog', 'alertdialog'].includes(element.getAttribute('role') ?? '')
      && element.getAttribute('aria-modal') === 'true' && this.isVisible(element))
      .map((dialog) => this.blockingRoot(dialog)).filter((root): root is HTMLElement => Boolean(root)).at(-1)
    if (!custom) return []
    const customZ = this.zIndex(custom)
    const portals = elements.filter((element) => !this.composedContains(custom, element)
      && this.isSurfacePresent(element) && this.hitTestContained(element) && this.zIndex(element) > customZ
      && this.isOverlayPortal(element))
      .sort((left, right) => this.zIndex(left) - this.zIndex(right))
    return [custom, ...portals]
  }

  private isOverlayPortal(element: HTMLElement): boolean {
    const role = element.getAttribute('role') ?? ''
    if (['listbox', 'menu', 'tree', 'grid'].includes(role)) return true
    const style = element.ownerDocument.defaultView?.getComputedStyle?.(element)
    if (!style || !['absolute', 'fixed'].includes(style.position)) return false
    return [...element.querySelectorAll<HTMLElement>('*')]
      .some((child) => this.isVisible(child) && (child.getAttribute('role') === 'option'
        || child.ownerDocument.defaultView?.getComputedStyle?.(child).cursor === 'pointer'))
  }

  private isReachable(element: HTMLElement, surfaces: HTMLElement[]): boolean {
    if (this.inRuntimeRoot(element) || !this.isVisible(element)) return false
    return !surfaces.length || surfaces.some((surface) => this.composedContains(surface, element))
  }

  private snapshot(
    index: number,
    documentKey: string,
    element: HTMLElement,
    context: DocumentContext,
    indexByElement: Map<HTMLElement, number>,
  ): DomElementSnapshot {
    const tagName = element.tagName.toLowerCase()
    const input = tagName === 'input' ? element as HTMLInputElement : undefined
    const select = tagName === 'select' ? element as HTMLSelectElement : undefined
    const state = this.stateFor(element)
    const scroll = this.scrollStateFor(element)
    const relation = this.relationFor(element, indexByElement)
    const baseAffordances = this.affordancesFor(element, context)
    const baseName = this.accessibleName(element)
    const baseRole = element.getAttribute('role') ?? tagName
    const control = this.controlFor(element)
    const optionFor = this.optionOwnerFor(element)
    const supplement = this.adapter?.supplement?.(element, {
      role: baseRole,
      affordances: baseAffordances,
      ...(baseName ? { accessibleName: baseName } : {}),
    })
    const affordances = supplement?.affordances ?? baseAffordances
    const accessibleName = supplement?.accessibleName ?? baseName
    return {
      index,
      documentKey,
      tagName,
      role: supplement?.role ?? baseRole,
      ...(accessibleName ? { accessibleName } : {}),
      ...(select ? { value: select.value, choices: [...select.options].map((option) => ({ text: option.text, value: option.value, disabled: option.disabled })) } : {}),
      ...(!select && this.hasValue(element) ? { value: input?.type === 'password' ? '[redacted]' : this.valueFor(element) } : {}),
      ...(state ? { state } : {}),
      ...(input ? { type: input.type } : tagName === 'button' && this.buttonIsSubmit(element as HTMLButtonElement) ? { type: 'submit' } : {}),
      affordances,
      availableActions: [...new Set(affordances.map(({ action }) => action))],
      ...(scroll ? { scroll, scrollOffset: { x: element.scrollLeft, y: element.scrollTop } } : {}),
      ...(relation ? { parentIndex: relation.parentIndex, relation: relation.relation } : {}),
      ...(this.unsupportedBoundaries.get(element) ? { unsupportedBoundary: this.unsupportedBoundaries.get(element) } : {}),
      ...(supplement?.requiresUserAuthorization ? { requiresUserAuthorization: true } : {}),
      ...(control ? { control } : {}),
      ...(optionFor ? { optionFor } : {}),
    }
  }

  private controlFor(element: HTMLElement): PageElement['control'] | undefined {
    const role = element.getAttribute('role')
    const editable = this.hasValue(element) || role === 'combobox' || role === 'textbox'
    if (!editable) return undefined
    const label = this.accessibleName(element)
    if (!label) return undefined
    const parent = this.composedParent(element)
    const ordinal = parent ? [...parent.children].filter((child) => this.hasValue(child as HTMLElement) || ['combobox', 'textbox'].includes(child.getAttribute('role') ?? '')).indexOf(element) : 0
    const key = `${this.documentKeyFor(element)}:${this.slotPath(element)}:${ordinal}`
    let id = this.controlIds.get(key)
    if (!id) { id = `control-${this.controlIds.size + 1}`; this.controlIds.set(key, id) }
    const initialLabel = this.controlLabels.get(key) ?? label
    this.controlLabels.set(key, initialLabel)
    const value = element.tagName === 'INPUT' && (element as HTMLInputElement).type === 'password'
      ? '[redacted]'
      : this.valueFor(element)
    const controlParent = this.composedParent(element)
    const peers = controlParent ? [...controlParent.children].filter((child) => this.hasValue(child as HTMLElement) || ['combobox', 'textbox'].includes(child.getAttribute('role') ?? '')) : []
    const groupId = peers.length >= 2 ? `group-${this.slotPath(controlParent!)}` : undefined
    return { id, label: initialLabel, ...(value ? { value } : {}), ...(groupId ? { groupId } : {}) }
  }

  private optionOwnerFor(element: HTMLElement): string | undefined {
    const role = element.getAttribute('role')
    if (role !== 'option' && role !== 'gridcell') return undefined
    let ancestor = this.composedParent(element)
    while (ancestor) {
      const currentAncestor = ancestor
      const owner = [...currentAncestor.querySelectorAll<HTMLElement>('[role="combobox"],[role="textbox"]')].find((candidate) => {
        const controls = this.idRefs(candidate, 'aria-controls')
        return controls.includes(currentAncestor.id) && this.controlFor(candidate)
      })
      if (owner) return this.controlFor(owner)?.id
      ancestor = this.composedParent(ancestor)
    }
    const parent = this.composedParent(element)
    const siblings = parent ? [...parent.children].filter((child) => (child as HTMLElement).getAttribute('role') === role && this.isVisible(child as HTMLElement)) : []
    const surface = element.closest?.('[role="listbox"],[role="menu"],[role="tree"],[role="grid"]') as HTMLElement | null
    const activeSurface = this.activeChoiceSurfaceFor(this.document.activeElement as HTMLElement | null)
    const activeSurfaceMatches = role !== 'gridcell'
      || Boolean(activeSurface && (activeSurface === surface || surface && this.composedContains(activeSurface, surface)))
    const scopeIsConnected = !this.activeControlScope || this.activeControlScope.isConnected
    if (this.activeControlId && this.activeControlEvidence && scopeIsConnected && activeSurfaceMatches
      && !this.existingChoices.has(element) && this.isVisible(element)
      && siblings.length >= 2 && surface && this.isOverlayPortal(surface)
      && !element.closest?.('[role="dialog"],[role="alertdialog"],[role="tooltip"]')) return this.activeControlId
    return undefined
  }

  private documentKeyFor(element: HTMLElement): string { return element.ownerDocument === this.document ? 'root' : 'frame' }
  private slotPath(element: HTMLElement): string {
    const parts: string[] = []; let current: HTMLElement | undefined = element
    while (current) { const parent = this.composedParent(current); parts.unshift(parent ? String([...parent.children].indexOf(current)) : current.tagName); current = parent }
    return parts.join('.')
  }

  private affordancesFor(element: HTMLElement, context: DocumentContext): Affordance[] {
    const cached = context.affordancesByElement.get(element)
    if (cached !== undefined) return cached
    const affordances = this.computeAffordancesFor(element, context)
    context.affordancesByElement.set(element, affordances)
    return affordances
  }

  private computeAffordancesFor(element: HTMLElement, context: DocumentContext): Affordance[] {
    if (this.unsupportedBoundaries.has(element)
      || !this.isReachable(element, context.activeSurfaceRoots) || this.isDisabled(element)) return []
    const affordances: Affordance[] = []
    const tag = element.tagName.toLowerCase()
    const role = element.getAttribute('role')
    const nativeClickable = tag === 'button' || tag === 'summary'
      || tag === 'label' && !element.querySelector('button,input,select,textarea')
      || tag === 'a' && element.hasAttribute('href')
      || tag === 'input' && (element as HTMLInputElement).type !== 'hidden'
    if (nativeClickable) affordances.push({ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] })
    if (!this.isReadOnly(element) && (this.acceptsText(element) || this.isContentEditable(element))) {
      affordances.push({ action: 'input', source: 'native', evidence: [{ kind: 'native-editable' }] })
    }
    if (tag === 'select') affordances.push({ action: 'select', source: 'native', evidence: [{ kind: 'native-element' }] })
    if (this.isNativeInteractive(element)) affordances.push({ action: 'focus', source: 'native', evidence: [{ kind: 'native-element' }] })
    if (this.scrollStateFor(element)) affordances.push({ action: 'scroll', source: 'native', evidence: [{ kind: 'native-scroll-range' }] })

    const ariaEvidence = [{ kind: 'aria-widget-role' as const }, ...this.hasAriaInteractionState(element) ? [{ kind: 'aria-interaction-state' as const }] : []]
    if (role && clickRoles.has(role)) affordances.push({ action: 'click', source: 'declared', evidence: ariaEvidence })
    if (role && keyRoles.has(role)) affordances.push({ action: 'pressKey', source: 'declared', evidence: ariaEvidence })
    if (role && ['textbox', 'searchbox', 'combobox'].includes(role) && !this.isReadOnly(element)) {
      affordances.push({ action: 'input', source: 'declared', evidence: ariaEvidence })
    }
    if (role && widgetRoles.has(role) && element.tabIndex >= 0) {
      affordances.push({ action: 'focus', source: 'declared', evidence: [{ kind: 'aria-widget-role' }, { kind: 'tab-focusable' }] })
    } else if (element.tabIndex >= 0 && !this.isNativeInteractive(element)) {
      affordances.push({ action: 'focus', source: 'declared', evidence: [{ kind: 'tab-focusable' }] })
    }
    if (typeof element.onclick === 'function' || element.hasAttribute('onclick')) {
      affordances.push({ action: 'click', source: 'declared', evidence: [{ kind: 'onclick-property' }] })
    }

    if (!affordances.some(({ action }) => action === 'click')) {
      const evidence = this.inferredClickEvidence(element)
      if (evidence) affordances.push({ action: 'click', source: 'inferred', evidence })
    }
    if (affordances.length === 1 && affordances[0]?.action === 'click'
      && affordances[0].source === 'inferred' && this.hasUniqueSameNamedEditableDescendant(element, context)) {
      return []
    }
    return affordances
  }

  private hasUniqueSameNamedEditableDescendant(element: HTMLElement, context: DocumentContext): boolean {
    const name = this.accessibleName(element)
    if (!name) return false
    const elementRect = element.getBoundingClientRect()
    const x = elementRect.left + elementRect.width / 2
    const y = elementRect.top + elementRect.height / 2
    const shallowHit = element.ownerDocument.elementFromPoint?.(x, y)
    if (!shallowHit) return false
    const representativeHit = this.deepShadowHit(shallowHit, x, y) as HTMLElement
    const editableDescendants = (context.editableElementsByName.get(name) ?? []).filter((candidate) => candidate !== element
      && this.composedContains(element, candidate)
      && this.isReachable(candidate, context.activeSurfaceRoots)
      && !this.isDisabled(candidate) && !this.isReadOnly(candidate)
      && this.rectsOverlap(elementRect, candidate.getBoundingClientRect()))
    return editableDescendants.length === 1 && this.composedContains(editableDescendants[0]!, representativeHit)
  }

  private rectsOverlap(left: DOMRect, right: DOMRect): boolean {
    return Math.min(left.right, right.right) > Math.max(left.left, right.left)
      && Math.min(left.bottom, right.bottom) > Math.max(left.top, right.top)
  }

  private inferredClickEvidence(element: HTMLElement): Affordance['evidence'] | undefined {
    const name = this.accessibleName(element)
    const parent = this.composedParent(element)
    const repeated = Boolean(parent && this.hasRepeatedSibling(element))
    const pointer = element.ownerDocument.defaultView?.getComputedStyle?.(element).cursor === 'pointer'
    const localBoundary = this.hasLocalBoundary(element)
    if (!name || name.length > 160 || !this.hasLocalRect(element)
      || !(localBoundary || repeated || pointer) || !this.hitTestContained(element)) return undefined
    if (parent && this.hasDirectClickContract(parent)) return undefined
    const independentDescendants = [...element.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,[role],[tabindex],[onclick]')]
      .filter((candidate) => candidate !== element && this.isVisible(candidate) && this.hasDirectClickContract(candidate))
    if (independentDescendants.length > 0) return undefined
    const evidence: Affordance['evidence'] = [{ kind: 'active-surface' }, { kind: 'hit-test-contained' }]
    if (localBoundary) evidence.push({ kind: 'named-local-boundary' })
    if (repeated) evidence.push({ kind: 'repeated-sibling-group' })
    if (pointer) evidence.push({ kind: 'pointer-cursor' })
    return evidence
  }

  private hasLocalRect(element: HTMLElement): boolean {
    const rect = element.getBoundingClientRect()
    const view = element.ownerDocument.defaultView
    if (rect.width < 2 || rect.height < 2) return false
    if (view && rect.width * rect.height >= view.innerWidth * view.innerHeight * 0.8) return false
    return true
  }

  private hasLocalBoundary(element: HTMLElement): boolean {
    if (!this.hasLocalRect(element)) return false
    const view = element.ownerDocument.defaultView
    const style = view?.getComputedStyle?.(element)
    if (!style) return false
    return ['Top', 'Right', 'Bottom', 'Left'].some((side) => Number.parseFloat(style[`border${side}Width` as keyof CSSStyleDeclaration] as string) > 0)
      || style.backgroundImage !== 'none'
      || !['rgba(0, 0, 0, 0)', 'transparent'].includes(style.backgroundColor)
      || Number.parseFloat(style.borderRadius) > 0
  }

  private hitTestContained(element: HTMLElement): boolean {
    const { left, top, width, height } = element.getBoundingClientRect()
    const hit = element.ownerDocument.elementFromPoint?.(left + width / 2, top + height / 2)
    return Boolean(hit && this.composedContains(element, hit as HTMLElement))
  }

  private blockingRoot(dialog: HTMLElement): HTMLElement | undefined {
    const view = dialog.ownerDocument.defaultView
    if (!view) return undefined
    const parent = this.composedParent(dialog)
    const blockingSibling = parent && [...parent.children].some((candidate) => {
      const sibling = candidate as HTMLElement
      return sibling !== dialog && this.isVisible(sibling) && this.coversViewportWithHits(sibling, view)
    })
    if (blockingSibling && this.hitTestContained(dialog)) return dialog
    let root: HTMLElement | undefined = dialog
    while (root) {
      if (this.coversViewportWithHits(root, view)) return root
      root = this.composedParent(root)
    }
    return undefined
  }

  private coversViewportWithHits(element: HTMLElement, view: Window): boolean {
    const rect = element.getBoundingClientRect()
    if (rect.width * rect.height < view.innerWidth * view.innerHeight * 0.8) return false
    const points = [[2, 2], [view.innerWidth - 2, 2], [2, view.innerHeight - 2], [view.innerWidth - 2, view.innerHeight - 2]] as const
    return points.filter(([x, y]) => {
      const hit = element.ownerDocument.elementFromPoint?.(x, y)
      return Boolean(hit && this.composedContains(element, hit as HTMLElement))
    }).length >= 3
  }

  private zIndex(element: HTMLElement): number {
    const value = element.ownerDocument.defaultView?.getComputedStyle?.(element).zIndex
    const parsed = Number.parseInt(value ?? '', 10)
    return Number.isFinite(parsed) ? parsed : 0
  }

  private matches(element: HTMLElement, selector: string): boolean {
    try { return Boolean(element.matches?.(selector)) } catch { return false }
  }

  private hasRepeatedSibling(element: HTMLElement): boolean {
    const parent = this.composedParent(element)
    if (!parent) return false
    const role = element.getAttribute('role')
    const structure = this.directChildStructure(element)
    const text = this.compact(element.textContent ?? '')
    if (!text) return false
    const rect = element.getBoundingClientRect()
    return [...parent.children].some((candidate) => {
      const sibling = candidate as HTMLElement
      const siblingText = this.compact(sibling.textContent ?? '')
      if (sibling === element || sibling.tagName !== element.tagName
        || sibling.getAttribute('role') !== role || !this.isVisible(sibling)
        || !siblingText || siblingText === text || this.directChildStructure(sibling) !== structure) return false
      const candidateRect = sibling.getBoundingClientRect()
      return this.similarLength(rect.width, candidateRect.width) && this.similarLength(rect.height, candidateRect.height)
    })
  }

  private directChildStructure(element: HTMLElement): string {
    return [...element.children].map((child) => `${child.tagName}:${child.getAttribute('role') ?? ''}`).join('|')
  }

  private similarLength(left: number, right: number): boolean {
    if (left < 2 || right < 2) return false
    return Math.max(left, right) / Math.min(left, right) <= 2
  }

  private hasDirectClickContract(element: HTMLElement): boolean {
    const tag = element.tagName.toLowerCase()
    const role = element.getAttribute('role')
    return tag === 'button' || tag === 'summary' || tag === 'a' && element.hasAttribute('href')
      || tag === 'input' && (element as HTMLInputElement).type !== 'hidden'
      || Boolean(role && clickRoles.has(role)) || typeof element.onclick === 'function' || element.hasAttribute('onclick')
  }

  private relationFor(element: HTMLElement, indexByElement: Map<HTMLElement, number>): { parentIndex: number, relation: NonNullable<PageElement['relation']> } | undefined {
    if (element.id) {
      for (const [owner, parentIndex] of indexByElement) {
        if (this.relationRoot(owner) !== this.relationRoot(element)) continue
        for (const [attribute, relation] of [
          ['aria-owns', 'owns'], ['aria-controls', 'controls'], ['aria-labelledby', 'labelled-by'],
        ] as const) {
          if (this.idRefs(owner, attribute).includes(element.id)) return { parentIndex, relation }
        }
      }
    }
    let parent = this.composedParent(element)
    while (parent) {
      const parentIndex = indexByElement.get(parent)
      if (parentIndex !== undefined) return { parentIndex, relation: 'contains' }
      parent = this.composedParent(parent)
    }
    const frame = this.frameParents.get(element.ownerDocument)
    const frameIndex = frame ? indexByElement.get(frame) : undefined
    if (frameIndex !== undefined) return { parentIndex: frameIndex, relation: 'frame' }
    return undefined
  }

  private relationRoot(element: HTMLElement): Document | ShadowRoot {
    return element.getRootNode?.() as Document | ShadowRoot ?? element.ownerDocument
  }

  private idRefs(element: HTMLElement, attribute: string): string[] {
    return (element.getAttribute(attribute) ?? '').trim().split(/\s+/).filter(Boolean)
  }

  private stateFor(element: HTMLElement): PageElement['state'] | undefined {
    const tag = element.tagName.toLowerCase()
    const input = tag === 'input' ? element as HTMLInputElement : undefined
    const state: NonNullable<PageElement['state']> = {}
    if (['button', 'input', 'textarea', 'select', 'option'].includes(tag) || element.hasAttribute('aria-disabled')) state.disabled = this.isDisabled(element)
    if (['input', 'textarea'].includes(tag) || element.hasAttribute('aria-readonly')) state.readOnly = this.isReadOnly(element)
    if (input?.type === 'checkbox' || input?.type === 'radio' || element.hasAttribute('aria-checked')) state.checked = input?.checked ?? element.getAttribute('aria-checked') === 'true'
    if (tag === 'option' || element.hasAttribute('aria-selected')) state.selected = (element as HTMLOptionElement).selected ?? element.getAttribute('aria-selected') === 'true'
    if (element.hasAttribute('aria-expanded')) state.expanded = element.getAttribute('aria-expanded') === 'true'
    if (element.hasAttribute('aria-activedescendant')) state.activeDescendant = element.getAttribute('aria-activedescendant') ?? undefined
    if (['input', 'textarea', 'select'].includes(tag) || element.hasAttribute('aria-required')) state.required = Boolean((element as HTMLInputElement | HTMLSelectElement).required) || element.getAttribute('aria-required') === 'true'
    return Object.keys(state).length ? state : undefined
  }

  private hasAriaInteractionState(element: HTMLElement): boolean {
    return ['aria-selected', 'aria-checked', 'aria-expanded', 'aria-disabled', 'aria-controls', 'aria-activedescendant']
      .some((attribute) => element.hasAttribute(attribute))
  }

  private isNativeInteractive(element: HTMLElement): boolean {
    const tag = element.tagName.toLowerCase()
    if (tag === 'input') return (element as HTMLInputElement).type !== 'hidden'
    return ['a', 'area', 'button', 'textarea', 'select'].includes(tag) || this.isContentEditable(element)
  }

  private buttonIsSubmit(element: HTMLButtonElement): boolean {
    return element.type === 'submit' && Boolean(element.form || element.closest('form'))
  }

  private acceptsText(element: HTMLElement): boolean {
    if (element.tagName === 'TEXTAREA') return true
    if (element.tagName !== 'INPUT') return false
    return !['button', 'checkbox', 'radio', 'file', 'hidden', 'image', 'reset', 'submit'].includes((element as HTMLInputElement).type)
  }

  private isContentEditable(element: HTMLElement): boolean {
    return element.isContentEditable || element.getAttribute('contenteditable') === 'true'
  }

  private hasValue(element: HTMLElement): boolean { return this.acceptsText(element) || this.isContentEditable(element) }
  private valueFor(element: HTMLElement): string {
    if (this.isContentEditable(element)) return element.textContent ?? ''
    const value = (element as HTMLInputElement | HTMLTextAreaElement).value
    if (value || element.getAttribute('role') !== 'combobox') return value
    const ariaValue = element.getAttribute('aria-valuetext')
    if (ariaValue) return ariaValue
    let ancestor: HTMLElement | null = element
    for (let depth = 0; ancestor && depth < 3; depth += 1, ancestor = ancestor.parentElement) {
      const title = this.compact(ancestor.getAttribute('title') ?? '')
      if (title) return title
      const rendered = [...ancestor.children]
        .filter((child): child is HTMLElement => child instanceof HTMLElement && !child.contains(element) && this.isVisible(child))
        .map((child) => this.compact(child.textContent ?? ''))
        .find(Boolean)
      if (rendered) return rendered
    }
    return value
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

  private inRuntimeRoot(element: HTMLElement): boolean {
    let current: HTMLElement | undefined = element
    while (current) {
      if (current.hasAttribute?.('data-maycur-ai-runtime')) return true
      current = this.composedParent(current)
    }
    return false
  }

  private stableId(element: HTMLElement): number {
    const existing = this.stableIds.get(element)
    if (existing !== undefined) return existing
    const id = ++this.nextStableId
    this.stableIds.set(element, id)
    return id
  }

  private compact(value: string): string { return value.trim().replace(/\s+/g, ' ') }
}
