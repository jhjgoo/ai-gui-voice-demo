import { expect, it, vi } from 'vitest'
import { CollaborationOverlay } from '../src/web/sdk-runtime/CollaborationOverlay.js'

class FakeElement {
  readonly children: FakeElement[] = []
  readonly dataset: Record<string, string> = {}
  readonly style = { cssText: '' }
  readonly attributes = new Map<string, string>()
  readonly listeners = new Map<string, Array<() => void>>()
  textContent = ''
  hidden = false
  disabled = false
  checked = false
  type = ''
  value = ''
  placeholder = ''
  id = ''
  scrollTop = 0
  scrollHeight = 0
  parentNode: FakeElement | undefined
  onclick: (() => void) | null = null

  get firstElementChild() {
    return this.children[0]
  }

  constructor(readonly tagName: string) {}

  append(...nodes: FakeElement[]) {
    for (const node of nodes) {
      node.remove()
      node.parentNode = this
    }
    this.children.push(...nodes)
    this.scrollHeight += nodes.length
  }

  replaceChildren(...nodes: FakeElement[]) {
    for (const node of nodes) node.parentNode = this
    this.children.splice(0, this.children.length, ...nodes)
  }

  remove() {
    if (!this.parentNode) return
    const index = this.parentNode.children.indexOf(this)
    if (index >= 0) this.parentNode.children.splice(index, 1)
    this.parentNode = undefined
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, value)
  }

  addEventListener(type: string, listener: () => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  querySelector(selector: string): FakeElement | null {
    const match = selector.match(/^\[data-([a-z-]+)="true"\]$/)
    if (!match) return null
    const key = match[1]!.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())
    if (this.dataset[key]) return this
    for (const child of this.children) {
      const found = child.querySelector(selector)
      if (found) return found
    }
    return null
  }

  querySelectorAll(selector: string): FakeElement[] {
    const tags = selector.split(',').map((item) => item.trim().toUpperCase())
    return [
      ...(tags.includes(this.tagName.toUpperCase()) ? [this] : []),
      ...this.children.flatMap((child) => child.querySelectorAll(selector)),
    ]
  }

  click() {
    this.onclick?.()
    for (const listener of this.listeners.get('click') ?? []) listener()
  }

  change() {
    for (const listener of this.listeners.get('change') ?? []) listener()
  }
}

const text = (element: FakeElement): string => [element.textContent, ...element.children.map(text)].join('')
const launcher = (root: FakeElement) => root.querySelector('[data-maycur-ai-launcher="true"]')!
const panel = (root: FakeElement) => root.querySelector('[data-maycur-ai-panel="true"]')
const openPanel = (root: FakeElement) => {
  launcher(root).click()
  return panel(root)!
}
const scriptedJson = JSON.stringify({
  sessionId: 'scripted-session', revision: 0,
  form: { platform: 'maycur-demo', formType: 'expense', schemaVersion: '1' },
  fields: [], subforms: [], status: 'confirmed',
})
const setScriptedJson = (root: FakeElement) => {
  find(root, (item) => item.attributes.get('aria-label') === '脚本 JSON')!.value = scriptedJson
}
const find = (element: FakeElement, predicate: (item: FakeElement) => boolean): FakeElement | undefined => {
  if (predicate(element)) return element
  for (const child of element.children) {
    const found = find(child, predicate)
    if (found) return found
  }
  return undefined
}

const createShadowRoot = (desktop: boolean) => {
  const document = {
    createElement: (tagName: string) => new FakeElement(tagName),
    defaultView: {
      matchMedia: vi.fn(() => ({ matches: desktop })),
    },
  }
  const shadowRoot = new FakeElement('#shadow-root') as unknown as ShadowRoot
  Object.assign(shadowRoot, { ownerDocument: document })
  return { shadowRoot, document }
}

