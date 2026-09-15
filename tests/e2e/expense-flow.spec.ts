import { expect, test } from '@playwright/test'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

const agentCoreUrl = process.env.PLAYWRIGHT_AGENT_CORE_URL!
const webOrigin = process.env.PLAYWRIGHT_WEB_ORIGIN!

test('makes the AgentCore health endpoint available to the iframe origin', async ({ page }) => {
  await page.goto('/harness')
  await expect.poll(async () => page.evaluate(async (coreUrl) => {
    const response = await fetch(`${coreUrl}/health`)
    const body: unknown = await response.json()
    return { status: response.status, isValid: typeof body === 'object' && body !== null && 'agentAvailable' in body }
  }, agentCoreUrl)).toEqual({ status: 200, isValid: true })
})

test('relays a same-origin iframe observation request to the host runtime', async ({ page }) => {
  await page.goto('/harness?bridge-test=1')

  const frame = page.frameLocator('iframe[title="AI 协作"]')
  const hostRequestCount = page.getByTestId('test-host-runtime-request-count')
  await expect(hostRequestCount).toHaveText('0')

  // This message is valid and same-origin, but its source is the top-level page
  // rather than the agent iframe. The host must not invoke PageRuntime for it.
  await page.evaluate(() => window.postMessage({
    protocolVersion: 1,
    sessionId: 'demo-expense-001',
    requestId: 'forged-request',
    type: 'page.observe.request',
    payload: {},
  }, window.location.origin))
  await expect(frame.getByText('tool.result: page.observe.result')).toHaveCount(0)
  await expect(hostRequestCount).toHaveText('0')

  await frame.getByRole('button', { name: '测试页面感知' }).click()

  await expect(frame.getByText(/页面感知完成：\d+ 个元素/)).toBeVisible()
  await expect(frame.getByText('tool.result: page.observe.result')).toBeVisible()
  await expect(frame.getByTestId('test-observation-handle')).toHaveText(/^handle-\d+$/)
  await expect(hostRequestCount).toHaveText('1')

  await frame.getByRole('button', { name: '测试添加费用明细' }).click()
  await expect(page.getByRole('dialog', { name: '费用明细' })).toBeVisible()
  await expect(hostRequestCount).toHaveText('2')
})

test('stops before submission after filling the confirmed session through the real tool bridge', async ({ page }) => {
  test.setTimeout(30_000)
  await page.goto('/harness')

  const frame = page.frameLocator('iframe[title="AI 协作"]')
  await expect(frame.getByText('AgentCore 已连接').first()).toBeVisible()
  const [runRequest] = await Promise.all([
    page.waitForRequest((request) => request.method() === 'POST'
      && request.url() === `${agentCoreUrl}/api/sessions/demo-expense-001/runs`),
    frame.getByRole('button', { name: '开始填写' }).click(),
  ])
  const runRequestBody = JSON.parse(runRequest.postData() ?? '{}')
  expect(runRequestBody.options).toEqual({
    mode: 'scripted',
    model: 'deepseek-v4-pro',
    thinking: false,
  })

  await expect(frame.locator('body')).toContainText('task.ready_for_submit', { timeout: 30_000 })
  await expect(page.getByLabel('报销标题')).toHaveValue('上海客户交流差旅报销')
  await expect(page.getByLabel('法人实体')).toHaveValue('每刻科技')
  await expect(page.getByLabel('费用承担部门')).toHaveValue('华东销售部')
  await expect(page.getByLabel('项目')).toHaveValue('客户 A 交付项目')
  await expect(page.getByLabel('币种')).toHaveValue('人民币')
  await expect(page.getByText('交通费 · 2026-08-12 · 268 · 高铁票')).toBeVisible()
  await expect(page.getByText('餐饮费 · 2026-08-13 · 186 · 客户工作餐')).toBeVisible()
  await expect(frame.getByText('task.started')).toBeVisible()
  await expect(frame.getByText('tool.request: page.observe.request').first()).toBeVisible()
  await expect(frame.getByText('tool.result: page.execute.result').first()).toBeVisible()
  await expect(frame.getByText('task.ready_for_submit')).toBeVisible()
  await expect(page.getByText('已提交报销单')).toHaveCount(0)
})

