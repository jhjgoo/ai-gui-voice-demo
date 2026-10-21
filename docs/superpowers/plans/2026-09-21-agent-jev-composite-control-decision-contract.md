# Agent/JEV 复合控件事实与原子决策契约优化计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:test-driven-development` for each behavior slice, then use `superpowers:verification-before-completion` before reporting completion. Implement tasks in order because later tasks depend on the observation and plan contracts established earlier.

**Goal:** 修复 Agent 与 JEV 在真实复合下拉上的共同失败，让 JEV 只承担高频、封闭、可回读的原子判断，并以真实业务回读证明它确实减少主模型接管、总耗时和成功任务成本。

**Architecture:** SDK 继续只产出通用 DOM/ARIA/affordance/owner/value 事实并执行具体动作；AgentCore/Server 持有任务计划、候选投影、JEV 判断、依赖编排、恢复和完成判断。完整候选保留在 `PageActionIndex`，JEV 只接收带投影阶段与损失说明的局部候选。独立判断可在同一页面状态批量提交；`open → observe → choose → readback` 等有依赖动作必须逐阶段推进。

**Tech Stack:** TypeScript、Zod、Vitest、Playwright、现有 PageRuntime、JevFillController、Langfuse observer 与 TypeSafe/JEV HTTP client；不新增依赖。

**Specs and evidence:**

- `docs/validation/2026-09-21-agent-jev-traces-b8f-b055-4dcc-root-cause.md`
- `docs/research/2026-09-21-jev-tutorial-primary-source-review.md`
- `docs/research/2026-09-21-agent-jev-shared-execution-architecture.md`
- `testing/requirements/2026-09-21-agent-jev-shared-loop/2026-09-21-agent-jev-shared-loop-test-analysis.md`

## 本轮采用的教程原则

1. **JEV 是类型化原子判断层。** 它回答“当前候选中选哪个／是否匹配”，不负责生成完整浏览器工作流、执行副作用或声明整单完成。
2. **代码负责编排。** 依赖、预算、授权、动作派发、回读、恢复和终态继续由 AgentCore/Runtime 的确定性代码控制。
3. **同状态批处理，真依赖分阶段。** 同一 observation 上互不依赖的字段匹配可合成一个 JEV request；打开下拉后才出现的 option 必须重新观察后再判断。
4. **完整索引与有损投影分离。** 完整候选留在 Server；发送给 JEV 的投影必须记录原始数量、保留数量、遗漏数量和阶段，不能通过前 N 截断制造虚假唯一性。
5. **概率是路由证据，不是业务完成证据。** 必须同时记录 top probability、second probability、margin、采用结果、动作派发结果和业务回读。
6. **预算分层。** 区分计划输入、候选投影、JEV provider token、控制器尝试和整次 session 截止时间；不得把所有失败归为 `SCOPE_TOO_LARGE`。
7. **阈值先观测后校准。** 本轮保留现有 `.8 / .2` 门槛，先采集按动作族分类的真实分布；没有配对数据前不引入教程或开源项目的默认阈值。

## 全局约束

- 不在 SDK 中解释“法人实体”“部门”“项目”等业务词，也不加入 URL、CSS 类名、trace ID、节点序号或已知页面结构特判。
- SDK 不接收 taskInput、事实值或 JEV 概率；它只报告通用页面事实、校验并执行 AgentCore 已选动作。
- Agent 模式保持零 JEV provider 调用；JEV 模式的主模型只用于备值、局部障碍恢复和最终任务核验。
- 复用现有 `PageActionIndex`、动作编译器、Runtime freshness/authorization/settle/readback；不新建第二套执行器、工作流引擎或通用 shadow 框架。
- 原始业务值默认不进入通用日志；Langfuse 在默认模式记录可读的结构化摘要，显式 capture 开关才记录完整 payload。
- 测试中的页面文案只作为夹具数据；每个复合控件修复必须有改名、重排、同名干扰或反例测试，证明实现依据通用不变量。

---

## Task 1：冻结复合控件的浏览器事实契约

**Files:**

- Modify: `tests/e2e/runtime-demo.spec.ts`
- Modify: `tests/e2e/page-runtime.spec.ts`

**Contract:** 真实业务 state、SDK `control.value` 和 owned option 三者必须一致；不一致时不得把动作记为完成。

