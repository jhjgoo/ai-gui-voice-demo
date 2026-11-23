import { expect, test, type Page } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer as createHttpServer } from 'node:http'
import type { CollaborationOverlay } from '../../src/web/sdk-runtime/CollaborationOverlay.js'
import type { AnchoredUserQuestionPrompt, UserQuestionAnswer } from '../../src/web/sdk-runtime/AnchoredUserQuestionPrompt.js'
import type { LayoutRect } from '../../src/web/sdk-runtime/QuestionAnchorLayout.js'
import type { RuntimeMessage } from '../../src/shared/runtime-protocol.js'

declare global {
  interface Window {
    frontendRuntime: { destroy(): void }
    frontendSocket: { sent: RuntimeMessage[], receive(message: RuntimeMessage): void }
    frontendQuality: {
      overlay: CollaborationOverlay
      prompt?: AnchoredUserQuestionPrompt
      shadow: ShadowRoot
      answers: UserQuestionAnswer[]
      controls: string[]
      target?: LayoutRect
      resolutions: number
      delayTarget?: boolean
      resolvePending?: () => void
    }
  }
}

let server: ViteDevServer
let host: ReturnType<typeof createHttpServer>
let origin: string
let cacheDir: string
const pageErrors: string[] = []

test.beforeAll(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), 'frontend-quality-vite-'))
  server = await createServer({
    cacheDir: join(cacheDir, 'node_modules/.vite'),
    server: { middlewareMode: true, hmr: false },
    plugins: [{
      name: 'frontend-quality-fixture',
      resolveId(id) { if (id === '/__frontend_quality_antd') return '\0frontend-quality-antd' },
      load(id) {
        if (id !== '\0frontend-quality-antd') return
        return `import { createElement } from 'react'
          import { createRoot } from 'react-dom/client'
          import { Modal } from 'antd'
          export function mountAntd() {
            const host = document.createElement('div')
            document.body.append(host)
            createRoot(host).render(createElement(Modal, { open: true, title: '组件库模态框', footer: null },
              createElement('input', { 'aria-label': 'AntD 宿主输入' })))
          }`
      },
      configureServer(vite) {
        vite.middlewares.use('/__frontend_quality', (_request, response) => {
          response.setHeader('Content-Type', 'text/html; charset=utf-8')
          response.end('<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Frontend quality</title><body><button id="background">宿主背景</button><dialog id="outer"><input aria-label="宿主输入"><button>宿主按钮</button></dialog><dialog id="inner"><input aria-label="第二层输入"></dialog></body></html>')
        })
      },
    }],
  })
  host = createHttpServer(server.middlewares)
  await new Promise<void>(resolve => host.listen(0, '127.0.0.1', resolve))
  const address = host.address()
  if (!address || typeof address === 'string') throw new Error('Missing isolated Vite port')
  origin = `http://127.0.0.1:${address.port}`
})

test.afterAll(async () => {
  if (host) await new Promise<void>((resolve, reject) => host.close(error => error ? reject(error) : resolve()))
  await server?.close()
  if (cacheDir) await rm(cacheDir, { recursive: true, force: true })
})

test.beforeEach(async ({ page, browser }, testInfo) => {
  pageErrors.length = 0
  page.on('pageerror', error => pageErrors.push(error.message))
  testInfo.annotations.push({ type: 'browser', description: browser.version() }, { type: 'fixture', description: origin })
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
  await page.goto(`${origin}/__frontend_quality`)
})

test.afterEach(() => expect(pageErrors).toEqual([]))

const mount = async (page: Page) => page.evaluate(async () => {
  const path = '/src/web/sdk-runtime/CollaborationOverlay.ts'
  const { CollaborationOverlay } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/CollaborationOverlay.js')
  const root = document.createElement('div')
  root.dataset.maycurAiRuntime = 'true'
  document.body.append(root)
  const shadow = root.attachShadow({ mode: 'open' })
  const controls: string[] = []
  const overlay = new CollaborationOverlay(shadow, () => controls.push('start'), {
    formSession: '{}', taskInput: '本地界面验证',
  })
  overlay.setRunControls({
    pause: () => controls.push('pause'),
    resume: amendment => controls.push(`resume:${amendment ?? ''}`),
    cancel: () => controls.push('cancel'),
  })
  window.frontendQuality = { overlay, shadow, controls, answers: [], resolutions: 0 }
})

