# AgentCore 上下文投影与服务端可观测性测试

> **当前状态（2026-09-15）：** ContextProjector、WorkspaceJournal、一次 compact-and-retry、ContextBoundAgentLoop、ServerLogger 和脱敏 JSONL 均已实现并纳入自动回归。真实 tokenizer 级预算、`withinBudget` 强制门禁收敛和真实页面日志样本仍待验证；当前功能事实另见 `docs/superpowers/CURRENT-BASELINE-2026-09.md`。

关联 Spec：[AgentCore 上下文投影与服务端可观测性设计](./2026-09-01-agent-context-projection-observability-design.md)

## 测试使命

验证 AgentCore 在长页面协作中既能维持同一工作台的必要事实，又不会让模型输入无限增长；出现失败时，工程师可通过脱敏的服务端事件链定位终止边界。测试不评价模型业务理解是否“聪明”，只验证上下文、协议、状态与可观测性承诺。

## 当前测试重点

| 顺序 | 本轮重点 | 为什么现在 | 下一产物 | 启动条件 |
| --- | --- | --- | --- | --- |
| 1 | TCON-CTX-01 有界投影 | 真实运行已出现约 520k token 输入，直接威胁可用性与成本 | P0 单元/集成红测 | Projector seam |
| 2 | TCON-OBS-01 终态关联日志 | 页面回到主面板时无法判断 server、模型、工具或 socket 根因 | P0 ServerLogger 红测 | Logger seam |
| 3 | TCON-CTX-02 事务完整性 | 压缩若拆开 tool call/result，会导致错误恢复或重复动作 | P0 compaction 红测 | Journal/transaction seam |
| 4 | TCON-CTX-03 一次溢出恢复 | 无限 retry 会放大成本并遮掩结构问题 | P1 模型 loop 集成测 | Bounded loop |
| 5 | TCON-SEC-01 内容最小化 | 真实页面 observation 含表单和宿主页面信息 | P0 脱敏断言 | Logger / checkpoint schema |

## 业务与系统上下文

- 用户在同一 `workspaceId` 中连续完成关联页面任务；每项 run 的 `taskId` 与工具 `sessionId` 独立。
- SDK 提供当前 DOM observation 和工具结果；AgentCore 负责模型 ReAct、工作台状态和 gateway。
- 用户需要区分“任务已正常结束”“模型/工具失败”“socket 被释放”“等待人工接管”，而不是只看到面板回到开始状态。
- 当前模型 usage 已在协作面板显示，真实输入曲线显示单 run 内持续扩大。

## 测试覆盖大纲

| ID | 产物类型 | 状态 | 内容 | 来源 / 风险 |
| --- | --- | --- | --- | --- |
| TCON-CTX-01 | 测试条件 | 已有回归 | 任意长历史的下一轮模型输入仅由 checkpoint、recent complete transactions 与 latest observation 组成，并遵守估算 budget；tokenizer 级预算待补 | R-CTX-01；`tests/context-projector.test.ts` |
| TCON-CTX-02 | 测试条件 | 已有回归 | compact/tail 边界不拆开 tool call/result 或 action/result/reobserve 事务 | R-CTX-02；`tests/workspace-journal.test.ts` |
| TCON-CTX-03 | 测试条件 | 已有回归 | context-length 仅 compact-and-retry 一次，不重放工具；第二次仍溢出进入 `CONTEXT_EXHAUSTED` | R-CTX-03；`tests/context-bound-agent-loop.test.ts` |
| TCON-CTX-04 | 测试条件 | 基础回归 | 新 run 获得 workspace checkpoint，但必须观察新页面且不会使用旧 handle；更完整的跨 run 语义仍在项目级回归中维护 | R-CTX-04；`tests/workspace-journal.test.ts` |
| TCON-OBS-01 | 测试条件 | 已有回归 | run/tool/model/socket/terminal 事件共享关联键且能区分终态原因；真实页面样本待补 | R-OBS-01；`tests/server-observability.test.ts` |
| TCON-SEC-01 | 测试条件 | 已有回归 | 日志和 checkpoint 不包含页面正文、输入值、outerHTML 或 choices 内容；真实页面样本待复核 | R-SEC-01；`tests/server-logger.test.ts`、`tests/server-observability.test.ts` |
| TCON-CTX-05 | 候选测试点 | 后续候选 | provider usage 缺失时的估算准确度与过早/过晚压缩 | R-CTX-05；模型提供方差异 |
| TCON-CTX-06 | 候选测试点 | 后续候选 | summarizer schema 无效/网络失败时的用户可理解降级 | R-CTX-06；摘要依赖 |

