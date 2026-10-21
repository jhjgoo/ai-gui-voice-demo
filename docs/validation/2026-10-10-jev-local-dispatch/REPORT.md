# 局部 Dispatch 路由与 SDK 边界验证

日期：2026-10-10。承接三个已批准 change；这是实施中记录，**新循环未接入实时 AgentCore 会话，未重启服务，未完成整体验收**。

## 本轮交付与价值

| 改动 | 用户价值与可区分反例 | 证据 / 当前边界 |
| --- | --- | --- |
| `JevFillController.nextLocalTask` 接入局部任务路由 | 不再将整单任务状态与所有字段混入同一题；先选工具再生成该工具的动作参数 | 路由/参数两次请求；非执行工具只有一次路由调用。其他工具的执行消费者待接入 |
| 当前任务 intent/value/constraints + 局部观察投影 | 精确备值与对象一起交给 JEV；不会从 intent 中解析数字生成输入 | 同名字段写第二条且第一条不变；缺值不能机械抄 intent |
| facts/批次/文档观察版本检查 | 用户修改、批次更换或页面变化后，迟到回答不能派发 | 路由与参数阶段的 stale 反例，含同页面同 facts 但批次已替换 |
| Portal `optionFor` 转为 `owners` alias | 同名浮层选项不会因删除归属证据而变得无法区分 | 独立审查复现交换 owner 后 wire 完全相同；补测试红→绿 |
| 真实 SDK 执行检查 | 验证具体目标、值与副作用，而不是只看模型响应合法 | 原生 input/select/入口各3次；独立 DOM 和事件计数 |

普通 Agent 的入口与提示词、SDK、Gate 本轮未改变。与本轮开始的源文件快照比较，17个边界文件相同，见 [hash 对账](unchanged-boundaries.json)。新 `nextLocalTask` 目前由测试/探针调用；实时 `agent.ts` 仍调用原 `.next()`。没有把新局部任务重新转换成旧三表。

## PLAN 实验：未采用候选

真实 PLAN 调用共72次，按原始日志逐条保留；requested model 为 `deepseek-v4-flash`，响应标识 `deepseek-flash`，不据此推断两个名称完全等价。

- schema 描述前后各18次：候选改善部分约束携带，但出现一次无授权情况下填入 `1`。已撤回 schema 文案；小样本不证明该文案是唯一原因。
- V4/V5 prompt 对照各18次：修改第二条时，保留第一条的限制进入第二条任务由1/3变3/3，但V5仍有1/3额外生成“保持第一条”的冗余任务。其他五类未见错误值/错误出口；部分输出重复把值写入 constraints，快捷选项仍有低价值项。
- V5仅保存在评测数据里，**生产模块仍用V4**。不将36/36结构有效当语义完整，更不关闭恢复2.2。

原始文件：[schema前](constraint-schema-before.jsonl)、[schema后](constraint-schema-after.jsonl)、[prompt对照](constraint-dispatch-view.jsonl)。语义判读来自本轮作者，不冒充独立业务验收；自动 runner 的 `semanticVerdict: pending` 保留。

## Bocha 工具路由实验：保留全部失败

同一冻结任务/观察，Choice采纳仍为概率≥0.8且第一第二差≥0.2；未降低阈值。每类重复3次，多数响应完全相同，不能将重复数解释为统计上的独立样本。

| 版本 | 固定输入 | 真实 SDK 观察与执行 | 结论 |
| --- | --- | --- | --- |
| V1 | 3/9；对象歧义、缺内容均低置信 | 未执行 | 弃用 |
| V2 | 原三类9/9；新增纯入口0/3 | 未执行 | 缺值与无需值的动作边界仍含糊 |
| V3 | 9/12；缺内容0/3 | 未执行 | 不能只修入口 |
| V4 | 9/12；缺内容0/3 | 9/9 | 仍有退回 PLAN 的路由问题 |
| V5 | 12/12 | **3/9**；输入/入口均低置信 | 简化快照通过无法外推实际观察，弃用 |
| V6 | 12/12 | **9/9** | 作为当前开发版本，仍须留出与完整循环验收 |

