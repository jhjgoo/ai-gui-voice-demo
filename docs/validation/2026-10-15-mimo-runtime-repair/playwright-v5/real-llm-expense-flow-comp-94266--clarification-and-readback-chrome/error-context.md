# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: real-llm-expense-flow.spec.ts >> completes MiMo Runtime expense task with explicit clarification and readback
- Location: tests/e2e/real-llm-expense-flow.spec.ts:6:3

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "ready_for_submit"
Received: "failed"

Call Log:
- Timeout 180000ms exceeded while waiting on the predicate
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - main [ref=e3]:
    - heading "费用报销单" [level=1] [ref=e4]
    - generic [ref=e5]: baseline · adapter off
    - navigation "测试场景" [ref=e6]:
      - link "标准表单" [ref=e7] [cursor=pointer]:
        - /url: "?fixture=baseline&adapter=off"
      - link "复杂组件" [ref=e8] [cursor=pointer]:
        - /url: "?fixture=adversarial&adapter=off"
    - paragraph [ref=e9]: 确认后的单据内容将在此填写。
    - generic [ref=e10]:
      - generic [ref=e11]:
        - generic [ref=e12]:
          - text: 报销标题
          - textbox "报销标题" [ref=e13]
        - generic [ref=e14]:
          - text: 法人实体
          - combobox "法人实体" [ref=e15]:
            - option "每刻科技" [selected]
            - option "每刻中国"
        - generic [ref=e16]:
          - text: 费用承担部门
          - combobox "费用承担部门" [ref=e17]:
            - option "华东销售部" [selected]
            - option "交付部"
            - option "售前部"
        - generic [ref=e18]:
          - text: 项目
          - combobox "项目" [ref=e19]:
            - option "客户 A 交付项目" [selected]
            - option "日常经营"
            - option "客户 B 实施项目"
            - option "客户 C 售前项目"
            - option "华东渠道建设"
            - option "产品体验优化"
            - option "财务共享升级"
            - option "销售效能提升"
            - option "海外业务拓展"
            - option "内部培训计划"
        - generic [ref=e20]:
          - text: 币种
          - combobox "币种" [ref=e21]:
            - option "人民币" [selected]
            - option "美元"
      - region "费用明细列表" [ref=e22]:
        - heading "费用明细" [level=2] [ref=e23]
        - button "添加费用明细" [active] [ref=e24] [cursor=pointer]
        - list
      - button "提交报销单" [ref=e25] [cursor=pointer]
    - dialog [ref=e26]:
      - generic [ref=e27]:
        - heading "费用明细" [level=2] [ref=e28]
        - generic [ref=e29]:
          - text: 类型
          - combobox "类型" [ref=e30]:
            - option "交通费" [selected]
            - option "餐饮费"
        - generic [ref=e31]:
          - text: 日期
          - textbox "日期" [ref=e32]
        - generic [ref=e33]:
          - text: 金额
          - spinbutton "金额" [ref=e34]
        - generic [ref=e35]:
          - text: 说明
          - textbox "说明" [ref=e36]
        - generic [ref=e37]:
          - button "取消" [ref=e38] [cursor=pointer]
          - button "保存明细" [ref=e39] [cursor=pointer]
  - complementary "AI 协作浮条" [ref=e40]:
    - generic [ref=e41]:
      - strong [ref=e42]: AI · 协作未完成
      - button "展开 AI 协作" [ref=e43] [cursor=pointer]: ⤢
    - generic [ref=e44]: 协作未完成
    - text: 展开查看完整记录