## 产品风险

| ID | 风险 | 对用户的伤害 | 当前证据 |
| --- | --- | --- | --- |
| R-CTX-01 | 每轮持续携带历史 observation/tool output | 变慢、昂贵、context-length、后续任务中断 | 约 54k → 520k 的真实 token 曲线 |
| R-CTX-02 | 压缩破坏工具因果或最新页面事实 | 模型误判、重复操作、使用旧 handle | 页面操作属于异步协议事务 |
| R-CTX-03 | 长度错误无限重试或重放工具 | 重复宿主操作、不可控成本 | 当前需要明确失败边界 |
| R-CTX-04 | 过度清空 workspace 或跨 run 盲目继承 | 要么失去连续性，要么机械重复已完成动作 | 既有 workspace 需求 |
| R-OBS-01 | 服务端终态不可追踪 | 无法从“回到开始页”定位根因 | 用户 Console 截图 |
| R-SEC-01 | 为排障记录完整页面内容 | 业务数据泄露到服务端终端 | 真实 Maycur 页面 observation |

## 测试分析与设计

### P0-CTX-01：长历史有界投影

- 状态：构造至少 20 个通用 `observe/action/result` 事务，且最新 observation 与历史 observation 含不同 handle。
- 动作：请求下一次 `ContextProjection`。
- 观察位置：Projector 输出、模型调用 spy、`context.projected` 日志。
- Oracle：投影不含已压缩前缀的原 observation；token 不超过 `budget - reserve`；最新 observation 仍完整存在；日志清楚标明实际或估算来源。

### 当前执行证据（2026-09-15）

- `tests/context-projector.test.ts`：长历史有界投影和最新 observation 保留已回归。
- `tests/workspace-journal.test.ts`：action/result/reobserve 事务、checkpoint、batch 结果和跨 task 清理已回归。
- `tests/context-compactor.test.ts`：schema 校验摘要和无效摘要拒绝已回归。
- `tests/context-bound-agent-loop.test.ts`：一次 overflow compact-and-retry、二次溢出 `CONTEXT_EXHAUSTED`、工具完成后再投影已回归。
- `tests/server-logger.test.ts`、`tests/server-observability.test.ts`：白名单字段、JSONL 持久化、关联链、终态原因和 UNIQUE marker 不泄漏已回归。
- 最新全量结果：Vitest 478 passed / 2 skipped；Playwright 123 passed / 4 skipped；build 与 `git diff --check` 通过。此结果不等于 tokenizer 级预算或真实 Maycur UAT 通过。

### P0-CTX-02：工具事务不可拆分

- 状态：在压缩边界附近依次放置成功 action/result/reobserve 和失败 action/result。
- 动作：执行 tail 选择与 checkpoint 压缩。
- 观察位置：Journal sequence 与投影事务边界。
- Oracle：任意保留 action 必有对应结果；任意被压缩 action/result 整体被 checkpoint 覆盖；模型输入中不存在孤立结果。

### P0-OBS-01：终态日志可关联

- 状态：分别构造正常完成、模型异常、工具超时和 socket close。
- 动作：驱动现有 server / AgentCore 公共 seam。
- 观察位置：捕获的 JSONL stdout sink。
- Oracle：每条链具备可用关联键，最后一条 event 具有明确 terminal status/reason；四种终态不会共用模糊错误文本。

### P0-SEC-01：内容最小化

- 状态：工具结果包含唯一的任务原文、可访问名称、输入值、choices 与 outerHTML 标记。
- 动作：写 Journal、生成 checkpoint 输入并发出所有 debug 级日志。
- 观察位置：序列化 JSONL 和 compactor payload spy。
- Oracle：日志中不含任一唯一标记；checkpoint 输入只含 Spec 允许的结构化事实；最新 observation 送给主模型的行为另由 `P0-CTX-01` 验证，不混同为日志泄露。

### P0-CTX-04：跨 run 连续性不绕过 observe

- 状态：run A 形成 checkpoint；run B 使用相同 workspaceId 但页面 revision/handles 已变化。
- 动作：开始 run B。
- 观察位置：第一个模型工具请求、dispatch 记录与 projection。
- Oracle：projection 可含 run A checkpoint；run B 的第一个页面请求为 observe；不存在 run A handle 的 execute dispatch。

### P1-CTX-03：一次 compact-and-retry

- 状态：FakeModel 第一次返回可识别 context-length，第二次成功；另设连续两次错误样本。
- 动作：运行同一模型回合。
- 观察位置：模型调用次数、工具 dispatch 次数、`context.compacted` 与 terminal 日志。
- Oracle：第一样本仅调用模型两次且不多派发工具；第二样本恰好压缩/重试一次后以 `CONTEXT_EXHAUSTED` failed 结束。

