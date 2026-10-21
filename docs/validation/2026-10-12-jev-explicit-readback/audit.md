# 独立只读证据审计

审计范围：32 次开发筛查、51 次生产题回归、30 次新任务留出，以及 12 个真实 SDK 循环。固定输入合计 113 次尝试（111 次 HTTP 200、2 次传输失败），SDK 循环另有 68 次 JEV 调用（全部 HTTP 200）及 6 次自然 PLAN。总计 181 次 JEV 尝试（179 次 HTTP 200、2 次传输失败），另列 6 次 PLAN；不是 72 次 SDK JEV 调用。审计者未调用模型，未修改原始用例、预期、投影、runner 或证据。本文件是审计产物，不是新增执行结果。

**证据链检查通过，但不支持采用候选或宣称完成验证。** 生产题的 8 例筛查掩盖了条件级错误；扩大回归后存在稳定的未知退化。新留出没有观察到错误完成，仍有一个正确目标三次无法确认，以及一次传输失败。本轮选择／入口 SDK 循环只能作为隔离诊断，不能把本轮写成通过采用门槛。

## 证据链核验

- freeze.json 与三份 manifest 的全部源码／输入 SHA-256 均匹配当前文件。冻结时间 05:56:57 UTC 早于新留出设计完成时间 06:01:35 UTC，留出启动时间为 06:02:17 UTC；旧原始文件保持不变。
- 对全部 113 条固定输入尝试，按 beforeIndex/currentIndex 与未配对集合逆投影，恢复的 state 等于对应 case.state；未裁节点、改原值或把预期送入模型。布尔及三态字段均符合严格的当前 value 存在性／空串判定。
- 筛查 32 条的完整 questions 与冻结生产题／生成题模板一致；两个版本的 keys/type/criteria 一致，仅 instructions 不同。对回归与新留出共 81 条，实际 questions 逐条与当前冻结 localResultRequest 根据 task 生成的完整结果一致，第二条限制未丢失。
- 111 条固定输入成功调用均只有一份 transport 记录，wire.request 等于 request 加原生模型名称，consumer 收到的 answers 等于 wire.body.answers；逐条件按 0.8/0.2 重算，再按不满足优先、未知次之聚合，均与记录一致。
- 两次失败分别为回归 input-holdout-010 第三次、新留出 H06 第三次，均为 transportError 28、status 0，没有模型结果。它们不属于 unknown，也不能算作业务条件判断错误或成功；未用后续重试替代。
- 新留出 10 个 oracle 已按完整业务 parent 链重新定位字段、读取精确值；H07/H08 另核 retainedInstances 对应前后值。结果与 expectedConditions、聚合 expected 均一致。

## 分开报告总体与条件级结果

“全条件匹配”要求同一次调用的每个条件均符合 oracle；总体匹配可能掩盖某个条件未知。表内分母保留所有尝试，传输失败未剔除。

| 范围／臂 | 总体匹配 | 全条件匹配 | 有效模型响应 | 错误完成 |
| --- | ---: | ---: | ---: | ---: |
| 8 例筛查：生产题＋布尔 | 8/8 | 6/8 | 8/8 | 0 |
| 8 例筛查：生产题＋三态 | 8/8 | 5/8 | 8/8 | 0 |
| 8 例筛查：生成题＋布尔 | 7/8 | 7/8 | 8/8 | 0 |
| 8 例筛查：生成题＋三态 | 7/8 | 7/8 | 8/8 | 0 |
| 17 例生产题＋布尔回归，各 3 次 | 42/51 | 35/51 | 50/51 | 0 |
| 10 例新任务生产题＋布尔留出，各 3 次 | 26/30 | 26/30 | 29/30 | 0 |

筛查逐条件差异：生产题＋布尔在 input-restriction-violated、input-holdout-004 中把应为 satisfied 的 outcome 判为 unknown，但正确约束违反使总体仍匹配；生产题＋三态也有这两条，并额外把 input-holdout-009 的 outcome 判为 unknown；生成题两臂均只在 004 中把应为 unsatisfied 的 constraint_0 判为 unknown。

回归有效响应中，条件级匹配为 85/100；新留出为 61/64。三态在本次同题对照中未增加总体匹配，生产题条件级还少 1 条；每格仅一次，不能推断稳定效应。不能将生产题＋布尔与生成题＋三态的对角线差异归因为单一表示收益。

