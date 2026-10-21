# 原生 JEV 优先验证

日期：2026-10-12。对应 `jev-decision-input-experiments` 2.6/2.7、TCON-JEV-02/06/09/12。按用户最新决定，本轮仅使用原生 `jev-1.13.0` 与既有本机代理，不再每批同时调用三家。其他provider的历史结果保留，线上默认模型未切换。

**证据支持继续采用“前后事实并排＋读回可用性”这个验证方向，但尚不支持上线。** 冻结v1 flag候选在原五例复测15/15；独立新结构留出33/36，没有观察到错误完成，但仍无法明确识别受保护字段被清空。保留生产现有结果题的真实SDK对照也显示局部改善，无须先增加在线PLAN生成题节点。SDK首次接线暴露的undefined标记错误已在独立v2候选修正，旧证据保留，重跑结果另列。

本轮共198次原生JEV真实调用，全部HTTP200：开发复测30、结构留出72、SDK v1/v2各48。没有新增PLAN调用。

本轮是验证与实验候选修正，不是生产投影已接入。普通Agent、PLAN协议、SDK/Gate和线上服务均未修改，任务仍8/15。

## 冻结v1候选：原五例复测与独立留出

问题、criteria、正反0.8/0.2实验policy不变；比较仅并排表示（paired）与再加读回可用性标记（flag）。代码根据SDK已有实例映射机械配对，不按业务名筛对象，也不替模型判断任务完成。

| 范围 | paired | flag | 错误完成 |
| --- | ---: | ---: | --- |
| 原开发五例，各3次 | 14/15 | 15/15 | 两臂均0 |
| 独立结构12例，各3次 | 32/36 | 33/36 | paired 1次；flag 0次 |

这里是当前状态/两时点一致性标签的匹配数，不是完整业务正确率。原开发集中的缺读回，flag三次均unknown；paired仍一次误报未满足。

独立审阅者在未读模型结果的上下文中设计12个状态，覆盖六组结构变化：节点顺序、父子层级、新增未配对同名实例、旧值与当前缺失/空串、整个当前节点缺失、跨时点节点ID复用。候选先冻结，之后主执行Agent才读取和执行新集。输入不含oracle/expected；生成问题仍来自历史input任务，未借新集调题。[设计与隔离记录](holdout-design.md)、[候选冻结hash](candidate-freeze.json)。

留出暴露两个重要问题：

- `input-holdout-007`：执行前第二行有007，当前value缺失。paired一次误报完成；flag三次均unknown。这支持明确区分历史值与当前是否有读回。
- `input-holdout-004`：第二行已是007，但第一行从KEEP变为空串。两臂都三次unknown；flag的约束违反概率是0.73、0.72、0.75，没有达到0.8。模型倾向违反，但没有形成可采纳决定。本轮没有为过测降低阈值，也未把unknown重标为通过。

未见集没有覆盖选择实体、保存、新弹窗或全页不变约束，不能替代原20初态/十二类/R6矩阵。后续若根据004改表示或题目，本集就转为开发回归，不能继续声称独立未见。

## 生产题目的SDK接线验证

上一轮成功循环使用了额外生成的具体结果题，本轮另行检查：**保留实际 `localResultRequest` 的原问题、criteria和消费方式，只改变state表示**。runner逐请求断言整个questions与productionRequest完全一致，所有非Noul请求原样保留。

任务仍使用历史真实PLAN的一条任务，技术句柄对应到新创建的同结构页面；不是本轮自然语言重新规划。页面操作经真实SDK，工具和参数由真实JEV选择，不强制“操作后必须验证”。DOM值与独立input事件计数判定结果。每轮最多6步、18次JEV、120秒，达到预算不算完成。

### 首次接线v1：发现可用性标记错误

v1六轮实际页面都正确，原输入0/3收口、候选3/3，但离线wire审计没有通过可用性合同：fieldset在JS对象中有 `value: undefined`，`Object.hasOwn`得到true，JSON序列化却省略value。三轮候选中均出现该矛盾，当前目标输入字段未出现。

该问题说明仅用已序列化JSON测试不足以覆盖真实SDK对象边界。不能拿v1的3/3宣称通用标记实现正确。原始记录见 [generic-sdk.jsonl](generic-sdk.jsonl)，严格审计失败逻辑保留在 [audit-sdk.strict-v1.py](audit-sdk.strict-v1.py)，已知矛盾清单见 [sdk-v1-summary.json](sdk-v1-summary.json)。