- [ ] 将 `Runtime observes the rendered value of a selected Ant Design combobox` 改成完整行为测试：打开法人实体、在选中前观察可见候选、选择一个候选、等待 React fixture 的 acceptance state 更新，再重新观察同一 control。
- [ ] 在候选阶段断言可点击的可见代理节点被观察为 `role: option`，且 `optionFor` 唯一指向当前 combobox 的 `control.id`；隐藏语义节点不能成为重复的可执行候选。
- [ ] 在选择阶段同时断言 fixture oracle 与 SDK oracle 得到同一值；`status: succeeded` 或 DOM 发生变化不能替代该断言。
- [ ] 在 `page-runtime.spec.ts` 增加通用变形夹具：标签改名、节点重排、portal 挂载位置变化后契约仍成立。
- [ ] 增加反例：远祖先 `title`、相邻说明文字、无关同名节点、两个同名可见 option 均不能被推断成 control value 或唯一 owner。
- [ ] Run `rtk npx playwright test tests/e2e/runtime-demo.spec.ts tests/e2e/page-runtime.spec.ts`; expect the new positive assertions to fail on current code while the ambiguity/negative assertions remain safe.

## Task 2：在 SDK 恢复通用复合控件事实

**Files:**

- Modify: `src/web/sdk-runtime/DomObservation.ts`
- Test: `tests/e2e/runtime-demo.spec.ts`
- Test: `tests/e2e/page-runtime.spec.ts`

**Contract:** `DomObservation` 只基于当前 DOM 的局部、唯一、可验证关系推断值和 option owner。

- [ ] 在 `valueFor()` 内实现明确的证据优先级：非空原生 value → `aria-valuetext` → 唯一的直接复合控件宿主值；空字符串仍是有效观察结果。
- [ ] 直接宿主值只在宿主直接包含唯一 control、值来自宿主自身的 `title`/等价显式属性、值非空且不等于 control label 时成立；禁止扫描任意祖先、兄弟或整块 textContent。
- [ ] 将 `optionOwnerFor()` 的结果收敛为一个局部证据对象，例如 `{ optionFor, inferredRole }`，供 `snapshot()` 同时设置 owner 与语义 role，避免 owner 与 role 两套判断漂移。
- [ ] 对没有 DOM `role=option` 的可见代理，仅在以下证据同时成立时推断为 option：当前 active control 有可靠证据；代理位于当前可见 choice surface；存在唯一同标签语义 option；代理可点击且可命中；没有冲突的显式 owner。
- [ ] 保留现有 `aria-controls`、dialog/portal、gridcell 和 active-control 安全边界；有两个可能 owner 或两个同名代理时返回未知。
- [ ] Run `rtk npx playwright test tests/e2e/runtime-demo.spec.ts tests/e2e/page-runtime.spec.ts`; expect all Task 1 tests to pass.
- [ ] Run `rtk npx vitest run tests/jev-context.test.ts tests/page-action-index.test.ts tests/model-projection.test.ts`; expect unchanged server projections to accept the corrected generic facts.

## Task 3：让 JEV plan 工具只能生成可执行操作

**Files:**

- Modify: `src/server/jev-fill-controller.ts`
- Modify: `tests/jev-fill-controller.test.ts`

**Contract:** Tool schema、planner prompt 和 controller validator 对同一个计划形状达成一致；不再出现“schema 接受、后置 if 拒绝”的隐藏契约。

- [ ] 用 trace `b055…` 的两种失败形状写失败测试：`choose_option` 缺少 `valueRef`；`add_row` 携带 `valueRef`。断言诊断给出稳定的 `operationId` 与 `violatedRule`，而不是只有 `PLAN_INVALID`。
- [ ] 将 `operationSchema` 改为 discriminated union：`fill_field`/`choose_option` 必须有 `valueRef` 且不能有 `expected`；`open_section` 必须有 `expected.section_visible` 且不能有 `valueRef`。
- [ ] 当前 fast path 不支持的 `add_row`/`commit_row` 不再进入 JEV plan tool；planner 把它们写入 `unresolved`，由现有局部 Agent recovery 处理。
- [ ] 删除与 schema 重复的隐式 `needsValue` 规则；保留事实引用存在、ID 唯一、依赖存在与无环等跨记录不变量。
- [ ] `jev.plan.invalid` 默认只记录 issue path、operation ID、rule 和计数；完整无脱敏 args 仍受 capture 开关控制。
- [ ] Run `rtk npx vitest run tests/jev-fill-controller.test.ts`; expect invalid trace shapes to be rejected once with an actionable rule, while valid independent operations still reach `evaluate()`.

