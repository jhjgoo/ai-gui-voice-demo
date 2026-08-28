import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'
import type {
  AvailableAction,
  ElementHandle,
  PageActionResult,
  PageObservation,
  RuntimePageAction,
} from '../../src/shared/page-protocol.js'
import {
  calculateMetrics,
  type BenchmarkCounts,
  type BenchmarkMetrics,
} from './metrics.js'

type FixtureFamily =
  | 'native'
  | 'aria'
  | 'semantic-free-repeated-card'
  | 'unique-tile'
  | 'portal'
  | 'custom-modal'
  | 'virtual-list'
  | 'contenteditable'
  | 'open-shadow-dom'
  | 'same-origin-iframe'

type ManifestEntry = {
  family: FixtureFamily
  label: string
  role?: string
  actions: AvailableAction[]
}

const manifest: ManifestEntry[] = [
  { family: 'native', label: 'P0 Native Button', role: 'button', actions: ['click', 'focus'] },
  { family: 'native', label: 'P0 Native Input', role: 'input', actions: ['click', 'input', 'focus'] },
  { family: 'native', label: 'P0 Native Select', role: 'select', actions: ['click', 'select', 'focus'] },
  { family: 'aria', label: 'P0 ARIA Option', role: 'option', actions: ['click', 'pressKey', 'focus'] },
  { family: 'semantic-free-repeated-card', label: 'P0 Card Alpha', actions: ['click'] },
  { family: 'semantic-free-repeated-card', label: 'P0 Card Beta', actions: ['click'] },
  { family: 'unique-tile', label: 'P0 Unique Tile', actions: ['click'] },
  { family: 'portal', label: 'P0 Portal Action', role: 'button', actions: ['click', 'focus'] },
  { family: 'custom-modal', label: 'P0 Open Modal', role: 'button', actions: ['click', 'focus'] },
  { family: 'custom-modal', label: 'P0 Modal Close', role: 'button', actions: ['click', 'focus'] },
  { family: 'virtual-list', label: 'P0 Virtual List', actions: ['scroll'] },
  { family: 'contenteditable', label: 'P0 Rich Text', actions: ['click', 'input', 'focus'] },
  { family: 'open-shadow-dom', label: 'P0 Shadow Action', role: 'button', actions: ['click', 'focus'] },
  { family: 'same-origin-iframe', label: 'P0 same-origin frame', role: 'iframe', actions: ['click', 'focus'] },
  { family: 'same-origin-iframe', label: 'P0 Frame Action', role: 'button', actions: ['click', 'focus'] },
]

type MechanicalStep = {
  label: string
  action: AvailableAction
  value?: string
  key?: 'Enter'
}

const mechanicalPlan: MechanicalStep[] = [
  { label: 'P0 Native Input', action: 'focus' },
  { label: 'P0 Native Input', action: 'input', value: 'P0 benchmark value' },
  { label: 'P0 Native Select', action: 'select', value: 'beta' },
  { label: 'P0 Native Button', action: 'click' },
  { label: 'P0 ARIA Option', action: 'click' },
  { label: 'P0 ARIA Option', action: 'pressKey', key: 'Enter' },
  { label: 'P0 Card Alpha', action: 'click' },
  { label: 'P0 Card Beta', action: 'click' },
  { label: 'P0 Unique Tile', action: 'click' },
  { label: 'P0 Portal Action', action: 'click' },
  { label: 'P0 Virtual List', action: 'scroll' },
  { label: 'P0 Rich Text', action: 'focus' },
  { label: 'P0 Rich Text', action: 'input', value: 'P0 rich value' },
  { label: 'P0 Shadow Action', action: 'click' },
  { label: 'P0 Frame Action', action: 'click' },
  { label: 'P0 Open Modal', action: 'click' },
  { label: 'P0 Modal Close', action: 'click' },
]

const runtimeBundle = resolve(process.cwd(), 'dist/ai-page-runtime.iife.js')

type WireResult = {
  status: string
  observation: PageObservation | null
  dispatch?: string
  effect?: string
  message?: string
}

