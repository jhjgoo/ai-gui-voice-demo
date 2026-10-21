# 日期范围 Gridcell Owner 根因修复实施计划

> **当前状态（2026-09-15）：** 实现与自动验证已完成，真实 Maycur UAT 未执行；详见文末“当前阶段与下一步”和 Execution Record。复选框是历史执行记录，不代表当前待办。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让共享日历中“开始日期”和“结束日期”的同日选择被识别为两个不同的语义动作，同时保留同一字段重复动作的防重保护。

**Architecture:** 复用现有可选的 `PageElement.control`、`control.groupId` 和 `optionFor`，不新增 Runtime wire 字段或日期专用动作。Runtime 从当前活动的临时 editable calendar input 与唯一同名 readOnly trigger 建立候选 owner；AgentCore 将 owner 纳入逻辑目标和防重签名，语义进展继续使用已有 `optionFor → controlId → value` 路径。无法证明 owner 时保持无 owner，沿用现有安全停止行为。

**Tech Stack:** TypeScript、React/Ant Design fixture、Vitest、Playwright；不新增依赖。

**Spec:** `docs/superpowers/specs/2026-09-09-agent-tool-call-efficiency-accuracy-design.md`

**Evidence:** Langfuse session `cf842700-87e4-49ac-93a6-95dee692a2e4`；用户采集的 `S2/S3/S4/S6` 快照证明临时 calendar input 从“请选择开始时间”切换为“请选择结束时间”，外层开始/结束值分别更新，日历和 gridcell 重新挂载，且没有 ARIA owner 关系。

## Global Constraints

- Generic Runtime 不读取“开始日期”“结束日期”、城市、日期值或 URL/class 名；只能使用 DOM role、可访问名称、readOnly、active surface 和结构关系。
- 不新增 `select_date_range`、date adapter、`FormSession` 字段或业务回调。
- 不修改 Runtime wire schema；`control` 与 `optionFor` 继续为可选字段，旧 observation 必须可解析。
- `mode=scripted`、M1 Harness、M2b 接管、最终提交/审批/付款/删除保护保持兼容。
- 只有 owner 证据唯一时才设置 `optionFor`；匹配 0 个或多个时省略，不猜测。
- 同一 `control.id + choice value` 且上次派发没有可观察进展时，仍由 exact duplicate guard 拦截。
- 不回滚当前工作区无关修改；没有用户明确要求时不创建 Git commit。
- 每个任务先写失败测试，再做最小实现；命令统一使用 `rtk` 前缀。
- 默认不记录完整页面内容；调试日志只在显式 `logLevel=debug` 时使用。

## Current Baseline and Scope

- 现有 `DomObservation.optionOwnerFor()` 只处理 `role="option"`；日期格是 `role="gridcell"`。
- 现有 `PageRuntime.clickElement()` 成功后调用 `setActiveControl(index)`；点击 gridcell 时会清掉当前 active owner。
- 现有 `AgentCore.registerObservation()` 用 `role + accessibleName + ordinal` 建立逻辑目标；没有纳入 `control.id/optionFor`。
- 现有 `model-projection.ts` 已投影 `field`/`optionFor`，但 stable key 和 changed 比较没有完整使用它们。
- 现有 `semantic-action-progress.ts` 已能处理 `optionFor → controlId → value`，本计划不重新设计其语义模型。
- 当前 focused suite 存在一个与本修复无关的基线失败：`tests/agent.test.ts` 的 `records a structured provider failure once` 读取不到 `payload.batch`。该失败必须单独记录，不能通过放宽本修复的断言消除。

## Task 1: 固化共享日历和 owner 证据的失败测试

**Files:**

- Modify: `tests/e2e/page-runtime.spec.ts`
- Modify: `tests/semantic-action-progress.test.ts`
- Modify: `tests/model-projection.test.ts`

**Interfaces:**

