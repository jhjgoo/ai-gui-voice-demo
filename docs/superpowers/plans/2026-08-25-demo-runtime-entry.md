# Demo Runtime 直接验收入口 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让本地 Demo 可在不手工获取 Token 的情况下，通过 `/runtime` 验收与书签相同的动态 IIFE SDK 注入和 M2b 协作流程，同时保持非 Demo 模式的 Runtime 鉴权不变。

**Architecture:** AgentCore 在 WebSocket upgrade 边界用显式 `DEMO_RUNTIME_AUTH=disabled` 放宽 Token 校验，但始终校验 Origin 和 `/runtime` 路径；SDK 仅将 Token 参数变为可选，不知晓 Demo 模式。新的 `/runtime` 页面复用 `ExpenseForm`，从构建产物动态加载同一个 IIFE 并初始化；默认 `/` 仍不加载 Runtime。

**Tech Stack:** TypeScript、Node `http`/`ws`、React 19、Vite 7、Vitest、Playwright。

---

## 文件结构

| 文件 | 改动职责 |
| --- | --- |
| `src/server/server.ts` | 在 upgrade 处显式实现 Demo 免 Token 的唯一例外。 |
| `src/web/sdk-runtime/RuntimeClient.ts` | Token 可选时不写入 WebSocket query。 |
| `src/web/sdk-runtime/iife-entry.ts` | 对外 `RuntimeInit.bootstrapToken` 变为可选并透传。 |
| `runtime.html` | `/runtime` 的 Vite HTML 入口。 |
| `src/web/runtime-demo.tsx` | 渲染宿主表单并动态加载构建 IIFE。 |
| `vite.config.ts` | 将 `/runtime` 映射到 `runtime.html`，并加入构建输入。 |
| `tests/agent.test.ts` | 覆盖 Demo 免 Token、生产拒绝和 Origin 约束。 |
| `tests/runtime-client.test.ts` | 覆盖无 Token 的 SDK WebSocket URL。 |
| `tests/e2e/runtime-demo.spec.ts` | 覆盖真实 `/runtime` 路由的自动注入和完整任务。 |
| `tests/build-output.test.ts` | 断言 `dist/runtime.html` 与 IIFE 同时产出。 |
| `README.md` | 记录三个入口、Demo 命令和书签模式安全边界。 |

### Task 1: 固化 AgentCore 的 Demo 鉴权边界

**Files:**

- Modify: `tests/agent.test.ts`
- Modify: `src/server/server.ts:20-25,625-649`

- [x] **Step 1: 写出无 Token 在默认模式仍被拒绝的回归测试**

  在 `tests/agent.test.ts` 的现有 `rejects cross-origin Runtime upgrades...` 测试旁增加一个直接使用空 Token 的断言，保留既有 `validateBootstrapToken` 覆盖：

  ```ts
  it('requires a token unless the explicit Demo switch is disabled', async () => {
    const securedBaseUrl = await start({
      toolTimeoutMs: 1_000,
      validateBootstrapToken: (token) => token === 'accepted',
    })
    await expect(rejectedRuntimeClient(securedBaseUrl, '')).rejects
      .toThrow('Unexpected response: 401')
  })
  ```

- [x] **Step 2: 写出 Demo 模式可无 Token 连接且仍拒绝错误 Origin 的测试**

  以 `vi.stubEnv` / `vi.unstubAllEnvs` 在单个测试中设置 `DEMO_RUNTIME_AUTH=disabled`。在 `start({ toolTimeoutMs: 1_000 })` 后，空 Token 的 `runtimeClient(baseUrl, '')` 必须成功；相同条件下 `origin: 'https://untrusted.example'` 必须为 `403`。测试结束显式关闭两个 socket，避免 `afterEach` 卡住。

- [x] **Step 3: 先运行服务器单测，确认新用例在实现前失败**

  Run: `rtk npx vitest run tests/agent.test.ts`

  Expected: 新的 Demo 无 Token 连接断言失败，状态为 `401`。

- [x] **Step 4: 在 upgrade 边界实现唯一的 Demo 例外**

  在 `src/server/server.ts` 的 upgrade 回调中，保留 Origin 与 pathname 检查的顺序；只替换 Token 条件：

  ```ts
  const demoRuntimeAuthDisabled = process.env.DEMO_RUNTIME_AUTH === 'disabled'
  const authorized = demoRuntimeAuthDisabled
    || (token !== null && (options.validateBootstrapToken ?? validateEnvironmentBootstrapToken)(token))
  if (!authorized) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
    socket.destroy()
    return
  }
  ```

  不在 `AgentServerOptions` 中新增 `skipAuth`、不以 `NODE_ENV` 推断 Demo 模式，也不移动/放宽 Origin 检查。

