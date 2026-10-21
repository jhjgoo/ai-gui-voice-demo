# JEV 优化方案：PLAN 备值、独立 Gate、自治 Dispatch

日期：2026-09-23  
状态：A～D 核心路径已进入试验实现；置信度校准与真实业务试点 E 未闭合。[实施与验证记录](../../validation/2026-09-23-jev-plan-gate-dispatch-implementation.md)。  
范围：填单 Agent 的 JEV 模式及可选的跨模式动作 Gate。既有 M0～M4 产品里程碑与 JEV-S0～S6 历史验证记录不重编号、不改写。

## 1. 要解决的问题与证据边界

目标用户是用自然语言、可能零散且中途修改需求的普通员工。成功不是模型说“完成”，而是页面或应用状态经独立检查确实满足用户要求，同时尽量减少主模型逐动作参与、总耗时和每个正确完成任务的总费用。

现有实现已经具备 `TaskMaterial`、JEV controller、SDK 读回和 Langfuse 基础链路；不能把这些当成尚未实现。真实 trace `20e995…` 仍暴露了决策契约问题：`jev.plan` 的提示词有“高铁票 553 元”定向示例；JEV 的 7 次选择全部落在 `complete/no_match`，均被固定概率门槛拒绝；随后 7 次 `llm.recover` 没有把页面进展同步回原目标，重复处理 `g_header`。同一 trace 中 Gate 根本未获调用机会，其他路径又可能将 Gate 的真实请求记作 `jev.decide`。[逐项取证](../../validation/2026-09-23-jev-decision-contract-trace-20e995.md)

另一组 11 个真实 run 中，JEV 6 个仅 1 个到 `ready_for_submit`，主要降级原因为 `RECOVERY_BUDGET_EXHAUSTED` 18 次与 `PLAN_UNRESOLVED` 9 次；它们首先是本地状态与恢复流程问题，不应统称“JEV 低置信度”。[30 分钟 trace 复盘](../../validation/2026-09-22-recent-30m-trace-root-cause.md)

已有 12 类合成场景各 3 次配对：Agent 28/36 正确，JEV 34/36 正确；双方均正确的 27 对中，JEV 中位耗时低 54.95%、主模型调用低 66.67%。同一 `TaskMaterial` 的确定性编译器与 JEV 消融为 13/36 与 36/36 正确；双方均正确的确定性路径耗时中位差仅 0.06%。这只支持“JEV 有助于动态分支覆盖”的有限结论，**不能**推论真实 Maycur 场景已经更快、更省钱：真实 UAT、主模型计价及完整成本还未闭合。[JEV-S2～S6 验证](../../validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md)

本文整合并以本轮确认的边界覆盖 9 月 22 日共享架构草案、旧 Gate 设计和 9 月 23 日 Dispatch 草图中相冲突的提议；原文保留为探索记录。尤其不沿用“按点击/重复等动作类型才调用 Gate”“低置信度自动放行”“Agent 模式也强制 PLAN”三项旧设想。

## 2. 角色边界

```mermaid
flowchart LR
    U[用户任务与途中补充] --> A[Agent 模式：原 ReAct 循环]
    U --> P[JEV 专用 PLAN：目标、值、缺口、依赖]
    P --> D[JEV Dispatch：观察、判断、选择一条动作]
    U --> C[脚本模式：既有确定性流程]
    A --> X[候选 ActionRequest]
    D --> X
    C --> X
    X --> G{独立 Gate 开关}
    G -->|关闭| S[SDK：机械校验、派发、读回]
    G -->|开启：每条候选动作一次语义判断| J[JEV Gate]
    J -->|允许| S
    J -->|请求单次授权| H[用户确认当前动作]
    H -->|同意且页面证据未变| S
    H -->|拒绝| A
    H -->|拒绝| D
    H -->|拒绝| C
    J -->|重决策| A
    J -->|重决策| D
    J -->|重决策| C
    S -->|执行结果与新页面证据| A
    S -->|执行结果与新页面证据| D
    S -->|执行结果与新页面证据| C
    D -->|确有内容缺口或计划冲突| P
```

