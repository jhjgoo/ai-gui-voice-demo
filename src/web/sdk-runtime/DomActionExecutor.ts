import type { ExecutionEvidence, PageActionExecution, PageActionFailureCode } from '../../shared/page-protocol.js'
import { DomObservation } from './DomObservation.js'

export type DomExecutorResult = {
  success: boolean
  status?: 'rejected' | 'blocked' | 'unsupported'
  message: string
  failure?: { code: PageActionFailureCode }
  evidence: ExecutionEvidence[]
  dispatch?: 'sent' | 'not-sent'
  effect?: 'satisfied' | 'not-observed' | 'not-applicable'
  execution?: PageActionExecution
}

type Direction = 'up' | 'down' | 'left' | 'right'
type Key = 'Enter' | 'Space' | 'Escape' | 'Tab' | 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'
export type AiActionWindow = <T>(fn: () => T) => T

export class DomActionExecutor {
  constructor(
    private readonly document: Document,
    private readonly observation: DomObservation,
    private readonly withAiAction: AiActionWindow = (fn) => fn(),
  ) {}

  async click(index: number): Promise<DomExecutorResult> {
    const prepared = await this.prepare(index, 'click')
    if ('result' in prepared) {
      if (prepared.result.failure?.code !== 'ELEMENT_NOT_INTERACTABLE') return prepared.result
      const fallback = await this.prepare(index, 'click')
      if ('result' in fallback) return fallback.result
      return this.tagged('fallback', 2, this.dispatchFallbackClick(fallback))
    }
    return this.tagged('primary', 1, this.dispatchPrimaryClick(prepared))
  }

  private dispatchPrimaryClick(prepared: { element: HTMLElement, hit?: Element, evidence: ExecutionEvidence[] }): DomExecutorResult {
    return this.withAiAction(() => {
      const hit = prepared.hit!
      const view = prepared.element.ownerDocument.defaultView
      const mouseEvent = (type: string) => new (view?.MouseEvent ?? MouseEvent)(type, { bubbles: true, cancelable: true, view })
      const pointerEvent = (type: string) => view?.PointerEvent
        ? new view.PointerEvent(type, { bubbles: true, cancelable: true, view })
        : mouseEvent(type)
      if (!hit.dispatchEvent(pointerEvent('pointerdown'))) {
        return this.dispatchedUnconfirmed('Pointer input was dispatched but its effect was not confirmed', [
          ...prepared.evidence, { kind: 'hit-test-contained' },
        ])
      }
      for (const event of [mouseEvent('mousedown'), pointerEvent('pointerup'), mouseEvent('mouseup')]) hit.dispatchEvent(event)
      prepared.element.focus({ preventScroll: true })
      if ('click' in hit && typeof hit.click === 'function') hit.click()
      else {
        hit.dispatchEvent(mouseEvent('click'))
        return this.dispatchedUnconfirmed('Click was dispatched but its effect was not confirmed', [
          ...prepared.evidence, { kind: 'hit-test-contained' },
        ])
      }
      return this.succeeded([...prepared.evidence, { kind: 'hit-test-contained' }, { kind: 'event-dispatched' }])
    })
  }

  private dispatchFallbackClick(prepared: { element: HTMLElement, hit?: Element, evidence: ExecutionEvidence[] }): DomExecutorResult {
    return this.withAiAction(() => {
      const hit = prepared.hit!
      const view = prepared.element.ownerDocument.defaultView
      const mouseEvent = (type: string) => new (view?.MouseEvent ?? MouseEvent)(type, { bubbles: true, cancelable: true, view })
      const pointerEvent = (type: string) => view?.PointerEvent
        ? new view.PointerEvent(type, { bubbles: true, cancelable: true, view })
        : mouseEvent(type)
      const events = [
        pointerEvent('pointerover'), pointerEvent('pointerenter'), pointerEvent('pointerdown'), mouseEvent('mousedown'),
        pointerEvent('pointerup'), mouseEvent('mouseup'), mouseEvent('click'),
      ]
      events.forEach((event) => hit.dispatchEvent(event))
      prepared.element.focus({ preventScroll: true })
      return this.succeeded([...prepared.evidence, { kind: 'hit-test-contained' }, { kind: 'event-dispatched' }])
    })
  }

