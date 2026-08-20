import { expect, test } from '@playwright/test'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

test('makes the test AgentCore health endpoint available to the iframe origin', async ({ page }) => {
  await page.goto('/')
  await expect.poll(() => page.evaluate(async () => {
    const response = await fetch('http://127.0.0.1:8000/health')
    return response.status
  })).toBe(204)
})

test('relays a same-origin iframe observation request to the host runtime', async ({ page }) => {
  await page.goto('/?bridge-test=1')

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
  await page.goto('/')

  const frame = page.frameLocator('iframe[title="AI 协作"]')
  await expect(frame.getByText('AgentCore 已连接').first()).toBeVisible()
  await frame.getByRole('button', { name: '开始填写' }).click()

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
  await expect(frame.getByText('提交操作已拦截，等待用户提交')).toBeVisible()
  await expect(page.getByText('已提交报销单')).toHaveCount(0)
})

test('keeps a full-screen detail modal in the same document on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: '添加费用明细' }).click()

  await expect(page.getByRole('dialog', { name: '费用明细' })).toBeVisible()
  await expect(page).toHaveURL('http://127.0.0.1:5173/')
  await page.getByLabel('说明').fill('高铁票')
  await page.getByRole('button', { name: '保存明细' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