const setupFixture = async (page: Page) => {
  await page.goto('/')
  await page.setContent('<!doctype html><html><head><title>P0 DOM Benchmark</title></head><body></body></html>')
  await page.evaluate(() => {
    document.body.style.cssText = 'margin:0;padding:24px;font:16px sans-serif;background:#fff;color:#111'
    const status = document.createElement('output')
    status.setAttribute('aria-label', 'P0 Visible State')
    status.style.cssText = 'display:block;white-space:pre-wrap;margin-bottom:16px'
    const record = (value: string) => { status.textContent += `${value}\n` }
    document.body.append(status)

    const nativeSection = document.createElement('section')
    const nativeButton = document.createElement('button')
    nativeButton.setAttribute('aria-label', 'P0 Native Button')
    nativeButton.textContent = 'P0 Native Button'
    nativeButton.addEventListener('click', () => record('native-clicked'))
    const nativeInputLabel = document.createElement('label')
    nativeInputLabel.textContent = 'P0 Native Input'
    const nativeInput = document.createElement('input')
    nativeInput.setAttribute('aria-label', 'P0 Native Input')
    nativeInputLabel.append(nativeInput)
    const nativeSelectLabel = document.createElement('label')
    nativeSelectLabel.textContent = 'P0 Native Select'
    const nativeSelect = document.createElement('select')
    nativeSelect.setAttribute('aria-label', 'P0 Native Select')
    nativeSelect.append(new Option('Alpha', 'alpha'), new Option('Beta', 'beta'))
    nativeSelectLabel.append(nativeSelect)
    nativeSection.append(nativeButton, nativeInputLabel, nativeSelectLabel)
    document.body.append(nativeSection)

    const ariaOption = document.createElement('div')
    ariaOption.setAttribute('role', 'option')
    ariaOption.setAttribute('aria-label', 'P0 ARIA Option')
    ariaOption.tabIndex = 0
    ariaOption.textContent = 'P0 ARIA Option'
    ariaOption.style.cssText = 'display:inline-block;border:1px solid;padding:8px;margin:8px'
    ariaOption.addEventListener('click', () => record('aria-clicked'))
    ariaOption.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') record('aria-entered')
    })
    document.body.append(ariaOption)

    const cardGroup = document.createElement('div')
    cardGroup.style.cssText = 'display:flex;gap:8px;margin:8px'
    for (const name of ['Alpha', 'Beta']) {
      const card = document.createElement('div')
      card.setAttribute('aria-label', `P0 Card ${name}`)
      card.textContent = `P0 Card ${name}`
      card.style.cssText = 'width:120px;border:1px solid;padding:12px;cursor:default'
      card.addEventListener('click', () => record(`card-${name.toLowerCase()}-clicked`))
      cardGroup.append(card)
    }
    document.body.append(cardGroup)

    const uniqueTile = document.createElement('div')
    uniqueTile.setAttribute('aria-label', 'P0 Unique Tile')
    uniqueTile.textContent = 'P0 Unique Tile'
    uniqueTile.style.cssText = 'display:inline-block;border:2px solid;padding:12px;margin:8px'
    uniqueTile.addEventListener('click', () => record('unique-clicked'))
    document.body.append(uniqueTile)

    const modalOpen = document.createElement('button')
    modalOpen.setAttribute('aria-label', 'P0 Open Modal')
    modalOpen.textContent = 'P0 Open Modal'
    document.body.append(modalOpen)

    const virtualList = document.createElement('div')
    virtualList.setAttribute('aria-label', 'P0 Virtual List')
    virtualList.style.cssText = 'height:60px;width:240px;overflow-y:auto;border:1px solid;margin:8px'
    const virtualBody = document.createElement('div')
    virtualBody.style.height = '320px'
    virtualBody.textContent = 'P0 Virtual rows'
    virtualList.append(virtualBody)
    virtualList.addEventListener('scroll', () => record('virtual-scrolled'), { once: true })
    document.body.append(virtualList)

    const richText = document.createElement('div')
    richText.contentEditable = 'true'
    richText.setAttribute('aria-label', 'P0 Rich Text')
    richText.style.cssText = 'min-height:32px;border:1px solid;padding:8px;margin:8px'
    document.body.append(richText)

    const shadowHost = document.createElement('div')
    const shadowButton = document.createElement('button')
    shadowButton.setAttribute('aria-label', 'P0 Shadow Action')
    shadowButton.textContent = 'P0 Shadow Action'
    shadowButton.addEventListener('click', () => record('shadow-clicked'))
    shadowHost.attachShadow({ mode: 'open' }).append(shadowButton)
    document.body.append(shadowHost)

    const frame = document.createElement('iframe')
    frame.title = 'P0 same-origin frame'
    document.body.append(frame)
    const frameButton = frame.contentDocument!.createElement('button')
    frameButton.setAttribute('aria-label', 'P0 Frame Action')
    frameButton.textContent = 'P0 Frame Action'
    frameButton.addEventListener('click', () => record('frame-clicked'))
    frame.contentDocument!.body.append(frameButton)

    const portalAction = document.createElement('button')
    portalAction.setAttribute('aria-label', 'P0 Portal Action')
    portalAction.textContent = 'P0 Portal Action'
    portalAction.style.cssText = 'position:fixed;right:24px;top:24px;z-index:20'
    portalAction.addEventListener('click', () => record('portal-clicked'))
    document.body.append(portalAction)

    const modal = document.createElement('div')
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-modal', 'true')
    modal.setAttribute('aria-label', 'P0 Custom Modal')
    modal.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:30;align-items:center;justify-content:center'
    const modalPanel = document.createElement('div')
    modalPanel.style.cssText = 'background:#fff;padding:24px;border:2px solid'
    const modalClose = document.createElement('button')
    modalClose.setAttribute('aria-label', 'P0 Modal Close')
    modalClose.textContent = 'P0 Modal Close'
    modalClose.addEventListener('click', () => {
      modal.style.display = 'none'
      record('modal-closed')
    })
    modalPanel.append(modalClose)
    modal.append(modalPanel)
    document.body.append(modal)
    modalOpen.addEventListener('click', () => {
      modal.style.display = 'flex'
      record('modal-opened')
    })

    const decorative = document.createElement('p')
    decorative.setAttribute('aria-label', 'P0 Decorative Copy')
    decorative.textContent = 'P0 Decorative Copy'
    const layout = document.createElement('div')
    layout.setAttribute('aria-label', 'P0 Large Layout')
    layout.textContent = 'P0 Large Layout'
    layout.style.cssText = 'width:90vw;height:180px'
    document.body.append(decorative, layout)
  })
}

