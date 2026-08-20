import { expect, test } from '@playwright/test'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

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

test('keeps AgentCore controls disabled until the server exists', async ({ page }) => {
  await page.goto('/')

  const frame = page.frameLocator('iframe[title="AI 协作"]')
  await expect(frame.getByRole('button', { name: '开始填写' })).toBeDisabled()
  await expect(frame.getByText('AgentCore 尚未连接')).toBeVisible()
  await expect(page.getByTestId('test-host-runtime-request-count')).toHaveCount(0)
  await expect(frame.getByRole('button', { name: '测试页面感知' })).toHaveCount(0)
})
