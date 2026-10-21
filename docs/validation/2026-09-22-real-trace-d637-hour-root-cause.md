# 2026-09-22 真实环境 Trace 复盘与修复记录

## 范围

- 指定 trace：`d637a899280768dae873bf9e3278fb2345e46abf172b760243e0a80419fdae9e`
- 对照 trace：同 session 的前序页面状态，以及最近一小时 21 条 trace
- 目标：解释 JEV 频繁退出、Agent/JEV scope ID 错误、弹框问答不可输入、“新建费用”不可操作和 Langfuse 噪音

## 观测结果

最近一小时的 546 个 observation 中，JEV 决策 generation 只有 13 次，`llm.recover` 有 55 次。JEV 的远端调用并不是主要耗时来源；大量回合在调用 JEV 前被本地路由拒绝，随后进入主模型恢复。

指定 trace 的执行摘要为：JEV 调用 1 次、JEV 页面动作 0 次、主模型规划 2 次、主模型恢复 7 次，最终因 `ACTION_NO_PROGRESS` 结束。前序 trace 中 JEV 已高置信选择并打开费用弹框，但新观察进入后立刻被 `SCOPE_AMBIGUOUS` 拦截。

## 根因与修复

| 现象 | 根因 | 修复 |
|---|---|---|
| 打开弹框后 JEV 立即托管给主模型 | 页面保留宿主 `<form>`，弹框内部又有 `<form>`；路由已唯一选中 dialog 后，仍用“多个 actionable form”做第二次全局拒绝 | 唯一 dialog/control 已确定时，不再用后台/嵌套 form 推翻该局部作用域 |
| 245 个候选直接 `SCOPE_TOO_LARGE` | 固定候选上限为 180，真实投影仅 65,521 bytes，尚未达到 128 KiB 字节预算 | 候选安全上限提高到 512，保留 128 KiB 精确字节预算；仍不截断候选 |
| “模型请求了当前动作空间不存在的 scope ID” | 局部恢复上下文暴露原始 `handle-*`，而模型只能看到 `e*`；同时可见元素 ID 与结构 scope ID 的契约不够清楚；非法 scope 被当成终止错误 | 局部恢复只暴露当前投影的 `candidateTargetIds`；明确 `e*` 不是 scope；无 scopes 时禁止 `inspect_scope`；非法 scope 作为工具失败回传，让模型在同轮恢复 |
| 弹框中的确认输入框无法输入 | SDK 问答层挂在独立 Shadow DOM，宿主 modal 的 document 级 focus trap 把它判断为弹框外焦点，并强制拉回原金额输入框 | 问答层在 window capture 阶段隔离自身 `focusin`，开放题显示后自动聚焦 textarea，并在销毁时注销监听 |
| 问题明明列出两个完整方案，却只有自由输入 | 模型把有界备选写在 question 文本中，没有填结构化 options | Prompt 契约要求明确备选逐项放入 options；只有真正开放性问题或无可靠候选时使用自由输入 |
| “添加费用”可点，但“新建费用”无法进入 | 页面是 split button：带文字的主按钮与无文字箭头是两个动作；观察层只给主按钮语义，模型重复点击主按钮 | 基于通用视觉/ARIA 证据识别紧邻的 icon-only disclosure，将其命名为“主按钮名称 + 菜单”；展开后继续观察并点击真实 menuitem |
| Langfuse 中 `jev.decide.started/completed` 重复 | 同一次 JEV 调用既记录 generation，又记录两个生命周期 event | 生命周期诊断保留在本地 JSONL，Langfuse 只显示带完整 input/output 的 `jev.decide` generation；plan 生命周期同样收敛 |
| Langfuse execution 节点多且信息冗余 | adopted/result/readback 每阶段各发一个 event，且 capture 模式会携带整份 details | 三阶段使用同一稳定 span ID，统一为 `execution` tool 节点；仅保留状态、数量、原因和阶段等摘要字段 |

## 回归保护

- 唯一 dialog + 宿主 form + dialog 内 form 不再产生 `SCOPE_AMBIGUOUS`
- 245 个紧凑候选可在字节预算内进入 JEV，513 个候选仍拒绝且不截断
- 非法 `scopeIds` 返回可恢复工具结果，下一轮可选择合法 scope
- 局部恢复上下文不包含原始 DOM handle
- 宿主 modal focus trap 存在时，问答 textarea 可保持焦点并输入
- split button 主动作与菜单动作同时具有不同语义，能展开并点击“新建费用”
- Langfuse 只生成一个 `jev.decide` 节点，execution 三阶段共享一个 tool span

## 保留的安全边界

没有降低 JEV 的 0.8 置信度或 0.2 margin 阈值。真实 trace 中的低置信度主要发生在候选语义本身宽泛的导航选择；直接降低阈值会把速度问题变成误点风险。本次先消除调用前的错误拒绝、扩大真实可用局部作用域，并改善复合控件语义。后续若仍有低置信度，应按 operation 类型和候选集质量做校准，而不是全局降阈值。
