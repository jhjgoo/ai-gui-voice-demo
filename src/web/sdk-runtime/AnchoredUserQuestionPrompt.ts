import type { RuntimeMessage } from '../../shared/runtime-protocol.js'
import type { ElementHandle } from '../../shared/page-protocol.js'
import type { HighlightResult } from './PageRuntime.js'
import { calculateQuestionPlacement, type LayoutRect } from './QuestionAnchorLayout.js'

export type UserQuestionRequest = Extract<RuntimeMessage, { type: 'user.question' }>
export type UserQuestionAnswer = {
  value: string
  source: 'option' | 'free_text' | 'skip'
  optionId?: string
}

export type QuestionOptionView = NonNullable<UserQuestionRequest['options'][number]>

export type QuestionOptionsView = {
  primary: QuestionOptionView
  secondary: QuestionOptionView[]
  collapsed: boolean
  toggleLabel: string | undefined
}

export const organizeQuestionOptions = (options: QuestionOptionView[]): QuestionOptionsView => {
  const recommendedIndex = options.findIndex((option) => option.recommended)
  const primaryIndex = recommendedIndex >= 0 ? recommendedIndex : 0
  const primary = options[primaryIndex]
  if (!primary) throw new Error('A user question requires at least one choice or free text')
  const secondary = options.filter((_, index) => index !== primaryIndex)
  const collapsed = secondary.length > 2
  return {
    primary,
    secondary,
    collapsed,
    toggleLabel: collapsed ? `查看其他 ${secondary.length} 个选项` : undefined,
  }
}

type AnchoredUserQuestionPromptOptions = {
  document: Document
  shadowRoot: ShadowRoot
  resolveTarget: (
    target: ElementHandle | undefined,
    options: { scrollIntoView?: boolean },
  ) => HighlightResult | Promise<HighlightResult | undefined> | undefined
  getReservedRects: () => LayoutRect[]
}

/** An independently mounted question layer; the workbench remains status and history only. */
export class AnchoredUserQuestionPrompt {
  private readonly document: Document
  private readonly shadowRoot: ShadowRoot
  private readonly resolveTarget: AnchoredUserQuestionPromptOptions['resolveTarget']
  private readonly getReservedRects: () => LayoutRect[]
  private readonly style: HTMLStyleElement
  private readonly layer: HTMLElement
  private readonly titleId = 'maycur-ai-question-title'
  private targetHighlight: HTMLElement | undefined
  private targetRect: LayoutRect | undefined
  private mutationObserver: MutationObserver | undefined
  private request: UserQuestionRequest | undefined
  private answered = false
  private destroyed = false
  private refreshing = false
  private pendingFrame: number | undefined
  private repositionPending = false

  /** Keep host modal focus traps from treating this shadow-DOM prompt as an outside click. */
  private readonly handlePromptFocus = (event: FocusEvent): void => {
    if (event.composedPath().includes(this.layer)) event.stopImmediatePropagation()
  }