| 角色 | 负责 | 不负责 |
| --- | --- | --- |
| JEV 专用 PLAN（主 LLM） | 理解用户、整理精确备值、目标、依赖、局部缺口；内容缺失或用户修改时局部补计划 | 预写点击脚本；给每个动作做在线复核；修改 Agent 模式 Prompt |
| JEV Dispatch | 针对**当前目标与当前页面**选择一步；按 SDK 读回自行判断继续、完成或需要新证据 | 凭空生成用户未给的金额/日期/名称；承担跨模式风险 Gate |
| JEV Gate | 开启时判断完整待执行动作的重复语义与风险，给出放行、退回或授权决定 | 规划任务、选择控件、替 Dispatch 绑定值 |
| SDK | 泛化观察、当前可执行能力、句柄有效性、执行、结果读回；执行宿主明确声明的授权硬约束 | 根据“提交、删除、付款”等业务词做推断；用历史签名直接判定语义重复 |
| Agent / 脚本模式 | 维持当前各自决策或编译方式，通过相同执行边界 | 被强制改造成 JEV 的 PLAN＋Dispatch |

Gate 是执行边界上的**独立可选能力**，不是 Dispatch 的阶段、问题头或兜底模型。Agent 模式保留现有 ReAct 自我观察、自我执行的提示词和工具契约，供可比性实验；脚本模式也不引入 JEV PLAN。

## 3. `jev.plan`：去 case 硬编码，保留通用备值能力

现有 [`JevFillController.prepare`](../../../src/server/jev-fill-controller.ts) 中生产 Prompt 含“高铁票 553 元”的示例。这种具体票据、金额和“元”的修补应移到测试夹具；生产契约只说通用不变量：

1. 用户明确要求写入或保存的每个**独立页面值**都在 `values` 中有精确原文与短来源标签，并被相关目标的 `valueRefs` 引用；标签、按钮、单位、标点或上下文词只有在用户要求其成为页面数据时才建值。不得发明缺失的业务事实。
2. `goals` 描述期望的页面/对象结果、对象关联、依赖与值引用，不携带 SDK 句柄、CSS 选择器、预设菜单路径或动作序列。纯动作目标可以没有 `valueRefs`。
3. 对外询问的 `user_fact` gap 只表示**确实缺少的用户事实**，按目标定位；“候选未显示”“页面要先展开”“最终提交需授权”不能变成这种 gap。现有 schema 的 `page_evidence / generated_value / plan` 种类暂不直接删除：规划器能从现有事实生成的值应直接写入 `values`，需要局部补规划的内部状态交给 PlanPatch，而非永久阻塞整个任务。
4. 用户途中补充或修正时，仍调用**同一个 PLAN 节点**生成版本化局部变更；只失效被修改的目标及其依赖者，保留其余已核验进度。Dispatch 遇到页面新分支时先自行决策，不因页面不熟悉就重做全量 PLAN。

继续复用 [`task-material.ts`](../../../src/server/task-material.ts) 已有的 schema、引用/依赖及 coverage 校验，避免再造同一套 lint。只对**可机械证明**的新不变量加校验，例如 ID 引用、版本/patch 冲突、已知 SDK 句柄进入材料；“这个文本究竟是用户要填的值还是按钮文案”“是否发明业务事实”不能靠字符串规则证明，留给 PLAN 契约和独立业务 oracle。生产 Prompt 删除单个票据样例后，用改写名称、金额、单位及无票据任务的变形测试防止 prompt overfit。

`PLAN_INVALID` 要回传具体 schema/lint 失败路径并做有界格式修复；`PLAN_UNRESOLVED` 不再是“材料里存在任何 gap 就全局循环 recovery”。只有当前目标确实缺用户事实才询问用户；其他目标照常可执行。缺的是新内容时进入局部 PlanPatch，缺的是页面路径时留在 Dispatch。

## 4. JEV 模式：一个目标、一页证据、一步动作

### 4.1 最小闭环和问答契约