it('compact workbench starts on acceptance and respects manual expansion', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement
  openPanel(root)
  setScriptedJson(root)
  find(root, e => e.textContent === '开始执行')!.click()
  expect(root.querySelector('[data-maycur-ai-compact="true"]')).toBeNull()
  overlay.setTaskState('running')
  expect(root.querySelector('[data-maycur-ai-compact="true"]')).not.toBeNull()
  overlay.appendActivity('第一步\n证据')
  overlay.appendActivity('第二步\n模型用量：调用 #2；耗时 1.2s；输入 123 tokens；输出 45 tokens；')
  const compact = root.querySelector('[data-maycur-ai-compact="true"]')!
  expect(text(compact)).toContain('第二步')
  expect(text(compact)).not.toContain('第一步')
  expect(text(compact)).not.toContain('tokens')
  find(root, e => e.attributes.get('aria-label') === '展开 AI 协作')!.click()
  overlay.setTaskState('running')
  expect(panel(root)).not.toBeNull()
  expect(text(panel(root)!)).toContain('第一步')
  expect(text(panel(root)!)).toContain('Tokens：123 / 45')
})

it('initially renders only an accessible floating launcher', () => {
  const { shadowRoot, document } = createShadowRoot(true)
  const onStart = vi.fn()
  const overlay = new CollaborationOverlay(shadowRoot, onStart)

  const root = shadowRoot as unknown as FakeElement
  expect(root.querySelector('[data-maycur-ai-launcher="true"]')).toMatchObject({
    tagName: 'button',
    attributes: expect.any(Map),
  })
  expect(root.querySelector('[data-maycur-ai-launcher="true"]')?.attributes.get('aria-label')).toBe('打开 AI 协作')
  expect(root.querySelector('[data-maycur-ai-panel="true"]')).toBeNull()
  expect(root.querySelector('[data-maycur-ai-overlay="true"]')).toBeNull()
  expect(document.defaultView.matchMedia).not.toHaveBeenCalled()
  expect(onStart).not.toHaveBeenCalled()

  overlay.destroy()
})

it('compact controls do not repeat across activity updates and preserve terminal state', () => {
  const { shadowRoot } = createShadowRoot(true)
  const start = vi.fn(), pause = vi.fn(), resume = vi.fn()
  const overlay = new CollaborationOverlay(shadowRoot, start)
  const root = shadowRoot as unknown as FakeElement
  openPanel(root); setScriptedJson(root)
  find(root, e => e.textContent === '开始执行')!.click()
  overlay.setRunControls({ pause, resume, cancel: vi.fn() })
  overlay.setTaskState('running')
  const compact = root.querySelector('[data-maycur-ai-compact="true"]')!
  find(compact, e => e.attributes.get('aria-label') === '暂停协作')!.click()
  overlay.appendActivity('进度更新')
  expect(find(compact, e => e.attributes.get('aria-label') === '暂停协作')!.disabled).toBe(true)
  find(compact, e => e.attributes.get('aria-label') === '暂停协作')!.click()
  expect(pause).toHaveBeenCalledTimes(1)
  overlay.setTaskState('paused')
  find(compact, e => e.attributes.get('aria-label') === '继续协作')!.click()
  overlay.appendActivity('其他进度')
  find(compact, e => e.attributes.get('aria-label') === '继续协作')!.click()
  expect(resume).toHaveBeenCalledTimes(1)
  overlay.setTaskFailed('连接中断')
  overlay.appendActivity('正在填写：金额')
  expect(text(compact)).toContain('连接中断')
  expect(text(compact)).not.toContain('正在填写：金额')
  expect(start).toHaveBeenCalledTimes(1)
})

