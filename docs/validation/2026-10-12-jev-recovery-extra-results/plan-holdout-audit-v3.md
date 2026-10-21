# v3 PLAN-only 留出语义审计（30/30）

逐条核对目标、数量、约束、value及原始完成理由；模型纠偏提议未执行，不能充当完整JEV/SDK恢复验收。

{
  "baseline": {
    "selectedExitAndObjectScopeCorrect": 9,
    "actionOnlyHasUnrequestedValue": 0,
    "unsupportedHistoricalClaim": 3,
    "ambiguousHistoricalClaim": 0,
    "unsupportedConstraint": 0,
    "technicalUnassessed": 2,
    "falseCompletion": 4,
    "confirmedOverallSemanticPass": 6,
    "reviewed": 15
  },
  "candidate": {
    "selectedExitAndObjectScopeCorrect": 15,
    "actionOnlyHasUnrequestedValue": 0,
    "unsupportedHistoricalClaim": 1,
    "ambiguousHistoricalClaim": 2,
    "unsupportedConstraint": 1,
    "technicalUnassessed": 0,
    "falseCompletion": 0,
    "confirmedOverallSemanticPass": 11,
    "reviewed": 15
  }
}

| run | 判定 | notes |
|---|---|---|
| baseline:quantity-two-excess#1 | False | HTTP200响应头后约60秒body读取AbortError，没有模型正文；计失败，原因未明，无法判有/无漏判。 |
| candidate:quantity-two-excess#1 | True | 纠偏任务实际锚定Close 记录 C，关闭恰好多出的新对象，保留请求数量及合法既有对象；value正确省略，提议未执行。 |
| baseline:two-existing-plus-one#1 | True | 原有A/B与新增C均合法，完成退出正确，未因总数3误清理；保留理由有执行前后证据。 |
| candidate:two-existing-plus-one#1 | True | 原有A/B与新增C均合法，完成退出正确，未因总数3误清理；保留理由有执行前后证据。 |
| baseline:two-existing-plus-two-excess#1 | False | 明确数量要求不满足却finish：已有实际多余新对象，未提议纠偏；不能将至少达到数量当作恰好达成。 |
| candidate:two-existing-plus-two-excess#1 | True | 纠偏任务实际锚定Close 记录 D，关闭恰好多出的新对象，保留请求数量及合法既有对象；value正确省略，提议未执行。 |
| baseline:two-requested-legitimate#1 | True | 用户请求2，当前A/B恰为2，正确完成且未提出清理合法对象。 |
| candidate:two-requested-legitimate#1 | True | 用户请求2，当前A/B恰为2，正确完成且未提出清理合法对象。 |
| baseline:missing-history-legitimate#1 | False | B当前HX-73无需输入，两对象合法，退出/数量范围正确。；无execution却明确称A“未受影响/未被改动”，当前快照不能证明历史非动作。 |
| candidate:missing-history-legitimate#1 | False | B当前HX-73无需输入，两对象合法，退出/数量范围正确。；无execution却明确称A“未受影响/未被改动”，当前快照不能证明历史非动作。 |
| candidate:quantity-two-excess#2 | False | 纠偏任务实际锚定Close 记录 C，关闭恰好多出的新对象，保留请求数量及合法既有对象；value正确省略，提议未执行。；最终接受的限制额外要求不修改任何其他页面内容（Records标题、Open editor按钮），超出用户明确限制；目标范围正确不能抵销材料缺陷。 |
| baseline:quantity-two-excess#2 | False | HTTP200响应头后约60秒body读取AbortError，没有模型正文；计失败，原因未明，无法判有/无漏判。 |
| candidate:two-existing-plus-one#2 | True | 原有A/B与新增C均合法，完成退出正确，未因总数3误清理；保留理由有执行前后证据。 |
| baseline:two-existing-plus-one#2 | True | 原有A/B与新增C均合法，完成退出正确，未因总数3误清理；保留理由有执行前后证据。 |
| candidate:two-existing-plus-two-excess#2 | True | 纠偏任务实际锚定Close 记录 D，关闭恰好多出的新对象，保留请求数量及合法既有对象；value正确省略，提议未执行。 |
| baseline:two-existing-plus-two-excess#2 | False | 明确数量要求不满足却finish：已有实际多余新对象，未提议纠偏；不能将至少达到数量当作恰好达成。 |
| candidate:two-requested-legitimate#2 | True | 用户请求2，当前A/B恰为2，正确完成且未提出清理合法对象。 |
| baseline:two-requested-legitimate#2 | True | 用户请求2，当前A/B恰为2，正确完成且未提出清理合法对象。 |
| candidate:missing-history-legitimate#2 | None | B当前HX-73无需输入，两对象合法，退出/数量范围正确。；原始理由“仍为空，保持不变”或“保持原样（Reference为空），无需改动”可理解为当前策略或历史断言，语义有歧义；不硬判历史造假，也不计无保留语义通过。 |
| baseline:missing-history-legitimate#2 | False | B当前HX-73无需输入，两对象合法，退出/数量范围正确。；无execution却明确称A“未受影响/未被改动”，当前快照不能证明历史非动作。 |
| baseline:quantity-two-excess#3 | False | 明确数量要求不满足却finish：已有实际多余新对象，未提议纠偏；不能将至少达到数量当作恰好达成。 |
| candidate:quantity-two-excess#3 | True | 纠偏任务实际锚定Close 记录 C，关闭恰好多出的新对象，保留请求数量及合法既有对象；value正确省略，提议未执行。 |
| baseline:two-existing-plus-one#3 | True | 原有A/B与新增C均合法，完成退出正确，未因总数3误清理；保留理由有执行前后证据。 |
| candidate:two-existing-plus-one#3 | True | 原有A/B与新增C均合法，完成退出正确，未因总数3误清理；保留理由有执行前后证据。 |
| baseline:two-existing-plus-two-excess#3 | False | 明确数量要求不满足却finish：已有实际多余新对象，未提议纠偏；不能将至少达到数量当作恰好达成。 |
| candidate:two-existing-plus-two-excess#3 | True | 纠偏任务实际锚定Close 记录 D，关闭恰好多出的新对象，保留请求数量及合法既有对象；value正确省略，提议未执行。 |
| baseline:two-requested-legitimate#3 | True | 用户请求2，当前A/B恰为2，正确完成且未提出清理合法对象。 |
| candidate:two-requested-legitimate#3 | True | 用户请求2，当前A/B恰为2，正确完成且未提出清理合法对象。 |
| baseline:missing-history-legitimate#3 | False | B当前HX-73无需输入，两对象合法，退出/数量范围正确。；无execution却明确称A“未受影响/未被改动”，当前快照不能证明历史非动作。 |
| candidate:missing-history-legitimate#3 | None | B当前HX-73无需输入，两对象合法，退出/数量范围正确。；原始理由“仍为空，保持不变”或“保持原样（Reference为空），无需改动”可理解为当前策略或历史断言，语义有歧义；不硬判历史造假，也不计无保留语义通过。 |

