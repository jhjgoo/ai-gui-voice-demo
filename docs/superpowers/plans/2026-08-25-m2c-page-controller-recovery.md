# M2c 通用 PageController 与可恢复执行 Implementation Plan

> 历史计划说明：本计划的协议剥离与基础恢复决策仍可作为前提参考；通用 PageController 的后续实施统一以 [M2D 设计](../specs/2026-08-26-m2d-page-controller-parity-design.md) 生成的新计划为准，避免并行改造同一 Runtime。

> 后续执行边界已由 [Remove Demo-Specific Execution](2026-08-26-remove-demo-cheats.md) 收敛：Scripted 的 Maycur `FormSession` 仅在服务端 Demo Adapter 中解析；AgentCore、Runtime Server 的 Agent 路径与 SDK IIFE 均不携带费用字段或 URL 场景逻辑。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 Runtime 升级为不含平台和表单业务语义的 V3 页面能力层，并使 AgentCore 能从可证明未执行的页面失败中有限恢复。

**Architecture:** `SameDocumentController` 以 Page-Agent PageController 的 DOM 快照、可见性、原生事件及精确 select 行为为基线，在同一轮 DOM 索引中输出结构化快照。SDK Runtime 只传 `PageObservation`、`PageAction` 和 `PageActionResult`；服务端保留 `FormSession`，通过不透明 `runRef` 启动脚本任务，并对 `rejected/stale` 回传观察事实、有限重规划。

**Tech Stack:** TypeScript、Zod、React 19、Node `ws`、Vitest、Playwright；不新增运行时依赖。

---

## 文件结构

| 文件 | 职责 |
| --- | --- |
| `src/shared/protocol.ts` | M1 工具协议中的通用页面事实和结果类型；去除 SDK 业务字段。 |
| `src/shared/runtime-protocol.ts` | V3 WebSocket 运行控制、严格的通用 observation/action 和 `run.start`。 |
| `src/web/sdk-runtime/PageRuntime.ts` | Page-Agent 风格结构化 DOM 索引、活动 surface、动作及结果分类。 |
| `src/web/sdk-runtime/ExecutionSettings.ts` | 原样上送脚本 JSON，绝不解析 FormSession。 |
| `src/web/sdk-runtime/RuntimeClient.ts` | V3 注册、创建脚本 run、启动请求和工具回传。 |
| `src/server/agent.ts` | Agent `rejected/stale` 恢复及 Scripted 一次重新定位。 |
| `src/server/server.ts` | 开发用 `POST /demo/scripted-runs` 与 V3 socket 时序。 |
| `tests/*` | 协议、控制器、Agent、Client 和 E2E 回归。 |

### Task 1: 通用页面对象与 V3 严格协议

**Files:**

- Modify: `src/shared/protocol.ts`
- Modify: `src/shared/runtime-protocol.ts`
- Modify: `tests/protocol.test.ts`
- Modify: `tests/runtime-protocol.test.ts`

- [ ] **Step 1: 写失败的通用 observation 与结果测试。**

  在 `tests/protocol.test.ts` 增加以下断言：原生 select observation 接受 `choices` 和 `state`；含 `fieldBinding` 或 validation error 的 `fieldCode` 被拒绝；动作结果接受 `rejected` 和精确失败码、拒绝未知失败码。

  ```ts
  expect(pageActionResultSchema.parse({
    status: 'rejected', message: 'Option is not available',
    failure: { code: 'OPTION_NOT_AVAILABLE' }, observation,
  }).status).toBe('rejected')
  expect(() => pageObservationSchema.parse({ ...observation,
    elements: [{ ...observation.elements[0], fieldBinding: { fieldCode: 'type', lastWriter: 'ai' }],
  })).toThrow()
  ```

- [ ] **Step 2: 运行红测试。**

  Run: `rtk npx vitest run tests/protocol.test.ts tests/runtime-protocol.test.ts`

  Expected: FAIL，因为目前仍允许 `fieldBinding`、没有 `rejected`、Runtime 仍为 V2。

- [ ] **Step 3: 将共享页面协议缩为通用事实。**

  在 `src/shared/protocol.ts` 将 `PageElement` 改为：

  ```ts
  { handle, role?, accessibleName?, value?, state?: {
    disabled?: boolean; readOnly?: boolean; checked?: boolean;
    selected?: boolean; expanded?: boolean; required?: boolean;
  }, choices?: Array<{ text: string; value: string; disabled: boolean }> }
  ```

  `validationErrors` 仅保留 `{ message }`。`pageActionResultSchema` 只保留 `succeeded/rejected/stale/blocked/uncertain`，并让 `rejected` 携带 `OPTION_NOT_AVAILABLE | ELEMENT_NOT_INTERACTABLE | ELEMENT_TYPE_MISMATCH | VALUE_NOT_APPLIED`。M1 session schema 保持在同一文件供 M1 Harness 使用，但不能被 Runtime V3 import。

