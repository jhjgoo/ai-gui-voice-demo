import { expect, test } from '@playwright/test'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

const runtimeBundle = resolve(process.cwd(), 'dist/ai-page-runtime.iife.js')

for (const decisionModel of ['bocha-jev-v1', 'decision-model-preview']) {
test(`current SDK selects ${decisionModel} and transports its natural-language task`, async ({ page }) => {
  const httpServer = createServer()
  const gateway = new WebSocketServer({ server: httpServer })
  const sockets = new Set<WebSocket>()
  const runStarts: Record<string, unknown>[] = []
  gateway.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('message', (raw) => {
      const message = JSON.parse(raw.toString()) as Record<string, unknown>
      if (message.type === 'page.register') {
        socket.send(JSON.stringify({
          protocolVersion: 3, messageId: crypto.randomUUID(), type: 'page.registered', pageId: message.pageId,
        }))
      }
      if (message.type === 'run.start') {
        runStarts.push(message)
        socket.send(JSON.stringify({
          protocolVersion: 3,
          messageId: crypto.randomUUID(),
          type: 'activity.append',
          sessionId: 'jev-session',
          activity: {
            id: 'jev-progress', kind: 'progress', text: 'JEV 正在执行', at: new Date().toISOString(),
            execution: {
              sequence: 1, engine: 'llm_recover', jevCalls: 3, jevAccepted: 2, jevActions: 5,
              jevDispatched: 6, jevReadbacks: 5, jevFallbacks: 1,
              llmPlanCalls: 1, llmRecoverCalls: 1, llmVerifyCalls: 0,
              reasonCode: 'LOW_CONFIDENCE', reason: 'JEV 置信度不足，正在恢复',
            },
          },
        }))
      }
    })
  })
  await new Promise<void>((resolveListen) => httpServer.listen(0, '127.0.0.1', resolveListen))
  const address = httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Missing test gateway port')

  try {
    await page.goto('/')
    await page.addScriptTag({ path: runtimeBundle })
    await page.evaluate((gatewayUrl) => {
      window.MaycurAiPageRuntime?.init({ gatewayUrl })
    }, `ws://127.0.0.1:${address.port}/runtime`)
    const runtime = page.locator('[data-maycur-ai-runtime="true"]')
    await runtime.getByRole('button', { name: '打开 AI 协作' }).click()

    await expect(runtime.getByLabel('执行模式').locator('option[value="jev"]')).toHaveText('JEV 模式')
    await runtime.getByLabel('执行模式').selectOption('jev')
    await expect(runtime.getByLabel('任务描述')).toHaveAttribute('placeholder', /JEV 会快速执行/)
    await runtime.getByLabel('任务描述').fill('填写客户拜访费用报销单')
    await runtime.getByLabel('模型', { exact: true }).selectOption('deepseek-v4-flash')
    await runtime.getByLabel('JEV 模型', { exact: true }).selectOption(decisionModel)
    await runtime.getByLabel('启用思考').check()
    await runtime.getByRole('button', { name: '开始执行' }).click()

    await expect.poll(() => runStarts[0]).toEqual(expect.objectContaining({
      mode: 'jev', model: 'deepseek-v4-flash', jevModel: decisionModel, thinking: true, taskInput: '填写客户拜访费用报销单',
    }))
    await expect(runtime.getByText('执行设置：JEV / deepseek-v4-flash / 思考')).toBeVisible()
    await expect(runtime.getByText('当前执行：LLM 恢复', { exact: false })).toBeVisible()
    await expect(runtime.getByText(/Jev：调用 3，判断采用 2，动作发送 6，回读完成 5，转交恢复 1/)).toBeVisible()
  } finally {
    for (const socket of sockets) socket.terminate()
    await new Promise<void>((resolveClose) => gateway.close(() => resolveClose()))
    await new Promise<void>((resolveClose) => httpServer.close(() => resolveClose()))
  }
})

}