V6仅将执行工具的描述收紧到“目标和所需输入已具备；点击/打开/导航无需文字值”，不新增业务词路由，不提前按意图分工具。V1→V2同时改变描述和缺值呈现，不能只归因其中一个字段。

原始输入/输出均在本目录 `bocha-*.jsonl`；版本源码 `router-v1.ts.txt`～`router-v5.ts.txt` 与最终快照保留。浏览器：[V4](sdk-bocha.json)、[V5失败](sdk-bocha-v5.json)、[V6](sdk-bocha-v6.json)。JSON reporter中含完整 wire attachment，另提取为 `*-wire.json`。成功要求：第二条为007、第一条仍KEEP；Blue对应实际 opaque-b；点击仅打开编辑区，三类均校验其他字段和事件次数。

真实 Bocha 共147次HTTP（固定输入99、浏览器48），包括全部失败分支；按文件token与耗时见 [provider-accounting](provider-accounting.json)。费用缺少经核验的计费数据，标为未知；没有宣称速度或成本提升。成功动作通常仍需路由+参数两次HTTP，这部分开销必须进入后续整任务比较。

## 本次参数的必要性

| JEV看到的事实 | 来源 | 删除后会失去什么 |
| --- | --- | --- |
| task.intent/value/constraints | 已接纳的独立 PLAN 任务；value不解析不生成 | 无法知道当前局部目标、精确备值或保留其他对象限制 |
| anchor alias | PLAN target在当前SDK观察中的机械对应 | 无法定位本任务的初始观察锚点；它不等于已证明对象身份 |
| 节点名称、角色、行上下文、当前值 | SDK | 同名控件/已有值/输入与选择控件不能区分 |
| 状态、可用动作、choices | SDK能力和实际选项 | 可能选择只读/禁用操作，或将显示名称误当原生选项value |
| parent/owners alias | SDK parentHandle/optionFor/control.id | DOM分组和portal归属丢失；本轮owner交换反例已证实 |
| coverage | 结构投影与原观察数量 | 局部没看到不能被误认为整个页面不存在；主动扩展尚待工具循环接入 |
| recentResult（可选） | 未来调用方传入；当前入口只透传 | 结果工具需要真实执行证据。专用精简结构/新鲜度消费仍未完成，不把未知结果视为成功 |

批次ID、任务ID、facts版本、页面句柄只用于宿主解析和诊断，不进入 JEV wire。其他工具当前仅返回用途，不声称 Score/Noul/观察消费者已完成。当前动作参数覆盖click/focus/input/select/pressKey；scroll数量与可观察几何尚未接入，不能宣称所有SDK动作已支持。

## 验证、审查与未完成项

- 全量单元/契约（审查修复后）：1215通过、5跳过，见 `unit-reviewed.log`；构建和类型检查通过。
- owner反例先失败，再通过；定向 controller/dispatch 359通过，见 `owner-red.log` / `owner-green.log`。
- 控制模型→真实SDK：3/3，见 `sdk-controlled.log`；博查→真实SDK当前版本9/9，见V6原始报告。
- 全量构建与类型检查记录见 `build-reviewed.log` / `typecheck-reviewed.log`；文档检查记录另见LEDGER。
- 一次 fresh-context 独立代码审查发现portal归属遗漏并修复；这不是产品验收。

未关闭的关键依赖：PLAN约束/冗余任务语义；Score与Noul消费者独立校准；observe/compare/verify/return_plan的循环执行；批内连续执行、批后PLAN复核；跨批次对象证据与未知回执对账；实时模式接线、Langfuse实际回读；十二类矩阵/留出/R6。当前没有任何新整项任务达到全部出口，任务完成数不变。下一步按参数2.7、对象4.x及参数4.2的既定依赖继续，不能靠重启宣称已发布。