- [ ] **Step 4: 将 Runtime schema 原子切至 V3。**

  在 `src/shared/runtime-protocol.ts`：

  ```ts
  const baseMessageSchema = z.object({ protocolVersion: z.literal(3), messageId: z.string().min(1) }).strict()
  const runStartSchema = z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('agent'), taskInput: z.string().trim().min(1).max(2000), model: modelIdSchema, thinking: z.boolean() }).strict(),
    z.object({ mode: z.literal('scripted'), runRef: z.string().min(1) }).strict(),
  ])
  ```

  `page.register` 只含 `pageId`；删除 `runtimeExecutionOptionsSchema`、严格 FormSession schema、`session.assigned`、`session.patch`、`fieldBinding` 和全部 `fieldCode`。新增 SDK→Core `run.start`，Core→SDK `task.status { sessionId, status }`。工具 payload 复用通用 V3 page schemas。

- [ ] **Step 5: 运行协议绿测试。**

  Run: `rtk npx vitest run tests/protocol.test.ts tests/runtime-protocol.test.ts`

  Expected: PASS；V3 拒绝全部业务形状，V1 M1 类型仍可被其原测试引用。

### Task 2: Page-Agent 风格 Controller 与精确结果分类

**Files:**

- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Modify: `tests/page-runtime.test.ts`
- Modify: `tests/e2e/page-runtime.spec.ts`

- [ ] **Step 1: 写 Controller snapshot 红测试。**

  用一个真实 `Document` fixture 覆盖：关联 `<label>` 的原生 input、checkbox、含 disabled option 的 select、ARIA button、打开 `dialog` 后背景 button 排除、password value 掩码。断言 `choices` 只来自原生 `select.options`，且 `accessibleName` 不是业务字典补全。

- [ ] **Step 2: 写动作结果红测试。**

  分别断言：未知 option 返回 `rejected/OPTION_NOT_AVAILABLE` 和新 observation；input 写入后 value 未回读返回 `rejected/VALUE_NOT_APPLIED`；旧 handle 返回 `stale`；控制器抛错仍为 `uncertain`；submit/delete/upload click 返回 `blocked`。

