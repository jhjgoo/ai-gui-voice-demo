# Shared Page Execution and JEV Autonomy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. Use `superpowers:test-driven-development` for production changes and `superpowers:verification-before-completion` before claiming completion.

**Goal:** 在保留三种模式与通用 SDK 边界的前提下，让 JEV 自主推进动态子目标，减少主模型参与，并用独立结果核验和配对实验验证收益。

**Architecture:** 复用唯一页面索引、动作编译器、派发与读回链。LLM 准备版本化目标/值，JEV controller 运行观察驱动循环，缺口以局部 patch 修复。JevActionGate 是服务端语义判断能力，SDK 只执行通用协议；确定性 runner 与 Agent 不被强迫采用 JEV 的策略。

**Tech Stack:** 现有 TypeScript、Node.js、LangChain、Zod、Vitest、Playwright、JevEvaluator 和 Langfuse exporter，不新增工作流框架或数据库。

**Spec:** [共享执行与 JEV 自主推进设计](../specs/2026-09-22-shared-page-execution-jev-autonomy-design.md)。执行者须同时阅读设计和[测试分析](../../../testing/requirements/2026-09-22-shared-page-execution-jev-autonomy/2026-09-22-shared-page-execution-jev-autonomy-test-analysis.md)。

## Global Constraints

- AgentCore/server 负责推理、规划、语义判断、工具编排和用户授权；SDK 负责通用观察、机械执行和读回。
- SDK 不加入提交、删除、付款、法人、费用等业务语义规则；不按站点、URL、业务文案或某条 bad case 定向分支。
- 只编译类型化页面动作片段，不生成并执行任意 JavaScript，不预编译未来页面的 DOM handle。
- 缺少事实只阻塞依赖它的工作；值来源用于追溯，不增加一套执行权限白名单。
- 宿主显式授权约束不能被模型降级；模型选择置信度不能替代用户授权。
- 保留句柄有效性、协议校验、请求幂等、取消、连接隔离和浏览器能力边界；取消基于历史动作签名的语义硬拦截。
- 不覆盖现有未提交改动；所有 shell 命令以 `rtk` 开头。

本计划已进入实施阶段；复选框和本地 SDD ledger 记录实际进度与验证证据。

**编号与归属：** 下方 JEV-S0～JEV-S6 是本专项步骤，原稿 M0～M6 与其逐项一一对应；不等于项目 M1 Harness、M2 Runtime、M3 Adapter Spike、M4 费用可用化或 M5 语音。架构归属、范围演进和门槛映射见设计第 0 节。JEV 专项全部完成不是进入项目 M3 的新前提；真实页面取证可沿可用 Agent 路径进行并供 JEV 对照。

## Review Focus

- 模型选择合法 ID 却选错对象：JEV-S1 测同名、不同 owner；JEV-S6 用独立应用状态判定。
- 部分缺失、修改或迟到 patch 丢失无关进度：JEV-S3 测值版本、依赖传播、旧结果拒绝。
- 超时后副作用已生效，被再次派发：JEV-S1/JEV-S4 测 requestId 去重与未知结果重观察。
- JEV 只在简单输入上成功、动态任务暗中全由 LLM 执行：JEV-S2/JEV-S6 要求真实动态动作归属和全部模型计数。
- 没有 JEV key、跨文档或用户拒绝授权时模式能力失真：JEV-S4/JEV-S5 测兼容、重连接与明确等待原因。

---

## 实施组织与改动边界

先做 JEV-S0 证据基线，再实现 JEV-S1 通用执行修正和 JEV-S2 一个自主执行纵向闭环。JEV-S1 同时前置最小重试判断，避免旧签名 veto 污染 JEV-S2 的能力验证；完整 gate 与授权迁移仍在 JEV-S4。JEV-S2 不成立时先定位候选/题目/观察问题，不继续大规模改写三种模式。JEV-S3 补动态输入与恢复，JEV-S5 完成观测与导航恢复，JEV-S6 做真实对照和推广判断。

```text
JEV-S0 → JEV-S1 → JEV-S2 → JEV-S3 → JEV-S4 → JEV-S5 → JEV-S6
```

