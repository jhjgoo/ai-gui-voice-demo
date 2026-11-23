import { expect, test } from '@playwright/test'
import { collectReceivedFrames, reachedReadyForSubmit } from './real-llm-completion.js'

const agentCoreUrl = process.env.PLAYWRIGHT_AGENT_CORE_URL!

if (process.env.RUN_REAL_LLM === '1') {
  test('Qwen3.8 Flash fills one Runtime field without submission', async ({ page }, testInfo) => {
    test.skip(process.env.REAL_LLM_MODEL !== 'qwen3.8-flash', 'Qwen provider smoke')
    test.setTimeout(120_000)
    const frames: Array<Record<string, unknown>> = []
    const diagnostics: string[] = []
    page.on('pageerror', error => diagnostics.push(`pageerror:${error.message}`))
    page.on('requestfailed', request => diagnostics.push(`requestfailed:${request.url()}:${request.failure()?.errorText}`))
    page.on('websocket', socket => {
      socket.on('framereceived', event => {
        try { frames.push(JSON.parse(event.payload.toString())) } catch { /* Transport diagnostics may be non-JSON. */ }
      })
      socket.on('framesent', event => {
        try { diagnostics.push(`sent:${JSON.parse(event.payload.toString()).type}`) } catch { /* Non-JSON. */ }
      })
      socket.on('socketerror', error => diagnostics.push(`socketerror:${error}`))
    })
    await page.goto('/runtime?fixture=baseline&adapter=off')
    const runtime = page.locator('[data-maycur-ai-runtime="true"]')
    await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
    await runtime.getByLabel('执行模式').selectOption('agent')
    await runtime.getByLabel('模型').selectOption('qwen3.8-flash')
    await runtime.getByLabel('启用思考').uncheck()
    await runtime.getByLabel('启用 JEV Gate 风控').uncheck()
    await runtime.getByLabel('任务描述').fill('只将报销标题填写为测试标题，完成后停止。不要添加费用明细，不要提交。')
    try {
      await runtime.getByRole('button', { name: '开始执行' }).click()
      await expect.poll(() => frames.some(frame => frame.type === 'task.offered'), { timeout: 15_000 }).toBe(true)
      await expect.poll(async () => (await page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__))?.title, { timeout: 90_000 }).toBe('测试标题')
      await expect.poll(() => reachedReadyForSubmit(frames), { timeout: 60_000 }).toBe(true)
      const state = await page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__)
      expect(state).toMatchObject({ title: '测试标题', submitted: false })
      expect(state && 'details' in state && state.details).toEqual([])
    } finally {
      console.log(JSON.stringify({ frameTypes: frames.map(frame => frame.type), statuses: frames.filter(frame => frame.type === 'task.status').map(frame => frame.status), diagnostics, alerts: await runtime.locator('[role="alert"]').allTextContents(), state: await page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__).catch(() => undefined) }))
      await testInfo.attach('qwen-runtime-evidence', { contentType: 'application/json', body: JSON.stringify({ frames, state: await page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__).catch(() => undefined) }) })
    }
  })

  test('completes MiMo Runtime expense task with explicit clarification and readback', async ({ page }, testInfo) => {
    test.skip(process.env.REAL_LLM_MODEL !== 'mimo-v2.6-pro-ultraspeed', 'MiMo failure regression')
    test.setTimeout(210_000)
    const frames: Array<Record<string, any>> = []
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('websocket', socket => {
      socket.on('framereceived', event => {
        try { frames.push(JSON.parse(event.payload.toString())) } catch { /* Non-JSON is preserved by transport diagnostics. */ }
      })
      socket.on('socketerror', error => errors.push(error))
    })
    const startedAt = Date.now()
    try {
      await page.goto('/runtime?fixture=baseline&adapter=off')
      const runtime = page.locator('[data-maycur-ai-runtime="true"]')
      await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
      await runtime.getByLabel('执行模式').selectOption('agent')
      await runtime.getByLabel('模型').selectOption('mimo-v2.6-pro-ultraspeed')
      await runtime.getByLabel('启用思考').uncheck()
      await runtime.getByLabel('启用 JEV Gate 风控').uncheck()
      await runtime.getByLabel('任务描述').fill('填写上海客户交流差旅报销：法人每刻科技，华东销售部，项目客户 A；两条费用明细为高铁票和客户工作餐。缺少日期金额请先询问我，填写保存明细后停止，不提交报销单。')
      await runtime.getByRole('button', { name: '开始执行' }).click()
      await expect.poll(() => frames.some(frame => frame.type === 'task.offered'), { timeout: 15_000, message: 'Runtime must be accepted before judging model behavior' }).toBe(true)
      const answered = new Set<string>()
      await expect.poll(async () => {
        const question = frames.filter(frame => frame.type === 'user.question').at(-1)
        if (question && !answered.has(question.questionId)) {
          expect(question.purpose).not.toBe('action_authorization')
          const layer = page.locator('[data-maycur-ai-question-layer="true"]')
          if (question.allowFreeText && await layer.isVisible()) {
            await layer.locator('[data-maycur-ai-question-input="true"]').fill('项目选客户 A 交付项目。高铁票：交通费，2026-10-15，金额520元，说明高铁票；客户工作餐：餐饮费，2026-10-15，金额180元，说明客户工作餐。保存两条明细，不提交报销单。')
            await layer.getByRole('button', { name: '发送', exact: true }).click()
            answered.add(question.questionId)
          }
        }
        const status = frames.filter(frame => frame.type === 'task.status').at(-1)?.status
        if (status === 'failed' || frames.some(frame => frame.type === 'task.failed')) return 'failed'
        return status
      }, { timeout: 180_000, intervals: [300, 500, 1_000] }).toBe('ready_for_submit')
      expect(answered.size).toBeGreaterThan(0)
      const state = await page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__)
      expect(state).toMatchObject({ title: '上海客户交流差旅报销', legalEntity: '每刻科技', department: '华东销售部', project: '客户 A 交付项目', submitted: false })
      expect(state && 'details' in state && state.details).toEqual([
        { type: '交通费', date: '2026-10-15', amount: '520', description: '高铁票' },
        { type: '餐饮费', date: '2026-10-15', amount: '180', description: '客户工作餐' },
      ])
    } finally {
      await testInfo.attach('runtime-evidence', { contentType: 'application/json', body: JSON.stringify({ elapsedMs: Date.now() - startedAt, frames, errors, state: await page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__).catch(() => undefined) }) })
      console.log(JSON.stringify({ runtimeFrames: frames.length, lastStatus: frames.filter(frame => frame.type === 'task.status').at(-1)?.status, errors, state: await page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__).catch(() => undefined) }))
    }
  })

  test('records one real-model adversarial adapter run without submission', async ({ page }) => {
    test.setTimeout(210_000)
    const startedAt = Date.now()
    const frames = collectReceivedFrames(page)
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
        submitted: false,
        descriptions: expect.arrayContaining([expect.stringContaining('高铁票'), expect.stringContaining('工作餐')]),
      }))
      await expect.poll(() => reachedReadyForSubmit(frames), { timeout: 30_000 }).toBe(true)
      await expect(runtime.locator('[data-compact-latest]')).toContainText('填写完成，请在原页面检查后自行提交')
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
      submitted: false,
      expenses: expect.arrayContaining([
        expect.objectContaining({ description: expect.stringContaining('高铁票') }),
        expect.objectContaining({ description: expect.stringContaining('工作餐') }),
      ]),
    }))
  })

  test('records one real-model baseline expense run without submission', async ({ page }) => {
    test.setTimeout(210_000)
    const frames = collectReceivedFrames(page)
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
    await expect.poll(() => reachedReadyForSubmit(frames), { timeout: 30_000 }).toBe(true)
    await expect(runtime.locator('[data-compact-latest]')).toContainText('填写完成，请在原页面检查后自行提交')
  })
}