## Task 4：按依赖链执行，并只批量同状态独立判断

**Files:**

- Modify: `src/server/jev-fill-controller.ts`
- Modify: `tests/jev-fill-controller.test.ts`
- Modify: `tests/jev-agent.test.ts`

**Contract:** 一次 JEV request 可判断多个独立字段；一次浏览器派发只推进一个当前依赖阶段，随后必须基于新 observation 决定下一步。

- [ ] 增加失败测试：JEV 已为部门、项目和页签缓存语义绑定，部门 combobox 打开后没有 owned option；下一轮必须恢复“部门选择”本身，不能继续打开项目或切换页签。
- [ ] 增加批处理测试：同一 observation 上三个独立文本/native select 判断进入一个 request；request 数量为 1，question 数量为 3，各题独立记录采用或延迟。
- [ ] 增加依赖测试：custom combobox 的 `open`、`option`、`readback` 分属三个 observation；option 不出现时只产生当前 operation 的 recovery context。
- [ ] 在现有 `blockedEvidence`/`bindings` 上做最小修改：语义绑定可以保留，但只有当前 operation 的依赖链完成后才允许派发另一个已绑定动作。
- [ ] 给判断增加轻量 `decisionClass`（`field_target`、`option_target`、`navigation_target`、`readback`）和 `projectionStage`；不新建通用编排框架。
- [ ] `no_match`、低置信度、低 margin、候选歧义和缺 owner 分别保留原因；不得统一折叠为 `LOW_CONFIDENCE` 或 `SCOPE_TOO_LARGE`。
- [ ] Run `rtk npx vitest run tests/jev-fill-controller.test.ts tests/jev-agent.test.ts`; expect independent batching and staged dependencies to pass without increasing recovery scope.

## Task 5：把 JEV 判断、派发和业务回读拆开观测

**Files:**

- Modify: `src/server/agent.ts`
- Modify: `src/shared/runtime-protocol.ts`
- Modify: `src/web/sdk-runtime/CollaborationOverlay.ts`
- Modify: `tests/jev-agent.test.ts`
- Modify: `tests/agent.test.ts`
- Modify: `tests/model-observer.test.ts`

**Contract:** Langfuse 与 Runtime 摘要能够回答“JEV 看到了什么、为什么选、是否派发、是否读回、何时转主模型”。

- [ ] 为每个 JEV question 记录 `decisionClass`、候选数量、projection stage、top、second、margin、chosen、threshold、adopted/deferred 与 reasonCode；保留 provider 原始概率分布。
- [ ] 默认 Langfuse input 使用可读的安全投影：state 的结构计数、question 描述、候选的本地别名/role/action/owner；`LANGFUSE_CAPTURE_PROMPTS=1` 时才附完整 task/value payload。
- [ ] 在 `execution.result`/`execution.readback` 中统一记录 `operationId`、decision origin、target alias、attempted、sent、confirmed 和 business readback；`jev_binding` 派发也计入 JEV 动作来源。
- [ ] 将 Runtime 摘要至少拆成“判断采用”“动作发送”“回读完成”“主模型恢复”；保留旧字段解析兼容，避免把 binding、编译成功或 DOM 变化展示为已完成业务动作。
- [ ] 在现有 `jev.budget` 中分别记录 plan bytes、projected candidate count、request bytes、provider input/output tokens、controller attempts 与 session elapsed；每个超限原因对应唯一 `limitKind/stage`。
- [ ] 用单测对账：`accepted >= dispatched >= readback` 只在对应语义上成立；失败派发、错误值、延迟回读、`jev_binding` 与 fallback 均不会双计。
- [ ] Run `rtk npx vitest run tests/model-observer.test.ts tests/jev-agent.test.ts tests/agent.test.ts`; expect trace IO and counters to reconcile per decision ID.

## Task 6：用影子证据校准阈值与预算，不先改生产策略

**Files:**