每阶段可独立测试与复核；首次推广前必须通过 JEV-S4，不能在授权替代链未完成时移除旧约束。日志关联最小能力在 JEV-S0 建立，不能到最后才知道谁执行了动作。

| 文件 | 职责/改动原则 |
| --- | --- |
| `src/server/agent.ts` | 接入策略结果、局部补充、共同派发、授权协调；不在同一轮无关重构整个大文件 |
| `src/server/task-material.ts`（新） | 少量目标、值、缺口、patch 类型和版本校验；不引入通用流程语言 |
| `src/server/jev-fill-controller.ts` | 原位演进自主循环，旧名称可暂留；不并存第二套 JEV controller |
| `src/server/jev-context.ts`、`page-action-index.ts` | 有损失说明的候选投影与当前引用绑定 |
| `src/server/jev-action-gate.ts`（新） | 语义判断、证据复用与 provider 适配；机械校验继续留在既有边界 |
| `src/server/action-batch-policy.ts`、`workspace-journal.ts` | 复用短片段编译与近期效果记录 |
| `src/shared/page-protocol.ts`、`runtime-protocol.ts` | 通用授权准备/结果契约，保持旧消息路径兼容 |
| `src/web/sdk-runtime/PageRuntime.ts`、`DomObservation.ts` | 页面能力/读回；不做业务推理 |
| `src/web/sdk-runtime/RuntimeClient.ts`、`src/server/session-coordinator.ts` | 重连接恢复与跨 run 隔离；旧 token/handle 不跨文档 |
| `src/server/model-observer.ts` | 单请求节点与执行摘要、真实请求归属 |
| `scripts/benchmark-jev-browser.ts` | 扩展现有真实浏览器评测，不创建第二套模型统计器 |

### Task 1：JEV-S0 冻结可比基线和独立判定依据

**Files:** 修改 `scripts/benchmark-jev-browser.ts`、`tests/model-observer.test.ts`；新增 `tests/fixtures/jev-autonomy-scenarios.ts`、`tests/benchmark/jev-autonomy-metrics.test.ts`、`tests/benchmark/jev-autonomy-metrics.ts`。输出证据放 `docs/validation/2026-09-22-shared-page-execution-jev-autonomy/`。

**Interfaces:** 在测试指标模块定义 `MeasuredRun` 和 `summarizeRuns(runs: MeasuredRun[])`。它只消费观测数据，不读 controller 的 completed 标记作为正确性答案。

```ts
type MeasuredRun = {
  id: string;
  outcome: 'correct' | 'incorrect' | 'waiting_user' | 'failed' | 'unsupported';
  llmCalls: number;
  jevRequests: number;
  jevActions: number;
  durationMs: number;
  costUsd: number | null;
};
// 输出 total/correct/failed/unsupported/llmCalls/jevRequests/jevActions；
// 任一费用未知，合计费用就是 null，同时报告 knownCostUsd。
```

- [x] 保存当前 git HEAD、dirty diff 及相关未跟踪源文件的内容哈希清单到本地基线目录，排除 `.env`、日志秘密和 key；A 组用该冻结源码构建，不能只记 HEAD 后运行不断变动的工作区。保存构建产物哈希、模型版本/参数、SDK bundle 和任务集版本。
- [x] 为指标模块写失败测试，确保“JEV 只确认已有值”不算自主执行，失败不被分母排除，未知费用不算零：

```ts
expect(summarizeRuns([
  { id: 'r1', outcome: 'correct', llmCalls: 8, jevRequests: 1,
    jevActions: 0, durationMs: 1000, costUsd: null },
  { id: 'r2', outcome: 'failed', llmCalls: 2, jevRequests: 3,
    jevActions: 2, durationMs: 2000, costUsd: 0.001 },
])).toMatchObject({ total: 2, correct: 1, failed: 1,
  llmCalls: 10, jevRequests: 4, jevActions: 2, costUsd: null });
```