const installPublicRuntime = async (page: Page) => {
  if (!readFileSync(runtimeBundle).length) throw new Error('Runtime bundle is empty')
  await page.evaluate(() => {
    class BenchmarkSocket {
      static current: BenchmarkSocket | undefined
      onopen: ((event: Event) => unknown) | null = null
      onmessage: ((event: MessageEvent<string>) => unknown) | null = null
      onclose: ((event: CloseEvent) => unknown) | null = null
      onerror: ((event: Event) => unknown) | null = null
      readonly sent: string[] = []
      constructor() {
        BenchmarkSocket.current = this
        queueMicrotask(() => this.onopen?.(new Event('open')))
      }
      send(message: string) { this.sent.push(message) }
      close() {}
      receive(message: unknown) {
        this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent<string>)
      }
    }
    window.WebSocket = BenchmarkSocket as unknown as typeof WebSocket
    ;(window as unknown as { P0BenchmarkSocket: typeof BenchmarkSocket }).P0BenchmarkSocket = BenchmarkSocket
  })
  await page.addScriptTag({ path: runtimeBundle })
  await page.evaluate(() => {
    ;(window as unknown as {
      MaycurAiPageRuntime: { init(options: { gatewayUrl: string }): unknown }
    }).MaycurAiPageRuntime.init({ gatewayUrl: 'ws://p0-benchmark.invalid/runtime' })
  })
  const runtimeRoot = page.locator('[data-maycur-ai-runtime="true"]')
  await runtimeRoot.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtimeRoot.getByLabel('执行模式').selectOption('agent')
  await runtimeRoot.getByLabel('任务描述').fill('运行 P0 通用 DOM 黑盒基准')
  await runtimeRoot.getByRole('button', { name: '开始执行' }).click()
  await page.waitForFunction(() => {
    const socket = (window as unknown as { P0BenchmarkSocket: { current?: { sent: string[] } } }).P0BenchmarkSocket.current
    return socket?.sent.some((frame) => JSON.parse(frame).type === 'page.register')
  })
  const pageId = await page.evaluate(() => {
    const socket = (window as unknown as { P0BenchmarkSocket: { current: { sent: string[] } } }).P0BenchmarkSocket.current
    return JSON.parse(socket.sent.find((frame) => JSON.parse(frame).type === 'page.register')!).pageId as string
  })
  await page.evaluate(({ registeredPageId }) => {
    const socket = (window as unknown as {
      P0BenchmarkSocket: { current: { receive(message: unknown): void } }
    }).P0BenchmarkSocket.current
    socket.receive({ protocolVersion: 3, messageId: 'p0-registered', type: 'page.registered', pageId: registeredPageId })
  }, { registeredPageId: pageId })
  return pageId
}

