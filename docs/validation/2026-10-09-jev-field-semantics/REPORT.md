# 字段意图冲突与 PLAN patch 恢复验证（2026-10-09）

## 裁决

保留三项产品修复：共同派发前发现同目标普通输入框的互斥终值时转专用 PLAN patch；patch 合并允许退役失去最后引用的旧值；专用 patch 提示词解释这一引用生命周期。另修正 benchmark 预置材料的 taskInput 身份。**未采用新的 JEV state 压缩/动作题问法**，因为相邻约束场景出现误采纳。普通 Agent prompt、SDK、Gate、数值阈值与默认 provider 未改。

绑定冲突的真实 Bocha/Chrome/SDK 故障回放 3/3 完成；自然语言入口 2/3，另一条 PLAN 漏名称导致两条空名称记录。整体参数优化未完成，参数包 7/11、恢复包 0/10、对象包 5/8 保持。没有统一重启、部署、提交或远端 Langfuse 回读，不声明速度/成本收益。

## 证据到修复

| 证据/根因 | 改动及业务价值 | 验证/限制 |
|---|---|---|
| 历史 two-object-create-3 将数值和单位映射到同一输入框，34 次操作中 33 次 input；两个确定性捷径持续执行矛盾绑定 | 在共同 dispatchMaterialCandidate 处检查：同 goal、当前 document/value revision、同 object/target、当前读回等于另一意图终值且拟写值不同，返回 MATERIAL_INTENT_CONFLICT/need_material，宿主调用现有 PLAN patch。避免已经正确读回的值被另一个互斥终值反复覆盖 | 两个实际红测覆盖代码捷径/JEV 高置信派发；四个正常邻例覆盖旧文档/旧值版本/旧目标/用户新值。只针对普通 input；combobox 保留查询/选择协议，不是次数限流或 SDK 业务风控 |
| PLAN 正确撤销错误字段引用后，旧值仍被 upsert 保留，校验报 UNREFERENCED_VALUE | 只退役旧材料原来被引用、合并后已无 goal/问题选项引用、且本 patch 未再提供的值；保留原材料对象和历史。让正确修订真正生效 | 引用生命周期红绿；其他 goal/问题选项引用仍保留；新孤立值/显式提供的孤立旧值仍拒绝，空 patch 保留现场等待，不伪造进展 |
| benchmark 预置 state.taskInput 使用 agentTaskMessage 包装文本，生产 controller 使用原始 context.taskInput | 改为同一任务身份，避免 factsVersion 变化后悄悄重新 PLAN；真实故障不再被重规划抹去 | 首次回放 3/3 但故障 0 命中、jev_plan=3，列为未触发；修正后 jev_plan=0、jev_plan_patch=3，三次出现真实 conflict，oracle 全通过。历史 shared-plan 组必须核对实际调用日志后才可复用 |

PLAN 仍负责理解/备值和修订，JEV 负责原有同向 Dispatch，SDK 负责机械执行/读回。此处是 AgentCore 内部的终值一致性检查；不依据金额、货币、删除等业务词判定，不降低任何阈值，也不代替 Gate。不能保证首次 JEV 映射就正确。

## 参数实验：为什么不采用

固定原历史字段/入口输入做 24 次四臂请求：原始、只压缩视图、只改问法、组合，三次交错。原错误“元→金额”的 yes=0.947；仅更明确语义问法升至 0.989（更自信地错）；组合降至 0.024，但合法入口的 yes 降至 0.691。随后 6 次定位消融、14 例两臂各三次（84 请求）验证控件与任务语义分离、合法入口、金额修订、币种/单位/地址反例、只查看不填写、保存。

84 请求包含每臂 57 个独立二分类判定（多字段同向批次）。按原 p>=0.8 / margin>=0.2：原始 39 正确、9 错误、9 弃权；候选 48 正确、3 错误、6 弃权。候选虽总数改善，却在 inspect-only 引入高置信允许（0.945），保存支持降至 0.460，因此不采用。不能用总体得分掩盖约束回归，也不能把这些非独立重复解释成泛化置信区间。新增 8 个字段语义邻例在该候选冻结后编写，仍是有限人工合成反例，并非完整业务留出集。

