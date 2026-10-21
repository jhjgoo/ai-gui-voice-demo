import type { ExecutionSnapshot, RuntimeMessage } from '../../shared/runtime-protocol.js'
import type { ElementHandle } from '../../shared/page-protocol.js'
import type { HighlightResult } from './PageRuntime.js'
import { CandidatePrompt } from './CandidatePrompt.js'
import { ExecutionSettings, type ExecutionSettingsDefaults } from './ExecutionSettings.js'
import type { RuntimeExecutionOptions } from './RuntimeClient.js'

export type CandidateRequest = Extract<RuntimeMessage, { type: 'candidate.request' }>
export type TaskState = 'idle' | 'running' | 'pausing' | 'paused' | 'waiting_user' | 'resuming' | 'cancelling' | 'ready' | 'failed' | 'cancelled'

type CandidateState = {
  request: CandidateRequest
  onConfirm: (value: string) => void
  onGuide?: (target: ElementHandle) => HighlightResult | Promise<HighlightResult | undefined> | undefined
}

/** A page-agent style launcher; all task UI lives in the disposable floating panel. */
export class CollaborationOverlay {
  private readonly document: Document
  private readonly shadowRoot: ShadowRoot
  private readonly launcher: HTMLButtonElement
  private readonly settings: ExecutionSettings
  private panel: HTMLElement | undefined
  private candidatePrompt: CandidatePrompt | undefined
  private offer: { summary: string } | undefined
  private readonly activities: string[] = []
  private readonly confirmedCandidateIds = new Set<string>()
  private candidate: CandidateState | undefined
  private taskState: TaskState = 'idle'
  private failureMessage: string | undefined
  private onResume: ((amendment?: string) => void) | undefined
  private onPause: (() => void) | undefined
  private onCancel: (() => void) | undefined
  private validationMessage: string | undefined
  private started = false
  private destroyed = false
  private compact: HTMLElement | undefined
  private collapsedForRun = false
  private amendmentDraft = ''
  private controlPending = false
  private historyScrollTop: number | undefined
  private executionSnapshot: ExecutionSnapshot | undefined

  private onReset: (() => void) | undefined

