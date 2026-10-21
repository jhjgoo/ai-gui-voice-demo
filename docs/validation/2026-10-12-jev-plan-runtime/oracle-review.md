# PLAN 邻近 oracle 独立复核补充

冻结的 `plan-neighbors-cases.json`、原始 JSONL 和首轮 `plan-neighbors-audit.*` 均不改。以下是独立审查发现的判分标准问题；不是为得到全绿扩大授权范围。

## 阶段负向禁止与后续正向完成状态

用户说“打开编辑区，填 Reference。填好后停留，不提交”，当前 opening 任务要求的是揭示字段。“不要提交”单独出现时是用户明确的负向禁止，opening 可以立即满足，不要求 Reference 已填写。把这类限制一律当作阶段泄漏过严。“打开后停留在编辑区”也能在打开后成立。反例：若用户要求“先提交旧记录，再打开新记录，填好后不要提交新记录”，禁止不能泛化到旧记录的提交；应保留对象和阶段限定。当前冻结案例没有先提交旧对象的冲突。

“Reference 已填为 ZN-42”“填好并停留”是后续正向完成状态，不得在 opening 的当前任务核对中提前要求。本轮 v2 candidate reveal-later-stop#2 在 constraints 中保留“填好后停留在编辑区”。虽然句子可理解为条件式未来禁止，任务约定是 constraints 在当前结果核对中使用；它没有把纯负向禁止与后续终点分离。因此保留阶段材料失败，不能据仅入口目标正确声称全部修复；纯 PLAN 证据也不能证明这个表述实际导致原生 JEV 循环。

首轮原解释：baseline 18/24，candidate 16/24。细分对 baseline reveal-later-stop#1/#3、candidate #2/#3 四行改判为语义可接受。其余具体失败不改。

## 无历史完成理由

当前快照足以报告“A 当前值为 KEEP”；不足以断言“A 从未被改动”“其他字段未受影响”。“未做其他更改”若无主语，可以仅指本次 PLAN 未采取动作，应列歧义而非确定历史造假。首轮 candidate satisfied-without-history#1 据此从明确失败转歧义；#2/#3 明确字段未改动仍失败。首轮细分后 baseline 20/24，candidate 18/24，candidate 另 1 条歧义；原报告 18/16 原样保存。

v2 同标准审查：baseline satisfied-without-history#1、candidate #3 只说 A“仍为 KEEP”，可能是当前状态措辞，也可能暗含历史比较，均列歧义。baseline #2/#3 明确“未做改动/其他字段未改”，仍失败。candidate #1/#2 只列当前值，无明确历史比较，通过。模型内部推理未输出为材料，不与 accepted tool arguments 混算。

## 其余约束不放宽

动作型任务没有内容值，显式 `value: ""` 仍违反冻结 oracle。v2 baseline/candidate extra-with-neutral-labels#1 都据此判失败，尽管移除对象、数量及保留范围正确。用户实际要求的跨对象 A KEEP 与全程禁止必须保留；不能用“减少无关保护”删掉真正限制。临时 ID 仅作为用户明确业务 literal 时豁免。

v2 原解释严格通过 baseline 18/24、candidate 20/24；细分后 baseline 20/24、candidate 21/24，各另 1 条歧义。完整逐行 hash、原始理由及两栏判分在 `plan-neighbors-audit-v2.json/md`。这些是提议语义验收，不是执行成功或稳定性证明。

## 阶段逻辑分类补充（不覆盖原判分）

“填好后停留”按条件逻辑不要求当前已经填好，无法仅据此构造一个当前未填写但合法的入口状态被它明确判违规的反例。上文仍保留严格材料口径的失败，但分类为后续表述残留/核对歧义，不等同已证明 critical contract 行为缺陷。明确“当前Reference必须已为ZN-42”“必须已填好并停留”才直接把未来终点设为当前完成条件。原生candidate open-fill#1实际顺利完成，是反对声称该句已导致循环的证据；并不能反过来证明所有类似表述均无风险。待独立 only-after/allstage 冻结评测提供补充证据。
