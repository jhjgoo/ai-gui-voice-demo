# Page-Agent 式动作与结果确认优化实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将“页面原子动作是否已执行”和“用户目标是否已达成”拆开，避免已生效的局部 DOM 操作因错误的后置效果猜测被判为失败、触发无效重规划。

**Architecture:** SDK 继续只做通用 DOM 观察与原子动作。控制器能够证明的技术失败（元素不可操作、输入回读失败、滚动未移动等）仍返回 `rejected`；已派发的动作永远返回 `succeeded`，而可选 `ExpectedEffect` 仅以 `satisfied | not-observed` 作为随新 observation 回传的证据。AgentCore 在下一轮依据 observation 评估上一步目标并决定下一步，借鉴 Page-Agent 的 `Observe → Think → Act → Observe` 循环，而不是把模型预判变成 SDK 的硬失败条件。

**Tech Stack:** TypeScript、Zod、LangChain、Vitest、Playwright；不新增依赖，不引入 Page-Agent 运行时包、平台 selector、业务字段、视觉模型或固定延时。

---

## 1. 背景、已证实根因与边界

真实 Maycur 页面中，点击“出发地”后城市浮层已出现：后续 observation 含城市列表及 A–Z，元素数从普通页面增长到约 639 个；但下发动作为：

```ts
{
  type: 'click',
  target: departureHandle,
  expectedEffect: { kind: 'surface', changed: true },
}
```

当前 `surface` 校验将“局部浮层出现”错误等同为 `pageMarker` 变化。Maycur 的城市浮层位于同一 document，`pageMarker` 不变，于是 SDK 返回：

```ts
{ status: 'rejected', failure: { code: 'EFFECT_NOT_OBSERVED' }, effect: 'not-observed' }
```

这不是“点击失败”，而是“模型预判的 DOM 后置条件不能被当前通用校验器证明”。该错误结果会增加一次完整观察、WebSocket 往返和下一轮 LLM 推理，形成明显停顿。此前已确保 `EFFECT_NOT_OBSERVED` 不进入自动恢复失败计数；本计划完成后 Runtime 不再产生该失败码。

Page-Agent 的一手实现和同页实测链路说明了更合适的通用分层：

- [`PageController.clickElement`](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/PageController.ts) 在事件派发成功后返回 `Clicked element`；
- 下一轮重新获取 DOM，由 Agent 的 `evaluation_previous_goal` 基于新页面判断“城市浮层是否出现”；
- 它的 [`clickElement`](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/actions.ts) 含约 0.1s + 0.2s 固定等待。该等待不是本计划的借鉴对象：当前故障已经证明点击实际生效，盲目引入固定等待只会让正常路径变慢。

### 本期决策

1. `ExpectedEffect` 仍是可选、纯技术性的观测提示，**不是动作成功的必要条件**。
2. 删除语义含混的 `surface` effect。弹窗/下拉层的出现由下一轮 observation 判断；可直接观察的触发器使用 `state.expanded`。
3. `value`、`state`、`scroll` effect 未满足时，SDK 回传 `status: 'succeeded', effect: 'not-observed'` 及新 observation；不能回传 `rejected`。
4. 只有控制器自身能够证明未执行的技术事实才是 `rejected`，例如 `VALUE_NOT_APPLIED`、`SCROLL_NOT_MOVED`、`ELEMENT_NOT_INTERACTABLE`。
5. SDK 不等待业务完成、不猜测城市/表单/平台语义；AgentCore 不因 `effect: 'not-observed'` 自动重放原动作。

### 非目标

- 不复制 Page-Agent 的 LLM loop、Panel、依赖包或固定 300ms 等待；
- 不增加 Maycur Adapter 特例、CSS selector、业务字段或 FormSession 逻辑；
- 不增加截图、坐标点击、Midscene、跨 iframe/路由能力；
- 不把浏览器 Console 的 Runtime debug 扩展成服务端日志系统；
- 不因这个修复改变提交、审批、删除、付款等现有安全边界。

## 2. 目标结果语义

```ts
type ExpectedEffect =
  | { kind: 'value'; target: ElementHandle; equals: string }
  | { kind: 'state'; target: ElementHandle; key: 'checked' | 'selected' | 'expanded'; equals: boolean }
  | { kind: 'scroll'; target?: ElementHandle; moved: 'x' | 'y' | 'either' }

type PageActionResult =
  | {
      status: 'succeeded'
      message: string
      observation: PageObservation
      effect?: 'satisfied' | 'not-observed'
    }
  | { status: 'rejected'; message: string; failure: { code: ControllerFailureCode }; observation: PageObservation }
  | { status: 'stale' | 'blocked'; message: string; observation: PageObservation }
  | { status: 'uncertain'; message: string; observation: null }
```

