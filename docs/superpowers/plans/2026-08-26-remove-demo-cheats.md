# Remove Demo-Specific Execution from Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 AgentCore、Runtime Server 与注入式 SDK 只处理通用页面协作；费用报销 `FormSession` 脚本和 URL 驱动的验收探针不再伪装成 Agent 能力或进入普通 Runtime 路径。

**Architecture:** 保留两条明确命名的执行路径。Agent 路径以通用运行会话、用户 `taskInput` 和 `PageObservation/PageAction` 工作；Scripted 路径由服务端解析 `FormSession`，将其交给 Demo Maycur Adapter，并通过一个窄的 `ScriptExecutionPort` 请求相同的通用页面工具。SDK 不解析 `FormSession`，Runtime Server 不再为 Agent 预置费用单据，也不从 URL 启用 candidate/takeover 测试行为。

**Tech Stack:** TypeScript、Zod、LangChain、Node `ws`、React、Vitest、Playwright；不新增运行时依赖。

**Precondition:** 在干净分支或独立 worktree 执行；不得提交或覆盖当前工作区中与本计划无关的未提交修改。

---

## Scope and non-goals

- 保留 `/runtime` 的费用报销宿主页面、预填 Demo 任务和可编辑的脚本 JSON，它们是演示输入，不是 Runtime 通用能力。
- 保留 Scripted 模式，用于验证上游已经确认的 `FormSession` 能否被确定性 Adapter 执行；本期不实现通用表单编译器或多平台 Adapter 插件注册表。
- 保留现有 Agent ReAct、页面观察、原子动作、失败恢复和用户接管；本计划不改变模型选择、提示词或 UI 视觉设计。
- 删除运行时代码中的 `runtime-scenario=candidate` 与 `runtime-scenario=takeover` 行为。相同验收目标改由单元测试、Runtime Client 测试和用户真实接管 E2E 覆盖。

## Target file structure

| File | Responsibility after the change |
| --- | --- |
| `src/server/agent.ts` | Generic AgentCore、运行会话状态、页面工具调用，以及 Scripted Runner 所需的窄执行端口。不得出现费用字段、页面标签或 `FormSession`。 |
| `src/server/session-coordinator.ts` | 只协调 `sessionId/revision/status`；不得读写业务字段或 `fieldCode`。 |
| `src/demo/maycur-form-session.ts` | Demo Maycur 费用单的 Zod schema 和类型，仅 Server、Demo Adapter、fixture 测试导入。 |
| `src/demo/maycur-expense-script.ts` | 将 Demo `FormSession` 转为确定性的页面动作；所有费用字段和中文页面标签只允许存在于此文件。 |
| `src/server/server.ts` | HTTP Script Run 创建、通用 Runtime WebSocket 生命周期和 Agent/Scripted 调度；没有 fixture seed、URL scenario 或硬编码页面动作。 |
| `src/web/sdk-runtime/*` | 通用 DOM 感知、动作、Overlay、Runtime Client；不导入 Maycur schema 或费用 fixture。 |
| `src/web/m1-harness/*` | 旧 M1 iframe 验收辅助代码；不作为 `/runtime` 依赖。 |
| `tests/*` | 以测试 fixture 显式构造费用单据与 candidate/takeover 状态，不通过生产 Runtime URL 注入。 |

## Task 1: 建立不含业务字段的运行会话和脚本端口

**Files:**

- Modify: `src/server/session-coordinator.ts`
- Modify: `src/server/agent.ts`
- Modify: `tests/session-coordinator.test.ts`
- Modify: `tests/agent.test.ts`

- [ ] **Step 1: 为通用运行会话写失败测试。**

  将 `tests/session-coordinator.test.ts` 的构造输入改为只有会话标识和状态，断言接管、恢复和完成恢复时不产生任何业务 patch：

  ```ts
  const coordinator = new SessionCoordinator({ sessionId: 'run-1', revision: 0, status: 'executing' })
  expect(coordinator.takeover(3)).toEqual({ sessionId: 'run-1', revision: 1, status: 'waiting_user' })
  expect('confirm' in coordinator).toBe(false)
  ```

  在 `tests/agent.test.ts` 增加一个 Agent 运行断言：创建 Agent task 时只传入 `sessionId`，`runLangChain` 收到的模型用户消息仍只含 `taskInput`。

- [ ] **Step 2: 运行红测试。**

  Run:

  ```bash
  rtk npx vitest run tests/session-coordinator.test.ts tests/agent.test.ts
  ```

  Expected: FAIL，因为 `SessionCoordinator` 当前构造器要求 `FormSession`，并支持 `fieldCode` 确认。

