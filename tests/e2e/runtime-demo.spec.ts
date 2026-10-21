import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { PageObservation } from '../../src/shared/protocol.js'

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

test('runtime fixture URL keeps the baseline contract and exposes the travel contract separately', async ({ page }) => {
  await page.goto('/runtime?fixture=baseline&adapter=off')
  await expect(page.getByText('baseline · adapter off')).toBeVisible()
  expect(await acceptanceState(page)).toEqual({
    title: '', legalEntity: '每刻科技', department: '华东销售部', project: '客户 A 交付项目', currency: '人民币',
    details: [], detailOpen: false, saving: false, submitted: false, validationErrors: [],
  })

  await page.goto('/runtime?fixture=adversarial&adapter=off')
  await expect(page.getByText('adversarial · adapter off')).toBeVisible()
  expect(await acceptanceState(page)).toEqual(expect.objectContaining({
    title: '', legalEntity: '', department: '', project: '', currency: '',
    itineraries: [], expenses: [], paymentAccount: '',
  }))
})

test('host fixture URL selects the same complex fixture as the runtime entry', async ({ page }) => {
  await page.goto('/?fixture=adversarial&adapter=off')

  await expect(page.getByText('adversarial · adapter off')).toBeVisible()
  await expect(page.getByRole('link', { name: '复杂组件' })).toHaveAttribute('aria-current', 'page')
})

test('runtime defaults to baseline and exposes a lightweight fixture switch', async ({ page }) => {
  await page.goto('/runtime')
  await expect(page.getByText('baseline · adapter off')).toBeVisible()
  await expect(page.getByRole('link', { name: '标准表单' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: '复杂组件' }).click()
  await expect(page).toHaveURL(/fixture=adversarial/)
  await expect(page.getByText('adversarial · adapter off')).toBeVisible()
})

test('runtime debug URL enables SDK console logging', async ({ page }) => {
  const logs: string[] = []
  page.on('console', (message) => logs.push(message.text()))

  await page.goto('/runtime?logLevel=debug')
  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtime.getByRole('button', { name: '开始执行' }).click()

  await expect.poll(() => logs.some((log) => log.includes('[MaycurAiRuntime][runtime.transport.connecting]'))).toBe(true)
})

test('fixture switching preserves the selected adapter', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=demo')

  await page.getByRole('link', { name: '标准表单' }).click()

  await expect(page).toHaveURL(/fixture=baseline&adapter=demo/)
  await expect(page.getByText('baseline · adapter demo')).toBeVisible()
})

test('Ant Design travel title updates the travel acceptance state', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')
  await page.getByLabel('报销标题').fill('受控标题')

  await expect.poll(() => acceptanceState(page)).toEqual(expect.objectContaining({ title: '受控标题' }))
})

test('Runtime observes the rendered value of a selected Ant Design combobox', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')

  const result = await page.evaluate(async () => {
    const runtimeModulePath = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const before = await runtime.observe()
    const owner = before.elements.find((element) => element.role === 'combobox' && element.accessibleName === '法人实体')
    if (!owner?.control) throw new Error('法人实体 combobox was not observed')
    const opening = await runtime.execute({ type: 'click', target: owner.handle })
    if (!opening.observation) throw new Error('Opening the combobox returned no settled observation')
    const opened = opening.observation
    const matching = opened.elements.filter((element) => element.accessibleName === '每刻科技'
      && element.availableActions?.includes('click'))
    const option = matching.find((element) => element.role === 'option' && element.optionFor === owner.control!.id)
    if (!option) return { ownerId: owner.control.id, matching }
    const selected = await runtime.execute({ type: 'click', target: option.handle })
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    const after = await runtime.observe()
    return {
      ownerId: owner.control.id,
      matching,
      selected: { status: selected.status, dispatch: selected.status === 'succeeded' ? selected.dispatch : undefined },
      value: after.elements.find((element) => element.role === 'combobox'
        && element.accessibleName === '法人实体')?.control?.value,
    }
  })

  expect(result.matching).toEqual([
    expect.objectContaining({ role: 'option', optionFor: result.ownerId }),
  ])
  expect(result.selected).toEqual({ status: 'succeeded', dispatch: 'sent' })
  await expect.poll(() => acceptanceState(page)).toEqual(expect.objectContaining({ legalEntity: '每刻科技' }))
  expect(result.value).toBe('每刻科技')
})

