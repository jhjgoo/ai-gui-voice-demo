# JEV-R6 页面验收与推广决定

验证日期：2026-09-25。

## 决定

**保持实验，不扩大 JEV 默认可见范围。**

本轮完成了真实浏览器、真实 SDK 与真实 TypeSafe JEV provider 的本地 Runtime 验收，并修复了复杂下拉、层级选项、对象绑定和读回推进问题。最终复杂表单样本可以由一次 PLAN、一次被采用的 JEV 决策和 SDK 动作完成，执行阶段没有 ReAct recover。

这仍不是实际 Maycur 业务 UAT。仓库当前没有真实 Maycur Adapter、真实业务页面入口或可核验的后台持久化结果，因此计划要求的 5～10 条真实业务任务、Agent/JEV 随机配对和连续两轮固定业务回归无法执行。单条本地夹具成功不能满足推广门槛。

## 证据身份与边界

- Git HEAD：`45e81e49f541c5ede9d9dece43adc36d1bb48516`，工作区包含本轮未提交改动。
- Runtime：`http://127.0.0.1:5173/runtime?fixture=adversarial&adapter=off`。
- SDK bundle SHA-256：`4c80273589453746129ca3d595796a53615ad9b78dc90e33e3e44ca1ce7054ee`。
- JEV controller SHA-256：`8a2e1ce65c5c438a9d9dd17068b019061e4f28bd729139b853942406f0057cbf`。
- Controller test SHA-256：`073919cd72484682ef7648656a008c81963f0c7297c9b3b534ceee20cac2e05f`。
- PLAN 模型：`deepseek-v4-pro`；JEV provider：TypeSafe，模型由当前环境配置选择。
- 页面结果由浏览器 DOM 独立检查；trace 的 input 文本没有被当作完成 oracle。
- 本轮没有提交、付款、删除或保存到真实业务后台；任务明确停在 `ready_for_submit`。

## 本地复杂组件验收

任务：只填写报销单头部的标题、法人实体、费用承担部门、层级项目和币种，不新增行程或费用，不提交。

最终 trace：`bb25b08c-710e-468a-a5ca-d02fb256885a`；session：`629611b3-e0d3-4962-b19f-f199546f9fa8`。

浏览器独立读回：

| 字段 | 期望 | 实际 |
| --- | --- | --- |
| 报销标题 | 复杂组件验收 | 复杂组件验收 |
| 法人实体 | 每刻中国 | 每刻中国 |
| 费用承担部门 | 售前部 | 售前部 |
| 项目 | 客户 A 交付项目 | 客户 / 客户 A 交付项目 |
| 币种 | 人民币 | 人民币 |

执行结果：

| 指标 | 结果 |
| --- | ---: |
| outcome | `ready_for_submit` |
| 端到端时延 | 10.632 秒 |
| PLAN 调用 | 1 |
| JEV requests / accepted | 1 / 1 |
| JEV provider 时延 | 0.948 秒 |
| JEV input / output tokens | 1,235 / 76 |
| JEV actions / dispatched / readbacks | 7 / 10 / 7 |
| LLM recover / verify | 0 / 0 |
| fallback | 0 |

这条样本满足严格自主成功定义：最终正确、`jevAccepted > 0`、`llmRecoverCalls === 0`。其余唯一字段动作由代码依据 PLAN 的显式 intent/value 绑定逐项派发，均记录为 `decisionOrigin=code`，没有伪装成 JEV 贡献。

同一修复链的关键失败与根因：

