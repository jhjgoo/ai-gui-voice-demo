# AI + GUI Demo 双路线 Roadmap

> 当前实现状态以 [`CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md) 为准；本文保留路线决策和历史阶段定义。

> 2026-09-22 补充：新增[共享页面执行与 JEV 自主推进专项](2026-09-22-shared-page-execution-jev-autonomy-design.md)，内部步骤命名为 JEV-S0～JEV-S6，不重定义下方 M1～M5、I1/I2，也不新增“专项全部完成才能进入 M3”的门槛。范围映射、输入约定/授权机制的历史差异和跨文档扩展见该设计第 0 节；本表既定真实 Web/H5 Spike 与 M4 草稿人工时间指标保留。

- 日期：2026-08-24
- 状态：M1、M2a、M2b 已完成既定自动验收；M2 后的通用 Runtime、fallback/handoff、workspace/context、observability、structured Agent loop、任务来源路由、启动超时、锚定问题、高副作用授权确认和页面加载等待稳定化增量已进入自动回归。当前尚未进入 M3 真实 Maycur Adapter Spike。
- 本轮替代：原 M2 的“宿主 iframe 协作”假设

## 目标

AI 不替代表单，而是在用户持续可见、可修改的 GUI 上减少查找、复制、录入与返工。产品保留两条独立验证路线：

1. **嵌入式页面协作（Embedded Page Track）**：SDK 在已有页面内感知、引导和操作真实 DOM。
2. **独立标准表单（Managed Form Track）**：产品渲染自己的标准表单，并经平台连接器读取数据、创建草稿。

两条路线共享 `FormSession` 的业务语义、候选、来源和填写依据；不共享页面执行机制，更不能相互替代。

## 已确认架构边界

```mermaid
flowchart LR
    U[用户] --> MA[Main Agent]
    MA -->|已确认信息| AC[AgentCore]
    AC -->|WebSocket 下发命令| SDK[同页 SDK Runtime]
    SDK -->|感知/操作| DOM[宿主 DOM]
    SDK -->|工具证据、用户事实| AC
    SDK -->|Shadow DOM| UI[协作 UI]
```

- Main Agent 只负责业务澄清与生成已确认的 `FormSession`。一旦交给 AgentCore，后续表单执行不再依赖 Main Agent。
- AgentCore 是唯一的 `FormSession` 真相、推理循环、执行状态机与工具命令拥有者。
- SDK 不运行 LLM；它只在当前页面执行通用 DOM 能力、呈现协作 UI、回传工具证据与用户事实。
- 宿主只加载 SDK 并调用一次 `init()`。它不提供字段映射、业务回调、iframe 工具桥或会话状态。
- SDK 主动建立带短期 bootstrap token 的 WebSocket，但仅用于建立受认证执行通道；执行控制权始终从 AgentCore 向 SDK 下发。SDK 不轮询会话。
- 用户点击 SDK 的「开始协作」后，当前页才注册为唯一 Active page。AgentCore 先发 `task.offered`，用户接收后才分配会话和页面动作。
- 最终提交、审批、付款、发送、删除等不可逆动作始终禁止。用户在原生页面最终提交。

## 路线 A：嵌入式页面协作

| 阶段 | 范围与交付 | 进入/完成条件 |
| --- | --- | --- |
| **M1：页面工具 Harness** | `FormSession → AgentCore → SSE/HTTP → iframe → PageRuntime → Demo 表单`；脚本验证与 Agent 推理可切换；桌面与移动同 document Modal 的确定性验证；提交拦截。 | **已完成。** 仅保留回归价值，不构成生产接入架构。 |
| **M2a：零侵入 SDK Runtime** | 同页 IIFE SDK、Shadow DOM 根节点、认证 WebSocket、Active page 注册、`task.offered/accepted`、最小任务状态、AgentCore 向 SDK 下发 `observe/execute`。 | **已完成自动验收。** 同一 Runtime 可被正式 `<script>` 加载和书签动态注入；默认宿主不导入 SDK、不创建桥、不发送业务消息；M1 移至 `/harness`。 |
| **M2b：协作交互** | 可验证活动流、少量候选快捷确认、复杂候选的页面内引导、暂停/继续和用户接管。 | **基础能力已完成自动验收。** 当前 Runtime 使用通用页面事实、候选确认、WorkspaceJournal 与状态协议；不在 SDK/Generic Runtime 中使用 `session.patch` 进行业务字段写入。 |
| **M3：Maycur Adapter Spike** | P0 只开放 `Platform Adapter` 插件。验证真实 Maycur Web/H5 的动态表单、主表、全屏 Modal、稳定定位和字段语义。 | Web 和 App/H5 都完成代表性主表与顺序 Modal 明细 Spike。它只回答可适配性，不承诺全量单据。 |
| **M4：Maycur 费用报销可用化** | 基于 M3 成功路径收敛费用报销 Adapter：主表、费用明细 Modal、填写、保存草稿、失败后用户接管。附件只提示/关联，不自动上传。 | 在同信息条件下，达到草稿保存的总人工时间比人工填写减少至少 30%；最终提交仍由用户完成。 |
| **M5：语音输入** | 实时 ASR 只把最终转写映射为 M2b 的文字输入、候选确认与字段修改。 | M4 的效率与可用性通过后再排期；语音不获得额外页面或提交权限。 |

### M2 的交互与状态边界

- Web 使用 SDK 注入的侧栏；App/H5 使用底部展开容器。两者都在 Shadow DOM 内，不要求宿主改版。
- 候选数不超过 4 个且判断简单时，在协作容器中提供快捷选择；候选更多或依赖当前字段上下文时，SDK 引导用户到原生字段/选择器，而不是在协作区复制业务组件。
- SDK 展示意图、已验证的页面操作、结果、候选与异常；不展示模型内部思维链。
- 无 Adapter 时，SDK 上报的是「页面已被用户修改」及页面元素事实，不能臆造 `fieldCode`。有 Adapter 后才可将该动作映射为平台字段语义。
- 用户接管立即使现有页面句柄失效并暂停 AgentCore；恢复前必须重新观察。SDK 不能锁住表单，也不能继续覆盖用户修改。

### M3 的插件边界

`Platform Adapter` 是 SDK 可加载的受信 JavaScript 插件，不是 AgentCore 工具集。它只补充真实页面的字段定位、Modal 生命周期、可见校验错误、稳定信号和必要的专用组件动作。它不能拥有 `FormSession`、决定业务候选、保存 Token/Cookie、绕过 SDK Safety Gateway 或触发最终提交。

M2a 不加载 Adapter。M3 首次引入 Maycur Adapter；未知页面继续使用 Generic DOM Runtime，不承诺业务流程稳定完成。

## 路线 B：独立标准表单产品

| 阶段 | 范围与交付 | 与路线 A 的关系 |
| --- | --- | --- |
| **I1：外部平台契约 Spike** | 验证读取表单定义、候选与创建草稿的最小 `Platform Connector`。初版 Maycur Connector 可以适配 MCP，后续可替换为开放接口。I1 不做标准表单 UI。 | M3 产出的字段/子表单事实可约束契约；I1 不依赖 M4 完成。 |
| **I2：Maycur 专用标准表单** | 渲染 Maycur 专用标准表单，展示 AI 填写主体、离散可信状态和可验证填写依据；用户确认后经 Connector 创建 Maycur 草稿。 | 与 M4 并行验证不同的产品交互路径。多平台通用渲染只在 I2 证明价值后再讨论。 |

最小 Connector 契约：

```text
getFormDefinition(platform, formType) → FormDefinition
getCandidates(query)                  → CandidateOption[]
createDraft(confirmedFormData)        → platformDraftId, openUrl?
```

## 路线依赖与不做事项

```text
Embedded: M1（完成） → M2a（完成） → M2b（完成） → M2 稳定化（自动回归完成，真实 UAT 待补证） → M3 → M4 → M5
                                                                                                  │
Managed:                                                                                          └──→ I1 → I2
```

当前不承诺：自动上传附件、自动最终提交、生产权限/灰度/审计、第二个外部平台、多平台标准表单抽象、SDK 轮询会话、SDK 内 LLM、宿主业务回调或跨页面执行。

## 验证与决策记录

| 决策 | 结论 | 原因 |
| --- | --- | --- |
| M1 的定位 | 历史 Harness | 已验证工具链，但其 iframe 桥要求宿主协作，违背零侵入目标。 |
| M2 传输 | SDK 主动连 WebSocket，AgentCore 下发 | 当前 DOM 环境必须直接执行动作；同时保持 AgentCore 的控制权与会话真相。 |
| 会话真相 | AgentCore 单写 | 避免 SDK、宿主与 AgentCore 写入同一份会话造成竞态。 |
| 宿主接入 | 脚本加载 + 一次 `init()` | 降低客户页面改造成本，保证正式脚本和书签复用同一 Runtime。 |
| 语音时机 | M5 | 语音只是输入提速，不能掩盖 GUI 协作和真实页面尚未验证的风险。 |
| M4 目标 | 费用报销草稿保存 | 高频、明细量大，且保留用户最终提交的财务责任边界。 |

## 下一步

M2a 与 M2b 的历史执行记录分别见 [M2a 零侵入 Runtime 计划](../plans/2026-08-24-m2a-zero-intrusion-runtime.md) 和 [M2b 协作交互计划](../plans/2026-08-24-m2b-collaboration-interaction.md)。M2D、fallback、handoff、workspace/context、observability、compact workbench、structured Agent loop、任务来源路由、启动超时、锚定问题、高副作用授权确认与页面加载等待的当前状态见 `CURRENT-BASELINE-2026-09.md`。

进入 M3 前只保留两类收口动作：补真实模型与真实 Maycur 页面的人工 UAT 证据，冻结 Adapter Spike 的最小范围和判定依据。语音留在 M5。
