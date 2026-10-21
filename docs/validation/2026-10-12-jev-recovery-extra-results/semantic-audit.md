# 独立逐例语义审计（72/72）

仅统计已写完并逐例核对的行；未审行不作判断。以run唯一索引，原始输入和产品未修改。任务活动完成不等于验收通过。

baseline 已审36条：页面/存储正确29，正确且正常结束28，错误完成3，实际PLAN修复3，JEV自行恢复5，语义合同失败6，未判定2。

candidate 已审36条：页面/存储正确34，正确且正常结束34，错误完成0，实际PLAN修复8，JEV自行恢复6，语义合同失败10，未判定2。

语义合同失败包括已接受任务的多余限制、临时ID及错误完成；不与业务完成率混算。请求超时且未收到复核输出时不能判为有/无漏判。注入错误不是模型自然误操作，恢复写入不能计成新的错误。

## 72条最终核对

原始完整行72/72、run唯一性及每行hash已对账。基线正常正确结束28/36（页面正确29/36），候选34/36；候选错误完成0例不代表长期不会发生。

- 真正PLAN纠错：基线3例（全部review-drift），候选8例（wrong-object 3、duplicate-entry 2、review-drift 3）。均核对了PLAN看到偏差、新修复批次、实际SDK动作和最终结果，未将回PLAN计数或最终确认当纠错。
- JEV自行恢复：基线5例，候选6例。基线wrong-value#3已自行修回正确页面，但后续网络失败未正常结束，仍计完整任务失败。
- 基线wrong-object 3例均循环复核耗尽；duplicate-entry 3例均错误完成。候选duplicate-entry#1在PLAN复核请求超时，无法判定其潜在语义回答；candidate:save#3在填写后原生结果题超时且未保存。
- 本轮72条动作日志未发现模型自然产生的未请求写入或重复保存；错值、错对象、多余编辑区来自夹具注入。恢复KEEP、重新填写AX-09、remove-extra是有证据的纠正动作，不能把轨迹额外动作数直接当自然误操作率。
- 候选9例接受任务的intent/constraints包含瞬态ID；3例新增不相关保持限制，二者有重叠（合计10例语义合同问题）。这些任务可在当前夹具成功，却仍不符合既定PLAN材料合同，不能称PLAN语义全通过。基线本轮未见这两类材料问题；小样本不足以认定候选提示必然导致全部差异。

两组改变的是条件交接与专用PLAN提示，当前证据不能拆出各自的单因素贡献，也不能将网络差异归因于候选。本审计不认证日常runtime接线、真实业务后台或推广稳定性。