  constructor(options: AnchoredUserQuestionPromptOptions) {
    this.document = options.document
    this.shadowRoot = options.shadowRoot
    this.resolveTarget = options.resolveTarget
    this.getReservedRects = options.getReservedRects
    this.style = this.document.createElement('style')
    this.style.textContent = `
      .maycur-ai-question-layer{box-sizing:border-box;position:fixed;width:360px;max-width:calc(100vw - 20px);max-height:calc(100vh - 32px);overflow-y:auto;pointer-events:auto;z-index:2147483646;background:rgba(255,255,255,.98);border:1px solid #dfe5f2;border-radius:14px;box-shadow:0 14px 44px rgba(39,51,99,.18);padding:14px;color:#25324a;font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;}
      .maycur-ai-question-kicker{display:block;margin-bottom:4px;color:#68758c;font-size:12px;font-weight:600;}
      .maycur-ai-question-title{display:block;margin:0 0 10px;font-size:14px;line-height:1.45;font-weight:600;}
      .maycur-ai-question-option{display:block;width:100%;margin:0 0 6px;padding:9px 11px;border:1px solid #d9e0ee;border-radius:10px;background:#fff;color:#25324a;text-align:left;cursor:pointer;}
      .maycur-ai-question-option:hover:enabled{border-color:#a9b6ef;background:#f7f8ff;}
      .maycur-ai-question-option[data-primary="true"]{border-color:#7d89e9;background:linear-gradient(180deg,#f7f8ff,#fff);}
      .maycur-ai-question-option-label{display:block;font-size:13px;font-weight:600;line-height:1.35;}
      .maycur-ai-question-option-description{display:block;margin-top:3px;color:#68758c;font-size:12px;font-weight:400;line-height:1.4;}
      .maycur-ai-question-toggle{width:100%;margin:2px 0 8px;border:0;background:transparent;color:#5362e5;font-weight:700;text-align:left;cursor:pointer;}
      .maycur-ai-question-more{margin:0 0 8px;}
      .maycur-ai-question-free{display:block;margin:2px 0 8px;border:0;background:transparent;color:#5362e5;font-weight:700;text-align:left;cursor:pointer;}
      .maycur-ai-question-form:not([hidden]){display:grid;gap:7px;margin-bottom:8px;}
      .maycur-ai-question-input{box-sizing:border-box;width:100%;border:1px solid #d9e0ee;border-radius:9px;padding:9px 10px;color:#25324a;font:13px/1.5 inherit;}
      .maycur-ai-question-send{border:0;border-radius:9px;background:linear-gradient(135deg,#5362e5,#6658ed);color:#fff;font-weight:700;padding:9px 12px;cursor:pointer;}
      .maycur-ai-question-receipt{display:none;margin:0;padding-top:2px;color:#2a7d63;font-size:12px;font-weight:600;}
      .maycur-ai-question-receipt[data-visible="true"]{display:block;}
      button:focus-visible,textarea:focus-visible{outline:3px solid #5362e5;outline-offset:2px;}
    `
    this.layer = this.document.createElement('aside')
    this.layer.dataset.maycurAiQuestionLayer = 'true'
    this.layer.className = 'maycur-ai-question-layer'
    this.layer.setAttribute('role', 'dialog')
    this.layer.setAttribute('aria-modal', 'false')
    this.layer.setAttribute('aria-labelledby', this.titleId)
    this.layer.dataset.placement = 'viewport-bottom'
  }