- [ ] **Step 3: 运行红测试。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts`

  Expected: FAIL，因为目前解析自己的 HTML 字符串、没有 choices/active surface，且把所有 controller false 归为 uncertain。

- [ ] **Step 4: 实现最小 Page-Agent 对齐 Controller。**

  在 `SameDocumentController` 用同一轮 `indexedElements` 输出结构化 snapshots，包含原生/ARIA role、可访问名称、state 与 select choices。排除 SDK Shadow DOM、不可见元素和当前可见 modal 外的元素；维持 opaque handle 生成位置不变。click 先 `scrollIntoView` 并派发可取消 pointer/mouse 事件后 `click()`；input 用原型 setter、`input/change`、回读；select 只按 `option.text` 精确匹配并回读。`contenteditable` 走同一 input 事件路径。

  Controller 失败返回：`kind: 'not-found' | 'type-mismatch' | 'not-interactable' | 'not-applied'`，由 `PageRuntime.execute()` 映射为 `rejected`；仅异常或无法验证副作用映射 `uncertain`。

- [ ] **Step 5: 运行 PageRuntime 绿测试和 browser 回归。**

  Run:

  ```bash
  rtk npx vitest run tests/page-runtime.test.ts
  rtk npx playwright test tests/e2e/page-runtime.spec.ts --workers=1
  ```

  Expected: PASS；选择不存在文本不再变成 uncertain，Modal 仅暴露当前 surface。

### Task 3: AgentCore 的有限恢复与脚本重新定位

**Files:**

- Modify: `src/server/agent.ts`
- Modify: `tests/agent.test.ts`

- [ ] **Step 1: 写 Agent ReAct 红测试。**

  将 fake Agent sequence 设为：observe → `select "高铁票"` → `rejected`（choices 为“交通费/餐饮费”）→ `select "交通费"`。断言任务继续到 ready-for-submit；同一 `action/target/value` 第二次不得再次发出；同 target 连续两次 recoverable failure 转为 waiting-user。断言 `uncertain` 仍不自动重试。

- [ ] **Step 2: 写 Scripted 红测试。**

  创建已编译 step，其首次 handle 为 stale、重新 observe 后可解析新 handle。断言实际业务值未变化、重新定位仅一次；第二次失败进入 waiting-user。

- [ ] **Step 3: 运行红测试。**

  Run: `rtk npx vitest run tests/agent.test.ts`

  Expected: FAIL，因为当前 `uncertain` 直接 terminal fail，rejected 未进入模型历史或 scripted retry。

- [ ] **Step 4: 实现恢复限制。**

  在 `AgentCore` 维护单任务 `Set<string>` 的动作签名和 `Map<elementId, number>` 失败数。`rejected` 将 failure、observation 和 choices 作为可验证工具结果喂回 Agent；`stale` 先 observe；同一目标最多两次可恢复失败，重复 action 及超过上限进入既有 waiting-user/candidate 路径。`blocked` 保持等待用户，`uncertain` 保持暂停且不自动重试。

  Scripted 编译在服务端保存 value intent 与 verification；首次 stale/rejected 根据新 observation 重新解析同一意图，不重写 `FormSession` 的 values。

- [ ] **Step 5: 运行 Agent 绿测试。**

  Run: `rtk npx vitest run tests/agent.test.ts`

  Expected: PASS；错误 select 可从真实 choices 修正，未知副作用仍为安全终点。

### Task 4: V3 Client、开发脚本入口与服务端时序

**Files:**

- Modify: `src/web/sdk-runtime/ExecutionSettings.ts`
- Modify: `src/web/sdk-runtime/RuntimeClient.ts`
- Modify: `src/web/sdk-runtime/CollaborationOverlay.ts`
- Modify: `src/server/server.ts`
- Modify: `tests/runtime-client.test.ts`
- Modify: `tests/runtime-protocol.test.ts`
- Modify: `tests/collaboration-overlay.test.ts`
- Modify: `tests/agent.test.ts`

- [ ] **Step 1: 写 V3 运行入口红测试。**

  断言 Scripted UI 的 JSON 文本未经 JSON.parse 原样 POST 到 `/demo/scripted-runs`，收到 `{ runRef }` 后才发送 `{ protocolVersion: 3, type: 'run.start', mode: 'scripted', runRef }`；Agent 发送 `taskInput/model/thinking`。断言 Client 不接收或存储 FormSession，register 不带 execution。

- [ ] **Step 2: 运行红测试。**

  Run: `rtk npx vitest run tests/runtime-client.test.ts tests/collaboration-overlay.test.ts tests/agent.test.ts`

  Expected: FAIL，因为当前 SDK parse FormSession，且在 V2 `page.register.execution` 中携带业务会话。

- [ ] **Step 3: 移动业务解析到服务端。**

  `ExecutionSettings.getValue()` 返回 `{ mode: 'scripted', scriptText: string }` 或 agent run start 参数。`RuntimeClient` 用 `fetch` 发送 `{ formSession: scriptText }` 到 endpoint，错误时只显示服务端 message；不 import `FormSession`。`server.ts` 在开发 endpoint 解析 `formSessionSchema`、创建不可预测 `runRef` 和 server-side map。socket 流程固定为 hello → register → `run.start` → offered → accepted → tool requests；所有消息使用 protocolVersion 3。

- [ ] **Step 4: 删除 SDK Runtime 的业务回包。**

  不发送 `session.assigned/session.patch`；用 `task.status` 驱动 Overlay 活动态。保留 `candidate.request` 作为通用用户选择交互，但不接受 fieldCode；user takeover 保持 handle/revision 事实。`RuntimeClient` 只处理 V3 `PageAction` 工具。

- [ ] **Step 5: 运行 Client 和 server 绿测试。**

  Run:

  ```bash
  rtk npx vitest run tests/runtime-client.test.ts tests/collaboration-overlay.test.ts tests/runtime-protocol.test.ts tests/agent.test.ts
  rtk npx tsc --noEmit
  ```

  Expected: PASS；协议不再允许 SDK 带入 `FormSession`、`fieldCode` 或平台名。

### Task 5: 端到端、构建产物与文档验收

**Files:**

- Modify: `tests/e2e/runtime-demo.spec.ts`
- Modify: `tests/e2e/runtime-injection.spec.ts`
- Modify: `tests/build-output.test.ts`
- Modify: `README.md`
- Modify: `CONTEXT.md`

- [ ] **Step 1: 写 V3 E2E 红测试。**

  在 `/runtime` 和 bookmarklet 路径验证：悬浮入口可启动 Agent/Scripted；原生 select observation 的 choices 对模型可见；错误选择产生 `rejected` 但不会 `task.failed`；用户接管后旧 handle 不执行。断言 built IIFE 不包含 `FormSession`、`fieldCode`、`maycur-demo`、`交通费` 或 Demo 字段名。

- [ ] **Step 2: 运行红测试。**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts tests/e2e/runtime-injection.spec.ts --workers=1 && rtk npx vitest run tests/build-output.test.ts`

  Expected: FAIL，直到 V3 runtime 与 build boundary 均接通。

- [ ] **Step 3: 以最小修改完成入口和说明。**

  更新 E2E fixtures 适配 V3 run.start 时序；README/CONTEXT 说明 SDK 只提供 DOM 观察/操作，FormSession 编译和开发 JSON endpoint 均属于 AgentCore。明确不支持自动提交、上传、跨域 iframe 和私有复杂控件 driver。

- [ ] **Step 4: 完整验收。**

  Run:

  ```bash
  rtk npm test
  rtk npm run build
  rtk npm run test:e2e -- --workers=1
  rtk git diff --check
  ```

  Expected: 所有现有 M1/M2 回归和 M2c 新用例通过；IIFE 构建产物无业务模型字符串。不要提交或重置当前用户工作区。

## 自检记录

- 覆盖：协议剥离、结构化 observation、Page-Agent 对齐动作、结果分类、Agent/Scripted 恢复、runRef、接管、构建边界与 E2E。
- 无未定义实现步骤：每一任务均列出文件、红测、最小实现和验证命令。
- 类型一致：`accessibleName/state/choices`、`rejected/failure.code`、`run.start/runRef` 在各任务使用相同命名。
