# 运行模式与独立 Gate

## Purpose

明确同页 Runtime 的 scripted、普通 Agent 与 JEV 三种执行模式如何接受输入、固定本次运行配置并共用页面执行能力，同时保留普通 Agent 的 ReAct 路径和 JEV 专用 PLAN/Dispatch 语义。Gate 是独立可关闭的服务端判断能力，不能借模式切换改变 SDK 职责，也不能用历史 Harness 兼容路径放宽正式 Runtime 的输入边界。

## Requirements

### Requirement: Explicit immutable run mode

每次 Runtime 运行 SHALL 显式选择 `scripted`、`agent` 或 `jev`，由服务端校验并绑定到本次 run；运行期间 MUST NOT 静默改变模式。结束后的新任务可重新选择。未知模式或不匹配的输入 SHALL 在信任边界拒绝；环境变量和 provider 配置不能覆盖用户显式选择。

#### Scenario: Agent 服务不可用

- **WHEN** 用户选择 Agent，但服务端没有可用的 Agent 配置
- **THEN** 请求明确失败，不转换为脚本任务，不使用 fixture 伪装为 Agent 成功。

#### Scenario: JEV 服务不可用

- **WHEN** 用户选择 JEV，但所选 JEV provider 或主模型配置不可用
- **THEN** 服务端明确报告不可用，不改变本次模式；配置可用提示不能作为远端探活结果。

### Requirement: Mode specific input boundary

`scripted` SHALL 接受用户显式提供的完整 JSON，经服务端 Demo 编译入口换取 `runRef`；Runtime `run.start` 只携带此不透明引用及运行配置。`agent` 和 `jev` SHALL 接受必填 `taskInput`、白名单模型及 boolean `thinking`，MUST NOT 接受脚本材料替代自然语言输入。SDK SHALL 仅收集并转发配置，不解析业务 FormSession 或保持模型状态。

白名单 SHALL 包含 `deepseek-v4-pro`、`deepseek-v4-flash`、`glm-5.3-flashx`、`mimo-v2.6-pro-ultraspeed` 和 `qwen3.8-flash`；模型标识 MUST 经共享协议校验后逐字传给对应 provider，MUST NOT 由 SDK 或浏览器改写。

#### Scenario: 脚本与任务混传

- **WHEN** Runtime run.start 同时携带 scripted 的 runRef 和 Agent/JEV 的 taskInput，或缺少所属模式必填输入
- **THEN** 严格 schema 拒绝请求，不猜测用户希望的模式。

#### Scenario: 用户选择智谱高速模型

- **WHEN** Runtime 以 `agent` 或 `jev` 模式提交 `model=glm-5.3-flashx`
- **THEN** 服务端接受该白名单模型并按智谱 provider 配置构造本次请求，不改变用户选择的 mode。

#### Scenario: 用户选择 MiMo 高速模型

- **WHEN** Runtime 以 `agent` 或 `jev` 模式提交 `model=mimo-v2.6-pro-ultraspeed`
- **THEN** 服务端接受该白名单模型并按 MiMo provider 配置构造本次请求，不改变用户选择的 mode。

#### Scenario: 未知模型被拒绝

- **WHEN** Runtime 提交不在白名单中的模型 ID
- **THEN** 共享协议拒绝请求，服务端不得猜测或替换成其他模型。

### Requirement: Normal agent remains ReAct

普通 `agent` 模式 SHALL 保留服务端 ReAct 推理与工具循环，并按当前结构化 AgentDecision 契约观察、选择动作、消费结果与恢复。它可共享完整页面事实、动作索引、机械执行及结果关联，但 MUST NOT 被强制套入 JEV 的 PLAN/Dispatch、局部候选阈值或 JEV 专用计划结构。

#### Scenario: 普通 Agent 使用共享执行

- **WHEN** mode 为 agent，且一个动作通过共享页面执行通道派发
- **THEN** 动作决策仍来自普通 Agent 路径，不要求先创建 JEV PLAN，也不以 JEV 的置信门槛替代 Agent 决策。

### Requirement: JEV dedicated plan and dispatch

`jev` 模式 SHALL 使用其专用 PLAN/Dispatch 组织任务材料与页面决策；JEV 的局部恢复与补充 SHALL 保持模式归属，MUST NOT 将意外穿透普通 ReAct 当成成功的正常协议。JEV 内部已知恢复缺陷 SHALL 保持开放并关联 JEV-R 与 TCON-JEV 条件，不因既有测试断言而写成合法行为。

#### Scenario: PLAN 或恢复发生错误

- **WHEN** JEV PLAN 无进展、失败或用户回答需要分类处理
- **THEN** 按 JEV 恢复契约停止、询问或修订材料；不能把错误吞入普通 Agent 循环并宣称 JEV 自主完成。

### Requirement: Independent optional action gate

Gate SHALL 是服务端独立能力，可通过每次运行的 `gateEnabled` 开启或关闭，并可应用于三种模式；省略该配置的当前默认值为 false。关闭 Gate SHALL 只关闭该判断层，MUST NOT 禁用 SDK 的技术校验或使 SDK 开始推断业务风险。模式、Gate 与模型选择 SHALL 是不同维度。