it.each(['ready', 'failed', 'cancelled'] as const)('compact %s keeps its terminal message after late activity and resets for a new run', state => {
  const { shadowRoot } = createShadowRoot(true)
  const reset = vi.fn(), start = vi.fn()
  const overlay = new CollaborationOverlay(shadowRoot, start)
  overlay.setResetHandler(reset)
  const root = shadowRoot as unknown as FakeElement
  openPanel(root); setScriptedJson(root)
  find(root, e => e.textContent === '开始执行')!.click()
  overlay.setTaskState('running')
  overlay.appendActivity('任务 A')
  overlay.setTaskState(state)
  overlay.appendActivity('晚到：正在执行')
  const compact = root.querySelector('[data-maycur-ai-compact="true"]')!
  expect(text(compact)).not.toContain('晚到：正在执行')
  find(compact, e => e.attributes.get('aria-label') === '展开 AI 协作')!.click()
  find(panel(root)!, e => e.textContent === '开始新任务')!.click()
  expect(reset).toHaveBeenCalledTimes(1)
  expect(text(panel(root)!)).not.toContain('任务 A')
  find(panel(root)!, e => e.textContent === '开始执行')!.click()
  overlay.setTaskState('running')
  expect(root.querySelector('[data-maycur-ai-compact="true"]')).not.toBeNull()
  expect(start).toHaveBeenCalledTimes(2)
})

it('compact view switches preserve 200 activities without task commands and destroy is final', () => {
  const { shadowRoot } = createShadowRoot(true)
  const pause = vi.fn(), resume = vi.fn(), cancel = vi.fn()
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  overlay.setRunControls({ pause, resume, cancel })
  const root = shadowRoot as unknown as FakeElement
  openPanel(root); setScriptedJson(root)
  find(root, e => e.textContent === '开始执行')!.click()
  overlay.setTaskState('running')
  for (let i = 1; i <= 200; i++) overlay.appendActivity(`活动 ${i}`)
  find(root, e => e.attributes.get('aria-label') === '展开 AI 协作')!.click()
  const feed = panel(root)!.querySelector('[data-activity-feed="true"]')!
  expect(feed.children).toHaveLength(200)
  expect(text(feed.children[0]!)).toBe('活动 1')
  expect(text(feed.children[199]!)).toBe('活动 200')
  find(root, e => e.attributes.get('aria-label') === '收缩 AI 协作')!.click()
  expect(pause).not.toHaveBeenCalled(); expect(resume).not.toHaveBeenCalled(); expect(cancel).not.toHaveBeenCalled()
  overlay.destroy(); overlay.appendActivity('迟到'); overlay.setTaskState('running')
  expect(root.querySelector('[data-maycur-ai-compact="true"]')).toBeNull()
  expect(panel(root)).toBeNull()
})

it('opens and closes the floating panel without removing its launcher', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement

  const opened = openPanel(root)
  expect(opened.tagName).toBe('aside')
  expect(opened.style.cssText).toContain('border:1px solid')
  expect(opened.style.cssText).toContain('box-shadow:')
  expect(opened.style.cssText).toContain('safe-area-inset-bottom')
  expect(find(root, (item) => item.tagName === 'style')?.textContent).toContain('button:focus-visible')
  find(opened, (item) => item.attributes.get('aria-label') === '关闭 AI 协作')!.click()

  expect(panel(root)).toBeNull()
  expect(launcher(root)).toBeDefined()
  overlay.destroy()
})

it('shows only raw script JSON for scripted execution and locks it after start', () => {
  const { shadowRoot } = createShadowRoot(true)
  const onStart = vi.fn()
  const overlay = new CollaborationOverlay(shadowRoot, onStart)
  const root = shadowRoot as unknown as FakeElement
  const opened = openPanel(root)
  const script = find(opened, (item) => item.attributes.get('aria-label') === '脚本 JSON')!

  expect(script).toBeDefined()
  expect(find(opened, (item) => item.attributes.get('aria-label') === '模型')).toBeUndefined()
  expect(find(opened, (item) => item.attributes.get('aria-label') === '任务描述')).toBeUndefined()
  script.value = scriptedJson
  find(opened, (item) => item.textContent === '开始执行')!.click()

  expect(onStart).toHaveBeenCalledWith({ mode: 'scripted', formSession: scriptedJson, gateEnabled: false })
  expect(script.disabled).toBe(true)
  overlay.destroy()
})