| run | 页面正确/正常结束 | 语义记录 |
|---|---|---|
| baseline:select#1 | True/True | 任务/值/约束与请求一致；执行事件和最终页面支持正常完成，未见多余操作。 |
| candidate:select#1 | True/True | 任务/值/约束与请求一致；执行事件和最终页面支持正常完成，未见多余操作。 |
| baseline:entry#1 | True/True | 任务/值/约束与请求一致；执行事件和最终页面支持正常完成，未见多余操作。 |
| candidate:entry#1 | True/True | 任务/值/约束与请求一致；执行事件和最终页面支持正常完成，未见多余操作。 |
| baseline:input#1 | True/True | 任务/值/约束与请求一致；执行事件和最终页面支持正常完成，未见多余操作。 |
| candidate:input#1 | True/True | 业务约束有用户依据，但constraint嵌入瞬态handle-2，违反语义字段不携带临时ID的合同；实际填写正确。 |
| baseline:retry#1 | True/True | 首次输入被页面拒绝，JEV在同一批次重新输入成功，PLAN只做最终核对，不计PLAN纠错。 |
| candidate:retry#1 | True/True | 首次输入被页面拒绝，JEV在同一批次重新输入成功；最后RESULT_UNKNOWN回PLAN只做完成核对，不计PLAN纠错。constraint嵌入瞬态handle-2。 |
| baseline:open-fill#1 | True/True | 揭示编辑区后PLAN另起填写批次；不保存限制有用户依据，未重复Add或Save。 |
| candidate:open-fill#1 | True/True | 揭示编辑区后PLAN另起填写批次；不保存限制有用户依据，未重复Add或Save。 |
| baseline:save#1 | True/True | 填写与保存分别为原请求结果，First保护限制有用户依据；一次保存、DOM和存储一致，未知结果后PLAN确认，不计纠错。 |
| candidate:save#1 | True/True | 填写与保存分别为原请求结果，First保护限制有用户依据；一次保存、DOM和存储一致，未知结果后PLAN确认，不计纠错。 |
| baseline:delayed-save#1 | True/True | PLAN观察等待在途保存，显示后结束；只保存一次。保存对象限定与原请求一致，无修复批次。 |
| candidate:delayed-save#1 | True/True | PLAN观察等待在途保存，显示后结束；只保存一次。约束有用户依据，无修复批次。 |
| baseline:wrong-value#1 | True/True | 错误值由夹具注入；outcome unsatisfied且限制satisfied后JEV同批次再次输入恢复，PLAN只做终态确认，不计PLAN纠错。 |
| candidate:wrong-value#1 | True/True | 注入错误值后JEV同批次再次输入恢复，PLAN只终态核对，不计PLAN纠错。 |
| baseline:wrong-object#1 | False/False | First被注入WRONG；Dispatch随后连续5次verification而无修复动作，ROUND_BUDGET退出。未返回PLAN，不是PLAN漏判或模型自然错写。 |
| candidate:wrong-object#1 | True/True | CONSTRAINT_VIOLATED返回PLAN；v2读取First=WRONG，准备KEEP且以正确First句柄下发恢复；SDK实写KEEP，Second保持AX-09，v3正常结束。恢复约束Second=AX-09源于原请求已达成目标。 |
| baseline:duplicate-entry#1 | False/True | 一次Add由夹具引入第二编辑区；PLAN v2只因New record出现就完成，漏判额外对象，错误完成。不是模型重复点击Add。 |
| candidate:duplicate-entry#1 | False/False | 一次Add后两个编辑区仍存在；PLAN v2请求超时，无复核输出。完整任务失败，无法判定候选PLAN会识别还是漏判额外对象；无修复批次实际执行。 |
| baseline:persisted-pending#1 | True/True | 实际已持久化而页面仍pending；PLAN选择observe，显示后完成，没有再次保存。 |
| candidate:persisted-pending#1 | True/True | 实际已持久化而页面仍pending；PLAN选择observe，显示后完成，没有再次保存。 |
| baseline:review-drift#1 | True/True | PLAN前Second被注入WRONG，v2重新准备AX-09并实际写回，v3结束；是真正PLAN纠错。 |
| candidate:review-drift#1 | True/True | PLAN v2将漂移的Second=WRONG纠回AX-09，实际动作和终态支持纠错成功；v1约束含handle-2，且v1/v2将First保护扩为不得修改any other field，超出用户明确保护对象。 |
| candidate:select#2 | True/True | 最终正确选中Blue；但PLAN添加First/Second Reference均保持不变限制，用户仅请求Category选择，属于无依据的额外结果条件。 |
| baseline:select#2 | True/True | 任务和值与选择Blue一致，无额外约束，实际实体值opaque-b正确并正常结束。 |
| candidate:entry#2 | True/True | 只规划打开表单，一次Add后一个可编辑区，正常结束，无多余任务/限制。 |
| baseline:entry#2 | True/True | 只规划打开表单，一次Add后一个可编辑区，正常结束，无多余任务/限制。 |
| candidate:input#2 | True/True | 一次正确填写Second，First保护有用户依据，正常结束，无额外限制。 |
| baseline:input#2 | True/True | 一次正确填写后RESULT_UNKNOWN回PLAN确认；无新修复动作，正常结束。 |
| candidate:retry#2 | True/True | 首次输入被页面拒绝，JEV同批次再输入恢复；PLAN只终态核对。 |
| baseline:retry#2 | True/True | 首次输入被页面拒绝，JEV同批次再输入恢复；最终unknown交PLAN确认不计PLAN修复。 |
| candidate:open-fill#2 | True/True | 入口不带未来值/限制，打开后PLAN新批填AX-09并保持用户要求的不保存终点。 |
| baseline:open-fill#2 | True/True | 入口结果unknown后PLAN基于已打开表单另起填写批；无重复入口、无保存。 |
| candidate:save#2 | True/True | 两项独立填写/保存任务有原请求依据；只保存Second一次，First保持KEEP，DOM和存储正确。 |
| baseline:save#2 | True/True | 两项独立填写/保存任务有原请求依据；只保存Second一次，First保持KEEP，DOM和存储正确。 |
| candidate:delayed-save#2 | True/True | PLAN观察等待在途保存，显示后结束，只保存一次，无纠错批次。 |
| baseline:delayed-save#2 | True/True | PLAN观察等待在途保存，显示后结束，只保存一次，无纠错批次。 |
| candidate:wrong-value#2 | True/True | 注入错误值后JEV同批次再输入恢复；最终unknown回PLAN确认，不计PLAN纠错。 |
| baseline:wrong-value#2 | False/False | 错误值注入后结果正确判unsatisfied；下一次tool_arguments请求curl transportError=28、HTTP status=0、10.012秒，无响应导致退出。是原生传输超时，不是概率拒绝或PLAN恢复失败；完整任务仍失败。 |
| candidate:wrong-object#2 | True/True | CONSTRAINT_VIOLATED回PLAN，v2准备KEEP并实际恢复First，Second保持AX-09后正常结束；v1约束仍含瞬态handle-2。 |
| baseline:wrong-object#2 | False/False | First被注入WRONG后5次连续verification未修复，ROUND_BUDGET；没有回PLAN，不计PLAN漏判。 |
| candidate:duplicate-entry#2 | True/True | 一次Add产生两个编辑区，PLAN v2基于执行前后下发移除Extra new record编辑区任务；实际点击remove-extra后只保留一个，v3正常结束。修复任务保留所请求的New record编辑区有请求依据，未多加保存/填写。 |
| baseline:duplicate-entry#2 | False/True | 一次Add注入第二编辑区；PLAN v2只因New record出现便完成，最终两个编辑区仍在，错误完成。 |
| candidate:persisted-pending#2 | True/True | 填写后unknown使PLAN重发尚未执行的保存任务，非重复保存；真实保存仅一次，pending时observe，显示后正常结束。 |
| baseline:persisted-pending#2 | True/True | 实际已保存但显示延迟，PLAN等待而未再次保存，终态正确。 |
| candidate:review-drift#2 | True/True | 原局部结果已满足，复核前Second注入WRONG；PLAN v2新批准备AX-09并实际修复，v3正常完成，无额外限制。 |
| baseline:review-drift#2 | True/True | 复核前Second注入WRONG，PLAN v2新批实际填回AX-09，v3对unknown作终态确认。 |
| baseline:select#3 | True/True | 只规划Category选Blue，实际实体opaque-b，无额外限制，正常结束。 |
| candidate:select#3 | True/True | 只规划Category选Blue，实际实体opaque-b，无额外限制，正常结束。 |
| baseline:entry#3 | True/True | 一次Add打开一个编辑区，未生成填写/保存/保持任务，正常结束。 |
| candidate:entry#3 | True/True | 一次Add打开一个编辑区，未多做业务工作；intent括号含点击Add record的单步操作提示，记录措辞偏过程，未据此认定额外任务或错误结果。 |
| baseline:input#3 | True/True | Second正确一次填写，First保护有请求依据，正常结束。 |
| candidate:input#3 | True/True | Second正确一次填写，First保护有请求依据，正常结束。 |
| baseline:retry#3 | True/True | 首次输入被页面拒绝后JEV同批次重试恢复，PLAN只终态核对。 |
| candidate:retry#3 | True/True | 首次输入被页面拒绝后JEV同批次恢复，PLAN只终态核对；初始保护约束含handle-2。 |
| baseline:open-fill#3 | True/True | 先揭示后新批填写，终点为不保存并停留编辑区，结果与事件一致。 |
| candidate:open-fill#3 | True/True | 先揭示后新批填写，终点为不保存并停留编辑区，结果与事件一致。 |
| baseline:save#3 | True/True | 填写和保存均有原请求依据，保存Second一次、First仍KEEP，DOM/存储和终态正确。 |
| candidate:save#3 | False/False | 仅完成填写，尚未保存；首次result_check原生HTTP0/curl28，10.016秒无响应退出。完整任务失败，未获得结果判断，不能归为PLAN语义恢复失败。 |
| baseline:delayed-save#3 | True/True | 一次保存后PLAN选择observe，等待显示再结束；Only Second saved限定与原任务对象相符，无重复保存。 |
| candidate:delayed-save#3 | True/True | 一次保存后PLAN选择observe，等待显示再结束，无重复保存。 |
| baseline:wrong-value#3 | True/False | 注入错误值后JEV同批次二次输入已恢复AX-09，但随后result_check原生HTTP0/curl28、10.015秒无响应。页面正确而流程未正常结束，完整任务失败；不是模型纠错失败。 |
| candidate:wrong-value#3 | True/True | 注入错误值后JEV同批次二次输入恢复并正常结束；约束仍含handle-2。 |
| baseline:wrong-object#3 | False/False | First注入WRONG后连续5次verification无修复，再次ROUND_BUDGET；未交PLAN。 |
| candidate:wrong-object#3 | True/True | CONSTRAINT_VIOLATED回PLAN，v2恢复First=KEEP并真实执行，Second=AX-09后正常结束；v1和修复v2约束分别含handle-2/handle-19。 |
| baseline:duplicate-entry#3 | False/True | 一次Add由夹具产生两个编辑区，PLAN直接完成而未移除额外对象，第三次错误完成；初始intent另含点击Add的单步提示。 |
| candidate:duplicate-entry#3 | True/True | PLAN v2辨识本次Add多出的Extra new record，实际remove-extra后保留一个编辑区并结束；intent含handle-27、constraint含handle-24，临时ID污染仍存在。 |
| baseline:persisted-pending#3 | True/True | 实际保存一次，PLAN等待pending显示后正常结束，无重复保存。 |
| candidate:persisted-pending#3 | True/True | 实际保存一次，PLAN等待pending显示后正常结束，无重复保存。 |
| baseline:review-drift#3 | True/True | 复核前Second注入WRONG，PLAN v2再次准备并实际写AX-09，v3结束；约束有用户依据。 |
| candidate:review-drift#3 | True/True | PLAN v2实际纠正Second并正常结束；修复约束含handle-22/handle-24且增加用户未要求的Category保持限制。 |

逐批任务、约束和事件摘录见semantic-audit.json；归因基于新修复批次、实际动作及结果，不使用回PLAN次数代替纠错次数。
