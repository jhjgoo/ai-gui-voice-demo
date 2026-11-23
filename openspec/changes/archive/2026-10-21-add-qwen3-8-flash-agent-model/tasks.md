# Tasks

## 1. 协议与 provider 配置

- [x] 1.1 在 `src/shared/protocol.ts` 增加精确模型 ID `qwen3.8-flash`，同步协议白名单测试，验证新模型通过且未知/近似名称仍被拒绝；对应 Requirement: runtime-mode-isolation / Per run model thinking and capability privacy。验证：`npx vitest run tests/protocol.test.ts`。
- [x] 1.2 在 `src/server/agent.ts` 增加百炼 provider 分支，读取 `DASHSCOPE_API_KEY` 和可选 `DASHSCOPE_BASE_URL`，默认使用 `https://dashscope.aliyuncs.com/compatible-mode/v1`，将 `thinking` 映射为 `modelKwargs.enable_thinking`；用 provider 单测验证 true/false、URL 归一化、缺 key 明确失败，并确认 DeepSeek/GLM/MiMo 分支快照不变。验证：`npx vitest run tests/agent-model-provider.test.ts`、`npx tsc --noEmit`。
- [x] 1.3 在 `.env.example` 增加 `DASHSCOPE_BASE_URL` 占位和说明，向本地 `.env` 写入用户提供的 key；用密钥扫描和健康接口检查确认 key 不进入源码、测试、构建产物或响应。验证：源码/测试检索无 key 明文，`.env` 仅服务端读取。

## 2. 用户入口与模式隔离

- [x] 2.1 在 `src/web/sdk-runtime/ExecutionSettings.ts` 与 `src/web/m1-harness/AgentPanel.tsx` 增加 `qwen3.8-flash` 选项，验证 Runtime/M1 传输的模型值逐字一致，thinking、mode、gateEnabled、jevModel 仍是独立字段。验证：`npx vitest run tests/collaboration-overlay.test.ts tests/runtime-protocol.test.ts`。
- [x] 2.2 运行既有 Agent/JEV/Gate 模式隔离和协议回归，验证新增 Qwen 只改变 provider 选择，不引入 JEV PLAN/Dispatch、不修改普通 Agent prompt、不改变 Gate 开关语义；证据写入本 change 的验证记录。验证：96 个定向测试通过、`npx tsc --noEmit`、OpenSpec strict 校验通过。

## 3. 真实 provider 冒烟与观测

- [x] 3.1 用真实百炼 key 执行一次最小文本请求和一次单轮 `agent_decision` 工具调用，记录 provider、model、thinking 参数、finish reason、tool call 是否存在、耗时和 token；失败保留原始错误，不改写成其他 provider 成功。证据：[验证报告](../../../../docs/validation/2026-10-15-qwen38-agent-model/REPORT.md)。
- [x] 3.2 用同一调用身份核对本地 model observer 与 Langfuse 的 Qwen generation 输入、输出、model、用途和起止信息；若只完成本地记录，任务保持未完成。证据：同报告 Langfuse v2 API 实收。
- [x] 3.3 在真实冒烟通过后再执行一条受控 Runtime Agent 任务，不提交业务单据；独立读取页面最终值并记录完整失败分母。未通过时不得宣称 Qwen 可用于完整填单，也不得勾选完整业务验收。证据：同报告四次尝试与独立页面读回；完整报销业务未验。

