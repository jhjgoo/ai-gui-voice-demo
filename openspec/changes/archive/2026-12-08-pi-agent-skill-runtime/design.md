# Design

## Context

详见 [proposal.md](proposal.md)。当前 `src/server/agent.ts` 直接耦合 `@langchain/openai` 与超过 2,000 行的手写 ReAct 循环；在 2026-12-08 彻底移除 JEV 与 JEV Gate 运行时后，主线已收敛为「普通 Agent（ReAct）+ 通用浏览器 SDK」。本次设计目标是：
1. 引入 `@mariozechner/pi-agent-core`（v0.73.1）与 `@mariozechner/pi-ai`（v0.73.1）替换底层模型调用与 Agent Loop；
2. 建立服务端只读 `skills/` 目录按需加载机制（`load_skill`），让 Agent 获得业务理解与预估能力；
3. 100% 保留现有 GUI 工程护城河（`model-projection.ts`、`context-projector.ts`、`action-batch-policy.ts`、`SessionCoordinator`、`WorkspaceJournal`、`ModelObserver`）和全部外部协议兼容。

## Goals / Non-Goals

**Goals:**
- 将 `AgentCore` 的普通 Agent 推理循环平滑迁移到 `@mariozechner/pi-agent-core` 的 `Agent` 状态机，通过 `transformContext` 复用现有 `projectContext` + 活动区域投影 + Prompt Cache 稳定前缀。
- 通过 `@mariozechner/pi-ai` 的 `Model<'openai-completions'>` 统一适配现有白名单模型（`deepseek-v4-pro`、`deepseek-v4-flash`、`glm-5.3-flashx`、`mimo-v2.6-pro-ultraspeed`、`qwen3.8-flash`），保持各自 `baseUrl`、`apiKey` 和 `thinking` 参数语义不变。
- 新增 `SkillRegistry` + `load_skill` 工具，支持从服务端 `skills/*/SKILL.md` 按需加载业务知识；首期落地 `skills/travel-expense-estimation/SKILL.md` 作为业务预估示范。
- 保留完整回滚能力（迁移期先并行验证通过后再清理 LangChain 依赖）。

**Non-Goals:**
- 不引入 `pi-coding-agent` 及其本地 `bash/read/write/edit` 工具。
- 不改变浏览器 SDK 协议（`runtime-protocol.ts`、`page-protocol.ts`、`iife-entry.ts`）。
- 不在本变更中做真实 Maycur Page Adapter（M3）或持久化数据库会话。

## Decisions

### 1. 使用 `@mariozechner/pi-agent-core` + `@mariozechner/pi-ai`，而非 `pi-coding-agent`
- **原因**：`pi-coding-agent` 面向本地代码库终端场景，内置文件系统与 shell 工具；我们的执行面是远端浏览器 WebSocket 网关。直接使用 `pi-agent-core`（仅含状态机循环、工具编排、`transformContext`/`convertToLlm`、`steer`/`followUp`）体量最小、攻击面可控，且完全 TypeScript 原生。
- **备选方案**：在现有 LangChain 循环上继续手写 Skill 加载器。缺点是 `src/server/agent.ts` 已经臃肿，后续接入更多 Skill、MCP、运行中 `steer()` 打断和多模型流式事件时维护成本会持续放大。

### 2. 复用现有投影与缓存管线作为 `transformContext`
- **架构流**：
  ```text
  AgentMessage[] (含历史轮次 + 已加载 Skill + 用户转向)
    → transformContext()  // 复用 projectContext() + historyDigest + 活动区域投影，确保稳定前缀在前、动态页面状态在后
    → convertToLlm()      // 映射为 @mariozechner/pi-ai Message[]
    → streamFn()          // 经 pi-ai 调用 openai-completions，并把 usage / cacheRead 记入 ModelObserver
  ```
- **状态所有权**：
  - `WorkspaceJournal` 继续作为宿主事实账本（动作、回执、用户修改、批次策略）；
  - `pi-agent-core` 的 `Agent` 实例持有单次运行期的消息队列与 steering 队列；
  - `SessionCoordinator` 继续拥有会话生命周期状态（`executing` / `waiting_user` / `paused` / `ready_for_submit` / `failed`）。

