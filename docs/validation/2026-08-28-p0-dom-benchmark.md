# P0 DOM 黑盒 Benchmark 回测

- 日期：2026-08-28
- 分支：`codex/m2a-zero-intrusion-runtime`
- 执行方式：`npm run benchmark:p0`
- 测试边界：正式 IIFE、公开 WebSocket `page.observe/page.execute`、页面可见状态；未向 SDK 传入 selector，也未读取 DOM 启发式实现或 Demo task compiler
- 本次模型列：benchmark-owned deterministic OpenAI-compatible model stub；real model 未运行（仅 `RUN_REAL_LLM=1` opt-in）
- 本次权威重跑基线：Demo `acdc80c`，SDK `95ba96b` 与 `08422f1`

## 原始计数与五指标

| 指标 | 原始计数 | 结果 | 门槛 | 判定 |
| --- | ---: | ---: | ---: | --- |
| discovery recall | 30 / 30 | 1.0000 | ≥ 0.9000 | PASS |
| candidate precision | 30 / 31 | 0.9677 | ≥ 0.9200 | PASS |
| mechanical success | 17 / 17 | 1.0000 | ≥ 0.9500 | PASS |
| false click | 0 / 10 | 0.0000 | ≤ 0.0500 | PASS |
| task completion | 6 / 6 | 1.0000 | ≥ 0.7500 | PASS |

总门槛判定：**PASS**。五项固定门槛全部通过，未降低阈值、分母或样本。

测试进程内另对 discovery 结果施加一次负向过滤：recall 从 1.0000 降至 0.8667，门槛按预期失败；随后丢弃副本，原始 recall 恢复为 1.0000。

## 延迟

| 样本 | P50 | P95 |
| --- | ---: | ---: |
| observation / execute 单次操作 | 165.54 ms | 174.62 ms |
| 六矩阵任务总时长 | 3456.23 ms | 3979.93 ms |

## 六矩阵原始结果

| Fixture | Adapter | Runner | 完成 | Actions | Observes | Rejected | Stale | Waiting user | False clicks | Duration |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | off | Scripted | PASS | 17 | 1 | 0 | 0 | 0 | 0 | 3545.95 ms |
| baseline | off | Agent | PASS | 12 | 1 | 0 | 0 | 0 | 0 | 2458.74 ms |
| adversarial | off | Scripted | PASS | 19 | 1 | 0 | 0 | 0 | 0 | 3979.93 ms |
| adversarial | off | Agent | PASS | 17 | 1 | 0 | 0 | 0 | 0 | 3456.23 ms |
| adversarial | demo | Scripted | PASS | 19 | 1 | 0 | 0 | 0 | 0 | 3978.92 ms |
| adversarial | demo | Agent | PASS | 17 | 1 | 0 | 0 | 0 | 0 | 3453.26 ms |

`adversarial/demo` 相比 `adversarial/off` 未增加技术失败：Scripted 为 0 对 0，Agent 为 0 对 0，均 PASS。

## 公开终态与历史失败收敛

本次 raw JSON 的 `failureSamples` 为空，六条公开 trace 均以 `task.status ready_for_submit` 和 `benchmark terminal ready=true socketClosed=false` 结束。所有路径都满足：主表正确、两条明细正确、Modal 关闭、无可见 validation error、未提交。

前次公开失败已收敛：adversarial/off/Agent 与 adversarial/demo/Agent 都从 11 actions / 11 observes 提升为 17 actions / 1 observe，并成功保存第二条明细；adversarial/demo/Scripted 不再进入 `waiting_user`，以 19 actions / 1 observe 完成。

异步 DOM quiescence 使单次操作和任务总时长高于前次回测；本报告原样记录新时延，不调整门槛或样本。

### Deterministic stub 自审 trace

初始 0/3 样本保留不覆盖。随后为排除“stub 自己没有续跑”，benchmark 启动本地 OpenAI-compatible stub，并把 invocation telemetry 合并进 JSON。Telemetry 证实每个成功 tool result 都会触发下一次 model invocation，只记录 invocation 序号、最后消息类型/工具结果状态，以及 stub 返回的 tool call/finish，不记录模型隐藏思维链。

该自审曾定位出 baseline/off/Agent 在保存第一条明细后，fresh handle 上的第二次 `click 添加费用明细` 被重复动作门禁拒绝。修复合法 A→B→A 跨步骤重复动作后，最终公开 trace 中第二次点击已变成 WS `tool.request` 并成功执行，baseline/off/Agent 以 12 actions / 1 observe 达到 ready-for-submit。这个重复门禁问题是已修复的历史事实，不是最终失败原因。

最终公开 trace 显示两条 adversarial Agent 路径都能在第一条保存后直接获得可用的第二次入口，完成第二条的类型、日期、金额、说明和保存动作，不再连续空转 observation。

## Deterministic 与 Real Model

| 模型路径 | 执行状态 | Task completion | 说明 |
| --- | --- | ---: | --- |
| deterministic FormSession（Scripted） | 已运行 | 3 / 3 | 三条全部完成 |
| deterministic model stub（Agent） | 已运行 | 3 / 3 | 三条全部完成 |
| real model opt-in | 未运行 | N/A | 仅在显式 `RUN_REAL_LLM=1` 且提供模型配置时运行，不进入默认 CI |

机器可读原始结果位于 `test-results/p0-dom-benchmark.json`，由 benchmark 每次覆盖生成。
