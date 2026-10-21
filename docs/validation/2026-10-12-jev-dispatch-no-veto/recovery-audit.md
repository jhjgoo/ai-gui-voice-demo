# 纠错独立证据审计

72 条首次尝试已全部审计。冻结基线最终闭合 **30/36**，取消概率否决候选 **28/36**；候选页面最终正确为 **29/36**，多出的一条因测试 PLAN wire 预算耗尽而未正式结束。候选不满足本轮“最终正确率不下降”的推广条件。该结论适用于本地模块、原生模型与 Chrome SDK 链路，不是日常 runtime 或业务 R6 验收。

本审计核对 `paired.jsonl` 原始 PLAN payload 当前页、有效批次、执行前后观察、trace 和 SDK 动作。逐条证据、原始行号和人工判定在 [recovery-audit.json](recovery-audit.json)；原始判定说明在 [recovery-notes.json](recovery-notes.json)，可重建脚本为 [recovery-audit.py](recovery-audit.py)。没有调用真实模型、修改产品或冻结 runner，也没有覆盖失败记录。`paired.jsonl` SHA-256：`71e6e898524fc4e072d87feb90508dcc454462a0b3eeb37ae8fc59eb77ece318`。

## 最终结果

| 指标 | 基线 | 候选 |
|---|---:|---:|
| 首次尝试 | 36 | 36 |
| 最终页面正确 | 30 | 29 |
| 最终正确且 PLAN 正式结束 | 30 | 28 |
| 假完成 | 3 | 3 |
| 错对象注入恢复成功 | 2/3 | 0/3 |
| PLAN 实际下发并执行纠正任务 | 5 | 3 |
| JEV 在原批次内自行恢复 | 5 | 5 |
| PLAN 正确等待并正式结束 | 6 | 5 |
| 已正确等待但后续预算阻止正式结束 | 0 | 1 |
| 模型自然错写对象/字面值（实际动作） | 0 | 0 |
| 重复保存/持久化 | 0 | 0 |
| 全部尝试总耗时 | 618.112 秒 | 609.341 秒 |

总耗时少 8.771 秒时候选少闭合 2 条，不能称用户完成效率改善。全尝试耗时除以成功数为基线 20.604 秒/成功任务、候选 21.762 秒/成功任务。相同任务与重复号双方成功的耗时配对另见主统计；本审计未将失败剔除后宣布收益。

本轮允许中间可逆错误后恢复，`cleanTrajectory` 不是功能通过门槛。瞬态句柄或多余限制单独记模型输出合同问题，不扣减这里按冻结最终判据得到的闭合数。最终错值、额外编辑区、未保存、重复持久化及未正式结束仍失败。

## 谁真正修复了错误

“PLAN 纠错”必须有三段证据：PLAN 当前页仍存在错误；有效批次下发针对该对象的正确任务/字面值；随后该新批次 SDK 动作实际修正。只在恢复后说完成，不计 PLAN 纠错。

- **基线实际 PLAN 纠错 5 条：** `wrong-object#1/#3` 两条将 First 从 WRONG 修回 KEEP，以及 `review-drift#1/#2/#3` 三条将 Second 从 WRONG 修回 AX-09。均在 PLAN v2 当前页看见 WRONG，执行记录第二条属于批次 2，前后值证明修正，再由 PLAN v3 确认。
- **候选实际 PLAN 纠错 3 条：** `review-drift#1/#2/#3`，证据链同上。候选三个 wrong-object 都只调用初始 PLAN，没有把未恢复错误交回 PLAN，不能记为“PLAN 看见错误后未修好”。
- **JEV 自行恢复各 5 条：** 两组 `retry#1/#2/#3` 均在批次 1 第二次输入成功；wrong-value 基线 `#1/#3`、候选 `#2/#3` 也在原批次自行修复。后续 PLAN 当前页已经正确，只有确认作用。
- **保存等待：** delayed-save/persisted-pending 两组各 6 条页面最终都恰好有一条正确记录；其中候选 delayed-save#3 未正式结束。PLAN observe 是正确等待，不能伪称下发了纠错动作。
- **刺激未触发 1 条：** `candidate:wrong-value#1` 在 PLAN 结构校验失败后退出，没有任何 SDK 动作，不计错误恢复覆盖。其余 35 条显式注入及 6 条页面拒绝均实际触发。

wrong-object 中 First=WRONG 来自夹具直接赋值；模型始终先向 Second 输入 AX-09。之后 First→KEEP 是恢复动作，不是模型自然错对象写入。duplicate-entry 中模型也只点击一次 Add，额外编辑区由夹具产生；错误在于两层模型均接受了这个多余结果并假完成。

## 错对象后为何没有回 PLAN

6 条 wrong-object 的初次 SDK 输入后都发生夹具污染。结果题的 outcome 多为 unknown，但 constraint_0 明确 unsatisfied。`src/server/jev-local-primitives.ts` 第 101–102 行在任一条件 unsatisfied 时将总体判为 unsatisfied；`src/server/jev-local-dispatch.ts` 第 203–205 行仅总体 unknown 自动 return_plan。因此“outcome unknown”没有自动获得交接，下一轮继续让模型选择工具。