test('Runtime stages Ant Design TreeSelect and Cascader choices under their active owners', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')

  const result = await page.evaluate(async () => {
    const runtimeModulePath = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const owner = (observation: Awaited<ReturnType<typeof runtime.observe>>, label: string) => observation.elements.find(element => element.role === 'combobox' && element.accessibleName === label)!

    let observation = await runtime.observe()
    const department = owner(observation, '费用承担部门')
    observation = (await runtime.execute({ type: 'click', target: department.handle })).observation!
    const departmentChoice = observation.elements.find(element => element.role === 'treeitem' && element.accessibleName === '华东销售部')
    if (!departmentChoice) throw new Error('TreeSelect choice was not observed')
    const departmentOwner = departmentChoice.optionFor
    observation = (await runtime.execute({ type: 'click', target: departmentChoice.handle })).observation!
    const departmentValue = owner(observation, '费用承担部门').control?.value

    const project = owner(observation, '项目')
    observation = (await runtime.execute({ type: 'click', target: project.handle })).observation!
    const branch = observation.elements.find(element => element.role === 'menuitemcheckbox' && element.accessibleName === '客户')
    if (!branch) throw new Error('Cascader branch was not observed')
    const branchOwner = branch.optionFor
    observation = (await runtime.execute({ type: 'click', target: branch.handle })).observation!
    const projectChoice = observation.elements.find(element => element.role === 'menuitemcheckbox' && element.accessibleName === '客户拜访')
    if (!projectChoice) throw new Error('Cascader leaf was not observed')
    const leafOwner = projectChoice.optionFor
    observation = (await runtime.execute({ type: 'click', target: projectChoice.handle })).observation!

    return {
      departmentControl: department.control?.id,
      departmentOwner,
      departmentValue,
      projectControl: project.control?.id,
      branchOwner,
      leafOwner,
      projectValue: owner(observation, '项目').control?.value,
    }
  })

  expect(result).toEqual({
    departmentControl: expect.any(String), departmentOwner: result.departmentControl, departmentValue: '华东销售部',
    projectControl: expect.any(String), branchOwner: result.projectControl, leafOwner: result.projectControl, projectValue: '客户 / 客户拜访',
  })
})

test('Ant Design travel fixture exposes a real itinerary workflow', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')

  await expect(page.getByRole('tab', { name: '行程信息' })).toBeVisible()
  await page.getByLabel('费用承担部门').click()
  await expect(page.getByRole('tree')).toBeVisible()
  await page.getByRole('tab', { name: '行程信息' }).click()
  await page.getByRole('button', { name: '添加行程' }).click()
  const drawer = page.getByRole('dialog', { name: '编辑行程' })
  await expect(drawer).toBeVisible()
  await drawer.getByLabel('出发地').fill('苏州')
  await drawer.getByLabel('目的地').fill('上海')
  await drawer.getByRole('button', { name: '保存行程' }).click()
  await expect(page.getByRole('cell', { name: '苏州' })).toBeVisible()
})

test('Runtime observes visible Select options portalled outside an Ant Design Modal', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')
  await page.getByRole('tab', { name: '费用明细' }).click()
  await page.getByRole('button', { name: '添加费用明细' }).click()
  await expect.poll(() => page.getByRole('dialog', { name: '费用明细' })
    .evaluate((element) => getComputedStyle(element).opacity)).not.toBe('0')
  await page.getByLabel('类型').click()
  await expect.poll(() => page.getByText('餐饮费', { exact: true }).locator('..').evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    return rect.width > 0 && rect.height > 0 && Boolean(hit && element.contains(hit))
  })).toBe(true)

  const result = await page.evaluate(async () => {
    const runtimeModulePath = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const option = (await runtime.observe()).elements.find((element) => element.accessibleName === '餐饮费')
    if (!option) throw new Error('餐饮费 is not an actionable page element')
    const selected = await runtime.execute({ type: 'click', target: option.handle })
    return { actions: option.availableActions, status: selected.status, title: document.querySelector('input[aria-label="类型"]')?.parentElement?.getAttribute('title') }
  })

  expect(result).toEqual({ actions: expect.arrayContaining(['click']), status: 'succeeded', title: '餐饮费' })
})

