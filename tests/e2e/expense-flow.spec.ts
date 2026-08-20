import { expect, test } from '@playwright/test'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

test('relays a same-origin iframe observation request to the host runtime', async ({ page }) => {
  await page.goto('/?bridge-test=1')

  const frame = page.frameLocator('iframe[title="AI 协作"]')
  await page.evaluate(() => window.postMessage({
    protocolVersion: 1,
    sessionId: 'demo-expense-001',
    requestId: 'forged-request',
    type: 'page.observe.request',
    payload: {},
  }, window.location.origin))
  await expect(frame.getByText('tool.result: page.observe.result')).toHaveCount(0)

  await frame.getByRole('button', { name: '测试页面感知' }).click()

  await expect(frame.getByText(/页面感知完成：\d+ 个元素/)).toBeVisible()
  await expect(frame.getByText('tool.result: page.observe.result')).toBeVisible()
  await expect(frame.getByTestId('test-observation-handle')).toHaveText(/^handle-\d+$/)
})

test('keeps AgentCore controls disabled until the server exists', async ({ page }) => {
  await page.goto('/')

  const frame = page.frameLocator('iframe[title="AI 协作"]')
  await expect(frame.getByRole('button', { name: '开始填写' })).toBeDisabled()
  await expect(frame.getByText('AgentCore 尚未连接')).toBeVisible()
})
