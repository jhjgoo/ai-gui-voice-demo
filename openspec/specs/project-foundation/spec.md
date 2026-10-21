# 项目基础与双路线边界

## Purpose

保留 AI、GUI 与语音协作产品的长期方向，并明确当前独立 Demo 的正式同页执行架构、服务端与浏览器职责、平台扩展归属和证据边界。此规范只定义当前采纳的共同约束；M3、M4、I1、I2、M5 的未来交付及商业假设保存在 roadmap，不因历史计划勾选或演示通过而成为已实现能力。

## Requirements

### Requirement: Product route separation

系统 SHALL 保留嵌入式页面协作（Embedded Page Track）与独立标准表单（Managed Form Track）两条路线。嵌入式路线操作宿主拥有的真实 GUI；独立标准表单路线通过 Platform Connector 读取定义、候选并在用户确认后创建草稿。两路线可共享业务语义、候选、来源和填写依据，但 MUST NOT 互相冒充页面执行或业务验收证据。当前交付集中在嵌入式 Demo；I1/I2 尚未交付。

#### Scenario: Demo 证据进入路线决策

- **WHEN** Demo 宿主的主表与同 document Modal 完成填写
- **THEN** 该结果只计为对应 Demo 执行链证据，不证明真实 Maycur Adapter、Managed Form Connector、App WebView 或 Native Bridge 已交付。

### Requirement: Host owned form and same document runtime

正式嵌入式接入 SHALL 由宿主加载同一份 IIFE 并调用一次 `init()`；SDK 在当前 document 创建隔离的 Shadow DOM 协作 UI，直接观察并操作宿主 DOM。宿主 MUST NOT 被要求提供字段映射、业务回调、FormSession 同步、iframe 工具桥或页面工具执行。静态脚本与书签/扩展动态注入 SHALL 复用同一 Runtime。

#### Scenario: 正式脚本与动态注入

- **WHEN** 同一页面分别通过静态脚本或动态 script 启动 Runtime
- **THEN** 两种入口使用相同观察、动作和结果协议，表单状态仍由宿主维护，SDK UI 不直接改写宿主框架状态。

### Requirement: Harness remains a regression boundary

M1 的 SSE/HTTP、iframe 与 postMessage 链路 SHALL 只保留为 `/harness` 回归入口；纯宿主页 `/` SHALL 不导入 SDK 或创建工具桥，`/runtime` SHALL 作为加载同一 IIFE 的本地验收页。M1 的桥接协议、fixture 与旧包版本 MUST NOT 成为正式 SDK 接入要求。

#### Scenario: 读取 M1 设计实施新接入

- **WHEN** 历史 M1 文档要求宿主转发工具请求
- **THEN** 实施者只将其用于 Harness 回归，正式接入遵循同页 IIFE 与执行通道契约。

### Requirement: Server intelligence and SDK mechanical execution

AgentCore SHALL 拥有智能推理、任务解释、业务选择、规划、语义重试判断和执行协调；SDK SHALL 仅提供通用页面观察、技术动作执行、结果证据、协议校验与协作呈现。SDK MUST NOT 内置 LLM，MUST NOT 根据提交、删除、付款、审批、发送等文案作业务风险或是否执行的判断。页面可见属性及宿主声明可作为事实回传，业务判断及必要授权由 AgentCore 处理；SDK 仍须执行句柄、作用域、请求身份及技术可执行性检查。

#### Scenario: 页面出现高副作用文案

- **WHEN** 当前页面存在名为“提交”或“删除”的动作候选
- **THEN** SDK 将其作为当前页面事实提供给服务端，不用风险词黑名单替代业务判断；是否执行、询问用户或停止由 AgentCore 依据当前任务及授权决定。

#### Scenario: Gate 关闭

- **WHEN** 用户关闭独立 Gate
- **THEN** SDK 不接替 Gate 执行业务判断；运行仍遵守技术协议、宿主权限和已采纳的用户授权契约。

### Requirement: Runtime data ownership