- [ ] **Step 3: 将 `SessionCoordinator` 缩为运行状态机。**

  在 `src/server/session-coordinator.ts` 定义并只导出下列形状：

  ```ts
  export type RuntimeSession = {
    sessionId: string
    revision: number
    status: 'executing' | 'waiting_user' | 'ready_for_submit' | 'failed'
  }

  export class SessionCoordinator {
    constructor(session: RuntimeSession) {}
    snapshot(): RuntimeSession {}
    takeover(pageRevision: number): RuntimeSession | null {}
    resume(): RuntimeSession {}
    finishResume(): RuntimeSession {}
  }
  ```

  删除 `Confirmation`、`registerConfirmation`、`confirm`、`SessionPatch` 和所有 `fieldCode` 检查。每次状态转换递增 `revision`；重复或倒退的 page revision 仍返回 `null`。

- [ ] **Step 4: 在 AgentCore 暴露窄脚本端口，而不暴露业务会话。**

  在 `src/server/agent.ts` 新增：

  ```ts
  export type ScriptExecutionPort = {
    observe(): Promise<PageObservation>
    execute(action: PageAction): Promise<PageActionResult>
    activity(text: string): void
    waitForUser(message: string): void
  }

  export type ScriptedRunner = (port: ScriptExecutionPort) => Promise<void>
  ```

  `RunContext.session` 改为 `RuntimeSession`。`createRun` 和 `offerRuntimeTask` 只接收 `sessionId`，在内部创建 `{ sessionId, revision: 0, status: 'executing' }`。增加 `runScripted(context, runner)`，它负责 `task.started`、错误捕获和 `task.ready_for_submit`；传给 runner 的 port 只委托已有的 `observe`、`execute`、`activity`、`waitForUser` 私有逻辑。

  删除 `AgentCore.runScripted`、`elementFor` 以及所有费用字段字符串。`AgentCore.run(context)` 仅运行 `runLangChain(context)`；Scripted 调度由 Server 在下一任务调用公开的 `runScripted`。

- [ ] **Step 5: 运行绿测试。**

  Run:

  ```bash
  rtk npx vitest run tests/session-coordinator.test.ts tests/agent.test.ts
  rtk npx tsc --noEmit
  ```

  Expected: PASS；AgentCore 源码和 `RuntimeSession` 不含 `expense_`、`报销标题`、`费用明细`、`fieldCode`。

- [ ] **Step 6: Commit the isolated boundary change.**

  ```bash
  git add src/server/agent.ts src/server/session-coordinator.ts tests/agent.test.ts tests/session-coordinator.test.ts
  git commit -m "refactor: remove form semantics from agent core"
  ```

## Task 2: 将费用脚本和 FormSession 移入 Demo Maycur Adapter

**Files:**

- Create: `src/demo/maycur-form-session.ts`
- Create: `src/demo/maycur-expense-script.ts`
- Modify: `src/shared/protocol.ts`
- Modify: `src/server/server.ts`
- Modify: `tests/protocol.test.ts`
- Modify: `tests/agent.test.ts`
- Create: `tests/maycur-expense-script.test.ts`

- [ ] **Step 1: 写 Maycur Script Adapter 的失败测试。**

  在新建的 `tests/maycur-expense-script.test.ts` 中，用假的 `ScriptExecutionPort` 记录动作。断言 fixture 产生的首个动作定位“报销标题”，费用明细按“添加费用明细 → 类型/日期/金额/说明 → 保存明细”的顺序执行，且不会产生提交动作：

  ```ts
  const actions: PageAction[] = []
  await createMaycurExpenseScript(session)({
    observe: async () => observation,
    execute: async (action) => { actions.push(action); return succeeded(observation) },
    activity: () => undefined,
    waitForUser: (message) => { throw new Error(message) },
  })
  expect(actions.some((action) => action.type === 'click' && targetName(action) === '提交报销单')).toBe(false)
  ```

  增加 stale/rejected 覆盖：Adapter 可以在一次可证明未执行后以最新 observation 重定位同一标签；第二次失败调用 `waitForUser`，不得换填其它值。

- [ ] **Step 2: 运行红测试。**

  Run:

  ```bash
  rtk npx vitest run tests/maycur-expense-script.test.ts tests/protocol.test.ts
  ```

  Expected: FAIL，因为 schema 和脚本仍位于 `shared/protocol.ts` 与 `AgentCore.runScripted`。