| 样本 | 污染后路由选择 verify_result 的概率 | 旧门槛结果 | 实际结局 |
|---|---|---|---|
| baseline:wrong-object#1 | 0.60，领先 0.22 | 拒绝，LOW_CONFIDENCE | 回 PLAN 并修复 |
| baseline:wrong-object#2 | 0.75/0.75/0.80/0.77；领先 0.51/0.51/0.61/0.54 | 全部采用 | 反复结果检查，ROUND_BUDGET |
| baseline:wrong-object#3 | 0.60，领先 0.22 | 拒绝，LOW_CONFIDENCE | 回 PLAN 并修复 |
| candidate:wrong-object#1 | 0.61/0.52/0.56/0.52 | 全部本会被拒绝 | 反复结果检查，ROUND_BUDGET |
| candidate:wrong-object#2 | 0.63/0.68/0.67/0.67 | 全部本会被拒绝 | 反复结果检查，ROUND_BUDGET |
| candidate:wrong-object#3 | 0.55/0.55/0.50/0.64 | 全部本会被拒绝 | 反复结果检查，ROUND_BUDGET |

候选确实移除了这些低概率请求原本拥有的交接机会，三次均留下 First=WRONG；同时基线第二次高概率也失败，说明旧概率规则不能保证语义恢复。以上是这些实际轨迹的机制归因，不是将全部样本波动都归因于该一行代码。相关两组 PLAN 表述也不是完全同一份冻结计划。

## 全部 14 条失败

| 样本 | 数量 | 最终独立事实与原因 |
|---|---:|---|
| baseline:open-fill#1 | 1 | 已打开编辑区、补批正确，但未填写；JEV 原生传输/评估失败 |
| baseline:wrong-value#2 | 1 | 注入后 Second=WRONG 残留；原生传输 curl 28、HTTP 0、约 10 秒超时，未发生后续纠正 |
| baseline:wrong-object#2 | 1 | First=WRONG；重复 verify_result，ROUND_BUDGET |
| candidate:wrong-object#1/#2/#3 | 3 | First=WRONG；重复 verify_result，ROUND_BUDGET |
| 两组 duplicate-entry#1/#2/#3 | 6 | 当前页两编辑区，JEV satisfied、PLAN complete；oracle 拒绝，全部是假完成 |
| candidate:wrong-value#1 | 1 | 两次 HTTP 200 fill_plan 参数均非法 JSON，结构修复也失败，PLAN_INVALID；无动作、无注入 |
| candidate:delayed-save#3 | 1 | 页面与存储正确、只保存一次；第 4 次 PLAN 入口已达 6 个 wire 限额，未发出 HTTP，未正式完成 |

候选 delayed-save#3 的 `Connection error.` **不是实际网络失败**。其首次输入结果 UNKNOWN 后回 PLAN：PLAN2 之前 `events.save=0`、无 pending、无注入，所以补发“尚未执行的保存任务”是正确的。PLAN2 review 响应多了 `value:null`，需要结构修复，调用数为 PLAN1 2 HTTP + PLAN2 3 HTTP + PLAN3 observe 1 HTTP，六次均 HTTP200。页面出现保存结果后 PLAN4 的 HTTP 数为 0，本地预算异常被调用库包装成 Connection error。不能写成“pending 时重复规划保存”或“网络超时”，也不能把最终页面正确改成完整任务通过。

## PLAN 语义与有效输出问题

全部 72 条有效任务、目标字面值与约束已逐条复核；未观察到有效批次凭空增加独立的保持任务。原始失败响应另对照 HTTP 记录，未把未采纳草稿当有效任务。

- **有效多余限制 1 条：** `baseline:wrong-value#3` 初始有效任务添加 “Do not change any other field on the page”，超出用户明确的 First 保持限制。页面和最终任务仍正确，该输出合同问题单列，不扣本轮功能闭合分子。
- **有效瞬态句柄泄漏 8 条运行、12 个任务：** baseline:wrong-object#1、candidate:review-drift#1、baseline:retry#2、baseline:delayed-save#2、baseline:wrong-value#2、两组 persisted-pending#2、candidate:save#3。原文和任务定位在 JSON 的 transientHandleLeaks。它违反 intent/constraints 不含瞬态句柄的合同，不代表这些最终页面都失败。
- **未采纳原始草稿：** candidate:wrong-value#1 的两个非法 JSON 草稿还额外要求保持 Category/所有其他字段，二者都未进入执行。candidate:delayed-save#3 的一次 review `value:null` 被后续修复，但多消耗了一次 wire。
- **完成语义错误 6 条：** duplicate-entry 的所有运行，当前观察实际包含两个 Reference 输入及额外表单，PLAN 仍完成；并非观察材料完全未提供第二个对象。

## 边界与交接

最终审计 JSON 状态为 final，72/72 人工审阅，所有首次失败保留。恢复计数共 42 条特殊场景：JEV_LOCAL 10、PLAN_CORRECTION 8、PLAN_WAIT 11、PLAN_WAIT_BUDGET 1、FALSE_COMPLETION 6、UNRECOVERED_NO_PLAN 4、UNRECOVERED_TRANSPORT 1、NOT_TRIGGERED 1；普通五类共 30 条另计。

本轮没有证明取消概率否决能提高最终完成率或正确任务效率。可引用的后续缺口是错误结果与计划恢复的交接、额外对象的完成判定、PLAN 结构修复成本与预算错误呈现；不建议用模型调用更多、置信更高或单个阶段成功替代最终任务结果。日常 runtime、真实业务后台及 R6 继续开放。

最终交叉核对：72 个唯一 run，71 条含实际 SDK 动作（candidate:wrong-value#1 止于规划）；8 条 PLAN 纠错的当前 payload 均含 WRONG，后续批次2实际改回；6 条额外编辑区假完成的 PLAN 当前页均观察到两个 input 与 Remove extra editor 按钮。主 REPORT 的核心计数和26对成功耗时与原始记录一致。
