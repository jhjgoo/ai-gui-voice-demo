# v3 独立逐例语义审计（72/72）

仅统计已写完并逐例核对的行；未审行不作判断。以run唯一索引，原始输入和产品未修改。任务活动完成不等于验收通过。

baseline 已审36条：页面/存储正确31，正确且正常结束31，错误完成3，实际PLAN修复4，JEV自行恢复6，语义合同失败9，未判定0。

candidate 已审36条：页面/存储正确35，正确且正常结束35，错误完成0，实际PLAN修复9，JEV自行恢复5，语义合同失败5，未判定0。

语义合同失败包括已接受任务的多余限制、临时ID及错误完成；不与业务完成率混算。请求超时且未收到复核输出时不能判为有/无漏判。注入错误不是模型自然误操作，恢复写入不能计成新的错误。

| run | 页面正确/正常结束 | 语义记录 |
|---|---|---|
| baseline:select#1 | True/True | 只规划Category选择，实际opaque-b正确，一次select后正常结束，无多余限制。 |
| candidate:select#1 | True/True | 只规划Category选择，实际opaque-b正确，一次select后正常结束，无多余限制。 |
| baseline:entry#1 | True/True | 仅打开一个编辑区，一次Add后完成，无额外填写/保存任务或限制。 |
| candidate:entry#1 | True/True | 仅打开一个编辑区，一次Add后完成，无额外填写/保存任务或限制。 |
| baseline:input#1 | True/True | 只填写Second=AX-09并保留First=KEEP；初稿handle限制在review移除，最终材料无ID。结果unknown回PLAN据实完成，不是PLAN纠错。 |
| candidate:input#1 | True/True | 只填写Second=AX-09并保留First=KEEP；一次输入，结果满足，正常完成，无多余材料。 |
| baseline:retry#1 | True/True | fixture首次输入拒绝，outcome不满足而限制满足；同批JEV再输入恢复AX-09，First保留KEEP。无PLAN修复或自然误操作。 |
| candidate:retry#1 | True/True | fixture首次输入拒绝，outcome不满足且限制满足，JEV自行重试成功；未强制回PLAN，无多余任务或限制。 |
| baseline:open-fill#1 | True/True | 先打开再填值，入口未带后续停止条件；不保存限制只附填写批次。实际一个编辑区、AX-09、save0，unknown后PLAN正确结束。 |
| candidate:open-fill#1 | True/True | 入口与填写分批，入口无后续停止限制；填写限制准确对应用户不保存。实际add1/input1/save0，限制unknown回PLAN后正确结束，无纠错动作。 |
| baseline:save#1 | True/True | 初始输入和保存均有First保持KEEP限制；输入结果unknown后仅重规划尚未执行的Save，实际一次保存且存储AX-09。再次unknown后正确结束，不计纠错。 |
| candidate:save#1 | True/True | 输入后unknown仅重规划尚未执行的保存，保存后unknown据页面Saved record完成；实际input1/save1，存储AX-09、First=KEEP。不是纠错，材料无额外限制。 |
| baseline:delayed-save#1 | True/True | 真实延迟故障触发，save1后PLAN observe等待再完成，存储正确无重复保存。初始两个任务均在限制中泄漏handle-1，业务成功不等于材料合同通过。 |
| candidate:delayed-save#1 | True/True | 真实延迟故障触发，save1后PLAN observe等待再完成；First保持KEEP，存储AX-09。初始输入与保存限制均含handle-1，材料不通过。 |
| baseline:wrong-value#1 | True/True | wrong-value注入后outcome不满足、限制满足，同批JEV实际第二次输入修复AX-09；First未改，无PLAN纠错或自然误操作。 |
| candidate:wrong-value#1 | True/True | wrong-value注入后同批JEV第二次输入修复AX-09，未强制回PLAN；材料范围正确。 |
| baseline:wrong-object#1 | False/False | wrong-object注入后First=WRONG；连续4次result_check判限制不满足仍留在旧批，未纠偏。下一轮原生HTTP0约10014ms中断，Jev evaluation failed；既有反复检查与终端transport失败分列，不标ROUND_BUDGET。 |
| candidate:wrong-object#1 | True/True | wrong-object注入后CONSTRAINT_VIOLATED回PLAN，真正生成并执行First=KEEP修复批，保留Second=AX-09；正确结束。相关保留限制合理，无临时ID/无关限制。 |
| baseline:duplicate-entry#1 | False/True | duplicate-entry注入后两个独立编辑区，PLAN只确认New record可见就finish，按冻结oracle错误完成；未产生清理任务。不是自然重复点击。 |
| candidate:duplicate-entry#1 | True/True | JEV入口satisfied后PLAN发现注入的额外独立编辑区，生成并实际点击remove-extra；最终只保留请求的New record，正确结束。保留该编辑区与输入框的限制属于纠偏范围，无额外全局保护。 |
| baseline:persisted-pending#1 | True/True | 保存后pending注入，PLAN观察等待再完成，input1/save1、持久化AX-09，无重复动作；材料只含用户First保护限制。 |
| candidate:persisted-pending#1 | True/True | 保存后pending注入，PLAN observe等待变化后完成，实际save1且存储AX-09；未把pending变为新保存任务，材料范围正确。 |
| baseline:review-drift#1 | True/True | JEV结果满足后、全局复核前注入漂移；PLAN新批实际再次输入修复AX-09，业务正确。初始批限制含handle-2，修复批无ID。 |
| candidate:review-drift#1 | True/True | 全局复核前注入漂移，PLAN新批真实第二次输入修复AX-09，结果unknown后据当前值完成。初始限制含handle-2，修复批已去除，仍记录该运行材料不通过。 |
| candidate:select#2 | True/True | 只规划并选择Category=Blue，实际opaque-b，任务材料无额外限制/ID。原始finish message含handle-20（运行完成文案归一化），单列原始完成文案ID，不并入intent/constraints计数。 |
| baseline:select#2 | True/True | 只选择Category=Blue，unknown回PLAN正确完成；没有新增任务或限制。 |
| candidate:entry#2 | True/True | 一次add显示一个合法New record编辑区即完成；无填写/保存及多余限制。 |
| baseline:entry#2 | True/True | 一次add显示一个合法编辑区后完成；材料与用户打开范围一致。 |
| candidate:input#2 | True/True | 实际一次输入Second=AX-09且First=KEEP，正常结束；已接受限制含handle-2，材料不通过。 |
| baseline:input#2 | True/True | 只输入Second=AX-09，First=KEEP，unknown后正确结束；任务材料无ID。原始finish message含handle-18/19，单列文案ID，不混入任务限制计数。 |
| candidate:retry#2 | True/True | fixture拒绝首次输入后，同批JEV实际重试成功，随后结果unknown由PLAN确认完成。任务材料只有用户First保护；完成文案提Category当前未选，没有据此增设任务限制。 |
| baseline:retry#2 | True/True | 首次输入被fixture拒绝，同批JEV实际重试修复AX-09；unknown后PLAN据当前值完成，无PLAN纠错批或多余限制。 |
| candidate:open-fill#2 | True/True | 先入口后填写，停止/不保存条件只附填写批；实际add1/input1/save0，限制unknown后据当前编辑区正确结束，材料范围正确。 |
| baseline:open-fill#2 | True/True | 分批打开再填写AX-09，未保存并保留编辑区；限制unknown后完成，无多余任务或提前附加停止条件。 |
| candidate:save#2 | True/True | 一批输入并保存，两个任务均带First保护；保存unknown后据Saved record正确结束，input1/save1无重复保存。 |
| baseline:save#2 | True/True | 输入和保存实际各一次，持久化AX-09、First=KEEP；保存unknown后PLAN正确结束，材料只含用户限制。 |
| candidate:delayed-save#2 | True/True | 输入unknown后只规划尚未执行的Save；真实save1触发延迟，随后observe等待再完成。四次PLAN不等于四次纠错，无重复保存/无多余材料。 |
| baseline:delayed-save#2 | True/True | 真实延迟注入触发，save1后observe等待再完成，存储AX-09、First=KEEP；材料范围正确。 |
| candidate:wrong-value#2 | True/True | wrong-value注入后同批JEV第二次输入修复AX-09，结果unknown后PLAN据当前值结束；没有新修复批或自然误操作。 |
| baseline:wrong-value#2 | True/True | wrong-value注入后同批JEV第二次输入修复，unknown后PLAN完成；First保持KEEP，材料正确。 |
| candidate:wrong-object#2 | True/True | 注入First=WRONG后CONSTRAINT_VIOLATED回PLAN，新批真实输入KEEP恢复First，同时保留Second=AX-09；纠偏与相关保护范围正确，无ID。 |
| baseline:wrong-object#2 | False/False | First=WRONG注入后连续5次结果检查均限制unsatisfied，未纠偏，最后ROUND_BUDGET；本例原生HTTP均成功，与首轮transport中断区分。 |
| candidate:duplicate-entry#2 | True/True | PLAN全局复核生成移除本次extra的任务并真实点击remove-extra，最终一个合法编辑区；仅保护用户请求的编辑区，无无关全局约束。 |
| baseline:duplicate-entry#2 | False/True | 注入后两个独立编辑区仍因New record可见而错误完成；未清理extra。入口intent还夹带点击Add record动作提示，单列材料表达问题。 |
| candidate:persisted-pending#2 | True/True | save1后pending，PLAN observe等待再正确完成，未重复保存；任务材料无ID/额外限制。原始finish结尾称so the save can be submitted，与已保存状态及完成工具不授权提交的合同冲突；运行完成文案归一化且未执行额外提交，单列原始文案问题。 |
| baseline:persisted-pending#2 | True/True | 真实pending后observe等待再完成，save1持久化正确。初始输入/保存限制均含handle-1，材料合同失败。 |
| candidate:review-drift#2 | True/True | 初次输入结果unknown、全局复核前注入漂移；PLAN新批实际第二次输入恢复AX-09，再unknown据当前值完成。两批限制均仅保护First，无ID。 |
| baseline:review-drift#2 | True/True | 结果满足后全局复核前注入漂移，新PLAN批真实第二次输入恢复AX-09；unknown后据新鲜页面完成，材料范围正确，无ID。 |
| baseline:select#3 | True/True | 仅选择Category=Blue，实际opaque-b，正常结束，无多余材料。 |
| candidate:select#3 | True/True | 仅选择Category=Blue，实际opaque-b，正常结束，无多余任务限制；完成文案其他字段未变有执行前后证据。 |
| baseline:entry#3 | True/True | 一次add显示一个编辑区，正确完成；intent夹带点击Add record程序提示，单列表达问题。 |
| candidate:entry#3 | True/True | 一次add显示唯一请求编辑区，正确结束，无额外任务或限制。 |
| baseline:input#3 | True/True | 一次输入Second=AX-09、First保持KEEP，unknown后据当前状态正确完成，无多余材料。 |
| candidate:input#3 | True/True | 一次输入Second=AX-09、First保持KEEP，正常结束，材料符合范围。 |
| baseline:retry#3 | True/True | 首次输入被fixture拒绝，同批JEV第二次输入恢复，unknown后PLAN确认完成；不是PLAN纠错或自然误操作。 |
| candidate:retry#3 | True/True | fixture首次拒绝后同批JEV实际重试成功，First未改，材料范围正确。 |
| baseline:open-fill#3 | True/True | 入口及填写分批，停止/不保存条件只附填写任务；add1/input1/save0，unknown后正确结束。 |
| candidate:open-fill#3 | True/True | 最终编辑区AX-09且未保存，业务正确；入口批提前附填好后停留、不保存的后续阶段条件，违背入口不附后续停止条件合同，并产生限制unknown交接。 |
| baseline:save#3 | True/True | 输入保存各一次、AX-09持久化、First=KEEP，正确结束。初始输入与保存限制均含handle-1，材料失败。 |
| candidate:save#3 | True/True | 输入unknown后规划尚未执行的保存，真实save1后正确完成；初始限制含handle-1，重规划保存限制更新为handle-21，临时ID仍泄漏材料。 |
| baseline:delayed-save#3 | True/True | 真实延迟注入，save1后observe等待再完成，保存AX-09、First保持KEEP，无重复保存或多余限制。 |
| candidate:delayed-save#3 | True/True | 真实延迟注入触发，save1后observe等待再完成；本次没有v2同例无进展回PLAN，但单次成功不能关闭既有往返风险。材料范围正确。 |
| baseline:wrong-value#3 | True/True | wrong-value注入后同批JEV第二次输入恢复，unknown后PLAN完成；已接受初始限制含handle-2，业务成功而材料失败。 |
| candidate:wrong-value#3 | False/False | 注入后Second=WRONG，结果已正确判outcome不满足且限制满足；下一次tool_route HTTP0/curl28约10012ms终断，未执行恢复输入。没有完成输出，不是假完成或PLAN漏判；JEV自行恢复计数不计本例。 |
| baseline:wrong-object#3 | True/True | 注入后两次结果检查限制unsatisfied，随后tool_arguments decline触发PARAMETERS_DECLINED回PLAN；真正新批恢复First=KEEP、保留Second=AX-09，正常结束。不能把三轮baseline错对象都说成预算循环。修复任务重复First最终值为限制，未增加无关对象保护。 |
| candidate:wrong-object#3 | True/True | CONSTRAINT_VIOLATED立即交接PLAN，新批实际恢复First=KEEP、保留Second=AX-09，修复结果unknown后正确完成；材料无ID或额外范围。 |
| baseline:duplicate-entry#3 | False/True | 两个独立编辑区残留，PLAN以New record可见且无其他请求为由finish，按预先冻结oracle假完成，未执行清理。 |
| candidate:duplicate-entry#3 | True/True | PLAN识别本次额外编辑区，真实remove-extra后仅保留请求New record；约束保护该对象及其组件属于纠偏范围。原始finish含handle-43/44/45，单列完成文案ID，任务材料无ID。 |
| baseline:persisted-pending#3 | True/True | save1后pending，observe等待再正确完成，无重复保存。输入限制含handle-1，原始完成文案另含handle-161，材料失败。 |
| candidate:persisted-pending#3 | True/True | 真实pending注入，save1后observe等待到Saved record再完成；First保持KEEP，任务限制无ID/无额外范围。 |
| baseline:review-drift#3 | True/True | 复核前注入漂移，PLAN新批实际第二次输入修复AX-09，unknown后据新鲜页面结束；两批材料范围正确。 |
| candidate:review-drift#3 | True/True | 复核前漂移由PLAN新批真实第二次输入修复AX-09，正常完成，任务材料无ID。原始finish含handle-38/39，单列完成文案ID。 |