const ask = async (page: Page, options: boolean | number = false, anchored = false) => page.evaluate(async ({ options, anchored }) => {
  const path = '/src/web/sdk-runtime/AnchoredUserQuestionPrompt.ts'
  const { AnchoredUserQuestionPrompt } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/AnchoredUserQuestionPrompt.js')
  const fixture = window.frontendQuality
  fixture.prompt?.destroy()
  fixture.prompt = new AnchoredUserQuestionPrompt({
    document, shadowRoot: fixture.shadow,
    resolveTarget: async () => {
      fixture.resolutions += 1
      const target = fixture.target
      if (fixture.delayTarget) await new Promise<void>(resolve => { fixture.resolvePending = resolve })
      return target ? { status: 'succeeded', message: 'found', rect: target } : undefined
    },
    getReservedRects: () => fixture.overlay.getReservedRects(),
  })
  fixture.prompt.render({
    protocolVersion: 3, messageId: 'question', type: 'user.question', sessionId: 'session',
    questionId: 'answer', question: '请补充答案',
    options: Array.from({ length: typeof options === 'number' ? options : options ? 2 : 0 }, (_, index) => ({
      id: `option-${index}`, label: `选项 ${index + 1}`,
    })),
    allowFreeText: true,
    ...(anchored ? { target: { documentId: 'document', observationId: 'observation', pageRevision: 1, elementId: 'field' } } : {}),
  }, answer => fixture.answers.push(answer))
}, { options, anchored })

const modal = async (page: Page, id: string, open: boolean) => page.evaluate(({ id, open }) => {
  const dialog = document.getElementById(id)
  if (!(dialog instanceof HTMLDialogElement)) throw new Error(`Missing dialog ${id}`)
  if (open) dialog.showModal()
  else dialog.close()
}, { id, open })

for (const timing of ['before', 'after'] as const) {
  test(`native modal supports SDK initialized ${timing} opening, nesting, closing and destruction`, async ({ page }) => {
    if (timing === 'before') await mount(page)
    await modal(page, 'outer', true)
    if (timing === 'after') await mount(page)
    await ask(page)
    const input = page.locator('[data-maycur-ai-question-input]')
    await expect(input).toBeFocused()
    await input.fill('模态框中的答案')
    await page.locator('#background').evaluate(element => element.focus())
    await expect(input).toBeFocused()
    await expect(page.locator('#outer')).toHaveJSProperty('open', true)
    expect(await page.locator('#outer').evaluate(element => element.matches(':modal'))).toBe(true)
    await modal(page, 'inner', true)
    await expect(page.locator('#inner [data-maycur-ai-runtime]')).toHaveCount(1)
    await input.focus()
    await expect(input).toBeFocused()
    await expect(input).toHaveValue('模态框中的答案')
    await modal(page, 'inner', false)
    await expect(page.locator('#outer [data-maycur-ai-runtime]')).toHaveCount(1)
    await input.focus()
    await expect(input).toBeFocused()
    await page.getByRole('button', { name: '发送', exact: true }).dblclick()
    expect(await page.evaluate(() => window.frontendQuality.answers)).toEqual([
      { source: 'free_text', value: '模态框中的答案' },
    ])
    await modal(page, 'outer', false)
    await expect(page.locator('body > [data-maycur-ai-runtime]')).toHaveCount(1)
    await ask(page)
    await expect(input).toBeFocused()
    await page.evaluate(() => {
      window.frontendQuality.prompt?.destroy()
      window.frontendQuality.overlay.destroy()
      window.frontendQuality.shadow.host.remove()
    })
    await modal(page, 'outer', true)
    await expect(page.locator('[data-maycur-ai-runtime]')).toHaveCount(0)
    await page.getByRole('textbox', { name: '宿主输入', exact: true }).fill('宿主仍可操作')
  })
}

test('free text is hidden and unreachable until expanded and has a persistent visible label', async ({ page }) => {
  await mount(page)
  await ask(page, true)
  const input = page.locator('[data-maycur-ai-question-input]')
  await expect(input).toBeHidden()
  await input.evaluate(element => element.focus())
  await expect(input).not.toBeFocused()
  await page.getByRole('button', { name: '补充其他答案', exact: true }).click()
  await expect(input).toBeFocused()
  await expect(input).toHaveAccessibleName('补充其他答案')
  await input.fill('填写之后仍有标签')
  expect(await input.evaluate(element => Array.from((element as HTMLTextAreaElement).labels ?? []).map(label => ({
    text: label.textContent, visible: label.checkVisibility(),
  })))).toEqual([{ text: '补充其他答案', visible: true }])
  await page.getByRole('button', { name: '收起补充输入', exact: true }).click()
  await expect(input).toBeHidden()
  await page.getByRole('button', { name: '补充其他答案', exact: true }).click()
  await expect(input).toHaveValue('填写之后仍有标签')
  await page.getByRole('button', { name: '发送', exact: true }).dblclick()
  expect(await page.evaluate(() => window.frontendQuality.answers.length)).toBe(1)
})

