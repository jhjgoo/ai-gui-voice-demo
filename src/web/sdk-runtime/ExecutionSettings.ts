import type { RuntimeExecutionOptions } from './RuntimeClient.js'

export type ExecutionSettingsDefaults = {
  formSession?: string
  taskInput?: string
}

/** In-memory execution choices collected by the SDK and executed by AgentCore. */
export class ExecutionSettings {
  readonly root: HTMLElement
  private readonly mode: HTMLSelectElement
  private readonly model: HTMLSelectElement
  private readonly thinking: HTMLInputElement
  private readonly formSession: HTMLTextAreaElement
  private readonly taskInput: HTMLTextAreaElement
  private readonly initialScript: string
  private readonly initialTaskInput: string

  private onSubmitShortcut: (() => void) | undefined

  constructor(private readonly document: Document, defaults: ExecutionSettingsDefaults = {}) {
    this.initialScript = defaults.formSession ?? ''
    this.initialTaskInput = defaults.taskInput ?? ''
    this.root = document.createElement('section')
    this.root.style.cssText = 'display:grid;gap:10px;margin:12px 0 14px;'
    this.mode = document.createElement('select')
    this.mode.setAttribute('aria-label', '执行模式')
    this.mode.append(
      this.option(document, 'scripted', '脚本模式'),
      this.option(document, 'agent', 'Agent 模式'),
    )
    this.mode.value = 'scripted'
    this.mode.style.cssText = 'flex:0 0 auto;border:1px solid #dbe2eb;border-radius:8px;padding:7px 9px;background:#f8fafc;color:#35415a;font-size:12px;font-weight:600;'
    this.mode.addEventListener('change', () => this.render())
    this.model = document.createElement('select')
    this.model.setAttribute('aria-label', '模型')
    this.model.append(
      this.option(document, 'deepseek-v4-pro', 'deepseek-v4-pro'),
      this.option(document, 'deepseek-v4-flash', 'deepseek-v4-flash'),
      this.option(document, 'glm-5.3-flashx', 'GLM-5.3-FlashX 高速'),
      this.option(document, 'mimo-v2.6-pro-ultraspeed', 'MiMo V2.6 Pro UltraSpeed'),
      this.option(document, 'qwen3.8-flash', 'Qwen3.8-Flash 高速'),
    )
    this.model.value = 'deepseek-v4-pro'
    this.model.style.cssText = 'flex:1;min-width:0;border:1px solid #dbe2eb;border-radius:8px;padding:7px 8px;background:#f8fafc;color:#35415a;font-size:12px;'
    this.model.addEventListener('change', () => this.render())
    this.model.addEventListener('change', () => {
      this.thinking.checked = this.model.value === 'glm-5.3-flashx'
    })
    this.thinking = document.createElement('input')
    this.thinking.type = 'checkbox'
    this.thinking.setAttribute('aria-label', '启用思考')
    this.thinking.style.cssText = 'accent-color:#5362e5;margin:0;'
    this.thinking.checked = this.model.value === 'glm-5.3-flashx'
    this.formSession = document.createElement('textarea')
    this.formSession.setAttribute('aria-label', '脚本 JSON')
    this.formSession.value = this.initialScript
    this.formSession.style.cssText = 'width:100%;min-height:128px;resize:vertical;border:1px solid #d5dce8;border-radius:10px;padding:10px 12px;color:#25324a;background:#f8fafc;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;'
    this.taskInput = document.createElement('textarea')
    this.taskInput.setAttribute('aria-label', '任务描述')
    this.taskInput.value = this.initialTaskInput
    this.taskInput.style.cssText = 'width:100%;min-height:104px;resize:vertical;border:1px solid #d5dce8;border-radius:10px;padding:10px 12px;color:#25324a;background:#f8fafc;font:14px/1.55 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;'
    this.taskInput.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        this.onSubmitShortcut?.()
      }
    })
    this.render()
  }

  setSubmitShortcut(handler: () => void): void {
    this.onSubmitShortcut = handler
  }

  getValue(): RuntimeExecutionOptions {
    if (this.mode.value === 'scripted') {
      if (!this.formSession.value.trim()) throw new Error('请输入脚本 JSON')
      return { mode: 'scripted', formSession: this.formSession.value }
    }
    if (!this.taskInput.value.trim()) throw new Error('请输入任务描述')
    return {
      mode: 'agent',
      model: this.model.value as Extract<RuntimeExecutionOptions, { mode: 'agent' }>['model'],
      thinking: this.thinking.checked,
      taskInput: this.taskInput.value.trim(),
    }
  }

  setDisabled(disabled: boolean): void {
    this.mode.disabled = disabled
    this.model.disabled = disabled
    this.thinking.disabled = disabled
    this.formSession.disabled = disabled
    this.taskInput.disabled = disabled
  }

  reset(): void {
    this.formSession.value = this.initialScript
    this.taskInput.value = this.initialTaskInput
    this.setDisabled(false)
  }

  private render(): void {
    if (this.mode.value === 'scripted') {
      this.formSession.placeholder = '粘贴或编辑脚本 JSON'
      this.root.replaceChildren(this.mode, this.formSession)
      return
    }
    const bar = this.document.createElement('div')
    if (bar.style) bar.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;'
    this.taskInput.placeholder = '告诉我你要完成什么（⌘/Ctrl + Enter 快速开始）'
    const thinkingLabel = this.document.createElement('label')
    if (thinkingLabel.style) thinkingLabel.style.cssText = 'display:flex;align-items:center;gap:4px;white-space:nowrap;border:1px solid #dbe2eb;border-radius:8px;padding:6px 8px;background:#f8fafc;color:#536070;font-size:12px;cursor:pointer;'
    thinkingLabel.textContent = '思考'
    thinkingLabel.append?.(this.thinking)
    this.thinking.disabled = this.model.value === 'glm-5.3-flashx'
    if (this.thinking.disabled) this.thinking.checked = true
    bar.append?.(this.mode, this.model, thinkingLabel)
    this.root.replaceChildren(bar, this.taskInput)
  }

  private option(document: Document, value: string, label: string): HTMLOptionElement {
    const option = document.createElement('option')
    option.value = value
    option.textContent = label
    return option
  }
}
