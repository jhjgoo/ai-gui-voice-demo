# P0 DOM 黑盒 Benchmark 回测

- 日期：2026-08-28
- 分支：`codex/m2a-zero-intrusion-runtime`
- 执行方式：`npm run benchmark:p0`
- 测试边界：正式 IIFE、公开 WebSocket `page.observe/page.execute`、页面可见状态；未向 SDK 传入 selector，也未读取 DOM 启发式实现或 Demo task compiler
- 本次模型列：benchmark-owned deterministic OpenAI-compatible model stub；real model 未运行（仅 `RUN_REAL_LLM=1` opt-in）
- 本次权威重跑基线：SDK `bfbae13`，Demo `050e03f`

## 原始计数与五指标

| 指标 | 原始计数 | 结果 | 门槛 | 判定 |
| --- | ---: | ---: | ---: | --- |
| discovery recall | 30 / 30 | 1.0000 | ≥ 0.9000 | PASS |
| candidate precision | 30 / 31 | 0.9677 | ≥ 0.9200 | PASS |
| mechanical success | 17 / 17 | 1.0000 | ≥ 0.9500 | PASS |
| false click | 0 / 10 | 0.0000 | ≤ 0.0500 | PASS |
| task completion | 3 / 6 | 0.5000 | ≥ 0.7500 | **FAIL** |

总门槛判定：**FAIL**。唯一五指标失败为 `taskCompletion 0.5000 is below required 0.7500`，未降低阈值、分母或样本。

测试进程内另对 discovery 结果施加一次负向过滤：recall 从 1.0000 降至 0.8667，门槛按预期失败；随后丢弃副本，原始 recall 恢复为 1.0000。

## 延迟

| 样本 | P50 | P95 |
| --- | ---: | ---: |
| observation / execute 单次操作 | 8.35 ms | 18.75 ms |
| 六矩阵任务总时长 | 451.68 ms | 60152.73 ms |

## 六矩阵原始结果

| Fixture | Adapter | Runner | 完成 | Actions | Observes | Rejected | Stale | Waiting user | False clicks | Duration |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | off | Scripted | PASS | 17 | 1 | 0 | 0 | 0 | 0 | 490.40 ms |
| baseline | off | Agent | PASS | 12 | 1 | 0 | 0 | 0 | 0 | 451.68 ms |
| adversarial | off | Scripted | PASS | 19 | 3 | 0 | 0 | 0 | 0 | 958.17 ms |
| adversarial | off | Agent | FAIL | 11 | 11 | 0 | 0 | 0 | 0 | 431.39 ms |
| adversarial | demo | Scripted | FAIL | 11 | 2 | 0 | 0 | 1 | 0 | 60152.73 ms |
| adversarial | demo | Agent | FAIL | 11 | 11 | 0 | 0 | 0 | 0 | 418.25 ms |

`adversarial/demo` 相比 `adversarial/off` 的 adapter comparison：Scripted 为 1 对 0，**FAIL**；Agent 为 0 对 0，PASS。

## 失败样本

初始自审前的三个 deterministic Agent 样本均只产生 3 个 action 和 1 次 observe，15 秒内没有终态；该 0/3、task completion 0.5000 的原始 trace 保留在验证记录中。接入显式 stub telemetry 并修复合法跨步骤重复动作后，baseline/off/Agent 已完成。本次重跑有三个失败样本：

- adversarial/off/Agent：11 actions / 11 observes；`input 说明` 与第一条 `保存明细` 均成功，随后连续 10 次 observation 均返回 17 个可操作元素，却未发现可用的第二次“添加费用明细”入口；完成契约失败。
- adversarial/demo/Scripted：11 actions / 2 observes；金额填写后重新观察，随后进入 `waiting_user`，公开原因是“页面未能完成‘说明’，请检查后继续”；60 秒内无终态，Modal 保持开启。
- adversarial/demo/Agent：11 actions / 11 observes；`input 说明输入` 与第一条 `保存明细` 均成功，随后连续 10 次 observation 均返回 17 个可操作元素，却未发现可用的第二次入口；完成契约失败。

Scripted 的 baseline/off 与 adversarial/off 达到统一完成契约；adversarial/demo/Scripted 未完成。

### Deterministic stub 自审 trace

初始 0/3 样本保留不覆盖。随后为排除“stub 自己没有续跑”，benchmark 启动本地 OpenAI-compatible stub，并把 invocation telemetry 合并进 JSON。Telemetry 证实每个成功 tool result 都会触发下一次 model invocation，只记录 invocation 序号、最后消息类型/工具结果状态，以及 stub 返回的 tool call/finish，不记录模型隐藏思维链。

该自审曾定位出 baseline/off/Agent 在保存第一条明细后，fresh handle 上的第二次 `click 添加费用明细` 被重复动作门禁拒绝。修复合法 A→B→A 跨步骤重复动作后，最终公开 trace 中第二次点击已变成 WS `tool.request` 并成功执行，baseline/off/Agent 以 12 actions / 1 observe 达到 ready-for-submit。这个重复门禁问题是已修复的历史事实，不是最终失败原因。

本次 SDK 修复使 adversarial/off/Agent 的“说明”公开动作从 click 变为 native input，说明与第一条保存均成功。剩余 Agent 失败已收敛为：off 和 demo 都在第一条保存后连续重新观察，仍找不到可用的第二次入口。另新增 adversarial/demo/Scripted 的 `waiting_user` 失败。

## Deterministic 与 Real Model

| 模型路径 | 执行状态 | Task completion | 说明 |
| --- | --- | ---: | --- |
| deterministic FormSession（Scripted） | 已运行 | 2 / 3 | adversarial/demo 进入 waiting_user |
| deterministic model stub（Agent） | 已运行 | 1 / 3 | baseline 完成；两条 adversarial 失败，详见失败样本 |
| real model opt-in | 未运行 | N/A | 仅在显式 `RUN_REAL_LLM=1` 且提供模型配置时运行，不进入默认 CI |

机器可读原始结果位于 `test-results/p0-dom-benchmark.json`，由 benchmark 每次覆盖生成。