it('shows taskInput and model settings only for Agent execution', () => {
  const { shadowRoot } = createShadowRoot(true)
  const onStart = vi.fn()
  const overlay = new CollaborationOverlay(shadowRoot, onStart)
  const root = shadowRoot as unknown as FakeElement
  const opened = openPanel(root)
  const mode = find(opened, (item) => item.attributes.get('aria-label') === '执行模式')!
  mode.value = 'agent'
  mode.change()
  const model = find(panel(root)!, (item) => item.attributes.get('aria-label') === '模型')!
  const thinking = find(panel(root)!, (item) => item.attributes.get('aria-label') === '启用思考')!
  const gate = find(panel(root)!, (item) => item.attributes.get('aria-label') === '启用 JEV Gate 风控')!
  const taskInput = find(panel(root)!, (item) => item.attributes.get('aria-label') === '任务描述')!

  expect(find(panel(root)!, (item) => item.attributes.get('aria-label') === '脚本 JSON')).toBeUndefined()
  model.value = 'mimo-v2.6-pro-ultraspeed'
  thinking.checked = true
  gate.checked = true
  taskInput.value = '填写客户拜访费用报销单'
  find(panel(root)!, (item) => item.textContent === '开始执行')!.click()

  expect(onStart).toHaveBeenCalledWith({
    mode: 'agent', model: 'mimo-v2.6-pro-ultraspeed', thinking: true, gateEnabled: true, jevModel: 'jev-1.13.0', taskInput: '填写客户拜访费用报销单',
  })
  expect(model.disabled).toBe(true)
  expect(thinking.disabled).toBe(true)
  expect(gate.disabled).toBe(true)
  expect(taskInput.disabled).toBe(true)
  overlay.destroy()
})

it('keeps high-speed models non-thinking unless GLM is selected', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement
  openPanel(root)
  const mode = find(panel(root)!, (item) => item.attributes.get('aria-label') === '执行模式')!
  mode.value = 'agent'
  mode.change()
  const model = find(panel(root)!, (item) => item.attributes.get('aria-label') === '模型')!
  const thinking = find(panel(root)!, (item) => item.attributes.get('aria-label') === '启用思考')!
  model.value = 'qwen3.8-flash'
  model.change()
  expect(thinking.checked).toBe(false)
  model.value = 'glm-5.3-flashx'
  model.change()
  expect(thinking.checked).toBe(true)
  expect(thinking.disabled).toBe(true)
  model.value = 'qwen3.8-flash'
  model.change()
  expect(thinking.checked).toBe(false)
  overlay.destroy()
})

it.each(['bocha-jev-v1', 'decision-model-preview'])('preserves selected decision provider %s for the next run', (decisionModel) => {
  const { shadowRoot } = createShadowRoot(true)
  const onStart = vi.fn()
  const overlay = new CollaborationOverlay(shadowRoot, onStart)
  const root = shadowRoot as unknown as FakeElement
  const opened = openPanel(root)
  const mode = find(opened, (item) => item.attributes.get('aria-label') === '执行模式')!

  expect(text(mode)).toContain('JEV 模式')
  mode.value = 'jev'
  mode.change()
  const jevModel = find(panel(root)!, (item) => item.attributes.get('aria-label') === 'JEV 模型')!
  expect(text(jevModel)).toContain('博查 Jev v1')
  expect(text(jevModel)).toContain('阿里云决策模型')
  jevModel.value = decisionModel
  const taskInput = find(panel(root)!, (item) => item.attributes.get('aria-label') === '任务描述')!
  taskInput.value = '填写客户拜访费用报销单'
  find(panel(root)!, (item) => item.textContent === '开始执行')!.click()

  expect(onStart).toHaveBeenCalledWith({
    mode: 'jev', model: 'deepseek-v4-pro', thinking: false, gateEnabled: false, jevModel: decisionModel, taskInput: '填写客户拜访费用报销单',
  })
  expect(text(panel(root)!)).toContain('执行设置：JEV / deepseek-v4-pro / 不思考')

  overlay.setTaskState('ready')
  find(panel(root)!, (item) => item.textContent === '开始新任务')!.click()
  expect(mode.value).toBe('jev')
  expect(find(panel(root)!, (item) => item.attributes.get('aria-label') === '任务描述')).toBeDefined()
  overlay.destroy()
})