  render(request: UserQuestionRequest, onAnswer: (answer: UserQuestionAnswer) => void): void {
    if (this.destroyed || this.request) return
    this.request = request

    const kicker = this.document.createElement('span')
    kicker.className = 'maycur-ai-question-kicker'
    kicker.textContent = request.purpose === 'action_authorization' ? '操作确认' : '信息确认'
    const title = this.document.createElement('strong')
    title.id = this.titleId
    title.className = 'maycur-ai-question-title'
    title.textContent = request.question
    this.layer.replaceChildren(kicker, title)
    this.layer.dataset.purpose = request.purpose ?? 'input'

    if (request.options.length > 0) {
      const optionsView = organizeQuestionOptions(request.options)
      this.layer.append(this.createOptionButton(optionsView.primary, true, onAnswer))

      let more: HTMLElement | undefined
      if (optionsView.secondary.length > 0) {
        more = this.document.createElement('div')
        more.className = 'maycur-ai-question-more'
        more.hidden = optionsView.collapsed
        for (const option of optionsView.secondary) more.append(this.createOptionButton(option, false, onAnswer))
      }

      if (optionsView.collapsed) {
        const toggle = this.document.createElement('button')
        toggle.type = 'button'
        toggle.className = 'maycur-ai-question-toggle'
        toggle.dataset.maycurAiQuestionMoreToggle = 'true'
        toggle.setAttribute('aria-expanded', 'false')
        toggle.textContent = optionsView.toggleLabel ?? null
        toggle.addEventListener('click', () => {
          const expanded = toggle.getAttribute('aria-expanded') === 'true'
          toggle.setAttribute('aria-expanded', String(!expanded))
          if (more) more.hidden = expanded
          toggle.textContent = expanded ? optionsView.toggleLabel ?? null : '收起其他选项'
          this.positionFromCurrentRect()
        })
        this.layer.append(toggle)
      }
      if (more) this.layer.append(more)
    }

    if (request.allowFreeText) {
      const form = this.document.createElement('div')
      form.className = 'maycur-ai-question-form'
      form.hidden = request.options.length > 0
      const textarea = this.document.createElement('textarea')
      textarea.id = 'maycur-ai-question-answer'
      const label = this.document.createElement('label')
      label.htmlFor = textarea.id
      label.textContent = '补充其他答案'
      textarea.className = 'maycur-ai-question-input'
      textarea.dataset.maycurAiQuestionInput = 'true'
      textarea.placeholder = '补充其他答案'
      textarea.rows = 2
      const send = this.document.createElement('button')
      send.type = 'button'
      send.className = 'maycur-ai-question-send'
      send.dataset.maycurAiQuestionSend = 'true'
      send.textContent = '发送'
      send.addEventListener('click', () => {
        const value = textarea.value.trim()
        if (value) this.submitAnswer({ value, source: 'free_text' }, onAnswer)
      })
      form.append(label, textarea, send)

      if (request.options.length > 0) {
        const freeToggle = this.document.createElement('button')
        freeToggle.type = 'button'
        freeToggle.className = 'maycur-ai-question-free'
        freeToggle.dataset.maycurAiQuestionFreeToggle = 'true'
        freeToggle.setAttribute('aria-expanded', 'false')
        freeToggle.textContent = '补充其他答案'
        freeToggle.addEventListener('click', () => {
          const expanded = freeToggle.getAttribute('aria-expanded') === 'true'
          freeToggle.setAttribute('aria-expanded', String(!expanded))
          form.hidden = expanded
          freeToggle.textContent = expanded ? '补充其他答案' : '收起补充输入'
          if (!expanded) textarea.focus()
          this.positionFromCurrentRect()
        })
        this.layer.append(freeToggle)
      }
      this.layer.append(form)
    }

    const receipt = this.document.createElement('p')
    receipt.className = 'maycur-ai-question-receipt'
    receipt.dataset.maycurAiQuestionReceipt = 'true'
    receipt.setAttribute('aria-live', 'polite')
    this.layer.append(receipt)

    this.shadowRoot.append(this.style, this.layer)
    const view = this.document.defaultView
    view?.addEventListener('focusin', this.handlePromptFocus, true)
    this.positionFromCurrentRect()
    if (request.target) void this.refreshTarget(true)

    if (request.allowFreeText && request.options.length === 0) {
      view?.queueMicrotask(() => {
        if (!this.destroyed) this.layer.querySelector<HTMLTextAreaElement>('[data-maycur-ai-question-input="true"]')?.focus()
      })
    }

    view?.addEventListener('resize', this.handleReposition)
    this.document.addEventListener('scroll', this.handleReposition, { capture: true, passive: true })
    if (typeof this.document.defaultView?.MutationObserver === 'function') {
      this.mutationObserver = new this.document.defaultView.MutationObserver(this.handleReposition)
      this.mutationObserver.observe(this.document.body, { childList: true, subtree: true, attributes: true })
    }
  }

  reposition(): void {
    this.handleReposition()
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    const view = this.document.defaultView
    view?.removeEventListener('focusin', this.handlePromptFocus, true)
    view?.removeEventListener('resize', this.handleReposition)
    if (this.pendingFrame !== undefined) view?.cancelAnimationFrame(this.pendingFrame)
    this.pendingFrame = undefined
    this.document.removeEventListener('scroll', this.handleReposition, { capture: true })
    this.mutationObserver?.disconnect()
    this.mutationObserver = undefined
    this.targetHighlight?.remove()
    this.targetHighlight = undefined
    this.layer.remove()
    this.style.remove()
  }

