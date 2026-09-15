import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

const runtimeBundle = resolve(process.cwd(), 'dist/ai-page-runtime.iife.js')
const fixtureFormSession = readFileSync(resolve(process.cwd(), 'fixtures/form-session.json'), 'utf8')
const agentCoreUrl = process.env.PLAYWRIGHT_AGENT_CORE_URL!

const initRuntime = async (page: Page) => {
  await page.addScriptTag({ path: runtimeBundle })
  await page.evaluate((gatewayUrl) => {
    window.MaycurAiPageRuntime?.init({
      gatewayUrl,
      bootstrapToken: 'demo-bootstrap-token-for-e2e-tests',
    })
  }, agentCoreUrl.replace('http', 'ws') + '/runtime')
}

const runtimeOverlay = (page: Page) => page.locator('[data-maycur-ai-runtime="true"]')

const openRuntimePanel = async (page: Page) => {
  const runtime = runtimeOverlay(page)
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  const panel = runtime.locator('[data-maycur-ai-panel="true"]')
  await expect(panel).toBeVisible()
  return panel
}

const startScripted = async (panel: ReturnType<typeof runtimeOverlay>, sessionId: string) => {
  const formSession = JSON.parse(fixtureFormSession)
  formSession.sessionId = sessionId
  await panel.getByLabel('脚本 JSON').fill(JSON.stringify(formSession))
  await panel.getByRole('button', { name: '开始执行' }).click()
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

test('starts filling after the user clicks start once', async ({ page }) => {
  test.setTimeout(30_000)
  await page.goto('/')
  await initRuntime(page)

  const panel = await openRuntimePanel(page)
  await startScripted(panel, 'collaboration-fill-session')
  await page.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
  await expect(panel.getByText('执行已确认的脚本')).toBeVisible()
  await expect(panel.getByRole('button', { name: '接收并执行' })).toHaveCount(0)
  await expect(panel.getByText('已准备好，请在页面中提交')).toBeVisible({ timeout: 30_000 })
  await expectFilledExpense(page)
})

test('does not turn a runtime-scenario URL parameter into a business interaction', async ({ page }) => {
  test.setTimeout(30_000)
  await page.goto('/?runtime-scenario=candidate')
  await initRuntime(page)

  const panel = await openRuntimePanel(page)
  await startScripted(panel, 'collaboration-candidate-session')
  await page.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
  await expect(panel.getByText('已准备好，请在页面中提交')).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByRole('button', { name: '客户 A 交付项目' })).toHaveCount(0)
  await expectFilledExpense(page)
})

test('uses the floating collaboration panel on mobile without blocking the host modal', async ({ page }) => {
  test.setTimeout(30_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await initRuntime(page)

  const panel = await openRuntimePanel(page)
  await startScripted(panel, 'collaboration-mobile-session')
  await page.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
  await expect(panel.getByText('已准备好，请在页面中提交')).toBeVisible({ timeout: 30_000 })
  await expectFilledExpense(page)

  await panel.getByRole('button', { name: '收缩 AI 协作' }).click()
  await page.getByRole('button', { name: '添加费用明细' }).click()
  await expect(page.getByRole('dialog', { name: '费用明细' })).toBeVisible()
  await page.getByRole('button', { name: '取消' }).click()
})
