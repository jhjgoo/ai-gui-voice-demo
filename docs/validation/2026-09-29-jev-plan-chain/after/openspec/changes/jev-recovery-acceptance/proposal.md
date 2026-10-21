# JEV 恢复与完整任务验收收口

## Why

历史机制测试全绿未阻止 PLAN_INVALID、无进展 patch、低置信停滞及真实页面失败。9月28日修复记录明确真实任务验收未通过，需要保留未闭合项，不能迁移时按 checkbox 宣告业务完成。

## What Changes

明确把专用PLAN提示词、材料约束的承载和局部修订纳入本包1.3/2.2，向参数2.5和对象2.3提供共同合同。把既有恢复行为和 PLAN 评测的未完成验收合并为一个可执行收口包：先核对实现，补缺失反例与完整任务证据。若实现缺失，修现有共同入口；不重做已经证实有效的代码。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `jev-task-material`：新增目标约束保留、局部替换与旧材料兼容合同。
- `acceptance-evidence`：增加恢复触发证据与完整自然语言任务验收要求。

## Impact

涉及现有 AgentCore JEV 分支、TaskMaterial、controller、observer、PLAN 评测和现有浏览器测试；普通 ReAct/脚本模式不重构。Gate 保持独立。产品执行尚未在本次文档迁移中开展。

## Traceability

docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md 的任务1～6；docs/superpowers/specs/2026-09-28-jev-plan-prompt-evaluation.md；docs/validation/2026-09-28-jev-recovery-acceptance/REPORT.md。沿用 JEV-R0～R6、TCON-JEV-01～12。
