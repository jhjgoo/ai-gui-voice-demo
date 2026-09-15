# AgentCore 上下文投影与服务端可观测性设计

> 当前实现索引见 [`../CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md)。tokenizer 级预算门禁、持久化 workspace 和真实模型长 run 仍是未完成目标。

- 日期：2026-09-01
- 状态：方案 B 已确认；待用户审阅本 Spec 后进入实施计划
- 适用范围：AgentCore、Agent server 与现有 Runtime 协议；SDK 保持页面内 IIFE 通用能力

## 1. 背景与目标

真实页面运行显示，同一 ReAct run 的模型输入会随 observation 与 tool result 不断增长，最后一次调用已达到约 520k tokens。现有浏览器 Console 能显示 SDK 往返，但无法将“面板回到开始执行”关联至模型、工具通道、运行状态或 WebSocket 终态。

本设计同时解决两件彼此独立但需要同一关联键的问题：

1. 让每次模型调用只接收一个有边界的上下文投影，而不是完整工作台历史；
2. 让服务端以结构化事件说明一次 run 如何开始、执行、压缩、暂停、失败或结束。

目标不是通过规则替模型作业务判断。SDK、AgentCore 和日志均不得包含费用类型、平台字段、DOM class、selector、任务关键词匹配、元素优先级表或业务 Adapter 行为。

## 2. 已确认边界

| 边界 | 决定 |
| --- | --- |
| 工作台连续性 | 同一 `workspaceId` 可保留压缩后的上下文事实；每个 run 的 `taskId`、`sessionId` 仍独立。 |
| 页面事实 | 每个新 run、恢复 run 与执行前的模型回合仍以最新 observe 结果为唯一可执行依据。旧 handle 不可复用。 |
| 存储 | 首期只使用当前 Agent server / IIFE 生命周期内存；不引入数据库、本地持久化、账号、跨设备同步或向量检索。 |
| 摘要 | 使用结构化 checkpoint，不堆叠摘要链；内容来自通用工具协议事实，不来自业务启发式。 |
| 日志 | 服务端 stdout JSON Lines；独立于浏览器 Console debug，不记录页面正文或表单值。 |
| 恢复 | context-length 只允许“压缩后重试一次”；第二次失败明确终态。 |

本 Spec 取代 [工作台会话、运行控制与热策略缓存设计](./2026-08-31-workspace-session-and-run-controls-design.md) 第 3.1 节“暂不回灌跨 run 模型上下文”的限制；其余 workspace/run 隔离、重新 observe 与技术策略缓存边界继续有效。

## 3. 总体模型

```text
SDK tool result
  → WorkspaceJournal       完整运行事实与审计索引，不直接送模型
  → ContextProjector       由通用协议生成本轮输入投影
  → ContextCheckpoint      压缩前缀的结构化事实
  → RecentTransactions     最近完整的 observe/action/result 事务
  → LatestObservation      当前唯一的可执行页面事实
  → ContextBoundAgentLoop  每轮按投影调用模型

同一关联键
  → ServerLogger(JSONL)    记录生命周期、预算与终态，但不记录内容
```

### 3.1 WorkspaceJournal

`WorkspaceJournal` 是按 `workspaceId` 隔离的内存事件序列。它保存可审计的 run 边界、工具事务、人工接管、状态转换与 checkpoint 元数据；不是 LangChain message 数组。

它为每项记录分配递增 `sequence`，并带有 `workspaceId`、`taskId`、`sessionId`、`pageId`（可用时）、`turnId` 与 `requestId`（可用时）。run 终态后 Journal 保留，直至 Runtime/IIFE 生命周期结束或服务器释放对应工作台。

原始 `PageObservation` 只作为当前 run 的 `latestObservation` 用于动作校验。Journal 不无限保存 observation 的 `content`、元素列表、outerHTML 或输入值；它只保存下一轮总结所需的通用结构化结果。

### 3.2 ContextProjector

`ContextProjector` 是纯函数：输入为当前任务、工作台 checkpoint、最近完整事务、当前人工接管事实和最新 observation；输出为一次模型调用的 `ContextProjection` 与 token 估算。

投影使用固定的通用协议字段：

- 当前任务文本与明确的系统/工具约束；
- 当前页面的 `documentId`、`observationId`、`pageRevision`、状态、验证错误及可操作元素的 handle、role、可访问名称、声明动作、状态、关系与 choices；
- 动作类型、目标的稳定描述、dispatch/result/effect、失败码、页面 revision 与耗时；
- 人工接管事实及接管后的最新 observation；
- checkpoint 中的目标、已完成/阻塞事实和下一步。

不投影旧 observation 的页面正文、失效元素、DOM class、outerHTML、计算样式或历史 choices。当前 observation 的可操作元素不是按业务含义筛选，而是复用 SDK 已产生的协议化 discovery 输出。

### 3.3 事务边界

一个事务为以下之一：

- `observe → observation result`；
- `action → action result → 后续 observe`；
- `human takeover → resume observation`；
- 一个明确 terminal event。

压缩、裁剪和 recent-tail 边界只能发生在事务之后。工具调用和其结果必须一起保留或一起被 checkpoint 覆盖；任何压缩都不能使模型看到孤立 tool result 或无法对应的调用。

### 3.4 ContextCheckpoint

当预算触发时，`ContextCompactor` 将“旧 checkpoint + 已完成前缀事务”的通用记录交给专用摘要调用，严格解析为结构化 checkpoint：

```text
goal
confirmedState
completedActions
blockedOrFailedActions
pendingWork
nextStep
```

checkpoint 不存页面业务分类、selector 或自由推断的字段；每一项必须能够回溯到 Journal 的通用记录。每次压缩替换旧 checkpoint，而不是再把旧摘要作为普通历史堆叠。最近 tail 保持原始事务，以保留短期 tool 因果关系。

若摘要输出无法通过 schema 校验，记录 `context.compaction.failed` 并以明确失败结束当前模型回合；不得退化为手写业务规则或无限重试。

### 3.5 ContextBoundAgentLoop

现有 `createAgent().invoke()` 会让框架拥有一次 run 内的工具消息历史。本设计在其外侧建立受控 loop：每次模型调用都由 `ContextProjector` 重建输入，模型工具接口仍为 `observe_page` 与 `execute_page_action`。

实现可优先评估 LangChain 支持的消息/middleware seam；若无法在每次工具后替换完整 prompt，则以同一工具 schema 实现一个最小的 function-calling loop。无论实现路径如何，以下接口不变：Runtime 协议、`RuntimePageAction`、工具 gateway、SDK DOM 执行和 FormSession/Adapter 边界。

模型仍负责决定观察、动作和值；Projector 只控制协议数据的范围和生命周期。

## 4. 预算、压缩与恢复

`ContextBudget` 从模型能力配置获取 `contextWindowTokens` 与 `reserveTokens`，不在 AgentCore 中以 provider 名称或固定阈值分支。预算使用最近的 provider usage 作为主值；没有 usage 时才对序列化 projection 进行保守估算，并在日志标明 `estimated`。

触发条件为：下一次 projection 预计超过 `contextWindowTokens - reserveTokens`。预算检查发生在下一轮模型调用前的安全事务边界。

发生 provider context-length 失败时：

1. 回到最后一个稳定 projection；
2. 生成或更新 checkpoint；
3. 以新 projection 重试同一个模型回合一次，不重放已派发工具；
4. 若再次长度失败，发送 `task.failed`，failure code 为 `CONTEXT_EXHAUSTED`。

压缩调用本身也占用模型资源，因此记录自己的 usage、耗时与结果。它不能继承原 ReAct 的完整消息数组。

## 5. 服务端结构化日志

新增一个无依赖 `ServerLogger`，默认向 stdout 输出一行一个 JSON 事件。级别为 `off | error | info | debug`；Demo 默认 `info`，真实排障可用环境变量 `SERVER_LOG_LEVEL=debug`。

每个事件有：

```text
at, level, event,
workspaceId, taskId, sessionId, pageId, turnId, requestId,
phase, durationMs, status, failureCode
```

根据事件类型追加以下无内容元数据：

| 事件 | 额外字段 |
| --- | --- |
| `runtime.socket.*` | socketId、closeCode、reason 类别 |
| `run.*` / `task.*` | mode、状态转换、terminal reason |
| `tool.dispatched` / `tool.result` | command type、result status、effect、pageRevision |
| `model.*` | model、输入/输出 usage、计量来源、耗时、错误类别 |
| `context.projected` | token、预算、checkpoint revision、tail 事务数、latest observation elementCount |
| `context.compacted` | trigger、压缩前后 token、摘要 token、retry 次数、结果 |
| `user.takeover` | pageRevision、handoff 是否存在 |

日志禁止记录：任务原文、模型 prompt/response、页面 `content`、元素数组、可访问名称、choices、outerHTML、输入值、Authorization/bootstrap token 或 WebSocket query token。

浏览器 `RuntimeLogger` 仍只服务 DevTools，不通过网络上传；`ServerLogger` 也不反向改变 SDK 动作或模型上下文。

## 6. 模块与协议边界

| 模块 | 职责 | 不负责 |
| --- | --- | --- |
| `WorkspaceJournal` | 工作台事件的内存记录、事务顺序与 checkpoint 元数据 | 业务记忆、DOM selector、模型输入拼接 |
| `ContextProjector` | 纯投影、token 估算、recent-tail 切分 | 动作选择、页面发现、业务相关性判断 |
| `ContextCompactor` | checkpoint 调用、schema 验证、一次长度恢复 | 任意工具重放、手写摘要或业务规则 |
| `ContextBoundAgentLoop` | 以受控 projection 调用模型并驱动现有工具 | DOM 执行、WebSocket 状态机 |
| `ServerLogger` | JSONL 生命周期和预算遥测 | 存储原始页面数据、影响运行结果 |
| 既有 SDK | 观察、动作、验证、浏览器 Console debug | 跨 run 模型历史、服务端日志策略 |

`workspaceId`、`taskId`、`sessionId`、`pageId`、`turnId` 与 `requestId` 是跨模块唯一的关联事实；任意缺失字段不使用猜测补齐，而以 `undefined` 省略。

## 7. 分阶段实施

1. **可观测性基线**：添加 `ServerLogger` 和无内容生命周期事件；不改模型调用或工具行为。
2. **Journal / Projector seam**：写入通用 Journal 记录，将当前 observation 投影与模型输入构造移到可单测模块；仍不做自动压缩。
3. **受控 loop 与预算**：以 Projector 驱动每次模型调用，接入真实 usage 和安全事务边界。
4. **Checkpoint / overflow 恢复**：增加结构化摘要、recent tail、一次 compact-and-retry 和可见 terminal failure。
5. **真实页面回归**：以实际运行日志测量前后输入曲线、失败分类与人工接管恢复；不以单元测试代替真实工具链验证。

每一阶段保持 Runtime 协议兼容并单独可回归。首期不加入数据库、RAG、向量索引、跨进程恢复、分支记忆、adapter 私有知识或日志查询 UI。

## 8. 验收标准

1. 同一长 run 的模型输入在超过预算后回到受限 projection，不再随历史线性增长。
2. 压缩后模型仍能看到最近完整工具事务和最新页面事实；不会执行旧 handle。
3. 任何模型、工具、socket、暂停/取消或 context 终态均可由同一关联键串联为一条服务端日志链。
4. 首次 context-length 只压缩并重试一次；第二次可区分地失败，不会无限循环或重新派发旧工具动作。
5. 同一 workspace 的下一 run 可获得 checkpoint 的事实，但仍先 observe 且不因历史自动重复操作。
6. 服务端日志和 checkpoint 均不存在业务字段、平台 class、selector、页面正文或表单值。
7. 当前浏览器 Console debug、SDK 通用 DOM 能力、FormSession 与未来 Adapter 边界不受破坏。

## 9. 非目标

- 将历史 DOM/表单数据持久化到浏览器、服务器数据库或第三方日志平台；
- 将模型隐藏推理、完整 prompt 或 response 暴露给用户；
- 用关键词、分类表、相似度阈值或人工 ranking 决定页面元素重要性；
- 让脚本模式、SDK 或 Adapter 承担 AgentCore 上下文压缩职责；
- 自动提交、跨页/跨域恢复或跨 workspace 复用上下文。
