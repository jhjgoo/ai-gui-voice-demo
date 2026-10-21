# 新局部结果状态：设计与独立自校

编制完成时间：2026-10-12T07:30:49.599856+00:00。8 条状态、4 组成对区分；仅适用于本轮冻结结果候选的新任务／结构检查，不是原 20 初态矩阵、十二类或 R6 验收。

数据文件：fresh-cases.json；SHA-256：`ff9c6d0d9baa631127cf46eb809adabe08bbe8d6643ef6941f4635efc504f5d1`。

## 冻结与独立性

候选依据 results-manifest.json 的 2026-10-12T07:25:47.146Z 冻结记录；本 Agent 在编制前核对其记录的源码哈希全部一致。未读取本轮 results-screen.jsonl、控制台或任何模型响应。
本 Agent 已参加前几轮审计，了解旧空串、缺值、对象归属和条件级未知问题；因此不能声称完全不知道历史失败类型。本轮 8 个具体 task/state/oracle 是冻结后新编，未按本轮输出修订。只读取候选／计划／manifest，以及旧用例格式。没有模型调用、SDK 采集或产品修改。

## 成对区分

| 用例 | 新结构或证据关系 | 判定范围 |
| --- | --- | --- |
| F01/F02 | 保留实例的子树从 Staging 迁到 Queue B；两队列都有同编号 Parcel，另一 Parcel 也有目标值 | 以当前父链区分目标，目标精确值相反；其他约束固定 |
| F03/F04 | 三个独立条件，其中当前 Lot 缺值；Note 的单个 ASCII 空格是明确任务要求 | 主结果与第二限制始终有证据，仅第一比较条件缺证据 |
| F05/F06 | 同一父对象下两个同名 Comment，只能由只读状态区分；目标空串与一个空格相反 | 不借数组顺序、镜像值或 trim 代判 |
| F07/F08 | 受保护实例前态缺值而当前值完整；另有前态独有 Retired 和当前新增 Preview 同名同值 | 当前可用性不能补历史；实例配对与时点均须正确 |

## 判定与执行

每条 expectedConditions 由当前显式字段值或明确要求的前后比较独立得出。缺当前值、缺前态值均不判违反；总体任何不满足优先，其次未知，全部满足才满足。过程不得触碰、保存、全页不变、新增／删除禁止均未擅自加入合同。
只把 state 送入冻结的 localResultRequest/resultState/conditionGroups；id、expected、expectedConditions、oracle、coverageLimits 不进入模型。分条件请求仍须保留两道正反题的原文与完整同一 state，合并回答只做冻结 consumer 聚合。统计总体和每条条件，不能由某个限制违反掩盖已成立主结果的误判。
本集共 18 个条件；8 例各执行一次单请求共 8 HTTP，全部分条件执行一次共 18 HTTP。若三臂都各执行一次，8+8+18=34 HTTP；重复或子集须另计并受总预算约束。

## 自校

逐例按业务父链、只读事实及 retainedInstances 独立重新定位节点并计算 oracle；确认任务内没有不一致的已知前值、保留映射一对一且端点存在、节点ID唯一、parent有效、anchor存在、同组任务相同、条件数等于主结果加限制数。原始状态没有加入祖先路径、可用性标记或任何预期评价字段。
F01/F02 的 retained 子树允许真实父归属在前后改变；同实例不是同父对象的承诺。F07/F08 的 Preview 不伪造历史配对，Retired 不补成当前实例。所有未知均能定位到缺失的具体观察属性。

## 源级审查与未覆盖项

结果 path 臂只追加已有 parent 链，删除 observedAncestorPath 后能恢复原并排事实；separate 臂只拆分原题为每条件的正反对，保留同一 state 和阈值。27例初筛 dry-run 为110 HTTP，PLAN所列243结果HTTP总上限不能覆盖所有三臂各三次（330）；后续需按已选臂与子集明确预算，分条件成本按全部 runs 求和。
dispatch-candidate 保留原局部节点并加入其 facts 列表变化／新增节点及真实祖先，但 facts 不含 parentHandle、optionFor、inputType、tagName、control.label。仅变更父关系的已存在实例可能没有被选中，因此不可泛称已覆盖全部结构变化。该问题已经交回主 Agent；本集只评结果 state，不构成路由修复测试或新 SDK 采集证明。
results-manifest 未记录 candidate-v2.ts、pair.ts、provider.ts、jev-client.ts 等间接运行依赖；如后续以此 manifest 宣称完整运行版本冻结，应另补依赖快照并保留原文件，不修改正在执行的历史 manifest。
未覆盖自然 PLAN、真实 SDK 完整性、路由因果修复、实体选择、保存、跨批次恢复、全局完成复核及线上 Langfuse。条件成立不证明过程从未触碰。

阶段交接：新样本编制与独立自校完成；等待主 Agent 在冻结候选下执行。只创建 fresh-cases.json 与 fresh-design.md，不改变候选或原始证据。