Runtime 的服务端 SHALL 管理任务与运行状态，SDK SHALL 只上报页面事实与用户输入。通用 Agent/JEV 任务 MUST NOT 依赖完整 `FormSession`、业务 `fieldCode` 或平台名；脚本 JSON SHALL 由服务端 Demo Task Compiler 解析成执行意图，并以不透明 `runRef` 启动。当前 Runtime 协议 MUST NOT 恢复历史 `session.patch` 或把 SDK 变成业务会话写入者。

#### Scenario: 用户启动自然语言任务

- **WHEN** 用户选择 Agent 或 JEV 并填写自然语言任务
- **THEN** Runtime 发送任务输入和本次运行配置，服务端依据页面证据执行，不暗中注入 Demo FormSession 或用 URL 选择任务答案。

### Requirement: Adapter compiler and connector separation

浏览器 Page Adapter SHALL 只补充页面技术事实及通过 Core 原语执行的组件动作；服务端 Task Compiler SHALL 负责把脚本业务材料编译为页面意图，MUST NOT 直接操作 DOM；Managed Form 的 Platform Connector SHALL 承担外部表单定义、候选及草稿接口，不属于页面执行器。Adapter MUST NOT 持有 FormSession、决定业务候选、保存凭据或绕过技术执行边界。

当前代码已有受信 `platformAdapter.load`、`supplement/plan` 的 PageAdapter 扩展入口；它不是已交付的真实 Maycur Adapter。旧 manifest/apiVersion/observe/execute 插件设计 SHALL 作为 M3 待评估方案保留，不宣称是当前运行 API。

#### Scenario: 平台复杂控件需要增强

- **WHEN** 通用 Runtime 的真实失败证明需要特定组件适配
- **THEN** 页面事实和组件动作进入独立 Adapter，业务值选择仍在服务端；已发出的动作不能因 Adapter 失败再被 Generic 路径盲目补做。

### Requirement: User visible collaboration and evidence

协作 UI SHALL 呈现任务意图、已验证的动作结果、待补充问题与异常，不展示模型原始思维链或把未经校准的百分比当作产品可信度。用户 SHALL 能在宿主 GUI 查看和接管操作；SDK MUST NOT 锁定、回滚或自动覆盖用户修改。技术动作返回成功不等于整单业务正确或真实业务推广获准。

#### Scenario: 用户接管当前页面

- **WHEN** SDK 观察到 AI 动作窗口外的用户修改
- **THEN** 旧句柄失效，服务端接收用户事实并进入对应接管流程；恢复前必须重新观察，不能复用旧写入循环覆盖用户值。

### Requirement: Milestone and validation identity

项目 SHALL 保留 M1、M2a、M2b、M2C/M2D、M3、M4、M5、I1/I2 与 N-001、JEV-S0～S6、JEV-R0～R6、既有 TCON 标识及其历史追溯。JEV 专项阶段 MUST NOT 重定义项目里程碑或把性能推广完成作为 M3 的新增全局前置条件。验收 SHALL 区分确定性自动回归、真实 provider、真实浏览器与真实业务证据；本次文档迁移不新增运行通过证明。

#### Scenario: 专项测试完成

- **WHEN** JEV 受控测试或合成浏览器基准通过
- **THEN** 仅更新该层证据，M3 仍需真实 Web/App/H5 Spike，M4 仍需含确认、接管和返工的草稿保存人工时间测量。

## 来源与实现出入

来源逐份审查见 `openspec/migration/foundation-review.md` 与同名 JSON。主要依据为产品方向、双路线 Roadmap、零侵入设计，以及本次用户明确的 SDK/AgentCore/Gate 职责约定。代码核对包括 `src/web/main.tsx`、`src/web/sdk-runtime/iife-entry.ts`、`src/web/sdk-runtime/PageAdapter.ts`、`src/shared/runtime-protocol.ts`、`src/server/server.ts`、`src/server/agent.ts`。

README/CONTEXT 的“platformAdapter 不加载”、早期文档的 SDK 风险词拦截及 Runtime FormSession 快照不是本规范契约。当前采纳约束不表示所有旧实现缺陷已修复；真实页面、权限/审计/持久化及后续里程碑见 `openspec/roadmap.md`。
