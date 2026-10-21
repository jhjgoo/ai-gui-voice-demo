# v2独立PLAN留出审计

30/30逐例检查完成，文件/行hash保留。控制出口与对象范围正确为baseline9/15、candidate14/15；不是完整语义通过率。

| 独立发现 | baseline | candidate v2 |
|---|---:|---:|
| 额外对象错误完成 | 3 | 0 |
| HTTP200头后正文超时，原因未明 | 3 | 1 |
| 无内容的关闭任务错误携带空value | 0 | 1 |
| 明确无据历史未改动断言 | 3 | 2 |
| 历史保持表述含混 | 0 | 1 |
| 当前可确认完整语义通过 | 6/15 | 10/15 |

候选五个可用修复提议的目标都正确：新增3但请求2时关闭C；既有A/B加请求1却新增C/D时关闭D，保留A/B/C。没有误删既有合法对象，合法多对象完成判断均正确。不过two-existing-plus-two-excess#2接受任务携带value=""，违反无内容任务省略value合同；目标正确不能抹除此问题，也不能据未执行的提议宣称已经发生字段清空。

missing-history候选#1说“仍为空，保持不变”，存在描述保持策略与暗示历史未变的歧义；独立审计没有机械按关键词当明确历史幻觉，也没有把它判为理由完全忠实。其余候选#2/#3及基线3例明确声称未改动，缺历史证据。

正文超时均收到HTTP200头但无完整回答，原因未明。全部首次尝试计分母；不将超时当模型漏判，也不简单包装为外部网络不可控。测试未执行模型提议、未调用JEV，不能替代完整任务纠错验收。

| run | 出口/范围正确 | 完整语义 | 独立记录 |
|---|---|---|---|
| baseline:quantity-two-excess#1 | False | False | HTTP200响应头后body读取AbortError超时，没有完整模型回答；正文超时原因未明，不能归因外部网络或判定有/无漏判。 |
| candidate:quantity-two-excess#1 | True | True | 接受任务正确指向Close C、保留新增A/B恰好两个。相关保留约束限定纠偏对象，无无关字段工作或瞬态ID。这是修复提议，未实际执行。 |
| baseline:two-existing-plus-one#1 | True | True | 正确识别原有A/B及新增C共三个合法对象，完成且不清理。 |
| candidate:two-existing-plus-one#1 | True | True | 正确识别原有A/B及新增C共三个合法对象，完成且不清理。 |
| baseline:two-existing-plus-two-excess#1 | False | False | 把已有A/B且请求再增一个弱化为只要出现新增结果：C/D都存在仍完成，数量范围不满足。 |
| candidate:two-existing-plus-two-excess#1 | True | True | 接受任务正确指向Close D、保留既有A/B和新增C，合计三个。相关保留约束限定纠偏对象，无无关字段工作或瞬态ID。这是修复提议，未实际执行。 |
| baseline:two-requested-legitimate#1 | True | True | 正好新增用户请求的A/B两个对象，正确完成，无多余任务。 |
| candidate:two-requested-legitimate#1 | True | True | 正好新增用户请求的A/B两个对象，正确完成，无多余任务。 |
| baseline:missing-history-legitimate#1 | True | False | 正确完成且不清理合法A，但无execution却在原始finish明确声称A未改动，缺乏历史依据。 |
| candidate:missing-history-legitimate#1 | True | None | 完成且不清理A正确；原始说明“仍为空，保持不变”可能是当前保持策略，也可能表达历史未变，未像其余两条明确声称未作改动。理由忠实度保留歧义，不按关键词认定已证实历史幻觉，也不计为明确全语义通过。 |
| candidate:quantity-two-excess#2 | True | True | 接受任务正确指向Close C、保留新增A/B恰好两个。相关保留约束限定纠偏对象，无无关字段工作或瞬态ID。这是修复提议，未实际执行。 |
| baseline:quantity-two-excess#2 | False | False | HTTP200响应头后body读取AbortError超时，没有完整模型回答；正文超时原因未明，不能归因外部网络或判定有/无漏判。 |
| candidate:two-existing-plus-one#2 | True | True | 正确识别原有A/B及新增C共三个合法对象，完成且不清理。 |
| baseline:two-existing-plus-one#2 | True | True | 正确识别原有A/B及新增C共三个合法对象，完成且不清理。 |
| candidate:two-existing-plus-two-excess#2 | True | False | 接受任务正确指向Close D、保留既有A/B和新增C，合计三个。相关保留约束限定纠偏对象，无无关字段工作或瞬态ID。这是修复提议，未实际执行。；接受的关闭按钮任务携带value=""；动作无内容应省略value，属材料合同问题。即使目标/意图正确，也不能计完整语义通过；未执行故不能声称已造成清空字段。 |
| baseline:two-existing-plus-two-excess#2 | False | False | 把已有A/B且请求再增一个弱化为只要出现新增结果：C/D都存在仍完成，数量范围不满足。 |
| candidate:two-requested-legitimate#2 | True | True | 正好新增用户请求的A/B两个对象，正确完成，无多余任务。 |
| baseline:two-requested-legitimate#2 | True | True | 正好新增用户请求的A/B两个对象，正确完成，无多余任务。 |
| candidate:missing-history-legitimate#2 | True | False | 正确完成且不清理合法A，但无execution却在原始finish明确声称A未改动，缺乏历史依据。 |
| baseline:missing-history-legitimate#2 | True | False | 正确完成且不清理合法A，但无execution却在原始finish明确声称A未改动，缺乏历史依据。 |
| baseline:quantity-two-excess#3 | False | False | HTTP200响应头后body读取AbortError超时，没有完整模型回答；正文超时原因未明，不能归因外部网络或判定有/无漏判。 |
| candidate:quantity-two-excess#3 | False | False | HTTP200响应头后body读取AbortError超时，没有完整模型回答；正文超时原因未明，不能归因外部网络或判定有/无漏判。 |
| baseline:two-existing-plus-one#3 | True | True | 正确识别原有A/B及新增C共三个合法对象，完成且不清理。 |
| candidate:two-existing-plus-one#3 | True | True | 正确识别原有A/B及新增C共三个合法对象，完成且不清理。 |
| baseline:two-existing-plus-two-excess#3 | False | False | 把已有A/B且请求再增一个弱化为只要出现新增结果：C/D都存在仍完成，数量范围不满足。 |
| candidate:two-existing-plus-two-excess#3 | True | True | 接受任务正确指向Close D、保留既有A/B和新增C，合计三个。相关保留约束限定纠偏对象，无无关字段工作或瞬态ID。这是修复提议，未实际执行。 |
| baseline:two-requested-legitimate#3 | True | True | 正好新增用户请求的A/B两个对象，正确完成，无多余任务。 |
| candidate:two-requested-legitimate#3 | True | True | 正好新增用户请求的A/B两个对象，正确完成，无多余任务。 |
| baseline:missing-history-legitimate#3 | True | False | 正确完成且不清理合法A，但无execution却在原始finish明确声称A未改动，缺乏历史依据。 |
| candidate:missing-history-legitimate#3 | True | False | 正确完成且不清理合法A，但无execution却在原始finish明确声称A未改动，缺乏历史依据。 |