test('sends Agent-mode options without contacting a model provider', async ({ page }) => {
  await page.route(`${agentCoreUrl}/health`, async (route) => {
    await route.fulfill({ json: { agentAvailable: true } })
  })
  let requestBody: unknown
  await page.route(`${agentCoreUrl}/api/sessions/demo-expense-001/runs`, async (route) => {
    requestBody = route.request().postDataJSON()
    await route.fulfill({ status: 500, json: { message: 'controlled Agent failure' } })
  })
  await page.goto('/harness')

  const frame = page.frameLocator('iframe[title="AI 协作"]')
  await expect(frame.getByText('AgentCore 已连接').first()).toBeVisible()
  await frame.getByLabel('执行模式').selectOption('agent')
  await frame.getByLabel('模型').selectOption('deepseek-v4-flash')
  await frame.getByLabel('启用思考').check()
  await frame.getByRole('button', { name: '开始填写' }).click()

  await expect(frame.getByText('task.failed: 无法启动 AgentCore 执行')).toBeVisible()
  expect(requestBody).toMatchObject({ options: {
    mode: 'agent',
    model: 'deepseek-v4-flash',
    thinking: true,
  } })
  await expect(frame.getByLabel('执行模式')).toHaveValue('agent')
  await expect(frame.getByLabel('模型')).toHaveValue('deepseek-v4-flash')
  await expect(frame.getByLabel('启用思考')).toBeChecked()
})

test('disables Agent mode when AgentCore declares no model provider', async ({ page }) => {
  await page.route(`${agentCoreUrl}/health`, async (route) => {
    await route.fulfill({ json: { agentAvailable: false } })
  })
  await page.goto('/harness')

  const frame = page.frameLocator('iframe[title="AI 协作"]')
  await expect(frame.getByText('AgentCore 已连接').first()).toBeVisible()
  await expect(frame.locator('option[value="agent"]')).toHaveAttribute('disabled', '')
})

test('retains Agent controls when a scripted run fails to start', async ({ page }) => {
  await page.route(`${agentCoreUrl}/health`, async (route) => {
    await route.fulfill({ json: { agentAvailable: true } })
  })
  await page.route(`${agentCoreUrl}/api/sessions/demo-expense-001/runs`, async (route) => {
    await route.fulfill({ status: 500, json: { message: 'simulated start failure' } })
  })
  await page.goto('/harness')

  const frame = page.frameLocator('iframe[title="AI 协作"]')
  await expect(frame.getByText('AgentCore 已连接').first()).toBeVisible()
  await frame.getByLabel('执行模式').selectOption('agent')
  await frame.getByLabel('模型').selectOption('deepseek-v4-flash')
  await frame.getByLabel('启用思考').check()
  await frame.getByLabel('执行模式').selectOption('scripted')
  await frame.getByRole('button', { name: '开始填写' }).click()

  await expect(frame.getByText(/task.failed: 无法启动 AgentCore 执行/)).toBeVisible()
  await frame.getByLabel('执行模式').selectOption('agent')
  await expect(frame.getByLabel('模型')).toHaveValue('deepseek-v4-flash')
  await expect(frame.getByLabel('启用思考')).toBeChecked()
})

test('fills mobile detail modals through the AgentCore tool bridge', async ({ page }) => {
  test.setTimeout(30_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/harness')

  const frame = page.frameLocator('iframe[title="AI 协作"]')
  await expect(frame.getByText('AgentCore 已连接').first()).toBeVisible()
  await expect(frame.getByLabel('执行模式')).toHaveValue('scripted')
  await frame.getByRole('button', { name: '开始填写' }).click()

  await expect(frame.locator('body')).toContainText('task.ready_for_submit', { timeout: 30_000 })
  await expect(page).toHaveURL(`${webOrigin}/harness`)
  await expect(page.getByText('交通费 · 2026-08-12 · 268 · 高铁票')).toBeVisible()
  await expect(page.getByText('餐饮费 · 2026-08-13 · 186 · 客户工作餐')).toBeVisible()
  await expect(page.getByText('已提交报销单')).toHaveCount(0)
})