### P1-CTX-06：摘要失败

- 状态：summarizer 超时或返回不合 schema 的结构。
- 动作：触发压缩。
- 观察位置：ServerLogger、AgentCore 终态和后续工具 dispatch。
- Oracle：记录 `context.compaction.failed`；不会以手写摘要继续，不会无限重试，也不会重新执行已经确认的工具。

## 探索性测试 charter

| Charter | 学习目标 | 操作 | 证据 / Oracle |
| --- | --- | --- | --- |
| CH-CTX-01 长表单 run | 测量真实页面 input 增长是否在压缩后回落并稳定 | 执行 10+ 次观察/选择/填写/验证 | 服务端 `context.projected/compacted` 事件与面板 usage；无 raw 内容日志 |
| CH-CTX-02 人工接管边界 | 检验 checkpoint 是否尊重人已经完成的操作 | 在选择控件打开、压缩前后各接管一次并继续 | 新 run/recovery 先 observe；后续动作针对接管后的 revision |
| CH-OBS-01 终态分类 | 建立“面板回到开始页”的诊断证据 | 分别模拟关闭 Runtime、拔掉 server、模型长度失败、工具无响应 | 每次都有不同 terminal event 与 reason，不从 UI 外观猜测 |
| CH-SEC-01 日志审阅 | 验证真实页面调试时日志不会泄露内容 | 以 `SERVER_LOG_LEVEL=debug` 执行真实任务并人工检索日志 | 不含页面正文、表单值、choices、outerHTML；允许无内容 token 指标，可按关联键串链 |

## 回归与自动化选择

- 纯模块单测：Journal、Projector、budget、transaction boundary、日志脱敏。
- AgentCore 集成测：bounded loop、一次 overflow recovery、人工接管恢复、terminal status。
- Server/WebSocket 集成测：socket close、tool timeout、关联键与 JSONL 顺序。
- 真实页面探索：只在 server 与 SDK 联通后执行，不以 fixture 通过替代。

## 执行证据

- 已有证据：真实协作截图显示单 run 输入从约 54k 增至约 520k tokens；浏览器端可见多次工具往返，但无服务端终态根因。
- 2026-09-01（P0-OBS-01 RED）：`rtk npm test -- tests/server-observability.test.ts` 真实失败，断言 Agent run 未产生任何 stdout JSONL（`[]`），确认问题是缺少服务端日志能力而非测试数据或 mock 配置。
- 2026-09-01（P0-OBS-01 GREEN）：新增最小 allowlist `ServerLogger` 后，`rtk npm test -- tests/server-observability.test.ts tests/tool-gateway.test.ts` 通过；正常终态记录 `run.started/run.terminal`，工具超时记录 `failureCode: TOOL_TIMEOUT`。测试以唯一任务标记断言输出不含任务正文。
- 2026-09-01（P0-CTX-02 foundation RED/GREEN）：`tests/workspace-journal.test.ts` 先因 `WorkspaceJournal` seam 缺失失败；最小 Journal 通过后，验证 action/result/following-observation 作为一个完整事务返回，未引入页面正文、元素、值或 choices 到历史记录。
- 2026-09-01（P0-CTX-04 RED/GREEN）：跨 run checkpoint 测试先因 `replaceCheckpoint` 缺失失败；实现后验证新 run 继承 checkpoint 但必须先写入新的 observation 才能派发动作，且最新 observation 来自新 run。
- 2026-09-01（P0-CTX-01 / P0-SEC-01 RED/GREEN）：`ContextProjector` seam 缺失时红测；实现后，20 个事务的投影按预算裁剪、保留最新 observation。后续唯一标记红测揭露 Journal 会原样保留上游附带的内容；改为字段白名单后，正文、可访问名称和输入值均不会进入 Journal-backed projection。
- 2026-09-01（P0-OBS-01 runtime RED/GREEN）：Runtime socket 起止事件和 task offer/accept/tool dispatch 均先以 stdout 空数组或缺少事件红测，再以最小 server lifecycle wiring 转绿。关联链只含 task/session/page/request/socket 标识和关闭码，不含浏览器 payload 或任务正文。

## 下一步

继续完成 Logger 的 runtime/socket/tool lifecycle seam 与 P0-SEC-01 allowlist 回归；随后为 Journal 接入跨 run checkpoint 和新的 observe-before-action 红测，再进入 Projector 的 P0-CTX-01。
