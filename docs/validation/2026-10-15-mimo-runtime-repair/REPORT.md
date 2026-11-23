# MiMo Runtime 失败修复与真实验证报告

日期：2026-10-15。变更：`openspec/changes/archive/2026-10-21-add-mimo-v2-6-pro-ultraspeed-agent-model`。本报告覆盖任务 5.1/5.2 的机制修复和 5.3 的真实 Runtime 复验；结论是机制修复通过、业务任务失败，5.1/5.2/5.3 均不能按任务原文勾选。

## 版本

- Git HEAD：`45e81e49f541c5ede9d9dece43adc36d1bb48516`，工作区 dirty。
- 相关源码 SHA-256：`src/shared/agent-decision.ts` `39990f5b5dede25a13352d5e18420373a8be729409725240ebaf2f3dd0d05a14`；`src/server/model-observer.ts` `059efe6cca4d31ec31b77bfa5aa36110d80d4d7de65e1dd9ec7d603e240702ca`。
- 相关测试 SHA-256：`tests/agent-decision-invoker.test.ts` `d3a1e565606c9169bd1c3f6aa0bda6d176630e4547d6cd47dc16bb78f24257df`；`tests/model-observer.test.ts` `f490087fd1a1050422e105b8e692ea930b0a881f55c63418282fd3ebb0155cd7`。

## 5.1 参数解析修复

真实失败来源：日常 Runtime session `e857db3e-be69-4fb9-a6e2-09cd77c7edbb`。首次 MiMo 工具调用只有第一个 option 带 `recommended`，wire schema 将其余缺省视为必填缺失；repair 又以普通文本返回合法 JSON，没有 `agent_decision` tool call。

- 红测：[red.log](red.log) 捕获了 `options.1.recommended` / `options.2.recommended` 缺失；修复后该用例直接通过且不触发 repair。
- 实现：`decisionOptionWireSchema.recommended` 缺省为 `false`；显式 `true/false` 保留，`null`、字符串、缺 label 和业务字段仍拒绝。
- MiMo 边界：仅 `missing_tool_call` repair 对 `ChatOpenAI` 复用已绑定工具的 auto 实例，并把捕获的普通文本 JSON 作为上一轮上下文；非 thinking 首次请求仍强制指定 `agent_decision`，不会把普通文本伪装为工具调用。
- 最终检查：[green-final.log](green-final.log) 为 5 个文件、118 个断言通过、5 个按环境跳过。

该行为修复有旧实现失败、新实现通过的回归证据；但同版本真实 Runtime 仍失败，因此不能将它写成业务通过。

## 5.2 观测关联

- 红测：同一 [red.log](red.log) 中 MiMo 决策/repair 的 Langfuse generation 缺少 `localTraceId` 和 `callIndex`。
- 实现：每个 generation metadata 记录 `localTraceId`、`callIndex`、`formatRepairAttempt`、失败阶段、issue paths、模型、输入输出和 usage；两个调用使用不同 span id。
- 最终本地检查在 [green-final.log](green-final.log) 中通过。
- 勘误：早期“MiMo Runtime trace 缺失”结论不成立。`.logs/model-calls.jsonl` 已有 session `e857db3e-be69-4fb9-a6e2-09cd77c7edbb` 的两次调用；此前 Playwright 自起服务的 stdout 归属不完整，不能当作 provider 未调用或 Langfuse 未上报证据。
- 边界：本轮没有用 `localTraceId` 查询 Langfuse v4 并逐项核对远端 input/output/start/end，因此 R09 的远端实收验收仍开放。

## 5.3 真实 Runtime 复验

命令均加载本地 `.env`，由 Playwright 自起 Web/AgentCore，模型为 `mimo-v2.6-pro-ultraspeed`。任务是上海客户交流差旅报销，并包含项目确认、两条明细日期金额补充和保存要求。

| 版本 | 结果 | 关键证据 |
|---|---|---|
| v1 | failed | 用户回答后进入第一条明细，两次合法 JSON 均无 tool call；标题空、0 条明细。 |
| v2 | 测试自身错误 | 模型首轮生成合法 `ask_user`，服务端记录 `waiting_user`；日志脚本引用未定义变量。 |
| v3 | failed | 首轮 34.8 秒与 repair 均为普通文本 JSON，无 tool call。 |
| v4 | failed | 首轮无 options；repair 全部 options `recommended=false` 且仍无 tool call。 |
| v5 | failed | 首轮问答合法，回答后动作仍为普通文本 JSON；仅打开明细弹窗。 |
| v6 | failed | 首轮普通文本 JSON，repair 未执行到终态。 |
| v7 | failed | 首轮和 repair 均为普通文本 JSON。 |
| v8 | failed | 首轮混入空 click 动作；repair 虽有完整 ask_user JSON，仍无 tool call。最终页面标题空、0 条明细，状态 failed。 |

独立页面读回最终为主表默认值：法人“每刻科技”、部门“华东销售部”、项目“客户 A 交付项目”，标题为空、费用明细 0 条、未提交。v5 一度打开明细弹窗，但没有保存任何明细。

服务端失败证据均为 `run.terminal failed / AGENT_EXECUTION_FAILED`。原始证据见 [runtime-v1.log](runtime-v1.log) 至 [runtime-v8.log](runtime-v8.log) 及同名 model/server JSONL。

## 其他检查

- [typecheck-final.log](typecheck-final.log)：`npx tsc --noEmit` 通过。
- [build.log](build.log)：`npm run build`、IIFE 构建和 build-output 2 项检查通过。
- 本轮未重启日常 5173/8000 服务；真实复验均在 Playwright 自起临时服务完成。

## 结论

1. `recommended` 缺省和本地调用身份修复有效，且有旧实现失败、新实现通过的行为回归。
2. MiMo 在同一自然语言 Runtime 任务上没有一次完整业务完成。修复后主要残余缺陷是模型在首轮或 repair 中把结构化决策退化为普通文本 JSON；即使语义 JSON 看似合法，也没有 `agent_decision` tool call，不能执行。
3. MiMo 保持可选实验模型，不进入默认推荐。继续投入前应先做同输入 DeepSeek/GLM/Qwen/MiMo 对照；若 MiMo 工具调用率仍低，应停止 provider 适配而非继续叠加提示词。