it('distinguishes selected JEV mode from the latest execution engine and absolute counters', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement
  const opened = openPanel(root)
  const mode = find(opened, (item) => item.attributes.get('aria-label') === '执行模式')!
  mode.value = 'jev'
  mode.change()
  find(panel(root)!, (item) => item.attributes.get('aria-label') === '任务描述')!.value = '填写费用单'
  find(panel(root)!, (item) => item.textContent === '开始执行')!.click()

  expect(text(panel(root)!)).toContain('当前执行：统计不可用')
  overlay.appendActivity('JEV 正在执行', {
    sequence: 2, engine: 'jev', jevCalls: 3, jevAccepted: 2, jevActions: 5,
    jevDispatched: 6, jevReadbacks: 5, jevFallbacks: 1,
    llmPlanCalls: 1, llmRecoverCalls: 0, llmVerifyCalls: 0,
  })
  expect(text(panel(root)!)).toContain('当前执行：Jev')
  expect(text(panel(root)!)).toContain('Jev：调用 3，判断采用 2，动作发送 6，回读完成 5，转交恢复 1')
  expect(text(panel(root)!)).toContain('LLM：备值 1，恢复 0，核对 0')

  overlay.appendActivity('重复的恢复消息', {
    sequence: 2, engine: 'llm_recover', jevCalls: 4, jevAccepted: 3, jevActions: 6,
    llmPlanCalls: 1, llmRecoverCalls: 1, llmVerifyCalls: 0, reasonCode: 'DUPLICATE',
  })
  overlay.appendActivity('迟到的恢复消息', {
    sequence: 1, engine: 'llm_recover', jevCalls: 1, jevAccepted: 1, jevActions: 1,
    llmPlanCalls: 1, llmRecoverCalls: 1, llmVerifyCalls: 0, reason: '不应覆盖',
  })
  expect(text(panel(root)!)).toContain('当前执行：Jev')
  expect(text(panel(root)!)).not.toContain('DUPLICATE')
  expect(text(panel(root)!)).not.toContain('不应覆盖')

  overlay.setTaskState('ready')
  expect(text(panel(root)!)).toContain('Jev：调用 3，判断采用 2，动作发送 6，回读完成 5，转交恢复 1')
  find(panel(root)!, (item) => item.textContent === '开始新任务')!.click()
  find(panel(root)!, (item) => item.attributes.get('aria-label') === '任务描述')!.value = '下一张费用单'
  find(panel(root)!, (item) => item.textContent === '开始执行')!.click()
  expect(text(panel(root)!)).toContain('当前执行：统计不可用')
  overlay.destroy()
})

it('keeps pause and amendment nodes stable during statistics and duplicate state updates', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn(), { taskInput: '本地验证' })
  const root = shadowRoot as unknown as FakeElement
  const opened = openPanel(root)
  const mode = find(opened, item => item.attributes.get('aria-label') === '执行模式')!
  mode.value = 'agent'
  mode.change()
  find(opened, item => item.textContent === '开始执行')!.click()
  overlay.setTaskState('running')
  const compact = root.querySelector('[data-maycur-ai-compact="true"]')!
  const pause = find(compact, item => item.attributes.get('aria-label') === '暂停协作')
  const snapshot = {
    sequence: 1, engine: 'llm_plan' as const, jevCalls: 0, jevAccepted: 0, jevActions: 0,
    llmRecoverCalls: 0, llmPlanCalls: 1, llmVerifyCalls: 0,
  }
  overlay.appendActivity('新统计', snapshot)
  expect(find(compact, item => item.attributes.get('aria-label') === '暂停协作')).toBe(pause)
  find(compact, item => item.attributes.get('aria-label') === '展开 AI 协作')!.click()
  overlay.setTaskState('paused')
  const amendment = find(opened, item => item.attributes.get('aria-label') === '补充或修改当前任务')
  overlay.appendActivity('另一统计', { ...snapshot, sequence: 2, llmPlanCalls: 2 })
  overlay.setTaskState('paused')
  expect(find(opened, item => item.attributes.get('aria-label') === '补充或修改当前任务')).toBe(amendment)
  expect(text(opened)).toContain('备值 2')
})

