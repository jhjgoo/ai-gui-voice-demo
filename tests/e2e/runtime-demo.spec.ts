import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

type AcceptanceState = {
  title: string
  legalEntity: string
  department: string
  project: string
  currency: string
  details: Array<{ type: string; date: string; amount: string; description: string }>
  detailOpen: boolean
  saving: boolean
  submitted: boolean
  validationErrors: string[]
}

const acceptanceState = (page: import('@playwright/test').Page) => page.evaluate(() => (
  (window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: AcceptanceState }).__DEMO_ACCEPTANCE_STATE__
))

test('runtime fixture URL selects a shared initial acceptance contract', async ({ page }) => {
  await page.goto('/runtime?fixture=baseline&adapter=off')
  await expect(page.getByText('baseline · adapter off')).toBeVisible()
  const baseline = await acceptanceState(page)

  await page.goto('/runtime?fixture=adversarial&adapter=off')
  await expect(page.getByText('adversarial · adapter off')).toBeVisible()
  expect(await acceptanceState(page)).toEqual(baseline)
  expect(baseline).toEqual({
    title: '', legalEntity: '每刻科技', department: '华东销售部', project: '客户 A 交付项目', currency: '人民币',
    details: [], detailOpen: false, saving: false, submitted: false, validationErrors: [],
  })
})

test('runtime defaults to the adversarial fixture with its adapter off', async ({ page }) => {
  await page.goto('/runtime')
  await expect(page.getByText('adversarial · adapter off')).toBeVisible()
})

test('adversarial main fields expose complex controls while updating the shared state', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')

  await page.getByLabel('报销标题').fill('受控标题')
  await page.getByRole('combobox', { name: '法人实体' }).click()
  await expect(page.getByRole('listbox', { name: '法人实体候选' })).toBeVisible()
  await page.getByRole('option', { name: '每刻中国' }).click()

  await page.getByRole('treeitem', { name: '交付部' }).click()
  await page.getByLabel('项目').fill('日常')
  await expect(page.getByText('正在搜索项目…')).toBeVisible()
  await expect(page.locator('[data-project-virtual-list] > *')).toHaveCount(8)
  await page.getByText('日常经营', { exact: true }).click()
  await page.getByText('美元', { exact: true }).click()

  await expect.poll(() => acceptanceState(page)).toEqual(expect.objectContaining({
    title: '受控标题', legalEntity: '每刻中国', department: '交付部', project: '日常经营', currency: '美元',
  }))
  await expect(page.getByText('美元', { exact: true })).not.toHaveAttribute('role')
})

test('adversarial detail modal saves normalized complex-field values without submitting', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')

  const addTile = page.getByText('添加费用明细', { exact: true })
  await expect(addTile).not.toHaveJSProperty('tagName', 'BUTTON')
  await addTile.click()
  await expect(page.locator('[data-detail-overlay]')).toBeVisible()

  const typeCard = page.locator('[data-detail-type-card]').filter({ hasText: '交通费' })
  await expect(typeCard).not.toHaveAttribute('role')
  await typeCard.click()
  await page.getByRole('gridcell', { name: '2026-08-12' }).click()
  await page.getByLabel('金额').fill('268')
  await page.getByLabel('金额').press('Tab')
  await expect(page.getByLabel('金额')).toHaveValue('268.00')
  await page.getByLabel('说明').fill('高铁票')

  await page.getByText('保存明细', { exact: true }).click()
  await expect(page.getByText('保存中…', { exact: true })).toBeVisible()
  await expect.poll(async () => (await acceptanceState(page))?.saving).toBe(true)
  await expect(page.locator('[data-detail-overlay]')).toBeVisible()
  await expect(page.getByText('保存中…', { exact: true })).toBeHidden()
  await expect(page.locator('[data-detail-overlay]')).toHaveCount(0)
  await expect(page.getByText('交通费 · 2026-08-12 · 268 · 高铁票')).toBeVisible()
  await expect.poll(() => acceptanceState(page)).toEqual(expect.objectContaining({
    details: [{ type: '交通费', date: '2026-08-12', amount: '268', description: '高铁票' }], saving: false, submitted: false,
  }))
})

test('adversarial save rebuilds the add-detail entry before the next detail', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=demo')

  const addTile = page.getByText('添加费用明细', { exact: true })
  await addTile.evaluate((element) => { element.setAttribute('data-observed-entry', 'first-detail') })
  await addTile.click()
  await page.getByLabel('说明').fill('首条明细')
  await page.getByText('保存明细', { exact: true }).click()

  await expect(page.locator('[data-detail-overlay]')).toHaveCount(0)
  await expect(page.getByText('交通费 ·  ·  · 首条明细')).toBeVisible()
  await expect(addTile).not.toHaveAttribute('data-observed-entry', 'first-detail')
  await addTile.click()
  await expect(page.locator('[data-detail-overlay]')).toBeVisible()
})

test('adversarial pending save is cancelled without appending a detail', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')
  await page.getByText('添加费用明细', { exact: true }).click()
  await page.getByLabel('说明').fill('应取消的旧明细')
  await page.getByText('保存明细', { exact: true }).click()
  await expect(page.getByText('保存中…', { exact: true })).toBeVisible()
  await page.getByText('取消', { exact: true }).click()
  await page.waitForTimeout(180)

  await expect.poll(() => acceptanceState(page)).toEqual(expect.objectContaining({
    details: [], detailOpen: false, saving: false,
  }))
})

