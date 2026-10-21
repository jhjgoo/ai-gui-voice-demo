# JEV 对象进度证据（迁移示范，未实施）

## Why

同名字段和多条明细下，错误的“已完成”判断会让员工漏填、串写并返工。707c参数审计显示当前请求缺明确对象进度；源码中的标签包含匹配构成错误关联风险，尚未证明其是该次失败唯一根因。

## What Changes

- 进度必须关联目标对象与字段的新读回，明确未满足与未确认。
- 缺少绑定时允许继续定位/观察，不能把不确定变成全局阻塞。
- 用户修改或对象重建使受影响证据失效；未改变对象不被全量重置。
- 增加真实模型与页面验证，收益假设是少错对象、少漏填、少返工，不预承诺百分比。

## Capabilities

### New Capabilities

- `jev-dispatch`：本示范库首次记录Dispatch对象进度契约；不表示当前产品此前没有Dispatch。

### Modified Capabilities

无。正式迁移已有同名规格时应改为Modified并合并完整Requirement。

## Impact

影响JEV controller的对象读回和请求投影，以及相应用例；不改Agent ReAct、SDK业务边界或Gate策略。保留已有模型adapter与观测框架。

## Traceability and Non-goals

来源：`docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md`第4节对象关系与可信进度；`docs/validation/2026-09-28-jev-707c-input-audit.md`。路径相对真实项目根，演练目录不复制原始trace。

映射：JEV-R2/R4/R5，TCON-JEV-02/03/05/09。此change不包含全部JEV参数精简、题型更换、阈值调整或Gate重构。现有实现与证据须在首项任务核对，不能因文档迁移将历史任务直接勾为完成。