生产 Dispatch 的 question/state 本轮保持原样。候选与请求源码保存在 raw archive，不添加 otherIntentsAtTarget，也不增加新问题路由层。

## 真实调用与页面结果

| 批次 | 是否命中所测故障 | 完整结果 | 实际模型调用 |
|---|---|---|---|
| browser-replay.json | 否，预置材料触发重新 PLAN | 3/3，但不能算故障修复 | jev_plan 3；JEV 12 |
| browser-replay-triggered.json | 三次均出现 MATERIAL_INTENT_CONFLICT | 3/3；每次两条记录名称/金额正确且 ready_for_submit；9 次页面动作；未写入单位 | jev_plan 0；jev_plan_patch 3；JEV 30；ReAct recover 0 |
| browser-natural.json | 正常自然语言入口，无注入 PLAN | 2/3；失败一条漏名称，只存 553/480 的空名称记录，随后 OBJECT_BINDING_AMBIGUOUS_STALLED | jev_plan 3；JEV 12；ReAct recover 0 |

故障回放使用历史**错误**材料，不是注入完美 PLAN；patch 使用真实主模型，所有 JEV 请求使用博查，页面用实际 Chrome/SDK 和既有独立对象 oracle。每次回放仍先将名称写成工作餐，随后改成高铁票；最终通过不等于逐动作都正确。此前历史 34 次动作与本轮 9 次动作并非同版本随机配对，不能由此宣布系统提速。

自然语言失败的 PLAN 只生成两个金额，没有生成已在用户请求中的名称；common 初始 PLAN 提示词本轮未改，该残余问题与本次成功恢复必须分别处理。不能因最终仍未完成而重试刷分；失败保留在分母。

所有轮次 run ID、页面 oracle、模型调用数及源码 hash 在 [summary.json](summary.json)。原始 model logs 包含 PLAN/JEV 实际输入输出和 conflict 事件，未将本地日志当作远端 Langfuse 验收。

## 工程验证与测试自身问题

- 最终 1120 项单元/契约通过，5 跳过；40 项相关 Playwright 浏览器回归通过；build 及 2 项构建产物测试通过。
- 初次宿主红测缺 form owner，停于候选不足，不能证明覆盖冲突；补上真实结构后旧代码执行 7 次而非 1 次，形成有效红测。原始两份日志均保留。
- 第一轮候选绿色测试仍有 3 个失败，暴露旧值退役合同缺口；补齐合并器后 391 项链路检查通过，再补正常邻例及全量验证。不能把早期失败删掉。
- 测试首次“成功”但故障没触发的原因已修复，后续以明确事件/调用目的/页面 oracle 检查，不只看 correct 字段。
- 本轮由同一执行者复核边界，没有声称独立人工或另一 agent 审核。普通 Agent prompt 固定测试通过。

## 后续仍开放

1. 初始 PLAN 对用户给定的新对象名称仍有漏备值；需要对材料语义完整性继续验证，不能由 SDK 猜名称补写。
2. 同向语义判断的最小事实集仍未找到能同时保留约束/保存/导航效果的采用方案；本轮失败候选保留作为反例。
3. 完整十二类、普通 Agent 配对、真实业务 R6、成本/耗时、远端 Langfuse、旧 shared-plan 证据核查未完成，不归档原 change。

## 复核与回退

before 源码及实验脚本/所有原始失败日志在 [raw-evidence.tar.gz](raw-evidence.tar.gz)，最终源码在 after/；每个变更文件有本轮增量 patch，可与工作区大量既有修改分开复核。回退仅反向应用本轮对应 patch，不使用 git reset/clean；脚本预置任务身份修复和参数候选拒绝证据应单独保留。证据清单及 hash 见 archive-manifest.json。