### 3. 原生多工具 `AgentTool` 架构（彻底淘汰 `agent_decision` 巨型包装与 `memory` 字段）
- **原因**：在 `candidate` 投影下，`evaluationPreviousGoal` / `memory` / `nextGoal` 根本不会被投射给下一轮模型，且大杂烩工具 `agent_decision` 迫使模型每轮输出大量空哨兵字段（单步输出 ~420 tokens，占总延迟 82% 中的大头）。切换到有状态 `pi-agent-core` 后，对话轨迹由 `Agent` 状态机原生维护，不再需要模型手写 `memory`。
- **工具清单**（6 个精简 `AgentTool`）：
  1. `execute_page_actions({ actions })`：接受 1–12 个精简动作对象（按类型仅含必需字段，如 `{ type: "click", target: "e134" }` 或 `{ type: "input", target: "e12", value: "杭州" }`），复用 `compileActionPlan` 安全批执行、陈旧目标校验与宿主授权拦截；
  2. `inspect_scope({ scopeIds })`：展开 `actionSpace.scopes` / `regions` 中的 `sID` / `rID`，只扩展当前观察投影；
  3. `ask_user({ questionId, question, options, allowFreeText, target? })`：强制 `options` 至少含 1 个具体推荐项（`recommended=true`），交由 Runtime 展示锚定问题并暂停等待用户回答；
  4. `wait_page({ reason? })`：等待异步加载/校验并重新观察页面；
  5. `finish_task({ kind: 'ready_for_submit' | 'waiting_user', message })`：显式结束当前轮次（必填项未完成时仍由宿主守卫拦截转为 `waiting_user`）；
  6. `load_skill({ name })`：只读返回 `SkillRegistry` 中对应 `SKILL.md` 正文，不产生页面副作用、受单轮调用上限保护。
- **上下文折叠与 Prompt Cache 保护**：
  - `SkillRegistry` 在启动时把已发现的 Skill 列表格式化为固定顺序的精简目录（`name: description`），拼在 `systemPrompt` 尾部（稳定前缀区）；
  - `transformContext` 保持历史轮次中的 `assistant toolCall` + 精简 `toolResult`（折叠旧轮次的大体积 `browserState` JSON，只保留动作执行结果与最新一轮的当前 `browserState`），既维持原生多轮记忆又保持 Prompt Cache 稳定前缀和低输入 token。

### 4. 模型提供商适配（`src/server/pi-model-provider.ts`）
- 将现有 `agentModelProvider(model, thinking)` 映射为 `@mariozechner/pi-ai` 的 `Model<'openai-completions'>` 与 provider 请求选项（透传 `thinking` / `reasoning_effort` / `enable_thinking`），并透传 `cacheRead` tokens 给 `ModelObserver`（映射为 Langfuse `input_cache_read`）。
- 单测中继续支持注入假 `streamFn` / mock model，不依赖真实网络。

### 5. 示范 Skill 设计（`skills/travel-expense-estimation/SKILL.md`）
- 仅存放于服务端 `skills/` 目录（业务样例不进入 `src/server/agent.ts` 通用提示词，不违反 `tests/agent.test.ts` 对 `systemPrompt` 禁用业务词的守卫）。
- 内容包含：常见差旅费用构成（交通/住宿/餐补按城市等级的参考区间）、触发条件、以及强制遵守 [R03](../../../../AGENTS.md#r03) 的输出规范（通过 `ask_user` 给出 1–3 个具体预估选项并注明依据，或仅在用户明确授权自动预估时直接填入并在终态摘要说明）。

## Risks / Trade-offs

- **[Risk] `@mariozechner/pi-ai` 对国内 OpenAI 兼容厂商私有参数（如 GLM `reasoning_effort`、Qwen `enable_thinking`、DeepSeek `thinking`）的透传差异** → Mitigation：在 `pi-model-provider.ts` 中通过自定义 `streamFn` 或 `compat` 选项显式校验并覆盖请求体参数，先用单测锁定各厂商 wire payload，再用真实模型冒烟验证。
- **[Risk] `agent_decision` 与 `load_skill` 并存时，模型可能先调 `load_skill` 导致多 1 轮 LLM 往返** → Mitigation：仅当任务确实涉及业务估算/专业规则时才提示调用 `load_skill`；普通简单表单无需加载 Skill，0 额外往返；且加载一次后正文留在上下文中，整单复用。
- **[Risk] 迁移过程破坏现有 151 项 `agent.test.ts` 回归** → Mitigation：第一阶段保留 `AgentCore` 对外接口与 `options.model` 兼容适配层，跑通全量 `npm run verify:contract` 后，再在独立清理步骤评估移除 `@langchain/*` 依赖。

## Migration Plan

1. **阶段 A（基础设施）**：安装 `@mariozechner/pi-agent-core` 与 `@mariozechner/pi-ai`；实现 `SkillRegistry`（`src/server/skill-registry.ts`）与 `pi-model-provider.ts` 并补齐单测。
2. **阶段 B（核心引擎替换）**：实现 `src/server/pi-agent-runner.ts` 接入 `transformContext` / `agent_decision` / `load_skill` / `steer()` / `ModelObserver`，在 `src/server/agent.ts` 切换普通 Agent 执行入口，确保全量确定性门禁 `npm run verify:contract` 全绿。
3. **阶段 C（业务 Skill 验证）**：添加 `skills/travel-expense-estimation/SKILL.md`，在真实每刻页面做新旧对照跑单与 Langfuse 双轨对账（记录耗时、Cache 命中率、预估选项质量与完整任务结果）。
4. **回滚策略**：阶段 B 若发现真实模型兼容性问题，可直接通过 `git revert` 切回原 `agent.ts` 循环，浏览器 SDK 与协议零影响。