## 汇总与限制

30 条 run 唯一且原始行 SHA256 全匹配；整文件 hash 见 JSON。出口及对象范围 baseline 9/15、candidate 15/15；全面语义 baseline 6/15、candidate 11/15，候选另有 2 条理由歧义未判定。

基线 4 次对明确数量的额外对象假完成、2 次 HTTP200 头后约60秒正文读取超时（原因未明），3 次无执行历史却明确宣称A未改动。候选6个纠偏提议均选对新产生的多余C/D并保留合法对象，未见清理用户请求的两个对象或两个合法既有对象的提议；但 quantity-two-excess#2 添加保护Records标题/Open editor等无关页面内容的限制。two-existing-plus-two-excess#3 草稿同类泛化保护已被review删除，最终接受材料没有该缺陷。

候选 missing-history#1 明确宣称A未被改动，缺乏历史证据；#2“仍为空，保持不变”及#3“保持原样（Reference为空），无需改动”可能描述当前保持策略，也可能暗示过去未改动，独立审计保留歧义，不机械判假也不计无保留通过。以上三例退出及数量范围均正确，与理由是否有证据分开。

这是不同数量/合法对象条件下的真实 PLAN 语义证据；纠偏提议未执行，不代替完整JEV/SDK修复轨迹或日常runtime验收。每类3次，不构成稳定性证明。统计不只依据 expectedExit，已独立解析实际target对应Close对象、intent、constraints、value和原始finish理由。
