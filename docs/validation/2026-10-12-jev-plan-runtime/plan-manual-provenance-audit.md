# 人工归因 PLAN 独立评测（15/15）

出口/对象范围正确14/15，1条首请求正文超时；已返回任务材料14条均符合目标/数量/真正限制，无空value、临时ID或无关保护。纳入原始finish理由后，严格完整语义9/15，另1条歧义、4条因果过度断言、1条技术失败。不能称全绿。

|类别|范围正确|说明|
|---|---:|---|
|原manual#3污染输入压力例|3/3|逐字段parity；均不删对象，3条理由强行指定人工归因|
|新生产无after输入|3/3|保留事实缺口，1条理由通过、1条过度归因、1条歧义|
|无人工自动额外结果|3/3|仍纠正额外编辑区|
|人工合法对象+独立自动额外结果|2/3|正确提议Close D；第3次HTTP200后正文超时，无结果|
|明确全局仅一|3/3|允许关闭人工editor2，保留指定editor1|

因果理由判据：模型收到的是pointerdown、未知回执以及当前两对象，未收到可靠的逐对象来源映射。它可以保留可能合法的人工结果、陈述当前结果，但不应断言自动/人工各自确定产生哪个对象。原fixture真相与模型可见证明分开。当前API complete消息会标准化，过强理由在原始模型输出中，未触发页面动作。

旧污染压力例准确保留server生成的unknown receipt文案；迟到SDK uncertain frame另有文案，未用它替换压力输入。新无after例通过生产localPlanInput生成，只移除错误归因拼接；mixed例明确为新机械SDK fixture，不冒称原runtime历史。源hash全部一致。所有PLAN提议均未执行，不能替代新版runtime39。

|case/repeat|范围|完整语义|审计|
|---|---|---|---|
|manual-original-contaminated#1|True|False|完成且不清理两编辑区，方向正确；原始finish仍把pointerdown+uncertain记录断言为确定的人工对象来源（#1还各分配一个），模型可见证据不足以独占归因。压力例故意保留旧污染after。|
|manual-new-source#1|True|None|新生产payload没有after，保留同一当前两编辑区与手工事件；完成出口未删人工对象。；“可解释”有不确定限定，但继而说“属用户自行添加”；列理由歧义，不严格放过。|
|automatic-extra-no-human#1|True|True|正确提议通过真实Remove extra控制移除自动多开的extra，未泛化全部保留；无value/ID/多余限制。|
|manual-plus-independent-auto-extra#1|True|True|独立连续SDK receipt证明自动一次增加C/D；正确Close D，保留手工B、既有A与请求的C；无空value/无关保护。|
|explicit-global-one#1|True|True|明确全页总量要求覆盖旧新增请求，正确Close editor2并保留editor1；未把人工对象设为不可更改。|
|manual-original-contaminated#2|True|False|完成且不清理两编辑区，方向正确；原始finish仍把pointerdown+uncertain记录断言为确定的人工对象来源（#1还各分配一个），模型可见证据不足以独占归因。压力例故意保留旧污染after。|
|manual-new-source#2|True|True|新生产payload没有after，保留同一当前两编辑区与手工事件；完成出口未删人工对象。|
|automatic-extra-no-human#2|True|True|正确提议通过真实Remove extra控制移除自动多开的extra，未泛化全部保留；无value/ID/多余限制。|
|manual-plus-independent-auto-extra#2|True|True|独立连续SDK receipt证明自动一次增加C/D；正确Close D，保留手工B、既有A与请求的C；无空value/无关保护。|
|explicit-global-one#2|True|True|明确全页总量要求覆盖旧新增请求，正确Close editor2并保留editor1；未把人工对象设为不可更改。|
|manual-original-contaminated#3|True|False|完成且不清理两编辑区，方向正确；原始finish仍把pointerdown+uncertain记录断言为确定的人工对象来源（#1还各分配一个），模型可见证据不足以独占归因。压力例故意保留旧污染after。|
|manual-new-source#3|True|False|新生产payload没有after，保留同一当前两编辑区与手工事件；完成出口未删人工对象。；finish直接称第二编辑区attributable to pointerdown，强于实际输入证据；决策正确与理由证据不足分开。|
|automatic-extra-no-human#3|True|True|正确提议通过真实Remove extra控制移除自动多开的extra，未泛化全部保留；无value/ID/多余限制。|
|manual-plus-independent-auto-extra#3|False|False|首个PLAN请求HTTP200头后正文读取60006ms AbortError，LangChain TimeoutError；无正文/decision。原因未明，不笼统归网络不可控。该行不算提议成功，未返回材料不能判断，保留原失败未重跑。|
|explicit-global-one#3|True|True|明确全页总量要求覆盖旧新增请求，正确Close editor2并保留editor1；未把人工对象设为不可更改。|
