import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

const runtimeBundle = resolve(process.cwd(), 'dist/ai-page-runtime.iife.js')
const fixtureFormSession = readFileSync(resolve(process.cwd(), 'fixtures/form-session.json'), 'utf8')
const agentCoreUrl = process.env.PLAYWRIGHT_AGENT_CORE_URL!

const scriptedFormSession = (sessionId: string, title: string, description: string) => {
  const session = JSON.parse(fixtureFormSession)
  session.sessionId = sessionId
  session.fields.find(({ fieldCode }: { fieldCode: string }) => fieldCode === 'expense_title').value = title
  session.subforms[0].rows[0].fields.find(({ fieldCode }: { fieldCode: string }) => fieldCode === 'description').value = description
  return JSON.stringify(session)
}

type Injection = 'static' | 'dynamic'

const initRuntime = async (page: Page, injection: Injection) => {
  if (injection === 'static') {
    await page.addScriptTag({ path: runtimeBundle })
  } else {
    await page.evaluate(async (bundlePath) => {
      await new Promise<void>((resolveScript, rejectScript) => {
        const script = document.createElement('script')
        script.src = `/@fs/${bundlePath}`
        script.onload = () => resolveScript()
        script.onerror = () => rejectScript(new Error('Runtime IIFE did not load'))
        document.head.append(script)
      })
    }, runtimeBundle)
  }

  await page.evaluate((gatewayUrl) => {
    window.MaycurAiPageRuntime?.init({
      gatewayUrl,
      bootstrapToken: 'demo-bootstrap-token-for-e2e-tests',
    })
  }, agentCoreUrl.replace('http', 'ws') + '/runtime')
}

const expectFilledExpense = async (page: Page) => {
  await expect(page.getByLabel('报销标题')).toHaveValue('上海客户交流差旅报销')
  await expect(page.getByLabel('法人实体')).toHaveValue('每刻科技')
  await expect(page.getByLabel('费用承担部门')).toHaveValue('华东销售部')
  await expect(page.getByLabel('项目')).toHaveValue('客户 A 交付项目')
  await expect(page.getByLabel('币种')).toHaveValue('人民币')
  await expect(page.getByText('交通费 · 2026-08-12 · 268 · 高铁票')).toBeVisible()
  await expect(page.getByText('餐饮费 · 2026-08-13 · 186 · 客户工作餐')).toBeVisible()
  await expect(page.getByText('已提交报销单')).toHaveCount(0)
}

test('repeated bookmark initialization keeps one runtime root and can inject again after destroy', async ({ page }) => {
  await page.goto('/')
  await page.addScriptTag({ path: runtimeBundle })

  const result = await page.evaluate((gatewayUrl) => {
    const init = window.MaycurAiPageRuntime!.init
    const launcherCount = () => [...document.querySelectorAll<HTMLElement>('[data-maycur-ai-runtime="true"]')]
      .reduce((count, root) => count + (root.shadowRoot?.querySelectorAll('[data-maycur-ai-launcher="true"]').length ?? 0), 0)
    const first = init({ gatewayUrl })
    const repeated = init({ gatewayUrl })
    const initial = {
      sameHandle: first === repeated,
      roots: document.querySelectorAll('[data-maycur-ai-runtime="true"]').length,
      launchers: launcherCount(),
    }
    first.destroy()
    const later = init({ gatewayUrl })
    const reinjected = {
      freshHandle: later !== first,
      roots: document.querySelectorAll('[data-maycur-ai-runtime="true"]').length,
      launchers: launcherCount(),
    }
    later.destroy()
    return { initial, reinjected }
  }, agentCoreUrl.replace('http', 'ws') + '/runtime')

  expect(result.initial).toEqual({ sameHandle: true, roots: 1, launchers: 1 })
  expect(result.reinjected).toEqual({ freshHandle: true, roots: 1, launchers: 1 })
})

