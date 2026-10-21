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
