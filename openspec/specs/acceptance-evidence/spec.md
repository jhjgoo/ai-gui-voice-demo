# acceptance-evidence

## Purpose

规定页面操作产品的分层证据与验收口径，防止单元测试、模拟页面、历史实验或文档勾选被误作真实模型业务验收，并让后续开发与测试持续追溯到用户填写结果、原始失败和可复现版本。

测试上下文唯一入口仍为 [TCO](../../../testing/TCO.md)，本文件是跨模式验收契约。业务场景细节和 TCON 编号保留原资产，未完成项见 [roadmap](../../roadmap.md) 和 changes。

## Requirements

### Requirement: Claims match evidence layer

系统的交付报告 SHALL 分别报告契约/单元测试、组件与协议测试、真实 PLAN/JEV、完整页面任务和授权业务 UAT；历史结果带版本和范围，不把 schema 合法、单测全绿或重启当任务成功。

#### Scenario: Mock success
- **WHEN** mock PLAN/JEV 的 E2E 全部通过
- **THEN** 仅报告协议和执行集成证据，不声称真实 provider 准确率或费用收益。

### Requirement: Independent discriminating oracle

验收 MUST 先从用户任务确定完成终点，再从页面或应用结果核对对象身份、值、数量及该终点要求的状态。要求保存时必须核验持久化结果；只填不保存（field_state）或停在最终操作前时，不得把未保存本身判为失败，也不得为通过验收擅自保存。判定器需要拒绝错对象、要求保存却未保存、重复创建、旧回答覆盖和违反用户终点的额外操作，并接受合法替代顺序。controller.completed、SDK success 或 PLAN 自报不能作为唯一 oracle。

#### Scenario: Controller reports done incorrectly
- **WHEN** 用户要求保存，controller.completed 为真但实际对象未保存
- **THEN** 任务判为未完成，不能用控制器自身状态作为唯一 oracle。

#### Scenario: Fill without saving
- **WHEN** 用户明确只填不保存，目标对象和字段经独立读回均符合要求，且未发生保存
- **THEN** 按 field_state 终点判定通过；不能因缺少持久化结果拒绝，也不能追加保存动作。

#### Scenario: Unrequested persistence
- **WHEN** 用户要求只填不保存，但执行过程中保存了对象，即使最终字段值正确
- **THEN** 判为违反任务约束，不能把更远的操作终点算作更完整的成功。

来源：[PLAN 评测方案：最小候选与首批数据集](../../../docs/superpowers/specs/2026-09-28-jev-plan-prompt-evaluation.md)、[Dispatch 方案真实浏览器配对与 oracle](../../../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)。这是 oracle 条件修正，不代表已重跑产品验收。

### Requirement: Frozen comparable experiments

实验 SHALL 冻结源码工作区、prompt/schema/SDK/config、任务与初态，隔离开发/留出数据并保留全部尝试；模型、Gate、题型或阈值变动分别归因。

#### Scenario: Different providers
- **WHEN** Typesafe 某批任务通过而 Bocha 未测
- **THEN** 只对 Typesafe 对应版本做结论，不能外推另一个 provider。

#### Scenario: JEV participation absent
- **WHEN** 完整任务由普通 ReAct 救回或纯代码完成
- **THEN** 分别计接管或确定性完成，不计为 JEV 自主证据；不能为指标强制无价值调用。

### Requirement: Correctness precedes savings

推广 SHALL 同时报告固定分母正确率、错误动作/弃权、用户介入、全部尝试费用及每正确任务成本；速度对照单列双方正确配对和配对覆盖，未知价格保留 unknown。

#### Scenario: Failures excluded from timing subset
- **WHEN** 只有双方正确运行被用于配对时延
- **THEN** 仍保留全尝试任务结果与费用分母；等待不算任务完成，零成功不可称低成本。

#### Scenario: Promotion evidence missing
- **WHEN** 工程回归通过但业务 UAT 或完整成本缺失
- **THEN** JEV 保持实验结论，不能勾选 JEV-R6 或覆盖历史失败。