test('first open and close put keyboard focus on visible controls', async ({ page }) => {
  await mount(page)
  const launcher = page.getByRole('button', { name: '打开 AI 协作', exact: true })
  await launcher.focus()
  await page.keyboard.press('Enter')
  const close = page.getByRole('button', { name: '关闭 AI 协作', exact: true })
  await expect(close).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(launcher).toBeFocused()
})

test('new and repeated execution statistics preserve controls, draft and selection', async ({ page }) => {
  await mount(page)
  await page.getByRole('button', { name: '打开 AI 协作', exact: true }).click()
  await page.getByLabel('执行模式').selectOption('agent')
  await page.getByRole('button', { name: '开始执行', exact: true }).click()
  await page.evaluate(() => window.frontendQuality.overlay.setTaskState('running'))
  const pause = page.getByRole('button', { name: '暂停协作', exact: true })
  await pause.focus()
  const append = async (sequence: number) => page.evaluate(sequence => {
    window.frontendQuality.overlay.appendActivity(`活动 ${sequence}`, {
      sequence, engine: 'llm_plan', jevCalls: 0, jevAccepted: 0, jevActions: 0,
      llmRecoverCalls: 0, llmPlanCalls: sequence, llmVerifyCalls: 0,
    })
  }, sequence)
  await append(1)
  await expect(pause).toBeFocused()
  await page.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
  await pause.focus()
  await append(2)
  await expect(pause).toBeFocused()
  await expect(page.locator('[data-maycur-ai-panel]')).toContainText('备值 2')
  await page.evaluate(() => window.frontendQuality.overlay.setTaskState('paused'))
  const draft = page.getByLabel('补充或修改当前任务')
  await draft.fill('保留输入草稿')
  await draft.evaluate(element => (element as HTMLTextAreaElement).setSelectionRange(2, 4))
  await append(3)
  await append(3)
  await page.evaluate(() => window.frontendQuality.overlay.setTaskState('paused'))
  await expect(draft).toBeFocused()
  await expect(draft).toHaveValue('保留输入草稿')
  expect(await draft.evaluate(element => [(element as HTMLTextAreaElement).selectionStart, (element as HTMLTextAreaElement).selectionEnd])).toEqual([2, 4])
  await expect(page.locator('[data-maycur-ai-panel]')).toContainText('备值 3')
  await page.getByRole('button', { name: '继续协作', exact: true }).click()
  expect(await page.evaluate(() => window.frontendQuality.controls)).toEqual(['start', 'resume:保留输入草稿'])
})

for (const forcedColors of ['none', 'active'] as const) {
  test(`settings text inputs retain keyboard outlines with forced colors ${forcedColors}`, async ({ page }) => {
    await page.emulateMedia({ forcedColors })
    await mount(page)
    await page.getByRole('button', { name: '打开 AI 协作', exact: true }).click()
    for (const name of ['脚本 JSON', '任务描述']) {
      if (name === '任务描述') await page.getByLabel('执行模式').selectOption('agent')
      const input = page.getByRole('textbox', { name, exact: true })
      await input.focus()
      expect(await input.evaluate(element => ({
        visible: element.matches(':focus-visible'),
        style: getComputedStyle(element).outlineStyle,
      }))).toEqual({ visible: true, style: 'solid' })
      if (forcedColors === 'none') {
        const contrast = await input.evaluate(element => {
          const channels = (getComputedStyle(element).outlineColor.match(/\d+/g) ?? []).slice(0, 3).map(Number)
          const linear = channels.map(value => value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4)
          const luminance = linear.reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index]!, 0)
          return 1.05 / (luminance + 0.05)
        })
        expect(contrast).toBeGreaterThanOrEqual(3)
      }
    }
  })
}

