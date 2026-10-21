# 未知回执切片最终复审（2026-10-09）

范围：本轮 replayKeys 修复、前两轮可复现问题、不同动作/对象和未决状态清理；原 review.md 保留。未修改产品代码。

**结论：最新受测版本在本轮限定范围内未发现尚未修复的实证问题。** 原 DOM 重建、A 未知→B→A、动态 rowContext、不同祖先对象的复现已转绿。未将此结论扩大为完整恢复包或业务验收。

## 修复核对

- unresolvedActions 独立于最后一次 goalDispatches，B 不覆盖 A 的未决指纹；retry 不清未知。
- 同一实例用 document/command/target/完整 owner instance 链保护；重建后用目标标签及完整 owner 标签链保护。
- 本轮审查最初仍复现 `semanticLabel(owner)` 间接读取 rowContext：新增单测 1 failed / 343 passed；独立 remount+rowContext 变形 exit 1。主任务随后将 owner 指纹改为 `control.label || accessibleName`，所有本轮复现转绿。失败记录保留，未改预期掩盖失败。
- 不同外层 Workspace A/B、同名内层 Details 的动作正常放行；不同后续动作保持可执行。目标按钮标签变化且实例不变仍被保护。
- 字段实际已应用：正常完成并清空全部未决键；具体字段未应用：清空相应键并允许重决策。一个动作现有两个键，原独立 cleanup 脚本固定 `size===1` 产生测试自身假红；另存脚本改为 `size>0`，仍严格检查完成/重试行为及最终 `size===0`。无产品清理缺陷证据。

## 最终实际执行

| 命令/回放 | 结果 | 记录 |
| --- | --- | --- |
| `npx vitest run tests/jev-fill-controller.test.ts tests/jev-agent.test.ts` | 344 passed / 0 failed | review-final-tests-rerun.log |
| `node --import tsx .logs/jev-unknown-20261001/review-repro.ts` | exit 0：remounted、intervening | review-final-original-rerun.jsonl |
| `node --import tsx .logs/jev-unknown-20261009/review-final-remount-row.ts` | exit 0：动态行读回+重建被拦；不同祖先放行 | review-final-remount-row-rerun.jsonl |
| `node --import tsx .logs/jev-unknown-20261009/review-final-cleanup.ts` | exit 0：已应用完成、未应用重试，未决键均 2→0 | review-final-cleanup-rerun.jsonl |

本复审为真实 controller 加确定性 evaluator/observation 的机制检查；未独立运行真实 provider/SDK。真实 SDK 副作用计数、完整业务终点和恢复包 2.1/2.3 的完成声明仍按主任务实际证据对账。

最终源码 SHA-256：

- controller：49f37b7eb1679650a5f1dd0460b66e223fe8cd68f9440aeb8cbb5b129d0c23e2
- controller tests：b28b6ff4ee3a7ec3e000590ca9e5bcdd7f8284e6afe6ee2ee8771bd0dd7ff29c
