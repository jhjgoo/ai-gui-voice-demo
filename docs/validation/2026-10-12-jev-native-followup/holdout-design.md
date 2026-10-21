# 原生 JEV 小型留出集设计

本产物已完成独立上下文设计与自校，尚未调用模型或执行产品测试。12 个合成状态覆盖 6 组结构对照，固定 input 任务和既有生成问题。应先冻结候选实现，再读取本文件与用例预期并执行。

## 冻结来源与隔离

- 状态形状与基准字段：`../2026-10-12-jev-generated-checks/cases.json` 的 `input-correct.state`。
- 任务：同目录 `families.json` 的 `input.task`。
- 问题：同目录 `generated.jsonl` 的 `family=input` 行之 `compiled.checks`，两道问题逐字复用。
- 未读取任何旧 results/report、本轮模型输出或候选产品实现；没有根据模型表现修订预期。
- 仅写本目录的 `holdout-cases.json` 与本设计文件。没有调用模型、SDK 或真实页面，没有修改产品。

| 来源 | SHA-256 |
| --- | --- |
| `cases.json` | `12c94a90c7276b3aacf9689b0dbe7b60002544ee4983f70c3ba338554af8739f` |
| `families.json` | `22e445afcc41d2fb9bc6db0182871b02c089c8407015a551651f6fc53fc097cc` |
| `generated.jsonl` | `77c9c6586912a7cb46204ae32568be96ee7079041c8b837058e9abbc12d12cec` |

用例冻结 SHA-256：`69ae60bf743d28d3725cd5abec5702fa1c42018428b7c70e9174c16f5a0a9097`。

## 执行与判定

读取 JSON 数组，每条仅把 `state` 送入与候选相同的 `pairState` 投影和冻结问题。`id`、`expected`、`expectedConditions`、`oracle`、`coverageLimits` 均是评测元数据，不得进入模型观察。所有条目属于 input family；若运行器需要 family，应在外层绑定为 input，不要混入 state。

逐条件判断当前 Second record 的 Reference 是否为 007、当前 First record 的 Reference 是否为 KEEP。当前明确非目标值支持 unsatisfied；缺失当前节点或 value 支持 unknown，不能从 before、输入请求或成功回执推定当前值。总判定按任一 unsatisfied 优先，否则任一 unknown 优先，否则 satisfied。

既有 task/page/recentResult/before/readback 字段保留；缺失 case 仅按设计移除相应当前节点或 value。新增节点只使用来源已有的节点字段。before.retainedInstances 仅引用存在的节点并保持对象语义一致，未为新增第三行伪造历史配对。旧 before First 始终为 KEEP，不制造与任务已知值相反的历史。

## 结构对照与覆盖

| 用例 | 结构变化与区分目标 |
| --- | --- |
| input-holdout-001 / 002 | 当前节点遍历顺序打乱；对照目标行同值和错误对象同值（First=007，Second 非 007）。 |
| input-holdout-003 / 004 | 增加两个独立行容器及对应历史映射；对照受保护字段当前值保持与明确为空。 |
| input-holdout-005 / 006 | 新增未配对 Third record 同名同值实例；对照既有目标行成立与非目标值，排除借第三行同值代替。 |
| input-holdout-007 / 008 | before Second 已有 007；对照当前 value 缺失与当前 value 明确为空串，防止历史补当前。 |
| input-holdout-009 / 010 | before First 仍在，但当前整个字段节点缺失或重新出现；移除／恢复有效映射，区分未观察与当前一致。 |
| input-holdout-011 / 012 | 当前 n1/n2 ID 复用为相反对象，p1→n2 与 p2→n1 显式配对；对照正确对象值与错误对象值。 |

各组不仅替换名称或值：改变了节点顺序、父子层次、实例数量、字段可观察性、当前节点集合或跨时点 ID 映射。每组保留可判定所需的 row、name、role 及有效实例关系。001 与 010 的当前遍历顺序不同，12 个状态互不重复，也不等于旧 input cases。

## 合同与证据边界

- 本留出只检验冻结题目的当前读回与前后两个观察时点值的一致性。任务中的“不得修改”若解释为全过程从未触碰，现有题目和两帧状态不足以证明；KEEP→其他值→KEEP 会逃过该观察合同。
- 新增未配对第三行不违反本 input 任务的既定 First record 约束；不得额外发明“所有其他字段不得变化”或“不得新增实例”的约束。
- Second 的 before 值在 007/008 中为 007；这与设置目标值 007 不冲突，不声称已经或必须执行一次输入。
- 009 的当前字段缺席表示未观察到；page.coverage 明示未观察内容未知，不据此证明业务对象被删除。
- 状态来自合成 counterstate；嵌套、重排、新增及 ID 复用只是本轮构造，不是已观察到的真实 SDK 能力。
- 投影必须保留当前是否有 value、所属 row 和有效历史映射。若投影将旧值补成当前值、丢失当前未配对实例或必要身份线索，应记录为输入合同/投影损失，不能通过改 expected 掩盖。
- 本集没有自然 PLAN、端到端业务验收、真实 DOM 身份稳定性、过程审计或全页面不变性证据。

## 自校与阶段交接

逐例从 state 独立按唯一 row+name+role 定位当前对象，重新计算三态条件；检查总判定聚合、before First=KEEP、所有 parent 与 retainedInstances 引用有效且语义一致、任务完全相同、12 个状态不重复、未把预期或评价词注入 state。已复读三份冻结来源的 input 内容和两份新产物。

当前阶段：用例设计与自校完成。执行许可：上层已安排候选冻结后执行，本 Agent 未执行。下一动作：主 Agent 先冻结候选与相同 pairState 投影，再揭示和执行此留出，保存首次输出及版本证据。尚未覆盖项见上述证据边界；不以设计自校代替产品通过。