- [x] 运行 `rtk npx vitest run tests/benchmark/jev-autonomy-metrics.test.ts`，先记录预期失败；再以 `reduce` 累加真实计数、独立 outcome 和已知费用，禁止用 ready 或 JEV request 数替代结果/动作数，再运行通过。
- [x] 场景文件导出 `autonomyScenarios`，每项明确 `id/task/initialHtml/userTurns/expectedState/variants`。以既有五字段夹具为第一项；新增两个对象、级联、异步搜索、菜单弹层、修改、未知派发结果、大候选、授权等场景。`expectedState` 只被测试进程读取，不能注入模型输入。
- [x] 复用当前独立 Chrome/SDK 桥接；fixture 的业务状态由页面事件更新，测试通过独立读出检查对象和值。真实模型轨迹不按期望答案驱动，mock 轨迹单独标记。增加请求 ID→决策→派发→回读关联，缺失时报告 incomplete。
- [x] 执行已有 `--dry-run` 验证桥接，保存冻结 A 组既有案例结果；不能把后续新计划的结果填到旧组。复核后只提交本阶段明确文件/hunk；若用户未要求提交，则保留工作区并记录阶段 diff。

**出口：** 可复现基线、正确性判定不依赖 SDK 的 value/completed、模型请求全计数，尚不宣称性能改进。

### Task 2：JEV-S1 先修两种智能模式共用的执行事实

**Files:** 修改 `page-action-index.ts`、`model-projection.ts`、`agent.ts`、`jev-fill-controller.ts`、`DomObservation.ts`、`PageRuntime.ts`、`action-batch-policy.ts`；新增 `src/server/jev-action-gate.ts` 的最小 retry 判断及 `tests/jev-action-gate.test.ts`，JEV-S4 在其上扩展；其余测试用既有 `tests/page-action-index.test.ts`、`tests/agent.test.ts`、`tests/page-runtime.test.ts`、`tests/action-batch-policy.test.ts`、`tests/e2e/page-runtime.spec.ts`。

**Interfaces:** 保持现有 `PageObservation`、`AgentActionEntry` 和 `compileActionPlan`；scope 引用在服务端按产生它的 observation/index snapshot 解析。失败返回可恢复的结构化结果，不用不存在的 scope 直接终止任务。

- [x] 新增会失败的回归：新观察到来后旧 scope 不被映射到另一个同名范围；只读刷新不派发动作；菜单项有通用交互证据、普通标题不能冒充按钮；可见虚拟 option 不能跨 owner 绑定；SDK 空读回但应用已改变时先重新观察。
- [x] 在现有批处理 fixture 上增加断言：第一个操作未确认或页面结构改变后，后续缓存动作派发数为 0；批内相同 target 拆分，跨轮相同 target 不由该规则封禁。测试数据使用两个同名对象及 `001.2300` 这样的精确字符串。

```ts
// 在现有测试的 observation/actions fixture 上断言真实编译结果。
const compiled = compileActionPlan([actions[0], actions[0]], observation);
expect(compiled).toMatchObject({ kind: 'atomic', deferredCount: 1 });
// 通道测试额外断言 stale → observe → fresh decision；stale 动作不派发。
expect(dispatchedActions.filter(a => a.target.observationId === oldId)).toEqual([]);
```

- [x] 运行 `rtk npx vitest run tests/page-action-index.test.ts tests/agent.test.ts tests/page-runtime.test.ts tests/action-batch-policy.test.ts`，确认新测试确实命中旧行为，而非 fixture 拼错。
- [x] 实现 current-index 解析和 stale 回路；保留全部候选身份并显式报告投影缺失；通过 owner、ARIA、真实命中与交互证据修正发现/读回，不添加费用/法人/项目匹配规则。只对新的相关观察重新绑定，不能猜测旧 ID。
- [x] 前置最小语义重试切片：旧 `lastDispatchedAtomicSignature/recoverableSignatures` 只提供历史证据，不直接 veto。`JevActionGate.decideRetry` 接收当前 RuntimePageAction、目标说明、PageObservation、相关历史 requestId/派发状态/效果，返回 `retry | reobserve | already_satisfied`。结果未知先重观察；证据齐备的语义判断复用当前 Agent 决策或调用 JEV，缺 JEV key 时沿现有 LLM 判断路径。仅复核遇到的重复候选，不给所有动作增加一次请求；JEV-S4 再接完整授权维度。补红绿测试：一次合法同名重复可派发、已生效副作用不重发、新证据变化重新判断、Agent 无 JEV key 可用。
- [x] 运行 `rtk npx vitest run tests/jev-action-gate.test.ts tests/agent.test.ts tests/jev-agent.test.ts` 验证最小重试切片；JEV mock 高置信度但效果未知的案例仍须重观察。
- [x] 以同一组页面变体运行 `rtk npx playwright test tests/e2e/page-runtime.spec.ts`；检查应用状态与 SDK 读回的一致性，并回归 batch 中断、取消和授权暂停。阶段复核聚焦机械修正，先不改变语义授权规则。

