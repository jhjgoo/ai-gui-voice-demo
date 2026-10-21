# 未知回执修复复审（2026-10-09）

范围：当前 controller 相对 `before/`，只复查上次两项 P1、合法不同动作/对象以及状态清理。沿用 requesting-code-review / checking-solutions；不评审其他历史 dirty 改动，不修改产品代码。

## 结论

原两项具体复现（DOM remount；A 未知→B→A）已转绿。独立保存 unresolvedActions 解决了 B 覆盖 A；但 replayKey 的归属处理仍有一项 P1 和一项 P2。

1. **[P1] 动态行文本改变后，同一未决动作仍会重发。** `src/server/jev-fill-controller.ts:1433–1435` 将 `semanticLabel(owner)` 和 `owner.rowContext` 用作精确相等身份。保持同一 document、goal、row 实例、按钮实例及名称，只将归属 rowContext 从 `Items 0` 更新为 `Items 1`，并观察到通用页面变化；原动作 uncertain 后再次返回 actions。该变化没有对账旧动作是否执行，却改变 replayKey。`DomObservation.ts:890–904` 的 localObjectContext 会从行的当前文本生成 rowContext，动态计数/状态进入这里有实际生成路径。应保留稳定已识别目标与未决记录的关联，动态结果文本变化不能独自证明这是不同命令；也不能只删除归属以牺牲不同对象隔离。

2. **[P2] 最近一层同名 section 会误拦不同外层对象。** `src/server/jev-fill-controller.ts:1430–1435` 只保留最近 structuralOwner。`Workspace A form > Details section > Create entry` 未知后，JEV 独立支持 `Workspace B form > Details section > Create entry`；两个 form 及 section 实例不同，外层名称明确不同，但返回 RESULT_UNKNOWN，因为两个指纹只看 Details。现有 other-owner 测试按钮直接挂 form，未覆盖常见中间 section。应保留可区分外层对象的归属证据，同时不把 DOM 实例变化直接当成新业务对象。

两个发现均由 `review-owner-repro.ts` 实际触发，非静态猜测。

## 执行证据

| 检查 | 实际结果 | 原始记录 |
| --- | --- | --- |
| `npx vitest run tests/jev-fill-controller.test.ts tests/jev-agent.test.ts` | 341 passed / 0 failed | review-tests.log |
| 上轮 review-repro.ts 重跑 | exit 0；remounted/intervening 均不再发 actions | review-original-repro.jsonl / stderr |
| `node --import tsx .logs/jev-unknown-20261009/review-owner-repro.ts` | exit 1；上述两条合同检查失败 | review-owner-repro.jsonl / stderr |
| `node --import tsx .logs/jev-unknown-20261009/review-cleanup-repro.ts` | exit 0；具体字段已应用→complete、pending 1→0；明确未应用→允许重试、pending 1→0 | review-cleanup-repro.jsonl |

新增 retry-remounted、next-action、other-owner 测试在 341 项中通过。状态清理上述两条分支未发现问题；本复审未独立运行真实模型/SDK，不将控制器替身回放扩大为业务验收或全部生命周期通过。真实 SDK 证据由主任务另行对账。恢复包 2.1/2.3 仍应保持开放。

## 审查源码 SHA-256

- controller：829722c114cd9b323957047d170d793fded5e6a889bd3be73397716ce5407f89
- controller tests：22801c13811a6b32e49e006cc5441e48ca78f85233fc26145f299980dd01900f
- agent：f22948b02419964443040c392cee0f609a815d7429403b99b982d1f71036b0a5
- agent tests：c4388db9cea81e4cc59dd27667c26c1ce6deb638f8969bf74dff2b117f9c4d95