### 回归退化

8 次总体退化均为本应 satisfied 而返回 unknown：input-holdout-003 三次、005 三次、011 第一次、001 第三次。另有 7 次总体虽匹配，但已正确的主结果被判 unknown：input-restriction-violated 三次、004 三次、009 第二次。前六次由真实约束违反维持总体 unsatisfied，最后一次由真实约束缺读回维持总体 unknown，因此只看聚合会漏报。

生产题能把 004 的约束违反判出来，不代表各个独立条件均已易答，更不代表其他正确结构可稳定完成。该现象是已观测差异，尚不能仅凭概率解释模型内部原因。

### 新留出

H01 主结果为明确的 East office / Shipment S-14 / Tracking code=TRK-008，却三次 unknown。主结果正向概率为 0.72、0.76、0.74，未达到 0.8；反向为 0.13、0.13、0.12。阈值消费正确，不能降阈值后把本轮改判通过。H06 第三次是传输失败，其余留出条件与 oracle 一致。

新留出由其他独立上下文编制；设计记录明确披露编制者从项目正文见过历史空值问题汇总。因此可称“候选冻结后新编任务与结构、未按本轮输出修改”，不能称完全不知道历史失败类型的盲测。源码与文件记录支持冻结顺序，无法单凭文件证明作者从未接触任何其他信息。新任务明确约束当前值或两个时点的比较，也不能据其成绩消除旧任务中过程级“不得修改”的未验证边界。

## 尚不能采用的边界

1. 生产题＋布尔仍有 8 次正确状态不能完成，且有聚合掩盖条件级未知；三态开发筛查没有证明收益。本轮不支持生产接入、通用规则收敛或已校准可靠性。
2. 没观察到 falseComplete 只适用于本轮有限有效响应，不代表错误完成概率为零；传输失败保留为未判定执行结果。
3. 全部固定输入均为合成观察，不证明 SDK 采集正确、自然 PLAN 可用或自由循环稳定。没有保存、实体选择、恢复、后端持久化或业务 R6 验收。
4. 两时点值一致不证明过程从未触碰；固定输入部分未采集动作／事件轨迹。若据新留出调整候选或题目，该集也须降级开发回归。

## 后续循环源码快审

已只读审查尚未执行时的 loop.ts：自然 PLAN 的 intent/value/constraints 原样保留，仅按 SDK instanceId 重绑技术 target；完整生产 questions 保持不变，choice/score 请求不投影；选择场景检查真实 opaque-b 值，入口场景检查新增可编辑表单及空 Reference，并记录输入、保存、添加事件。未发现阻塞隔离诊断执行的源级错误，不等于循环已通过。

首次源码审查发现推进 taskIndex 后可能继承前一任务的 expanded 与 previousObservation。主执行者在启动循环前修正为 expanded=false、previousObservation=observation；已复读 loop.ts:141 确认修正存在。冻结的 regression 候选未因此变动。实际 6 份 PLAN 均仅含一个任务，本轮未触及跨任务运行路径。

## 自然 PLAN 与真实 SDK 循环审计

loop-manifest.json 的全部源码哈希核验通过。六份 PLAN 原始模型回调均只有一次输出、一个 fill_plan 工具调用及一个任务；原始任务的 intent/value/constraints/target 与采纳 batch 一致。两臂复用同一份 PLAN，仅将目标按 SDK instanceId 重绑到当次 observation 的技术 handle，未把 select 的模型 value=Blue 改写为 opaque-b，也未补写入口意图。JEV 之后实际选择了 opaque-b。PLAN 证据为原始模型回调、输入和采纳结果；其网络 wire 未像 JEV 一样捕获，不混称为同一级别的 transport 审计。

68 次 JEV 请求逐一核验 wire、原始 answers 和请求一致性；20 个 Noul 完整 questions 与生产 localResultRequest 根据当前 task 实算结果一致。所有非 Noul 请求与 productionRequest 完全相同。候选仅对 Noul state 做 v2 布尔配对，逆投影后与 productionRequest.state 完全相同。逐条件 Noul 概率消费及 LOW_CONFIDENCE 的 route 阈值均与生产合同一致，没有修改阈值把未知改成完成。

