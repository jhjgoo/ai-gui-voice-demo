# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: real-llm-expense-flow.spec.ts >> records one real-model baseline expense run without submission
- Location: tests/e2e/real-llm-expense-flow.spec.ts:56:3

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 6
+ Received  + 3

- ObjectContaining {
-   "descriptions": ArrayContaining [
-     StringContaining "高铁票",
-     "客户工作餐",
-   ],
+ Object {
+   "descriptions": Array [],
    "submitted": false,
-   "title": "上海客户交流差旅报销",
+   "title": "",
  }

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
        - text: 填写上海客户交流差旅报销：法人每刻科技，华东销售部，项目客户 A；两条费用明细为高铁票和客户工作餐。
    - button "开始执行" [ref=e41] [cursor=pointer]
    - list
```

# Test source

```ts
  1  | import { expect, test } from '@playwright/test'
  2  | 
  3  | const agentCoreUrl = process.env.PLAYWRIGHT_AGENT_CORE_URL!
  4  | 
  5  | if (process.env.RUN_REAL_LLM === '1') {
  6  |   test('records one real-model adversarial adapter run without submission', async ({ page }) => {
  7  |     test.setTimeout(210_000)
  8  |     const startedAt = Date.now()
  9  |     await page.goto('/runtime?fixture=adversarial&adapter=demo')
  10 |     await expect.poll(async () => page.evaluate(async (coreUrl) => {
  11 |       const response = await fetch(`${coreUrl}/health`)
  12 |       if (!response.ok) return false
  13 |       const body: unknown = await response.json()
  14 |       return typeof body === 'object' && body !== null && 'agentAvailable' in body && body.agentAvailable === true
  15 |     }, agentCoreUrl)).toBe(true)
  16 | 
  17 |     const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  18 |     await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  19 |     await runtime.getByLabel('执行模式').selectOption('agent')
  20 |     await runtime.getByLabel('模型').selectOption(process.env.REAL_LLM_MODEL ?? 'deepseek-v4-flash')
  21 |     await runtime.getByLabel('启用思考').uncheck()
  22 |     await expect(runtime.getByLabel('启用思考')).not.toBeChecked()
  23 |     await runtime.getByRole('button', { name: '开始执行' }).click()
  24 |     try {
  25 |       await expect.poll(async () => page.evaluate(() => {
  26 |         const state = (window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; expenses?: Array<{ description?: string }>; submitted?: boolean } }).__DEMO_ACCEPTANCE_STATE__
  27 |         return state && Array.isArray(state.expenses) && {
  28 |           title: state.title,
  29 |           descriptions: state.expenses.map((detail) => detail.description),
  30 |           submitted: state.submitted ?? false,
  31 |         }
  32 |       }), { timeout: 180_000 }).toEqual(expect.objectContaining({
  33 |         title: '上海客户交流差旅报销',
  34 |         descriptions: expect.arrayContaining([expect.stringContaining('高铁票'), expect.stringContaining('工作餐')]),
  35 |       }))
  36 |       await expect(runtime.locator('[data-compact-latest]')).toContainText(/填写完成|协作未完成|等待你处理/)
  37 |     } catch (error) {
  38 |       const failure = await runtime.locator('[role="alert"]').allTextContents()
  39 |       console.log(JSON.stringify({ elapsedMs: Date.now() - startedAt, terminal: 'failed', failure }))
  40 |       throw error
  41 |     }
  42 | 
  43 |     const state = await page.evaluate(() => (
  44 |       window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; expenses?: unknown[]; submitted?: boolean } }
  45 |     ).__DEMO_ACCEPTANCE_STATE__)
  46 |     console.log(JSON.stringify({ elapsedMs: Date.now() - startedAt, terminal: 'ready_for_submit', state }))
  47 |     expect(state).toEqual(expect.objectContaining({
  48 |       title: '上海客户交流差旅报销',
  49 |       expenses: expect.arrayContaining([
  50 |         expect.objectContaining({ description: expect.stringContaining('高铁票') }),
  51 |         expect.objectContaining({ description: expect.stringContaining('工作餐') }),
  52 |       ]),
  53 |     }))
  54 |   })
  55 | 
  56 |   test('records one real-model baseline expense run without submission', async ({ page }) => {
  57 |     test.setTimeout(210_000)
  58 |     await page.goto('/runtime?fixture=baseline&adapter=off')
  59 |     await expect.poll(async () => page.evaluate(async (coreUrl) => (await (await fetch(`${coreUrl}/health`)).json()).agentAvailable === true, agentCoreUrl)).toBe(true)
  60 |     const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  61 |     await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  62 |     await runtime.getByLabel('执行模式').selectOption('agent')
  63 |     await runtime.getByLabel('模型').selectOption(process.env.REAL_LLM_MODEL ?? 'deepseek-v4-flash')
  64 |     await runtime.getByLabel('启用思考').uncheck()
  65 |     await runtime.getByRole('button', { name: '开始执行' }).click()
  66 |     await expect.poll(async () => page.evaluate(() => {
  67 |       const state = (window as typeof window & { __DEMO_ACCEPTANCE_STATE__?: { title: string; details?: Array<{ description?: string }>; submitted?: boolean } }).__DEMO_ACCEPTANCE_STATE__
  68 |       return state && Array.isArray(state.details) && { title: state.title, descriptions: state.details.map((detail) => detail.description), submitted: state.submitted }
> 69 |     }), { timeout: 180_000 }).toEqual(expect.objectContaining({ title: '上海客户交流差旅报销', submitted: false, descriptions: expect.arrayContaining([expect.stringContaining('高铁票'), '客户工作餐']) }))
     |                               ^ Error: expect(received).toEqual(expected) // deep equality
  70 |     await expect(runtime.locator('[data-compact-latest]')).toContainText(/填写完成|协作未完成|等待你处理/)
  71 |   })
  72 | }
  73 | 
```