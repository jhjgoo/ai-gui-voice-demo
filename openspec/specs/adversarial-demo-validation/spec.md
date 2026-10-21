# 复杂页面靶场与独立验收

## Purpose

让本地复杂表单、Demo Adapter 与黑盒 benchmark 为通用 DOM 能力提供可复现证据，同时防止预填答案、组件内部 API 或确定性模型桩被误认为真实智能能力。保留 P0 工程门槛及原项目里程碑，明确 fixture 通过不能代替真实 Maycur、App/H5 或业务效率验收。

## Requirements

### Requirement: Explicit Fixture Configuration

/ 与 /runtime SHALL 采用一致 fixture/adapter 参数语义，默认 baseline/off；adversarial 选择复杂 Ant Design 差旅页，adapter 仅允许 off/demo 的受信配置。baseline 保留原生表单回归，页面显示当前配置。fixture 参数只选择宿主实现，不是 Runtime 智能规则。

#### Scenario: Complex fixture is opened without SDK

- **WHEN** 用户打开 /?fixture=adversarial&adapter=off
- **THEN** 宿主 SHALL 显示复杂页面且不自动注入 SDK；同样参数的 /runtime 增加动态 IIFE 入口。

### Requirement: Realistic Complex Host Behavior

adversarial SHALL 使用真实组件行为覆盖 Portal、虚拟候选、树/级联、Drawer/Modal、受控输入、日期范围、异步保存和关联字段；不得为便于 SDK 执行虚构 ARIA 或直接开放组件 state 写入口。差旅专有字段、计算、校验及错误显示只属于 Demo 宿主或编译器，不进入 SDK 协议。

差旅 fixture MUST 保留标题、法人、部门、成本中心、至少一段行程、至少一条费用、收款对象与账户的必填合同；结束不得早于开始、目的地不得等于出发地。飞机/高铁/自驾分别显示航班号/车次/里程，国际差旅显示国家地区、币种与汇率；收款对象切换时账户候选联动。费用发生日必须在关联行程内，票据金额不超本币金额，缺票需无票原因，冲销不超借款余额或费用合计，分摊合计 100%。这些是 Demo 页面 oracle，不是 SDK 风控规则。

#### Scenario: Travel data violates a host rule

- **WHEN** 行程时间逆序、费用日期超出关联行程、票据金额超限、冲销超过余额/费用或分摊合计不为 100%
- **THEN** 宿主 SHALL 显示真实校验反馈；Agent 只能从新观察理解并处理，SDK 不计算或纠正业务规则。

#### Scenario: Host calculates totals

- **WHEN** 原币金额、汇率、借款冲销或个人承担发生变化
- **THEN** Demo SHALL 在宿主状态中计算本币金额（两位小数）与 max(费用合计−冲销−个人承担, 0)，并让可见值及独立验收状态一致。

#### Scenario: Manual attachment is outside the automatic task

- **WHEN** 用户需要新增本地附件
- **THEN** fixture SHALL 保留人工 Upload 入口；默认自动任务通过既有票夹关联，不宣称 IIFE 可绕过浏览器文件选择权限。国际差旅、分摊和协作备注作为独立场景验收，不因存在组件就计入默认任务通过。

### Requirement: Task Compiler and Adapter Cannot Read Answers

Scripted SHALL 在服务端 Demo 编译器把显式 FormSession/TravelExpenseSession 转为页面意图，依据最新公开观察定位；Agent 以用户任务和页面事实决策。两者共用 Core 原语及 Demo Page Adapter 的真实 DOM 补充。Adapter 不得读取 FormSession、taskInput、__DEMO_ACCEPTANCE_STATE__、预期答案或直接调用 React state。

#### Scenario: Controlled rerender replaces a field

- **WHEN** 任一原语之后控件重渲染
- **THEN** 后续意图 SHALL 使用新观察与句柄；不得缓存旧 handle 或通过宿主内部 API 填写答案。

### Requirement: Independent Completion Oracle

完成判定 SHALL 同时核对独立宿主状态与用户可见结果，包括主字段、明细数量和值、Modal/Drawer 收口、无可见校验错误、未自动提交及 ready_for_submit。SDK 自报 succeeded、最后动作已发送或模型声称完成均不足以通过。复杂差旅另核对行程、收款、关联与计算结果。

#### Scenario: Runtime reports ready but second row is missing

- **WHEN** Runtime 进入 ready_for_submit，而独立页面状态缺少预期明细
- **THEN** 验收 MUST 判失败并记录缺失，不能用 Runtime 状态作为唯一 oracle。

### Requirement: Black Box P0 Metrics and Negative Controls

P0 benchmark SHALL 使用独立标注和公开协议，不靠 SDK 启发式或 Demo 实现反向构造答案；保留 discovery recall ≥0.90、candidate precision ≥0.92、mechanical success ≥0.95、false click ≤0.05、典型 6–10 步任务 completion ≥0.75 的历史工程门槛。分母为零不得默认为成功。报告包含原始计数、样本族、native/declared/inferred 分层、P50/P95、失败样本及版本。

#### Scenario: An expected action disappears

- **WHEN** 测试进程在数据副本中过滤已标注动作
- **THEN** 召回率和门槛判定 SHALL 随之下降；负向控制不得修改产品代码或原始样本掩盖回归。

### Requirement: Six Path Matrix and Evidence Levels

验收 SHALL 保留 baseline/off、adversarial/off、adversarial/demo 各 Scripted/Agent 六条路径，记录完成、动作、observe、rejected/stale、waiting_user、错误点击、断线与耗时；同任务 adapter=demo 不得增加技术失败。Agent deterministic stub 与真实模型结果必须分栏，真实调用只在显式启用时执行。

#### Scenario: Deterministic matrix passes

- **WHEN** 六条 fixture 路径通过且无技术失败/异常断线
- **THEN** 报告 SHALL 仅声明相应确定性协议/浏览器范围通过，不推断真实模型成功率、真实 Maycur Adapter 完成或 M3/M4 门槛已满足。

### Requirement: Fixture and Production Build Separation

正式 IIFE SHALL 不包含 Demo Adapter、FormSession schema、业务字段映射、adversarial 答案或 URL 测试脚本；Demo 宿主 asset 可包含 fixture 与 Adapter。构建边界检查与浏览器独立 oracle 必须互补，字符串检查不能单独证明所有行为正确。

#### Scenario: Demo adapter uplift is reported

- **WHEN** adapter=demo 的任务完成率高于 adapter=off
- **THEN** 验收 SHALL 同时证明 Adapter 仅在宿主 bundle、双方输入和 oracle 一致，并将收益限定为 Demo fixture。

## Migration and Evidence

保留 P0 及 M2D、M3/M4、TCON-DOM-01 等原编号。`docs/validation/2026-08-28-p0-dom-benchmark.md` 记录当时 30/30 recall、30/31 precision、17/17 mechanical、0/10 false click、6/6 completion；它是指定版本的历史证据，真实模型未运行。本次未重跑 benchmark、产品或模型测试，不把历史计数提升为当前工作区结果。旧“所有配置同一简单费用 state”由复杂差旅扩展取代；比较收益必须冻结可比较任务和各自明确 oracle。
