# JEV 冻结探针报告

日期：2026-10-13。探针只验证候选输入表示，不修改生产代码、不重启服务、不关闭原有未通过任务。

## 保存结果为 unknown

输入冻结自 `runtime-candidate-v3-r2-http.jsonl` 的 `large-save / repeat=2 / sequence=12`，使用原生 `jev-1.13.0`、原有结果题和 `0.80/0.20` 采纳条件。候选只加入机械的 `before` 独有节点和当前读回文本。

- 首轮18次全部是探针读取答案形状错误，保留在 `result-saved-disabled-pairing-summary.json`，不计模型结果。
- 修正探针后18次：保存成功正例 `0/3`，均为 `unknown`；保存失败 `2/3` 判断为 `unsatisfied`，`1/3` 为 `unknown`；错对象出现 `1/3` 的 `satisfied`；错值、无保存文本、保护值被改均没有稳定判断。
- 结论：不能把保存后控件消失或 disabled 当成保存成功。保存终点必须依赖独立持久化读回或明确失败事实；不能放宽结果阈值，也不能用 removed 节点机械判定满足。

证据：`result-saved-disabled-pairing-probe-v2.jsonl`、`result-saved-disabled-pairing-summary-v2.json`。

## PLAN history 膨胀

输入冻结自 `runtime-candidate-v3-r1-http.jsonl` 的 `large-unsaved / sequence=30`。当前 PLAN 请求含3条 execution、7次完整页面观察，原始约 `498,930` 字节。

1. observation 共享预检：7次观察形成4种业务状态，3次相邻状态重复，但每次仍有本地 target/parent 身份。只共享业务状态无法表达每次出现的局部句柄，因此不发模型，预检关闭。
2. 逐元素差分候选：程序化保留 occurrence 身份并完成还原检查；真实 PLAN 基线3/3、候选3/3均返回 `finish_task`，理由均引用 AX-09、保存成功读回、失败读回消失和 KEEP-001。候选实际 `1,359,596` 字节，是基线 `2.725` 倍，成本目标失败，不进入生产实现。

后续若继续，只能探索按决策价值剪枝：保留动作目标身份、动作前后值变化、回执、失败/成功读回、用户限制和保护对象；静态重复页面内容必须有独立反例证明与三轮真实 PLAN 对照后才能移除。不得按业务词或页面位置硬编码裁剪。

证据：

- `plan-history-shared-observations-prefailed.json`
- `plan-history-element-delta-baseline.jsonl`
- `plan-history-element-delta-candidate.jsonl`
- 对应两个 manifest

证据边界：`plan-history-element-delta` 第一次运行因探针导入错误（`localPlanControlPrompt` 未导出）在发出任何模型请求前失败，其三条脚本错误行被丢弃，未产生模型证据；修正后的 jsonl 才是有效记录。保存unknown首轮18次错误同理，保留在 v1 summary 中作为探针缺陷记录，不计模型结果。

## 工程核对

- `npx tsc --noEmit`：通过。
- `npx vitest run tests/jev-local-plan.test.ts tests/jev-local-runtime.test.ts`：129/129 通过。
- `npx openspec validate jev-recovery-acceptance --strict`：通过。
- `npx openspec validate jev-decision-input-experiments --strict`：通过。
- 本轮没有修改 `src/server`、`src/shared` 或普通 Agent、Gate、SDK 行为。
