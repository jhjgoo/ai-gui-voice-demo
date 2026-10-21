# JEV 决策输入的可归因优化

## Why

真实使用中低置信和无关导航造成停滞；输入变短或置信度升高不能证明填对。需要逐项证明上下文对正确选择、用户返工与每正确任务成本的价值。

## What Changes

- 从专用PLAN的输入、提示词及工具契约开始，修通当前目标约束的生成、局部修订、投影和消费；恢复包1.3/2.2负责上游，本包2.5负责执行消费，对象包2.3负责约束变化后的局部失效。
- 本轮落实一版确定实现：复用当前子目标，移出指定管理字段，加入可信字段进度和当前目标最近执行效果；相关值保留显式引用，不新增业务裁剪规则。
- 对象归属共同读回由相邻包修正；本包直接接入JEV路径，普通Agent、Gate和scripted保持职责。
- 保留cN映射、完整候选覆盖与分页。2026-09-29用户确认同次请求只问同一方向；按design新增分阶段题型对照，旧A/B作为版本冻结基线。保留数值门槛，不将短引用再设计或C区域检索变成开发前置。
- 2026-09-28用户追加授权：优化动态入口的题意与证据呈现，保留题型、候选集、拒选、阈值和采纳规则；先固定失败输入做对照，再验证真实任务。
- 工程行为通过即可记录实现任务完成；完整任务/真实业务与效率收益另外验收。十二类矩阵及八类复用条件保留，不用单测替代真实结果。
- 原单因素假设和溯源保留为后续效果归因依据；不再要求跑完全部消融才修已确认问题。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `jev-dispatch`：增补决策事实选择、短引用等价性和拒选覆盖要求。

## Impact

复用 jev-fill-controller、jev-context、已有 dispatchShape 与 benchmark/observer；不改普通 Agent、Gate、采纳阈值，不增加工作流或检索服务。可信进度实现依赖 jev-object-progress-evidence 的共同读回；管理字段分离可先独立做。

## Traceability

docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md 第4～7节；docs/research/2026-09-28-jev-open-source-parameter-comparison.md。沿用 JEV-R0/R1/R2/R4/R5/R6 与 TCON-JEV-02～12；名称不是新里程碑。最初方案核对未执行产品修改；后续参数工程项已落地，当前授权范围增加任务2.4，实施与失败证据见任务及验证报告。