**出口：** 已有通用修复可独立受益于 Agent/JEV；旧真实页面问题仍需 JEV-S6 外部复测。

### Task 3：JEV-S2 目标材料＋JEV 自主推进的最小纵向闭环

**Files:** 新增 `src/server/task-material.ts`、`tests/task-material.test.ts`；修改 `jev-fill-controller.ts`、`jev-context.ts`、`agent.ts`；测试 `tests/jev-fill-controller.test.ts`、`tests/jev-context.test.ts`、`tests/jev-agent.test.ts`。

**Interfaces:** 初版只使用下列材料；`JevFillController.next(PageObservation)` 保留现有调用边界，扩展返回种类 `actions/wait_page/inspect_scope/need_patch/ask_user/complete`。迁移旧 plan 输入时只做兼容转换，转换后的执行不能保留旧 operation 白名单。

下面是计划内的最小类型/断言切片，放入所列测试文件的 fixture 中使用；不是可直接运行的整份测试文件。与 JEV-S0 的真实模型统计不同，这些替身只用于建立控制行为的失败反馈。

```ts
export type TaskValue = { id: string; revision: number; value: string; source: string };
export type TaskGoal = {
  id: string; outcome: string; objectRef: string;
  dependsOn: string[]; valueRefs: string[]; hints: string[];
};
export type TaskGap = {
  id: string; goalIds: string[];
  kind: 'user_fact' | 'page_evidence' | 'generated_value' | 'plan'; detail: string;
  question?: { text: string; options: Array<{ id: string; label: string; valueRef?: string }> };
};
export type TaskMaterial = {
  version: number; request: string; values: TaskValue[];
  goals: TaskGoal[]; gaps: TaskGap[];
  coverage: Array<{ requirement: string; goalIds: string[]; gapIds: string[] }>;
};
```

- [x] 使用既有 `page`、`result`、planner mock 帮助函数写失败测试：初始 plan 只有“创建两个对象并填写”，不预列打开/新建/保存；JEV 先选菜单项、重观察后填值、再决定保存和第二次新增。断言第二个对象确实出现，LLM planner 只调用一次，动作来源是 JEV，而非把固定点击写进 controller。
- [x] 增加缺值不阻塞独立目标、>255 候选可展开、no_match 仍可换范围、同状态独立问题合批的测试。JEV mock 仅验证协议/控制流，不能拿它证明模型能完成任务。

```ts
expect(p.invoke).toHaveBeenCalledTimes(1);
expect(actionOrigins).toEqual(['jev', 'jev', 'jev', 'jev']);
expect(capturedRequests.every(r => Object.values(r.questions)
  .every(q => !q.criteria || Object.keys(q.criteria).length <= 255))).toBe(true);
expect(capturedRequests.some(r => JSON.stringify(r.state).includes('omittedCount'))).toBe(true);
```

