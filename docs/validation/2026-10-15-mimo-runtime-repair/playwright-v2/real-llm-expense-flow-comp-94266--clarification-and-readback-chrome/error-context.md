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
Received: "executing"

Call Log:
- Timeout 180000ms exceeded while waiting on the predicate
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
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
        - button "添加费用明细" [ref=e24] [cursor=pointer]
        - list
      - button "提交报销单" [ref=e25] [cursor=pointer]
  - region "AI 协作面板" [ref=e26]:
    - generic [ref=e27]:
      - strong [ref=e28]: AI 协作
      - button "关闭 AI 协作" [ref=e29] [cursor=pointer]: ×
    - paragraph [ref=e30]: 在当前页面协助操作；脚本模式执行确定性脚本，Agent 模式逐步处理，JEV 模式快速执行并在需要时回退。
    - generic [ref=e31]:
      - generic [ref=e32]:
        - text: 执行方式
        - combobox "执行模式" [ref=e33]:
          - option "脚本模式"
          - option "Agent 模式" [selected]
          - option "JEV 模式"
      - generic [ref=e34]:
        - combobox "模型" [ref=e35]:
          - option "deepseek-v4-pro"
          - option "deepseek-v4-flash"
          - option "GLM-5.3-FlashX 高速"
          - option "MiMo V2.6 Pro UltraSpeed" [selected]
        - generic [ref=e36]:
          - text: 思考
          - checkbox "启用思考" [ref=e37]
      - generic [ref=e38]:
        - text: JEV Gate 风控（逐动作判断重复与风险）
        - checkbox "启用 JEV Gate 风控" [ref=e39]
      - textbox "任务描述" [ref=e40]:
        - /placeholder: 告诉我你要完成什么，我会在当前页面协助操作。
        - text: 填写上海客户交流差旅报销：法人每刻科技，华东销售部，项目客户 A；两条费用明细为高铁票和客户工作餐。缺少日期金额请先询问我，填写保存明细后停止，不提交报销单。
    - button "开始执行" [ref=e41] [cursor=pointer]
    - list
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
  54  |       const evidence = `${testInfo.outputDir}/runtime-evidence.json`
  55  |       await testInfo.attach('runtime-evidence', { contentType: 'application/json', body: JSON.stringify({ elapsedMs: Date.now() - startedAt, frames, errors, state: await page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__).catch(() => undefined) }) })
  56  |       console.log(`RUNTIME_EVIDENCE=${evidence}`)
  57  |     }
  58  |   })
  59  | 
  60  |   test('records one real-model adversarial adapter run without submission', async ({ page }) => {
  61  |     test.setTimeout(210_000)
  62  |     const startedAt = Date.now()
  63  |     await page.goto('/runtime?fixture=adversarial&adapter=demo')
  64  |     await expect.poll(async () => page.evaluate(async (coreUrl) => {
  65  |       const response = await fetch(`${coreUrl}/health`)
  66  |       if (!response.ok) return false
  67  |       const body: unknown = await response.json()
  68  |       return typeof body === 'object' && body !== null && 'agentAvailable' in body && body.agentAvailable === true
  69  |     }, agentCoreUrl)).toBe(true)
  70  | 
  71  |     const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  72  |     await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  73  |     await runtime.getByLabel('执行模式').selectOption('agent')
  74  |     await runtime.getByLabel('模型').selectOption(process.env.REAL_LLM_MODEL ?? 'deepseek-v4-flash')
  75  |     await runtime.getByLabel('启用思考').uncheck()
  76  |     await expect(runtime.getByLabel('启用思考')).not.toBeChecked()
  77  |     await runtime.getByRole('button', { name: '开始执行' }).click()
  78  |     try {
  79  |       await expect.poll(async () => page.evaluate(() => {
  80  |         const state = (window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; expenses?: Array<{ description?: string }>; submitted?: boolean } }).__DEMO_ACCEPTANCE_STATE__
  81  |         return state && Array.isArray(state.expenses) && {
  82  |           title: state.title,
  83  |           descriptions: state.expenses.map((detail) => detail.description),
  84  |           submitted: state.submitted ?? false,
  85  |         }
  86  |       }), { timeout: 180_000 }).toEqual(expect.objectContaining({
  87  |         title: '上海客户交流差旅报销',
  88  |         descriptions: expect.arrayContaining([expect.stringContaining('高铁票'), expect.stringContaining('工作餐')]),
  89  |       }))
  90  |       await expect(runtime.locator('[data-compact-latest]')).toContainText(/填写完成|协作未完成|等待你处理/)
  91  |     } catch (error) {
  92  |       const failure = await runtime.locator('[role="alert"]').allTextContents()
  93  |       console.log(JSON.stringify({ elapsedMs: Date.now() - startedAt, terminal: 'failed', failure }))
  94  |       throw error
  95  |     }
  96  | 
  97  |     const state = await page.evaluate(() => (
  98  |       window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; expenses?: unknown[]; submitted?: boolean } }
  99  |     ).__DEMO_ACCEPTANCE_STATE__)
  100 |     console.log(JSON.stringify({ elapsedMs: Date.now() - startedAt, terminal: 'ready_for_submit', state }))
  101 |     expect(state).toEqual(expect.objectContaining({
  102 |       title: '上海客户交流差旅报销',
  103 |       expenses: expect.arrayContaining([
  104 |         expect.objectContaining({ description: expect.stringContaining('高铁票') }),
  105 |         expect.objectContaining({ description: expect.stringContaining('工作餐') }),
  106 |       ]),
  107 |     }))
  108 |   })
  109 | 
  110 |   test('records one real-model baseline expense run without submission', async ({ page }) => {
  111 |     test.setTimeout(210_000)
  112 |     await page.goto('/runtime?fixture=baseline&adapter=off')
  113 |     await expect.poll(async () => page.evaluate(async (coreUrl) => (await (await fetch(`${coreUrl}/health`)).json()).agentAvailable === true, agentCoreUrl)).toBe(true)
  114 |     const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  115 |     await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  116 |     await runtime.getByLabel('执行模式').selectOption('agent')
  117 |     await runtime.getByLabel('模型').selectOption(process.env.REAL_LLM_MODEL ?? 'deepseek-v4-flash')
  118 |     await runtime.getByLabel('启用思考').uncheck()
  119 |     await runtime.getByRole('button', { name: '开始执行' }).click()
  120 |     await expect.poll(async () => page.evaluate(() => {
  121 |       const state = (window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; details?: Array<{ description?: string }>; submitted?: boolean } }).__DEMO_ACCEPTANCE_STATE__
  122 |       return state && Array.isArray(state.details) && { title: state.title, descriptions: state.details.map((detail) => detail.description), submitted: state.submitted }
  123 |     }), { timeout: 180_000 }).toEqual(expect.objectContaining({ title: '上海客户交流差旅报销', submitted: false, descriptions: expect.arrayContaining([expect.stringContaining('高铁票'), '客户工作餐']) }))
  124 |     await expect(runtime.locator('[data-compact-latest]')).toContainText(/填写完成|协作未完成|等待你处理/)
  125 |   })
  126 | }
  127 | 
```