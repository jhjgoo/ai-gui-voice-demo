# Agent/JEV 共用反应式执行架构评估

> 调研日期：2026-09-21
> 范围：当前仓库 Agent/JEV/Runtime 源码、`jev-browser` 与 `jev-ultrafast` 的固定版本源码、TypeSafe 官方架构文档。本文只做架构判断与可测方案，不改运行代码，也不把开源项目的作者性能数据当作本项目收益。

## 结论

**可以复用，而且适配度高。** 适合共用的不是 JEV 模型、置信度阈值或当前 `JevFillController` 的限制，而是下面这条反应式执行主干：

```text
observe → build action space → decide → compile → execute → settle/readback → observe again
```

当前系统已经拥有这条主干所需的大部分可靠基础：Runtime 负责可操作元素、临时句柄、freshness、affordance、授权、settle、already-satisfied 和执行后观察；Server 负责批次边界、语义回读、防重、日志与会话。主要问题是这些能力集中在 `AgentCore.runLangChain()` 的大闭包里，而 JEV 通过 `beforeInvoke` 插在主模型前面，Agent 和 JEV 又各自构造一套页面投影与候选语义。结果是执行保护共用了一部分，决策循环和上下文仍然分叉。

推荐升级为：**保留现有 Runtime 和 AgentCore，在 AgentCore/Server 内会聚成一个反应式决策与执行编排内核；Agent 与 JEV 只作为两个决策策略适配器。** Agent 模式仍由主模型理解任务、选择工具和动作、生成文本、处理复杂恢复及跨页面规划；JEV 模式用 JEV 做闭集选择，并把确实无法处理的局部障碍交给 Agent 策略。SDK 仍只观察页面事实、校验并执行 AgentCore 已请求的通用页面动作、等待页面稳定并返回结果。两种模式共享动作空间构建、编译、执行结果解释、授权守卫和事件语义；主模型/JEV 的 provider、置信度与恢复调用预算继续由各自策略持有。

这项升级有望同时提高 Agent 模式的效率和准确度，条件是同时引入三项机制：

1. 把全页可操作元素变成代码拥有、按操作和结构分层的动作空间，Agent 每轮只看相关视图；
2. 多字段任务由 AgentPolicy 先准备事实、依赖和具体动作意图；AgentCore 只可连续执行已由策略选定且仍能按稳定 identity 精确重绑定的动作，避免每个原子动作都再次调用主模型；
3. 每次执行后由 Runtime 回读并决定继续、重拍、换层或恢复，主模型不再承担 freshness 和机械重试判断。

只把 `jev-browser` 的元素分组复制到 Agent prompt，可以减少输入，但很难显著减少主模型回合；只把 JEV 控制器直接塞进 Agent 模式，则会损失 Agent 的生成、跨范围推理和恢复能力。这两种都不是推荐方向。

## 一、当前真实调用链

### 1. Server 端

```text
AgentCore.run
  └─ runWith
      └─ runLangChain
          ├─ 首次 page.observe.request
          ├─ 创建页面工具、编译器、观测和 JEV 控制器
          └─ runContextBoundAgentLoop
              ├─ JEV 模式：beforeInvoke → JevFillController.next
              │   ├─ 返回 action/wait → 跳过主模型
              │   └─ fallback → project + main model
              └─ Agent 模式：projectContext → main model → AgentDecisionInvoker
                  └─ compileActionPlan → execute_page_action(s)
                      └─ AgentCore.request → ClientToolGateway
```