test('repositioning coalesces events, follows changed anchors, fits narrow screens and cancels on destroy', async ({ page }) => {
  await mount(page)
  await page.evaluate(() => { window.frontendQuality.target = { top: 80, left: 100, width: 160, height: 32 } })
  await ask(page, false, true)
  const layer = page.locator('[data-maycur-ai-question-layer]')
  await expect(layer).toHaveAttribute('data-placement', 'right')
  const burst = await page.evaluate(async () => {
    const fixture = window.frontendQuality
    const original = requestAnimationFrame.bind(window)
    let requests = 0
    window.requestAnimationFrame = callback => { requests += 1; return original(callback) }
    const before = fixture.resolutions
    fixture.target = { top: 150, left: 100, width: 160, height: 32 }
    for (let index = 0; index < 20; index += 1) {
      window.dispatchEvent(new Event('resize'))
      document.dispatchEvent(new Event('scroll'))
    }
    document.getElementById('background')?.setAttribute('data-updated', 'true')
    await new Promise(resolve => original(() => original(resolve)))
    window.requestAnimationFrame = original
    return { requests, resolutions: fixture.resolutions - before }
  })
  expect(burst).toEqual({ requests: 1, resolutions: 1 })
  await page.evaluate(() => {
    window.frontendQuality.target = undefined
    document.getElementById('background')?.remove()
  })
  await expect(layer).toHaveAttribute('data-placement', 'viewport-bottom')
  await page.getByRole('button', { name: '打开 AI 协作', exact: true }).click()
  await page.getByRole('button', { name: '开始执行', exact: true }).click()
  await page.evaluate(() => window.frontendQuality.overlay.setTaskState('running'))
  await page.setViewportSize({ width: 320, height: 640 })
  await expect.poll(async () => {
    const box = await layer.boundingBox()
    return !!box && box.x >= 0 && box.x + box.width <= 320 && box.y >= 0 && box.y + box.height <= 640
  }).toBe(true)
  const questionBox = await layer.boundingBox()
  const workbenchBox = await page.locator('[data-maycur-ai-compact]').boundingBox()
  expect(questionBox!.y + questionBox!.height).toBeLessThan(workbenchBox!.y)
  expect(await page.evaluate(async () => {
    const fixture = window.frontendQuality
    const before = fixture.resolutions
    window.dispatchEvent(new Event('resize'))
    fixture.prompt?.destroy()
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return fixture.resolutions - before
  })).toBe(0)
  await expect(layer).toHaveCount(0)
})

test('baseline expense form uses a real viewport modal, dismisses and reopens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`${origin}/?fixture=baseline&adapter=off`)
  const open = page.getByRole('button', { name: '添加费用明细', exact: true })
  await open.click()
  const dialog = page.locator('dialog')
  expect(await dialog.evaluate(element => element.matches(':modal'))).toBe(true)
  await page.locator('input[name="title"]').evaluate(element => element.focus())
  await expect(page.locator('input[name="title"]')).not.toBeFocused()
  const box = await dialog.boundingBox()
  expect(box).toMatchObject({ x: 0, y: 0, width: 320, height: 640 })
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(open).toBeFocused()
  await open.click()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await open.click()
  await page.getByLabel('金额', { exact: true }).fill('12')
  await page.getByRole('button', { name: '保存明细', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  expect(await page.evaluate(() => {
    const state = window.__DEMO_ACCEPTANCE_STATE__
    return state && 'details' in state ? state.details.length : undefined
  })).toBe(1)
})

test('AntD modal and no-modal neighbor allow question answers without host focus theft', async ({ page }) => {
  await page.evaluate(async () => {
    const path = '/__frontend_quality_antd'
    const { mountAntd } = await import(/* @vite-ignore */ path) as { mountAntd(): void }
    mountAntd()
  })
  await expect(page.getByRole('textbox', { name: 'AntD 宿主输入' })).toBeVisible()
  await mount(page)
  await ask(page)
  const input = page.locator('[data-maycur-ai-question-input]')
  await expect(input).toBeFocused()
  await input.fill('组件库中的答案')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.frontendQuality.answers)).toEqual([{ value: '组件库中的答案', source: 'free_text' }])
})

