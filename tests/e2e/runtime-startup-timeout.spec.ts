import { expect, test } from '@playwright/test'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

const runtimeBundle = resolve(process.cwd(), 'dist/ai-page-runtime.iife.js')

test('reports a startup timeout and can retry with a responsive gateway', async ({ page }) => {
  test.setTimeout(25_000)

  const httpServer = createServer()
  const gateway = new WebSocketServer({ server: httpServer })
  const sockets = new Set<WebSocket>()
  const runStarts: Record<string, unknown>[] = []

  gateway.on('connection', (socket) => {
    sockets.add(socket)
    const send = (message: Record<string, unknown>) => {
      socket.send(JSON.stringify({
        protocolVersion: 3,
        messageId: crypto.randomUUID(),
        ...message,
      }))
    }

    socket.on('message', (raw) => {
      const message = JSON.parse(raw.toString()) as Record<string, unknown>
      if (message.type === 'page.register') {
        send({ type: 'page.registered', pageId: message.pageId })
        return
      }
      if (message.type === 'task.accepted') {
        send({ type: 'task.status', sessionId: 'retry-session', status: 'ready_for_submit' })
        return
      }
      if (message.type !== 'run.start') return
      runStarts.push(message)
      if (runStarts.length === 1) return
      send({ type: 'task.offered', taskId: 'retry-task', summary: '响应重试任务' })
    })
  })

  await new Promise<void>((resolveListen) => httpServer.listen(0, '127.0.0.1', resolveListen))
  const address = httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing raw gateway port')

  await page.goto('/')
  await page.addScriptTag({ path: runtimeBundle })
  await page.evaluate((gatewayUrl) => {
    window.MaycurAiPageRuntime?.init({
      gatewayUrl,
      defaults: { taskInput: '填写 Title 为 RETRY，不要提交。' },
    })
  }, `ws://127.0.0.1:${address.port}/runtime`)

  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtime.getByLabel('执行模式').selectOption('agent')
  await runtime.getByLabel('模型').selectOption('deepseek-v4-flash')
  await runtime.getByRole('button', { name: '开始执行' }).click()

  await expect.poll(() => runStarts).toHaveLength(1)
  await expect(runtime.getByText('任务启动未得到服务响应，请重新开始')).toBeVisible({ timeout: 15_000 })
  await expect(runtime.getByText('协作未完成', { exact: true }).first()).toBeVisible()

  await runtime.getByRole('button', { name: '开始新任务' }).click()
  await expect(runtime.getByRole('button', { name: '开始执行' })).toBeVisible()
  await runtime.getByRole('button', { name: '开始执行' }).click()

  await expect.poll(() => runStarts).toHaveLength(2)
  await expect(runtime.locator('[data-compact-latest="true"]')).toContainText(
    '填写完成，请在原页面检查后自行提交',
    { timeout: 5_000 },
  )
  expect(runStarts[1]).toEqual(expect.objectContaining({
    mode: 'agent',
    model: 'deepseek-v4-flash',
    taskInput: '填写 Title 为 RETRY，不要提交。',
  }))

  await page.close()
  for (const socket of sockets) socket.terminate()
  await new Promise<void>((resolveClose) => gateway.close(() => resolveClose()))
  await new Promise<void>((resolveClose) => httpServer.close(() => resolveClose()))
})