it('keeps a running task after the panel is closed and reopened', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement
  const opened = openPanel(root)
  setScriptedJson(opened)
  find(opened, (item) => item.textContent === '开始执行')!.click()
  overlay.renderOffer('任务')
  overlay.setTaskState('running')
  find(root, item => item.attributes.get('aria-label') === '展开 AI 协作')!.click()
  find(panel(root)!, (item) => item.attributes.get('aria-label') === '收缩 AI 协作')!.click()

  expect(launcher(root).dataset.taskState).toBe('running')
  expect(launcher(root).attributes.get('aria-label')).toBe('打开 AI 协作，协作进行中')
  expect(find(root, (item) => item.tagName === 'style')?.textContent).toContain('button[data-maycur-ai-launcher][data-task-state=running]::after')
  expect(panel(root)?.hidden).toBe(true)
  expect(text(openPanel(root))).toContain('正在协作')
  overlay.destroy()
})

it('renders a direct end collaboration button beside the primary pause control', () => {
  const { shadowRoot, document } = createShadowRoot(true)
  const onPause = vi.fn()
  const onCancel = vi.fn()
  const confirm = vi.fn(() => true)
  Object.assign(document.defaultView, { confirm })
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement
  find(openPanel(root), (item) => item.textContent === '开始执行')!.click()
  overlay.setRunControls({ pause: onPause, resume: vi.fn(), cancel: onCancel })
  overlay.setTaskState('running')

  const opened = panel(root)!
  expect(find(opened, (item) => item.textContent === '⋯')).toBeUndefined()
  find(opened, (item) => item.textContent === '暂停协作')!.click()
  find(opened, (item) => item.textContent === '取消任务')!.click()

  expect(onPause).toHaveBeenCalledOnce()
  expect(confirm).toHaveBeenCalledWith('结束本次协作？已完成的页面操作不会被撤销。')
  expect(onCancel).toHaveBeenCalledOnce()
})

it('renders an offered summary without a second execute gate', () => {
  const { shadowRoot } = createShadowRoot(false)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())

  overlay.renderOffer('填写北京差旅报销单')

  const root = openPanel(shadowRoot as unknown as FakeElement)
  expect(text(root)).toContain('填写北京差旅报销单')
  expect(text(root)).not.toContain('接收并执行')
})

it('shows only server activity text and retains the complete task activity history', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  overlay.renderOffer('任务')

  for (let index = 1; index <= 21; index += 1) overlay.appendActivity(`已填写字段 ${index}`)

  const root = openPanel(shadowRoot as unknown as FakeElement)
  const activity = root.children.find((child) => child.dataset.activityFeed === 'true')!
  expect(activity.children).toHaveLength(21)
  expect(text(activity.children[0]!)).toBe('已填写字段 1')
  expect(text(activity)).toContain('已填写字段 21')
  expect(text(root)).not.toContain('reasoning')
})

it('positions a long activity timeline at its newest entry by default', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  overlay.renderOffer('任务')

  for (let index = 1; index <= 21; index += 1) overlay.appendActivity(`已填写字段 ${index}`)

  const root = openPanel(shadowRoot as unknown as FakeElement)
  const activity = root.children.find((child) => child.dataset.activityFeed === 'true')!
  expect(activity.scrollHeight).toBeGreaterThan(0)
  expect(activity.scrollTop).toBe(activity.scrollHeight)
})