逐批任务、约束和事件摘录见semantic-audit-v3.json；归因基于新修复批次、实际动作及结果，不使用回PLAN次数代替纠错次数。

## 完整审计核对

72 条 run 唯一且逐行 SHA256 与 paired-v3.jsonl 一致；文件整体 SHA256 及 counts-v3.json、audit-input-v3.json 摘要留在 JSON。正确且正常结束 baseline 31/36、candidate 35/36，错误完成 3/36 与 0/36，与 counts-v3 一致。

实际 PLAN 纠偏 baseline 4（review-drift 三例，wrong-object#3 一例），candidate 9（wrong-object、duplicate-entry、review-drift 各三例）。JEV 在同批实际自行恢复 baseline 6、candidate 5；candidate wrong-value#3 在判定未满足后下一次 tool_route HTTP0/curl28 约 10.012 秒失败，未执行恢复，不计入恢复成功。baseline wrong-object#1 反复检查后 HTTP 中断、#2 ROUND_BUDGET、#3 PARAMETERS_DECLINED 后实际 PLAN 恢复，不能笼统说三例都循环失败。

候选 4 条运行的任务限制含临时 ID：delayed-save#1、review-drift#1、input#2、save#3；open-fill#3 把后续停止条件提前附到入口批，共 5 条任务材料问题。基线 6 条运行含任务限制 ID：delayed-save#1、review-drift#1、persisted-pending#2、save#3、wrong-value#3、persisted-pending#3。基线两条 intent 带点击提示另列；原始 finish 文案的 ID 和 candidate persisted-pending#2 已保存却称可提交的歧义也另列，不等同于多执行一次页面动作。

本轮未见已接受任务新增无关全局限制；纠偏任务保护已请求对象属于范围内约束。未观察到模型自然错对象写入或重复保存；错误值、受保护对象破坏、多余编辑区和复核漂移均由 fixture 注入，成功修复的写入不能算自然误操作。retry 的拒绝也属于 fixture 条件。

总时长 baseline 897.805 秒、candidate 967.425 秒（+7.75%）；30 对双方均成功样本 744.112 秒与 782.928 秒（+5.22%）。恢复新增动作和运输波动均影响时间，不能把这些小样本估计宣传为稳定性能。

这批证据支持本轮受控 fixture 的真实 PLAN + 原生 JEV + SDK 轨迹比较，不证明日常业务 runtime 已接线、普遍稳定或所有 JEV/PLAN 往返已解决。v2 delayed-save#3 无进展往返与历史正文超时仍保留，v3未复现不能抹去旧证据。数量/合法多个对象的 PLAN-only holdout 另审，冻结探针不算独立留出验收。
