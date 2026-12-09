# SDK 注入、启动与本地诊断

## Purpose

明确书签、静态脚本和本地验收页复用同一 IIFE 的接入方式，规定用户启动、鉴权例外、开发构建一致性与浏览器诊断边界。此能力保持零侵入宿主接入，不把 Demo 便利设置视为生产认证，也不把进程启动或历史测试记录当作当前运行证据。

## Requirements

### Requirement: One Same Document Runtime Artifact

正式脚本、动态书签和 /runtime SHALL 加载同一 ai-page-runtime.iife.js 并调用 init，在宿主同一 document 注入单一 Shadow DOM 根，不要求 iframe、宿主工具桥、业务回调或字段映射。重复 init 返回当前实例；destroy 清理实例及运行资源。

#### Scenario: Bookmark is clicked twice

- **WHEN** 同一 document 已有活动 Runtime，再次加载或调用 init
- **THEN** SDK SHALL 保持一个活动根和实例，不重复连接、注册或启动任务。

### Requirement: User Initiated Channel Lifecycle

SDK 初始化 SHALL 只显示收起启动器；用户展开并明确开始任务后才建立执行通道。收起界面与暂停/取消任务是不同动作。task.offered 在同次开始授权内自动接受，不增加第二个“接收并执行”按钮。输入模式与新 run 规则见 runtime-mode-isolation；工作台与问题层见 collaboration-interface。

#### Scenario: User only opens the launcher

- **WHEN** 用户展开设置但未开始任务
- **THEN** SDK MUST 不建立任务执行连接或自动填写页面。

#### Scenario: User closes an active panel

- **WHEN** 任务执行中用户收起协作 UI
- **THEN** Runtime SHALL 保留运行和状态，重新展开可继续查看；不得将关闭 UI 当作取消。

### Requirement: Distinct Host Demo and Harness Entrypoints

默认 / SHALL 为纯宿主；/runtime SHALL 先渲染宿主再动态加载构建 IIFE，加载失败显示可读错误；/harness 保留 M1 iframe 回归且不是正式接入约束。宿主 Demo 页面可提供显式任务输入，但通用 IIFE 不得嵌入 fixture 业务答案或 runtime-scenario 伪交互。

#### Scenario: Plain host opens without injection

- **WHEN** 用户打开 / 且未主动注入 SDK
- **THEN** 页面 SHALL 不创建 Runtime 根、WebSocket 或 iframe 工具桥。

### Requirement: Explicit Demo Authentication Exceptions

AgentCore SHALL 默认校验 Runtime 路径、Origin 与 Token；仅 DEMO_RUNTIME_AUTH=disabled 可免 Token。仅同时满足该开关和 DEMO_ALLOW_ANY_ORIGIN=1 才允许本机 Demo 任意 Origin 与 HTTP CORS 星号。SDK 只透传可选 Token，不读取服务端环境开关，不以 NODE_ENV 自动放宽认证。

#### Scenario: Only one permissive switch is set

- **WHEN** 只设置任意 Origin 开关，或只设置免 Token 开关
- **THEN** 任意 Origin SHALL 仍不获准；Token 校验仅在免 Token 开关明确开启时放宽。

#### Scenario: Production bootstrap is used

- **WHEN** 未启用本机 Demo 例外
- **THEN** 接入 SHALL 使用受校验的 Token；当前环境 Token 比较器仅验证配置长度与相等，生产用户、页面范围和过期时间须由 validateBootstrapToken 集成，不能宣称内置已覆盖。

### Requirement: Credentials Remain Transient and Redacted

bootstrapToken SHALL 在鉴权后即时以内存传给 init，不写静态源码、前端配置、持久化存储或日志。SDK 无 Token 时不追加 token query，有 Token 时保留其它 URL 参数；当前 WebSocket query 传输要求网关和代理脱敏。

#### Scenario: Debug connection includes a token

- **WHEN** 开启 debug 并建立带 Token 的 WebSocket
- **THEN** SDK MUST 不输出 bootstrapToken 或完整 query；远端日志不得因调试需求保留凭据。

### Requirement: Trusted Local Adapter Loading

