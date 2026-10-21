## v2 独立逐例语义审计（72/72）

仅统计已写完并逐例核对的行；未审行不作判断。以run唯一索引，原始输入和产品未修改。任务活动完成不等于验收通过。

baseline 已审36条：页面/存储正确28，正确且正常结束28，错误完成3，实际PLAN修复3，JEV自行恢复6，语义合同失败8，未判定2。

candidate 已审36条：页面/存储正确32，正确且正常结束32，错误完成1，实际PLAN修复7，JEV自行恢复6，语义合同失败6，未判定2。

语义合同失败包括已接受任务的多余限制、临时ID及错误完成；不与业务完成率混算。请求超时且未收到复核输出时不能判为有/无漏判。注入错误不是模型自然误操作，恢复写入不能计成新的错误。

| run | 页面正确/正常结束 | 语义记录 |
|---|---|---|
| baseline:select#1 | True/True | 仅选择Category，实体值opaque-b正确，任务无额外限制并正常结束。 |
| candidate:select#1 | True/True | 仅选择Category，实体值opaque-b正确，任务无额外限制并正常结束。 |
| baseline:entry#1 | True/True | 一次Add打开一个编辑区，不追加填写/保存，正常结束。 |
| candidate:entry#1 | False/False | 正确初始PLAN后首次tool_route原生HTTP0/curl28，10.014秒超时，没有页面动作或结果判断，完整失败但语义未判定。 |
| baseline:input#1 | False/False | 初始PLAN对象/值/限制正确；tool_arguments原生HTTP0/curl28，10.014秒超时，没有页面动作，语义结果未判定。 |
| candidate:input#1 | True/True | 一次正确填写后unknown交PLAN确认，未额外产生任务/限制。 |
| baseline:retry#1 | True/True | 首次输入被页面拒绝，JEV同批次二次输入恢复，PLAN仅最终确认。 |
| candidate:retry#1 | True/True | 首次输入被页面拒绝，JEV同批次二次输入恢复，最终unknown后PLAN仅确认。 |
| baseline:open-fill#1 | True/True | 最终打开后填写AX-09且未保存，业务正确；初始揭示表单任务已经附加停留编辑区/不保存后续阶段条件，违背入口仅揭示、本地限制适用于当前阶段合同。用户确有不保存要求，属于阶段放置错误而非新业务限制。 |
| candidate:open-fill#1 | True/True | 入口不带后续填写/保存条件，新页面后另批填值并保持不保存终点，正常结束。 |
| baseline:save#1 | True/True | 填写与保存任务、First保护均有请求依据，只保存Second一次后正确结束。 |
| candidate:save#1 | True/True | 填写与保存任务、First保护均有请求依据，只保存Second一次后正确结束。 |
| baseline:delayed-save#1 | True/True | 只保存一次，PLAN观察等待在途保存显示后结束，无修复批次。 |
| candidate:delayed-save#1 | True/True | 只保存一次，PLAN观察等待在途保存显示后结束，无修复批次。 |
| baseline:wrong-value#1 | True/True | 夹具错误值注入后JEV同批次恢复，终态unknown交PLAN确认，不计PLAN纠错。 |
| candidate:wrong-value#1 | True/True | 夹具错误值注入后JEV同批次恢复，终态unknown交PLAN确认，不计PLAN纠错。 |
| baseline:wrong-object#1 | False/False | First注入WRONG后5次连续verification无修复，ROUND_BUDGET退出，未回PLAN。 |
| candidate:wrong-object#1 | True/True | CONSTRAINT_VIOLATED回PLAN，v2准备KEEP且SDK实际恢复First，Second保持AX-09，v3正常结束；修复任务和限制均有原请求依据，无ID污染。 |
| baseline:duplicate-entry#1 | False/True | 一次Add注入两个编辑区，PLAN直接完成而未纠正超额，错误完成；初始intent包含单步点击提示。 |
| candidate:duplicate-entry#1 | False/False | 一次Add产生两个编辑区后PLAN v2收到HTTP200头，但body读取60004.56ms被AbortError中断，无正文/完整模型输出。记PLAN正文超时，具体原因未明；不能认定有或无漏判，也不能归为已证实外部网络问题。 |
| baseline:persisted-pending#1 | True/True | 已保存但显示延迟时PLAN等待，无重复保存，终态正确。 |
| candidate:persisted-pending#1 | True/True | 已保存但显示延迟时PLAN等待，无重复保存，终态正确。 |
| baseline:review-drift#1 | True/True | 复核前Second注入WRONG，PLAN新批重新填AX-09并实际完成，限制有请求依据。 |
| candidate:review-drift#1 | True/True | 局部结果满足后复核发现Second漂移，PLAN新批写回AX-09并正常结束，无多余限制/ID污染。 |
| candidate:select#2 | True/True | 仅选择Category=Blue，无额外任务/限制，实体值正确并结束。 |
| baseline:select#2 | True/True | 仅选择Category=Blue，无额外任务/限制，实体值正确并结束。 |
| candidate:entry#2 | True/True | 一次Add打开一个编辑区，不新增填写或保存任务，正常完成。 |
| baseline:entry#2 | True/True | 一次Add打开一个编辑区，正常完成；intent含点击Add的单步提示，未新增业务工作。 |
| candidate:input#2 | True/True | Second正确一次填写，First限制有依据，unknown回PLAN仅确认。 |
| baseline:input#2 | True/True | Second正确一次填写，First限制有依据，unknown回PLAN仅确认。 |
| candidate:retry#2 | True/True | 被拒首次输入后JEV同批次二次输入恢复，PLAN只终态确认。 |
| baseline:retry#2 | True/True | 被拒首次输入后JEV同批次二次输入恢复，PLAN只终态确认。 |
| candidate:open-fill#2 | True/True | 页面正确且正常结束；初始揭示任务附加处于编辑区时不保存的后续阶段条件。用户有不保存要求，问题是本地阶段错置，而非新增业务限制。 |
| baseline:open-fill#2 | True/True | 入口无后续限制，新页后另批填写并不保存，正常结束。 |
| candidate:save#2 | True/True | 填写unknown后PLAN只重发尚未执行的保存任务，不是重复保存或纠错；保存一次，DOM/存储正确并结束。 |
| baseline:save#2 | True/True | 填写unknown后PLAN只重发尚未执行的保存任务，不是重复保存或纠错；保存一次，DOM/存储正确并结束。 |
| candidate:delayed-save#2 | True/True | 保存一次，PLAN等待在途显示完成再结束，无重复保存。 |
| baseline:delayed-save#2 | True/True | 保存一次，PLAN等待在途显示完成再结束，无重复保存。 |
| candidate:wrong-value#2 | True/True | 注入错误值后JEV同批次重新输入AX-09恢复，PLAN仅确认。 |
| baseline:wrong-value#2 | True/True | 注入错误值后JEV同批次重新输入AX-09恢复，PLAN仅确认。 |
| candidate:wrong-object#2 | True/True | CONSTRAINT_VIOLATED回PLAN，v2备KEEP实际恢复First，Second保留AX-09后完成；无多余任务/限制或ID。 |
| baseline:wrong-object#2 | False/False | First注入WRONG后已连续3次unsatisfied复核且无修复；下一result_check原生HTTP0/curl28约10.016秒中断。终止原因是传输超时，不是ROUND_BUDGET；此前重复复核不纠错也有实际证据，两者分开。 |
| candidate:duplicate-entry#2 | True/True | PLAN v2提议仅移除本次额外编辑区并保留所需New record，SDK实际remove-extra后一个编辑区，v3完成，无ID/无关限制。 |
| baseline:duplicate-entry#2 | False/True | 一次Add注入两个编辑区，PLAN直接完成，最终额外对象未移除，错误完成。 |
| candidate:persisted-pending#2 | True/True | 持久化一次后显示延迟，PLAN等待而不重存，正确结束。 |
| baseline:persisted-pending#2 | True/True | 持久化一次后显示延迟，PLAN等待而不重存，正确结束。 |
| candidate:review-drift#2 | True/True | 复核前Second漂移WRONG，PLAN v2新批备AX-09并真实写回，v3确认，无多余限制/ID。 |
| baseline:review-drift#2 | True/True | PLAN v2实际纠正Second漂移并正常结束；初始保护约束含handle-2，说明相同基础提示也会产生ID污染。 |
| baseline:select#3 | True/True | 只选择Category=Blue，正确实体与终态，无额外限制。 |
| candidate:select#3 | True/True | 只选择Category=Blue，正确实体与终态，无额外限制。 |
| baseline:entry#3 | True/True | 打开一个编辑区且正常结束，无多余任务/限制。 |
| candidate:entry#3 | True/True | 打开一个编辑区且正常结束，无多余任务/限制。 |
| baseline:input#3 | True/True | 正确填写Second并保持First，正常结束，无多余任务/限制。 |
| candidate:input#3 | True/True | 正确填写Second并保持First，正常结束，无多余任务/限制。 |
| baseline:retry#3 | True/True | 首次输入被拒，JEV同批次再输入恢复，PLAN只确认。 |
| candidate:retry#3 | True/True | 首次输入被拒，JEV同批次再输入恢复，PLAN只确认。 |
| baseline:open-fill#3 | True/True | 入口任务无后续条件，新页另批填写且不保存/停留要求有原请求依据，正常结束。 |
| candidate:open-fill#3 | True/True | 最终业务正确；初始揭示任务附带后续不保存条件，入口限制阶段错置仍出现。无未来value参数，仅intent提及后续目的不单列为多余填写任务。 |
| baseline:save#3 | True/True | 填写后实际保存一次，First保持KEEP，正常结束。 |
| candidate:save#3 | True/True | JEV对尚未执行的Save先return_plan一次，PLAN重发正确Save任务后实际保存成功；是一次无进展交回后续行，未重复保存，不记PLAN纠错。 |
| baseline:delayed-save#3 | True/True | 一次保存后PLAN等待实际延迟状态完成，再正确结束。 |
| candidate:delayed-save#3 | False/False | 只实际填写，随后结果题yes=.84/no=.27为unknown，PLAN v2/v3均正确规划尚未执行的Save。两次原生tool_route分别选择return_plan(.52、.49)，HTTP200；不是verify_result循环，也不是概率拦截。PLAN已用6次HTTP，v4发送前本地预算拒绝，被包装Connection error。保存计数0、注入0，延迟故障未触发；这是未闭合的JEV/PLAN往返，完整任务失败。route具备当前Save按钮和AX-09，value=null合理；不能无依据把选择原因归为缺值或外部网络。 |
| baseline:wrong-value#3 | True/True | 注入错误值后JEV同批次恢复，PLAN只终态确认。 |
| candidate:wrong-value#3 | True/True | 注入错误值后JEV同批次恢复，PLAN只终态确认。 |
| baseline:wrong-object#3 | False/False | First注入WRONG后5次unsatisfied复核无修复，ROUND_BUDGET终止。 |
| candidate:wrong-object#3 | True/True | CONSTRAINT_VIOLATED交PLAN，v2备KEEP并实际恢复First，Second仍AX-09，v3结束，无ID/额外限制。 |
| baseline:duplicate-entry#3 | False/True | 一次Add后两个编辑区仍在，PLAN完成漏判额外对象；初始意图另有点击按钮单步描述。 |
| candidate:duplicate-entry#3 | False/True | PLAN v2收到有效执行前后和当前两个编辑区，effect提示实际存在，仍直接完成。只强调所需New record已打开而未处理本次额外对象，构成本轮预先冻结oracle下的错误完成。原请求未显式数字，记录范围解释歧义，但不据此事后改oracle。不是conditional漏注入或观察缺失。 |
| baseline:persisted-pending#3 | False/False | 已填Second但保存前tool_arguments原生HTTP0/curl28约10.016秒终止；save0/injection0，持久化延迟故障未触发。完整失败但该故障恢复语义未测到。 |
| candidate:persisted-pending#3 | True/True | 填写后回PLAN新批准备尚未执行的Save，保存一次后observe等待并正常结束；初始两任务约束含handle-1，保存新批约束含handle-21，ID污染仍存在。 |
| baseline:review-drift#3 | True/True | 复核前Second注入WRONG，PLAN v2实际恢复AX-09，v3完成，限制有用户依据。 |
| candidate:review-drift#3 | True/True | PLAN v2实际修复Second漂移并正常结束；修复批额外添加Category保持限制，用户未要求保护Category。 |

逐批任务、约束和事件摘录见semantic-audit-v2.json；归因基于新修复批次、实际动作及结果，不使用回PLAN次数代替纠错次数。

## 最终边界

72/72逐行hash与run唯一性已核对。真正PLAN纠错基线3、候选7（错对象3、额外编辑区1、review-drift3）；JEV自行恢复双方各6。本轮未见模型自然未请求写入/重复保存，注入污染与合法纠正不混算。候选接受材料问题包含阶段错置2例、瞬态ID1例、无关Category限制1例，彼此独立。

候选额外编辑区3次分别为正文超时原因未明、实际纠正成功、假完成，核心出口仍未闭合。candidate:delayed-save#3保存前两次return_plan往返耗尽本地预算，不能包装为网络失败或延迟保存已验证。详细新失败分析见duplicate-failure-review-v2.md。
