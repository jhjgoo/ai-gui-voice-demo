# GLM-5.3-FlashX Agent 模型接入验证（机制层）

日期：2026-10-14。变更：`openspec/changes/archive/2026-10-21-add-glm-5-3-flashx-agent-model`。本记录只覆盖机制接入与真实 provider 结构化决策冒烟，不声明业务填单成功率、速度或成本收益。

## 配置与版本

- 工作区：dirty 工作区；相关实现文件 `src/shared/protocol.ts`、`src/shared/runtime-protocol.ts`、`src/server/agent.ts`、`src/web/sdk-runtime/ExecutionSettings.ts`、`src/web/sdk-runtime/RuntimeClient.ts`、`src/web/m1-harness/AgentPanel.tsx`、`.env.example`、本地 `.env`。
- provider：智谱 OpenAI 兼容端点，默认 `https://open.bigmodel.cn/api/paas/v4`（可由 `ZHIPU_BASE_URL` 覆盖）；密钥仅存本地 `.env` 的 `ZHIPU_API_KEY`，源码/测试/日志不含明文。
- 模型：`glm-5.3-flashx`；thinking 固定 `enabled`（官方文档说明不支持关闭）；本次新增 `reasoning_effort=low`。
- 命令：`set -a; . ./.env; set +a; RUN_REAL_LLM=1 PROMPT_EVAL_RUNS=1 PROMPT_EVAL_BASELINE=1 npx vitest run tests/agent-decision-invoker.test.ts -t 'glm-5.3-flashx satisfies prompt contract properties'`。

## 结果

- 真实冒烟退出码 0；16 个提示词合同场景全部 `finalParsed=true`。
- gating 场景 14/14 属性通过；非 gating 的 2 个场景（rejected/stale 读回）未通过属性断言，baseline 模式只记录不判定，作为 GLM 语义质量待观察项保留。
- 原始 stdout 见 [glm-smoke-stdout.log](glm-smoke-stdout.log)，其中 `promptContractEvaluation` JSON 含逐场景 firstPass/finalParsed/propertyPassed/kind/targets。
- 机制单测：`tests/agent-model-provider.test.ts`、`tests/protocol.test.ts`、`tests/runtime-protocol.test.ts`、`tests/collaboration-overlay.test.ts` 共 94 项通过；`npx tsc --noEmit` 无错误。

## thinking 与 reasoning_effort 实测

- `thinking.type=disabled`：`glm-5.3-flashx` 返回 provider code `1210`，消息为“该模型始终思考，不支持关闭思考；请使用 low、high 或 max”。
- `reasoning_effort=minimal|none`：同样返回 code `1210`；`low|high|max` 可用。
- 同一探针请求下，未传 `reasoning_effort` 的 reasoning tokens 为 214，`high` 为 39，`low` 为 8；这证明 `low` 能降低推理开销，但不代表业务准确率或端到端时延已经达标。
- 真实结构化决策冒烟（`low`）退出码 0，1 个筛选场景通过；完整提示词合同结果仍以本报告上一节的 16 场景记录为准。

## 过程中发现并修复的接入缺陷

- `ChatOpenAI` 不接受顶层 `baseURL` 字段，曾导致智谱密钥被发往环境变量中的 DeepSeek 端点并返回 401；已改为 `configuration.baseURL` 并去除尾斜杠。curl 直连与 raw OpenAI SDK 均验证过端点本身可用。

## 未验证与出口

- 未执行完整页面填单任务、未与 DeepSeek 做同任务对照、未统计真实耗时与费用；这些属于业务验收，需后续按 acceptance-evidence 单独取证。
- GLM 在 rejected/stale 读回场景的语义表现需更多样本后再判断，不作为本次机制验收结论。
- `reasoning_effort=low` 只是本轮高速取向的实验配置，若真实填单出现错误率回归，需要回到 `high` 或 `max` 重新对照。

## 真实运行暴露的既有缺陷：思考模式与强制 tool_choice

用户真实运行报 `400 Thinking mode does not support this tool_choice`，报错来自 DeepSeek 侧，与本变更新增的 GLM 分支无关：`AgentDecisionInvoker` 自 HEAD 起硬编码 `tool_choice: 'agent_decision'`，而 DeepSeek 在思考模式下不接受强制指定工具。JEV PLAN 与评测脚本早已按 `thinking ? 'auto' : 强制绑定` 处理，主 Agent 路径是漏掉的第三个调用方。

真实 provider 探针（走生产 `AgentDecisionInvoker`，非裸 curl）：

- `deepseek-v4-flash` 强制绑定 → HTTP 400；`auto` → 成功返回 1 个动作决策。
- `deepseek-v4-pro` 强制绑定 → HTTP 400；`auto` → 成功返回 1 个动作决策。
- `glm-5.3-flashx`：两种绑定都拿到工具调用，未出现 400；其中强制绑定单样本因漏填 `options`/`allowFreeText` 判 `wire_schema` 失败，属样本级观察，不作为能力结论。
- 原始输出：[thinking-tool-choice-probe.log](thinking-tool-choice-probe.log)、[glm-tool-choice-probe.log](glm-tool-choice-probe.log)。

修复与验证：绑定形态改为调用方入参，默认仍为强制 `agent_decision`（其他调用方行为不变），Agent 主路径按 `thinking ? 'auto' : 'agent_decision'` 传入。回归测试先红后绿——旧实现报 `expected { tool_choice: 'agent_decision' } to match object { tool_choice: 'auto' }`，新实现通过；同时保留“思考模式下无工具调用仍判 `missing_tool_call`”的断言，确认放宽绑定不会放行无工具响应。`npm test` 1440 passed / 6 skipped，`npx tsc --noEmit` 无错误。

仍未验证：完整页面填单任务的实际成功率与时延；本次只证明请求形态不再被 provider 拒绝。