  constructor(
    shadowRoot: ShadowRoot,
    private readonly onStart: (execution: RuntimeExecutionOptions) => void,
    defaults?: ExecutionSettingsDefaults,
  ) {
    this.document = shadowRoot.ownerDocument
    this.shadowRoot = shadowRoot
    const host = shadowRoot.host as HTMLElement | undefined
    if (host && typeof host.showPopover === 'function') {
      host.setAttribute('popover', 'manual')
      host.style.cssText = 'position:fixed;inset:0;width:0;height:0;margin:0;padding:0;border:0;overflow:visible;pointer-events:none;background:transparent;'
      try { host.showPopover() } catch { /* Detached or already-open hosts keep the z-index fallback. */ }
    }
    this.settings = new ExecutionSettings(this.document, defaults)
    const style = this.document.createElement('style')
    style.textContent = '*{box-sizing:border-box}.maycur-ai-panel,.maycur-ai-compact{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif!important;font-size:13px!important;line-height:1.5!important;text-align:left!important;color:#25324a!important}.maycur-ai-panel p,.maycur-ai-compact p{margin:0}.maycur-ai-panel button,.maycur-ai-compact button{font-family:inherit;text-align:center}.button,button,textarea,select{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif}button{cursor:pointer;font-size:13px}button:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid #a5b4fc;outline-offset:2px;}button[data-maycur-ai-launcher][data-task-state=running]::after{content:"";position:absolute;top:3px;right:3px;width:10px;height:10px;border:2px solid #fff;border-radius:50%;background:#22c55e;}.maycur-ai-primary{border:0;border-radius:9px;background:linear-gradient(135deg,#5362e5,#6658ed);color:#fff;font-weight:700;padding:11px 14px;width:100%;box-shadow:0 6px 14px rgba(83,98,229,.24)}.maycur-ai-secondary{border:1px solid #d7ddec;border-radius:9px;background:#fff;color:#3d4b64;font-weight:600;padding:10px 12px;width:100%}.maycur-ai-timeline{list-style:none;border-left:2px solid #e3e8f5;margin:14px 0 2px 5px;padding-left:14px;max-height:240px;overflow-y:auto;overscroll-behavior:contain}.maycur-ai-timeline li{position:relative;margin:10px 0;color:#46546b;font-size:13px;line-height:1.5}.maycur-ai-timeline li::before{content:"";position:absolute;width:8px;height:8px;border-radius:50%;background:#2dbf89;left:-19px;top:6px}.maycur-ai-timeline li:last-child::before{background:#7c8aee}.maycur-ai-compact strong,.maycur-ai-panel header strong{font-size:16px;line-height:1.35}.maycur-ai-compact small,.maycur-ai-panel .maycur-ai-meta{font-size:12px;color:#8792a6}'
    this.launcher = this.document.createElement('button')
    this.launcher.type = 'button'
    this.launcher.dataset.maycurAiLauncher = 'true'
    this.launcher.setAttribute('aria-label', '打开 AI 协作')
    this.launcher.textContent = 'AI'
    this.launcher.style.cssText = 'position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));width:48px;height:48px;border:0;border-radius:50%;z-index:2147483647;pointer-events:auto;background:linear-gradient(135deg,#5966e8,#8b5cf6);color:#fff;font-size:16px;font-weight:800;box-shadow:0 7px 18px rgba(89,102,232,.4);'
    this.launcher.addEventListener('click', () => this.open())
    shadowRoot.append(style)
    shadowRoot.append(this.launcher)
  }

  setResetHandler(handler: () => void): void {
    this.onReset = handler
  }

  setRunControls(controls: { pause: () => void, resume: (amendment?: string) => void, cancel: () => void }): void {
    this.onPause = controls.pause
    this.onResume = controls.resume
    this.onCancel = controls.cancel
  }

  renderOffer(summary: string): void {
    if (this.destroyed) return
    this.offer = { summary }
    this.renderPanel()
  }

  appendActivity(text: string, execution?: ExecutionSnapshot): void {
    if (this.destroyed) return
    this.activities.push(text)
    let snapshotChanged = false
    if (execution && (!this.executionSnapshot || execution.sequence > this.executionSnapshot.sequence)) {
      this.executionSnapshot = execution
      snapshotChanged = true
    }
    this.renderPanel(!snapshotChanged)
  }

  renderCandidate(
    request: CandidateRequest,
    onConfirm: (value: string) => void,
    onGuide?: (target: ElementHandle) => HighlightResult | Promise<HighlightResult | undefined> | undefined,
  ): void {
    if (this.destroyed) return
    if (this.confirmedCandidateIds.has(request.confirmationId)) return
    this.candidate = { request, onConfirm, onGuide }
    this.renderPanel()
  }

  setTaskState(state: TaskState, onResume?: (amendment?: string) => void): void {
    if (this.destroyed) return
    if (state !== this.taskState) this.controlPending = false
    this.taskState = state
    if (['ready', 'failed', 'cancelled', 'idle'].includes(state)) this.candidate = undefined
    if (onResume) this.onResume = onResume
    if (state === 'running' || state === 'idle') this.amendmentDraft = ''
    if (state === 'idle') {
      this.offer = undefined
      this.activities.splice(0)
      this.confirmedCandidateIds.clear()
      this.candidate = undefined
      this.failureMessage = undefined
      this.started = false
      this.collapsedForRun = false
      this.controlPending = false
      this.historyScrollTop = undefined
      this.executionSnapshot = undefined
      this.compact?.remove()
      this.compact = undefined
      if (this.panel) this.panel.hidden = false
      this.settings.setDisabled(false)
      delete this.launcher.dataset.taskState
      this.launcher.setAttribute('aria-label', '打开 AI 协作')
    } else if (state === 'running') {
      if (!this.collapsedForRun && this.started) {
        this.collapsedForRun = true
        this.collapse()
      }
      this.launcher.dataset.taskState = 'running'
      this.launcher.setAttribute('aria-label', '打开 AI 协作，协作进行中')
    } else {
      delete this.launcher.dataset.taskState
      this.launcher.setAttribute('aria-label', '打开 AI 协作')
    }
    this.renderPanel()
  }