- Consumes: `createPageRuntime()`、现有 `PageObservation` schema、现有 `optionFor`/`control` 投影。
- Produces: 可复用的 inline shared-calendar fixture 和三条日期 owner 回归断言；不新增生产接口。

 - [x] **Step 1: 写 shared-calendar fixture 的失败测试**

  在 `tests/e2e/page-runtime.spec.ts` 追加测试 `assigns owner to a remounted calendar gridcell through a unique active trigger`。fixture 必须包含：

  ```html
  <div role="dialog" id="range-dialog">
    <input readonly placeholder="请选择开始时间">
    <input readonly placeholder="请选择结束时间">
  </div>
  ```

  点击开始输入框时创建一个可见 `role="grid"` 和多个 `role="gridcell"`，同时创建并聚焦临时 editable input，label 为开始输入框的 placeholder。点击日期 11 后：

  - 开始外层 input value 变为 `2026-09-11`；
  - grid 和 gridcell 重新创建；
  - 临时 editable input 的 placeholder 切换为结束输入框的 placeholder，并获得焦点；
  - 结束外层 input 仍为空。

  第二次点击日期 11 后移除 grid，并将结束外层 input value 设置为 `2026-09-11`。

 - [x] **Step 2: 写 owner 和重挂载断言**

  断言以下事实，先让测试在当前实现失败：

  ```ts
  expect(firstGridCell.optionFor).toBe(startControlId)
  expect(secondGridCell.optionFor).toBe(endControlId)
  expect(firstGridNodeId).not.toBe(secondGridNodeId)
  expect(secondGridCellName).toBe(firstGridCellName)
  ```

 - [x] **Step 3: 写负例断言**

  在同一测试文件增加或扩展 fixture，验证以下情况保持无 owner：

  - 没有活动临时输入的背景 grid；
  - 同名 readOnly trigger 多于一个；
  - dialog/tooltip 内的无关 gridcell；
  - grid 与活动输入不在同一 composed surface。

 - [x] **Step 4: 写语义和投影失败测试**

  在 `tests/semantic-action-progress.test.ts` 增加：带 `optionFor=end-control` 的 gridcell click 在结束 control value 变化时返回 `changed`，不变化时返回 `unchanged`。

  在 `tests/model-projection.test.ts` 增加：同名 gridcell 的 `optionFor` 变化进入 stable key/delta，且 observation revision/handle 变化本身不会产生 progress。

 - [x] **Step 5: 运行红测**

  Run:

  ```bash
  rtk npm test -- --run tests/e2e/page-runtime.spec.ts tests/semantic-action-progress.test.ts tests/model-projection.test.ts
  ```

  Expected: 新增日期 owner 测试失败，失败原因应指向 `optionFor` 缺失或 owner/delta 未区分；既有测试失败只记录，不修改测试绕过。

## Task 2: 在 Generic Runtime 中实现最小 owner 解析

**Files:**

- Modify: `src/web/sdk-runtime/DomObservation.ts`
- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Test: `tests/e2e/page-runtime.spec.ts`

**Interfaces:**

- Consumes: 当前 `setActiveControl(index)`、`controlFor()`、active surface 和 composed parent 工具。
- Produces: `gridcell` 的可选 `optionFor`；保留既有 `role="option"` 行为和清理生命周期。

 - [x] **Step 1: 扩展 choice 角色，但不改变协议**

  将 owner 计算的候选角色从仅 `option` 扩展为 `option | gridcell`。把 `existingOptions` 改为内部通用 choice 快照，仍只用于排除 trigger 前已存在的节点。

 - [x] **Step 2: 实现临时输入到唯一 trigger 的解析**

  增加一个内部函数，逻辑固定为：

  ```text
  activeElement 必须是 editable input/textbox
  → 读取其稳定 accessible name
  → 在当前活动 dialog/surface 内查找 readOnly input/textbox
  → 必须恰好匹配一个相同 control.label
  → 返回该 readOnly control.id
  ```

  不匹配、匹配多个、跨 surface 或包含 dialog/tooltip 无关后代时返回 `undefined`。

 - [x] **Step 3: 保留 hint 的一次观察生命周期**

  `setActiveControl(index)` 在点击 field trigger 后记录当前 control；在点击 gridcell 后不要无条件清空，而是优先从当前 active editable input 解析新的唯一 readOnly trigger。owner 只在紧接着的一次 observation 中消费；`observe()` 完成、动作失败、surface 关闭或 document 改变时清理，沿用现有 `clearActiveControl()`。

 - [x] **Step 4: 保持既有 option 安全边界**

  owner 仍必须同时满足：可见、同一 active surface、至少两个可见同角色 sibling、surface 是 overlay、不是 dialog/alertdialog/tooltip。不得仅因为元素 role 为 gridcell 就自动绑定 owner。

 - [x] **Step 5: 运行 Runtime 绿测**

  Run:

  ```bash
  rtk npx playwright test tests/e2e/page-runtime.spec.ts -g "calendar|gridcell|owner|composite"
  ```

  Expected: 新增 shared-calendar owner、重挂载、负例和既有 option owner 测试通过。