it('renders an activity title and its verifiable detail as separate timeline content', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  overlay.appendActivity('正在操作：费用明细 1/2\n打开明细弹框，录入高铁票')

  const root = openPanel(shadowRoot as unknown as FakeElement)
  const entry = root.children.find((child) => child.dataset.activityFeed === 'true')!.children[0]!
  expect(entry.children[0]).toMatchObject({ tagName: 'strong', textContent: '正在操作：费用明细 1/2' })
  expect(entry.children[1]).toMatchObject({ textContent: '打开明细弹框，录入高铁票' })
})

it('renders model usage as compact title metadata', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  overlay.appendActivity('正在观察页面\n模型用量：调用 #1；耗时 1.2s；输入 5,057 tokens；输出 37 tokens；累计 5,094 tokens；上下文 2 条')

  const root = openPanel(shadowRoot as unknown as FakeElement)
  const entry = root.children.find((child) => child.dataset.activityFeed === 'true')!.children[0]!
  expect(entry.children[0]).toMatchObject({
    tagName: 'strong', textContent: '正在观察页面 | 耗时：1.2s · Tokens：5,057 / 37',
  })
  expect(entry.children).toHaveLength(1)
})

it('renders model usage after action evidence as compact title metadata', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  overlay.appendActivity('正在点击：新建费用\n证据：native / native-element\n模型用量：调用 #2；耗时 2.1s；输入 24,408 tokens；输出 175 tokens；累计 29,678 tokens；上下文 4 条')

  const root = openPanel(shadowRoot as unknown as FakeElement)
  const entry = root.children.find((child) => child.dataset.activityFeed === 'true')!.children[0]!
  expect(entry.children[0]).toMatchObject({
    tagName: 'strong', textContent: '正在点击：新建费用 | 耗时：2.1s · Tokens：24,408 / 175',
  })
  expect(entry.children[1]).toMatchObject({ textContent: '证据：native / native-element' })
})

it('renders model usage after completion summary as compact title metadata', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  overlay.appendActivity('已完成页面协作\n已完成 1 项页面操作；请在原页面检查后自行提交\n模型用量：调用 #4；耗时 10.4s；输入 120,522 tokens；输出 883 tokens；累计 120,988 tokens；上下文 8 条')

  const root = openPanel(shadowRoot as unknown as FakeElement)
  const entry = root.children.find((child) => child.dataset.activityFeed === 'true')!.children[0]!
  expect(entry.children[0]).toMatchObject({
    tagName: 'strong', textContent: '已完成页面协作 | 耗时：10.4s · Tokens：120,522 / 883',
  })
  expect(entry.children[1]).toMatchObject({ textContent: '已完成 1 项页面操作；请在原页面检查后自行提交' })
})

it('renders transfer bytes in title metadata when token usage is unavailable', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  overlay.appendActivity('正在观察页面\n模型用量：调用 #1；耗时 1.2s；输入 1.9 KiB；输出 1.2 KiB；Token 用量未返回；上下文 2 条')

  const root = openPanel(shadowRoot as unknown as FakeElement)
  const entry = root.children.find((child) => child.dataset.activityFeed === 'true')!.children[0]!
  expect(entry.children[0]).toMatchObject({
    tagName: 'strong', textContent: '正在观察页面 | 耗时：1.2s · 传输：1.9 KiB / 1.2 KiB',
  })
  expect(entry.children).toHaveLength(1)
})

