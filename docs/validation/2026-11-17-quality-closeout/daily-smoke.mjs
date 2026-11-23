import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium, expect } from '@playwright/test'

const output = new URL(`./smoke-${new Date().toISOString().replaceAll(':', '-')}/`, import.meta.url)
mkdirSync(output, { recursive: true })
const hash = value => createHash('sha256').update(value).digest('hex')
const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext()
const page = await context.newPage()
const result = { at: new Date().toISOString(), browser: browser.version(), checks: [], sockets: [], frames: [], pageErrors: [], externalRequests: [], passed: false }
page.on('pageerror', error => result.pageErrors.push(error.message))
page.on('request', request => {
  if (!['127.0.0.1', 'localhost'].includes(new URL(request.url()).hostname)) {
    result.externalRequests.push(new URL(request.url()).origin)
  }
})
page.on('websocket', socket => {
  const address = new URL(socket.url())
  if (address.pathname !== '/runtime') return
  result.sockets.push(address.origin + address.pathname)
  for (const direction of ['framesent', 'framereceived']) {
    socket.on(direction, frame => {
      const message = JSON.parse(String(frame.payload))
      result.frames.push({
        direction, type: message.type, mode: message.mode, requestId: message.requestId,
        sessionId: message.sessionId, status: message.status,
        resultType: message.payload?.result?.type,
        resultStatus: message.payload?.result?.payload?.result?.status,
      })
    })
  }
})
try {
  const health = await fetch('http://127.0.0.1:8000/health')
  assert.equal(health.status, 200)
  result.health = await health.json()
  await page.goto('http://127.0.0.1:5173/')
  await expect(page.getByLabel('报销标题')).toBeVisible()
  await expect(page.locator('[data-maycur-ai-runtime="true"]')).toHaveCount(0)
  await expect(page.locator('iframe')).toHaveCount(0)
  result.checks.push('plain-host-without-sdk-or-iframe')

  const bundleResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/dist/ai-page-runtime.iife.js')
  await page.goto('http://127.0.0.1:5173/runtime')
  const response = await bundleResponse
  const served = await response.text()
  const disk = readFileSync('dist/ai-page-runtime.iife.js', 'utf8')
  const suffix = served.slice(disk.length)
  assert.ok(served.startsWith(disk), 'Served executable differs from the built IIFE')
  assert.match(suffix, /^\n\/\/# sourceMappingURL=data:application\/json;base64,[A-Za-z0-9+/=]+\s*$/)
  const sourceMap = JSON.parse(Buffer.from(suffix.split('base64,')[1].trim(), 'base64').toString())
  assert.deepEqual(sourceMap.sourcesContent, [disk])
  result.bundle = {
    url: response.url(), status: response.status(),
    servedSha256: hash(served), executableSha256: hash(served.slice(0, disk.length)),
    onlyAddition: 'Vite inline source map whose sourcesContent exactly equals the disk IIFE',
    diskSha256: hash(disk),
    gateSha256: JSON.parse(readFileSync('docs/validation/2026-11-17-quality-remediation/build-identity.json'))['dist/ai-page-runtime.iife.js'],
  }
  assert.equal(result.bundle.executableSha256, result.bundle.diskSha256)
  assert.equal(result.bundle.executableSha256, result.bundle.gateSha256)
  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await expect(runtime).toHaveCount(1)
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtime.getByLabel('执行模式').selectOption('agent')
  await expect(runtime.getByLabel('任务描述')).toBeVisible()
  await expect(runtime.getByLabel('脚本 JSON')).toBeHidden()
  await runtime.getByLabel('任务描述').fill('仅检查普通 Agent 入口，不执行模型任务')
  await runtime.getByLabel('模型').selectOption('deepseek-v4-flash')
  await runtime.getByLabel('启用思考').check()
  assert.equal(result.sockets.length, 0)
  result.checks.push('agent-settings-without-premature-connection')
  await runtime.getByLabel('执行模式').selectOption('scripted')
  await runtime.getByLabel('启用 JEV Gate 风控').uncheck()
  const fixture = JSON.parse(readFileSync('fixtures/form-session.json'))
  fixture.sessionId = `daily-closeout-${Date.now()}`
  await runtime.getByLabel('脚本 JSON').fill(JSON.stringify(fixture))
  await runtime.getByRole('button', { name: '开始执行' }).click()
  await expect.poll(() => result.frames.some(frame => frame.type === 'task.status' && frame.status === 'ready_for_submit'), { timeout: 45_000 }).toBe(true)
  const fields = {
    报销标题: '上海客户交流差旅报销', 法人实体: '每刻科技', 费用承担部门: '华东销售部',
    项目: '客户 A 交付项目', 币种: '人民币',
  }
  result.values = {}
  for (const [label, value] of Object.entries(fields)) {
    await expect(page.getByLabel(label)).toHaveValue(value)
    result.values[label] = await page.getByLabel(label).inputValue()
  }
  for (const detail of ['交通费 · 2026-08-12 · 268 · 高铁票', '餐饮费 · 2026-08-13 · 186 · 客户工作餐']) {
    await expect(page.getByText(detail, { exact: true })).toBeVisible()
  }
  await expect(page.getByText('已提交报销单', { exact: true })).toHaveCount(0)
  assert.ok(result.frames.some(frame => frame.type === 'run.start' && frame.mode === 'scripted'))
  assert.ok(result.frames.some(frame => frame.type === 'tool.result' && frame.resultType === 'page.observe.result'))
  assert.ok(result.frames.some(frame => frame.type === 'tool.result'
    && ['page.execute.result', 'page.execute.batch.result'].includes(frame.resultType)
    && frame.resultStatus === 'succeeded'))
  assert.deepEqual([...new Set(result.sockets)], ['ws://127.0.0.1:8000/runtime'])
  result.checks.push('daily-websocket-scripted-five-fields-two-details-no-submit')
  await page.screenshot({ path: new URL('runtime.png', output).pathname, fullPage: true })

  await page.goto('http://127.0.0.1:5173/harness')
  const frame = page.frameLocator('iframe[title="AI 协作"]')
  await expect(frame.getByText('AgentCore 已连接').first()).toBeVisible({ timeout: 15_000 })
  await expect(frame.getByRole('button', { name: '开始填写' })).toBeVisible()
  result.checks.push('harness-connected-without-model-execution')
  assert.deepEqual(result.pageErrors, [])
  assert.deepEqual(result.externalRequests, [])
  result.passed = true
} catch (error) {
  result.error = error.stack
  process.exitCode = 1
  await page.screenshot({ path: new URL('failure.png', output).pathname, fullPage: true })
} finally {
  await browser.close()
  writeFileSync(new URL('result.json', output), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ passed: result.passed, checks: result.checks, output: output.pathname, error: result.error }))
}