## Task 3: 让 AgentCore 和投影使用 owner-aware identity

**Files:**

- Modify: `src/server/agent.ts`
- Modify: `src/server/model-projection.ts`
- Modify: `tests/agent.test.ts`
- Modify: `tests/model-projection.test.ts`

**Interfaces:**

- Consumes: Task 2 产生的 `optionFor` 和稳定 `control.id`。
- Produces: owner-aware `logicalTarget`、stable key 和 duplicate 行为；不新增公开协议。

 - [x] **Step 1: 写 AgentCore 失败测试**

  构造两个 observation：两个 gridcell 的 accessibleName 都是 `11`，但分别带 `optionFor=start-control` 和 `optionFor=end-control`。模型依次请求两次 click，断言两次都产生 Runtime request。

  再构造两个相同 `optionFor=end-control` 的 observation，断言第二次在 AgentCore 本地返回 duplicate，且没有第二次 Runtime request。

 - [x] **Step 2: 修改 `registerObservation()` 的逻辑事实**

  将当前：

  ```ts
  JSON.stringify([element.role ?? '', element.accessibleName ?? ''])
  ```

  改为 owner-aware 优先级：

  ```ts
  JSON.stringify([
    element.role ?? '',
    element.control?.id ?? element.optionFor ?? element.accessibleName ?? '',
  ])
  ```

  保留 ordinal，避免同一 control 下多个同名 choice 合并。

 - [x] **Step 3: 修改 stable key 和 delta 比较**

  在 `src/server/model-projection.ts`：

  - stable key 纳入 `field.id` 或 `optionFor`；
  - `previousState/currentState` 纳入 `field` 和 `optionFor`；
  - observationId/pageRevision 变化仍不算 progress；
  - owner 从 start 切换到 end 必须产生 changed/added/removed 中可追溯的差异。

 - [x] **Step 4: 不修改语义进展算法**

  `semantic-action-progress.ts` 已将 `target.optionFor` 作为 controlId；本任务只运行其测试并在必要时修正类型，不新增日期分支、不新增日期文本解析。

 - [x] **Step 5: 运行 Agent/投影绿测**

  Run:

  ```bash
  rtk npm test -- --run tests/agent.test.ts tests/model-projection.test.ts tests/semantic-action-progress.test.ts
  ```

  Expected: 新增 owner-aware duplicate 测试通过；当前已知的 `records a structured provider failure once` 基线失败若仍存在，单独记录为 unrelated baseline failure。

## Task 4: 端到端回归和兼容性验证

**Files:**

- Modify: `tests/agent.test.ts`
- Modify: `tests/e2e/runtime-demo.spec.ts` only if the existing runtime route can exercise the fixture without introducing business-specific setup
- Modify: `tests/maycur-expense-script.test.ts` only to add an explicit no-model regression assertion if absent

**Interfaces:**

- Consumes: Tasks 1–3 的 Runtime owner、projection 和 AgentCore duplicate 行为。
- Produces: 可执行回归证据；不改变 Scripted/Runtime 接口。

 - [x] **Step 1: 写 Agent 同日范围回归**

  使用 mock model 和 Task 1 observations 完成：

  ```text
  observe
  → click start trigger
  → click start gridcell(11)
  → click end gridcell(11)
  → ready_for_submit
  ```

  Oracle：开始值和结束值都正确；没有 `duplicate`、`stale`、`waiting_user`；没有提交动作。

 - [x] **Step 2: 写防重负例**

  同一 `end-control + 11` 在上次派发没有页面/字段进展时，第二次必须本地拒绝；不得仅因 page revision 或 grid 重挂载而解除防重。

 - [x] **Step 3: 写 Scripted 兼容断言**

  运行既有 scripted expense flow，断言模型调用数仍为 0、动作序列和终态与当前基线一致。不要为了覆盖日期而改变 `FormSession` schema。

 - [x] **Step 4: 运行 focused regression**

  Run:

  ```bash
  rtk npm test -- --run tests/agent.test.ts tests/maycur-expense-script.test.ts
  rtk npx playwright test tests/e2e/page-runtime.spec.ts tests/e2e/runtime-demo.spec.ts
  ```

  Expected: 日期 owner 和 duplicate 回归通过；无关基线失败单独列出。