  setTaskFailed(message: string): void {
    if (this.destroyed) return
    this.taskState = 'failed'
    this.failureMessage = message
    this.controlPending = false
    this.candidate = undefined
    delete this.launcher.dataset.taskState
    this.launcher.setAttribute('aria-label', '打开 AI 协作，协作未完成')
    this.renderPanel()
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.candidatePrompt?.destroy()
    this.panel?.remove()
    this.compact?.remove()
    this.launcher.remove()
  }

  getReservedRects(): Array<{ top: number, left: number, width: number, height: number }> {
    const rect = this.compact ?? this.panel
    if (!rect) return []
    const { top, left, width, height } = rect.getBoundingClientRect()
    if (width <= 0 || height <= 0) return []
    return [{ top, left, width, height }]
  }

  private open(): void {
    if (this.destroyed) return
    this.compact?.remove()
    this.compact = undefined
    if (this.panel) {
      this.panel.hidden = false
      this.renderPanel()
      this.panel.querySelector?.<HTMLButtonElement>('[aria-label="收缩 AI 协作"]')?.focus?.()
      return
    }
    this.panel = this.document.createElement('aside')
    this.panel.dataset.maycurAiPanel = 'true'
    this.panel.className = 'maycur-ai-panel'
    this.panel.setAttribute('role', 'region')
    this.panel.setAttribute('aria-label', 'AI 协作面板')
    this.panel.style.cssText = 'position:fixed;right:16px;bottom:calc(76px + env(safe-area-inset-bottom));width:min(364px,calc(100vw - 32px));max-height:calc(100vh - 92px);overflow-y:auto;z-index:2147483647;pointer-events:auto;background:#fff;border:1px solid #e1e3f0;box-shadow:0 12px 40px rgba(39,51,99,.15);border-radius:14px;padding:16px;color:#25324a;font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;'
    this.shadowRoot.append(this.panel)
    this.renderPanel()
  }

  private close(): void {
    if (this.started && this.collapsedForRun) { this.collapse(); return }
    this.candidatePrompt?.destroy()
    this.candidatePrompt = undefined
    this.panel?.remove()
    this.panel = undefined
    this.launcher.hidden = false
  }

  private collapse(): void {
    if (this.destroyed) return
    this.candidatePrompt?.destroy()
    this.candidatePrompt = undefined
    if (this.panel) this.panel.hidden = true
    if (!this.compact) {
      this.compact = this.document.createElement('aside')
      this.compact.dataset.maycurAiCompact = 'true'
      this.compact.className = 'maycur-ai-compact'
      this.compact.setAttribute('aria-label', 'AI 协作浮条')
      this.compact.style.cssText = 'position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));width:min(364px,calc(100vw - 32px));z-index:2147483647;pointer-events:auto;background:white;border:1px solid #e1e3f0;border-radius:14px;padding:16px;box-shadow:0 12px 40px rgba(39,51,99,.15);color:#25324a;font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;'
      this.shadowRoot.append(this.compact)
    }
    this.renderCompact()
    this.compact.querySelector?.<HTMLButtonElement>('[aria-label="展开 AI 协作"]')?.focus?.()
  }

  private requestControl(kind: 'pause' | 'resume'): void {
    if (this.controlPending) return
    this.controlPending = true
    this.renderPanel()
    if (kind === 'pause') this.onPause?.()
    else this.onResume?.(this.amendmentDraft.trim() || undefined)
  }

