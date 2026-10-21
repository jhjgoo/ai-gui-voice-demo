import type { JevModel } from '../../shared/protocol.js'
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
  private readonly jevModel: HTMLSelectElement
  private readonly thinking: HTMLInputElement
  private readonly gate: HTMLInputElement
  private readonly formSession: HTMLTextAreaElement
  private readonly taskInput: HTMLTextAreaElement
  private readonly initialScript: string
  private readonly initialTaskInput: string

  constructor(private readonly document: Document, defaults: ExecutionSettingsDefaults = {}) {
    this.initialScript = defaults.formSession ?? ''
    this.initialTaskInput = defaults.taskInput ?? ''
    this.root = document.createElement('section')
    this.root.style.cssText = 'display:grid;gap:10px;margin-top:14px;'
    this.mode = document.createElement('select')
    this.mode.setAttribute('aria-label', '执行模式')
    this.mode.append(
      this.option(document, 'scripted', '脚本模式'),
      this.option(document, 'agent', 'Agent 模式'),
      this.option(document, 'jev', 'JEV 模式'),
    )
    this.mode.value = 'scripted'
    this.mode.style.cssText = 'width:100%;border:1px solid #dbe2eb;border-radius:8px;padding:8px 10px;background:#fff;color:#35415a;font:inherit;'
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
    this.model.style.cssText = 'flex:1;min-width:0;border:1px solid #dbe2eb;border-radius:8px;padding:8px;background:#fff;color:#35415a;font:inherit;'
    this.model.addEventListener('change', () => this.render())
    this.model.addEventListener('change', () => {
      this.thinking.checked = this.model.value === 'glm-5.3-flashx'
    })
    this.jevModel = document.createElement('select')
    this.jevModel.setAttribute('aria-label', 'JEV 模型')
    this.jevModel.append(this.option(document, 'jev-1.13.0', 'TypeSafe Jev 1.13'), this.option(document, 'bocha-jev-v1', '博查 Jev v1'), this.option(document, 'decision-model-preview', '阿里云决策模型（预览）'))
    this.jevModel.value = 'jev-1.13.0'
    this.jevModel.style.cssText = this.model.style.cssText
    this.thinking = document.createElement('input')
    this.thinking.type = 'checkbox'
    this.thinking.setAttribute('aria-label', '启用思考')
    this.thinking.style.cssText = 'accent-color:#5362e5;'
    this.thinking.checked = this.model.value === 'glm-5.3-flashx'
    this.gate = document.createElement('input')
    this.gate.type = 'checkbox'
    this.gate.setAttribute('aria-label', '启用 JEV Gate 风控')
    this.gate.style.cssText = 'accent-color:#5362e5;'
    this.gate.addEventListener('change', () => this.render())
    this.formSession = document.createElement('textarea')
    this.formSession.setAttribute('aria-label', '脚本 JSON')
    this.formSession.value = this.initialScript
    this.formSession.style.cssText = 'width:100%;min-height:128px;resize:vertical;border:1px solid #cfd6e5;border-radius:9px;padding:10px;color:#41506a;background:#fff;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;outline:none;'
    this.taskInput = document.createElement('textarea')
    this.taskInput.setAttribute('aria-label', '任务描述')
    this.taskInput.value = this.initialTaskInput
    this.taskInput.style.cssText = 'width:100%;min-height:96px;resize:vertical;border:1px solid #cfd6e5;border-radius:9px;padding:10px;color:#41506a;background:#fff;font:14px/1.55 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;outline:none;'
    this.render()
  }

  getValue(): RuntimeExecutionOptions {
    if (this.mode.value === 'scripted') {
      if (!this.formSession.value.trim()) throw new Error('请输入脚本 JSON')
      return { mode: 'scripted', formSession: this.formSession.value, gateEnabled: this.gate.checked,
        ...(this.gate.checked ? { jevModel: this.jevModel.value as JevModel } : {}) }
    }
    if (!this.taskInput.value.trim()) throw new Error('请输入任务描述')
    return {
      mode: this.mode.value as 'agent' | 'jev',
      model: this.model.value as Extract<RuntimeExecutionOptions, { mode: 'agent' | 'jev' }>['model'],
      thinking: this.thinking.checked,
      gateEnabled: this.gate.checked,
      ...(this.mode.value === 'jev' || this.gate.checked ? { jevModel: this.jevModel.value as JevModel } : {}),
      taskInput: this.taskInput.value.trim(),
    }
  }

  setDisabled(disabled: boolean): void {
    this.mode.disabled = disabled
    this.model.disabled = disabled
    this.jevModel.disabled = disabled
    this.thinking.disabled = disabled
    this.gate.disabled = disabled
    this.formSession.disabled = disabled
    this.taskInput.disabled = disabled
  }

  reset(): void {
    this.formSession.value = this.initialScript
    this.taskInput.value = this.initialTaskInput
    this.setDisabled(false)
  }

  private render(): void {
    const modeLabel = this.documentLabel('执行方式', this.mode)
    this.root.replaceChildren(modeLabel)
    const gateLabel = this.document.createElement('label')
    gateLabel.style.cssText = 'display:flex;align-items:center;gap:6px;color:#536070;font-size:12px;'
    gateLabel.textContent = 'JEV Gate 风控（逐动作判断重复与风险）'
    gateLabel.append(this.gate)
    if (this.mode.value === 'scripted') {
      this.formSession.placeholder = '粘贴或编辑脚本 JSON'
      this.root.append(gateLabel)
      if (this.gate.checked) this.root.append(this.documentLabel('JEV 模型', this.jevModel))
      this.root.append(this.formSession)
      return
    }
    this.taskInput.placeholder = this.mode.value === 'jev'
      ? '告诉我你要完成什么，JEV 会快速执行，DeepSeek 负责规划和回退。'
      : '告诉我你要完成什么，我会在当前页面协助操作。'
    const settings = this.document.createElement('div')
    settings.style.cssText = 'display:flex;gap:8px;align-items:center;'
    const thinkingLabel = this.document.createElement('label')
    thinkingLabel.style.cssText = 'display:flex;align-items:center;gap:5px;white-space:nowrap;border:1px solid #dbe2eb;border-radius:8px;padding:8px;color:#536070;font-size:12px;'
    thinkingLabel.textContent = '思考'
    thinkingLabel.append(this.thinking)
    this.thinking.disabled = this.model.value === 'glm-5.3-flashx'
    if (this.thinking.disabled) this.thinking.checked = true
    settings.append(this.model, thinkingLabel)
    this.root.append(settings, gateLabel)
    if (this.mode.value === 'jev' || this.gate.checked) this.root.append(this.documentLabel('JEV 模型', this.jevModel))
    this.root.append(this.taskInput)
  }

  private documentLabel(label: string, control: HTMLElement): HTMLLabelElement {
    const element = this.document.createElement('label')
    element.style.cssText = 'display:grid;gap:6px;color:#657386;font-size:12px;font-weight:600;'
    element.textContent = label
    element.append(control)
    return element
  }

  private option(document: Document, value: string, label: string): HTMLOptionElement {
    const option = document.createElement('option')
    option.value = value
    option.textContent = label
    return option
  }
}