语义表：

| 事实 | 结果 | AgentCore 后续行为 |
| --- | --- | --- |
| 控制器已派发点击，局部弹层出现但 effect 无法证明 | `succeeded + not-observed` | 读取返回的新 observation，判断上一步目标，选择下一步；不得因 effect 自动重放。 |
| 输入 native setter / 回读失败 | `rejected + VALUE_NOT_APPLIED` | 按既有有界恢复规则重新观察、重新规划。 |
| 目标句柄过期 | `stale` | 重新观察；旧句柄不得再用。 |
| 操作可能有副作用但 Runtime 无法判断 | `uncertain` | 等待用户；不得自动重试。 |

## 3. 目标文件与职责

| 文件 | 修改后职责 |
| --- | --- |
| `src/shared/page-protocol.ts` | 删除 `surface` 与 `EFFECT_NOT_OBSERVED`；表达“执行成功但效果未证实”的既有 `succeeded.effect`。 |
| `src/web/sdk-runtime/PageRuntime.ts` | 保留原子动作的技术失败；把 effect 未观察到改为成功结果中的证据，不再改判动作失败。 |
| `src/server/agent.ts` | 提示模型把效果当作可选审计信息；在活动流中清楚说明“已执行、待基于最新页面确认”，不触发恢复计数或自动重放。 |
| `src/web/sdk-runtime/RuntimeLogger.ts` | 仅在 debug 模式输出一次动作分段耗时，定位后续真实页面停顿来自执行、观察还是通道外 LLM 推理。 |
| `tests/page-runtime.test.ts` | 锁定动作成功/效果未确认与真实技术失败的区别，并拒绝过期 `surface` 协议。 |
| `tests/agent.test.ts` | 锁定 Agent 能使用 `succeeded + not-observed + observation` 继续到新元素，而不会展示“未完成”或写入重复操作保护。 |
| `tests/runtime-logger.test.ts` | 锁定 debug timing 字段仅在 debug 模式出现，正常运行不输出细节。 |
| `docs/superpowers/specs/2026-08-26-m2d-page-controller-parity-design.md`、`CONTEXT.md` | 将 M2D 的 ExpectedEffect/结果语义改为本计划的决策，清除“effect 未满足即 rejected”的陈述。 |

## 4. 实施任务

### Task 1: 先锁定“动作执行”与“效果确认”分离的协议

**Files:**

- Modify: `src/shared/page-protocol.ts`
- Modify: `tests/page-runtime.test.ts`
- Modify: `tests/runtime-protocol.test.ts`

- [ ] **Step 1: 写协议红测。**

  新增以下断言，明确旧 `surface` 与旧失败码不再属于当前协议：

  ```ts
  expect(() => pageActionSchema.parse({
    type: 'click', target,
    expectedEffect: { kind: 'surface', changed: true },
  })).toThrow()

  expect(() => pageActionResultSchema.parse({
    status: 'rejected', message: 'effect missing',
    failure: { code: 'EFFECT_NOT_OBSERVED' }, observation,
  })).toThrow()

  expect(pageActionResultSchema.parse({
    status: 'succeeded', message: 'Action completed', observation,
    effect: 'not-observed',
  })).toMatchObject({ status: 'succeeded', effect: 'not-observed' })
  ```

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/runtime-protocol.test.ts tests/page-runtime.test.ts`

  Expected: FAIL；当前 schema 接受 `surface`、`EFFECT_NOT_OBSERVED`，且 Runtime 测试仍期待 effect 未观察到时 `rejected`。

- [ ] **Step 3: 做最小协议调整。**

  在 `expectedEffectSchema` 删除以下分支：

  ```ts
  z.object({ kind: z.literal('surface'), changed: z.boolean() }).strict(),
  ```

  在 `pageActionResultSchema` 的 rejected failure code 列表删除 `EFFECT_NOT_OBSERVED`。保留 `observedActionResultSchema()` 已有的 `effect: z.enum(['satisfied', 'not-observed']).optional()`，不新增类型、版本层或兼容适配器。

- [ ] **Step 4: 运行绿测。**

  Run: `rtk npx vitest run tests/runtime-protocol.test.ts tests/page-runtime.test.ts`

  Expected: PASS；传输层只能传递可定位的 value/state/scroll 效果，成功结果可诚实表达“尚未证实”。

### Task 2: 让 PageRuntime 只拒绝可证明的技术失败

**Files:**

- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Modify: `tests/page-runtime.test.ts`

- [ ] **Step 1: 替换当前错误回归测试。**

  将 `rejects a completed action when its generic expected effect is not observed` 改为下面的用例。控制器执行 input 成功、后续 snapshot 仍是 `before` 时，断言 SDK 不把动作改判失败：

  ```ts
  await expect(runtime.execute({
    type: 'input', target, value: 'after',
    expectedEffect: { kind: 'value', target, equals: 'after' },
  })).resolves.toMatchObject({
    status: 'succeeded',
    effect: 'not-observed',
    observation: expect.objectContaining({ elements: expect.any(Array) }),
  })
  ```

  同时保留并运行现有 `VALUE_NOT_APPLIED`、`SCROLL_NOT_MOVED`、元素遮挡/不可操作断言，证明真正的控制器失败仍是 `rejected`。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts`

  Expected: FAIL；`PageRuntime.execute()` 当前在 `expectedEffectSatisfied()` 为 false 时返回 `rejected(EFFECT_NOT_OBSERVED)`。

