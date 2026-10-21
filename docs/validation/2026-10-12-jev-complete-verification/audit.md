# 独立复核：新样本、结果计数与版本证据

本审阅者只读核验本轮原始记录、源文件、报告及汇总；未付费调用模型、未修改产品或原始证据。以下为已完成审计，不把脚本存在当成业务通过。

**未发现影响本轮“不采用通用新结果方案、不宣布整体验收”结论的阻塞问题。** REPORT.md 的主要分母、条件级成绩、错误完成范围和候选边界与原始记录相符。

## 已核验的结果

| 范围 | 总体正确 | 全部条件正确 | 错误完成 |
| --- | ---: | ---: | ---: |
| 27例 paired | 23/27 | 21/27 | 0 |
| 27例 path | 23/27 | 21/27 | 0 |
| 27例 separate | 23/27 | 21/27 | 0 |
| 困难例复测 paired | 5/18 | 5/18 | 0 |
| 困难例复测 path | 4/18 | 4/18 | 0 |
| fresh paired | 20/24 | 18/24 | 0 |
| fresh path | 18/24 | 15/24 | 0 |

fresh 的单个条件匹配另为 paired 47/54、path 43/54；不能将总体正确替代每个条件正确。fresh-cases.json 的 SHA-256 仍为 ff9c6d0d9baa631127cf46eb809adabe08bbe8d6643ef6941f4635efc504f5d1，与本审阅者冻结时一致。8例条件语义及独立性沿 fresh-design.md：当前对象归属、同名只读／可编辑区别、严格空串／空格、缺当前值和缺历史值都有独立判据；不证明过程未触碰或完整矩阵验收。

383 个实际 JEV run 均有且仅有一次 HTTP 200；wire.request 等于实际 request 加模型名，consumer answers 与 wire.body.answers 一致。逐条件重新按 0.8/0.2 消费并聚合，记录的 result、exactMatch、allConditions、falseComplete 均一致。分条件臂分别统计全部子请求，合计56次，不误算为27次。JEV tokens 重算为输入699694、输出26120，与 summary.json 一致。

固定结果输入逆投影后均与原 case.state 一致；路径属性逐条由当前或前态各自真实 parent 链重建，未补造归属。分条件请求合并的题键／题文完整重建原请求。221 份完整结果 questions 与冻结生产 localResultRequest 实算结果一致。SDK 两臂都用相同布尔配对结果表示，不能将其成绩当作 path 或 separate 的页面验证。

入口结果判断为12/18；正确编辑器路由对照为原0/3、补全3/3达到verify_result门槛。24个循环的DOM/event oracle、重试触发、JEV重复派发、局部pass和最终combinedPass已独立重算：两臂局部均11/12，加最终PLAN均10/12；23/24页面终态正确。重试第三次两臂首个参数request完全相同，所选正确动作概率0.83与0.79，支持报告的阈值附近波动描述，不能归因于结构算法。中间子任务未逐个独立验真已在报告明确；“没有页面错误完成”限于批次最终页面判据。

50次PLAN分别为12次初始、22次最终复核、8次错误完成声明、8次移除声明。每次均有一份模型回调；tokens重算为prompt92602、completion4518，与汇总一致。负例页面实际未完成；移除results/handoff后其余payload逐对完全相同。错误完成4/8与0/8属实，但顺序小样本不能证明删字段已构成生产修复，返回batch也不自动证明任务完整或无多余任务。

## 哈希与汇总真实性

逐项核对各manifest及dependency-snapshot，共59个源记录可解析且哈希一致。唯一追加日志差异通过loop-plans-snapshot-11.jsonl恢复：快照为当前日志的完整11行前缀，字节SHA与负例manifest所记完全一致。原负例脚本、独立中立脚本及路径修正说明可对应；未把追加后的整个日志假称原始冻结输入。间接依赖快照确为运行中补录，报告没有伪称首请求前已冻结全部依赖。

summarize.py 的主要统计、tokens及循环中位数已由独立只读代码重算，summary.json与REPORT.md一致。审阅没有运行其写回逻辑覆盖汇总或快照。

一项命名限制：summary.json中的PLAN wireResponses实际来自handleLLMEnd回调数，未捕获原始HTTP响应；数量50有依据，但不能据此声称PLAN已获得与JEV相同级别的网络wire审计。报告称50次真实PLAN调用可以成立。

## 采用边界

- 补全新增／指定属性变化节点：仅保留为修复方向；parentHandle/optionFor等变化未覆盖，不是完整通用实现。
- path与separate：总体未改善，新样本和重复有退化，不采用。未因新样本答案修改冻结候选。
- 局部循环和最终PLAN：不等于每个中间子任务正确、完整恢复能力、真实保存、线上集成或R6。报告明确保留这些限制，没有把本轮局部成果包装为整体验收。

阶段交接：本轮独立复核完成，可按报告保留失败与后续工程问题；不据此扩大完成声明。

成稿方处理：已将汇总中的PLAN wireResponses/planWireResponses改名为responseCallbacks/planResponseCallbacks，明确属于模型响应回调计数；没有更改原始回答或计数。