- [x] 运行 `rtk npx vitest run tests/task-material.test.ts tests/jev-fill-controller.test.ts tests/jev-context.test.ts tests/jev-agent.test.ts`，记录失败。
- [x] 用 Zod 定义材料 schema；校验引用存在、依赖无环、用户要求有目标/缺口承接。controller 从可推进目标＋当前 affordance 构造候选，不枚举业务行为；目标选择、动作目标和备值绑定存在依赖时分阶段。对已明确且互不影响的候选批量问 JEV，再通过既有编译器派发。
- [x] 在既有 journal 记录 objectRef 与创建事务、owner、可观察特征的绑定证据；实例重建后按当前证据重绑定，不依赖行号。添加两个同名对象保存后重排的 fixture，在 JEV-S3 中途修改场景核对只改变第二个逻辑对象；独立应用 ID 仅供 oracle 使用。
- [x] 扩大范围以 coverage/cursor 继续；provider 上限前分题/分范围；始终保留无匹配/需要更多证据出口。输出非法或缺题通过已有响应校验进入局部异常，不能带着部分未经验证答案执行。
- [x] 重跑确定性测试，并在隔离浏览器经真实 AgentCore/SDK 用真实模型跑“菜单→打开编辑界面→填值→保存一个新对象”，记录 initial plan、全部 JEV input/output、每步应用状态和所有 LLM 调用。若仍无法自主推进，归因到候选漏失、题目质量、观察缺陷或模型错误，修正后再进入 JEV-S3；不得用 LLM 代跑掩盖失败。连续新增两个对象的 controller 回归在本阶段建立，真实完整链验收在 JEV-S4 移除旧签名 veto 后执行，不能为通过 JEV-S2 绕过派发守卫。

**出口：** 初始 plan 不预列所有操作，JEV 至少能完成一个动态多步闭环；这只是能力探查，不是生产收益结论。

### Task 4：JEV-S3 局部补充、合法重试与基于证据的完成

**Files:** 修改 `task-material.ts`、`jev-fill-controller.ts`、`jev-recovery-context.ts`、`agent.ts`、`workspace-journal.ts`、`semantic-action-progress.ts`；测试新增内容到 `tests/task-material.test.ts`、`tests/jev-recovery-context.test.ts`、`tests/jev-agent.test.ts`、`tests/workspace-journal.test.ts`。

**Interfaces:** `TaskPatch = { baseVersion: number; values: TaskValue[]; goals: TaskGoal[]; gaps: TaskGap[]; resolvedGapIds: string[] }`。values/goals/gaps 按稳定 ID upsert；撤销目标由 `retireGoals(materialVersion: number, goalIds: string[], userTurnId: string)` 写入既有 journal，只接受已记录且包含撤销意图的用户变更，保留旧证据，不删除目标冒充满足。`applyTaskPatch(material, patch)` 返回 `{kind:'applied', material, changedGoalIds}` 或 `{kind:'stale'}`；changedGoalIds 是值/目标变化的依赖闭包。进度仍存在 journal/controller。

- [x] 写以下失败测试，所需初始材料为版本 2、目标 g1/g2、值 v1/v2、缺口 gap2→g2：

```ts
expect(applyTaskPatch(material, {
  baseVersion: 1, values: [], goals: [], gaps: [], resolvedGapIds: [],
})).toEqual({ kind: 'stale' });
const patched = applyTaskPatch(material, {
  baseVersion: 2, values: [{ id: 'v2', revision: 2, value: '480', source: 'user' }],
  goals: [], gaps: [], resolvedGapIds: ['gap2'],
});
expect(patched).toMatchObject({ kind: 'applied', changedGoalIds: ['g2'] });
```

- [x] 控制器回归：等待 g2 前已完成 g1；用户回答后 g1 不重复执行；新 run 不继承 disabled；无关 DOM 抖动不重复启动恢复；派发超时但应用已生效先读回，不直接重试；原请求遗漏一个目标时不得 complete。
- [x] 运行 `rtk npx vitest run tests/task-material.test.ts tests/jev-recovery-context.test.ts tests/jev-agent.test.ts tests/workspace-journal.test.ts` 确认失败，再实现版本 patch、相关证据失效和局部回合。删除 sticky unresolved/per-session recoveryCount→disabled 路由；保留整体 deadline/abort 和稳定阻塞状态。
- [x] LLM 补充工具只返回所需材料或明确缺口；schema 格式修复与语义补充分别统计。对现有 `reason.max(80)` 造成的失败，在 `src/shared/agent-decision.ts`、`agent-decision-invoker.ts` 及对应测试中同步 prompt/schema，展示摘要在展示层截短，不让合法长解释阻断动作；不能因格式修复重新执行已派发动作。
- [x] 依相关页面事实判断完成；绑定值直接比较，语义结果用 JEV 针对 outcome 与对象的新观察判断并记录证据版本。完整信息、充分证据的测试不调用最终 LLM，冲突或覆盖疑点定向复核。使用独立预期列表验证遗漏、错对象和旧值不能报成功；JEV 返回 finish 但没有相应完成证据时测试必须拒绝完成。
- [x] 重跑以上测试及 `rtk npx vitest run tests/agent-decision.test.ts tests/agent-decision-invoker.test.ts tests/semantic-action-progress.test.ts`；真实浏览器追加“中途改第二个对象、保留第一个对象”探查。

