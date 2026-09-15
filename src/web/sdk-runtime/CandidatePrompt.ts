import type { ElementHandle } from '../../shared/page-protocol.js'
import type { CandidateRequest } from './CollaborationOverlay.js'
import type { HighlightResult } from './PageRuntime.js'

type HighlightGuide = HighlightResult | Promise<HighlightResult | undefined> | undefined

/** The SDK only collects a choice; AgentCore owns the resulting session update. */
export class CandidatePrompt {
  private highlight: HTMLDivElement | undefined
  private highlightTimer: number | undefined
  private generation = 0
  private destroyed = false

  constructor(private readonly container: HTMLElement, private readonly document: Document) {}

  render(
    request: CandidateRequest,
    onConfirm: (id: string) => void,
    onGuide?: (target: ElementHandle) => HighlightGuide,
  ): void {
    if (this.destroyed) return
    const generation = ++this.generation
    this.clearHighlight()
    this.container.replaceChildren()
    if (request.options.length > 4) {
      this.container.textContent = request.target
        ? `请在表单中选择：${request.label}`
        : '请在当前表单中完成选择'
      const result = request.target && onGuide?.(request.target)
      if (result) void Promise.resolve(result).then((highlight) => {
        if (!this.destroyed && generation === this.generation && highlight) this.showHighlight(highlight)
      }).catch(() => {})
      return
    }

    let confirmed = false
    const buttons = request.options.map((option) => {
      const button = this.document.createElement('button')
      button.type = 'button'
      button.dataset.candidateId = option.id
      button.textContent = option.label
      button.addEventListener('click', () => {
        if (confirmed) return
        confirmed = true
        buttons.forEach((candidate) => { candidate.disabled = true })
        onConfirm(option.id)
      })
      return button
    })
    this.container.append(...buttons)
  }

  destroy(): void {
    this.destroyed = true
    this.generation += 1
    this.clearHighlight()
  }

  private showHighlight(result: HighlightResult): void {
    this.clearHighlight()
    if (result.status !== 'succeeded' || !result.rect) return
    const { top, left, width, height } = result.rect
    const highlight = this.document.createElement('div')
    highlight.dataset.candidateHighlight = 'true'
    highlight.setAttribute('aria-hidden', 'true')
    highlight.style.cssText = `position:fixed;left:${left}px;top:${top}px;width:${width}px;height:${height}px;border:2px solid #1677ff;box-sizing:border-box;pointer-events:none;z-index:2147483647;`
    this.container.append(highlight)
    this.highlight = highlight
    const view = this.document.defaultView
    if (view?.setTimeout) this.highlightTimer = view.setTimeout(() => this.clearHighlight(), 2500)
  }

  private clearHighlight(): void {
    if (this.highlightTimer !== undefined) this.document.defaultView?.clearTimeout(this.highlightTimer)
    this.highlightTimer = undefined
    this.highlight?.remove()
    this.highlight = undefined
  }
}