## Task 5: 完整验证和 UAT 门禁

**Files:**

- No production file changes.
- Modify: `docs/superpowers/plans/2026-09-11-date-range-gridcell-owner-fix.md`，追加 Execution Record。

 - [x] **Step 1: 运行项目验证命令**

  ```bash
  rtk npm test
  rtk npm run build
  rtk npm run test:e2e
  rtk git diff --check
  ```

  Full-suite 结论必须区分：本修复新增/受影响测试、已有 unrelated baseline failure、环境失败；不能用总数掩盖基线问题。

 - [x] **Step 2: 重启本地服务并检查健康状态**

  按 README 的本地 Demo 命令重启唯一 Web/Agent 实例，确认：

  ```text
  http://127.0.0.1:5173/ => 200
  http://127.0.0.1:8000/health => 200 且 agentAvailable=true
  ```

 - [ ] **Step 3: 授权后执行一次真实 UAT smoke**

  在真实页面执行同日开始/结束日期任务，不点击“保存行程”“暂存”或“提交”。记录：

  - 新 Langfuse session/trace ID；
  - 日期 gridcell 是否出现 `optionFor`；
  - duplicate/stale/waiting_user 次数；
  - 开始/结束字段最终可读值。

  若真实页面没有唯一 owner 证据，停止扩大 Generic Core 规则，转为 M3 Maycur Adapter 的独立 Component Driver 议题。

 - [x] **Step 4: 追加 Execution Record**

  记录 RED/GREEN 命令、通过数量、已知基线失败、build/E2E/diff 结果、健康检查、UAT trace 和残余风险。真实模型调用数只记录为指标，不作为固定阈值。

## Acceptance Criteria

### 必须通过

- 同日开始/结束日期可以连续选择，两个 outer control value 都正确。
- 两次 gridcell 即使 accessibleName 相同，也因不同 owner 被视为不同逻辑动作。
- 同一 owner、同一值且上次派发无进展的重复动作仍被 duplicate guard 拦截。
- owner 不明确时不猜测、不写入 `optionFor`，沿用安全停止路径。
- 普通 option、背景 grid、dialog/tooltip grid 不发生 owner 误绑定。
- Scripted 模式模型调用数为 0，M1/M2b 和不可逆动作边界不回归。
- 不新增业务字段、日期专用动作、Maycur class/URL 规则或新 Runtime wire 字段。

### 仅观察，不作为硬门禁

- Langfuse generation 数、总耗时、token 数；这些受模型和环境影响，只用于与原始 session 对比。
- 真实 Maycur 页面是否具备通用 owner 证据；若不具备，必须明确转入 M3 Adapter，不得扩大 Generic Core 猜测范围。

## Execution Handoff

当前阶段：真实 Maycur 首轮 UAT 已暴露异步挂载时序缺口；通用修复与自动验证已完成，修复后的真实 Maycur 复测待执行。

下一动作：刷新真实 Maycur 页面以重新注入最新 IIFE，同时复测同日开始/结束日期与连续两笔费用明细。优先确认 gridcell 携带正确 `optionFor`；owner 仍无法证明时，确认进展感知防重最多只放行一次受控重试。

## Execution Record — 2026-09-11