for (const atomicMove of [true, false]) {
  test(`modal ownership follows open order and survives host removal, atomic move ${atomicMove}`, async ({ page }) => {
    if (!atomicMove) await page.evaluate(() => Object.defineProperty(Element.prototype, 'moveBefore', { value: undefined, configurable: true }))
    await modal(page, 'inner', true)
    await modal(page, 'outer', true)
    await mount(page)
    await expect(page.locator('#outer [data-maycur-ai-runtime]')).toHaveCount(1)
    await ask(page)
    const input = page.locator('[data-maycur-ai-question-input]')
    await input.fill('保留根节点和草稿')
    await modal(page, 'outer', false)
    await expect(page.locator('#inner [data-maycur-ai-runtime]')).toHaveCount(1)
    await input.focus()
    await expect(input).toBeFocused()
    await expect(input).toHaveValue('保留根节点和草稿')
    await page.locator('#inner').evaluate(element => element.remove())
    await expect(page.locator('body > [data-maycur-ai-runtime]')).toHaveCount(1)
    await input.focus()
    await expect(input).toBeFocused()
    await expect(input).toHaveValue('保留根节点和草稿')
  })
}

test('events during an asynchronous anchor read trigger a fresh read', async ({ page }) => {
  await mount(page)
  await page.evaluate(() => { window.frontendQuality.target = { top: 80, left: 100, width: 160, height: 32 } })
  await ask(page, false, true)
  await expect(page.locator('[data-maycur-ai-question-target]')).toHaveCount(1)
  await page.evaluate(() => {
    window.frontendQuality.delayTarget = true
    window.dispatchEvent(new Event('resize'))
  })
  await expect.poll(() => page.evaluate(() => !!window.frontendQuality.resolvePending)).toBe(true)
  await page.evaluate(() => {
    const fixture = window.frontendQuality
    fixture.target = undefined
    window.dispatchEvent(new Event('resize'))
    fixture.delayTarget = false
    fixture.resolvePending?.()
  })
  await expect(page.locator('[data-maycur-ai-question-target]')).toHaveCount(0)
  await expect(page.locator('[data-maycur-ai-question-layer]')).toHaveAttribute('data-placement', 'viewport-bottom')
  expect(await page.evaluate(() => window.frontendQuality.resolutions)).toBe(3)
})

for (const lifecycle of ['replace', 'destroy'] as const) {
  test(`late question anchor results cannot resurrect a prompt after ${lifecycle}`, async ({ page }) => {
    await mount(page)
    await page.evaluate(() => {
      window.frontendQuality.target = { top: 80, left: 100, width: 160, height: 32 }
      window.frontendQuality.delayTarget = true
    })
    await ask(page, false, true)
    await expect.poll(() => page.evaluate(() => !!window.frontendQuality.resolvePending)).toBe(true)
    if (lifecycle === 'replace') await ask(page)
    else await page.evaluate(() => window.frontendQuality.prompt?.destroy())
    await page.evaluate(async () => {
      window.frontendQuality.resolvePending?.()
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    await expect(page.locator('[data-maycur-ai-question-target]')).toHaveCount(0)
    await expect(page.locator('[data-maycur-ai-question-layer]')).toHaveCount(lifecycle === 'replace' ? 1 : 0)
  })
}

const startRuntime = async (page: Page) => {
  await page.evaluate(async () => {
    class LocalSocket {
      onopen: ((event: Event) => unknown) | null = null
      onmessage: ((event: MessageEvent<string>) => unknown) | null = null
      onclose: ((event: CloseEvent) => unknown) | null = null
      onerror: ((event: Event) => unknown) | null = null
      sent: RuntimeMessage[] = []
      constructor() {
        window.frontendSocket = this
        queueMicrotask(() => this.onopen?.(new Event('open')))
      }
      send(frame: string) { this.sent.push(JSON.parse(frame) as RuntimeMessage) }
      close() {}
      receive(message: RuntimeMessage) { this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(message) })) }
    }
    window.WebSocket = LocalSocket as unknown as typeof WebSocket
    const path = '/src/web/sdk-runtime/iife-entry.ts'
    const { init } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/iife-entry.js')
    window.frontendRuntime = init({ gatewayUrl: 'ws://local-fixture.invalid/runtime', logLevel: 'silent', defaults: { taskInput: '本地协作界面验证' } })
  })
  await page.getByRole('button', { name: '打开 AI 协作', exact: true }).click()
  await page.getByLabel('执行模式').selectOption('agent')
  await page.getByRole('button', { name: '开始执行', exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.frontendSocket?.sent.some(frame => frame.type === 'page.register'))).toBe(true)
  await page.evaluate(() => {
    const socket = window.frontendSocket
    const registration = socket.sent.find(frame => frame.type === 'page.register')
    if (!registration || registration.type !== 'page.register') throw new Error('Missing registration')
    socket.receive({ protocolVersion: 3, messageId: 'registered', type: 'page.registered', pageId: registration.pageId })
    socket.receive({ protocolVersion: 3, messageId: 'offered', type: 'task.offered', taskId: 'task', summary: '本地协作界面验证' })
    socket.receive({ protocolVersion: 3, messageId: 'executing', type: 'task.status', sessionId: 'session', status: 'executing' })
  })
}