test('IIFE reports an unconfirmed effect as executed and can use its refreshed option handle', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const trigger = document.createElement('button')
    trigger.type = 'button'
    trigger.setAttribute('aria-label', 'Open city chooser')
    trigger.addEventListener('click', () => {
      const option = document.createElement('button')
      option.type = 'button'
      option.setAttribute('aria-label', '杭州市')
      option.textContent = '杭州市'
      option.addEventListener('click', () => { document.body.dataset.city = '杭州' })
      document.body.append(option)
    })
    document.body.append(trigger)
  })
  await page.addScriptTag({ path: runtimeBundle })
  await page.evaluate(() => {
    class FakeSocket {
      static current: FakeSocket | undefined
      onopen: ((event: Event) => unknown) | null = null
      onmessage: ((event: MessageEvent<string>) => unknown) | null = null
      onclose: ((event: CloseEvent) => unknown) | null = null
      onerror: ((event: Event) => unknown) | null = null
      readonly sent: string[] = []

      constructor() {
        FakeSocket.current = this
        queueMicrotask(() => this.onopen?.(new Event('open')))
      }
      send(message: string) { this.sent.push(message) }
      close() {}
      receive(message: unknown) { this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent<string>) }
    }
    window.WebSocket = FakeSocket as unknown as typeof WebSocket
    window.MaycurAiPageRuntime!.init({ gatewayUrl: 'ws://gateway.test/runtime' })
    ;(window as unknown as { RuntimeTestSocket: typeof FakeSocket }).RuntimeTestSocket = FakeSocket
  })

  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtime.getByLabel('执行模式').selectOption('agent')
  await runtime.getByLabel('任务描述').fill('选择杭州')
  await runtime.getByRole('button', { name: '开始执行' }).click()

  await expect.poll(() => page.evaluate(() => {
    const socket = (window as unknown as { RuntimeTestSocket: { current?: { sent: string[] } } }).RuntimeTestSocket.current
    return socket?.sent.some((frame) => JSON.parse(frame).type === 'page.register') ?? false
  })).toBe(true)
  await page.evaluate(() => {
    const socket = (window as unknown as { RuntimeTestSocket: { current: { sent: string[], receive(message: unknown): void } } }).RuntimeTestSocket.current
    const pageId = JSON.parse(socket.sent.find((frame) => JSON.parse(frame).type === 'page.register')!).pageId
    socket.receive({ protocolVersion: 3, messageId: 'registered', type: 'page.registered', pageId })
    socket.receive({ protocolVersion: 3, messageId: 'offered', type: 'task.offered', taskId: 'task-1', summary: '选择杭州' })
    socket.receive({
      protocolVersion: 3, messageId: 'observe', type: 'tool.request', sessionId: 'session-1', pageId, requestId: 'observe-1', pageRevision: 0,
      payload: { command: { type: 'page.observe.request', payload: {} } },
    })
  })
  await expect.poll(() => page.evaluate(() => {
    const socket = (window as unknown as { RuntimeTestSocket: { current: { sent: string[] } } }).RuntimeTestSocket.current
    return socket.sent.some((frame) => JSON.parse(frame).type === 'tool.result' && JSON.parse(frame).requestId === 'observe-1')
  })).toBe(true)
  await page.evaluate(() => {
    const socket = (window as unknown as { RuntimeTestSocket: { current: { sent: string[], receive(message: unknown): void } } }).RuntimeTestSocket.current
    const observed = JSON.parse(socket.sent.find((frame) => JSON.parse(frame).type === 'tool.result' && JSON.parse(frame).requestId === 'observe-1')!)
    const trigger = observed.payload.result.payload.result.observation.elements.find((element: { accessibleName?: string }) => element.accessibleName === 'Open city chooser')
    socket.receive({
      protocolVersion: 3, messageId: 'click-trigger', type: 'tool.request', sessionId: 'session-1', pageId: observed.pageId, requestId: 'click-trigger-1', pageRevision: 0,
      payload: { command: { type: 'page.execute.request', payload: { action: {
        type: 'click', target: trigger.handle,
        expectedEffect: { kind: 'state', target: trigger.handle, key: 'expanded', equals: true },
      } } } },
    })
  })
  await expect.poll(() => page.evaluate(() => {
    const socket = (window as unknown as { RuntimeTestSocket: { current: { sent: string[] } } }).RuntimeTestSocket.current
    return socket.sent.some((frame) => JSON.parse(frame).type === 'tool.result' && JSON.parse(frame).requestId === 'click-trigger-1')
  })).toBe(true)
  const actionResult = await page.evaluate(() => {
    const socket = (window as unknown as { RuntimeTestSocket: { current: { sent: string[] } } }).RuntimeTestSocket.current
    return JSON.parse(socket.sent.find((frame) => JSON.parse(frame).type === 'tool.result' && JSON.parse(frame).requestId === 'click-trigger-1')!)
  })
  expect(actionResult.payload.result.payload.result).toMatchObject({ status: 'succeeded', effect: 'not-observed' })

  await page.evaluate(() => {
    const socket = (window as unknown as { RuntimeTestSocket: { current: { sent: string[], receive(message: unknown): void } } }).RuntimeTestSocket.current
    const action = JSON.parse(socket.sent.find((frame) => JSON.parse(frame).type === 'tool.result' && JSON.parse(frame).requestId === 'click-trigger-1')!)
    const option = action.payload.result.payload.result.observation.elements.find((element: { accessibleName?: string }) => element.accessibleName === '杭州市')
    socket.receive({
      protocolVersion: 3, messageId: 'executed', type: 'activity.append', sessionId: 'session-1',
      activity: { id: 'activity-1', kind: 'action', text: '已执行：点击 Open city chooser\n预期变化尚未从 DOM 确认，正基于最新页面继续判断', at: new Date().toISOString() },
    })
    socket.receive({
      protocolVersion: 3, messageId: 'click-option', type: 'tool.request', sessionId: 'session-1', pageId: action.pageId, requestId: 'click-option-1', pageRevision: 0,
      payload: { command: { type: 'page.execute.request', payload: { action: { type: 'click', target: option.handle } } } },
    })
  })
  await runtime.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
  await expect(runtime.getByText('已执行：点击 Open city chooser')).toBeVisible()
  await expect(runtime.getByText('预期变化尚未从 DOM 确认，正基于最新页面继续判断')).toBeVisible()
  await expect(runtime.getByText('Expected DOM effect was not observed')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.body.dataset.city)).toBe('杭州')
})

