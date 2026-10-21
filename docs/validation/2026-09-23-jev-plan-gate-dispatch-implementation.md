# JEV PLAN / Gate / Dispatch 本轮实施与验证

日期：2026-09-23。对应 [方案](../superpowers/specs/2026-09-23-jev-plan-gate-dispatch-optimization.md)。本记录只覆盖本轮实际改动和取证，不代表真实 Maycur 试点通过。

## 已落地

- PLAN 生产提示词删除票据金额案例；新增 `field_state` / `object_state` 完成证据契约，通用字段精确读回可直接推进目标。材料缺口经 `fill_plan_patch` 局部修订后回到 Dispatch；独立已完成目标不被无关补丁清除。
- Dispatch 的 `goal_state` 与 `next_action` 分成先后请求；动作 Choice 仅含实时动作候选。`candidate_feasible` 只在候选分页时询问。目标状态证据收敛到相关字段和结构；超过单次 Choice 限额时逐页覆盖。动作仍由 SDK 基于实时句柄执行并读回。
- Gate 独立开关默认关闭；开启时三模式的单动作都经过公共派发边界，batch 只派发首条并延后其余动作。重复判断与风险判断为独立 JEV 问题；低置信度、服务失败需用户对当前动作一次性授权，页面变化使批准失效。同一证据缓存加入目标与页面版本，防止跨目标复用。
- 授权恢复不再对有目标的 SDK token 先做一次使其必然过期的观察；由 SDK 原 token 的句柄、页面标记与有效期检查决定是否派发。无目标的 Gate 批准会重新观察、比较不含观察版本的页面语义快照，内容变化即拒绝，内容未变才一次性派发。
- 观测把实际 provider 调用分别记为 `jev.dispatch.status`、`jev.dispatch.action`、`jev.gate` generation；PLAN 修订记为 `plan.patch`。合成浏览器基准的 JEV 请求与费用统计已适配新 purpose，并显式区分 JEV 模式执行动作数与实际采纳的 JEV 选择数。

## 自动化验证

最新 `npm test` 为 795 个通过、5 个跳过；`npm run build` 通过；授权恢复修复后的 `npm run test:e2e` 为 145 个通过、4 个跳过。另有目标授权过期与无目标授权页面变化的定向回归。
此后新增的 PLAN 空补丁校验以 JEV 相关 144 个定向测试及 `tsc --noEmit` 验证通过，未再次执行整套浏览器测试。

验收服务已按项目 `npm run dev` 启动，`http://127.0.0.1:5173/runtime` 返回 200，`http://127.0.0.1:8000/health` 返回 `agentAvailable: true`、`jevAvailable: true`。这只证明服务与配置可用，不证明业务任务通过。

真实 provider + Chrome + SDK 的隔离合成探查：

| 场景与版本 | 独立 oracle | PLAN / 恢复 / JEV 请求 | 已确认动作 | 耗时 | 解释 |
| --- | --- | --- | --- | --- | --- |
| 菜单→弹框，统计修复后 | 正确 | 1 / 1 / 6 | 4 | 10.66 秒 | JEV 确实参与选择；保存后对象不在页面可见结构中，触发 `OBJECT_BINDING_MISSING` 和一次主模型恢复。 |
| 五字段，完成证据契约后 | 正确 | 1 / 0 / 0 | 8 | 3.85 秒 | 通用编译与 SDK 读回已足够，不能宣称是 JEV provider 的增量收益。 |
| 级联选择，完成证据契约后 | 正确 | 1 / 0 / 0 | 2 | 2.13 秒 | 同上，证明动态页面有些路径可不用逐步模型决策。 |

以上均为单次且不同 seed 的探索性样本，不构成配对提速或稳定性结论。主模型单价未配置，完整费用为 `unknown`。较早一次五字段探查在未引入完成证据契约时出现 8 次 JEV 请求、8 次主模型恢复、JEV 采纳 0 次；原始统计曾误把新的 JEV purpose 记为 LLM，本轮已修正，旧报告不得直接用于比较。

## 尚未闭合

1. `object_state` 目标保存后若应用页面不暴露对象或保存回执，SDK 无法独立证明对象归属；Dispatch 当前会在 `OBJECT_BINDING_MISSING` 转主模型恢复。需先从真实页面确认是否有通用列表/回执/结构证据可读，不能按“费用”或某个按钮定向放行。
2. Dispatch 和 Gate 的 confidence 门槛仍是试验值，尚无冻结的已标注校准集与保留集。Gate 默认关闭；不能据单次合成探查宣布 Gate On 可安全推广。
3. 真实 Maycur 七类任务、同起点 Agent/JEV 配对、Gate On/Off 分组、完整费用与 P50/P95 尚未执行。合成页面的正确完成数不替代这些验收。

按 [方案第 7 节](../superpowers/specs/2026-09-23-jev-plan-gate-dispatch-optimization.md) 的试点口径完成以上缺口前，状态保持试验态。