**出口：** 一次补充后回 JEV；没有一条旧 blocker 永久占据会话，也没有无变化的无界模型循环。

### Task 5：JEV-S4 服务端动作判断与通用授权链

**Files:** 扩展 JEV-S1 创建的 `src/server/jev-action-gate.ts`、`tests/jev-action-gate.test.ts`；修改 `agent.ts`、`jev-fill-controller.ts`、`src/server/tool-gateway.ts`、`page-protocol.ts`、`runtime-protocol.ts`、`PageRuntime.ts`、`RuntimeClient.ts`；测试 `tests/protocol.test.ts`、`tests/runtime-protocol.test.ts`、`tests/tool-gateway.test.ts`、`tests/runtime-client.test.ts`、`tests/page-runtime.test.ts`、`tests/agent.test.ts`、`tests/jev-agent.test.ts`。

**Interfaces:** `JevActionGate.decide` 消费当前完整动作与目标/值/历史/授权上下文，返回设计第 7 节 verdict 与 evidenceId。证据复用需完整 action payload 和相关版本相等，不能拿选择 confidence 当授权。

协议新增 `page.authorization.prepare.request`，payload 为 `{ action: RuntimePageAction }`；结果沿用授权所需信息加 token，不派发页面动作。旧 authorized 路径继续处理最终执行；复用现有 SDK token 存储，不新增第二套浏览器 token 系统。

prepare 沿用 `page.execute.result` 的 `authorization_required` 回执形状。同步工具消息 union、Runtime command union、RuntimeClient 分派与 ClientToolGateway 的 `ToolCommand/resultType` 映射；prepare 和 execute.authorized 都应期待 execute.result，不能落入 batch.result 默认分支。协议协商不支持 prepare 的旧 SDK 必须提示升级或保留旧约束，不能跳过授权继续。

- [x] 写失败测试：同 target 不同 value 不复用；同名不同对象允许后续动作；未知执行结果返回补观察；宿主明确要求授权时不允许 execute；用户拒绝后零动作；批量里需要授权的动作不能偷跑。
- [x] 在 `PageRuntime` 测试 fixture 上增加 prepare 无副作用与一次性 token 测试：

```ts
const prepared = await runtime.prepareAuthorization(action);
expect(clickSpy).not.toHaveBeenCalled();
expect(prepared.status).toBe('authorization_required');
await runtime.executeAuthorized(action, prepared.authorization.authorizationId);
await runtime.executeAuthorized(action, prepared.authorization.authorizationId);
expect(clickSpy).toHaveBeenCalledTimes(1);
```

- [x] 新增 `tests/jev-action-gate.test.ts` 中的候选选择＋完整 gate 证据复用测试：真实 evaluator 只调用一次；缺少 gate 维度时允许第二次，不虚报复用。增加 key 未配置的 Agent/Scripted 测试，不能在共享初始化处失败。
- [x] 运行本阶段全部 Vitest 文件记录失败，再实现 server 语义判断、通用 prepare、用户授权绑定和所有派发路径覆盖。机械拒绝不浪费 JEV 请求；语义 retry 不由动作签名决定。LLM/JEV provider 故障以明确原因局部处理。
- [x] **最后**移除 SDK 基于名称、角色语义和 submit 类型的业务风险推断。保留宿主显式约束、文件选择/可信激活限制；测试同样文案但语义不同的元素，防止规则换名搬到 server 字符串匹配。
- [x] 重跑测试，并运行 `rtk npx playwright test tests/e2e/page-runtime.spec.ts tests/e2e/anchored-user-question.spec.ts` 检查授权交互不退化。沿用仍有效用户同意重新准备 token 的路径必须证明动作/影响等价，否则重新确认。
- [x] 通过真实 AgentCore/SDK 运行 JEV-S2 的“连续新增两个对象”真实模型场景，核对同名新增/保存不被旧签名 veto 拦截，未知结果不会二次产生对象，全部授权派发仍经完整链。这是集成出口，controller mock 通过不能替代。正式交叉顺序配对两组均 3/3 正确；JEV 端 12 个动作、13 次 JEV 请求，全部派发关联完整。报告 ID `jev-browser-c317d440-2277-465c-a641-3c28cb639e2b`。