- `AgentCore.run()` 创建统一的 `ModelObserver`，最后写入 session outcome；`runWith()` 统一处理 ready/failed 终态。[`src/server/agent.ts:958`](../../src/server/agent.ts#L958)
- `runLangChain()` 在首次运行时主动观察页面，并在同一个方法中定义 wait、单动作、批动作、finish、ask_user、编译、JEV 路由、主模型调用、恢复范围和 trace。[`src/server/agent.ts:1226`](../../src/server/agent.ts#L1226)
- `runContextBoundAgentLoop()` 本身很薄：每轮先尝试 `beforeInvoke`，没有快速决策才投影完整上下文并调用主模型；执行返回的 tool calls 后进入下一轮。[`src/server/context-bound-agent-loop.ts:32`](../../src/server/context-bound-agent-loop.ts#L32)
- 普通 Agent 的上下文由 `projectContext()` 组合任务、checkpoint、近期 transaction、baseline 和当前 browserState；如果超预算，它只减少历史，当前 browserState 不做结构化缩减，历史降为零后仍可能返回 `withinBudget=false`。[`src/server/context-projector.ts:34`](../../src/server/context-projector.ts#L34)
- 当前 Agent browserState 会发送所有具有 click/input/select/scroll/pressKey 能力的元素、部分内容、choices 和 control 信息；没有层级动作空间。[`src/server/model-projection.ts:39`](../../src/server/model-projection.ts#L39)
- 结构化 Agent 决策允许最多 12 个动作；目标仍是字符串别名，之后再由 Server 解析成当前句柄。[`src/shared/agent-decision.ts:28`](../../src/shared/agent-decision.ts#L28)
- `compileActionPlan()` 只把不重复目标上的原生 input 和原生 select 组成安全前缀；click、动态 select 和结构变化处切断，方向是正确的。[`src/server/action-batch-policy.ts:76`](../../src/server/action-batch-policy.ts#L76)

### 2. Server 到浏览器 Runtime

```text
AgentCore.request
  → ClientToolGateway.request / drain
  → ExecutionChannel.sendTool
  → RuntimeClient
  → PageRuntime.observe / execute / executeBatch
  → ToolResult 回 Server
  → registerObservation + journal + semantic readback
```

- `AgentCore.request()` 是观察和执行的统一 Server 边界。它记录 action/result/observation，更新最新页面，处理 uncertain、blocked、authorization_required、unsupported，并记录批次实际执行量。[`src/server/agent.ts:1035`](../../src/server/agent.ts#L1035)
- `ClientToolGateway` 给请求分配 requestId，按 session 排队并等待匹配的结果；`ExecutionChannel` 只向当前 session/page 的连接发送请求。[`src/server/tool-gateway.ts:60`](../../src/server/tool-gateway.ts#L60) [`src/server/execution-channel.ts:81`](../../src/server/execution-channel.ts#L81)
- `DomObservation.observe()` 已经只收集可达且具有 affordance 的元素，并保留 form/fieldset/row/dialog 等结构节点；它不是把原始 DOM 整棵送给模型。[`src/web/sdk-runtime/DomObservation.ts:72`](../../src/web/sdk-runtime/DomObservation.ts#L72)
- `PageRuntime.observe()` 每轮生成 observation/pageRevision/临时句柄，同时保留 instance identity、父子关系、control、option owner、授权和 affordance。[`src/web/sdk-runtime/PageRuntime.ts:418`](../../src/web/sdk-runtime/PageRuntime.ts#L418)
- `PageRuntime.executeCore()` 在派发前检查句柄是否仍当前、页面边界、动作能力和授权；跳过已满足动作；派发后等待 settle、重新观察并验证 expected effect。[`src/web/sdk-runtime/PageRuntime.ts:536`](../../src/web/sdk-runtime/PageRuntime.ts#L536)
- 批动作逐项执行、首次失败即停，并在批次末统一观察一次；这已经是可复用的低往返执行器。[`src/web/sdk-runtime/PageRuntime.ts:521`](../../src/web/sdk-runtime/PageRuntime.ts#L521)
- Server 还会比较前后投影、计算 semantic intent/progress，并对 input/select 做精确值回读；进展与正确性已经被区分。[`src/server/semantic-action-progress.ts:28`](../../src/server/semantic-action-progress.ts#L28) [`src/server/agent.ts:1411`](../../src/server/agent.ts#L1411)

### 3. 当前 JEV 接入的位置

JEV 不是独立 Runtime。它在 `runContextBoundAgentLoop.beforeInvoke` 中先尝试 `JevFillController.next()`：返回动作时复用 Agent 的 `compileActions` 和页面工具；返回 fallback 时才走主模型。[`src/server/agent.ts:1788`](../../src/server/agent.ts#L1788)

这证明执行层天然可共用，也暴露了当前接法的结构问题：

- JEV 是“主模型前的旁路钩子”，而不是与 Agent 对等的策略；
- `runLangChain()` 同时拥有策略选择、工具实现、执行保护、恢复、统计和 trace，修改一类策略容易影响全部行为；
- Agent 使用 `projectPageObservation()`/`modelAliasesFor()`，JEV 使用 `buildJevContext()`/`jevIdentity()`/`projectJevElements()`，同一 observation 被解释两次；
- JEV 的 180 候选、128 KiB、单层 scope、`.8/.2` 阈值和 recovery budget 都在控制器内，难以区分“模型硬约束”“页面投影策略”和“产品安全策略”。[`src/server/jev-context.ts:29`](../../src/server/jev-context.ts#L29) [`src/server/jev-fill-controller.ts:280`](../../src/server/jev-fill-controller.ts#L280)

## 二、开源架构中真正值得共用的部分

`jev-browser` 和 `jev-ultrafast` 的共同点不是某个候选上限，而是**代码保有控制流与副作用，模型只选择代码列出的动作**：

- `jev-browser` 小页面发送精选元素表；大页面先把每 30 个元素压成组摘要，再按概率质量保留最多 4 组，最后在入选组内选具体元素。它每轮重拍页面、附短历史和 diff，上层代码负责停机、重复检测与风险门。[大页面两阶段选择](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L184-L223) [执行循环与停机](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L362-L456)
- `jev-ultrafast` 把页面展开成动作表，为 CLICK、TYPE_TEXT、SELECT 建立各自合法的 target 集合；JEV 同一请求同时回答 operation 和各 operation 的 target，执行器只消费已选 operation 对应的 target。执行前重新检查节点语义、几何和遮挡。[动作空间与多头选择](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py) [执行 freshness](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/browser.py)
- TypeSafe 官方建议把业务控制流留在代码中，只把窄而明确的判断交给 System One，并明确指出大量无关状态会降低准确率。[How to build with System One](https://docs.typesafe.ai/concepts/how-to-build-with-system-one) [Jev 1.13 大状态说明](https://docs.typesafe.ai/model-jaggedness/jev-1.13#large-state-full-of-irrelevant-detail)

这些原则也适用于主模型 Agent。主模型更擅长生成、规划和处理开放问题，但没有必要让它每轮重新理解整页、发明 target、判断句柄 freshness 或比较机械回读。

## 三、共用边界判断

### 与既定 AgentCore / SDK 分工的一致性

这套方案成立的前提是“共用内核”位于 **AgentCore/Server**，而不是下沉到 SDK。`PageActionIndex` 是 AgentCore 根据 SDK observation 派生的决策上下文；`DecisionPolicy`、`PreparedTask`、scope 选择、候选排序、工具调用、恢复与完成判断都属于 AgentCore。SDK Core 只提供业务无关的页面事实和原子执行能力：observe、handle/freshness/affordance/authorization 校验、执行已请求动作、settle 与通用 effect evidence。

```text
AgentCore / Server
  task reasoning + plan / continuation
  PageActionIndex + AgentPolicy | JevPolicy
  target/action selection + tool invocation + recovery
  compileActionPlan
                 │ concrete PageAction / tool request
                 ▼
SDK Core
  observe generic DOM facts
  validate freshness / affordance / authorization
  execute requested generic action
  settle + return generic effect evidence
                 │ PageObservation / PageActionResult
                 ▼
AgentCore / Server readback + next decision
```

`PageRuntime` 的 already-satisfied 和 expected-effect 检查不越界：它们只验证一个已经由 AgentCore 选择的具体动作是否需要执行、执行后是否达到通用后置条件，不决定用户要填什么或应该操作哪个业务字段。`PageAdapter` 也只能把一个具体动作翻译为平台组件所需的通用原子操作，不能选择业务目标、值或任务步骤。

| 层 | Agent/JEV 是否共用 | 结论 |
| --- | --- | --- |
| DOM/页面观察 | 完全共用 | 继续使用现有 `DomObservation` 与 `PageRuntime.observe`；不要引入另一套 Playwright/AX runtime |
| 完整动作索引 | 完全共用 | 由 AgentCore/Server 从完整 observation 构建；保留所有句柄、identity、scope、owner、affordance 和安全信息，不下沉到 SDK |
| 策略可见投影 | 共用基础、分别投影 | Agent 可看更多页面语义并按需扩展；JEV 只看闭集 choice 与必要节点 |
| 任务事实/值槽 | 表单任务可共用 | 把当前 `fillPlan` 抽成 AgentPolicy 可选输出的 `PreparedTask`；不传给 SDK，不演变为通用表单 DSL |
| 决策模型 | 不共用实现 | AgentPolicy 调主模型；JevPolicy 调 JEV；两者返回同一个受限决策协议 |
| 动作编译与批次 | 完全共用 | 位于 AgentCore/Server，继续使用/增强 `compileActionPlan`，不让策略直接调用 DOM |
| 执行、settle、freshness、授权 | 完全共用 | 位于 SDK Runtime；现有 Runtime 仍是通用页面执行的权威边界 |
| readback、防重、no-progress | 完全共用状态机 | 位于 AgentCore/Server，从 `runLangChain` 闭包中抽出，不属于某个模型 |
| 恢复内容 | 共用路由，策略不同 | JEV 可 handoff；Agent 可 inspect/ask_user/replan；不共用 JEV 的阈值与次数 |
| 最终完成判断 | 共用硬守卫，保留高层复核 | required/readback/授权由代码；业务目标完整性由 Agent 或业务 oracle 核对 |

### 不能直接共用的 JEV 限制

以下逻辑不应成为 Agent 模式的共同约束：

1. `JEV_MAX_CANDIDATES=180`、`JEV_MAX_BYTES=128 KiB` 是当前 JEV 投影策略，不是 Runtime 安全边界；
2. `top >= .8 且 margin >= .2` 只适用于具有概率分布的 JEV 选择，普通 Agent 输出没有同等可校准概率；
3. 一次只选一个 scope 会伤害跨区域、多段表单任务；Agent 应能按 operation 维护多个 scope，JEV 也应使用 top-K/逐 operation narrowing；
4. 当前 `fillPlan` 只覆盖 fill/choose/open/add-row/commit-row，不能替代 Agent 的通用页面规划、文本生成、ask_user 和跨页恢复；
5. JEV 的 planner/recovery 次数预算不能直接限制 Agent。共同内核应只拥有动作重放、安全、总时长和 no-progress 预算。

## 四、推荐架构：一个执行内核，两个策略适配器

```text
AgentCore / SessionCoordinator                 SDK Core
              │                                   │
              ▼                                   │
     ReactiveExecutionLoop                        │
     ├─ ObservationState      ◄── observation ────┤
     ├─ PageActionIndex       ← AgentCore 持有     │
     ├─ PreparedTask?         ← AgentPolicy 可选   │
     ├─ DecisionPolicy                            │
     │   ├─ AgentPolicy      ← 主模型              │
     │   └─ JevPolicy        ← JEV 闭集选择         │
     ├─ DecisionCompiler      ← 目标解析、批次边界 │
     ├─ Tool invocation ───── concrete action ───► PageRuntime
     └─ OutcomeGuard          ◄── result/evidence ─┤
```

### 1. `PageActionIndex`：共用完整索引，不共用同一份裁剪结果

从当前 observation 一次构建由 AgentCore/Server 持有的完整索引：

```ts
type PageActionIndex = {
  revision: string
  scopes: ScopeNode[]
  targets: TargetNode[]
  actions: ActionCandidate[]
  resolve(actionId: string): RuntimePageAction
  project(request: ProjectionRequest): PolicyView
}
```

关键约束：

- 完整索引保留在 AgentCore/Server，模型只看 projection；所有 freshness、identity、唯一性和授权检查仍针对完整 observation；
- action candidate 绑定 operation + target，不让模型把 input 动作用到 click-only 控件；
- select option、combobox owner、row/section ancestry、requiresAuthorization 和 unsupported boundary 都在索引中；
- action id 只在当前 revision 有效，执行时再解析为真实 handle；
- PreparedTask 的值使用 `valueRef`，动作空间和 JEV projection 不需要重复发送真实值；AgentCore 从本地事实表解析成具体 PageAction 后才交给 SDK。

AgentPolicy 和 JevPolicy 从同一索引拿不同视图：

- Agent 视图包含目标相关 scope、可执行动作、必要页面文字、近期 delta，并允许返回 `inspect_scope` 获取更广视图；
- JEV 视图只包含当前 operation 的合法候选和短结构节点；大页面先选 scope，再选 action；
- 代码 continuation 只能重放或续跑**已经由当前策略明确选择**的动作：按稳定 identity 精确重绑定、跳过 already-satisfied，或执行已批准的安全批次。它不得根据 label、placeholder、业务词或“唯一候选”自行推断新的字段和值；出现新的语义选择必须重新调用 AgentPolicy 或 JevPolicy。

这避免把 Agent 降成 JEV 的最小能力集合，也避免两套 identity/projection 漂移。

### 2. `DecisionPolicy`：用真正的策略缝替换 `beforeInvoke`

当前 `beforeInvoke ?? model.invoke(project())` 只能表达“快速返回 tool_calls 或落回主模型”，无法表达策略来源、局部扩展、handoff、预算和统一 trace。建议把薄循环改成一个 `decide(frame)` 缝；第一阶段仍可把返回值适配为现有 tool call，避免同时重写工具层。

```ts
type PolicyDecision =
  | { kind: 'actions'; actions: AgentActionEntry[]; provenance: DecisionProvenance }
  | { kind: 'wait_page'; provenance: DecisionProvenance }
  | { kind: 'inspect_scope'; scopeIds: string[]; provenance: DecisionProvenance }
  | { kind: 'ask_user'; question: RuntimeUserQuestion; provenance: DecisionProvenance }
  | { kind: 'finish'; outcome: 'ready_for_submit' | 'waiting_user'; message: string; provenance: DecisionProvenance }
  | { kind: 'handoff'; reasonCode: string; recoveryScope?: string[]; provenance: DecisionProvenance }

interface DecisionPolicy {
  decide(frame: PolicyFrame): Promise<PolicyDecision>
}
```

`PolicyFrame` 只包含 task/preparedTask、当前 observation revision、policy view、最近有用的 journal/readback、预算和 abort signal，不暴露整个 `RunContext`。这是一个真实的双实现边界：AgentPolicy 与 JevPolicy 都使用它。

### 3. `ReactiveExecutionLoop`：提升现有薄循环，不新建第二套框架

它只负责：

1. 使用最新 observation 构建/更新 action index；
2. 本地检查 loading、already-satisfied，以及已选动作能否按稳定 identity 重绑定并安全成组；不得在此产生新的业务目标；
3. 需要判断时调用当前 policy；
4. 编译动作并通过现有页面工具执行；
5. 消费 ToolResult 自带的新 observation，不额外重拍；
6. 统一更新 readback、no-progress、budget 和 provenance；
7. JEV handoff 时调用 AgentPolicy，局部恢复完成后把控制权交还 JEV；
8. 只有代码硬守卫和业务复核都通过才 finish。

实现上应深化现有 `runContextBoundAgentLoop` 与 `AgentCore.request`，而不是新增一个 `JevRuntime` 或复制 `runLangChain`。现有 Gateway、Channel、Runtime、协议和 UI 模式选择保持不变。

### 4. Agent 模式如何获得实际收益

Agent 模式不使用 JEV，但复用同一内核：

1. 首轮主模型在原本的首次决策中一并输出 `PreparedTask`：用户事实、值槽、operation、依赖和完成条件，默认不为准备计划额外增加一次模型调用；单步或非表单任务可以直接走现有 AgentDecision；
2. AgentPolicy 先选择字段、值和动作；代码只跳过已满足动作，或连续执行该决策中已选定、仍能精确重绑定且相互独立的原生动作；
3. 动态下拉、同名字段、跨 scope 或新页面语义才调用 AgentPolicy，输入是相关 action space 和 delta，不再是整页加完整历史；
4. AgentPolicy 仍可生成新文本、ask_user、改变高层计划、检查多个 scope 和处理通用网页任务；
5. 执行后由统一 readback 决定下一步，主模型无需重复判断“动作是否真的写入”。

效率收益主要来自**减少主模型调用数和每次输入大小**，不是把 Agent 模型换成更小模型。准确度收益主要来自**闭合合法动作、最新 revision、结构 scope 和独立回读**，不是增加 prompt 规则。

### 5. 大页面处理应比当前两种开源实现更适合表单

不建议照搬 `jev-ultrafast` 的“前 250 个动作硬截断”，也不建议只按 DOM 连续顺序分 30 个元素。推荐利用本项目已经提取的 form/dialog/group/row/owner 关系构建层级：

1. SDK 只报告 form/dialog/group/row/owner/ARIA 等通用结构事实，不判断哪个 scope 与业务任务相关；
2. AgentCore 先按这些真实结构节点组织 scope，并由当前 policy 选择与任务相关的范围；
3. 每个 PreparedTask operation 独立维护候选 scope，跨区任务可以同时保留多个 scope；
4. scope 过大时继续按 group/row/tabpanel 等通用结构递归分层；
5. JEV 使用概率累计或 top-K beam，Agent 使用 goal-conditioned scope 选择并保留 `inspect_scope`；
6. 第二阶段按 operation 类型生成合法 action candidates；
7. 任一层都记录 omitted/covered 数量，未覆盖不能被误解为不存在。

`jev-browser` 的两阶段路由证明“先摘要、后目标”可行；本项目更丰富的父子、owner、rowContext 和 instanceId 允许比连续切片更稳的分层。

### 6. 禁止业务硬编码和 badcase 定向修复

允许进入共用层的只能是可跨站点解释的通用契约：action type、ARIA role、affordance、identity、revision、包含/owner 关系、可见/禁用/授权状态、精确值读回、安全批次边界以及时间/动作预算。JEV provider 的 Choice 数量和字节约束只能留在 JevPolicy projection 内，不能变成 Agent 或 SDK 的限制。

以下内容禁止作为代码常量、选择条件或分支进入 AgentCore 共用内核或 SDK Core：Maycur URL/path、业务字段名或中文标签、`fieldCode`/`FormSession`、已知页面 CSS selector/组件类名、trace/session ID，以及按“某弹窗、某表单数量、某失败样本”触发的特殊 fallback。SDK 从当前页面动态观察到的 label/ARIA 文本仍可作为普通页面事实交给 policy，不能被共用代码解释成固定业务规则。需要平台组件适配时，只能放在显式 `PageAdapter` 层，并满足“接收具体动作、返回通用原子操作”的单向职责。

修复 badcase 时必须改通用不变量，例如 scope containment、候选完整性、action/affordance 兼容、identity freshness 或 effect evidence，并至少用标签改名、节点重排、无关元素增删、URL 变化和反例页面验证规则没有记住原 case。任何只能由原 trace、原文案或原 DOM 位置触发的修复都不允许合入。

当前源码静态抽查没有在 `jev-context.ts` / `jev-fill-controller.ts` 发现费用、部门、法人等业务字段常量或给定 trace ID；但现实现仍有固定 180/128 KiB 限额、单 form/dialog 假设和 `SCOPE_*` fallback。这些是通用但脆弱的启发式，不是业务 hardcode，也不能直接晋升为共享架构规则。仓库里的 Maycur 命名和 `FormSession` 属于现有 Demo/scripted/UI 路径；实施时必须用依赖与调用链测试证明 Agent/JEV 共用路径没有引用它们，不能仅凭目录名称宣称 SDK Core 已完全纯化。

## 五、备选方案

### 方案 A：共享反应式内核 + 两个策略适配器（推荐）

优点：一次解决投影漂移、主模型重复回合、JEV 旁路化和统一观测；Agent 保留全部能力；现有 Runtime 复用最大。代价：需要拆解 `runLangChain()` 的职责，迁移必须分阶段。

### 方案 B：只共享 ActionIndex/Projection，不改循环

Agent 和 JEV 都从同一动作索引投影，但继续保留 `beforeInvoke + model.invoke`。改动较小，可先验证上下文缩减和大页面命中率；但 Agent 仍每轮调用主模型，JEV fallback/reentry、预算和 trace 仍分散，速度收益有限。适合作为 A 的第一阶段，不适合作为终态。

### 方案 C：复制 `jev-browser`，另建统一 Autonomous Browser Engine

不推荐。它会复制现有 Runtime 的观察、句柄、授权、settle、批执行和回读，形成第二套协议与安全边界。开源项目的 Playwright 执行器也没有本项目现有的授权和语义回读强度。

## 六、分阶段落地建议

### 阶段 0：建立 Agent 基线

用同一任务集记录成功率、主模型调用数与 tokens、页面观察耗时、执行耗时、整单 P50/P95、无效动作、回退和误填。当前 `p0-browser-benchmark` 主要测 Runtime 观察/执行延迟，不能回答 Agent 决策架构是否变快；需要端到端 policy benchmark。[`tests/benchmark/p0-browser-benchmark.ts:286`](../../tests/benchmark/p0-browser-benchmark.ts#L286)

### 阶段 1：抽 `PageActionIndex`，双投影并行校验

- 不改变执行路径；
- 同一 observation 同时生成旧 Agent/JEV 投影与新 index；
- 检查 candidate coverage、action compatibility、scope completeness、id resolve 和字节数；
- 新旧差异写 trace，不用于派发。

### 阶段 2：统一策略缝与 provenance

- 将 `beforeInvoke` 和主模型路径包装成 `JevPolicy`/`AgentPolicy`；
- `runContextBoundAgentLoop` 只调用 `policy.decide(frame)`；
- 仍把 PolicyDecision 适配为现有 tool call，保留页面工具、compiler 和 Runtime；
- trace 每轮固定记录 `policy/source/origin/actionSpaceRevision/candidateCount/scopeCount/inputBytes/decision/compile/result/readback/handoff`。

### 阶段 3：Agent 模式启用 compact action space

- 先只替换 browserState，保留当前主模型决策行为；
- scope 信息不足时允许内部 `inspect_scope`，不额外触发浏览器观察；
- 以成功率不降为门槛，再启用 PreparedTask。

### 阶段 4：PreparedTask + 已选动作 continuation + 分组执行

- 仅对表单型、多字段任务启用；
- AgentPolicy 产出字段/值绑定；本地代码只续跑已选动作并按稳定 identity 重绑定；
- 原生独立输入/下拉使用当前批次编译器；
- 打开弹层、联动字段、结构变化仍逐步观察；
- 新业务事实、歧义、无进展、跨页任务交给 AgentPolicy。

### 阶段 5：JEV 使用同一层级动作空间

- 移除固定 180 候选即全局 fallback 的行为；
- 使用结构层级 + operation-specific Choice；
- JEV 保留自己的概率阈值和 provider budget；
- handoff 只携带局部 obstacle，不把整单交给主模型；
- 最终复核按风险和已有业务 oracle决定，避免每单固定再调用一次主模型。

## 七、可测收益假设与 Go/No-Go

下面是实施前的验收假设，不是已经取得的结果。必须用相同任务、相同 Runtime、相同完成 oracle 做 A/B 消融：

| 指标 | 目标 | 原因 |
| --- | --- | --- |
| Agent 每笔成功任务主模型决策调用数 | 相对基线下降至少 30% | 证明 PreparedTask/本地执行真正省掉回合 |
| Agent 每笔成功任务输入 tokens | 相对基线下降至少 25% | 证明分层 action space 与 delta 有效 |
| Agent 端到端 P50 | 相对基线下降至少 20% | 证明架构收益没有被额外观察和规划抵消 |
| Agent 端到端 P95 | 不劣化超过 5% | 防止大页分层和恢复产生长尾 |
| 业务完成率 | 暂定总体不劣化超过 1 个百分点；真实基线后冻结非劣界限和样本量，大页/动态控件不低于基线 | 速度不能用漏字段换取 |
| 错字段、错值、非目标行变更 | 不高于基线，且任何高风险误执行为 0 | 核验结构 identity 和权限边界 |
| 无效 target/action、stale 派发 | 相对基线下降至少 50% | 验证闭合动作空间的准确度收益 |
| false ready_for_submit | 0 | readback/required/业务 oracle 必须守住终态 |
| Agent 模式 JEV 调用数 | 0 | 保证模式语义清晰，Agent 提升来自共用架构而非暗中切 JEV |

最小消融矩阵：

1. 当前 Agent 基线；
2. Agent + 共享 ActionIndex/compact view；
3. 2 + PreparedTask/已选动作 continuation；
4. 3 + 安全字段组；
5. 同一内核 + JevPolicy。

任务集必须至少覆盖：简单独立字段、联动下拉、搜索候选、多 form/dialog、大于 255 候选、重复行与行重排、同名字段、异步 loading、页面局部 remount、授权按钮、缺失事实和跨页面任务。每个任务用 DOM/业务状态独立判定，不用同一个决策模型的 done 结论作为唯一 oracle。

## 八、主要风险与缓解

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 投影过窄使 Agent 看不到非交互业务文本 | 错理解或错误完成 | AgentPolicy 保留目标相关正文，并提供 `inspect_scope`；完整 observation 仍在代码侧 |
| 共享层变成 JEV 最小能力集合 | Agent 生成、跨页、ask_user 能力退化 | 只共享 index/loop/executor；policy view 和决策能力分别实现 |
| 首次 PreparedTask 漏操作 | 本地循环高效地做错事 | operation coverage 由 Agent/业务 oracle复核；新页面事实可触发 replan；禁止用 plan 本身证明完成 |
| scope 路由只选一个区域 | 多段表单漏填 | 按 operation 维护 scope，使用 top-K/队列，不使用全局单 scope |
| 动态 action schema 过大 | 主模型 token/延迟反增 | 短 action id、operation-specific candidates、分层 scope；不要在 JSON Schema 重复整页描述 |
| 分组动作跨过联动边界 | 后续句柄失效或误填 | 继续复用 compiler 的原生 input/select 安全前缀；结构动作保持原子 |
| 共同状态机过度抽象 | 调试困难、改动范围过大 | `PolicyDecision` 和 `PageActionIndex` 保持小接口；先适配两个真实策略再抽象，不设计通用工作流 DSL |
| 双重观察增加耗时 | 抵消模型收益 | 消费 `PageActionResult.observation`；仅 loading/明确等待时主动 observe |
| 敏感值进入 JEV state | 数据外发风险 | action space 只发 valueRef/类型/必要比较结果；真实值留在本地事实表；Agent/JEV 分别执行 provider policy |
| “唯一匹配”演变为业务规则 | SDK 或共用代码替 Agent 选择字段，形成隐式 hardcode | 唯一性只用于校验/重绑定已选动作；新语义选择必须回到 policy；加入变形与反例测试 |
| 结构分层记住既有页面 | 换 URL、文案或节点顺序后失效 | 只使用通用 DOM/ARIA/owner/row 关系；禁止 trace、业务文案、选择器和页面数量特判 |

## 最终架构判断

本项目不是缺少一套新的浏览器执行器，而是缺少一个明确的**决策策略缝**和一份**共用动作空间**。现有 Runtime 比开源 JEV 项目的执行层更完整，应该作为共同内核的基础；`jev-browser` 值得借的是分层候选与反应式循环，`jev-ultrafast` 值得借的是 operation-specific action table，`jev-desktop` 值得借的是 PreparedTask、值槽和本地连续执行。

因此建议升级，并按“AgentCore 内共享 ActionIndex → 策略适配器 → Agent compact view → PreparedTask/已选动作 continuation → JEV 层级路由”的顺序推进。前两阶段完成后架构会更清晰；只有阶段 3/4 的端到端数据达到 Go/No-Go 门槛，且职责边界与反硬编码测试同时通过，才把新内核设为 Agent 默认路径。

## 调研方法与索引说明

本次先用 codebase-memory 图谱确认 `AgentCore.runLangChain → runContextBoundAgentLoop → compileActionPlan/projectPageObservation/semantic progress` 关系，再读取源码核对。知识图谱生成时间早于本轮部分 JEV 文件，`jev-context.ts` 和 `jev-fill-controller.ts` 未被当前图谱跟踪；尝试刷新索引时后台 daemon 无法安全协调，因此所有被标记为 changed/not-tracked 的文件都以当前工作区源码为准。开源事实引用固定 commit 的一手源码。