init SHALL 支持宿主受信配置的 platformAdapter.load，通过当前 document 的加载缓存与失败隔离接入 Page Adapter；AgentCore 不得指定任意模块 URL。加载失败只禁用当前文档的 Adapter 并保留 Generic 路径。该缝已在代码中存在，不等于真实 Maycur Adapter 已交付。

#### Scenario: Demo adapter is selected by fixture URL

- **WHEN** /runtime 使用 adapter=demo
- **THEN** 宿主 SHALL 仅选择已编译的本地受信配置，不把 URL 值当远程代码地址；Demo Adapter 不进入正式 IIFE。

### Requirement: Reproducible Development Processes and Bundle

npm run dev SHALL 管理 AgentCore、IIFE watch 与 Web 服务，等待新 IIFE 产物后提供 Demo 页面，并在退出/子进程异常时清理本次进程组。旧项目进程仅在身份和 cwd 可确认时回收；其它项目端口占用必须明确失败而非强杀。直接分开启动服务时仍需要先构建 IIFE。

#### Scenario: Port belongs to another project

- **WHEN** 开发端口由非本项目进程监听
- **THEN** 启动器 MUST 报告端口/PID 并退出，保留外部进程。

#### Scenario: Shared protocol changes during development

- **WHEN** SDK 源码更新
- **THEN** IIFE watch SHALL 生成新构建，浏览器刷新后使用相同协议版本；构建刷新不得替代双方严格消息校验。

### Requirement: Local Opt In Diagnostics

init.logLevel SHALL 支持 silent/error/debug，默认 silent。error 输出安全失败诊断，debug 在当前页面 Console 的 [MaycurAiRuntime] 前缀下输出事件、技术状态、句柄、数量及分段耗时；日志不得改变执行语义、重试或等待策略。日志边界 MUST 对页面内容、输入值、原始 DOM/HTML、请求材料及自由文本错误进行脱敏，包括注入的自定义 logger；不得因 debug 显式开启而绕过该边界。

#### Scenario: Operator diagnoses an unclickable element

- **WHEN** debug 模式下目标无法操作
- **THEN** SDK SHALL 输出可用的技术标签、状态、rect、样式与安全命中摘要，保持原结果语义；silent 模式不得输出这些诊断。

#### Scenario: Input or thrown error contains page content
- **WHEN** 观察、动作、回执或错误包含用户输入或页面原文
- **THEN** Console 和自定义 logger 均不收到原文，日志保留排障所需的技术事件与结果状态。

### Requirement: Independent platform adapter artifact delivery

仓库构建流程 SHALL 将 Maycur Web Adapter 打包为独立于 `ai-page-runtime.iife.js` 的静态产物（如 `dist/maycur-page-adapter.mjs`），确保通用 SDK IIFE 不内联任何每刻平台专用选择器或组件适配代码；宿主集成与本地开发/书签调优入口 SHALL 仅通过受信 `platformAdapter.load` 回调按需加载该独立产物，禁止由 AgentCore 或远端消息动态下发 Adapter URL 或代码。

#### Scenario: Generic IIFE bundle is verified for platform isolation

- **WHEN** 执行项目构建并检查 `dist/ai-page-runtime.iife.js` 与独立 Adapter 产物
- **THEN** 通用 IIFE 产物 MUST 不包含 Maycur Adapter 专用标识或规则，独立 Adapter 产物可被标准模块加载并导出合法的 `PageAdapter` 契约。

#### Scenario: Adapter artifact fails to load in host browser

- **WHEN** 宿主配置的 `platformAdapter.load` 因网络失败或资源不可达而拒绝
- **THEN** SDK SHALL 不阻断启动器与任务执行，自动降级至 Generic DOM 路径并在当前文档内不重复重试加载。

## Migration and Evidence

继承 M2a/M2b 启动边界，旧 V2 page.register.execution 由 V3 run.start 及服务端脚本 runRef 取代。静态依据为 package.json、scripts/dev.mjs、iife-entry.ts、PageAdapter.ts 与 README 的接入示例；README 中“platformAdapter 尚不加载”与代码不符，本规格明确修正。文档迁移未启动、重启服务或运行产品测试。