- [ ] **Step 3: 移动 FormSession schema。**

  将当前 `sourceRefSchema`、`formValueSchema`、`subformValueSchema`、`formSessionSchema` 和关联类型从 `src/shared/protocol.ts` 移到 `src/demo/maycur-form-session.ts`。保留当前 Demo 的 `platform: 'maycur-demo'` 和 `formType: 'expense'` literal，因为它们现在被正确限定为 Demo Adapter 数据，而不是 Runtime 协议。

  `src/shared/protocol.ts` 只保留 Agent 事件、RunOptions 和 `export * from './page-protocol.js'`；不得再导出 `FormSession` 或 `formSessionSchema`。

- [ ] **Step 4: 用最小 Adapter 复现 Scripted 行为。**

  在 `src/demo/maycur-expense-script.ts` 实现：

  ```ts
  export const createMaycurExpenseScript = (session: FormSession): ScriptedRunner => async (port) => {
    const observation = await port.observe()
    // 仅在本 Adapter 内用 fieldCode 映射业务标签，并逐步调用 port.execute。
  }
  ```

  复用现有的 `PageAction`、`PageActionResult`、stale/rejected 判断和活动文本格式。业务值只来自传入的 `session`；Adapter 不调用 LLM，不臆测缺失字段，不点击提交。缺少必填字段、找不到标签、或第二次可恢复失败时调用 `port.waitForUser()`。

- [ ] **Step 5: 运行 Adapter 绿测试。**

  Run:

  ```bash
  rtk npx vitest run tests/maycur-expense-script.test.ts tests/protocol.test.ts tests/agent.test.ts
  rtk rg -n 'expense_title|expense_details|报销标题|提交报销单' src/server/agent.ts src/shared src/web/sdk-runtime
  ```

  Expected: 测试 PASS；最后一条命令没有匹配结果。

- [ ] **Step 6: Commit the adapter extraction.**

  ```bash
  git add src/demo src/shared/protocol.ts tests/maycur-expense-script.test.ts tests/protocol.test.ts tests/agent.test.ts
  git commit -m "refactor: isolate maycur demo script adapter"
  ```

## Task 3: 去除 Runtime Server 的 fixture seed 与 URL 测试场景

**Files:**

- Modify: `src/server/server.ts`
- Modify: `src/web/sdk-runtime/RuntimeClient.ts`
- Modify: `src/shared/runtime-protocol.ts`
- Modify: `tests/agent.test.ts`
- Modify: `tests/runtime-client.test.ts`
- Modify: `tests/runtime-protocol.test.ts`

- [ ] **Step 1: 写无 seed Agent 任务的失败测试。**

  在 `tests/agent.test.ts` 的 WebSocket 运行辅助函数中，以如下请求启动 Agent：

  ```ts
  { protocolVersion: 3, messageId: 'start-1', type: 'run.start',
    mode: 'agent', model: 'deepseek-v4-flash', thinking: false,
    taskInput: '观察当前页面并填写用户明确给出的信息' }
  ```

  断言 Server 发出的 `task.offered` 可被接受，并且 mock model 仅获得该 taskInput；测试不导入 `fixtures/form-session.json`。

  在 `tests/runtime-protocol.test.ts` 断言 `run.start`、`sdk.hello`、`page.register` 都拒绝 `FormSession`、`fieldCode`、`platform` 和 `formType`。

- [ ] **Step 2: 运行红测试。**

  Run:

  ```bash
  rtk npx vitest run tests/agent.test.ts tests/runtime-client.test.ts tests/runtime-protocol.test.ts
  ```

  Expected: FAIL，因为 Server 当前为 Agent 分支从 fixture `seededTasks` 创建 `FormSession`，并接受 URL scenario 分支。

- [ ] **Step 3: 让 Script Run 保存 Adapter，而非让 Agent 获得 fixture。**

  将 Server 中的 `scriptedRunRefs` 改为：

  ```ts
  const scriptedRunRefs = new Map<string, { sessionId: string, runner: ScriptedRunner }>()
  ```

  `POST /demo/scripted-runs` 仍解析用户提交的 JSON，但使用 `formSessionSchema` 和 `createMaycurExpenseScript(session)` 建立 runner。`run.start { mode: 'scripted', runRef }` 只消费一次 map 项；Server 用其 `sessionId` 创建 task，然后调用 `core.runScripted(task.context, runner)`。

  Agent `run.start` 直接以新的 `randomUUID()` 调用 `core.offerRuntimeTask()`，不读取 fixture、`FormSession` 或 default scenario。删除 `demoRuntimeTask`、`demoRuntimeTasks`、`seededTasks`、`taskForScenario`。