按各请求前最近的 rawObservation 独立重建节点属性、所选值、父子关系；对结果题再重建 action 前观察与 retainedInstances。所有 productionRequest 节点及映射与来源一致。技术 ID 随观察变化，业务值没有被重写。每轮实际只有一次成功 SDK 动作，动作目标与 DOM／事件相符。

| SDK 场景／臂 | 页面终态正确 | 局部循环完成 | JEV 调用 | 结束原因 |
| --- | ---: | ---: | ---: | --- |
| select 原输入 | 3/3 | 0/3 | 36 | 三轮 ROUND_BUDGET |
| select 并排＋布尔 | 3/3 | 3/3 | 12 | 三轮结果验证满足 |
| entry 原输入 | 3/3 | 1/3 | 10 | 两轮 LOW_CONFIDENCE，一轮完成 |
| entry 并排＋布尔 | 3/3 | 1/3 | 10 | 两轮 LOW_CONFIDENCE，一轮完成 |

六轮 select 最终均为 First=KEEP、Second=空串、Category=opaque-b；三个字段的 input 事件为 0/0/1。六轮 entry 最终均有一个 New record 表单和一个可编辑输入，Reference 明确为空串；Add/input/save 事件为 1/0/0。所有独立 DOM oracle 均正确，无观察到错对象、重复输入／新增或错误完成；只有 5/12 轮由 JEV 确认局部完成。事件计数与终态并不证明所有可能的过程行为均未触碰。

### 已确认的入口路由信息缺口

六个 entry 操作后，SDK 原始观察均包含四个节点：Add record 按钮、New record form、Reference input、Save record 按钮。紧接着的 tool_route state.page.nodes 却只含 Add record 一个节点；page.content 仍包含 ReferenceSave record，coverage 明示可扩展到其他已观察元素。因此不能说 SDK 没采集到编辑区，也不能说路由完全没有任何编辑区线索；缺失的是路由的结构化新编辑区节点。该差异可直接定位到生产 local-dispatch 的锚点局部区域投影。

repeat 1 与 3 的四轮在此处 LOW_CONFIDENCE，verify_result 选择概率分别为 0.58/0.61 和 0.61/0.58，未到 0.7 门槛。四轮没有发出任何 Noul 结果题，所以结果阶段的并排＋布尔候选尚未执行，不能用这些失败评价它在入口结果题上的效果。repeat 2 两臂路由概率均为 0.88，随后到达结果题并完成。

这是已确认的信息传递缺口；“补齐结构能解除失败”仍是待验证假设，未证明唯一根因。尤其 repeat 2 同样缺少结构化编辑区节点却成功，因此现有证据不支持简单的充分／必要原因断言。

repeat 2 的 PLAN 意图为“点击‘Add record’按钮，打开新增记录的编辑区”；repeat 1/3 仅为“打开新增记录的编辑区”。具体措辞与成功同时出现，但没有固定同一状态／随机化／交换措辞的因果实验，不能得出“只要 PLAN 写点击就会成功”，也不应改写用户终点为点击成功。新表单真实出现且 Reference 可编辑才是本轮入口 oracle。

选择场景支持在此页面上的局部结果表示诊断，入口场景未显示候选收益；均不能消除固定输入回归的未知退化，或替代选择实体、后端保存、复杂恢复、全局 PLAN 复核和 R6 验收。

## 审计快照

| 原始证据 | SHA-256 |
| --- | --- |
| results.jsonl | f71952a81bfe27d8891556b8de1ffe9ad042328eda75daf81c0a6a14eb2c5f30 |
| regression.jsonl | 211fee91af52627775b8a3c9a06102689e35f5f0b5eb7e4abbad824ee4e058da |
| holdout.jsonl | 39391a63228920d438d3dfe92df7a9a90548633c8a92bd9ec37a0a139b5c3853 |
| loop.jsonl | 82e8930a136903193fecd5b436e29f773db5e6cc745ddf5d383de6bd7c93a735 |
| loop-plans.jsonl | 1fe2336423f7f1e068838aa2ebdaabff7e4915040c1ae8501d2216a827d2b186 |
| loop-manifest.json | f52e8778188f2081d54477ae6fbe4484352bb1bb8608f8a22b9006c39c3ebd68 |

阶段交接：证据审计完成；可继续已授权的隔离诊断，不能据本轮采用候选。审计未修改或重跑模型证据。
