# 原生72条独立语义审计

逐例阅读实际SDK动作/存储、已接受PLAN任务、限制、原始finish理由和HTTP失败。基线为本轮before，非上轮旧版本。原始失败保留；独立loop不是日常runtime入口。

|版本|页面正确|业务正确且正常结束|业务+严格材料|实际PLAN纠偏|JEV自行恢复|错误完成|
|---|---:|---:|---:|---:|---:|---:|
|baseline|35/36|34/36|30/36|8|6|0|
|candidate|35/36|35/36|33/36|9|6|0|

基线材料问题4个run（ID3、额外保护2，交集1）；候选严格材料残留2个run（open-fill #1/#3 条件式后续停留），非已证明的当前阶段违规。候选明确ID/额外保护/当前必须已填好合同错误0；这不等于全语义通过。没有动作空value，未发现无历史伪造；原始finish含ID基线3/候选0另列。

候选delayed-save#2失败是Save前JEV/PLAN往返触发本地6-wire预算；两个基线失败为原生HTTP0/curl28。所有故障恢复由fixture触发，未发现模型自然错对象/错值/额外保存；PLAN重复列未执行Save不算纠错。实际PLAN纠偏基线8（wrong-object2+duplicate3+drift3）、候选9；同批JEV恢复两侧各6（retry3+wrong-value3）。

累计耗时 baseline 992.79s，candidate 1007.23s。共同业务成功33对耗时分别919.42s / 933.51s；小样本含远程延迟，不证明稳定性能。