test('user questions stay outside the compact workbench and resume through the runtime client', async ({ page }) => {
  await page.goto('/')
  await page.addScriptTag({ path: runtimeBundle })
  await page.evaluate(() => {
    class FakeSocket {
      static current: FakeSocket | undefined
      onopen: ((event: Event) => unknown) | null = null
      onmessage: ((event: MessageEvent<string>) => unknown) | null = null
      onclose: ((event: CloseEvent) => unknown) | null = null
      onerror: ((event: Event) => unknown) | null = null
      readonly sent: string[] = []

      constructor() {
        FakeSocket.current = this
        queueMicrotask(() => this.onopen?.(new Event('open')))
      }
      send(message: string) { this.sent.push(message) }
      close() {}
      receive(message: unknown) { this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent<string>) }
    }
    window.WebSocket = FakeSocket as unknown as typeof WebSocket
    window.MaycurAiPageRuntime!.init({ gatewayUrl: 'ws://gateway.test/runtime' })
    ;(window as unknown as { RuntimeTestSocket: typeof FakeSocket }).RuntimeTestSocket = FakeSocket
  })

  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtime.getByLabel('执行模式').selectOption('agent')
  await runtime.getByLabel('任务描述').fill('选择差旅项目')
  await runtime.getByRole('button', { name: '开始执行' }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { RuntimeTestSocket: { current?: unknown } }).RuntimeTestSocket.current !== undefined)).toBe(true)
  await page.evaluate(() => {
    const socket = (window as unknown as { RuntimeTestSocket: { current: { receive(message: unknown): void } } }).RuntimeTestSocket.current
    socket.receive({
      protocolVersion: 3, messageId: 'offer-1', type: 'task.offered', taskId: 'task-1', summary: '选择差旅项目',
    })
  })
  await expect(runtime.locator('[data-maycur-ai-compact="true"]')).toBeVisible()
  await page.evaluate(() => {
    const socket = (window as unknown as { RuntimeTestSocket: { current: { receive(message: unknown): void } } }).RuntimeTestSocket.current
    socket.receive({
      protocolVersion: 3,
      messageId: 'question-1',
      type: 'user.question',
      sessionId: 'session-1',
      questionId: 'project',
      question: '这笔差旅费应归属哪个项目？',
      options: [
        { id: 'shanghai', label: '上海客户交流', description: '客户、城市和费用类型与最近 3 笔一致', recommended: true },
        { id: 'beijing', label: '北京客户交流' },
      ],
      allowFreeText: true,
      purpose: 'input',
    })
  })

  const layer = runtime.locator('[data-maycur-ai-question-layer="true"]')
  const compact = runtime.locator('[data-maycur-ai-compact="true"]')
  await expect(layer).toBeVisible()
  await expect(compact).toContainText('AI · 等待你处理')
  await expect(compact).not.toContainText('这笔差旅费应归属哪个项目？')
  await expect(compact).not.toContainText('上海客户交流')
  await layer.locator('[data-maycur-ai-question-option="shanghai"]').click()

  const sentAnswer = await page.evaluate(() => {
    const socket = (window as unknown as { RuntimeTestSocket: { current: { sent: string[] } } }).RuntimeTestSocket.current
    return JSON.parse(socket.sent.find((frame) => JSON.parse(frame).type === 'user.answer')!)
  })
  expect(sentAnswer).toMatchObject({
    type: 'user.answer',
    sessionId: 'session-1',
    questionId: 'project',
    source: 'option',
    optionId: 'shanghai',
    value: '上海客户交流',
  })
  await page.evaluate(() => {
    const socket = (window as unknown as { RuntimeTestSocket: { current: { receive(message: unknown): void } } }).RuntimeTestSocket.current
    socket.receive({
      protocolVersion: 3, messageId: 'executed-1', type: 'task.status', sessionId: 'session-1', status: 'executing',
    })
  })
  await expect(layer).toHaveCount(0)
})