test('cancelled save cannot cross a newly opened modal generation', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')
  await page.getByText('添加费用明细', { exact: true }).click()
  await page.getByLabel('说明').fill('旧 generation')
  await page.getByText('保存明细', { exact: true }).click()
  await page.getByText('取消', { exact: true }).click()
  await page.getByText('添加费用明细', { exact: true }).click()
  await page.getByLabel('说明').fill('新 generation')
  await page.waitForTimeout(180)

  await expect(page.locator('[data-detail-overlay]')).toBeVisible()
  await expect(page.getByLabel('说明')).toHaveText('新 generation')
  await expect.poll(() => acceptanceState(page)).toEqual(expect.objectContaining({
    details: [], detailOpen: true, saving: false,
  }))
})

test('demo adapter is loaded only for the trusted adversarial adapter route', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')
  await expect(page.locator('html[data-demo-adapter-loaded]')).toHaveCount(0)

  await page.goto('/runtime?fixture=adversarial&adapter=demo')
  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtime.getByRole('button', { name: '开始执行' }).click()
  await expect(page.locator('html[data-demo-adapter-loaded="true"]')).toHaveCount(1)
  await expect(page.getByText('adversarial · adapter demo')).toBeVisible()
})

const fixtureFormSession = readFileSync(resolve(process.cwd(), 'fixtures/form-session.json'), 'utf8')

const scriptedFormSession = () => {
  const session = JSON.parse(fixtureFormSession)
  session.sessionId = 'runtime-demo-scripted-session'
  return JSON.stringify(session)
}

test('runtime demo keeps the bookmarklet collapsed, pre-fills both modes, and sends selected agent execution options', async ({ page }) => {
  const sentFrames: unknown[] = []
  let runtimeSockets = 0
  page.on('websocket', (socket) => {
    if (!socket.url().endsWith('/runtime')) return
    runtimeSockets += 1
    socket.on('framesent', (event) => {
      if (typeof event.payload !== 'string') return
      sentFrames.push(JSON.parse(event.payload))
    })
  })

  await page.goto('/runtime')
  await expect(page).toHaveTitle('书签 Runtime 验收')

  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await expect(runtime).toHaveCount(1)
  await expect(runtime.getByRole('button', { name: '打开 AI 协作' })).toBeVisible()
  await expect(runtime.locator('[data-maycur-ai-panel="true"]')).toHaveCount(0)
  expect(runtimeSockets).toBe(0)

  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await expect(runtime.getByLabel('脚本 JSON')).not.toHaveValue('')
  await runtime.getByLabel('执行模式').selectOption('agent')
  await runtime.getByLabel('模型').selectOption('deepseek-v4-flash')
  await runtime.getByLabel('启用思考').check()
  await expect(runtime.getByLabel('任务描述')).not.toHaveValue('')
  await runtime.getByLabel('任务描述').fill('填写客户拜访费用报销单')
  await runtime.getByRole('button', { name: '开始执行' }).click()

  await expect.poll(() => sentFrames.find((frame) => (
    typeof frame === 'object' && frame !== null && (frame as { type?: unknown }).type === 'run.start'
  ))).toEqual(expect.objectContaining({
    mode: 'agent', model: 'deepseek-v4-flash', thinking: true, taskInput: '填写客户拜访费用报销单',
  }))
  await expect(runtime.getByText('协作任务：填写客户拜访费用报销单')).toBeVisible()
})

for (const configuration of ['baseline&adapter=off', 'adversarial&adapter=off', 'adversarial&adapter=demo'] as const) {
test(`runtime demo completes the scripted fixture for ${configuration}`, async ({ page }) => {
  test.setTimeout(30_000)
  await page.goto(`/runtime?fixture=${configuration}`)

  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtime.getByLabel('脚本 JSON').fill(scriptedFormSession())
  await runtime.getByRole('button', { name: '开始执行' }).click()

  await expect(runtime.getByText('已准备好，请在页面中提交')).toBeVisible({ timeout: 20_000 })
  await expect(runtime.getByRole('button', { name: '接收并执行' })).toHaveCount(0)
  await expect(runtime.getByText('已理解任务')).toBeVisible()
  await expect(runtime.getByText('正在操作：费用明细 1/2')).toBeVisible()
  await expect(runtime.locator('[data-activity-feed="true"]').getByText('已完成填写', { exact: true })).toBeVisible()
  await expect.poll(() => acceptanceState(page)).toEqual({
    title: '上海客户交流差旅报销', legalEntity: '每刻科技', department: '华东销售部',
    project: '客户 A 交付项目', currency: '人民币', detailOpen: false, saving: false, submitted: false, validationErrors: [],
    details: [
      { type: '交通费', date: '2026-08-12', amount: '268', description: '高铁票' },
      { type: '餐饮费', date: '2026-08-13', amount: '186', description: '客户工作餐' },
    ],
  })
  await expect(page.getByText('交通费 · 2026-08-12 · 268 · 高铁票')).toBeVisible()
  await expect(page.getByText('餐饮费 · 2026-08-13 · 186 · 客户工作餐')).toBeVisible()
  await expect(page.getByText('已提交报销单')).toHaveCount(0)

  await runtime.getByRole('button', { name: '关闭 AI 协作' }).click()
  await expect(runtime.getByRole('button', { name: '打开 AI 协作' })).toBeVisible()
  await expect(runtime.locator('[data-maycur-ai-panel="true"]')).toHaveCount(0)
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await expect(runtime.getByText('已准备好，请在页面中提交')).toBeVisible()
})
}

test('default host page does not inject the runtime', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[data-maycur-ai-runtime="true"]')).toHaveCount(0)
})