const runtimeQuestion = async (page: Page) => page.evaluate(() => window.frontendSocket.receive({
  protocolVersion: 3, messageId: 'question', type: 'user.question', sessionId: 'session', questionId: 'question',
  question: '源入口问题', options: [], allowFreeText: true,
}))

test('source entry keeps SDK excluded from observation and takeover after modal reparenting', async ({ page }) => {
  await startRuntime(page)
  await modal(page, 'outer', true)
  await runtimeQuestion(page)
  const input = page.locator('[data-maycur-ai-question-input]')
  await expect(input).toBeFocused()
  await input.fill('同一根节点下的回答')
  await page.getByRole('button', { name: '发送', exact: true }).dblclick()
  expect(await page.evaluate(() => window.frontendSocket.sent.filter(frame => frame.type === 'user.answer'))).toEqual([
    expect.objectContaining({ questionId: 'question', value: '同一根节点下的回答', source: 'free_text' }),
  ])
  expect(await page.evaluate(() => window.frontendSocket.sent.filter(frame => frame.type === 'user.takeover'))).toEqual([])
  await page.evaluate(() => {
    const socket = window.frontendSocket
    const registration = socket.sent.find(frame => frame.type === 'page.register')
    if (!registration || registration.type !== 'page.register') throw new Error('Missing registration')
    socket.receive({
      protocolVersion: 3, messageId: 'observe', type: 'tool.request', sessionId: 'session', requestId: 'observe',
      pageId: registration.pageId, pageRevision: 0, payload: { command: { type: 'page.observe.request', payload: {} } },
    })
  })
  await expect.poll(() => page.evaluate(() => window.frontendSocket.sent.some(frame => frame.type === 'tool.result'))).toBe(true)
  const observation = await page.evaluate(() => JSON.stringify(window.frontendSocket.sent.find(frame => frame.type === 'tool.result')))
  expect(observation).toContain('宿主输入')
  expect(observation).not.toContain('补充其他答案')
  expect(observation).not.toContain('源入口问题')
  await page.getByRole('textbox', { name: '宿主输入', exact: true }).fill('用户手动修改')
  expect(await page.evaluate(() => window.frontendSocket.sent.filter(frame => frame.type === 'user.takeover').length)).toBe(1)
  await page.evaluate(() => window.frontendRuntime.destroy())
  await expect(page.locator('[data-maycur-ai-runtime]')).toHaveCount(0)
  expect(await page.locator('#outer').evaluate(element => element.matches(':modal'))).toBe(true)
  await modal(page, 'outer', false)
  await modal(page, 'outer', true)
  await expect(page.locator('[data-maycur-ai-runtime]')).toHaveCount(0)
})

test('source entry removes unanswered questions on every terminal status', async ({ page }) => {
  await startRuntime(page)
  for (const status of ['ready_for_submit', 'failed', 'cancelled'] as const) {
    await runtimeQuestion(page)
    await expect(page.locator('[data-maycur-ai-question-layer]')).toHaveCount(1)
    await page.evaluate(status => window.frontendSocket.receive({
      protocolVersion: 3, messageId: status, type: 'task.status', sessionId: 'session', status,
    }), status)
    await expect(page.locator('[data-maycur-ai-question-layer]')).toHaveCount(0)
  }
  await page.evaluate(() => window.frontendRuntime.destroy())
})

for (const count of [2, 4, 5]) {
  test(`user.question retains ${count} exact options and emits one identity-bound answer`, async ({ page }) => {
    await mount(page)
    await ask(page, count)
    if (count > 2) await page.locator('[data-maycur-ai-question-more-toggle]').click()
    const option = page.locator(`[data-maycur-ai-question-option="option-${count - 1}"]`)
    await expect(option).toHaveText(`选项 ${count}`)
    await option.dblclick()
    await page.evaluate(() => window.frontendQuality.overlay.appendActivity('回答后的进度'))
    expect(await page.evaluate(() => window.frontendQuality.answers)).toEqual([
      { source: 'option', optionId: `option-${count - 1}`, value: `选项 ${count}` },
    ])
  })
}