  async input(index: number, value: string): Promise<DomExecutorResult> {
    const prepared = await this.prepare(index, 'input')
    if ('result' in prepared) return prepared.result
    const element = prepared.element
    if (this.observation.isReadOnly(element)) return this.rejected('Element is read only', 'ELEMENT_READ_ONLY')
    if (!this.acceptsText(element) && !this.isContentEditable(element)) {
      return this.rejected('Element does not accept text', 'ELEMENT_TYPE_MISMATCH')
    }
    return this.withAiAction(() => {
      element.focus({ preventScroll: true })
      const view = element.ownerDocument.defaultView
      const InputEventType = view?.InputEvent
      const beforeInput = InputEventType
        ? new InputEventType('beforeinput', { bubbles: true, cancelable: true, data: value, inputType: 'insertText' })
        : new Event('beforeinput', { bubbles: true, cancelable: true })
      if (!element.dispatchEvent(beforeInput)) {
        return this.dispatchedUnconfirmed('Input was dispatched but its effect was not confirmed')
      }
      const apply = (): boolean => {
        if (this.isContentEditable(element)) element.textContent = value
        else this.setNativeValue(element as HTMLInputElement | HTMLTextAreaElement, value)
        return this.isContentEditable(element) ? element.textContent === value
          : (element as HTMLInputElement | HTMLTextAreaElement).value === value
      }
      if (!apply()) {
        return this.rejected('Input value was not applied', 'VALUE_NOT_APPLIED')
      }
      element.dispatchEvent(new Event('input', { bubbles: true }))
      element.dispatchEvent(new Event('change', { bubbles: true }))
      element.blur()
      return this.tagged('primary', 1,
        this.succeeded([...prepared.evidence, { kind: 'element-editable' }, { kind: 'event-dispatched' }, { kind: 'value-applied' }]))
    })
  }