**出口：** SDK 无业务授权分类，智能路径有语义判断，三种模式没有隐式的 JEV 强依赖；没有未经授权的派发空窗。

### Task 6：JEV-S5 可解释观测与文档切换恢复

**Files:** 修改 `model-observer.ts`、`session-coordinator.ts`、`RuntimeClient.ts`、`agent.ts`；测试 `tests/model-observer.test.ts`、`tests/session-coordinator.test.ts`、`tests/runtime-client.test.ts`、`tests/e2e/runtime-multi-page.spec.ts`、`tests/e2e/jev-observation.spec.ts`。

**Interfaces:** 继续使用 `ModelObserver` 与当前 workspace checkpoint；增加 goal/value/task revision、request/decision/evidence ID、projection coverage 等必要字段。跨文档只恢复目标材料和可复核历史，旧 target/token 不恢复。

- [x] 写失败测试：同 request start/completed 只一个 generation；字段齐全且脱敏；复用零新增 usage；一次 action 仅一个 execution span；冷启动和重连接时没有旧授权或旧 scope。

```ts
expect(generations.filter(g => g.requestId === requestId)).toHaveLength(1);
expect(generations[0]).toMatchObject({ input: expect.anything(), output: expect.anything() });
expect(JSON.stringify(exported)).not.toContain(secretSentinel);
expect(resumedActions.every(a => a.target.documentId === newDocumentId)).toBe(true);
```

- [x] 运行 `rtk npx vitest run tests/model-observer.test.ts tests/session-coordinator.test.ts tests/runtime-client.test.ts`，确认失败后实现关联更新、摘要、费用 unknown 和 checkpoint 重绑定。server 能区分用户等待、transport 等待、provider 故障和语义阻塞。
- [x] 加入 SPA 与完整 reload 两类浏览器测试。测试页面由可信 harness 重新加载 SDK 验证续跑协议；另测缺少注入时明确等待，不伪造自动跨站注入能力。运行 `rtk npx playwright test tests/e2e/runtime-multi-page.spec.ts tests/e2e/jev-observation.spec.ts`。
- [x] 在允许的隔离 trace 上启用 Langfuse，上传后用 API 读回对应 observation，核对一个请求一个 generation、真实 input/output、耗时/usage、执行关联和摘要；只有本地 exporter 测试通过不得宣称 Langfuse 已修复。

**出口：** 人可以从一次 run 看清谁决定、谁执行、哪里卡住、补充后是否回 JEV；跨文档续跑能力与注入前提明确。

### Task 7：JEV-S6 四组对照、真实页面验收与推广

**Files:** 修改 `scripts/benchmark-jev-browser.ts`、`tests/fixtures/jev-autonomy-scenarios.ts`；在基准脚本中实现仅用于消融的 plan-deterministic 路径；修改 `tests/benchmark/jev-autonomy-metrics.test.ts`。结果写到 JEV-S0 证据目录，更新 `testing/TCO.md` 与新设计状态。

**Interfaces:** 在现有 CLI 上新增 `--suite autonomy --arm shared-agent|plan-deterministic|plan-jev --repeats N --out PATH`。旧 `--live/--dry-run/--langfuse` 含义保留；冻结 A 使用冻结源码旧入口，不能让 `--arm` 偷换旧代码。确定性路径复用相同材料和编译器，仅运行已有明确绑定，无法判断分支时返回 unsupported。