class PublicRuntimeHarness {
  private requestSequence = 0

  constructor(private readonly page: Page, private readonly pageId: string) {}

  async observe(): Promise<{ result: WireResult, durationMs: number }> {
    return this.request({ type: 'page.observe.request', payload: {} })
  }

  async execute(action: RuntimePageAction): Promise<{ result: WireResult, durationMs: number }> {
    return this.request({ type: 'page.execute.request', payload: { action } })
  }

  private async request(command: unknown): Promise<{ result: WireResult, durationMs: number }> {
    const requestId = `p0-request-${++this.requestSequence}`
    const startedAt = performance.now()
    await this.page.evaluate(({ commandValue, id, registeredPageId }) => {
      const socket = (window as unknown as {
        P0BenchmarkSocket: { current: { receive(message: unknown): void } }
      }).P0BenchmarkSocket.current
      socket.receive({
        protocolVersion: 3,
        messageId: `message-${id}`,
        type: 'tool.request',
        sessionId: 'p0-benchmark-session',
        pageId: registeredPageId,
        requestId: id,
        pageRevision: 0,
        payload: { command: commandValue },
      })
    }, { commandValue: command, id: requestId, registeredPageId: this.pageId })
    await this.page.waitForFunction((id) => {
      const socket = (window as unknown as { P0BenchmarkSocket: { current: { sent: string[] } } }).P0BenchmarkSocket.current
      return socket.sent.some((frame) => {
        const message = JSON.parse(frame)
        return message.type === 'tool.result' && message.requestId === id
      })
    }, requestId)
    const result = await this.page.evaluate((id) => {
      const socket = (window as unknown as { P0BenchmarkSocket: { current: { sent: string[] } } }).P0BenchmarkSocket.current
      const frame = socket.sent.find((value) => {
        const message = JSON.parse(value)
        return message.type === 'tool.result' && message.requestId === id
      })!
      return JSON.parse(frame).payload.result.payload.result as WireResult
    }, requestId)
    return { result, durationMs: performance.now() - startedAt }
  }
}

const keyFor = (label: string, action: AvailableAction) => `${label}::${action}`

const actionFor = (step: MechanicalStep, target: ElementHandle): RuntimePageAction => {
  if (step.action === 'input') return { type: 'input', target, value: step.value! }
  if (step.action === 'select') return { type: 'select', target, value: step.value! }
  if (step.action === 'scroll') return { type: 'scroll', target, direction: 'down', amount: 100 }
  if (step.action === 'pressKey') return { type: 'pressKey', target, key: step.key! }
  if (step.action === 'focus') return { type: 'focus', target }
  return { type: 'click', target }
}

export type DiscoveryMechanicalResult = {
  coveredFamilies: FixtureFamily[]
  counts: BenchmarkCounts
  metrics: BenchmarkMetrics
  latenciesMs: number[]
  observations: number
  candidatePairs: string[]
  mechanical: {
    actionTypes: AvailableAction[]
    failures: string[]
  }
}

