# P0 DOM 黑盒 Benchmark 回测

- 日期：2026-08-28
- 分支：`codex/m2a-zero-intrusion-runtime`
- 执行方式：`npm run benchmark:p0`
- 测试边界：正式 IIFE、公开 WebSocket `page.observe/page.execute`、页面可见状态；未向 SDK 传入 selector，也未读取 DOM 启发式实现或 Demo task compiler
- 本次模型列：benchmark-owned deterministic OpenAI-compatible model stub；real model 未运行（仅 `RUN_REAL_LLM=1` opt-in）
- 本次权威重跑基线：SDK/AgentCore `0bbbaa6`，连续重复动作修复 `bed541f`

## 原始计数与五指标

| 指标 | 原始计数 | 结果 | 门槛 | 判定 |
| --- | ---: | ---: | ---: | --- |
| discovery recall | 30 / 30 | 1.0000 | ≥ 0.9000 | PASS |
| candidate precision | 30 / 31 | 0.9677 | ≥ 0.9200 | PASS |
| mechanical success | 17 / 17 | 1.0000 | ≥ 0.9500 | PASS |
| false click | 0 / 10 | 0.0000 | ≤ 0.0500 | PASS |
| task completion | 4 / 6 | 0.6667 | ≥ 0.7500 | **FAIL** |

总门槛判定：**FAIL**。唯一失败为 `taskCompletion 0.6667 is below required 0.7500`，未降低阈值、分母或样本。

测试进程内另对 discovery 结果施加一次负向过滤：recall 从 1.0000 降至 0.8667，门槛按预期失败；随后丢弃副本，原始 recall 恢复为 1.0000。

## 延迟

| 样本 | P50 | P95 |
| --- | ---: | ---: |
| observation / execute 单次操作 | 8.32 ms | 16.59 ms |
| 六矩阵任务总时长 | 418.79 ms | 970.55 ms |

## 六矩阵原始结果

| Fixture | Adapter | Runner | 完成 | Actions | Observes | Rejected | Stale | Waiting user | False clicks | Duration |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | off | Scripted | PASS | 17 | 1 | 0 | 0 | 0 | 0 | 361.58 ms |
| baseline | off | Agent | PASS | 12 | 1 | 0 | 0 | 0 | 0 | 436.13 ms |
| adversarial | off | Scripted | PASS | 19 | 3 | 0 | 0 | 0 | 0 | 970.55 ms |
| adversarial | off | Agent | FAIL | 10 | 1 | 1 | 0 | 0 | 0 | 370.01 ms |
| adversarial | demo | Scripted | PASS | 19 | 3 | 0 | 0 | 0 | 0 | 919.17 ms |
| adversarial | demo | Agent | FAIL | 11 | 11 | 0 | 0 | 0 | 0 | 418.79 ms |

`adversarial/demo` 相比 `adversarial/off` 未增加技术失败：Scripted 为 0 对 0，Agent 为 0 对 1，均 PASS。

## 失败样本

初始自审前的三个 deterministic Agent 样本均只产生 3 个 action 和 1 次 observe，15 秒内没有终态；该 0/3、task completion 0.5000 的原始 trace 保留在验证记录中。接入显式 stub telemetry 并修复合法跨步骤重复动作后，baseline/off/Agent 已完成。最终仍有两个失败样本：

- adversarial/off/Agent：10 actions / 1 observe；fresh observation 同时包含同名 click-only 父层与 input-capable 子层，但 deterministic stub 选择父层 `click 说明`，第二次同动作被重复保护拒绝；Modal 仍开启，明细未完成。
- adversarial/demo/Agent：11 actions / 11 observes；第一条明细保存后持续 observation 仍未重新发现第二次“添加费用明细”入口，最终完成契约失败。

Scripted 三条均达到统一完成契约：主表正确、两条明细正确、Modal 关闭、无可见 validation error、未提交、Runtime 显示 ready-for-submit。

### Deterministic stub 自审 trace

初始 0/3 样本保留不覆盖。随后为排除“stub 自己没有续跑”，benchmark 启动本地 OpenAI-compatible stub，并把 invocation telemetry 合并进 JSON。Telemetry 证实每个成功 tool result 都会触发下一次 model invocation，只记录 invocation 序号、最后消息类型/工具结果状态，以及 stub 返回的 tool call/finish，不记录模型隐藏思维链。

该自审曾定位出 baseline/off/Agent 在保存第一条明细后，fresh handle 上的第二次 `click 添加费用明细` 被重复动作门禁拒绝。修复合法 A→B→A 跨步骤重复动作后，最终公开 trace 中第二次点击已变成 WS `tool.request` 并成功执行，baseline/off/Agent 以 12 actions / 1 observe 达到 ready-for-submit。这个重复门禁问题是已修复的历史事实，不是最终失败原因。

最终两个 adversarial Agent 失败均发生在 stub 持续收到 tool result 并继续推理之后：off 路径选择了“说明”的 click-only 同名父层，恢复被拒绝；demo 路径保存第一条明细后连续重新观察仍找不到可用的第二次入口。

## Deterministic 与 Real Model

| 模型路径 | 执行状态 | Task completion | 说明 |
| --- | --- | ---: | --- |
| deterministic FormSession（Scripted） | 已运行 | 3 / 3 | 三条全部完成 |
| deterministic model stub（Agent） | 已运行 | 1 / 3 | baseline 完成；两条 adversarial 失败，详见失败样本 |
| real model opt-in | 未运行 | N/A | 仅在显式 `RUN_REAL_LLM=1` 且提供模型配置时运行，不进入默认 CI |

机器可读原始结果位于 `test-results/p0-dom-benchmark.json`，由 benchmark 每次覆盖生成。
