# 执行记录

- `source-before.tar.gz` / `source-before.json`：本轮开始的可还原dirty源码快照（不含.env/密钥），旧文档保留。
- PLAN：沿现有 `scripts/evaluate-jev-plan.ts`，schema对照18+18，V4/V5对照18+18；所有日志、manifest与汇总保留。候选未启用。
- Dispatch：先stub失败，后实现固定工具路由与动作参数；controller入口先失败后通过；新批次迟到反例先失败后通过。对应 `router-*`、`controller-*`、`batch-stale-*` 日志。
- 博查：`node --env-file-if-exists=.env --import tsx docs/validation/2026-10-10-jev-local-dispatch/route-probe.ts <新的输出路径> direct,ambiguous,needs_content,entry`。没有修改.env或默认provider。不同版本不得覆写同一路径。
- SDK边界：`npx playwright test tests/e2e/jev-local-dispatch.spec.ts --reporter=line`；付费probe：`JEV_LOCAL_LIVE=1 node --env-file-if-exists=.env ./node_modules/@playwright/test/cli.js test tests/e2e/jev-local-dispatch.spec.ts --repeat-each=3 --reporter=json`。使用独立临时端口，不重启用户服务。
- fresh审查：同名portal选项交换owner仍生成相同请求；补owner反例红→修投影→绿。不修改阈值/Gate/Agent ReAct。
- 最终核验：`npm test`、`npm run build`、`npx tsc --noEmit`；实际结果见对应reviewed日志。`openspec validate --all --strict`、`python3 openspec/migration/check.py` 仅验证文档。

任务映射：恢复1.3/2.2为协议与PLAN实验；参数4.1/2.6为工具入口及动作参数；对象4.1为归属证据子项。上述均为局部实施证据，未满足各整项出口，checkbox不变。完整范围见 [REPORT](REPORT.md)。
