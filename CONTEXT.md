# Ubiquitous Language

> 本页是术语表。活动变更的唯一清单见 [OpenSpec 项目入口](openspec/README.md)，现行架构与冲突裁决见 [project-context](openspec/project-context.md)，未交付能力见 [roadmap](openspec/roadmap.md)。[九月基线](docs/superpowers/CURRENT-BASELINE-2026-09.md) 仅为历史快照。

- **M1 Harness**：已经完成的技术验证链路：`AgentCore → SSE/HTTP → iframe → postMessage → 宿主 PageRuntime`。它证明页面工具、Modal 与模型/脚本模式可以工作；它不是后续嵌入式产品架构，也不得作为宿主接入约束。
- **Embedded page collaboration route**：SDK 在目标页面的同一 `document` 中运行，通过 Shadow DOM 注入自己的协作 UI，并直接感知与操作宿主 DOM。宿主只加载 SDK 并调用一次 `init()`，不提供字段映射、业务回调、会话状态或 iframe 工具桥。
- **Execution Channel**：SDK 主动建立、正式环境带 bootstrap token 的 WebSocket。它是 AgentCore 向当前页面下发页面工具命令、SDK 回传工具证据和用户事实的唯一运行时通道；不是 SDK 轮询会话的机制。
- **Demo runtime auth**：仅当本机 AgentCore 显式设置 `DEMO_RUNTIME_AUTH=disabled` 时，Runtime WebSocket 可在通过 `allowedOrigin` 校验后省略 Token 的演示开关。它不是生产鉴权策略；移除该开关后，当前默认校验器只比较长度至少为 32 字节的环境 Token。生产必须通过 `AgentServerOptions.validateBootstrapToken` 接入用户、页面范围和过期时间校验。
- **`/runtime` acceptance route**：本地 M2b 验收页。它渲染 Demo 宿主表单，再动态加载构建好的 IIFE，模拟书签已执行后的收起悬浮启动器；点击启动器才显示 SDK 协作浮框。它证明零侵入注入路径，但不是每个宿主都必须实现或暴露的接入路由。
- **Active page**：用户在 SDK 入口中明确选择「开始协作」后注册为当前会话唯一可执行页面。同一会话没有已确认的 Active page 时，AgentCore 不得下发页面动作。
- **RuntimeSession**：AgentCore 在 Runtime 内仅保存的运行态，只有 `sessionId/revision/status`。它不包含表单字段、平台名或业务规则。
- **Demo Maycur FormSession**：仅供服务端 Demo Maycur Adapter 解析的脚本输入。它不进入 AgentCore、Runtime WebSocket 或 SDK IIFE。
- **Task offer**：用户点击开始后，AgentCore 发送的任务摘要。正式 IIFE SDK 展示摘要并自动发送 `task.accepted`，不要求用户二次接收；服务端收到接收消息后才向当前 Active page 下发通用页面工具命令。
- **User takeover**：SDK 检测到用户在 AI 动作窗口外修改宿主 DOM 后上报交互元数据的事实。它会使当前页面句柄失效、进入 `waiting_user` 并要求重新观察；Generic Runtime 的恢复只能 observe-only，不得上报变更字段值或业务 `fieldCode`，也不得产生 `session.patch`。
- **Scripted validation**：不调用模型的确定性执行模式，用于验证 `FormSession → 页面工具` 的回归链路。
- **Agent inference**：由 AgentCore 中已配置的 LLM 提供商决定工具调用的模式，用于评估真实模型的延迟、工具调用数与失败模式；未配置时不得降级伪装为脚本执行。SDK 内没有 LLM。受控 E2E 与真实模型完整任务分别取证，覆盖边界见 [TCO](testing/TCO.md)。
- **Structured Agent Decision**：Agent 模式下模型返回的唯一高层决策对象，包含上一步评价、记忆、下一步目标和 `actions/ask_user/waiting_user/ready_for_submit/wait_page` 等决策。AgentCore 负责校验、修复一次、编译为 Runtime 原子/批量动作或恢复流程；脚本模式不创建该决策。
- **wait_page**：页面外壳已出现但任务预期内容可能仍在异步加载时，Agent 先做有界等待并重新观察的决策。它不是 `network idle`，也不能替代 Runtime 对初始空内容的短重扫。
- **Anchored User Question Layer**：独立于协作工作台的页面问题层，按目标控件几何位置自适应展示业务问题或操作确认；工作台只保留状态、历史和保留区域，不承载问题选项。
- **Action authorization question**：AgentCore 在服务端执行边界要求用户确认当前动作时生成的业务化问题。用户看到目标按钮和「暂不提交／确认提交」等业务选项；SDK 呈现问题并回传回答，不做业务风险判断。协议恢复依赖稳定 option id，不依赖展示文案。
- **RuntimeExecutionOptions**：SDK 浮框提供的本次任务输入。`scripted` 使用 `{ mode: 'scripted', formSession }`，其中 `formSession` 是用户显式填写的 JSON 字符串；`agent` 和实验性 `jev` 使用 `{ mode, model, thinking, taskInput }`，其中 `taskInput` 是必填自然语言任务描述。两类输入都可携带 `gateEnabled` 和 `jevModel`。SDK 将它转为 `run.start`；脚本 JSON 只提交给 Server 取得不透明 `runRef`，SDK 不解析模型、不推理也不保留模型状态。Agent 运行没有服务端 Fixture 兜底。
- **M2a zero-intrusion runtime**：已完成自动验收。它把 M1 的 iframe/桥替换为同页 IIFE SDK、受认证 WebSocket 和 AgentCore 下发的页面工具通道；默认 `/` 宿主不导入 SDK，`/harness` 才保留 M1 回归桥。它不实现语音、Adapter 和字段业务映射。
- **M2b collaboration interaction**：已完成基础自动验收。在 M2a 通道之上使用同一个 SDK Shadow DOM root 提供悬浮协作 UI、可验证活动流、候选快捷确认、复杂候选页面引导、暂停/继续/取消和用户接管。当前实现继续使用通用页面事实、WorkspaceJournal 与 Runtime 状态协议；普通 Runtime 不按 URL、页面名称或预置 Demo 数据构造业务候选，也不使用 `session.patch` 把页面事实臆测为业务字段。SDK 仅呈现 `RuntimeExecutionOptions`，不显示模型原始思维链，也不实现语音。浮条/工作台的九月历史说明见 `docs/superpowers/CURRENT-BASELINE-2026-09.md`；现行职责见 [project-context](openspec/project-context.md)。
- **Generic resume boundary**：没有 Adapter 的 Generic Runtime 在用户接管后只能重新观察，并保持 `waiting_user`；它不能恢复已中止的脚本/模型循环、自动下发新写操作或把页面元素臆测为 `fieldCode`。稳定字段语义和安全局部续填属于 M3 Adapter。
- **M3 Maycur Adapter Spike**：用独立、JavaScript 可加载的 Maycur Adapter 验证真实动态 Web/H5 表单、全屏 Modal、稳定定位与字段语义。Adapter 只补充页面事实和必要的页面操作，不拥有 `FormSession`。
- **M4 Maycur usable integration**：将 M3 证明的稳定路径收敛为费用报销的可用集成，完成填写与草稿保存；最终提交始终是用户在真实页面上的可见动作。
- **M5 voice input**：实时 ASR 只作为 M2b 已有确认与修改交互的输入方式，不能绕过候选确认、接管或提交边界。
- **M2D reliable PageController**：承接 M2C 后的通用 DOM 可靠性里程碑。SDK 以动态 `availableActions` 描述当前节点可做的技术动作，绝不以 ARIA role 静态推断“容器不可点击”；`ExpectedEffect` 是 AgentCore 下发、SDK 仅回传的可选 DOM 证据，不是业务字段规则，`not-observed` 不能否定已经成功的原子动作；AgentCore 必须依据同一结果的新 observation 决定下一步。
- **Generic DOM Affordance Runtime**：页面内 IIFE 的无业务 DOM 发现与执行内核。它只依据 Web Platform、composed tree、surface、结构和命中证据，为每个动作输出 `native/declared/inferred` Affordance；不认识平台、字段、表单或业务词。
- **Maycur Page Adapter**：M3 待验证的浏览器侧 Maycur 专属适配包设计。它拟将 Maycur 组件和可见状态补充为页面事实，通过 SDK Core 执行动作，不持有 `FormSession`；真实 Maycur 适配尚未交付。
- **Maycur Task Compiler**：服务端 Scripted 路径的 Maycur 专属编译器。它把 `FormSession` 编译为页面意图，不直接访问或操作 DOM。
- **Component Driver**：M3 Maycur Page Adapter 的组件适配设计术语，不代表现行已交付能力。原无消费者的 `component-drivers.ts` 已移除；后续实现沿现行 PageAdapter 契约验证，不恢复占位接口。
- **Demo Page Adapter**：仅用于 `/runtime` adversarial fixture 的 Page Adapter 契约仿真包。Agent 与 Scripted 共同使用它测量 Adapter uplift；它不读取 `FormSession` 或任务答案，不进入正式 IIFE 构建，也不代表 Maycur Adapter 已完成。
- **Platform Adapter**：通过宿主 `platformAdapter.load` 加载的可选 `PageAdapter`。现行接口以 `supplement` 补充页面事实、以 `plan` 提供动作计划，SDK 负责加载、机械执行和读回；业务风险判断仍由 AgentCore 负责。加载失败时使用通用 Runtime，不代表真实 Maycur Adapter 已交付。
- **Platform Connector**：独立标准表单路线的服务端契约，用于读取外部表单配置/候选并创建草稿。它与 Embedded route 的页面执行机制无关。
- **Draft creation**：在用户确认后创建平台草稿的写入，和最终提交严格区分。