```

# Test source

```ts
  1   | import { expect, test } from '@playwright/test'
  2   | 
  3   | const agentCoreUrl = process.env.PLAYWRIGHT_AGENT_CORE_URL!
  4   | 
  5   | if (process.env.RUN_REAL_LLM === '1') {
  6   |   test('completes MiMo Runtime expense task with explicit clarification and readback', async ({ page }, testInfo) => {
  7   |     test.skip(process.env.REAL_LLM_MODEL !== 'mimo-v2.6-pro-ultraspeed', 'MiMo failure regression')
  8   |     test.setTimeout(210_000)
  9   |     const frames: Array<Record<string, any>> = []
  10  |     const errors: string[] = []
  11  |     page.on('pageerror', error => errors.push(error.message))
  12  |     page.on('websocket', socket => {
  13  |       socket.on('framereceived', event => {
  14  |         try { frames.push(JSON.parse(event.payload.toString())) } catch { /* Non-JSON is preserved by transport diagnostics. */ }
  15  |       })
  16  |       socket.on('socketerror', error => errors.push(error))
  17  |     })
  18  |     const startedAt = Date.now()
  19  |     try {
  20  |       await page.goto('/runtime?fixture=baseline&adapter=off')
  21  |       const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  22  |       await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  23  |       await runtime.getByLabel('执行模式').selectOption('agent')
  24  |       await runtime.getByLabel('模型').selectOption('mimo-v2.6-pro-ultraspeed')
  25  |       await runtime.getByLabel('启用思考').uncheck()
  26  |       await runtime.getByLabel('启用 JEV Gate 风控').uncheck()
  27  |       await runtime.getByLabel('任务描述').fill('填写上海客户交流差旅报销：法人每刻科技，华东销售部，项目客户 A；两条费用明细为高铁票和客户工作餐。缺少日期金额请先询问我，填写保存明细后停止，不提交报销单。')
  28  |       await runtime.getByRole('button', { name: '开始执行' }).click()
  29  |       await expect.poll(() => frames.some(frame => frame.type === 'task.offered'), { timeout: 15_000, message: 'Runtime must be accepted before judging model behavior' }).toBe(true)
  30  |       const answered = new Set<string>()
  31  |       await expect.poll(async () => {
  32  |         const question = frames.filter(frame => frame.type === 'user.question').at(-1)
  33  |         if (question && !answered.has(question.questionId)) {
  34  |           expect(question.purpose).not.toBe('action_authorization')
  35  |           const layer = page.locator('[data-maycur-ai-question-layer="true"]')
  36  |           if (question.allowFreeText && await layer.isVisible()) {
  37  |             await layer.locator('[data-maycur-ai-question-input="true"]').fill('项目选客户 A 交付项目。高铁票：交通费，2026-10-15，金额520元，说明高铁票；客户工作餐：餐饮费，2026-10-15，金额180元，说明客户工作餐。保存两条明细，不提交报销单。')
  38  |             await layer.getByRole('button', { name: '发送', exact: true }).click()
  39  |             answered.add(question.questionId)
  40  |           }
  41  |         }
  42  |         const status = frames.filter(frame => frame.type === 'task.status').at(-1)?.status
  43  |         if (status === 'failed' || frames.some(frame => frame.type === 'task.failed')) return 'failed'
  44  |         return status
> 45  |       }, { timeout: 180_000, intervals: [300, 500, 1_000] }).toBe('ready_for_submit')
      |                                                              ^ Error: expect(received).toBe(expected) // Object.is equality
  46  |       expect(answered.size).toBeGreaterThan(0)
  47  |       const state = await page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__)
  48  |       expect(state).toMatchObject({ title: '上海客户交流差旅报销', legalEntity: '每刻科技', department: '华东销售部', project: '客户 A 交付项目', submitted: false })
  49  |       expect(state && 'details' in state && state.details).toEqual([
  50  |         { type: '交通费', date: '2026-10-15', amount: '520', description: '高铁票' },
  51  |         { type: '餐饮费', date: '2026-10-15', amount: '180', description: '客户工作餐' },
  52  |       ])
  53  |     } finally {
  54  |       await testInfo.attach('runtime-evidence', { contentType: 'application/json', body: JSON.stringify({ elapsedMs: Date.now() - startedAt, frames, errors, state: await page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__).catch(() => undefined) }) })
  55  |       console.log(JSON.stringify({ runtimeFrames: frames.length, lastStatus: frames.filter(frame => frame.type === 'task.status').at(-1)?.status, errors, state: await page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__).catch(() => undefined) }))
  56  |     }
  57  |   })
  58  | 
  59  |   test('records one real-model adversarial adapter run without submission', async ({ page }) => {
  60  |     test.setTimeout(210_000)
  61  |     const startedAt = Date.now()
  62  |     await page.goto('/runtime?fixture=adversarial&adapter=demo')
  63  |     await expect.poll(async () => page.evaluate(async (coreUrl) => {
  64  |       const response = await fetch(`${coreUrl}/health`)
  65  |       if (!response.ok) return false
  66  |       const body: unknown = await response.json()
  67  |       return typeof body === 'object' && body !== null && 'agentAvailable' in body && body.agentAvailable === true
  68  |     }, agentCoreUrl)).toBe(true)
  69  | 
  70  |     const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  71  |     await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  72  |     await runtime.getByLabel('执行模式').selectOption('agent')
  73  |     await runtime.getByLabel('模型').selectOption(process.env.REAL_LLM_MODEL ?? 'deepseek-v4-flash')
  74  |     await runtime.getByLabel('启用思考').uncheck()
  75  |     await expect(runtime.getByLabel('启用思考')).not.toBeChecked()
  76  |     await runtime.getByRole('button', { name: '开始执行' }).click()
  77  |     try {
  78  |       await expect.poll(async () => page.evaluate(() => {
  79  |         const state = (window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; expenses?: Array<{ description?: string }>; submitted?: boolean } }).__DEMO_ACCEPTANCE_STATE__
  80  |         return state && Array.isArray(state.expenses) && {
  81  |           title: state.title,
  82  |           descriptions: state.expenses.map((detail) => detail.description),
  83  |           submitted: state.submitted ?? false,
  84  |         }
  85  |       }), { timeout: 180_000 }).toEqual(expect.objectContaining({
  86  |         title: '上海客户交流差旅报销',
  87  |         descriptions: expect.arrayContaining([expect.stringContaining('高铁票'), expect.stringContaining('工作餐')]),
  88  |       }))
  89  |       await expect(runtime.locator('[data-compact-latest]')).toContainText(/填写完成|协作未完成|等待你处理/)
  90  |     } catch (error) {
  91  |       const failure = await runtime.locator('[role="alert"]').allTextContents()
  92  |       console.log(JSON.stringify({ elapsedMs: Date.now() - startedAt, terminal: 'failed', failure }))
  93  |       throw error
  94  |     }
  95  | 
  96  |     const state = await page.evaluate(() => (
  97  |       window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; expenses?: unknown[]; submitted?: boolean } }
  98  |     ).__DEMO_ACCEPTANCE_STATE__)
  99  |     console.log(JSON.stringify({ elapsedMs: Date.now() - startedAt, terminal: 'ready_for_submit', state }))
  100 |     expect(state).toEqual(expect.objectContaining({
  101 |       title: '上海客户交流差旅报销',
  102 |       expenses: expect.arrayContaining([
  103 |         expect.objectContaining({ description: expect.stringContaining('高铁票') }),
  104 |         expect.objectContaining({ description: expect.stringContaining('工作餐') }),
  105 |       ]),
  106 |     }))
  107 |   })
  108 | 
  109 |   test('records one real-model baseline expense run without submission', async ({ page }) => {
  110 |     test.setTimeout(210_000)
  111 |     await page.goto('/runtime?fixture=baseline&adapter=off')
  112 |     await expect.poll(async () => page.evaluate(async (coreUrl) => (await (await fetch(`${coreUrl}/health`)).json()).agentAvailable === true, agentCoreUrl)).toBe(true)
  113 |     const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  114 |     await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  115 |     await runtime.getByLabel('执行模式').selectOption('agent')
  116 |     await runtime.getByLabel('模型').selectOption(process.env.REAL_LLM_MODEL ?? 'deepseek-v4-flash')
  117 |     await runtime.getByLabel('启用思考').uncheck()
  118 |     await runtime.getByRole('button', { name: '开始执行' }).click()
  119 |     await expect.poll(async () => page.evaluate(() => {
  120 |       const state = (window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; details?: Array<{ description?: string }>; submitted?: boolean } }).__DEMO_ACCEPTANCE_STATE__
  121 |       return state && Array.isArray(state.details) && { title: state.title, descriptions: state.details.map((detail) => detail.description), submitted: state.submitted }
  122 |     }), { timeout: 180_000 }).toEqual(expect.objectContaining({ title: '上海客户交流差旅报销', submitted: false, descriptions: expect.arrayContaining([expect.stringContaining('高铁票'), '客户工作餐']) }))
  123 |     await expect(runtime.locator('[data-compact-latest]')).toContainText(/填写完成|协作未完成|等待你处理/)
  124 |   })
  125 | }
  126 | 
```