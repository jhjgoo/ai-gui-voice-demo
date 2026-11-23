# 百炼 Qwen3.8-Flash Agent 接入验证

日期：2026-10-15。变更：`openspec/changes/archive/2026-10-21-add-qwen3-8-flash-agent-model`。本报告只证明接入、观测和一条受控单字段 Runtime 任务；没有验证完整报销单准确率或速度收益。

## 版本和配置

- dirty 工作区，未覆盖其他变更。相关源码 SHA-256：`src/shared/protocol.ts` `f25b8814e40cbb1c57ff71c64410ca8be699a3f101d1be4cd428c300c9a63a2c`；`src/server/agent.ts` `c4b2d2256d22c34b39f145ac98a1559200d3a7ccc2f8582c1224588b10fb3ed4`；`src/server/model-observer.ts` `059efe6cca4d31ec31b77bfa5aa36110d80d4d7de65e1dd9ec7d603e240702ca`；`src/web/sdk-runtime/ExecutionSettings.ts` `7ee41e6b3bbc08a125cd4d0a01602dce6debf147c3243e844a80e73a5acfe5b2`；`tests/e2e/real-llm-expense-flow.spec.ts` `38ab145244f18f6e904689aac53062e9e213b4ce8dd1fd5da11a747cf65751d5`。
- Provider：百炼 OpenAI 兼容端点，模型 `qwen3.8-flash`，`thinking=false` 映射 `enable_thinking=false`。密钥仅在本地 `.env`，未写入本报告。
- 单测 96 项及类型检查曾在实现后通过；本报告下方还记录交付前的新一轮检查，不能拿旧运行替代。

## 真实 Provider 和 Langfuse

加载本地 `.env` 后，以当前 `ChatOpenAI(agentModelProvider('qwen3.8-flash', false))` 调用，`ModelObserver` 写入 `/tmp/qwen38-observer.jsonl`；合成请求内容无业务隐私。

| 同一 trace 内调用 | finish | 时长 | tokens（输入/输出/总计） | 工具 |
|---|---|---:|---:|---|
| 普通文本 | `stop` | 713 ms | 36/10/46 | 无，符合文本探针预期 |
| `bindTools` 单轮动作 | `tool_calls` | 1844 ms | 404/59/463 | `agent_decision` 一次 |

本地 trace ID `qwen38-smoke-4312a90d-8a0d-4177-b694-eb6a75856168`，对应 OTEL trace ID `b647a7fa3e57b070c19fd6c6592afc6d01ac2fe3fea1cb218c504b07b8bdce9d`。Langfuse v4 `events_only` 上旧 `/api/public/observations` 返回 404；改用 `/api/public/v2/observations?traceId=...&fields=core,basic,time,io,metadata,model,usage`，远端实收两个 `llm.agent` generation 和一个 root span。两个 generation 的 `model=qwen3.8-flash`、`purpose=agent`、`callIndex=1/2`、起止时间、tokens 与本地对应，input/output 均存在。旧接口 404 是查询 API 版本问题，不是写入缺失。

补充 wire 探针（用户反馈 Qwen 可能仍按 DeepSeek 的 `thinking` 对象发送）：拦截当前 `ChatOpenAI(agentModelProvider('qwen3.8-flash', false))` 实际 HTTP body，字段为 `"enable_thinking":false`，没有 `thinking` 对象；响应 `OK`，reasoning content 为 0。另有两次用户可见运行每步约 6–9 秒，output tokens 约 350–550，说明慢主要来自长提示/结构化动作输出而非思考链。用户反馈还暴露一个真实入口缺陷：Runtime SDK 的思考复选框默认为开。已修复为除不可关闭思考的 GLM 外默认关闭；切换到 GLM 自动开启，切换回 Qwen 自动关闭，用户手动选择 DeepSeek/MiMo/Qwen 后仍可修改。

## Runtime 受控任务和失败分母

命令：加载 `.env` 后，`DEMO_RUNTIME_AUTH=disabled RUN_REAL_LLM=1 REAL_LLM_MODEL=qwen3.8-flash npx playwright test tests/e2e/real-llm-expense-flow.spec.ts --grep 'Qwen3.8 Flash fills one Runtime field' --reporter=line`。Playwright 自起临时 Web 和 AgentCore 服务，未提交单据。

| 尝试 | 结果 | 独立证据 |
|---|---|---|
| #1、#2 | 未进入模型；等待 `task.offered` 超时 | WebSocket 仅收到 `connected`，诊断为 `HTTP Authentication failed; no valid credentials available`；真实运行配置的临时服务默认要求 bootstrap token，而 Demo 页面未提供。 |
| #3，Demo 免鉴权 | 单字段读回通过；测试在终态前结束 | `task.offered`、两次 `tool.request`；直接读取 `__DEMO_ACCEPTANCE_STATE__`：标题“测试标题”，0 条明细，`submitted=false`。这次不能算完整任务完成。 |
| #4，等待终态 | 通过，约 16.1 秒 | `task.status` 从 `executing` 到 `ready_for_submit`；独立页面读回标题“测试标题”、0 条明细、`submitted=false`。Runtime trace `80c9dd7a-ac28-4874-bbcb-95edeff16df9` 中有两次 Qwen `agent_decision` 调用，约 5.9 秒和 6.5 秒。 |
| #5，修正测试类型后按同条件复跑 | 通过，约 17.3 秒 | `executing` → `ready_for_submit`；页面再次读回标题“测试标题”、0 条明细、`submitted=false`。Runtime trace `d469bf05-a71d-4e36-8daa-09c28f7479bf` 中两次 Qwen 调用，约 7.3 秒和 5.6 秒。 |

Demo 免鉴权仅用于本机临时受控环境，不证明生产鉴权。单字段成功不证明复杂明细、弹框、风险 Gate、JEV 模式或完整业务填单稳定；这几项保持未验。

交付前检查：`npx vitest run tests/agent-model-provider.test.ts tests/protocol.test.ts tests/runtime-protocol.test.ts tests/collaboration-overlay.test.ts` 为 96/96；`npx tsc --noEmit` 无错误；`openspec validate add-qwen3-8-flash-agent-model --strict --no-interactive` 通过；`npm run build`（含 Web、IIFE 和 2 项 build-output 检查）通过。首次类型检查发现受控测试在联合状态上直接读 `details`，已改为属性收窄并重跑。用户反馈后新增 UI 默认值回归，`npx vitest run tests/collaboration-overlay.test.ts tests/agent-model-provider.test.ts` 为 45/45，`npx tsc --noEmit` 无错误。对 `src`、`tests`、本次 docs/change 和 `.env.example` 扫描，百炼密钥明文匹配为 0。日常 5173/8000 服务健康可访问，但本报告的业务实测使用 Playwright 自起的临时服务，不把它说成日常服务验收。