test('Runtime returns the settled Ant Design page after saving an expense detail', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')
  await page.getByRole('tab', { name: '费用明细' }).click()
  await page.getByRole('button', { name: '添加费用明细' }).click()

  const result = await page.evaluate(async () => {
    const runtimeModulePath = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const save = (await runtime.observe()).elements.find((element) => element.accessibleName === '保存明细')
    if (!save) throw new Error('保存明细 is not an actionable page element')
    return runtime.execute({ type: 'click', target: save.handle })
  })

  expect(result).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(result.observation?.elements.some((element) => element.accessibleName === '保存明细')).toBe(false)
  await expect.poll(() => acceptanceState(page)).toEqual(expect.objectContaining({
    expenses: [expect.objectContaining({ category: '', originalAmount: 0 })],
  }))
})

test.skip('legacy hand-written detail value normalization was replaced by the Ant Design expense modal', async ({ page }) => {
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

test.skip('legacy hand-written detail re-render was replaced by the Ant Design expense modal', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=demo')

  const addTile = page.getByText('添加费用明细', { exact: true })
  const firstAddTile = await addTile.elementHandle()
  expect(firstAddTile).not.toBeNull()
  await addTile.click()
  await page.getByLabel('说明').fill('首条明细')
  await page.getByText('保存明细', { exact: true }).click()

  await expect(page.locator('[data-detail-overlay]')).toHaveCount(0)
  await expect(page.getByText('交通费 ·  ·  · 首条明细')).toBeVisible()
  expect(await firstAddTile!.evaluate((element) => element.isConnected)).toBe(false)
  await addTile.click()
  await expect(page.locator('[data-detail-overlay]')).toBeVisible()
})

test.skip('legacy hand-written pending save was replaced by the Ant Design expense modal', async ({ page }) => {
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

test.skip('legacy hand-written modal generation was replaced by the Ant Design expense modal', async ({ page }) => {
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
  await runtime.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
  await expect(runtime.getByText('协作任务：填写客户拜访费用报销单')).toBeVisible()
})

test('adversarial runtime pre-fills a demo-only travel session', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')
  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()

  const session = JSON.parse(await runtime.getByLabel('脚本 JSON').inputValue())
  expect(session.travel).toMatchObject({ paymentAccount: '招商银行（1234）', linkedRequest: '差旅申请：上海客户交流' })
})

test('adversarial runtime reaches ready for submit with its default travel session', async ({ page }) => {
  test.setTimeout(30_000)
  await page.goto('/runtime?fixture=adversarial&adapter=off')
  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtime.getByRole('button', { name: '开始执行' }).click()

  await runtime.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
  await expect(runtime.getByText('已准备好，请在页面中提交')).toBeVisible({ timeout: 20_000 })
})

for (const configuration of ['baseline&adapter=off', 'adversarial&adapter=off', 'adversarial&adapter=demo'] as const) {
test(`runtime demo completes the scripted fixture for ${configuration}`, async ({ page }) => {
  test.setTimeout(30_000)
  await page.goto(`/runtime?fixture=${configuration}`)

  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtime.getByLabel('脚本 JSON').fill(scriptedFormSession())
  await runtime.getByRole('button', { name: '开始执行' }).click()
  await expect(runtime.locator('[data-maycur-ai-compact="true"]')).toBeVisible()
  await runtime.getByRole('button', { name: '展开 AI 协作', exact: true }).click()

  await expect(runtime.getByText('已准备好，请在页面中提交')).toBeVisible({ timeout: 20_000 })
  await expect(runtime.getByRole('button', { name: '接收并执行' })).toHaveCount(0)
  await expect(runtime.getByText('已理解任务')).toBeVisible()
  await expect(runtime.getByText('正在操作：费用明细 1/2')).toBeVisible()
  await expect(runtime.locator('[data-activity-feed="true"]').getByText('已完成填写', { exact: true })).toBeVisible()
  if (configuration === 'baseline&adapter=off') {
    await expect.poll(() => acceptanceState(page)).toEqual({
      title: '上海客户交流差旅报销', legalEntity: '每刻科技', department: '华东销售部',
      project: '客户 A 交付项目', currency: '人民币', detailOpen: false, saving: false, submitted: false, validationErrors: [],
      details: [
        { type: '交通费', date: '2026-08-12', amount: '268', description: '高铁票' },
        { type: '餐饮费', date: '2026-08-13', amount: '186', description: '客户工作餐' },
      ],
    })
  } else {
    await expect.poll(() => acceptanceState(page)).toEqual(expect.objectContaining({
      title: '上海客户交流差旅报销', legalEntity: '每刻科技', department: '华东销售部',
      project: '客户 A 交付项目', currency: '人民币',
      expenses: expect.arrayContaining([
        expect.objectContaining({ category: '交通费', occurredOn: '2026-08-12', originalAmount: 268, description: '高铁票' }),
        expect.objectContaining({ category: '餐饮费', occurredOn: '2026-08-13', originalAmount: 186, description: '客户工作餐' }),
      ]),
    }))
  }
  if (configuration === 'baseline&adapter=off') {
    await expect(page.getByText('交通费 · 2026-08-12 · 268 · 高铁票')).toBeVisible()
    await expect(page.getByText('餐饮费 · 2026-08-13 · 186 · 客户工作餐')).toBeVisible()
  } else {
    await expect(page.getByRole('cell', { name: '高铁票' })).toBeVisible()
    await expect(page.getByRole('cell', { name: '客户工作餐' })).toBeVisible()
  }
  await expect(page.getByText('已提交报销单')).toHaveCount(0)

  await runtime.getByRole('button', { name: '收缩 AI 协作' }).click()
  await expect(runtime.locator('[data-maycur-ai-compact="true"]')).toBeVisible()
  await expect(runtime.locator('[data-maycur-ai-panel="true"]')).toBeHidden()
  await runtime.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
  await expect(runtime.getByText('已准备好，请在页面中提交')).toBeVisible()
})
}

test('default host page does not inject the runtime', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[data-maycur-ai-runtime="true"]')).toHaveCount(0)
})

test('compact workbench preserves keyboard focus, scroll position and host interaction', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/CollaborationOverlay.ts'
    const { CollaborationOverlay } = await import(/* @vite-ignore */ path)
    const host = document.createElement('div')
    document.body.append(host)
    const overlay = new CollaborationOverlay(host.attachShadow({ mode: 'open' }), () => {}, { formSession: '{}' })
    Object.assign(window, { compactTestOverlay: overlay })
  })
  await page.getByRole('button', { name: '打开 AI 协作', exact: true }).click()
  await page.getByRole('button', { name: '开始执行', exact: true }).click()
  await page.evaluate(() => (window as any).compactTestOverlay.setTaskState('running'))
  const compact = page.locator('[data-maycur-ai-compact="true"]')
  await expect(compact).toBeVisible()
  const box = (await compact.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  await page.screenshot({ path: 'test-results/compact-workbench-mobile.png' })
  await page.getByRole('button', { name: '展开 AI 协作', exact: true }).focus()
  await page.evaluate(() => (window as any).compactTestOverlay.appendActivity('正在填写：金额'))
  await expect(page.getByRole('button', { name: '展开 AI 协作', exact: true })).toBeFocused()
  await page.getByRole('button', { name: '展开 AI 协作', exact: true }).press('Enter')
  await expect(page.getByRole('button', { name: '收缩 AI 协作', exact: true })).toBeFocused()
  await page.evaluate(() => {
    for (let i = 0; i < 60; i++) (window as any).compactTestOverlay.appendActivity(`步骤 ${i}`)
  })
  const feed = page.locator('[data-activity-feed="true"]')
  await feed.evaluate(el => { el.scrollTop = 20 })
  await page.evaluate(() => (window as any).compactTestOverlay.appendActivity('最后一步'))
  expect(await feed.evaluate(el => el.scrollTop)).toBe(20)
  await page.getByRole('button', { name: '收缩 AI 协作', exact: true }).click()
  await page.getByLabel('报销标题', { exact: true }).fill('人工修改')
  await expect(page.getByLabel('报销标题', { exact: true })).toHaveValue('人工修改')
  await page.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
  expect(await feed.evaluate(el => el.scrollTop)).toBe(20)
  await expect(feed.locator('li')).toHaveCount(62)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({ path: 'test-results/compact-workbench-expanded.png' })
})