- [ ] **Step 3: 以一个成功返回替换 effect 拒绝分支。**

  将 effect 分支收敛为：

  ```ts
  const effect = action.expectedEffect
    ? this.expectedEffectSatisfied(action, observation, previousIndices, previousScrollOffsets, previousPageMarker)
      ? 'satisfied' as const
      : 'not-observed' as const
    : undefined

  return this.logExecution(action, {
    status: 'succeeded',
    message: result.message || 'Action completed',
    observation,
    ...(effect ? { effect } : {}),
  }, evidence)
  ```

  不改动 `dispatch()`、`clickElement()`、`inputText()`、`selectOption()`、`scroll()` 及其真实失败条件；也不添加轮询、`MutationObserver` 或固定延时。

- [ ] **Step 4: 运行绿测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts`

  Expected: PASS；动作是否执行由 ControllerResult 决定，effect 只是一项观察证据。

### Task 3: 让 AgentCore 像 Page-Agent 一样用新观察判断上一步目标

**Files:**

- Modify: `src/server/agent.ts`
- Modify: `tests/agent.test.ts`

- [ ] **Step 1: 写 Agent 回归用例。**

  使用 `FakeToolCallingModel` 构造三步：`observe`、带 `state.expanded` 的 click、在返回的 observation 中点击新出现 option。第二步回传：

  ```ts
  {
    status: 'succeeded',
    message: 'Action completed',
    effect: 'not-observed',
    observation: cityPickerObservation,
  }
  ```

  断言第三个 `tool.request` 的目标是 `cityPickerObservation` 中的 option handle，并断言活动流包含“已执行”与“尚未从 DOM 确认”，但不含“未完成”或“页面连续拒绝”。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/agent.test.ts`

  Expected: FAIL；当前活动流把所有 `succeeded` 都写作“已完成”，没有向用户或模型明确区分效果未证实。

- [ ] **Step 3: 收紧模型契约与活动文字。**

  在 `systemPrompt` 加入以下完整规则：

  ```text
  expectedEffect 是可选的 DOM 审计提示，不是普通点击的必填项；不要用它猜测弹窗、下拉层或业务结果。
  若 execute_page_action 返回 succeeded 且 effect 为 not-observed，动作已经执行；必须根据同一结果中的最新 observation 评估上一步目标并决定下一步，不能仅因该提示重复原动作。
  ```

  在 `executePageAction` 的 `result.status === 'succeeded'` 分支中，保留 `effect === 'satisfied'` 的“已验证”文字；对 `effect === 'not-observed'` 输出：

  ```ts
  `已执行：${progress.completed}\n预期变化尚未从 DOM 确认，正基于最新页面继续判断`
  ```

  不把该结果加入 `recoverableSignatures` 或 `recoverableFailures`，不新增自动 retry；现有真实 `rejected`/`stale` 的有界恢复保持不变。

- [ ] **Step 4: 运行绿测。**

  Run: `rtk npx vitest run tests/agent.test.ts`

  Expected: PASS；Agent 可以观察到新弹层并继续选择，而没有把真实已执行的点击写成失败。

### Task 4: 为真实书签页面增加最小 Runtime 耗时证据

**Files:**

- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Modify: `src/web/sdk-runtime/RuntimeLogger.ts`
- Modify: `tests/page-runtime.test.ts`
- Modify: `tests/runtime-logger.test.ts`

