# Proposal

## Why

真实大页面任务中，已经打开的日历仍被普通 Agent 的紧凑投影拆成周行，模型需要多轮 `inspect_scope` 才看到目标日期；同一 trace 还出现一次“目标为 25 日却选择 23 日”的模型误选。用户要求设计通用优化：让大页面里的活动日历完整进入当前决策输入，减少查找和返工，不为每刻编写特殊处理。

依据：[双轨对账调查](../../../../docs/validation/2026-11-23-active-calendar-projection/REPORT.md)。日历候选被省略、模型选择错误分别已有证据；投影缺失不是已证明的唯一误选原因，提速与正确率收益尚未验证。

## What Changes

- 将当前可观察的紧凑交互区域作为普通 Agent 的展示单元，日期格、区域标题、导航、关联输入和确认入口按同一当前区域提供；不将周行当作必须逐个展开的交互单元。
- 复用现有 DOM 观察与结构关系，补充通用、可追溯的区域边界和活动事实；不识别业务字段、网站或组件库，不添加日历专用执行器。
- 在 AgentCore 决定展示哪些区域；SDK 只报告边界、成员和当前活动依据，不解释目标日期、不替模型选择候选。
- 每次新观察重建区域和可执行别名，覆盖开始日到结束日、切月、关闭重开；不延长旧 handle 或 scope 的有效期。
- 对超预算、多个区域竞争及关系不足给出完整性状态和可检查入口，不静默丢日期，不以“完整可见”声称不可观察或虚拟化的日期已经存在。
- 建立真实入口的旧错新对回归、跨组件/DOM 变形验证、独立日期读回，以及后续同配置真实模型与原业务任务对照。

“完整可见”指**当前已渲染且可观察的活动区域在模型输入中完整可用**，不改变用户页面布局，也不预加载全年、滚动不可见月份或操作系统原生日期弹窗。

## Capabilities

### New Capabilities

无；复用既有页面观察和普通 Agent 能力。

### Modified Capabilities

- `agent-execution`：增加有界完整交互区域投影、新观察重建和明确降级合同，保留 ReAct、当前别名校验及独立结果判断。
- `page-observation-execution`：增加可追溯的通用区域事实合同，保留技术能力、关系未知和不可观察边界；区域成员不自动成为可执行目标。

## Impact

- 主要作用点：`src/server/model-projection.ts`、`src/server/agent.ts`；读取完整 `PageActionIndex`，不改变 `nearestScope`、`objectIdentity` 或共享动作身份。
- 页面观察增加可选区域事实，涉及 `src/shared/page-protocol.ts`、`src/web/sdk-runtime/DomObservation.ts`、`src/web/sdk-runtime/PageRuntime.ts`；原字段保留，新版服务端接受旧观察，缺少事实时不伪造活动状态。
- 复用现有 Vitest、Playwright、Runtime 和 ModelObserver，不新增依赖、站点 Adapter、日期 DSL 或第二个模型。
- 对应 M2 后通用稳定化、TCON-DOM-01 / TCON-PROMPT-01 / TCON-PROJ-01 / TCON-ACT-01；支持 M3/M4 后续验证，但不关闭其业务验收。
- 与 `agent-long-task-efficiency` 分工：本 change 处理当前可交互区域的完整性，不修改长历史摘要及其采纳门槛；分别对照，不将两个优化捆绑归因。
- 非目标：时分秒选择专项、SDK 解析模型 reason、强制写 readonly value、真实提交、JEV/Gate 重新设计、全页面无限展开。当前实施状态及证据见 tasks；独立开关默认关闭，真实模型与原业务采纳仍须单独验证。