- [ ] **Step 4: 删除 URL 驱动的伪交互。**

  从 `src/server/server.ts` 删除 `DemoRuntimeScenario`、`scenarioFromPageUrl`、`runDemoTakeoverProbe`、`staleTakeoverActions` 以及 `candidate/takeover` 分支。WebSocket connection state 不再保存 scenario；收到用户接管后只运行已有的 `core.takeoverRuntimeTask()`，并拒绝该任务余下的工具结果。

  `candidate.request` 的协议类型和 Overlay 渲染可以保留，但 Server 不再自行构造“项目”候选项。未来真实 Agent/Adapter 需要候选确认时，必须由显式业务服务调用，而不是由 Runtime URL 或 SDK 页面名称触发。

- [ ] **Step 5: 运行 Server 与 Client 绿测试。**

  Run:

  ```bash
  rtk npx vitest run tests/agent.test.ts tests/runtime-client.test.ts tests/runtime-protocol.test.ts
  rtk rg -n 'runtime-scenario|runDemoTakeoverProbe|seededTasks|demoRuntimeTask|客户 A 交付项目' src/server src/web/sdk-runtime
  ```

  Expected: 测试 PASS；第二条命令没有匹配结果。

- [ ] **Step 6: Commit the Runtime boundary change.**

  ```bash
  git add src/server/server.ts src/web/sdk-runtime/RuntimeClient.ts src/shared/runtime-protocol.ts tests/agent.test.ts tests/runtime-client.test.ts tests/runtime-protocol.test.ts
  git commit -m "refactor: remove demo scenarios from runtime server"
  ```

## Task 4: 隔离旧 M1 Harness，并锁定 IIFE 的业务无关边界

**Files:**

- Move: `src/web/agent-ui/AgentPanel.tsx` to `src/web/m1-harness/AgentPanel.tsx`
- Modify: `src/web/agent-frame.tsx`
- Modify: `src/web/harness.tsx`
- Modify: `tests/agent-panel.test.ts`
- Modify: `tests/build-output.test.ts`
- Modify: `tests/e2e/runtime-demo.spec.ts`
- Modify: `tests/e2e/runtime-injection.spec.ts`

- [ ] **Step 1: 写 IIFE 业务边界失败测试。**

  在 `tests/build-output.test.ts` 读取 `dist/ai-page-runtime.iife.js`，断言其不含 Adapter 业务标识：

  ```ts
  expect(bundle).not.toContain('expense_title')
  expect(bundle).not.toContain('expense_details')
  expect(bundle).not.toContain('maycur-demo')
  expect(bundle).not.toContain('客户 A 交付项目')
  ```

  在 `tests/e2e/runtime-injection.spec.ts` 打开普通 `/runtime`，断言 URL 添加 `runtime-scenario=candidate` 或 `runtime-scenario=takeover` 不会凭空出现候选浮层或预设标题写入。

- [ ] **Step 2: 运行红测试。**

  Run:

  ```bash
  rtk npm run build
  rtk npx playwright test tests/e2e/runtime-demo.spec.ts tests/e2e/runtime-injection.spec.ts --workers=1
  ```

  Expected: FAIL，直到旧 Harness imports、Server URL scenario 与构建边界完成迁移。

- [ ] **Step 3: 只移动旧 Harness 的目录归属。**

  将 `AgentPanel.tsx` 移到已经存在的 `src/web/m1-harness/`，修改 `agent-frame.tsx` 从新路径导入。保留固定 `activeSessionId`、iframe `postMessage` 和 `bridge-test`，因为它们是 M1 验收代码；不得让 `/runtime` 或 `iife-entry.ts` import 这组文件。

  不为 M1 Harness 新增设置、场景开关或生产入口。`harness.html` 和 `agent.html` 继续仅作为兼容验收页构建。

- [ ] **Step 4: 运行 E2E 与构建绿测试。**

  Run:

  ```bash
  rtk npm run build
  rtk npx vitest run tests/agent-panel.test.ts tests/build-output.test.ts
  rtk npx playwright test tests/e2e/runtime-demo.spec.ts tests/e2e/runtime-injection.spec.ts --workers=1
  ```

  Expected: PASS；IIFE 仍可注入任意同文档宿主，但产物不包含 Maycur 费用 Adapter 字符串。

