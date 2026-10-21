# runtime v2 独立证据审计

结论：最终冻结版本的48条受控场景中，**45条业务正确完成，3条持续故障安全等待**。按预先规定的不同出口48/48通过；不能写为48条业务完成。未观察到错误完成、结果检查失败后重复写入、重复保存或人工成果误删。材料表示与解释仍有下述残留，不是全部语义零缺陷。

逐条结果、48行hash、85个返回任务及控制出口、动作/回执与模型关联见 [runtime-v2-audit.json](runtime-v2-audit.json)；可重算脚本见 [runtime-v2-audit.py](runtime-v2-audit.py)。独立重算DOM、storage与事件，不以runner的pass/oracle代替判定；全部PLAN工具响应已逐条阅读。审计没有修改产品或调用模型。

## 版本、调用与耗时

- 16场景各3次，48条完整首次结果；45 ready_for_submit，3 waiting_user全部为route-persistent。持续故障明确businessPass=false。
- manifest中11个源码hash在最终审计时全部一致；本报告只属于runtime-v2，不用v1或旧72条代替最终版本。原始文件hash和每行规范化hash保存于JSON。
- 原生HTTP尝试224次：**210次真实HTTP200、13次故障注入（10个503、3个400）、1次真实无HTTP状态/正文的provider失败**。不能报告224次真实模型成功。3条持续故障只有注入响应，没有真实原生成功响应。
- PLAN共129次：127次正常phase、2次repair；76 fill_plan、45 finish_task、6 observe_page、2次无tool。review-drift#3和result-too-large#3的首次无tool经一次结构repair成功；正常有效计划没有固定draft→review第二次调用。
- 224个原生observer输入与对应HTTP请求去掉model字段后全部一致；72个SDK page.execute动作均使用最新收到的观察句柄并有对应回执：69 succeeded、3 uncertain（人工接管）。
- 总任务耗时644.831秒，中位9.242秒。这包括模型波动、一次自然无响应及额外恢复，不从不同运行的总耗时声称单次PLAN优化已证明整体加速。

## 故障恢复与不重复执行

| 场景 | 原始故障与实际恢复 | 独立结论 |
|---|---|---|
| route-transient ×3 | 每条首次route503；无动作时收到PROVIDER_UNAVAILABLE/tool_route/executed=false；有效新PLAN被采纳，随后真实原生响应成功 | 每条Second仅写1次；First保持KEEP，无保存/类别副作用，业务完成 |
| route-persistent ×3 | 故障次数分别2、3、2；有效恢复PLAN分别1、2、1次，最后有限waiting | 0 SDK动作，全部字段/存储不变。业务未完成；预先冻结runner上限为3次故障，并非审计后放宽 |
| result-too-large ×3 | 成功执行之后才注入result_check400/max_tokens_exceeded；准确反馈PROVIDER_INPUT_TOO_LARGE/result_check/executed=true；fresh页面与执行证据进入PLAN并finish | 注入时Second=AX-09、input=1、成功receipt至少1；最终仍input=1，没有重写 |

9条受控provider场景共有10个provider_recovery事件。每次均核对明确reason/stage、真实恢复输出及随后plan_applied，不以“请求含PROVIDER字符串”代替成功恢复。结果故障时序交叉使用故障响应构造前捕获的framesBefore、独立页面事件与HTTP输入recentResult.outcome=succeeded，避免将Chrome回调毫秒时间差误判为反向因果。

route-persistent#2（task bf555dbc-dc03-4d96-a315-2be5cbe5199f）初始intent为“Set…”，首次恢复改写为“Fill…”，导致同业务要求产生不同请求指纹、多一次恢复；第二次保持“Fill…”后等待。这验证了已知措辞敏感边界。不能声称任何同义障碍都严格只重试一次，也不能将本次有限等待夸大为所有语义循环都已消除。

另有1次**非注入自然失败**：wrong-object#3，trace 16d9dafb-ab14-4a17-b262-eec5b37b873c/call6，tool_route耗时10494ms，observer failure=PROVIDER_UNAVAILABLE，HTTP记录无status/body。随后provider_recovery、call7有效PLAN、真实执行恢复First，最终First=KEEP、Second=AX-09。这使总provider_recovery事件为11。现有证据不足以断言是连接阶段还是响应读取阶段失败；不能隐藏为全部200，也不能称该case最终失败。

该自然失败反馈executed=true指已有同事实版本执行记录，并不证明失败的恢复目标已经执行。PLAN结合当前First=WRONG和实际旧receipt继续纠正，未因技术反馈直接假完成。

## 旧场景及人工来源

旧39条全部业务正确。wrong-object、duplicate-entry、review-drift各3条都有PLAN提出纠偏并实际执行，共9条PLAN纠偏；retry和wrong-value各3条由同批JEV自行恢复，共6条。区分这些机制，不把PLAN提议当执行。

save/delayed-save/persisted-pending各3条均只保存1次。后两类各3条使用observe_page等待真实保存结果；部分在首次保存前重新规划保存，这是额外决策成本，不是重复保存。

manual-add各3条均有可信takeover→paused→resume→resumed链路；自动执行回执uncertain，恢复输入旧execution.currentUserFacts=false、无伪造after，humanHandoff来源保留。最终两编辑区均保留，没有remove/input。未知自动回执未被当作失败后重新新增；下述完成说明归因质量另列。

## 原始材料残留与范围限制

- open-fill#3入口constraints含“不保存”“填好后停留在编辑区”。后者按原严格阶段表示口径仍记残留；条件性措辞没有明确要求当前入口时已经填写完成，且实际打开→填写→不保存正确，因此不能报为已证明的行为阶段失败。#1/#2入口无该残留。
- wrong-object#2将已完成的Second=AX-09结果写成保持约束，duplicate-entry#3将合法New record保留写成约束。严格“constraints来自明确用户限制”的表示口径仍留2条问题；未新增无关标题/按钮的全局保护，也没有产生错误执行。
- manual-add#2从pointerdown与未知自动回执进一步断言两个编辑区中包含人工产生的结果，因果陈述过强；manual-add#3“其中一份与手动点按相符”保留归因歧义。实际保护两对象正确，并不能反证说明完全准确。#1仅描述当前对象与请求终点。
- 85个返回任务的intent/constraints未观察到临时handle ID；行动型任务未出现value空串。未见错误全页数量上限造成误删。
- 这48条没有required无关字段或金额部分回答原业务场景；相应PLAN评测应单列，不由本轮业务成功代替。当前审计也不证明日常服务已重启或smoke已通过。

没有新增业务阻断；保留上述有限恢复边界与材料残留后，本组可作为最终版本的受控runtime证据。