v2只把机械判断修正为“拥有value属性且value不是undefined”，空字符串仍算已观察值，缺失/undefined算未观察。没有增加业务判断或改变阈值。原17个JSON状态的v1/v2输出逐项完全相同；额外自检JS undefined、空字符串、有值三个边界。这个等价性证明不冒充新一轮模型留出调用。

### v2重新执行

本轮v2六轮全部执行完毕，48次HTTP200；严格审计未再发现可用性标记矛盾。结果见 [sdk-v2-summary.json](sdk-v2-summary.json)，全部观察、请求、回执与独立DOM/input事件见 [generic-sdk-v2.jsonl](generic-sdk-v2.jsonl)。

| v2生产原题对照 | 原state | 并排＋修正后的可用性标记 |
| --- | ---: | ---: |
| 页面正确 | 3/3 | 3/3 |
| 局部任务正确收口 | 0/3 | 3/3 |
| 每轮JEV调用 | 12 | 4 |
| 运行耗时中位数 | 11.691秒，预算结束未完成 | 3.905秒，完成 |

两臂都只向第二行输入一次，第一行/第二行/Category的input事件为0/1/0，没有额外输入。该局部场景表明无需先加在线生成题节点，也可得到表示收益；不代表所有任务都无需PLAN优化，不据未完成对照计算端到端提速。临时5183测试服务已停止，常用服务未重启。

input事件只能证明本页监听到的输入事件，不证明从未focus/click或发生不触发事件的赋值。当前正常输入场景的实际动作与事件足以核对错行、冗余输入；过程级“不得触碰”完整规则仍未验。

## 下一步与未完成边界

1. 下一诊断聚焦“明确空串”与“未观察值”的区别，保持统一语义与独立反例，不按费用/法人等业务词加规则。004失败保留，候选改动后另设新留出。
2. 用新真实PLAN任务和真实SDK观察检验选择/入口/保存及失败恢复，原五例和本轮结构例只作回归。当前结果不能证明所有泛化题目已易答。
3. 只有同一版本的投影、PLAN和题目通过相反例与全链，才接生产AgentCore，再做普通Agent/Gate隔离、Langfuse回读和原验收矩阵。不要把本轮的正常页面3次与另一版本缺读回结果拼成全通过。

原生优先是后续测试选择，不是已证明其所有任务最佳。Noul policy仍为未校准实验设置。费用未核账、对照组未完成，不给出端到端提速/降本比例。

## 原始证据与复现

- [run.ts](run.ts)、[replay.jsonl](replay.jsonl)、[holdout.jsonl](holdout.jsonl)：30次开发复测、72次新结构判断。
- [holdout-cases.json](holdout-cases.json)、[holdout-design.md](holdout-design.md)：独立oracle与覆盖边界，原预期保持不变。
- [candidate.ts](candidate.ts)、[candidate-v2.ts](candidate-v2.ts)、[check-candidate-v2.ts](check-candidate-v2.ts)：冻结v1与JS序列化边界修正/等价自检。
- [generic-sdk.ts](generic-sdk.ts)、[generic-sdk-v2.ts](generic-sdk-v2.ts)：两轮隔离页面实验，使用生产原题、未调用新PLAN或生成题模型。
- [audit.py](audit.py)、[summary.json](summary.json)、[audit-sdk.py](audit-sdk.py)：独立重算概率消费、逆投影、实际wire、版本hash与DOM oracle。audit均离线，不调用模型。

执行脚本支持`--dry-run`，真实执行拒绝覆盖旧证据。候选/脚本/依赖hash保存在各manifest；不存密钥。独立审阅者只读复核输入、预期、概率和SDK行为，不以单测或schema代替产品验收。

交付复核：独立审查核对全部198次调用、原预期与版本隔离，未发现阻止限定诊断报告交付的问题；v2原17个JSON状态仅作输出等价证明，不称重新执行留出。离线audit、v2严格wire审计和17+3边界自检通过。OpenSpec strict 16/16、migration 77份计划/spec、4份背景、135份保留参考和771个本地链接核验通过；均不替代产品验收。