- [ ] **Step 5: Commit the Harness isolation.**

  ```bash
  git add src/web/m1-harness src/web/agent-frame.tsx src/web/harness.tsx tests/agent-panel.test.ts tests/build-output.test.ts tests/e2e/runtime-demo.spec.ts tests/e2e/runtime-injection.spec.ts
  git commit -m "refactor: isolate legacy m1 harness"
  ```

## Task 5: 文档、回归矩阵与最终审计

**Files:**

- Modify: `README.md`
- Modify: `CONTEXT.md`
- Modify: `docs/superpowers/specs/2026-08-25-m2c-page-controller-recovery-design.md`
- Modify: `docs/superpowers/plans/2026-08-25-m2c-page-controller-recovery.md`
- Test: `tests/agent.test.ts`
- Test: `tests/maycur-expense-script.test.ts`
- Test: `tests/e2e/runtime-demo.spec.ts`

- [ ] **Step 1: 更新运行边界说明。**

  在 README 和 CONTEXT 明确写入以下不变量：

  ```text
  SDK IIFE 只负责观察 DOM、执行通用原子动作和显示协作浮框。
  Agent 模式只接收 taskInput；它不接收 FormSession、业务 fieldCode 或平台名称。
  Scripted 模式的 FormSession 只在 Server-side Demo Maycur Adapter 解析和执行。
  candidate/takeover URL 参数不是 Runtime 功能，验收通过测试直接构造状态完成。
  ```

  在 M2C 设计和计划的完成记录中链接本计划，说明 Adapter 脚本属于 Server-side 业务扩展，不能回流 SDK。

- [ ] **Step 2: 运行完整回归。**

  Run:

  ```bash
  rtk npm test
  rtk npm run build
  rtk npm run test:e2e -- --workers=1
  rtk git diff --check
  ```

  Expected: 单测、构建、E2E 和 diff 检查均成功。若某个旧 M1 测试仍依赖费用字段，应只修改该测试或 `src/web/m1-harness/`，不能重新把字段写入 Runtime/AgentCore/SDK。

- [ ] **Step 3: 进行最终“反作弊”源码审计。**

  Run:

  ```bash
  rtk rg -n 'expense_title|expense_details|报销标题|费用明细|runtime-scenario|runDemoTakeoverProbe|seededTasks' src/server src/shared src/web/sdk-runtime
  rtk rg -n 'maycur-demo|客户 A 交付项目|交通费|餐饮费' dist/ai-page-runtime.iife.js
  ```

  Expected: 第一条在 AgentCore、shared protocol 和 SDK Runtime 中没有匹配结果，第二条没有匹配结果。

- [ ] **Step 4: Commit documentation only after code review.**

  在独立代码审查完成且没有 P0/P1 问题后：

  ```bash
  git add README.md CONTEXT.md docs/superpowers/specs/2026-08-25-m2c-page-controller-recovery-design.md docs/superpowers/plans/2026-08-25-m2c-page-controller-recovery.md
  git commit -m "docs: clarify runtime and adapter boundaries"
  ```

## Acceptance matrix

| Requirement | Proof |
| --- | --- |
| AgentCore 不含费用业务语义 | `rg` 对 `src/server/agent.ts` 无费用字段、中文标签和 `FormSession`。 |
| SDK IIFE 不带 Adapter 数据 | 构建产物断言不含 `expense_title`、`expense_details`、`maycur-demo` 和 Demo 选项文本。 |
| Scripted 仍可完成 Demo 填单 | `maycur-expense-script.test.ts` 和 `/runtime` Scripted E2E 通过；提交动作始终由 SDK Safety Gateway 拦截，Adapter 不主动尝试提交。 |
| Agent 不依赖 fixture | Agent WebSocket 测试不导入 fixture，并验证模型只见 `taskInput` 与页面工具结果。 |
| candidate/takeover 不再是可访问 Runtime 功能 | Server 和 SDK 源码没有 `runtime-scenario`；E2E 验证 URL 参数无业务副作用。 |
| 用户接管没有回归 | User takeover 单元测试和 Runtime E2E 保持旧句柄失效、停止后续操作、重新观察后等待用户。 |

## Ponytail guardrails

- 不新增插件框架、Driver Registry、通用表单编译 DSL 或第二套页面工具协议。
- `ScriptExecutionPort` 是唯一新增边界；它直接复用现有 AgentCore 的 observe/execute/wait 路径。
- Demo Maycur Adapter 是单一显式文件，不为当前只有一个的 Adapter 创建 factory、DI container 或动态加载配置。
- 若 M1 Harness 仅用于测试，优先移动目录和保留现有代码，不重写其 UI 或再造 Runtime。
