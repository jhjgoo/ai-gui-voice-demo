# MiMo V2.6 Pro UltraSpeed 接入验证报告

## 版本与范围

- 日期：2026-10-15。
- 模型：`mimo-v2.6-pro-ultraspeed`。
- Provider：`https://api.xiaomimimo.com/v1`，可通过 `MIMO_BASE_URL` 覆盖；密钥仅保存在本地 `.env` 的 `MIMO_API_KEY`，未进入源码、测试、文档或健康响应。
- 本次结论只覆盖模型接入机制、协议传输、工具调用兼容与一次真实 Runtime 冒烟；不声明填单正确率、总耗时、成本或生产可用性收益。

相关文件 SHA-256：

- `src/shared/protocol.ts`: `5c679b61fffe51f06661e86e315fd42bc66d048d17ce4f7cb5d7f514adfe49f2`
- `src/server/agent.ts`: `823fe2d8f1856725df6bceec8bff31071ac3af5d79eb90e7d7c89589e10dd43c`
- `src/web/sdk-runtime/ExecutionSettings.ts`: `77256a9dbd18d478748f591a800cd770735da1bad9d49e7b083fe82f9db8cff9`
- `src/web/m1-harness/AgentPanel.tsx`: `93ab12919a276570657ce8705fbfad4cb814f03597c1fdf466f88741ef44b443`
- `dist/ai-page-runtime.iife.js`: `90eb5be1d628eae37e3db7f3b071ab28a79066ba307d980684c1735bbc56e0f8`

## 官方合同核对

- 模型清单确认 `mimo-v2.6-pro-ultraspeed`，官方定位为强实时生产场景，支持函数调用、结构化输出与 Deep Thinking。
- OpenAI 兼容端点为 `https://api.xiaomimimo.com/v1/chat/completions`。
- `thinking.type` 支持 `enabled|disabled`，默认开启。
- 思考模式下 `temperature`/`top_p` 会被强制为官方默认值，本接入不设置这两个字段。
- 官方提示：思考多轮工具调用需完整回传上一轮 assistant `reasoning_content`。当前普通 Agent 下一轮由服务端重新投影观察与结构化 `agentHistory`，不回放上一轮 assistant 工具消息，因此未新增 provider 专用消息链；若未来改为原生 assistant/tool 回放，必须另行实现和验证该字段保留。
- 文档说明 `tool_choice` 非 `auto` 会被后端移除并按 `auto` 行为处理。当前工程统一沿用“thinking 开启 auto、关闭强制绑定”的既有 DeepSeek 兼容策略，不新增 provider 分支。

## 工程验证

命令与结果：

- `npx tsc --noEmit`：通过，无类型错误。
- `npx vitest run tests/agent-model-provider.test.ts tests/protocol.test.ts tests/runtime-protocol.test.ts tests/collaboration-overlay.test.ts tests/agent-compact-action-space.test.ts tests/agent-decision-invoker.test.ts`：114 个相关断言用例通过，0 失败；真实模型组按环境变量跳过。
- 覆盖点：
  - HTTP/共享协议白名单接受 MiMo 并拒绝 `mimo-v2.6`。
  - Provider 使用独立 `MIMO_API_KEY`、规范化 `MIMO_BASE_URL`、enabled/disabled 映射，缺 key 明确失败。
  - Runtime 与 M1 下拉传输逐字使用 `mimo-v2.6-pro-ultraspeed`。
  - Agent 下一轮输入来自结构化观察/历史，不回放上一轮 assistant 工具消息。

## 真实 Provider 探针

原始 JSON 保存在本目录：

| 探针 | HTTP | 耗时 | finish | tool call | reasoning | tokens |
|---|---:|---:|---|---|---|---:|
| thinking enabled + 指定工具 | 200 | 20,401ms | `tool_calls` | 有 | 有 | 150 |
| thinking disabled + 指定工具 | 200 | 628ms | `tool_calls` | 有 | 无 | 131 |
| thinking enabled + auto | 200 | 13,277ms | `tool_calls` | 有 | 有 | 156 |
| enabled 工具调用后第二轮 | 200 | 1,571ms | `stop` | 无 | 有 | 217 |

第二轮探针按官方要求完整回传上一轮 assistant `reasoning_content`、tool call ID、工具名和参数，再追加 tool result，请求成功返回。该探针证明 provider 边界，不等于当前 Agent 已采用该消息链。

另用工程内 `ChatOpenAI + agentModelProvider` 做了 disabled 最小调用，返回 `OK`，usage 为 32 tokens。响应 metadata 中 `pd.compute_wait_ms=23152.07`、`recv_ms=5099.7`，说明该账号当时存在较高服务端排队/计算等待；不能把官方 UltraSpeed 标称理解为本环境实际时延。

## 真实结构化决策探针

命令：加载 `.env` 后执行 `RUN_REAL_LLM=1 PROMPT_EVAL_RUNS=1 PROMPT_EVAL_BASELINE=1 npx vitest run tests/agent-decision-invoker.test.ts -t 'mimo-v2.6-pro-ultraspeed satisfies prompt contract properties'`。

- 测试通过（baseline 模式不执行阈值断言）。
- 16 个提示合同场景中 10 个首次解析且属性通过；6 个失败项包括：同值 select、复杂结果判定 4 项、未授权 opaque action、提交文案可用性。
- 失败类型集中在复杂结果/授权边界，不是 HTTP 或函数调用不兼容。该单轮小样本显示 MiMo 对当前 AgentDecision 提示合同的遵循不稳定，完整业务采纳前需要多轮评测和对照。

## Runtime 冒烟

第一次外部服务配置错误：Playwright 以 `REAL_LLM_EXTERNAL=1` 连接日常 5173 服务，但日常 Vite 服务器把 `/dist/ai-page-runtime.iife.js` 编译成了开发模块，不等于磁盘 IIFE 产物，页面仍旧加载旧选项，导致选择 MiMo 超时。该失败是验证方式问题，已改用 Playwright 自起 web/server。

第二次真实 Runtime 冒烟：

- 命令：加载 `.env` 后执行 `RUN_REAL_LLM=1 REAL_LLM_MODEL=mimo-v2.6-pro-ultraspeed npx playwright test tests/e2e/real-llm-expense-flow.spec.ts --grep 'baseline expense'`。
- 页面快照确认下拉框已有并选中 `MiMo V2.6 Pro UltraSpeed`。
- 结果：业务失败。180 秒后页面仍为空标题、0 条费用明细，未提交。
- 独立判据：Playwright 直接读取 `__DEMO_ACCEPTANCE_STATE__`，未把执行器自报当成功。
- 本次 Playwright 自起 server 的 stdout 未捕获到该次 model trace，现有共享 `.logs/model-calls.jsonl` 与 `.logs/server.log` 也没有本次 MiMo trace，无法进一步区分模型决策循环、页面工具卡住或测试服务日志归属问题。该问题保持开放，不能标成通过。

## 结论

1. MiMo 已可作为 Agent/JEV 主模型选择，provider、密钥、thinking 映射和 UI 协议接入完成。
2. Provider 的 enabled/disabled、工具调用和第二轮 reasoning 回传边界均实测可用。
3. 单轮结构化提示合同存在 6/16 失败项；真实 baseline Runtime 任务也未能完成。机制接入完成，业务质量未通过，仍需与 DeepSeek/GLM 做固定输入多轮对照。
4. 在获得可追踪的 MiMo Runtime trace 前，不宣称速度或成本收益；UltraSpeed 实测单次请求存在明显服务端排队波动。