- RED：新增 shared-calendar Runtime owner 测试和 projection owner-transition 测试在实现前失败；semantic-action-progress 测试直接通过，证明既有 `optionFor` 语义无需生产改动。
- GREEN：日期/owner 相关 Playwright 定向测试 9/9 通过；此前包含 owner/composite 的定向 E2E 11/11 通过；Agent、projection、semantic、Scripted 定向测试 153/154，通过项均通过本次改动，唯一失败为既有 `records a structured provider failure once` 的 `payload.batch` 基线问题。
- Build：`rtk npm run build` 通过，build-output 2/2；存在既有 bundle size warning。
- Full E2E：最新 `rtk npm run test:e2e` 114 passed、4 skipped。
- Diff：`rtk git diff --check` 通过。
- Health：重启 `rtk npm run dev` 后，5173 返回 200；8000/health 返回 200 且 `{"agentAvailable":true}`。
- Scope：修改仅涉及 `DomObservation`、`agent` 逻辑目标、model projection 和对应测试；未新增 Runtime wire 字段、日期动作、业务规则或 Adapter。
- Review：独立 review 发现的 owner scope、stale scope 和 non-editable trigger 问题已补红测并修复；最新复核结论无 Critical/Important。
- UAT：真实 Maycur smoke 未执行；需要用户授权和真实页面运行环境，保留为 M3/UAT 后续项。
- Follow-up：`tests/agent.test.ts` 的 provider-observability 断言已从旧 Langfuse Batch payload 更新为当前 OTLP `resourceSpans` payload；全量单测现为 450 passed、2 skipped。
- Remaining risk：真实 UAT 尚未证明 production page 的 owner 证据与模型耗时变化。

## Follow-up Execution Record — 2026-09-17

- 真实证据：Maycur trace `e83e2a9f-9bb3-4260-8973-a90eb74faeff` 中，开始/结束日期面板分别出现临时 editable control `control-14` / `control-15`，但同名 gridcell `e116` / `e118` 都缺失 `optionFor`，第二次点击因此被压成同一逻辑动作。
- 根因：`setActiveControl()` 在 click dispatch 返回时立即解析 owner，早于 Maycur 异步挂载日历和转移焦点；同步 fixture 遮蔽了该时序差异。
- RED：将 shared-calendar fixture 改为异步挂载后，定向 Playwright 稳定失败，`firstOwner` 为 `undefined`。
- GREEN：保留点击时的 owner hint，并在 post-action settle 后的 `observe()` 开始时重新解析唯一 active popup trigger；未放宽 duplicate guard，未增加日期或 Maycur 业务特判。
- 安全复核：owner hint 仅允许紧接动作的一次 observation 消费；settle 后无法重新证明唯一 owner 时使旧 popup evidence 失效，不沿用开始字段 owner。
- 定向回归：owner/calendar/composite Playwright 11/11 通过；Agent + projection + semantic 137/137 通过。
- 全量验证：Vitest 484 passed / 3 skipped；build 通过；Playwright 126 passed / 4 skipped；`git diff --check` 通过。
- 剩余风险：自动测试已覆盖 Maycur 的异步挂载同形结构，但修复后真实页面复测仍需刷新页面重新注入 Runtime 后完成。

## Follow-up Execution Record — 2026-09-17（进展感知防重）

- 真实证据：trace `8fa05f90-980e-43b7-a999-d8ef7953eb6f` 中，选择第二段开始日期 `2026-09-19` 后 `control-9` 已从空值变为 `2026-09-19`，但结束日期的同名 gridcell 仍无 `optionFor`，随后合法点击被 exact duplicate 拒绝。
- 真实证据：trace `b7485361-689e-452c-81af-96e1e1fdf46e` 中，第一次点击“添加费用”已派发，且页面 fingerprint 已发生变化，但目标弹层未出现；Agent 立即重试时被 at-most-once 规则拒绝。
- 根因：旧 guard 只比较“上次动作后 fingerprint”与“当前 fingerprint”，忽略“上次动作本身是否已推动页面”，因而把合法的下一语义步骤/异步弹层重试也当成重放。
- 设计：保留无进展的 exact duplicate 硬拦截；“进展”严格按既有 journal 口径计算为 `semanticProgress=changed`，或 `semanticProgress=unknown` 且页面 fingerprint 变化。Agent 基于最新页面仍显式选择同一非授权动作时，允许一次受控重试；同一原子动作最多连续派发两次，fingerprint 漂移和普通恢复不刷新预算，第三次仍本地拒绝；人工接管可重置该局部状态。高副作用授权与 Runtime Safety Gateway 不变。
- 回归：新增“添加费用后页面有进展但目标未出现”的紧凑 RED→GREEN；保留“无进展不重放”、“同 owner 无进展日期仍拦截”、“第三次停止”等负例。
- 验证：Vitest 487 passed / 3 skipped；build 通过；Playwright 126 passed / 4 skipped；`git diff --check` 通过。
- 未证明：上述两条真实 trace 是否已加载最新 IIFE 缓存无法从现有日志证明；修复后真实 Maycur UAT 仍为必要门禁。