```mermaid
flowchart LR
    P[PLAN 中一个可执行目标] --> O[SDK 当前观察＋上一动作读回]
    O --> V[JEV/控制器：目标状态判断]
    V -->|已由读回证实| N[记目标完成，取下一目标]
    V -->|仍需推进| B[从当前 affordance 生成局部动作空间]
    V -->|不确定| R[重新观察或扩大局部视野]
    B -->|候选可比较| Q[JEV：只选一个当前动作]
    B -->|缺候选| R
    Q -->|可信选择| X[输出一个 ActionRequest]
    Q -->|低置信度| R
    X --> E[SDK 派发并读回]
    E --> O
    R -->|出现新页面证据| O
    R -->|确有新内容缺口| H[同一 PLAN 节点局部补计划]
    H --> P
    N --> P
```

**目标状态问题**只判断 `done / continue / uncertain`，依据当前目标、期望值、上一步执行回执和关联的当前页面证据；PLAN 定义完成条件，但不代替在线完成判定。`done` 必须有 SDK 读回与正确对象/字段的可关联证据，不能凭未选中的 option、菜单文案或模型猜测记完成。语义不确定时先更新观察；若已派发动作但其效果未知，不能默认重发。

**动作问题**只选当前页面的一条**可执行动作**，候选 ID 由控制器映射到 `operation + target + 可选 valueRef`，实际文本从 PLAN 取。动作 Choice 中不放 `complete`、`no_match`、`more`；它们分别是完成、候选覆盖与检索/翻页的控制器状态，不与页面动作竞争概率。若所有候选都不合适，必须有“不能安全选择”的退出途径（候选为空、低置信度或独立的可行性判断），不能为了移除 `no_match` 就强迫 JEV 执行错误动作。

控制器只取**一个当前目标、当前活动结构**（如打开的弹框、菜单、当前对象行）的实时 affordance。先剔除不可执行、过期或被遮挡的句柄；结构容器不应因可点击属性就优先于真正控件。不得再把当前目标所有 `valueRefs` 与全页所有可写字段做无差别笛卡尔积。必要的值—字段语义绑定由 JEV 在局部合法候选中判断，不能改为“金额只进金额字段”等业务词表；SDK 只暴露字段标签、角色、相邻结构和实际状态。

候选生成的首版算法固定为：从现有 `PageActionIndex` 取**当前最前方可交互结构**的机械动作；对其中可写目标，仅与当前目标**尚未读回满足**的 `valueRefs` 组成完整动作候选，保留局部内的全部组合让 JEV 判断，不用字段名预筛。弹框/菜单的可见层级、祖先结构和焦点用于定位活动结构；若出现多个并列且无法机械确定的结构，增加一次由 JEV 选择结构的局部问题。候选超过 provider 限制时按结构继续细分，不能静默截取 top-K 或直接抛 `SCOPE_TOO_LARGE`；每次分段要保留覆盖计数和“当前分段无合适动作”的出口，直到全覆盖或获得可读回的动作。这个算法仍可能在单个大表单形成局部值×字段组合，须在切片 C 的限额与误选实验中测量，而非声称已消除组合问题。

下面是**契约形状**，`v1` 和 `a1` 均为运行时生成的引用，示意文本不进入生产 Prompt。状态请求只回答目标状态；若为 `continue`，才用最新 observation 生成动作请求：

```json
{
  "state": {"goalId": "g1", "goalOutcome": "用户要求的结果", "planValues": [{"id": "v1", "exact": "用户提供的文本"}], "pageRevision": 18, "observedObject": {"identity": "当前对象", "fieldLabel": "页面字段", "currentValue": ""}, "lastReadback": {"dispatch": "sent", "effect": "observed"}},
  "questions": {"goal_state": {"type": "choice", "criteria": {"done": "当前读回足以证明目标结果", "continue": "目标未完成且还能继续", "uncertain": "现有证据不足以判定"}}}
}
```

```json
{
  "state": {"goalId": "g1", "goalOutcome": "用户要求的结果", "values": [{"id": "v1", "exact": "用户提供的文本"}], "pageRevision": 18, "candidates": [{"id": "a1", "operation": "click", "targetRef": "当前观察内的临时句柄", "targetLabel": "展开条目"}, {"id": "a2", "operation": "input", "targetRef": "当前观察内的另一个句柄", "targetLabel": "页面字段", "valueRef": "v1"}]},
  "questions": {"next_action": {"type": "choice", "criteria": {"a1": "点击展开条目", "a2": "向页面字段写入 v1 的精确文本"}}}
}
```