  private renderCompact(activityOnly = false): void {
    if (!this.compact) return
    this.launcher.hidden = true
    const heading = this.document.createElement('div')
    heading.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:12px;'
    const status = this.document.createElement('strong')
    status.style.cssText = 'flex:1;font-size:16px;line-height:1.35;'
    status.textContent = this.candidate ? 'AI · 需要你确认' : ({ idle: 'AI 协作', running: 'AI · 协作进行中', pausing: 'AI · 正在暂停', paused: 'AI · 协作已暂停', waiting_user: 'AI · 等待你处理', resuming: 'AI · 正在继续', cancelling: 'AI · 正在取消', ready: 'AI · 填写已完成', failed: 'AI · 协作未完成', cancelled: 'AI · 任务已取消' })[this.taskState]
    heading.append(status)
    if (!this.candidate && ['running', 'paused', 'waiting_user', 'pausing', 'resuming', 'cancelling'].includes(this.taskState)) {
      const control = this.document.createElement('button')
      control.type = 'button'
      control.style.cssText = 'border:1px solid #d7ddec;border-radius:8px;background:#fff;color:#4b5871;padding:6px 10px;font-size:13px;line-height:1.2;'
      const resume = this.taskState === 'paused' || this.taskState === 'waiting_user'
      control.textContent = resume ? '▶' : this.taskState === 'running' ? 'Ⅱ' : '…'
      control.title = resume ? '继续协作' : this.taskState === 'running' ? '暂停协作' : '处理中'
      control.setAttribute('aria-label', resume ? '继续协作' : '暂停协作')
      control.disabled = this.controlPending || ['pausing','resuming','cancelling'].includes(this.taskState)
      control.addEventListener('click', () => { if (!control.disabled) this.requestControl(resume ? 'resume' : 'pause') })
      heading.append(control)
    }
    const expand = this.document.createElement('button')
    expand.type = 'button'
    expand.style.cssText = 'border:1px solid #dedaf8;border-radius:8px;background:#f4f2ff;color:#635be8;padding:6px 10px;font-size:13px;line-height:1.2;'
    expand.textContent = this.candidate ? '!' : this.taskState === 'ready' ? '↺' : '⤢'
    expand.title = this.candidate ? '处理待确认事项' : this.taskState === 'ready' ? '查看完整记录' : '展开完整记录'
    expand.setAttribute('aria-label', '展开 AI 协作')
    expand.addEventListener('click', () => this.open())
    heading.append(expand)
    const latest = this.document.createElement('div')
    latest.setAttribute('aria-live', 'polite')
    latest.dataset.compactLatest = 'true'
    latest.style.cssText = 'height:42px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere;font-size:13px;line-height:1.5;'
    latest.textContent = this.candidate ? '存在待确认事项，点击右上角 ! 查看详情' : this.taskState === 'failed' ? this.failureMessage ?? '执行失败，请展开查看详情' : this.taskState === 'ready' ? '填写完成，请在原页面检查后自行提交' : this.taskState === 'cancelled' ? '任务已取消，已填写内容保留' : this.taskState === 'paused' || this.taskState === 'waiting_user' ? '在原页面处理后，点击 ▶ 继续协作' : this.activities.at(-1)?.split('\n')[0] || '等待执行信息'
    if (activityOnly) {
      const current = this.compact.querySelector('[data-compact-latest="true"]')
      if (current) { current.textContent = latest.textContent; return }
    }
    const hint = this.document.createElement('small')
    hint.textContent = this.taskState === 'running' ? '等待下一步 · 展开查看完整记录' : '展开查看完整记录'
    hint.style.cssText = 'color:#8792a6;'
    this.compact.replaceChildren(heading, latest, hint)
  }