export const runDiscoveryMechanicalBenchmark = async (page: Page): Promise<DiscoveryMechanicalResult> => {
  await setupFixture(page)
  const pageId = await installPublicRuntime(page)
  const runtime = new PublicRuntimeHarness(page, pageId)
  const observations: PageObservation[] = []
  const latenciesMs: number[] = []
  const initial = await runtime.observe()
  latenciesMs.push(initial.durationMs)
  if (initial.result.status !== 'succeeded' || !initial.result.observation) {
    throw new Error(`Initial public observation failed: ${initial.result.message ?? initial.result.status}`)
  }
  let current = initial.result.observation
  observations.push(current)
  const failures: string[] = []
  let successes = 0
  let clickAttempts = 0
  let falseClicks = 0

  for (const step of mechanicalPlan) {
    const target = current.elements.find((element) => element.accessibleName === step.label
      && element.availableActions?.includes(step.action))
    if (!target) {
      failures.push(`${step.action} ${step.label}: target/action was not discovered`)
      const refreshed = await runtime.observe()
      latenciesMs.push(refreshed.durationMs)
      if (refreshed.result.observation) {
        current = refreshed.result.observation
        observations.push(current)
      }
      continue
    }
    if (step.action === 'click') {
      clickAttempts += 1
      if (!manifest.some((entry) => entry.label === step.label && entry.actions.includes('click'))) falseClicks += 1
    }
    const execution = await runtime.execute(actionFor(step, target.handle))
    latenciesMs.push(execution.durationMs)
    if (execution.result.status === 'succeeded' && execution.result.dispatch === 'sent') successes += 1
    else failures.push(`${step.action} ${step.label}: ${execution.result.status} ${execution.result.message ?? ''}; target=${JSON.stringify({ tagName: target.tagName, role: target.role, value: target.value, choices: target.choices ?? [] })}`.trim())
    if (execution.result.observation) {
      current = execution.result.observation
      observations.push(current)
    }
  }

  const visibleState = await page.getByLabel('P0 Visible State').textContent() ?? ''
  const completionMarkers = [
    'native-clicked', 'aria-clicked', 'aria-entered', 'card-alpha-clicked', 'card-beta-clicked',
    'unique-clicked', 'portal-clicked', 'virtual-scrolled', 'shadow-clicked', 'frame-clicked',
    'modal-opened', 'modal-closed',
  ]
  const taskCompleted = completionMarkers.every((marker) => visibleState.includes(marker))
    && await page.getByLabel('P0 Native Input').inputValue() === 'P0 benchmark value'
    && await page.getByLabel('P0 Native Select').inputValue() === 'beta'
    && await page.getByLabel('P0 Rich Text').textContent() === 'P0 rich value'
    && await page.getByRole('dialog', { name: 'P0 Custom Modal' }).isHidden()

  const expected = new Set(manifest.flatMap((entry) => entry.actions.map((action) => keyFor(entry.label, action))))
  const output = new Set<string>()
  for (const observation of observations) {
    for (const element of observation.elements) {
      if (!element.accessibleName?.startsWith('P0 ')) continue
      for (const action of element.availableActions ?? []) output.add(keyFor(element.accessibleName, action))
    }
  }
  const discoveredExpected = [...expected].filter((key) => output.has(key)).length
  const executableCandidates = [...output].filter((key) => expected.has(key)).length
  const counts: BenchmarkCounts = {
    expectedDiscoveries: expected.size,
    discoveredExpected,
    outputCandidates: output.size,
    executableCandidates,
    mechanicalAttempts: mechanicalPlan.length,
    mechanicalSuccesses: successes,
    clickAttempts,
    falseClicks,
    taskAttempts: 1,
    completedTasks: taskCompleted ? 1 : 0,
  }
  return {
    coveredFamilies: [...new Set(manifest.map(({ family }) => family))],
    counts,
    metrics: calculateMetrics(counts),
    latenciesMs,
    observations: observations.length,
    candidatePairs: [...output].sort(),
    mechanical: { actionTypes: [...new Set(mechanicalPlan.map(({ action }) => action))], failures },
  }
}

export const applyDiscoveryRegressionInMemory = (
  result: DiscoveryMechanicalResult,
): DiscoveryMechanicalResult => {
  const maximumPassingDiscoveries = Math.ceil(result.counts.expectedDiscoveries * 0.9) - 1
  const counts = {
    ...result.counts,
    discoveredExpected: Math.min(result.counts.discoveredExpected, maximumPassingDiscoveries),
  }
  return { ...result, counts, metrics: calculateMetrics(counts) }
}
