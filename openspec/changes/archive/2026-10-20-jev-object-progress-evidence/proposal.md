# JEV 跨批次对象与进度证据

> **2026-10-14 状态裁决：本 change 转为历史实验证据包，不再作为当前产品主路径优化入口。** 对象归属、读回和进度证据经验保留；开放任务不迁移为新的自治填单优化。当前 Agent+Gate 验证见 [agent-gate-primary-mode](../2026-10-20-agent-gate-primary-mode/proposal.md)。

## Why

真实修改任务已出现“约束变化清绑定→唯一错误字段被采纳”的错写；直接扩大旧完成判断还出现假完成。简化 PLAN 后，必须同时保证位置线索、当前语义适用性和真实完成证据可区分。

## What Changes

- 新批次替换未执行指令，但保留实际操作、已接纳用户事实和读回历史；保存历史不等于旧完成结论继续有效。
- target是当前观察起点；DOM重排/重建和用户范围改变需要按新证据确认，不能按label/行号/唯一候选猜归属。
- JEV执行独立局部结果判断；机械精确值比较仅用于已确认对象/字段，字段填写不冒充选择提交或对象保存。
- 原5项工程完成记录保留，新跨批次场景与完整验收重测；不重写历史报告。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `jev-dispatch`：增补跨批次证据连续性、位置线索与完成语义分离。

## Impact

AgentCore controller、journal、index和共同读回入口；SDK只补通用结构/执行事实。与[恢复包新PLAN](../2026-10-20-jev-recovery-acceptance/design.md#local-plan-design)、[参数包工具循环](../2026-10-20-jev-decision-input-experiments/design.md#local-tool-design)串行联调，避免重做同一读回机制。当前仅更新合同。

## Traceability

沿用JEV-R2/R4/R5/R6与TCON-JEV-02/03/04/05/09/12；原1.x/2.x完成保留，原3.x未验收，新增4.1/4.2。详见[设计](design.md#batch-evidence-design)及[任务](tasks.md#current-execution-map)。

<details>
<summary>2026-10-09 及以前的设计与证据（保留溯源；冲突的实现决定已被上文取代）</summary>

# JEV 对象进度证据

## Why

同名字段和多条明细下，错误的“已完成”会导致漏填、串写和返工。707c 审计显示缺乏明确对象进度；标签包含读回存在关联风险，但不能据此宣布它是该 trace 唯一根因。

## What Changes

在既有读回契约上增加可验证的对象归属、未确认状态及局部失效要求；先修共同读回依据，再单独测试显式进度投影的收益。原预览包转为正式 active change，不代表功能已经实施。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `jev-dispatch`：增补对象与字段进度证据、未知归属继续取证以及局部失效的可测行为；与现有 Readback governs progress 兼容，新增更细 Requirement。

## Impact

只影响现有 JEV controller/binding/journal 与对应测试。保持普通 Agent ReAct、SDK 业务中立、Gate 和阈值不变，不新建进度引擎。

## Traceability

来源：docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md 第4～6节；docs/validation/2026-09-28-jev-707c-input-audit.md。JEV-R2/R4/R5、TCON-JEV-02/03/05/09。新任务全未勾选，首项核对现有实现和证据；迁移不是再次授权产品实验。

</details>