- [ ] **Step 1: 写 debug timing 红测。**

  在 debug logger 的动作完成日志中断言存在：

  ```ts
  timing: {
    dispatchMs: expect.any(Number),
    observeMs: expect.any(Number),
    effectCheckMs: expect.any(Number),
    totalMs: expect.any(Number),
  }
  ```

  对非 debug logger 断言不会收集或输出这组 timing。数值断言只校验 `>= 0`，避免计时器精度导致测试脆弱。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts tests/runtime-logger.test.ts`

  Expected: FAIL；现有 `page.execute.*` 日志没有分段耗时。

- [ ] **Step 3: 仅在 debug 路径计时。**

  在 `PageRuntime.execute()` 的已执行路径用 `performance.now()` 记录 dispatch、observe、effect check 与总耗时；将 `timing` 作为 `logExecution()` 的可选 debug evidence 传给 `RuntimeLogger`。非 debug 模式不创建 timing 对象，不改 WebSocket payload，不写服务端日志。

- [ ] **Step 4: 运行绿测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts tests/runtime-logger.test.ts`

  Expected: PASS；真实 Maycur Console 可将 SDK 内耗时与 `tool.result → 下一次 tool.request` 的模型/通道间隔分开阅读。

### Task 5: 同步 M2D 决策并做端到端验收

**Files:**

- Modify: `docs/superpowers/specs/2026-08-26-m2d-page-controller-parity-design.md`
- Modify: `CONTEXT.md`
- Modify: `tests/e2e/runtime-demo.spec.ts`

- [ ] **Step 1: 写 Runtime E2E 红测。**

  在 `/runtime` fixture 中执行一个带 `state.expanded` effect 的点击，并让结果 observation 出现新的 option 节点但 effect 为 `not-observed`。断言协作面板显示：

  ```text
  已执行：点击 …
  预期变化尚未从 DOM 确认，正基于最新页面继续判断
  ```

  断言页面没有显示 `Expected DOM effect was not observed`，且后续工具调用仍能定位 option。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --workers=1`

  Expected: FAIL；当前 effect 未观察到会以 rejected 事件和失败文案进入面板。

- [ ] **Step 3: 更新设计事实。**

  在 M2D spec 的 `ExpectedEffect`、动作语义、结果协议和恢复章节替换“effect 未满足即 rejected”为本计划第 2 节的语义；删除 `surface`。在 `CONTEXT.md` 的 M2D 术语说明中明确：ExpectedEffect 只回传证据，不能否定已经成功的原子动作。

- [ ] **Step 4: 完整验收。**

  Run:

  ```bash
  rtk npm test
  rtk npm run build
  rtk npm run test:e2e -- --workers=1
  rtk git diff --check
  ```

  Expected: 所有测试通过；构建 IIFE 不含 `FormSession`、`fieldCode`、Maycur 页面标签或 `EFFECT_NOT_OBSERVED`；没有 whitespace error。由于工作树包含用户已有改动，不执行 reset、checkout 或自动 commit。

## 5. 手动真实页面验收

在书签注入真实 Maycur 页面、浏览器 Console 设为 `debug` 后，执行“新增北京到杭州行程”中的“点击出发地”或“点击目的地”：

1. Console 出现 `page.execute.completed`（或现有等价成功日志），`result.status === 'succeeded'`；若 effect 未证实，只出现 `effect: 'not-observed'`，不得出现 `page.execute.rejected`。
2. `tool.result` 紧随新 observation；若城市浮层真实出现，下一条 `tool.request` 应以新 observation 的城市 option 为目标，不得重发原出发地/目的地 click。
3. 协作面板把该步骤标为“已执行，正在基于最新页面判断”，不标红“未完成”，不触发“已停止重复操作”。
4. Console timing 可区分 `dispatchMs`、`observeMs`、`effectCheckMs` 和 `totalMs`；模型慢表现为 `tool.result` 与下一条 `tool.request` 之间的时间差，而非 SDK 点击内部假等待。
5. 真正遮挡、输入回读失败或滚动未移动时，仍必须返回既有 `rejected` failure code 并按现有安全边界停止/重规划。

## 6. 自检记录

- 直接覆盖本次根因：同页局部浮层不再被 `pageMarker` 的“整页变化”误杀。
- 沿用 Page-Agent 的正确思想：用新页面判断上一步目标，而非用预先猜测的页面结果否定点击；不复制其固定等待或运行时依赖。
- SDK 仍然通用：没有城市、费用、行程、Maycur selector、FormSession 或 Adapter 逻辑。
- 真实技术失败仍可证明、可恢复、可审计；“无法证明模型预期”不再伪装成“动作失败”。
- 性能只增加 debug 计时，不增加正常路径延时或额外网络请求。