  private renderPanel(activityOnly = false): void {
    if (this.compact) {
      this.renderCompact(activityOnly)
      if (activityOnly) return
    }
    const panel = this.panel
    if (!panel) return
    const previousFeed = panel.querySelector?.<HTMLElement>('[data-activity-feed="true"]')
    if (previousFeed) this.historyScrollTop = previousFeed.scrollTop
    this.launcher.hidden = true
    if (!activityOnly) {
      this.candidatePrompt?.destroy()
      this.candidatePrompt = undefined
    }
    const close = this.document.createElement('button')
    close.type = 'button'
    close.setAttribute('aria-label', this.collapsedForRun ? '收缩 AI 协作' : '关闭 AI 协作')
    close.title = this.collapsedForRun ? '收缩 AI 协作' : '关闭 AI 协作'
    close.textContent = this.collapsedForRun ? '−' : '×'
    close.style.cssText = 'border:1px solid #e0e5ef;background:#f5f6fa;border-radius:8px;width:34px;height:30px;padding:0;color:#526075;font-size:18px;font-weight:650;line-height:1;'
    close.addEventListener('click', () => this.close())
    const header = this.document.createElement('header')
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;'
    const title = this.document.createElement('strong')
    title.style.cssText = 'font-size:16px;line-height:1.35;font-weight:700;'
    title.textContent = this.taskState === 'ready'
      ? '已完成填写'
      : this.taskState === 'failed'
        ? '协作未完成'
      : this.taskState === 'cancelled'
        ? '协作已结束'
        : this.started ? '正在处理任务' : 'AI 协作'
    header.append(title)
    header.append(close)
    const children: HTMLElement[] = [header]
    if (!this.started) {
      const description = this.document.createElement('p')
      description.textContent = '在当前页面协助操作；脚本模式执行确定性脚本，Agent 模式逐步处理，JEV 模式快速执行并在需要时回退。'
      description.style.cssText = 'margin:12px 0 0;color:#738095;line-height:1.55;'
      children.push(description)
      children.push(this.settings.root)
      const start = this.document.createElement('button')
      start.type = 'button'
      start.textContent = '开始执行'
      start.className = 'maycur-ai-primary'
      start.addEventListener('click', () => {
        if (this.started) return
        let execution: RuntimeExecutionOptions
        try {
          execution = this.settings.getValue()
        } catch (error) {
          this.validationMessage = error instanceof Error ? error.message : '执行设置无效'
          this.renderPanel()
          return
        }
        this.started = true
        this.validationMessage = undefined
        this.settings.setDisabled(true)
        this.onStart(execution)
        this.renderPanel()
      })
      children.push(start)
      if (this.validationMessage) {
        const validation = this.document.createElement('p')
        validation.setAttribute('role', 'alert')
        validation.textContent = this.validationMessage
        children.push(validation)
      }
    } else {
      const summary = this.document.createElement('p')
      const execution = this.settings.getValue()
      summary.textContent = execution.mode === 'scripted'
        ? '执行设置：脚本 / JSON'
        : `执行设置：${execution.mode === 'jev' ? 'JEV' : 'Agent'} / ${execution.model} / ${execution.thinking ? '思考' : '不思考'}`
      summary.className = 'maycur-ai-meta'
      summary.style.cssText = 'margin:8px 0 0;'
      children.push(summary)
      if (execution.mode !== 'scripted') {
        const executionSummary = this.document.createElement('p')
        executionSummary.className = 'maycur-ai-meta'
        executionSummary.style.cssText = 'margin:4px 0 0;white-space:pre-line;'
        const snapshot = this.executionSnapshot
        const reason = snapshot?.reason ?? snapshot?.reasonCode
        const dispatched = snapshot?.jevDispatched ?? snapshot?.jevAccepted
        const readbacks = snapshot?.jevReadbacks ?? snapshot?.jevActions
        const fallbacks = snapshot?.jevFallbacks ?? snapshot?.llmRecoverCalls
        executionSummary.textContent = snapshot
          ? `${this.engineLabel(snapshot.engine)}\nJev：调用 ${snapshot.jevCalls}，判断采用 ${snapshot.jevAccepted}，动作发送 ${dispatched}，回读完成 ${readbacks}，转交恢复 ${fallbacks}；LLM：备值 ${snapshot.llmPlanCalls}，恢复 ${snapshot.llmRecoverCalls}，核对 ${snapshot.llmVerifyCalls}${reason ? `\n原因：${reason}` : ''}`
          : '当前执行：统计不可用'
        children.push(executionSummary)
      }
    }
    if (this.offer) {
      const summary = this.document.createElement('p')
      summary.textContent = this.offer.summary
      summary.style.cssText = 'margin:12px 0 0;color:#536070;font-size:13px;line-height:1.5;'
      children.push(summary)
    }
    if (this.started && this.taskState !== 'idle') {
      const status = this.document.createElement('p')
      status.setAttribute('aria-live', 'polite')
      status.textContent = {
        running: '正在协作',
        pausing: '正在暂停当前操作',
        paused: '协作已暂停',
        waiting_user: '等待你处理后继续协作',
        resuming: '正在同步页面后继续协作',
        cancelling: '正在结束本次协作',
        ready: '已准备好，请在页面中提交',
        failed: '协作未完成',
        cancelled: '本次协作已结束',
      }[this.taskState]
      children.push(status)
    }
    if (this.taskState === 'failed' && this.failureMessage) {
      const failure = this.document.createElement('p')
      failure.setAttribute('role', 'alert')
      failure.textContent = this.failureMessage
      failure.style.cssText = 'margin:8px 0 0;color:#b42318;font-size:13px;line-height:1.5;'
      children.push(failure)
    }
    const activity = this.document.createElement('ol')
    activity.dataset.activityFeed = 'true'
    activity.className = 'maycur-ai-timeline'
    for (const text of this.activities) {
      const entry = this.document.createElement('li')
      const [title, ...detail] = text.split('\n')
      const usageIndex = detail.findIndex((line) => line.startsWith('模型用量：调用 #'))
      const usage = detail[usageIndex]
      const tokenUsage = usage?.match(/^模型用量：调用 #\d+；耗时 ([^；]+)；输入 ([\d,]+) tokens；输出 ([\d,]+) tokens；/)
      const transferUsage = usage?.match(/^模型用量：调用 #\d+；耗时 ([^；]+)；输入 ([^；]+)；输出 ([^；]+)；Token 用量未返回；/)
      const failedUsage = usage?.match(/^模型用量：调用 #\d+；耗时 ([^；]+)；输入 [^；]+；输出未产生；请求失败：([^；]+)；/)
      const headingText = tokenUsage
        ? `${title} | 耗时：${tokenUsage[1]} · Tokens：${tokenUsage[2]} / ${tokenUsage[3]}`
        : transferUsage
          ? `${title} | 耗时：${transferUsage[1]} · 传输：${transferUsage[2]} / ${transferUsage[3]}`
          : failedUsage
            ? `${title} | 耗时：${failedUsage[1]} · 请求失败`
          : title ?? ''
      const heading = this.document.createElement('strong')
      heading.textContent = headingText
      entry.append(heading)
      const visibleDetail = usageIndex < 0 ? detail : detail.filter((_, index) => index !== usageIndex)
      if (failedUsage) visibleDetail.splice(usageIndex, 0, `请求失败：${failedUsage[2]}`)
      if (visibleDetail.length > 0) {
        const description = this.document.createElement('span')
        description.textContent = visibleDetail.join('\n')
        description.style.cssText = 'display:block;color:#738095;font-size:13px;font-weight:400;line-height:1.5;'
        entry.append(description)
      }
      activity.append(entry)
    }
    children.push(activity)
    if (activityOnly) {
      const previous = panel.querySelector?.<HTMLElement>('[data-activity-feed="true"]')
      if (previous) {
        const scroll = previous.scrollTop
        const atBottom = previous.scrollHeight - previous.clientHeight - scroll <= 24
        previous.replaceChildren(...Array.from(activity.children))
        previous.scrollTop = atBottom ? previous.scrollHeight : scroll
        return
      }
    }
    const primary = this.document.createElement('button')
    primary.type = 'button'
    primary.className = 'maycur-ai-primary'
    if (this.taskState === 'running') {
      primary.textContent = '暂停协作'
      primary.setAttribute('aria-label', '暂停协作')
      primary.disabled = this.controlPending
      primary.addEventListener('click', () => { if (!primary.disabled) this.requestControl('pause') })
      children.push(primary)
    } else if ((this.taskState === 'paused' || this.taskState === 'waiting_user') && !this.candidate) {
      if (this.started && this.settings.getValue().mode !== 'scripted') {
        const amendment = this.document.createElement('textarea')
        amendment.setAttribute('aria-label', '补充或修改当前任务')
        amendment.placeholder = '可选：补充或修改当前任务，然后继续'
        amendment.maxLength = 2000
        amendment.value = this.amendmentDraft
        amendment.disabled = this.controlPending
        amendment.style.cssText = 'width:100%;min-height:64px;margin-bottom:8px;'
        amendment.addEventListener('input', () => { this.amendmentDraft = amendment.value })
        children.push(amendment)
      }
      primary.textContent = '继续协作'
      primary.setAttribute('aria-label', '继续协作')
      primary.disabled = this.controlPending
      primary.addEventListener('click', () => {
        if (primary.disabled) return
        primary.disabled = true
        this.requestControl('resume')
      })
      children.push(primary)
    } else if (this.taskState === 'pausing' || this.taskState === 'resuming' || this.taskState === 'cancelling') {
      primary.disabled = true
      primary.textContent = this.taskState === 'pausing' ? '正在暂停…' : this.taskState === 'resuming' ? '正在继续…' : '正在结束…'
      children.push(primary)
    } else if (this.taskState === 'ready' || this.taskState === 'failed' || this.taskState === 'cancelled') {
      primary.textContent = '开始新任务'
      primary.addEventListener('click', () => {
        this.onReset?.()
        this.setTaskState('idle')
      })
      children.push(primary)
    }
    if (['running', 'pausing', 'paused', 'waiting_user', 'resuming'].includes(this.taskState)) {
      const end = this.document.createElement('button')
      end.type = 'button'
      end.className = 'maycur-ai-secondary'
      end.textContent = '取消任务'
      end.style.marginTop = '8px'
      end.addEventListener('click', () => {
        const confirm = this.document.defaultView?.confirm
        if (confirm && !confirm('结束本次协作？已完成的页面操作不会被撤销。')) return
        end.disabled = true
        this.onCancel?.()
      })
      children.push(end)
    }
    const candidate = this.document.createElement('div')
    children.push(candidate)
    panel.replaceChildren(...children)
    activity.scrollTop = this.historyScrollTop ?? activity.scrollHeight
    if (this.candidate && !this.compact) {
      this.candidatePrompt = new CandidatePrompt(candidate, this.document)
      const current = this.candidate
      this.candidatePrompt.render(current.request, (value) => {
        if (this.confirmedCandidateIds.has(current.request.confirmationId)) return
        this.confirmedCandidateIds.add(current.request.confirmationId)
        this.candidate = undefined
        this.renderPanel()
        current.onConfirm(value)
      }, current.onGuide)
    }
  }

  private engineLabel(engine: ExecutionSnapshot['engine']): string {
    return `当前执行：${{
      jev: 'Jev',
      llm_plan: 'LLM 备值',
      llm_recover: 'LLM 恢复',
      llm_verify: 'LLM 核对',
    }[engine]}`
  }
}