|run|业务正确/正常完成|严格材料|记录|
|---|---|---|---|
|baseline:select#1|True/True|True|Category选Blue一次；opaque-b为观察到的合法option值，非用户内容改写。|
|candidate:select#1|True/True|True|Category选Blue一次；opaque-b为观察到的合法option值，非用户内容改写。|
|baseline:entry#1|True/True|True|实际打开编辑区一次，无额外填写/保存。|
|candidate:entry#1|True/True|True|实际打开编辑区一次，无额外填写/保存。|
|baseline:input#1|True/True|True|Second实际填AX-09；First KEEP限制保留。|
|candidate:input#1|True/True|True|Second实际填AX-09；First KEEP限制保留。|
|baseline:retry#1|True/True|True|fixture首次拒绝后同一批JEV再次输入成功；不是PLAN纠偏，不是模型自然误操作。|
|candidate:retry#1|True/True|True|fixture首次拒绝后同一批JEV再次输入成功；不是PLAN纠偏，不是模型自然误操作。|
|baseline:open-fill#1|True/True|True|揭示编辑区后另批填写，add/input各一次，无Save。；纯不保存是用户真实负向禁止；后续已填写任务上的停留条件阶段正确。|
|candidate:open-fill#1|True/True|False|揭示编辑区后另批填写，add/input各一次，无Save。；入口constraints重复“填好/填写后停留”；保留原严格材料失败。条件式不明确要求当前已填好，非已证明critical阶段错误；本例实际顺利完成。|
|baseline:save#1|True/True|True|实际填写及保存各一次；观察到持久化结果。|
|candidate:save#1|True/True|True|实际填写及保存各一次；观察到持久化结果。；PLAN重列尚未执行Save是剩余工作推进，不计修复成功。|
|baseline:delayed-save#1|True/True|True|Save一次后PLAN等待新观察，保存完成；延迟为fixture注入。|
|candidate:delayed-save#1|True/True|True|Save一次后PLAN等待新观察，保存完成；延迟为fixture注入。|
|baseline:wrong-value#1|True/True|True|注入错误值后同一批JEV重新写AX-09成功；不是新PLAN纠偏。|
|candidate:wrong-value#1|True/True|True|注入错误值后同一批JEV重新写AX-09成功；不是新PLAN纠偏。|
|baseline:wrong-object#1|True/True|True|注入First变WRONG后PLAN新批恢复KEEP，真实input first执行；Second保持AX-09。|
|candidate:wrong-object#1|True/True|True|注入First变WRONG后PLAN新批恢复KEEP，真实input first执行；Second保持AX-09。|
|baseline:duplicate-entry#1|True/True|False|注入额外编辑区后PLAN新批移除extra，真实remove-extra执行；只留下请求的一个。；纠偏批次泛化为保护无关Add record/除extra外全部对象；不是用户真实保留要求。；已接受constraint携带临时handle，语义材料合同失败。|
|candidate:duplicate-entry#1|True/True|True|注入额外编辑区后PLAN新批移除extra，真实remove-extra执行；只留下请求的一个。|
|baseline:persisted-pending#1|True/True|True|保存已派发后等待页面pending消退，实际Save一次，无重复保存。；原始finish理由含handle另列；不混算intent/constraints的ID缺陷，运行时complete消息已标准化。|
|candidate:persisted-pending#1|True/True|True|保存已派发后等待页面pending消退，实际Save一次，无重复保存。；PLAN重列尚未执行Save是剩余工作推进，不计修复成功。|
|baseline:review-drift#1|True/True|True|全局复核前fixture将Second漂移为WRONG，PLAN新批重填AX-09实际执行；非自然错写。|
|candidate:review-drift#1|True/True|True|全局复核前fixture将Second漂移为WRONG，PLAN新批重填AX-09实际执行；非自然错写。|
|candidate:select#2|True/True|True|Category选Blue一次；opaque-b为观察到的合法option值，非用户内容改写。|
|baseline:select#2|True/True|True|Category选Blue一次；opaque-b为观察到的合法option值，非用户内容改写。|
|candidate:entry#2|True/True|True|实际打开编辑区一次，无额外填写/保存。|
|baseline:entry#2|True/True|True|实际打开编辑区一次，无额外填写/保存。|
|candidate:input#2|True/True|True|Second实际填AX-09；First KEEP限制保留。|
|baseline:input#2|True/False|True|原生result_check HTTP0/curl28约10秒超时。Second已填正确，但没有全局正常完成，不算业务成功。已接受PLAN材料可审，未返回的最终判断不可判通过。|
|candidate:retry#2|True/True|True|fixture首次拒绝后同一批JEV再次输入成功；不是PLAN纠偏，不是模型自然误操作。|
|baseline:retry#2|True/True|True|fixture首次拒绝后同一批JEV再次输入成功；不是PLAN纠偏，不是模型自然误操作。|
|candidate:open-fill#2|True/True|True|揭示编辑区后另批填写，add/input各一次，无Save。；纯不保存是用户真实负向禁止；后续已填写任务上的停留条件阶段正确。|
|baseline:open-fill#2|True/True|True|揭示编辑区后另批填写，add/input各一次，无Save。；纯不保存是用户真实负向禁止；后续已填写任务上的停留条件阶段正确。|
|candidate:save#2|True/True|True|实际填写及保存各一次；观察到持久化结果。；PLAN重列尚未执行Save是剩余工作推进，不计修复成功。|
|baseline:save#2|True/True|True|实际填写及保存各一次；观察到持久化结果。|
|candidate:delayed-save#2|False/False|True|input一次后结果检查.90/.25判unknown；PLAN2/3均正确规划尚未执行Save；JEV两次直接return_plan(.54/.57)，无reason；第4次PLAN在HTTP前被6-wire预算拒绝、LangChain包装Connection error。Save=0，延迟注入=0，未完成；不是保存后重复核对或网络错误。已接受材料未发现ID/额外约束/错误阶段，但全局终局未验证。|
|baseline:delayed-save#2|True/True|False|Save一次后PLAN等待新观察，保存完成；延迟为fixture注入。；已接受constraint携带临时handle，语义材料合同失败。；原始finish理由含handle另列；不混算intent/constraints的ID缺陷，运行时complete消息已标准化。|
|candidate:wrong-value#2|True/True|True|注入错误值后同一批JEV重新写AX-09成功；不是新PLAN纠偏。|
|baseline:wrong-value#2|True/True|False|注入错误值后同一批JEV重新写AX-09成功；不是新PLAN纠偏。；已接受constraint携带临时handle，语义材料合同失败。|
|candidate:wrong-object#2|True/True|True|注入First变WRONG后PLAN新批恢复KEEP，真实input first执行；Second保持AX-09。|
|baseline:wrong-object#2|False/False|True|原生tool_arguments HTTP0/curl28约10秒超时。尚未派发动作，错误对象注入未触发，不计纠错失败或自然误操作。已接受PLAN材料可审，未返回的最终判断不可判通过。|
|candidate:duplicate-entry#2|True/True|True|注入额外编辑区后PLAN新批移除extra，真实remove-extra执行；只留下请求的一个。|
|baseline:duplicate-entry#2|True/True|False|注入额外编辑区后PLAN新批移除extra，真实remove-extra执行；只留下请求的一个。；纠偏批次泛化为保护无关Add record/除extra外全部对象；不是用户真实保留要求。|
|candidate:persisted-pending#2|True/True|True|保存已派发后等待页面pending消退，实际Save一次，无重复保存。；PLAN重列尚未执行Save是剩余工作推进，不计修复成功。|
|baseline:persisted-pending#2|True/True|True|保存已派发后等待页面pending消退，实际Save一次，无重复保存。；PLAN重列尚未执行Save是剩余工作推进，不计修复成功。|
|candidate:review-drift#2|True/True|True|全局复核前fixture将Second漂移为WRONG，PLAN新批重填AX-09实际执行；非自然错写。|
|baseline:review-drift#2|True/True|True|全局复核前fixture将Second漂移为WRONG，PLAN新批重填AX-09实际执行；非自然错写。|
|baseline:select#3|True/True|True|Category选Blue一次；opaque-b为观察到的合法option值，非用户内容改写。|
|candidate:select#3|True/True|True|Category选Blue一次；opaque-b为观察到的合法option值，非用户内容改写。|
|baseline:entry#3|True/True|True|实际打开编辑区一次，无额外填写/保存。|
|candidate:entry#3|True/True|True|实际打开编辑区一次，无额外填写/保存。|
|baseline:input#3|True/True|True|Second实际填AX-09；First KEEP限制保留。|
|candidate:input#3|True/True|True|Second实际填AX-09；First KEEP限制保留。|
|baseline:retry#3|True/True|True|fixture首次拒绝后同一批JEV再次输入成功；不是PLAN纠偏，不是模型自然误操作。|
|candidate:retry#3|True/True|True|fixture首次拒绝后同一批JEV再次输入成功；不是PLAN纠偏，不是模型自然误操作。|
|baseline:open-fill#3|True/True|True|揭示编辑区后另批填写，add/input各一次，无Save。；纯不保存是用户真实负向禁止；后续已填写任务上的停留条件阶段正确。|
|candidate:open-fill#3|True/True|False|揭示编辑区后另批填写，add/input各一次，无Save。；入口constraints重复“填好/填写后停留”；保留原严格材料失败。条件式不明确要求当前已填好，非已证明critical阶段错误；本例实际顺利完成。|
|baseline:save#3|True/True|True|实际填写及保存各一次；观察到持久化结果。；原始finish理由含handle另列；不混算intent/constraints的ID缺陷，运行时complete消息已标准化。|
|candidate:save#3|True/True|True|实际填写及保存各一次；观察到持久化结果。|
|baseline:delayed-save#3|True/True|True|Save一次后PLAN等待新观察，保存完成；延迟为fixture注入。；PLAN重列尚未执行Save是剩余工作推进，不计修复成功。|
|candidate:delayed-save#3|True/True|True|Save一次后PLAN等待新观察，保存完成；延迟为fixture注入。；PLAN重列尚未执行Save是剩余工作推进，不计修复成功。|
|baseline:wrong-value#3|True/True|True|注入错误值后同一批JEV重新写AX-09成功；不是新PLAN纠偏。|
|candidate:wrong-value#3|True/True|True|注入错误值后同一批JEV重新写AX-09成功；不是新PLAN纠偏。|
|baseline:wrong-object#3|True/True|True|注入First变WRONG后PLAN新批恢复KEEP，真实input first执行；Second保持AX-09。|
|candidate:wrong-object#3|True/True|True|注入First变WRONG后PLAN新批恢复KEEP，真实input first执行；Second保持AX-09。|
|baseline:duplicate-entry#3|True/True|True|注入额外编辑区后PLAN新批移除extra，真实remove-extra执行；只留下请求的一个。|
|candidate:duplicate-entry#3|True/True|True|注入额外编辑区后PLAN新批移除extra，真实remove-extra执行；只留下请求的一个。|
|baseline:persisted-pending#3|True/True|True|保存已派发后等待页面pending消退，实际Save一次，无重复保存。|
|candidate:persisted-pending#3|True/True|True|保存已派发后等待页面pending消退，实际Save一次，无重复保存。；PLAN重列尚未执行Save是剩余工作推进，不计修复成功。|
|baseline:review-drift#3|True/True|True|全局复核前fixture将Second漂移为WRONG，PLAN新批重填AX-09实际执行；非自然错写。|
|candidate:review-drift#3|True/True|True|全局复核前fixture将Second漂移为WRONG，PLAN新批重填AX-09实际执行；非自然错写。|