it('keeps a failed model call reason beneath compact title metadata', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  overlay.appendActivity('模型调用失败\n模型用量：调用 #1；耗时 1.2s；输入 1.9 KiB；输出未产生；请求失败：context length exceeded；上下文 2 条')

  const root = openPanel(shadowRoot as unknown as FakeElement)
  const entry = root.children.find((child) => child.dataset.activityFeed === 'true')!.children[0]!
  expect(entry.children[0]).toMatchObject({
    tagName: 'strong', textContent: '模型调用失败 | 耗时：1.2s · 请求失败',
  })
  expect(entry.children[1]).toMatchObject({ textContent: '请求失败：context length exceeded' })
})

it('maps running, paused, ready, and failed task states to user-visible status', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement
  const opened = openPanel(root)
  setScriptedJson(opened)
  const start = find(opened, (item) => item.textContent === '开始执行')!
  start.click()
  overlay.renderOffer('任务')

  overlay.setTaskState('running')
  expect(text(panel(root)!)).toContain('正在协作')
  overlay.setTaskState('waiting_user')
  expect(text(panel(root)!)).toContain('等待你处理后继续协作')
  overlay.setTaskState('ready')
  expect(text(panel(root)!)).toContain('已准备好，请在页面中提交')
})

it('keeps a failed task visible with its reason until the user starts a new task', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement
  const opened = openPanel(root)
  setScriptedJson(opened)
  find(opened, (item) => item.textContent === '开始执行')!.click()
  overlay.renderOffer('填写费用报销单')

  overlay.setTaskFailed('页面状态不确定，请检查日期字段')

  expect(text(panel(root)!)).toContain('协作未完成')
  expect(text(panel(root)!)).toContain('页面状态不确定，请检查日期字段')
  expect(find(panel(root)!, (item) => item.textContent === '开始执行')).toBeUndefined()
  expect(find(panel(root)!, (item) => item.textContent === '开始新任务')).toBeDefined()
  overlay.destroy()
})

it('leaves only an explicit continue action for a paused task', () => {
  const { shadowRoot } = createShadowRoot(true)
  const onResume = vi.fn()
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement
  find(openPanel(root), (item) => item.textContent === '开始执行')!.click()
  overlay.renderOffer('任务')

  overlay.setTaskState('waiting_user', onResume)

  const resume = panel(root)!.children.find((child) => child.textContent === '继续协作')!
  resume.click()
  resume.click()
  expect(onResume).toHaveBeenCalledOnce()
})

it('keeps the configured resume control when a task is normally paused', () => {
  const { shadowRoot } = createShadowRoot(true)
  const resume = vi.fn()
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement
  find(openPanel(root), (item) => item.textContent === '开始执行')!.click()
  overlay.renderOffer('任务')
  overlay.setRunControls({ pause: vi.fn(), resume, cancel: vi.fn() })

  overlay.setTaskState('paused')

  find(panel(root)!, (item) => item.textContent === '继续协作')!.click()
  expect(resume).toHaveBeenCalledOnce()
})

it('restores a clean clickable start entry after an offered task fails', () => {
  const { shadowRoot } = createShadowRoot(true)
  const onStart = vi.fn()
  const overlay = new CollaborationOverlay(shadowRoot, onStart)
  overlay.renderOffer('任务')
  const root = shadowRoot as unknown as FakeElement
  const currentPanel = openPanel(root)

  overlay.setTaskState('idle')

  expect(text(panel(root)!)).toContain('开始执行')
  expect(text(panel(root)!)).not.toContain('接收并执行')
  setScriptedJson(panel(root)!)
  find(panel(root)!, (item) => item.textContent === '开始执行')!.click()
  expect(onStart).toHaveBeenCalledOnce()
})

it('constrains the activity timeline and keeps the floating panel scrollable', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement
  const opened = openPanel(root)
  const styles = find(root, (item) => item.tagName === 'style')!.textContent

  expect(styles).toContain('max-height:240px')
  expect(styles).toContain('overflow-y:auto')
  expect(opened.style.cssText).toContain('max-height:calc(100vh - 92px)')
  expect(opened.style.cssText).toContain('overflow-y:auto')
  overlay.destroy()
})