第二个响应只能选 `a1/a2` 或以低置信度退出，控制器才把候选 ID 映射成 SDK 动作；`done`、`no_match`、`more` 不能出现在 `next_action.criteria`。当前目标没有可执行候选时不发这个问题，转去扩大当前结构观察或报告明确阻塞。一个分段内“无合适动作”是**该分段可行性判断**，不是把 `no_match` 塞回动作 Choice；仅在必须分段时增加这次判断。

候选形状保留一次**可测的实现选择**：A 为完整动作候选的一个 Choice；若局部候选仍膨胀，B 参照 [`jev-ultrafast/model.py`](https://github.com/browser-use/jev-ultrafast/blob/main/jev_ultrafast/model.py) 在同一请求里独立询问操作和对应目标、只消费选中操作的结果。不能先写“三种问题路由器”或按业务词决定问哪个头。同一 TypeSafe 请求的独立问题不能依赖彼此刚得出的答案；因此目标状态与下一动作如需串行依赖，就分两阶段请求。[TypeSafe API](https://docs.typesafe.ai/api)、[问题原语](https://docs.typesafe.ai/primitives)

以上“两阶段”先作为易验证基线。它可能比 [`jev-ultrafast/agent.py`](https://github.com/browser-use/jev-ultrafast/blob/main/jev_ultrafast/agent.py) 的单轮动作请求慢；须实测状态调用是否可在强机械读回时安全省略，以及完整候选和分头候选哪种更准、更快，不预先宣称官方或该开源项目认证了本架构。JEV 不能产出自由文本；新业务内容仅由用户或 PLAN 补充，JEV 只决定如何使用已有值。[官方 Choice 能力](https://docs.typesafe.ai/primitives/choice)

### 4.2 恢复与进展记账

- 每次 ActionRequest 绑定 `taskVersion / goalId / observationId / pageRevision / candidateId / valueRef`；句柄或页面版本变化后旧动作不可重放，必须重新观察和选择。
- SDK 返回 `sent / not-sent / unknown` 及读回证据；控制器区分“请求已发”“页面有变化”“目标已完成”，不可把一次无即时 DOM 确认直接写为 `ACTION_NO_PROGRESS`，也不可仅凭 `succeeded` 宣称业务完成。
- 低置信度先在**当前目标**扩大或刷新相关证据，重新构造候选；相同输入无限重复时明确报告停滞。需主模型提供新值或改目标时才局部 PlanPatch，不因低置信度、`SCOPE_TOO_LARGE` 或 `no_match` 立刻把整单交给 LLM。
- 若发生有界的 LLM 恢复，其执行结果和读回必须回写对应 `goalId/valueRefs`，重新核验后把控制权还给 JEV。预算是局部防环机制，用户补充、新目标/新页面证据不能永久锁死整个会话；也不能预算耗尽后继续无限 `llm.recover`。
- 任务级 `ready_for_submit` 要逐目标汇总已核验结果与真正未解 gap；保留停止提交/授权边界。其含义不得由 PLAN 里“没有更多动作”或单个模型结论直接推出。

## 5. 独立 JEV Gate：跨模式可开关的语义动作判断

Gate 的输入是**已经完整生成、即将执行的单条动作**，附当前目标、页面观察、目标身份、上次派发/效果/读回、用户对该动作的已有授权。Gate 不重新选动作。界面提供独立于 `scripted / agent / jev` 的开关；新开关试验阶段默认关闭，用户显式打开后所有模式的每条可派发动作都进入 Gate。关闭时不调用 JEV 做风险或重复判断；SDK 的句柄有效性、页面版本、宿主显式授权等机械/强制约束仍执行。现有脚本 runner 已通过 `AgentCore.execute → AgentCore.request` 发送单动作，所以三模式 Gate On 的覆盖是本切片的**必达条件**，不能以“脚本暂不支持”完成交付。

| Gate 结果 | 执行边界行为 |
| --- | --- |
| 对当前动作安全、非不当重复且判断可信 | 放行这一条动作，随后由 SDK 读回 |
| 高置信度判断为无意义/不当重复 | 不派发；把理由与新观察交回原提议者（Agent、JEV Dispatch 或脚本控制器）重新决策。允许原提议者在新证据下再次提出，不做全会话 sticky 禁止 |
| 高风险或宿主明确要求授权 | 暂停该动作，请用户授权；授权只对同一动作身份与当前页面证据有效 |
| JEV 判断低置信度或服务不可用 | 不自动放行，也不把“不确定”伪称高风险/重复；向用户说明当前单条动作与不确定原因，由用户决定一次性放行或拒绝。若用户拒绝，退回提议者重新决策 |

Gate 可以在**一次** JEV provider 请求中放两个独立 Choice：`repeat_judgment = needed / redundant / uncertain`，`risk_judgment = ordinary / authorization_needed / uncertain`；它们均针对同一完整动作和同一 observation，不互相依赖。控制器先处理过期句柄等机械拒绝，再按以下优先级组合：可信 `redundant` → 退回重决策；否则宿主强制授权或可信 `authorization_needed` → 请求当前动作授权；否则任一判断低置信度、`uncertain` 或服务失败 → 用户决定该动作一次性放行/拒绝；只有两项均可信且为 `needed + ordinary` 才自动放行。具体 confidence 门槛须用真实校准集选定，不能沿用当前通用 `0.8 + margin 0.2` 或把 provider confidence 当正确率保证。[官方置信度语义](https://docs.typesafe.ai/confidence) 对完全相同的动作身份和页面证据可复用决策，但任何新的 observation、读回、用户授权或计划版本都需重新评估。缓存命中只记本地事件，不冒充新 JEV 调用。

Gate 请求的 `state` 至少包含 `{mode, goalId, proposedAction, targetIdentity, pageRevision, priorDispatch, priorReadback, hostAuthorization}`；同一次请求的 `questions` 分别为 `repeat_judgment` 与 `risk_judgment`。两者各返回 `choice/probabilities/confidence`，Gate 代码只做组合和权限边界检查，不根据动作名、业务按钮文案或模式猜结论。输出给公共执行边界的是 `{verdict, confidenceEvidence, reasonCode, decisionId}`，而不是下一个页面动作。

实现作用点是 [`AgentCore.request`](../../../src/server/agent.ts) 向 `gateway.request` 发送 `page.execute.request` **之前**的公共执行边界：脚本 `runScripted`、Agent 单动作和 JEV 动作最终都到这里。Gate On 若缺当前观察，先请求 SDK 观察；观察失败则不派发，过期句柄须由提议者用新观察重建动作。JEV evaluator 与观测器在这层按 Gate 开关创建，不能只在 `runLangChain`/JEV controller 中创建，否则脚本模式仍无 Gate。移除 [`JevFillController.dispatchMaterialCandidate`](../../../src/server/jev-fill-controller.ts) 与 Agent 工具入口的语义 Gate 调用，避免一次动作判断两次；Gate Off 时也移除这些路径的语义重复硬拦（保留 SDK 句柄和传输幂等），否则开关名不副实。原提议者可附目标描述，脚本没有该描述时只传已有任务/动作证据，不让 SDK 猜业务意图。当前 [`JevActionGate.decide`](../../../src/server/jev-action-gate.ts) 对首次低置信度或服务失败有自动 `execute` 的分支，须与本契约一并更改。SDK 不引入风险业务词表；宿主硬授权即使 Gate Off 也不能被用户开关绕过。

两个旁路必须同时收口。Agent 的 `page.execute.batch.request` 在 Gate On 时不能将多个动作一次直送 SDK：逐条进入同一 Gate→执行→读回边界，页面 revision 变化后把尚未执行的动作明确标成 deferred，让原提议者用新观察继续；Gate Off 保留既有 batch 行为。用户授权恢复目前直接发送 `page.execute.authorized.request`：服务端须保存与**同一动作身份、原页面证据**绑定的一次性 Gate 批准，用户同意且证据仍新鲜时只消费一次，不重复问 JEV；若宿主还要求授权，再附 SDK 的授权 token。SDK 的 `prepareAuthorization` 只接受有明确 target 的动作，所以无 target 的普通动作由服务端一次性批准后经普通执行请求派发，不能伪造 SDK token。页面变化则废弃批准、重观察并重新提议。脚本、Agent、JEV、batch 和授权恢复的实际派发路径都应由一组入口测试证明 Gate On 无旁路、Gate Off 无 JEV Gate 调用。

## 6. 观测：每个真实请求一个可读节点

Langfuse 将每个真实 provider 调用各记为**一个 generation**：`jev.dispatch.status`、`jev.dispatch.action`、`jev.gate`；主模型规划为 `jev.plan`，局部补计划标注 `plan.patch`。一次 SDK 派发和读回构成一个执行 span。已存在的 `start/completed` 类事件只用于生命周期，不拆成两个伪模型节点；Gate 缓存命中、机械拒绝和开关关闭只记简短 event，不产生空 generation。

每个 JEV generation 至少能关联 `session/episode/decisionId`、模式、Gate 开关、`taskVersion/goalId`、页面 revision、问题类型、局部候选数与摘要、选中结果、provider `confidence` 与必要概率、耗时、usage/已知费用、错误码。执行 span 记录动作 ID、SDK 派发状态、读回与目标进展；界面优先展示“为什么选、执行后怎样”，原始大块候选或 DOM 放折叠详情并按敏感数据策略脱敏。API key、完整业务原文和未脱敏个人数据不得进入日志或方案。

监控必须能区分：JEV 未被调用、JEV 调用了但未选动作、JEV 选动作后 Gate 拦下、SDK 派发失败、SDK 成功但目标未核验、PLAN 内容缺口、用户授权等待、主模型局部补计划和真正主模型接管。否则“低置信度多”和“LLM 接管多”仍无法归因。

## 7. 实施切片与交付证据

各切片独立可运行、可回退；不要求一次改完三个角色后才测试。保持 Agent ReAct Prompt/工具契约不变，脚本模式现有确定性执行路径不变。优先在现有 [`task-material.ts`](../../../src/server/task-material.ts)、[`jev-fill-controller.ts`](../../../src/server/jev-fill-controller.ts)、[`jev-action-gate.ts`](../../../src/server/jev-action-gate.ts)、[`agent.ts`](../../../src/server/agent.ts)、[`model-observer.ts`](../../../src/server/model-observer.ts) 与运行设置/协议中改造，不新建一套通用工作流框架。

| 切片 | 最小改动与交付 | 必须留下的验证证据 |
| --- | --- | --- |
| A. 固定对照与观测 | 冻结当前 Agent/JEV、Gate 状态、case 与 trace 口径；修正真实 JEV Gate 调用的 purpose 与 input/output 记录 | 任意一次真实 Gate 调用在 Langfuse 为一个 `jev.gate` generation；未调用时原因可查；Agent 基线可复现 |
| B. PLAN 通用化 | 删除生产 Prompt 的票据/金额示例，以通用不变量和材料 lint 替代；修复全局 `PLAN_UNRESOLVED`、局部 patch 与 goal 进展失同步 | 同类票据改名/改金额/无单位，以及完全无票据的多值任务均通过；缺值只阻塞关联目标；recovery 读回能推进原目标 |
| C. Dispatch 契约 | 状态与动作分离；局部活动结构候选；移除 valueRefs×全页字段交叉和动作 Choice 中的状态项；补上读回进展与停滞恢复；先在已标注场景校准行动置信度再启用自治派发 | 同一目标至少跨“打开菜单→新建→填值→保存/验证”自主推进；实际派发动作均能回溯到 JEV 选择或明确的机械编译；大候选分段覆盖完整且无静默丢弃；无新硬编码业务词 |
| D. Gate 独立化 | 增加运行时独立开关，统一三模式动作入口；删除按动作类型跳过及低置信度/服务失败自动放行；先以只观测模式收集已标注判断、冻结阈值，再开放 Gate On；授权仅绑定一条动作 | Gate On 每条实际派发动作各有判断或同证据复用；Gate Off 零 JEV Gate 请求；三模式单动作、Agent batch、授权恢复各测重复、风险、低置信度、断服、页面变化与宿主强制授权；不存在无记录旁路或重复判断 |
| E. 配对验收 | 先按合成回归定位，再跑真实业务 UAT 与消融；比较 Dispatch 候选 A/B 和状态调用频率，只有证据支持才选快路径 | 固定分母的正确率、完整费用、耗时、JEV 自主动作/LLM 接管、授权/误拦、不可恢复失败；独立页面或应用状态 oracle |

测试覆盖原生与自定义选择、法人实体、费用下拉“新建费用”、两条同名对象、级联/异步菜单、日期、缺值与途中修改、普通可逆重复动作、真正有副作用的重复、授权与断服、长页面候选溢出、旧句柄/页面变化。除当前 bad case 外必须做**变形场景**，避免把“法人/高铁票/553”换个位置写成新规则。独立 oracle 检查保存对象、具体字段值与副作用计数；Agent 自述或 JEV `done` 不作 oracle。

实验采用同任务、同初始页面、交叉顺序的 Agent ReAct 与 JEV 配对；Gate On/Off **分别**配对，不能把 Gate 引入的额外延迟算作 JEV Dispatch 效率。另用同一初始 `TaskMaterial` 做确定性编译器与 JEV 的 C/D 消融，验证 JEV 的增量是否确实来自动态分支。报告全分母正确率；时延与费用既报全部运行，也报双方都正确的配对，并单列失败与人工接管。总费用须包含 PLAN、patch/recovery、JEV Dispatch、Gate、主模型及已知基础调用；缺失 usage 或主模型单价记 `unknown`，不作“降低成本”结论。

首轮真实业务试点先冻结 7 类任务：法人实体选择、费用菜单新建、连续两个同名对象、异步/级联、日期、缺值补充和途中修改。每类至少 3 次同起点、交叉顺序的 Agent/JEV 配对，并由独立页面/应用状态 oracle 核对字段、对象归属与副作用；这是**下一轮试点门槛**，不足以直接推断总体推广效果。Dispatch 与 Gate 的置信度阈值先在一批已标注判断上选择，再用不参与调参的保留集核对错误自动放行、错误动作和弃权率；阈值与样本版本入库，观察到结果后不得临时上调或下调以美化报告。保留集暴露危险误放行时维持 Gate Off 或只观测，不用“用户可以授权”掩盖自动误判。

进入更大范围试点的最低条件是固定分母上 JEV 正确完成数不低于 Agent、零错误写入/重复副作用、JEV 能在动态任务中独立推进至少一个完整子目标，并且端到端 P50/P95 与每次正确完成的**完整**费用都已报告；若主模型单价未知，费用结论仍为 unknown。任何严重副作用、Gate On 路径旁路或授权复用过期都先修复再重测。Gate On 与 Off 分组报告，不以 Off 的速度证明 On 也提速。

总体推广判断仍需在更大、预先冻结的真实任务样本上比较正确完成率、Gate 误拦/漏拦、端到端 P50/P95、每次正确完成的完整费用和 JEV 自主推进率；样本量与可接受回归幅度在推广实验启动前登记，不能根据观测结果事后改线。任一关键项缺证据即保持试验态；不能用合成页 34/36 或单条 trace 的速度替代真实业务结论，也不把本方案混入 M4 的人工保存草稿时间验收。

## 8. 尚需实验回答，而非写死为规则

1. 状态判断每轮调用 JEV 是否值得：与“强机械读回时跳过状态请求”做正确率、误完成和耗时对照；不能为了省一次调用误判完成。
2. 局部完整动作候选在复杂页面是否仍过多：比较单 Choice 与同请求操作/目标分头，记录候选数、TypeSafe 限制、置信度与端到端结果。
3. JEV `confidence` 在中文字段、同义法人、两个同名金额、动态弹框上的校准情况；按动作后果和可读回性定阈值，不从一条 bad case 推全局阈值。
4. Gate On 每动作调用的费用和延迟是否抵消 JEV 模式收益；若昂贵，只通过实测可信的同证据复用或批量独立问题优化，不能偷偷恢复业务词/动作类型预筛。
5. 真实页面与 App/H5 的观察/读回是否足以辨认完成和副作用。若不够，先改善 SDK 的**通用结构证据**，不能在 SDK 加“费用、提交、付款”专用识别。

这份方案的核心验收不是“JEV 请求数变多”，而是：**PLAN 只负责备值；Dispatch 在真实页面上少靠主模型自主完成子目标；Gate 开关语义可预测、跨模式一致；SDK 保持业务中立；每一步可从计划到 JEV 判断再到页面读回追溯。**