- [x] **Step 5: 运行服务器单测确认通过**

  Run: `rtk npx vitest run tests/agent.test.ts`

  Expected: 所有 `tests/agent.test.ts` 测试通过；无 Token 仅在显式 Demo 开关下成功。

### Task 2: 使 SDK 初始化在 Demo 模式不携带 Token

**Files:**

- Modify: `tests/runtime-client.test.ts`
- Modify: `src/web/sdk-runtime/RuntimeClient.ts:27-40,52-69`
- Modify: `src/web/sdk-runtime/iife-entry.ts:7-11,17-52`

- [x] **Step 1: 写 RuntimeClient 无 Token 不追加 query 参数的单测**

  在 `tests/runtime-client.test.ts` 增加 socketFactory 记录 URL 的测试：

  ```ts
  it('connects without a token query when no bootstrap token was supplied', () => {
    let url = ''
    const client = new RuntimeClient({
      gatewayUrl: 'ws://gateway.test/runtime?source=demo',
      pageId: 'page-1', runtime: { observe: vi.fn(), execute: vi.fn() },
      page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
      socketFactory: (value) => { url = value; return new FakeSocket() },
    })
    client.start()
    expect(new URL(url).searchParams.get('token')).toBeNull()
    expect(new URL(url).searchParams.get('source')).toBe('demo')
  })
  ```

- [x] **Step 2: 先运行单测，确认 TypeScript 因缺少必填字段失败**

  Run: `rtk npx vitest run tests/runtime-client.test.ts`

  Expected: `RuntimeClientOptions` 要求 `bootstrapToken` 的类型错误或测试失败。

- [x] **Step 3: 将 Token 改为可选并保留有 Token 的现有语义**

  在 `RuntimeClientOptions` 与 `RuntimeInit` 中使用 `bootstrapToken?: string`；在 `start()` 只在值非空时设置 query：

  ```ts
  const gateway = new URL(this.options.gatewayUrl)
  if (this.options.bootstrapToken) gateway.searchParams.set('token', this.options.bootstrapToken)
  ```

  `iife-entry.ts` 继续解构与透传该字段。不要让 SDK 读取 `DEMO_RUNTIME_AUTH` 或新增加 Demo 分支。

- [x] **Step 4: 运行 Runtime 单测和类型检查**

  Run: `rtk npx vitest run tests/runtime-client.test.ts && rtk npx tsc --noEmit`

  Expected: 通过；所有原先携带 Token 的测试仍保持其 query 与握手行为。

### Task 3: 增加 `/runtime` 动态注入验收页

**Files:**

- Create: `runtime.html`
- Create: `src/web/runtime-demo.tsx`
- Modify: `vite.config.ts:4-25`
- Modify: `tests/build-output.test.ts`
- Create: `tests/e2e/runtime-demo.spec.ts`
- Modify: `playwright.config.ts:20-25`

- [x] **Step 1: 写构建产物失败断言**

  在 `tests/build-output.test.ts` 加入：

  ```ts
  expect(existsSync('dist/runtime.html')).toBe(true)
  ```

  Run: `rtk npm run build`

  Expected: `dist/runtime.html` 不存在，`tests/build-output.test.ts` 失败。

- [x] **Step 2: 创建最小 Vite 页面和 React 入口**

  新建 `runtime.html`，与 `index.html` 同样只包含 `#root`，但加载 `/src/web/runtime-demo.tsx`。

  新建 `src/web/runtime-demo.tsx`，使用已有 `ExpenseForm`，动态插入构建 IIFE，且只在 IIFE 成功加载后 init：

  ```tsx
  import { createRoot } from 'react-dom/client'
  import { ExpenseForm } from './host-form/ExpenseForm'

  const gatewayUrl = () => {
    const base = import.meta.env.VITE_AGENT_CORE_URL ?? `${location.protocol}//${location.hostname}:8000`
    return `${base.replace(/^http/, 'ws')}/runtime`
  }

  const loadRuntime = () => new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = '/dist/ai-page-runtime.iife.js'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('AI Runtime 加载失败'))
    document.head.append(script)
  })

  void loadRuntime().then(() => window.MaycurAiPageRuntime?.init({ gatewayUrl() }))
  createRoot(document.getElementById('root')!).render(<ExpenseForm />)
  ```

  将成功返回的 handle 保存在模块局部变量，并监听 `pagehide` 调用 `destroy()`；`catch` 时向 `#root` 追加一个 `role="alert"` 的中文错误文本。不要给 `ExpenseForm` 增加 SDK 参数或回调。