for (const injection of ['static', 'dynamic', 'without-randomUUID'] as const) {
  test(`${injection} IIFE injection fills the form without a host bridge`, async ({ page }) => {
    test.setTimeout(30_000)
    const title = `${injection} IIFE 自定义报销单`
    const description = `${injection} 自定义高铁票`
    const formSession = scriptedFormSession(`runtime-${injection}-session`, title, description)
    const sentFrames: unknown[] = []
    page.on('websocket', (socket) => {
      if (!new URL(socket.url()).pathname.endsWith('/runtime')) return
      socket.on('framesent', (event) => {
        if (typeof event.payload === 'string') sentFrames.push(JSON.parse(event.payload))
      })
    })
    await page.goto('/')
    if (injection === 'without-randomUUID') {
      await page.evaluate(() => Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true }))
      expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe('undefined')
    }

    await expect(page.locator('iframe[title="AI 协作"]')).toHaveCount(0)
    expect(await page.evaluate(() => 'createHostToolBridge' in window)).toBe(false)
    await initRuntime(page, injection === 'without-randomUUID' ? 'static' : injection)

    const runtime = page.locator('[data-maycur-ai-runtime="true"]')
    await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
    await runtime.getByLabel('脚本 JSON').fill(formSession)
    await runtime.getByRole('button', { name: '开始执行' }).click()
    await expect(runtime.locator('[data-maycur-ai-compact="true"]')).toBeVisible()
    await runtime.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
    await expect.poll(() => sentFrames.find((frame) => (
      typeof frame === 'object' && frame !== null && (frame as { type?: unknown }).type === 'run.start'
    ))).toEqual(expect.objectContaining({
      mode: 'scripted', runRef: expect.any(String),
    }))
    await expect(runtime.getByText('执行已确认的脚本')).toBeVisible()
    await expect(runtime.getByText('已准备好，请在页面中提交')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByLabel('报销标题')).toHaveValue(title)
    await expect(page.getByText(`交通费 · 2026-08-12 · 268 · ${description}`)).toBeVisible()
    const controlTypes = new Set(['run.start', 'task.pause', 'task.resume', 'task.cancel', 'user.takeover'])
    const controls = () => sentFrames.filter(frame => frame && typeof frame === 'object' && controlTypes.has((frame as { type: string }).type))
    const before = controls().length
    await runtime.getByRole('button', { name: '收缩 AI 协作', exact: true }).click()
    await expect(runtime.locator('[data-maycur-ai-compact="true"]')).toBeVisible()
    await runtime.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
    expect(controls()).toHaveLength(before)
  })
}