- [x] 写指标/runner 失败测试：相同初始状态，每组重置；C/D 使用相同初始材料；失败和 unsupported 留在结果；用户等待时长独列；人工修正不能算自动成功；未配置费用返回 unknown。加入 case ID、seed、代码/SDK/model 版本与材料 hash。加入“D 在 1s 快速失败，B 在 10s 正确完成”的反例，收益判定不得通过；无双方均正确配对时耗时降幅不可比较，零成功时每次正确完成费用不可计算。
- [x] 实现随机顺序或交叉顺序的配对执行，避免缓存/网络时序总偏向一组；独立 oracle 从应用状态校验对象和值、校验信息和授权副作用计数。补充同义改写、标签重排、同名干扰和不同组件实现，分训练/调试集与保留集。
- [x] 汇总按设计第 11 节固定分母：全部尝试完成率与耗时分布、双方均正确的配对耗时/调用及其覆盖率、全部尝试费用除正确完成数；C unsupported 与 D 成功只计能力差异。不要从速度表悄悄排除模型慢或需要用户补充的失败案例。
- [x] 运行 `rtk npx vitest run tests/benchmark/jev-autonomy-metrics.test.ts`，通过后跑三组新 CLI 的 dry-run；再跑真实模型。如：

```bash
rtk node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --repeats 3 --out /tmp/jev-autonomy-plan-jev.json
```

- [x] 先至少 12 类场景×3 次，各组同任务配对；按设计第 11 节判断是否值得扩大。接着扩大代表性任务而不是仅重复最简单任务，保留每个失败轨迹。报告 B/D 端到端收益和 C/D 动态能力差异；成本统计包含所有 LLM 补值/格式修复/复核、JEV 重试和重复输入。B/D 为 28/36 对 34/36；C/D 共享初始 TaskMaterial，C 为 13/36、D 为 36/36，费用保持 unknown。
- [x] 完成 `rtk npm run verify`。全量检查失败要定位是否本轮引入，不修改无关测试求绿；真实模型/外部 UAT 结果与确定性测试结果分开报告。
- [ ] 真实 Maycur UAT 覆盖法人选择、两个同名保存、新建菜单、异步/级联、日期、缺值补充和中途修改，记录环境身份与版本；外部业务结果由页面/业务记录独立确认。fixture 通过不能替代这一条。避免创建真实不可逆业务副作用，使用测试数据和用户已授权范围。
- [ ] 报告单列项目里程碑贡献：Web 与 App/H5 主表/顺序 Modal 证据分别列出，缺少的平台明确未覆盖，不能据 Web 结果关闭 M3；若要贡献 M4，另测同信息人工基线与 AI 辅助保存草稿的总人工时间，含确认、接管和返工，不能用模型 20% 降幅替代人工时间 30% 目标。该业务测量未执行时只报告 JEV 专项收益。
- [x] 按设计门槛给出推广/继续试验结论。旧模式开关保留，新增策略仅在 JEV 模式切入；需要灰度时复用现有 run options 的一个策略版本设置并冻结到 run，不叠加多层 feature flags。回滚到旧策略或显式选择 Agent，不能静默永久 LLM 接管。

**出口：** 不是“代码写完”，而是知道 JEV 在哪些动态任务上正确、更快、更省，哪些仍不达标。未满足指标保留试验状态并指向具体证据，不编造整体达标。

## 本版交接与不包含项

- 旧 gate 计划改为历史，不按它先建全局 gate 再继续堆补丁。
- 用户确认框快捷选项/焦点为后续 UI 专项，本轮只做不退化回归；真实环境若阻断验收则记录为阻塞，不能绕过后称完整成功。
- 任意第三方站点自动跨文档注入为独立浏览器能力；本版交付重连接续跑并验证前提，不凭空承诺 SDK 自动存活。
- 实施过程每阶段更新任务复选框和证据。当前 JEV-S0～JEV-S5 的机制与自动回归已完成；JEV-S6 已完成 12 类场景×3 次的 B/D、C/D 交叉配对、shared-agent 执行关联和 JEV 费用补证。内部主模型单价、真实 Maycur Web/App/H5 验收与 M4 人工时间仍待补齐，因此专项推广结论保持 No-Go。
