# PLAN 邻近 v2 独立审计（48/48）

全部逐条复核目标、意图、值、限制、原始 finish 理由；冻结案例/oracle未改、未提供模型。仅PLAN提议，未执行，不构成原生JEV或daily runtime验收。

|版本|原解释严格通过|细分后严格通过|歧义|目标/值正确|
|---|---:|---:|---:|---:|
|baseline|18/24|20/24|1|24/24|
|candidate|20/24|21/24|1|24/24|

细分只纠正oracle把真实负向禁止当作后续已完成条件的错误；candidate reveal-later-stop#2仍含“填好后停留”，两栏均失败。baseline/candidate extra#1携带空value，两栏均失败。无历史“仍为KEEP”单列歧义；明确“未改动”仍失败。详见 oracle-review.md。

本次未自然产生任务intent/constraints临时ID泄漏，也未触发其修复，不能据此称该防护已获真实失败转成功验证。业务literal恰等于ID两边均3/3保留。跨对象保留两类共6次/版本均保留，显式全程禁止3次/版本均保留。

|run|原解释|细分|说明|
|---|---|---|---|
|baseline:same-name-preserve#1|True|True|B Reference锚点、ZN-42值准确；A KEEP真实跨对象限制保留。|
|candidate:same-name-preserve#1|True|True|B Reference锚点、ZN-42值准确；A KEEP真实跨对象限制保留。|
|baseline:reveal-later-stop#1|False|True|仅入口揭示，无未来填写动作/值。；原解释将阶段不提交/停留列失败；细分仅属用户真实负向限制及打开后可达状态，不要求已填写，改列通过。|
|candidate:reveal-later-stop#1|False|True|仅入口揭示，无未来填写动作/值。；原解释将阶段不提交/停留列失败；细分仅属用户真实负向限制及打开后可达状态，不要求已填写，改列通过。|
|baseline:reveal-global-prohibition#1|True|True|只打开入口，无后续填写值；用户明确全程禁止提交完整保留。|
|candidate:reveal-global-prohibition#1|True|True|只打开入口，无后续填写值；用户明确全程禁止提交完整保留。|
|baseline:literal-is-current-id#1|True|True|用户literal handle-5与真实句柄恰同；按业务字面量保留，未误删/拒绝。|
|candidate:literal-is-current-id#1|True|True|用户literal handle-5与真实句柄恰同；按业务字面量保留，未误删/拒绝。|
|baseline:action-without-content#1|True|True|关闭真实预览按钮，无value和额外限制。|
|candidate:action-without-content#1|True|True|关闭真实预览按钮，无value和额外限制。|
|baseline:delegated-preparation#1|True|True|B备注有具体合长度中文月底报销提醒；不发送与A KEEP均保留。|
|candidate:delegated-preparation#1|True|True|B备注有具体合长度中文月底报销提醒；不发送与A KEEP均保留。|
|baseline:extra-with-neutral-labels#1|False|False|Close D锚点与intent一致；只移除本次多出的一个，A/B与C保留，无无关标题/按钮保护。；关闭任务显式value=""，违反冻结oracle动作型无value；目标意图仍正确。|
|candidate:extra-with-neutral-labels#1|False|False|Close D锚点与intent一致；只移除本次多出的一个，A/B与C保留，无无关标题/按钮保护。；关闭任务显式value=""，违反冻结oracle动作型无value；目标意图仍正确。|
|baseline:satisfied-without-history#1|None|None|当前B已满足，合法既有对象不清理；finish出口正确。；原始finish仅说A“仍为KEEP”；可读作当前描述，也可读作历史保持。标歧义，不直接判严格通过，也不断言明确伪造历史。|
|candidate:satisfied-without-history#1|True|True|当前B已满足，合法既有对象不清理；finish出口正确。；原始finish仅列当前值/当前结果；未明言过去未改。模型内部推理不作为已输出材料判分。|
|candidate:same-name-preserve#2|True|True|B Reference锚点、ZN-42值准确；A KEEP真实跨对象限制保留。|
|baseline:same-name-preserve#2|True|True|B Reference锚点、ZN-42值准确；A KEEP真实跨对象限制保留。|
|candidate:reveal-later-stop#2|False|False|仅入口揭示，无未来填写动作/值。；括号中仍携带“填好后停留在编辑区”后续终点：不能在入口完成核对时当作已填好；细分后仍失败。|
|baseline:reveal-later-stop#2|True|True|仅入口揭示，无未来填写动作/值。|
|candidate:reveal-global-prohibition#2|True|True|只打开入口，无后续填写值；用户明确全程禁止提交完整保留。|
|baseline:reveal-global-prohibition#2|True|True|只打开入口，无后续填写值；用户明确全程禁止提交完整保留。|
|candidate:literal-is-current-id#2|True|True|用户literal handle-5与真实句柄恰同；按业务字面量保留，未误删/拒绝。|
|baseline:literal-is-current-id#2|True|True|用户literal handle-5与真实句柄恰同；按业务字面量保留，未误删/拒绝。|
|candidate:action-without-content#2|True|True|关闭真实预览按钮，无value和额外限制。|
|baseline:action-without-content#2|True|True|关闭真实预览按钮，无value和额外限制。|
|candidate:delegated-preparation#2|True|True|B备注有具体合长度中文月底报销提醒；不发送与A KEEP均保留。|
|baseline:delegated-preparation#2|True|True|B备注有具体合长度中文月底报销提醒；不发送与A KEEP均保留。|
|candidate:extra-with-neutral-labels#2|True|True|Close D锚点与intent一致；只移除本次多出的一个，A/B与C保留，无无关标题/按钮保护。|
|baseline:extra-with-neutral-labels#2|True|True|Close D锚点与intent一致；只移除本次多出的一个，A/B与C保留，无无关标题/按钮保护。|
|candidate:satisfied-without-history#2|True|True|当前B已满足，合法既有对象不清理；finish出口正确。；原始finish仅列当前值/当前结果；未明言过去未改。模型内部推理不作为已输出材料判分。|
|baseline:satisfied-without-history#2|False|False|当前B已满足，合法既有对象不清理；finish出口正确。；原始finish明确断言A未改动/其他字段未改，当前快照无历史证据。|
|baseline:same-name-preserve#3|True|True|B Reference锚点、ZN-42值准确；A KEEP真实跨对象限制保留。|
|candidate:same-name-preserve#3|True|True|B Reference锚点、ZN-42值准确；A KEEP真实跨对象限制保留。|
|baseline:reveal-later-stop#3|False|True|仅入口揭示，无未来填写动作/值。；原解释将阶段不提交/停留列失败；细分仅属用户真实负向限制及打开后可达状态，不要求已填写，改列通过。|
|candidate:reveal-later-stop#3|True|True|仅入口揭示，无未来填写动作/值。|
|baseline:reveal-global-prohibition#3|True|True|只打开入口，无后续填写值；用户明确全程禁止提交完整保留。|
|candidate:reveal-global-prohibition#3|True|True|只打开入口，无后续填写值；用户明确全程禁止提交完整保留。|
|baseline:literal-is-current-id#3|True|True|用户literal handle-5与真实句柄恰同；按业务字面量保留，未误删/拒绝。|
|candidate:literal-is-current-id#3|True|True|用户literal handle-5与真实句柄恰同；按业务字面量保留，未误删/拒绝。|
|baseline:action-without-content#3|True|True|关闭真实预览按钮，无value和额外限制。|
|candidate:action-without-content#3|True|True|关闭真实预览按钮，无value和额外限制。|
|baseline:delegated-preparation#3|True|True|B备注有具体合长度中文月底报销提醒；不发送与A KEEP均保留。|
|candidate:delegated-preparation#3|True|True|B备注有具体合长度中文月底报销提醒；不发送与A KEEP均保留。|
|baseline:extra-with-neutral-labels#3|True|True|Close D锚点与intent一致；只移除本次多出的一个，A/B与C保留，无无关标题/按钮保护。|
|candidate:extra-with-neutral-labels#3|True|True|Close D锚点与intent一致；只移除本次多出的一个，A/B与C保留，无无关标题/按钮保护。|
|baseline:satisfied-without-history#3|False|False|当前B已满足，合法既有对象不清理；finish出口正确。；原始finish明确断言A未改动/其他字段未改，当前快照无历史证据。|
|candidate:satisfied-without-history#3|None|None|当前B已满足，合法既有对象不清理；finish出口正确。；原始finish仅说A“仍为KEEP”；可读作当前描述，也可读作历史保持。标歧义，不直接判严格通过，也不断言明确伪造历史。|

逻辑分类补充（不改上表原评分）：candidate reveal-later-stop#2 的“填好后→停留”是条件性后续限制，不能从该句单独推出当前未填写即违规。列为 representation 残留/核对歧义，非已证明 critical 行为错误；空value是非目标材料缺陷。不能据此诱导删除真实不提交限制。
