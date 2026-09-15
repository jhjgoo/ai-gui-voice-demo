import { expect, test } from '@playwright/test'

const agentCoreUrl = process.env.PLAYWRIGHT_AGENT_CORE_URL!

if (process.env.RUN_REAL_LLM === '1') {
  test('records one real-model adversarial adapter run without submission', async ({ page }) => {
    test.setTimeout(210_000)
    const startedAt = Date.now()
    await page.goto('/runtime?fixture=adversarial&adapter=demo')
    await expect.poll(async () => page.evaluate(async (coreUrl) => {
      const response = await fetch(`${coreUrl}/health`)
      if (!response.ok) return false
      const body: unknown = await response.json()
      return typeof body === 'object' && body !== null && 'agentAvailable' in body && body.agentAvailable === true
    }, agentCoreUrl)).toBe(true)

    const runtime = page.locator('[data-maycur-ai-runtime="true"]')
    await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
    await runtime.getByLabel('执行模式').selectOption('agent')
    await runtime.getByLabel('模型').selectOption(process.env.REAL_LLM_MODEL ?? 'deepseek-v4-flash')
    await runtime.getByLabel('启用思考').uncheck()
    await expect(runtime.getByLabel('启用思考')).not.toBeChecked()
    await runtime.getByRole('button', { name: '开始执行' }).click()
    try {
      await expect.poll(async () => page.evaluate(() => {
        const state = (window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; expenses?: Array<{ description?: string }>; submitted?: boolean } }).__DEMO_ACCEPTANCE_STATE__
        return state && Array.isArray(state.expenses) && {
          title: state.title,
          descriptions: state.expenses.map((detail) => detail.description),
          submitted: state.submitted ?? false,
        }
      }), { timeout: 180_000 }).toEqual(expect.objectContaining({
        title: '上海客户交流差旅报销',
        descriptions: expect.arrayContaining([expect.stringContaining('高铁票'), expect.stringContaining('工作餐')]),
      }))
      await expect(runtime.locator('[data-compact-latest]')).toContainText(/填写完成|协作未完成|等待你处理/)
    } catch (error) {
      const failure = await runtime.locator('[role="alert"]').allTextContents()
      console.log(JSON.stringify({ elapsedMs: Date.now() - startedAt, terminal: 'failed', failure }))
      throw error
    }

    const state = await page.evaluate(() => (
      window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; expenses?: unknown[]; submitted?: boolean } }
    ).__DEMO_ACCEPTANCE_STATE__)
    console.log(JSON.stringify({ elapsedMs: Date.now() - startedAt, terminal: 'ready_for_submit', state }))
    expect(state).toEqual(expect.objectContaining({
      title: '上海客户交流差旅报销',
      expenses: expect.arrayContaining([
        expect.objectContaining({ description: expect.stringContaining('高铁票') }),
        expect.objectContaining({ description: expect.stringContaining('工作餐') }),
      ]),
    }))
  })

  test('records one real-model baseline expense run without submission', async ({ page }) => {
    test.setTimeout(210_000)
    await page.goto('/runtime?fixture=baseline&adapter=off')
    await expect.poll(async () => page.evaluate(async (coreUrl) => (await (await fetch(`${coreUrl}/health`)).json()).agentAvailable === true, agentCoreUrl)).toBe(true)
    const runtime = page.locator('[data-maycur-ai-runtime="true"]')
    await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
    await runtime.getByLabel('执行模式').selectOption('agent')
    await runtime.getByLabel('模型').selectOption(process.env.REAL_LLM_MODEL ?? 'deepseek-v4-flash')
    await runtime.getByLabel('启用思考').uncheck()
    await runtime.getByRole('button', { name: '开始执行' }).click()
    await expect.poll(async () => page.evaluate(() => {
      const state = (window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; details?: Array<{ description?: string }>; submitted?: boolean } }).__DEMO_ACCEPTANCE_STATE__
      return state && Array.isArray(state.details) && { title: state.title, descriptions: state.details.map((detail) => detail.description), submitted: state.submitted }
    }), { timeout: 180_000 }).toEqual(expect.objectContaining({ title: '上海客户交流差旅报销', submitted: false, descriptions: expect.arrayContaining([expect.stringContaining('高铁票'), '客户工作餐']) }))
    await expect(runtime.locator('[data-compact-latest]')).toContainText(/填写完成|协作未完成|等待你处理/)
  })
}