  async select(index: number, value: string): Promise<DomExecutorResult> {
    const prepared = await this.prepare(index, 'select')
    if ('result' in prepared) return prepared.result
    if (prepared.element.tagName !== 'SELECT') return this.rejected('Element is not a native select', 'ELEMENT_TYPE_MISMATCH')
    const select = prepared.element as HTMLSelectElement
    const option = [...select.options].find((candidate) => candidate.value === value)
      ?? [...select.options].find((candidate) => candidate.text === value)
    if (!option || option.disabled) return this.rejected('Option is not available', 'OPTION_NOT_AVAILABLE')
    return this.withAiAction(() => {
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(select), 'selectedIndex')?.set
      if (setter) setter.call(select, [...select.options].indexOf(option))
      else select.selectedIndex = [...select.options].indexOf(option)
      select.dispatchEvent(new Event('input', { bubbles: true }))
      select.dispatchEvent(new Event('change', { bubbles: true }))
      return select.selectedOptions[0] === option
        ? this.succeeded([...prepared.evidence, { kind: 'event-dispatched' }, { kind: 'selection-applied' }])
        : this.dispatchedUnconfirmed('Selection was dispatched but readback did not match', prepared.evidence)
    })
  }

  async scroll(index: number | undefined, direction: Direction, amount: number): Promise<DomExecutorResult> {
    if (index === undefined) {
      const view = this.document.defaultView
      if (!view) return this.unsupported('Page is not available', 'DOCUMENT_UNAVAILABLE')
      const before = { x: view.scrollX, y: view.scrollY }
      const delta = ['down', 'right'].includes(direction) ? amount : -amount
      this.withAiAction(() => {
        if (direction === 'up' || direction === 'down') view.scrollBy({ top: delta })
        else view.scrollBy({ left: delta })
      })
      await this.nextFrame(view)
      return before.x !== view.scrollX || before.y !== view.scrollY
        ? this.succeeded([{ kind: 'event-dispatched' }, { kind: 'scroll-moved' }])
        : this.rejected('Scroll position did not change', 'SCROLL_NOT_MOVED')
    }
    const prepared = await this.prepare(index, 'scroll')
    if ('result' in prepared) return prepared.result
    const primary = await this.scrollElement(prepared.element, direction, amount, prepared.evidence)
    if (primary.success) return this.tagged('primary', 1, primary)
    const fallbackTarget = this.nearestScrollableAncestor(prepared.element, direction)
    if (!fallbackTarget) return primary
    return this.tagged('fallback', 2, await this.scrollElement(fallbackTarget, direction, amount, prepared.evidence))
  }

  async focus(index: number): Promise<DomExecutorResult> {
    const prepared = await this.prepare(index, 'focus')
    if ('result' in prepared) return prepared.result
    return this.withAiAction(() => {
      prepared.element.focus({ preventScroll: true })
      return this.deepActiveElement(prepared.element.ownerDocument) === prepared.element
        ? this.succeeded([...prepared.evidence, { kind: 'focus-applied' }])
        : this.dispatchedUnconfirmed('Focus was dispatched but its effect was not confirmed', prepared.evidence)
    })
  }

  async pressKey(index: number | undefined, key: Key): Promise<DomExecutorResult> {
    const prepared = index === undefined ? this.prepareActiveKeyTarget() : await this.prepare(index, 'pressKey')
    if ('result' in prepared) return prepared.result
    const target = prepared.element
    return this.withAiAction(() => {
      target.focus?.({ preventScroll: true })
      const view = target.ownerDocument.defaultView
      const eventKey = key === 'Space' ? ' ' : key
      const KeyboardEventType = view?.KeyboardEvent ?? KeyboardEvent
      const init: KeyboardEventInit = { key: eventKey, code: key === 'Space' ? 'Space' : key, bubbles: true, cancelable: true }
      const down = target.dispatchEvent(new KeyboardEventType('keydown', init))
      const up = target.dispatchEvent(new KeyboardEventType('keyup', init))
      if (!down || !up) {
        return this.dispatchedUnconfirmed('Keyboard input was dispatched but its effect was not confirmed', prepared.evidence)
      }
      return this.succeeded([...prepared.evidence, { kind: 'event-dispatched' }])
    })
  }

  private prepareActiveKeyTarget(): { element: HTMLElement, evidence: ExecutionEvidence[] } | { result: DomExecutorResult } {
    const element = this.deepActiveElement(this.document)
    if (!element || !element.isConnected) return { result: this.rejected('No attached key target is available', 'ELEMENT_NOT_ATTACHED') }
    if (!this.observation.isVisible(element)) return { result: this.rejected('Key target is not visible', 'ELEMENT_NOT_VISIBLE') }
    if (this.observation.isDisabled(element)) return { result: this.rejected('Key target is disabled', 'ELEMENT_DISABLED') }
    if (!this.observation.isOnActiveSurface(element) || !this.hitTarget(element)) {
      return { result: this.rejected('Key target is not on the active page surface', 'ELEMENT_NOT_INTERACTABLE') }
    }
    return {
      element,
      evidence: [
        { kind: 'element-attached' }, { kind: 'element-visible' }, { kind: 'element-enabled' },
        { kind: 'hit-test-contained' },
      ],
    }
  }

  private async prepare(index: number, action: 'click' | 'input' | 'select' | 'scroll' | 'focus' | 'pressKey'):
    Promise<{ element: HTMLElement, hit?: Element, evidence: ExecutionEvidence[] } | { result: DomExecutorResult }> {
    const element = this.observation.elementAt(index)
    if (!element || !element.isConnected) return { result: this.rejected('Element is not attached', 'ELEMENT_NOT_ATTACHED') }
    if (!this.observation.isVisible(element)) return { result: this.rejected('Element is not visible', 'ELEMENT_NOT_VISIBLE') }
    if (!await this.waitForStable(element)) {
      return { result: { ...this.rejected('Element did not become stable', 'ELEMENT_NOT_STABLE'), status: 'blocked' } }
    }
    if (this.observation.isDisabled(element)) return { result: this.rejected('Element is disabled', 'ELEMENT_DISABLED') }
    if (action === 'input' && this.observation.isReadOnly(element)) return { result: this.rejected('Element is read only', 'ELEMENT_READ_ONLY') }
    element.scrollIntoView?.({ block: 'center', inline: 'nearest' })
    if (!this.observation.isVisible(element) || !this.observation.isOnActiveSurface(element)) {
      return { result: this.rejected('Element is no longer on the active page surface', 'ELEMENT_NOT_INTERACTABLE') }
    }
    const hit = action === 'scroll' ? undefined : this.hitTarget(element)
    if (action !== 'scroll' && !hit) {
      return { result: this.rejected('Element is covered by another page element', 'ELEMENT_NOT_INTERACTABLE') }
    }
    return {
      element,
      ...(hit ? { hit } : {}),
      evidence: [
        { kind: 'handle-current' }, { kind: 'element-attached' }, { kind: 'element-visible' },
        { kind: 'element-stable' }, { kind: 'element-enabled' }, { kind: 'scrolled-into-view' },
        ...(hit ? [{ kind: 'hit-test-contained' as const }] : []),
      ],
    }
  }

  private async waitForStable(element: HTMLElement): Promise<boolean> {
    const view = element.ownerDocument.defaultView
    if (!view?.requestAnimationFrame) return true
    const deadline = view.performance.now() + 300
    let previous = element.getBoundingClientRect()
    while (view.performance.now() < deadline) {
      await this.nextFrame(view)
      const current = element.getBoundingClientRect()
      if (this.rectDifference(previous, current) <= 1) return true
      previous = current
    }
    return false
  }

  private rectDifference(left: DOMRect, right: DOMRect): number {
    return Math.max(
      Math.abs(left.x - right.x), Math.abs(left.y - right.y),
      Math.abs(left.width - right.width), Math.abs(left.height - right.height),
    )
  }

  private hitTarget(element: HTMLElement): Element | undefined {
    const { left, top, width, height } = element.getBoundingClientRect()
    const points = [
      [0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75],
    ] as const
    for (const [x, y] of points) {
      const hit = this.deepElementFromPoint(element.ownerDocument, left + width * x, top + height * y)
      if (hit && this.observation.composedContains(element, hit as HTMLElement)) return hit
    }
    return undefined
  }

  private deepElementFromPoint(document: Document, x: number, y: number): Element | null | undefined {
    const primary = document.elementFromPoint?.(x, y)
    if (!primary) return primary
    const primaryHit = this.observation.deepShadowHit(primary, x, y)
    if (!this.isRuntimeOwned(primaryHit)) return primaryHit
    for (const candidate of document.elementsFromPoint?.(x, y) ?? []) {
      const hit = this.observation.deepShadowHit(candidate, x, y)
      if (!this.isRuntimeOwned(hit)) return hit
    }
    return undefined
  }

  private isRuntimeOwned(element: Element): boolean {
    let current: Element | null = element
    while (current) {
      const root = current.getRootNode?.()
      if (!root || !('host' in root)) return false
      const shadow = root as ShadowRoot
      const host = shadow.host as HTMLElement
      if (shadow.mode === 'open' && host.shadowRoot === shadow && host.hasAttribute('data-maycur-ai-runtime')) return true
      current = host
    }
    return false
  }

  private deepActiveElement(document: Document): HTMLElement | undefined {
    let active = document.activeElement as HTMLElement | null
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement as HTMLElement
    return active ?? undefined
  }

  private acceptsText(element: HTMLElement): boolean {
    if (element.tagName === 'TEXTAREA') return true
    if (element.tagName !== 'INPUT') return false
    return !['button', 'checkbox', 'radio', 'file', 'hidden', 'image', 'reset', 'submit'].includes((element as HTMLInputElement).type)
  }

  private isContentEditable(element: HTMLElement): boolean {
    return element.isContentEditable || element.getAttribute('contenteditable') === 'true'
  }

  private setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set
    if (setter) setter.call(element, value)
    else element.value = value
  }

  private async scrollElement(element: HTMLElement, direction: Direction, amount: number, evidence: ExecutionEvidence[]): Promise<DomExecutorResult> {
    if (!this.observation.scrollStateFor(element)) return this.rejected('Element is not scrollable', 'SCROLL_NOT_MOVED')
    const before = { top: element.scrollTop, left: element.scrollLeft }
    const delta = ['down', 'right'].includes(direction) ? amount : -amount
    this.withAiAction(() => {
      if (direction === 'up' || direction === 'down') element.scrollBy({ top: delta })
      else element.scrollBy({ left: delta })
    })
    await this.nextFrame(element.ownerDocument.defaultView)
    return element.scrollTop !== before.top || element.scrollLeft !== before.left
      ? this.succeeded([...evidence, { kind: 'event-dispatched' }, { kind: 'scroll-moved' }])
      : this.rejected('Scroll position did not change', 'SCROLL_NOT_MOVED')
  }

  private nearestScrollableAncestor(element: HTMLElement, direction: Direction): HTMLElement | undefined {
    for (let current = element.parentElement; current; current = current.parentElement) {
      if (!this.observation.scrollStateFor(current)) continue
      const remaining = direction === 'down' ? current.scrollTop < current.scrollHeight - current.clientHeight
        : direction === 'up' ? current.scrollTop > 0
        : direction === 'right' ? current.scrollLeft < current.scrollWidth - current.clientWidth
        : current.scrollLeft > 0
      if (remaining) return current
    }
    return undefined
  }

  private tagged(strategy: PageActionExecution['strategy'], attempts: 1 | 2, result: DomExecutorResult): DomExecutorResult {
    return { ...result, execution: { strategy, attempts } }
  }

  private nextFrame(view: Window | null): Promise<void> {
    return new Promise((resolve) => view?.requestAnimationFrame ? view.requestAnimationFrame(() => resolve()) : queueMicrotask(resolve))
  }

  private succeeded(evidence: ExecutionEvidence[]): DomExecutorResult {
    return { success: true, message: 'Action completed', evidence, dispatch: 'sent' }
  }

  private dispatchedUnconfirmed(message: string, evidence: ExecutionEvidence[] = []): DomExecutorResult {
    return {
      success: false,
      message,
      dispatch: 'sent',
      effect: 'not-observed',
      evidence: [...evidence, { kind: 'event-dispatched' }, { kind: 'effect-not-observed' }],
    }
  }

  private rejected(message: string, code: PageActionFailureCode): DomExecutorResult {
    return { success: false, status: 'rejected', message, failure: { code }, evidence: [{ kind: 'preflight-rejected' }] }
  }

  private unsupported(message: string, code: PageActionFailureCode): DomExecutorResult {
    return { success: false, status: 'unsupported', message, failure: { code }, evidence: [{ kind: 'unsupported-boundary' }] }
  }
}
