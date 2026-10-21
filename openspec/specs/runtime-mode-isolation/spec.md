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

#### Scenario: 脚本与任务混传

- **WHEN** Runtime run.start 同时携带 scripted 的 runRef 和 Agent/JEV 的 taskInput，或缺少所属模式必填输入
- **THEN** 严格 schema 拒绝请求，不猜测用户希望的模式。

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

模型选择 SHALL 限于运行协议允许的模型，`thinking` SHALL 精确映射为 provider 的 enabled/disabled 请求选项。密钥与端点 SHALL 留在服务端；健康响应只公开 `agentAvailable`、`jevAvailable` 等非秘密配置状态。SDK 输入模式不赋予浏览器模型调用职责。

#### Scenario: Harness 选择思考模式

- **WHEN** M1 Harness 为本次 Agent 运行选择模型及 thinking
- **THEN** 服务端使用本次选项构造 provider 请求；脚本生成动作不使用这些推理设置。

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