#### Scenario: 脚本模式启用 Gate

- **WHEN** 用户选择 scripted 且 gateEnabled 为 true
- **THEN** 脚本仍由确定性 runner 生成执行意图，Gate 可在服务端判断动作；不能将该运行记录为普通 Agent 或 JEV PLAN 模式。

#### Scenario: 关闭 Gate 的确定性验证

- **WHEN** 用户以 scripted 且 gateEnabled 为 false 执行确定性验证
- **THEN** 该执行不调用决策模型；其他模式的模型配置不改变脚本行为。

### Requirement: Per run model thinking and capability privacy

模型选择 SHALL 限于运行协议允许的模型，`thinking` SHALL 精确映射为所选 provider 支持的请求选项；对不支持关闭 thinking 的模型，服务端 SHALL 使用该模型可接受的 enabled 形态并保留这一能力事实。密钥与端点 SHALL 留在 AgentCore；健康响应只公开 `agentAvailable`、`jevAvailable` 等非秘密配置状态。SDK 输入模式不赋予浏览器模型调用职责。

`glm-5.3-flashx` MUST 使用智谱 OpenAI 兼容端点和独立服务端密钥，使用 enabled thinking 与 `reasoning_effort=low`。`mimo-v2.6-pro-ultraspeed` MUST 使用 `MIMO_API_KEY` 和 `MIMO_BASE_URL`，将开关映射为 `thinking.type=enabled|disabled`，并在结构化 AgentDecision 请求中使用 `tool_choice=auto`；默认端点为 `https://api.xiaomimimo.com/v1`。`qwen3.8-flash` MUST 使用百炼 provider 和 `DASHSCOPE_API_KEY`，将开关映射为 `enable_thinking`。provider 专用字段 MUST NOT 发送给其他模型；缺少所选 provider 密钥时 SHALL 明确报告配置缺失，MUST NOT 回退到其他 provider。

#### Scenario: Harness 选择思考模式

- **WHEN** M1 Harness 为本次 Agent 运行选择模型及 thinking
- **THEN** 服务端使用本次选项构造 provider 请求；脚本生成动作不使用这些推理设置。

#### Scenario: 选择 GLM-5.3-FlashX 但缺少智谱密钥

- **WHEN** 用户选择 `glm-5.3-flashx` 且服务端没有对应智谱密钥
- **THEN** 本次运行明确报告配置缺失，不暴露密钥、不静默改用 DeepSeek 或其他 provider。

#### Scenario: GLM-5.3-FlashX thinking 请求

- **WHEN** 用户选择 `glm-5.3-flashx`
- **THEN** 服务端发送该模型可接受的 enabled thinking 配置，请求不携带 disabled 形态。

#### Scenario: GLM-5.3-FlashX 使用轻度推理

- **WHEN** 用户选择 `glm-5.3-flashx`
- **THEN** 服务端发送该模型可接受的 enabled thinking 和 `reasoning_effort=low`，不发送 disabled 形态；其他模型的请求形态不受影响。

#### Scenario: MiMo thinking 开关

- **WHEN** 用户选择 MiMo 并分别提交 `thinking=true` 或 `thinking=false`
- **THEN** AgentCore 分别发送 `thinking.type=enabled` 或 `thinking.type=disabled`，请求不携带 GLM 专用 `reasoning_effort`。

#### Scenario: MiMo provider 密钥缺失

- **WHEN** 用户选择 MiMo 且 AgentCore 没有 `MIMO_API_KEY`
- **THEN** 本次运行明确失败，且不暴露密钥、不借用其他模型的密钥或端点。

#### Scenario: Qwen 选择思考模式

- **WHEN** 用户选择 `qwen3.8-flash` 并开启 thinking
- **THEN** AgentCore 使用百炼 provider、服务端 `DASHSCOPE_API_KEY` 和 `enable_thinking=true` 构造请求；DeepSeek、GLM、MiMo 的请求形态不改变。

#### Scenario: Qwen 关闭思考

- **WHEN** 用户选择 `qwen3.8-flash` 并关闭 thinking
- **THEN** AgentCore 使用同一 provider 发送 `enable_thinking=false`；不因 Qwen 的 provider 参数缺失而静默切换模型。

#### Scenario: Qwen provider key missing

- **WHEN** 用户选择 `qwen3.8-flash` 且服务端没有 `DASHSCOPE_API_KEY`
- **THEN** 本次运行明确报告 provider 配置不可用，不暴露 key，不回退到其他模型。

### Requirement: Thinking compatible tool binding

当本次运行开启思考模式，服务端 SHALL 使用 `auto` 绑定结构化工具，MUST NOT 发送 provider 在思考模式下拒绝的强制指定工具形态；关闭思考时 SHALL 保持强制指定工具。放宽绑定 MUST NOT 放宽结果要求：响应仍须包含恰好一个正确工具调用，否则按决策失败处理并走既有修复路径。