- [x] **Step 3: 让 Vite 同时支持开发与构建路由**

  将 `harnessRoute` 改名为表达多静态页职责的 `demoRouteAliases`，用路由表处理 `/harness` 与 `/runtime`：

  ```ts
  const routeToHtml: Record<string, string> = {
    '/harness': '/harness.html',
    '/runtime': '/runtime.html',
  }
  // middleware: request.url = request.url.replace(pathname, routeToHtml[pathname])
  ```

  在 build `rollupOptions.input` 增加 `runtime: 'runtime.html'`。保留 React plugin 和 IIFE mode 配置不变。

- [x] **Step 4: 构建并确认 HTML 与 IIFE 同时产出**

  Run: `rtk npm run build`

  Expected: `dist/runtime.html`、`dist/ai-page-runtime.iife.js` 均存在，构建产物单测通过。

- [x] **Step 5: 写 `/runtime` 免 Token 端到端测试**

  新建 `tests/e2e/runtime-demo.spec.ts`：

  ```ts
  test('runtime demo dynamically injects the IIFE and completes the fixture without a token', async ({ page }) => {
    test.setTimeout(30_000)
    await page.goto('/runtime')
    const runtime = page.locator('[data-maycur-ai-runtime="true"]')
    await expect(runtime).toHaveCount(1)
    await runtime.getByRole('button', { name: '开始协作' }).click()
    await runtime.getByRole('button', { name: '接收并执行' }).click()
    await expect(runtime.getByText('已准备好，请在页面中提交')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByLabel('报销标题')).toHaveValue('上海客户交流差旅报销')
    await expect(page.getByText('已提交报销单')).toHaveCount(0)
  })
  ```

  同文件增加 `page.goto('/')` 后断言 `[data-maycur-ai-runtime]` 为 0 的回归用例，确保默认宿主没有被验收页改造。

- [x] **Step 6: 让默认 Playwright AgentCore 显式使用 Demo 免鉴权**

  在 `playwright.config.ts` 的默认 `agentCoreEnv(false)` 添加：

  ```ts
  DEMO_RUNTIME_AUTH: 'disabled',
  ```

  保留确定性 Token，以确保现有“有 Token”E2E 不因改造而失去回归覆盖。`RUN_REAL_LLM=1` 的生产环境分支不设置该值。

- [x] **Step 7: 执行全部 E2E**

  Run: `rtk npm run test:e2e`

  Expected: 新 `/runtime` 无 Token E2E 通过；既有注入、候选、接管、移动端与 M1 Harness 场景全绿。

### Task 4: 完成演示说明与最终验证

**Files:**

- Modify: `README.md:7-109`
- Modify: `CONTEXT.md:4-17`

- [x] **Step 1: 更新入口和本地演示命令**

  README 的入口表扩展为三行：`/` 纯宿主、`/runtime` 已注入 SDK 的 M2b 验收页、`/harness` M1 回归。新增“本地 Demo 免鉴权”小节，命令为：

  ```bash
  export MAYCUR_ALLOWED_ORIGIN='http://127.0.0.1:5173'
  export DEMO_RUNTIME_AUTH='disabled'
  npm run dev:server
  ```

  说明该开关仅用于本机演示；删除该变量后必须恢复短期 Token 配置。不要把免鉴权作为正式书签用法示范。

- [x] **Step 2: 更新书签示例的双模式说明**

  README 的动态脚本示例保留正式 `bootstrapToken`；在其下增加 Demo 说明：`/runtime` 已自动使用同一 IIFE，书签在 `DEMO_RUNTIME_AUTH=disabled` 时只传 `gatewayUrl`。明确两者都不创建 iframe/宿主工具桥。

- [x] **Step 3: 更新统一语言与范围边界**

  在 `CONTEXT.md` 补充 **Demo runtime auth**：只在显式 `DEMO_RUNTIME_AUTH=disabled` 时按 `allowedOrigin` 接受无 Token 本机连接；生产始终需短期 Token。补充 `/runtime` 是 M2b 验收入口而非正式宿主接入要求。

- [x] **Step 4: 进行最终全量验证**

  Run:

  ```bash
  rtk npm run build
  rtk npm test
  rtk npm run test:e2e
  rtk git diff --check
  ```

  Expected: 全部通过；手工启动时，`/runtime` 可出现「开始协作」并完成 Fixture，`/` 无协作根节点，`/harness` 正常打开。

- [x] **Step 5: 记录验收结果但不提交**

  在最终交付中列出构建、Vitest、Playwright 的真实输出；不要执行 Git commit（按当前项目协作约定由用户自行提交）。