test('IIFE owns one Shadow DOM root and restores its retry entry after task failure', async ({ page }) => {
  await page.goto('/')
  const hostChildren = await page.evaluate(() => [...document.body.children].map((element) => element.outerHTML))
  await page.addScriptTag({ path: runtimeBundle })
  await page.evaluate(() => {
    class FakeSocket {
      static current: FakeSocket | undefined
      static created = 0
      static all: FakeSocket[] = []
      onopen: ((event: Event) => unknown) | null = null
      onmessage: ((event: MessageEvent<string>) => unknown) | null = null
      onclose: ((event: CloseEvent) => unknown) | null = null
      onerror: ((event: Event) => unknown) | null = null
      readonly sent: string[] = []
      failTaskAccepted = false

      constructor() {
        FakeSocket.current = this
        FakeSocket.created += 1
        FakeSocket.all.push(this)
        queueMicrotask(() => this.onopen?.(new Event('open')))
      }

      send(message: string) {
        if (this.failTaskAccepted && JSON.parse(message).type === 'task.accepted') throw new Error('socket closed')
        this.sent.push(message)
      }
      close() {}
      receive(message: unknown) {
        this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent<string>)
      }
      disconnect() {
        this.onclose?.(new CloseEvent('close'))
      }
    }

    window.WebSocket = FakeSocket as unknown as typeof WebSocket
    ;(window as unknown as { runtimeHandle: { destroy(): void } }).runtimeHandle = window.MaycurAiPageRuntime!.init({
      gatewayUrl: 'ws://gateway.test/runtime',
      bootstrapToken: 'test-token',
    })
    ;(window as unknown as { RuntimeTestSocket: typeof FakeSocket }).RuntimeTestSocket = FakeSocket
  })

  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await expect(runtime).toHaveCount(1)
  await expect.poll(() => page.evaluate(() => document.querySelector('[data-maycur-ai-runtime="true"]')?.shadowRoot !== null)).toBe(true)
  expect(await page.evaluate(() => [...document.body.children]
    .filter((element) => !element.matches('[data-maycur-ai-runtime="true"]'))
    .map((element) => element.outerHTML))).toEqual(hostChildren)

  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtime.getByLabel('脚本 JSON').fill(fixtureFormSession)
  await runtime.getByRole('button', { name: '开始执行' }).click()
  await page.evaluate(() => {
    const testWindow = window as unknown as { runtimeSocket: { receive(message: unknown): void }, RuntimeTestSocket: { current?: { receive(message: unknown): void } } }
    testWindow.runtimeSocket = testWindow.RuntimeTestSocket.current!
  })
  await page.evaluate(() => (window as unknown as { runtimeSocket: { receive(message: unknown): void } }).runtimeSocket.receive({
    protocolVersion: 3, messageId: 'offer-1', type: 'task.offered', taskId: 'task-1', summary: '填写费用报销单',
  }))
  await page.evaluate(() => (window as unknown as { runtimeSocket: { receive(message: unknown): void } }).runtimeSocket.receive({
    protocolVersion: 3, messageId: 'failed-1', type: 'task.status', sessionId: 'session-1', status: 'failed',
  }))

  await runtime.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
  await expect(runtime.getByText('协作未完成', { exact: true }).first()).toBeVisible()
  await expect(runtime.getByRole('alert')).toHaveText('协作未完成')
  await runtime.getByRole('button', { name: '开始新任务' }).click()
  await expect(runtime.getByRole('button', { name: '开始执行' })).toBeVisible()
  await expect(runtime.getByRole('button', { name: '接收并执行' })).toHaveCount(0)
  await runtime.getByRole('button', { name: '开始执行' }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { RuntimeTestSocket: { created: number } }).RuntimeTestSocket.created)).toBe(1)
  await page.evaluate(() => {
    const testWindow = window as unknown as { runtimeSocket: unknown, RuntimeTestSocket: { current?: unknown } }
    testWindow.runtimeSocket = testWindow.RuntimeTestSocket.current!
  })
  await page.evaluate(() => { (window as unknown as { runtimeSocket: { failTaskAccepted: boolean } }).runtimeSocket.failTaskAccepted = true })
  await page.evaluate(() => (window as unknown as { runtimeSocket: { receive(message: unknown): void, failTaskAccepted: boolean } }).runtimeSocket.receive({
    protocolVersion: 3, messageId: 'offer-2', type: 'task.offered', taskId: 'task-2', summary: '再次填写费用报销单',
  }))
  await expect(runtime.getByRole('button', { name: '开始执行' })).toBeVisible()
  await runtime.getByRole('button', { name: '开始执行' }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { RuntimeTestSocket: { created: number } }).RuntimeTestSocket.created)).toBe(2)
  await page.evaluate(() => {
    const testWindow = window as unknown as { runtimeSocket: unknown, RuntimeTestSocket: { current?: unknown } }
    testWindow.runtimeSocket = testWindow.RuntimeTestSocket.current!
  })
  await page.evaluate(() => (window as unknown as { runtimeSocket: { receive(message: unknown): void } }).runtimeSocket.receive({
    protocolVersion: 3, messageId: 'offer-3', type: 'task.offered', taskId: 'task-3', summary: '断线重试',
  }))
  await page.evaluate(() => (window as unknown as { runtimeSocket: { disconnect(): void } }).runtimeSocket.disconnect())
  await expect(runtime.getByRole('button', { name: '开始执行' })).toBeVisible()
  await runtime.getByRole('button', { name: '开始执行' }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { RuntimeTestSocket: { created: number } }).RuntimeTestSocket.created)).toBe(3)
  const pageIds = await page.evaluate(() => (window as unknown as { RuntimeTestSocket: { all: Array<{ sent: string[] }> } }).RuntimeTestSocket.all
    .map((socket) => JSON.parse(socket.sent.find((message) => JSON.parse(message).type === 'page.register')!).pageId))
  expect(pageIds).toHaveLength(3)
  expect(new Set(pageIds).size).toBe(3)
  await page.evaluate(() => (window as unknown as { runtimeHandle: { destroy(): void } }).runtimeHandle.destroy())
  await expect(runtime).toHaveCount(0)
  expect(await page.evaluate(() => [...document.body.children].map((element) => element.outerHTML))).toEqual(hostChildren)
})


test('Agent batch results are rendered in the collaboration overlay', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/CollaborationOverlay.ts'
    const { CollaborationOverlay } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/CollaborationOverlay.js')
    const host = document.createElement('div'); document.body.append(host)
    const overlay = new CollaborationOverlay(host.attachShadow({ mode: 'open' }), () => {}, { formSession: '{}' })
    overlay.setTaskState('running'); overlay.appendActivity('批次完成：2 项动作')
    ;(window as any).overlay = overlay
  })
  await page.getByRole('button', { name: '打开 AI 协作' }).click()
  await expect(page.getByText('批次完成：2 项动作')).toBeVisible()
})

test('Agent failed and waiting_user terminal states render without ready', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/CollaborationOverlay.ts'
    const { CollaborationOverlay } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/CollaborationOverlay.js')
    const host = document.createElement('div'); document.body.append(host)
    const overlay = new CollaborationOverlay(host.attachShadow({ mode: 'open' }), () => {}, { formSession: '{}' })
    overlay.setTaskState('waiting_user')
    ;(window as any).overlay = overlay
  })
  await page.getByRole('button', { name: '打开 AI 协作' }).click()
  await expect(page.getByText('AI · 填写已完成')).toHaveCount(0)
})
