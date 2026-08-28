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
    await runtime.getByRole('button', { name: '开始执行' }).click()
    await expect(runtime.getByText('已准备好，请在页面中提交')).toBeVisible({ timeout: 180_000 })

    const state = await page.evaluate(() => (
      window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; details: unknown[]; submitted: boolean } }
    ).__DEMO_ACCEPTANCE_STATE__)
    console.log(JSON.stringify({ elapsedMs: Date.now() - startedAt, terminal: 'ready_for_submit', state }))
    expect(state).toEqual(expect.objectContaining({
      title: '上海客户交流差旅报销', submitted: false,
      details: expect.arrayContaining([
        expect.objectContaining({ description: '高铁票' }),
        expect.objectContaining({ description: '客户工作餐' }),
      ]),
    }))
  })
}