#### Scenario: 开启思考发起 Agent 运行

- **WHEN** 用户开启思考并发起 Agent 运行
- **THEN** Agent 决策请求使用 `auto` 绑定，运行不因强制绑定不兼容而失败；缺少正确工具调用的响应仍按决策失败处理。

#### Scenario: 关闭思考保持强制绑定

- **WHEN** 用户关闭思考并发起 Agent 运行
- **THEN** Agent 决策请求仍强制指定 `agent_decision` 工具，行为与本要求引入前一致。

### Requirement: Structured agent history remains provider neutral

Agent 多轮上下文 SHALL 继续由服务端从结构化观察、动作结果和用户输入投影生成；除非某个模型调用链显式回放上一轮 assistant 工具消息，否则 MUST NOT 为其伪造或改写 reasoning 字段。若未来引入原生 assistant/tool 消息回放，该实现 SHALL 按对应 provider 的要求保留 reasoning 元数据，并用回归验证第二轮调用不因历史字段缺失失败。

#### Scenario: MiMo 思考模式进入下一轮 Agent 决策

- **WHEN** MiMo thinking 开启且上一轮产生页面动作结果
- **THEN** 下一轮模型输入来自服务端结构化历史投影，不依赖丢失的上一轮 assistant 原文；模型可基于新观察继续决策。

#### Scenario: 无工具的普通回答

- **WHEN** MiMo 返回不含工具调用的普通 assistant 消息
- **THEN** 系统按既有 Agent 结果处理，不伪造 reasoning_content 或工具调用。

### Requirement: Optional recommendation does not invalidate a question

Agent 工具响应中的问答选项 SHALL 在省略 recommended 时按 false 解析；该默认仅表示不突出显示推荐，MUST NOT 补充选项标签、用户值或授权。显式非法类型 SHALL 仍被拒绝。

#### Scenario: MiMo omits non-recommended markers

- **WHEN** 有效 `agent_decision` 问答的非推荐选项未携带 recommended
- **THEN** 直接进入原用户问答流程，不因该字段启动 repair；显式推荐和选项内容保持。

#### Scenario: Invalid marker or ordinary text

- **WHEN** recommended 是字符串/null，或 provider 仅返回普通文本
- **THEN** 原结构校验或缺工具错误仍生效，系统不得将它们猜测为用户授权或页面指令。

### Requirement: Model observations correlate with local calls

Langfuse generation metadata SHALL 携带 localTraceId 和 callIndex；成功与失败的调用 SHALL 沿同一上报路径保留原始输入输出（按 capture 配置）、模型和失败阶段。验收 SHALL 使用部署支持的查询接口核对实收。

#### Scenario: Repair follows a rejected tool call

- **WHEN** 一次决策格式失败后发生 repair
- **THEN** 两次调用保留不同 callIndex/spanId 和各自输入输出，可与本地记录一一核对，不将 repair 计成重复上报。

### Requirement: Harness compatibility does not widen Runtime

M1 `/harness` SHALL 保留其历史调试边界，不向其 UI 承诺 JEV；正式 Runtime SHALL 使用严格 `run.start`。当前 HTTP Harness 仍接受缺少 options 的裸 FormSession 并应用 M1 默认设置，该现存兼容例外 MUST NOT 被解释为通用 Runtime 的业务输入协议或无需显式选模式的产品能力。

#### Scenario: 历史 HTTP 请求

- **WHEN** 旧 Harness 请求使用裸 FormSession
- **THEN** 该请求只在 M1 兼容路径解释，不能传入 Runtime WebSocket 或改变 Agent/JEV 的 taskInput 契约。

### Requirement: Validation distinguishes providers from stubs

默认自动验证 SHALL 保持无需真实模型配置的可重复回归；受控模型、mock 与 fixture SHALL 标明证据层级。真实模型验证 SHALL 显式启用，且不能把 Harness 的真实模型结果扩张为 Runtime、Maycur、App/H5 或全量 JEV 验收。

#### Scenario: 移动 Modal 回归通过

- **WHEN** scripted 在移动 viewport 完成同 document 两条 Modal 明细
- **THEN** 结果证明对应浏览器工具链，不证明真实 App WebView、语音输入或真实模型成功率。

## 来源与实现出入

主要来源为 2026-08-21 模式切换、模型思考配置与 M1 closeout 的设计/计划；当前代码核对 `src/shared/protocol.ts`、`src/shared/runtime-protocol.ts`、`src/server/server.ts`、`src/server/agent.ts` 及定向测试源。普通 Agent 保留、JEV 专用与 Gate 独立可关以本次用户约定为准。M1 closeout 的“已删除裸 FormSession”与当前代码不一致，已单独记录；TCON-JEV-04/05/08 曾因真实反例复开；9 月 28 日恢复计划已记机制修复和自动回归，真实完整任务验收仍未通过，详见 roadmap 及 recovery-acceptance 变更。规范不得把历史缺陷定义为正常行为。