  private createOptionButton(
    option: QuestionOptionView,
    primary: boolean,
    onAnswer: (answer: UserQuestionAnswer) => void,
  ): HTMLButtonElement {
    const button = this.document.createElement('button')
    button.type = 'button'
    button.className = 'maycur-ai-question-option'
    button.dataset.maycurAiQuestionOption = option.id
    if (primary) button.dataset.primary = 'true'
    const label = this.document.createElement('span')
    label.className = 'maycur-ai-question-option-label'
    label.textContent = option.label
    button.append(label)
    if (option.description) {
      const description = this.document.createElement('span')
      description.className = 'maycur-ai-question-option-description'
      description.textContent = option.description
      button.append(description)
    }
    button.addEventListener('click', () => {
      this.submitAnswer({ value: option.label, source: 'option', optionId: option.id }, onAnswer)
    })
    return button
  }

  private submitAnswer(
    answer: UserQuestionAnswer,
    onAnswer: (answer: UserQuestionAnswer) => void,
  ): void {
    if (this.answered || this.destroyed) return
    this.answered = true
    this.layer.querySelectorAll('button,textarea').forEach((element) => {
      (element as HTMLButtonElement | HTMLTextAreaElement).disabled = true
    })
    const receipt = this.layer.querySelector<HTMLElement>('[data-maycur-ai-question-receipt="true"]')
    if (receipt) {
      receipt.dataset.visible = 'true'
      receipt.textContent = `已收到：${answer.value}`
    }
    this.positionFromCurrentRect()
    onAnswer(answer)
  }

  private readonly handleReposition = (): void => {
    if (this.destroyed) return
    if (this.refreshing) { this.repositionPending = true; return }
    if (this.pendingFrame !== undefined) return
    const view = this.document.defaultView
    this.pendingFrame = view?.requestAnimationFrame(() => {
      this.pendingFrame = undefined
      if (this.destroyed) return
      if (this.request?.target) void this.refreshTarget(false)
      else this.positionFromCurrentRect()
    })
  }

  private async refreshTarget(scrollIntoView: boolean): Promise<void> {
    const request = this.request
    if (!request?.target || this.destroyed) return
    this.refreshing = true
    try {
      const result = await this.resolveTarget(request.target, { scrollIntoView })
      if (this.destroyed || this.request !== request) return
      this.applyTargetResult(result)
      this.positionFromCurrentRect()
    } finally {
      this.refreshing = false
      if (this.repositionPending) {
        this.repositionPending = false
        this.handleReposition()
      }
    }
  }

  private applyTargetResult(result: HighlightResult | undefined): void {
    if (!result || result.status !== 'succeeded' || !result.rect) {
      this.targetRect = undefined
      this.targetHighlight?.remove()
      this.targetHighlight = undefined
      return
    }
    this.targetRect = result.rect
    if (!this.targetHighlight) {
      this.targetHighlight = this.document.createElement('div')
      this.targetHighlight.dataset.maycurAiQuestionTarget = 'true'
      this.targetHighlight.setAttribute('aria-hidden', 'true')
      this.targetHighlight.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483645;border:2px solid #6d7ce7;border-radius:7px;box-shadow:0 0 0 4px rgba(109,124,231,.14);'
      this.shadowRoot.append(this.targetHighlight)
    }
    this.targetHighlight.style.left = `${result.rect.left}px`
    this.targetHighlight.style.top = `${result.rect.top}px`
    this.targetHighlight.style.width = `${result.rect.width}px`
    this.targetHighlight.style.height = `${result.rect.height}px`
  }

  private positionFromCurrentRect(): void {
    if (this.destroyed) return
    const view = this.document.defaultView
    if (!view) return
    const placement = calculateQuestionPlacement({
      target: this.targetRect,
      prompt: { width: this.layer.offsetWidth || 360, height: this.layer.offsetHeight || 220 },
      viewport: { width: view.innerWidth, height: view.innerHeight },
      reserved: this.getReservedRects(),
    })
    this.layer.style.left = `${placement.left}px`
    this.layer.style.top = `${placement.top}px`
    this.layer.style.width = `${placement.width}px`
    this.layer.style.height = `${placement.height}px`
    this.layer.dataset.placement = placement.mode
  }
}
