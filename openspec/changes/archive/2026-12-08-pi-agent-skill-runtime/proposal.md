# Proposal

## Why

2026-12-08 真实每刻环境三段连续 trace（`8c3388da` → `65955612` → `1b17040a`，共 21 轮 LLM 调用、63.45s）暴露出两个核心产品短板：
1. **业务理解与预估能力缺失**：当前 `AgentCore` 的 `systemPrompt` 与推理循环刻意保持纯通用 DOM 执行器定位，缺少可插拔的业务知识与估算能力（例如差旅交通/住宿标准预估、常见单据填写规范、客户/项目映射等），导致模型在面对“预计消费金额”等需要业务常识的字段时只能填 `0` 或反复打断用户。
2. **底座扩展性受限**：当前 `AgentCore`（`src/server/agent.ts`）直接耦合 `@langchain/openai` 与超过 2,000 行的手写决策循环，接入外部 Skill、按需业务工具、MCP 或运行中用户转向（steer）成本较高。

引入 `@mariozechner/pi-agent-core` 与 `@mariozechner/pi-ai` 作为 `AgentCore` 的新运行时底座，并建立标准 **Markdown Skill 按需加载机制**，可以在不破坏通用 SDK 边界和 Prompt Cache 稳定前缀的前提下，让 Agent 具备按需外挂业务 Skill 与估算工具的能力。

## What Changes

- **运行时引擎迁移与原生多工具调用**：引入 `@mariozechner/pi-agent-core` 与 `@mariozechner/pi-ai`（`openai-completions` 统一适配现有 DeepSeek / GLM / MiMo / Qwen 模型配置），用 `Agent` 原生多轮状态机 + `transformContext` / `convertToLlm` 管线替换 `src/server/agent.ts` 中的手写 ReAct 循环与冗长的 `agent_decision` 单一包装（彻底移除无用的 `evaluationPreviousGoal` / `memory` / `nextGoal` 及大量空哨兵字段，将单轮动作输出从 ~420 tokens 压降至 ~30–80 tokens）。
- **GUI 工具与护城河资产封装为 Pi 原生 `AgentTool`**：注册 `execute_page_actions`、`inspect_scope`、`ask_user`、`wait_page`、`finish_task`、`load_skill` 六个精简原生工具，继续复用 `model-projection.ts`（活动区域投影）、`context-projector.ts`（Prompt Cache 稳定前缀与 `historyDigest`）、`action-batch-policy.ts`（安全批执行边界）、`SessionCoordinator`（暂停/接管/宿主授权）与 `ModelObserver`（Langfuse 观测）；不引入 `pi-coding-agent` 的本地文件/shell 工具。
- **新增 Skill 运行时能力（按需外挂业务知识与预估规则）**：
  - 服务端启动时扫描受信 `skills/` 目录下的 `SKILL.md` 元信息（`name` + `description`），仅将轻量目录摘要注入稳定系统前缀（保护 Prompt Cache，不把全量业务规则硬塞首屏）。
  - 注册 `load_skill` 工具，由 Agent 按当前任务/页面按需加载对应 Skill 正文；Skill 中产生的预估值/建议值须严格遵守 [R03](../../../../AGENTS.md#r03)（显式标注生成/估算来源与依据，未经用户确认不得冒充用户原始事实）。
  - 提供首个示范业务 Skill（`skills/travel-expense-estimation/SKILL.md`：差旅申请与预计消费金额估算指引），用于真实业务验证。
- **支持运行中转向（Steering）接缝**：通过 `pi-agent-core` 的 `steer()` 机制承接用户中途补充或修改任务（`task.resume` / `amendment`），避免整条推理上下文重置。

### Non-Goals（明确非目标）

- 不修改浏览器 SDK 机械观察/执行/读回协议（`src/shared/page-protocol.ts`、`src/shared/runtime-protocol.ts`、`src/web/sdk-runtime/*` 保持兼容，不向浏览器暴露密钥或 Skill 内容）。
- 不引入 `pi-coding-agent` 的 `bash` / `read` / `write` / `edit` 等宿主机本地工具，不赋予浏览器填单 Agent 宿主机文件或命令执行权限。
- 不在本变更中交付真实 Maycur Page Adapter（仍归属里程碑 M3）或实时语音 ASR（归属 M5）。
- 不将单测/确定性 E2E 通过等同于真实每刻业务提速或预估准确率验收通过；真实收益须以独立真实模型对照与 Langfuse 双轨对账为准。

## Capabilities

### New Capabilities
- `skill-runtime`: 定义服务端受信 Markdown Skill 的发现、轻量目录注入、按需加载（`load_skill`）、估算来源追溯边界及与通用 SDK 隔离的合同。

### Modified Capabilities
- `agent-execution`: 允许普通 Agent ReAct 运行时由可插拔的 `pi-agent-core` + `pi-ai` 循环驱动，并在保持现有结构化决策、投影预算、Prompt Cache 稳定前缀、批执行与宿主授权边界不变的前提下，支持按需调用 `load_skill` 与 `steer()` 运行中转向。

## Impact

- **依赖变更**：`package.json` 新增 `@mariozechner/pi-agent-core`、`@mariozechner/pi-ai`；完成迁移并回归通过后可评估移除 `@langchain/openai`、`@langchain/core`、`langchain`（分阶段清理，避免一次性大震荡）。
- **受影响代码**：
  - 新增：`src/server/pi-model-provider.ts`、`src/server/pi-agent-runner.ts`、`src/server/skill-registry.ts`、`skills/travel-expense-estimation/SKILL.md`
  - 修改：`src/server/agent.ts`（委托 `pi-agent-runner` 执行 Agent 模式，保留 `scripted` 与会话/授权/观测边界）、`src/server/model-observer.ts`（记录 `load_skill` 与 `pi-ai` usage/cache 指标）
- **路线图映射**：归属 [roadmap.md](../../../roadmap.md) 中「M2 后通用 Agent 稳定化与产品旅程 1/3（业务上下文、填写与估算）」，为 M3/M4 业务可用性提供可插拔 Skill 底座。
- **来源路径**：2026-12-08 真实每刻 trace（`8c3388da` / `65955612` / `1b17040a`）Langfuse 实收分析；`badlogic/pi-mono`（`@mariozechner/pi-agent-core@0.73.1`、`@mariozechner/pi-ai@0.73.1`）。