- Create: `docs/validation/2026-09-21-agent-jev-composite-control-decision-contract.md`
- Modify: `testing/requirements/2026-09-21-agent-jev-shared-loop/2026-09-21-agent-jev-shared-loop-test-analysis.md`
- Modify: `testing/TCO.md`

**Contract:** 先用现有 replay/trace/fixture 形成按动作族的校准表，再决定是否调整 `.8 / .2`；本任务不新增生产 shadow 模式开关。

- [ ] 对同一可复位初始状态运行 A/B/C/D：当前 Agent；共享索引 Agent；共享索引 + staged continuation；同一执行循环上的 JEV。
- [ ] 每组记录任务 oracle、JEV/LLM 调用、重复 state bytes、provider tokens、planner/recovery/verify 次数、动作派发、业务回读、总耗时和成功任务成本。
- [ ] 按 `field_target`、`option_target`、`navigation_target` 分桶输出 top/margin 与最终正确性的校准表；错误动作、高副作用或不可回读样本不得参与自动放宽阈值。
- [ ] 只有在样本显示某动作族满足既定非劣正确性且能减少成功任务成本时，另起变更调整该动作族阈值；禁止采用教程的通用 0.5/0.8 默认值。
- [ ] 预算报告区分“完整索引过大”“局部投影过大”“序列化 request 过大”“provider token 超限”“尝试耗尽”“session deadline”，并验证 UI/Langfuse 能直接定位层次。

## Task 7：真实配对回归与推广门槛

**Files:**

- Modify: `tests/e2e/jev-observation.spec.ts`
- Modify: `tests/e2e/jev-mode.spec.ts`
- Modify: `tests/e2e/runtime-demo.spec.ts`
- Modify: `docs/validation/2026-09-21-agent-jev-composite-control-decision-contract.md`

**Acceptance:**

- [ ] Agent：选择法人实体后，SDK 回读目标值，主模型不再对同一值重复点击，随后推进下一个待填字段。
- [ ] JEV：标准字段任务至少产生一次 provider call；不出现 `PLAN_INVALID` planner 双耗尽；法人实体链路由 JEV 完成 `target → open → option → readback`，该链路不触发 LLM recovery。
- [ ] JEV：动态行等非 fast-path 操作最多触发当前局部障碍的 Agent recovery；恢复结束后控制权回到 JEV，不能整单永久退化为主模型。
- [ ] 变形：标签改名、URL 变化、无关节点插入、节点重排、同名干扰、native select、TreeSelect/Cascader 与 portal select 不依赖业务硬编码。
- [ ] Run `rtk npx vitest run tests/jev-fill-controller.test.ts tests/jev-context.test.ts tests/jev-agent.test.ts tests/agent.test.ts tests/model-observer.test.ts`.
- [ ] Run `rtk npm test`.
- [ ] Run `rtk npm run build`.
- [ ] Run `rtk npm run test:e2e` only after the build completes.
- [ ] 扫描本轮生产差异，确认未引入业务字段词、Maycur URL、组件 CSS 类、trace ID 或固定 form/dialog 数量分支。
- [ ] 推广门槛沿用共享循环测试分析：相对当前 Agent 成功率非劣且高副作用误操作为零；主模型调用下降至少 30%；成功任务 P50 总耗时下降至少 20%；P95 不恶化超过 5%。JEV 只有在总耗时与成功任务成本都优于 staged continuation 时，才证明 provider 本身有增量价值。

## 明确不做

- 不引入通用上下文压缩库，不照搬 `fast-jev-compaction` 的默认阈值、并发策略或“无损”宣传。
- 不让 JEV 生成用户未提供的值、判断任务已完成、执行提交/付款等不可逆动作。
- 不通过提高 planner/JEV/recovery 次数掩盖错误页面事实或错误计划契约。
- 不以单次 provider 延迟、采用数或 `ready_for_submit` 作为性能与正确性结论。

## 交付顺序与停止条件

Task 1–2 先恢复 Agent/JEV 共用的页面事实；Task 3 消除 provider 零调用；Task 4 才优化 JEV 调用方式；Task 5–6 建立可校准证据；Task 7 决定是否推广。任一阶段出现跨字段误绑定、错误值被确认、授权绕过或 SDK 业务语义硬编码，立即停止性能优化并回到该阶段根因。