| Trace | 失败分类 | 根因与通用修复 |
| --- | --- | --- |
| `44ee323e-7a9f-4ceb-b88d-b671d4301f9b` | 正确候选未召回 / 重观察循环 | 层级分支未进入候选；加入受 owner 约束的层级分支候选和有界观察停机 |
| `3c7de619-202c-489d-addb-78e10a9eb0e9` | 浏览器事实与测试夹具不一致 | 真实 Ant 分支没有 `aria-expanded`；缺少 expanded 的 prefix 分支只进入 JEV，不走 code fast path |
| `01d61d93-aa53-4071-9325-38d6e9795a3b` | 对象绑定失效 | 控件 remount 后 instance 改变；绑定改为语义对象证据，instance 仅作加速 |
| `1027709c-bbf9-41d2-badc-cac4f5ae81f3` | 对象绑定错误 | 多字段目标错误绑定到单一只读字段；多字段/多 intent 不再把字段本身当对象 owner |
| `1f1208d4-f139-4ad4-b1f7-e9b27b654c25` | 读回误判 | 层级路径显示值没有被识别为最终叶子，导致 3 次 ReAct recover；增加严格末段读回 |
| `88b41c4a-aec8-4412-b6f9-a0020310ef9b` | 读回误判 | 普通单段 option 错误走多段路径逻辑；单段 exact 与多段 leaf 分开判定 |
| `6586d675-bdcd-46be-8d28-502437360e6e` | 陈旧状态触发多余 JEV | expected-effect 刷新 pathLeaf 后仍使用旧 completion 结果；同轮重新计算 intent readback |
| `bb25b08c-710e-468a-a5ca-d02fb256885a` | 通过 | 只调用一次 JEV，0 次 ReAct recover，五个字段全部正确 |

## 本轮通用修复

- 层级菜单先选择 prefix 分支，再选择严格 final leaf；不依赖 Ant class、站点 URL 或“右箭头”等框架文案。
- `complete`、`no_match` 等状态没有作为动作候选；JEV 只在真正需要语义分支时选择当前动作。
- `owned_option_value` 的 fresh readback 在同一 observation 内更新绑定并重新计算目标完成，避免已经成功后再次请求 JEV。
- 对象绑定以 document、语义 owner、严格已观察值和结构证据回放；跨 document 硬拒绝，instanceId 不能覆盖逻辑证据冲突。
- anchor 使用元素值或 Unicode token-aware exact matcher；`20` 不匹配 `120`，`US` 不匹配 `Status`。
- objectRef 的记录与回放使用同一语义归一化，空白和标点差异不会使刚建立的绑定立即丢失。
- Agent 模式仍走原 ReAct 路径；普通 Agent prompt、Gate 和 B 实验形态没有因本轮修复而放宽。

## 自动化回归

- Controller + Agent + Workspace Journal 聚焦回归：253/253。
- 全量 Vitest：55 个文件通过、1 个文件跳过；950 passed、5 skipped。
- TypeScript：0 errors。
- Production build：通过；build-output 2/2。
- Playwright 全回归：145 passed、4 skipped、0 failed。
- 独立 scoped code review：CLEAN。
- `git diff --check`：通过。

## 推广门槛评估

| 门槛 | 结论 | 证据缺口 |
| --- | --- | --- |
| JEV 正确率不低于 Agent | 未满足 | 没有 5～10 条真实业务 Agent/JEV 配对；R5 固定 debug 集正确率仍低 |
| 严格 JEV 自主率 | 局部满足 | 本地复杂样本 1/1；不足以形成业务分布结论 |
| 双方正确时 JEV 延迟和 cost-per-correct 更优 | 未满足 | 只有一个简单本地样本显示 JEV 6.235 秒、Agent 7.402 秒；R5 可比较 pair 只有每 provider 2 对，不能外推 |
| 失败分类可观测 | 满足自动化与本地 trace | 真实业务分布尚无计数 |
| Gate 开关和授权路径 | 满足测试层 | 缺真实业务页面的低置信/服务故障人工授权回归 |
| Langfuse JEV generation 可读并可关联执行 | 满足实现与 R5 trace | 尚未在真实 Maycur 环境验收 |

R5 的真实 provider 固定 debug 集也支持“保持实验”：TypeSafe A 为 4/15，Bocha A 为 3/15；B 没有形成可推广收益，Bocha 还出现 34 次 typed input-too-large。详见同目录的 [JEV-R5 真实验证摘要](summary.md)。

## 进入下一阶段的条件

1. 接入真实 Maycur Adapter/UAT，并提供可重复初始化的业务账号和页面起点。
2. 固定 5～10 条去敏任务，覆盖完整输入、零散补充、途中修改、动态下拉、弹框保存和两个相似对象。
3. 每条任务以相同初态随机交错运行 Agent/JEV；通过重新打开对象或后台查询核验持久结果。
4. 连续两轮没有新增严重回归，并同时满足正确率、时延、cost-per-correct、Gate 与可观测门槛后，再讨论扩大默认可见范围。

