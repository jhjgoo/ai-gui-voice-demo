# `pi-agent-skill-runtime` 真实模型与真实每刻页面验收报告（2026-12-08）

## 1. 验收范围与交付身份（R11）

- **目标变更**：`openspec/changes/pi-agent-skill-runtime`
- **主线演进提交**：
  - `f311320`：迁移真实模型 `AgentCore` 运行时至 `@mariozechner/pi-agent-core@0.73.1` + `@mariozechner/pi-ai@0.73.1`，新增 `SkillRegistry` 与 `skills/travel-expense-estimation/SKILL.md`
  - `4b34bee`：多城单程行程拆分规则与「信息确认」卡片精简
  - `cbeb44c`：修复批执行 `results[].observation` 原始 DOM 泄漏（峰值输入 186K → 17K）、`loadedSkillNames` 跨段保留、Langfuse `tool.*` span 与 `usage_details` 缓存口径修正
  - `e381691`：`messages[0]`/`messages[1]` 分离保活 Prompt Cache 前缀、`waiting_user` 交互优化
  - `e9022ce` / `aa9c375` / `d93ecac`：协作面板排版、快捷键、信息确认去重与紧贴协作台定位
- **真实模型与环境**：
  - 模型：`deepseek-v4-flash`（非思考模式）
  - 入口：浏览器同页注入 `dist/ai-page-runtime.iife.js` + 本地 `AgentCore`（`http://127.0.0.1:8000`，`DEMO_RUNTIME_AUTH=disabled`）
  - 业务页面：真实每刻（Maycur）Web 差旅申请页面
  - 远端观测：Langfuse v4（`events_only` 模式，通过 `/api/public/v2/observations?traceId=...` 核对）

## 2. 真实每刻完整任务实测记录（Task 5.1）

### 2.1 迭代修复前发现并解决的真实问题（保留完整尝试记录，R10）

1. **首轮实测（`456c4061` / `4c6c7bf8` / `35da9bdb`）**：
   - 发现多城行程按往返填报导致漏掉“北京→杭州”回程段；确认框信息密度过高且非首选项默认折叠。
   - 处置：在 `skills/travel-expense-estimation/SKILL.md` 补充多城单程规则，并在 `AnchoredUserQuestionPrompt` 放开 ≤3 选项直接展开（`4b34bee`）。
2. **次轮实测（`292c4e9e` / `76cf0892` / `8af13b9f`）**：
   - 发现批执行 `results[].observation` 泄漏导致单次输入飙升至 186K tokens；`resumeRuntimeTask` 未持久化 `loadedSkillNames` 导致重复加载 Skill；Langfuse 缺少 `tool.*` 独立观测节点且 `usage_details` 重复统计缓存。
   - 处置：在 `cbeb44c` 与 `e381691` 修复上述全部根因。

### 2.2 修复后通过的两条真实每刻完整差旅任务

#### 任务 A：多城单程差旅申请（杭州→上海→北京→杭州，含缺失费用预估确认与提交）
- **Trace 链路（4 段）**：
  - `dda2f060355c119546395348634d593406d0099aec4694f9f8617c8c79ecbdea`
  - `efafc00284dfb9f4ccce74803971c5d64ad9ec6c55442bb1c3d80c7ad7e9b0d9`
  - `040aee83f881905b9e398b49ee1720b5f9aec1d0996501d274cd060fed221dfa`
  - `4f2d37e684c83a04009803060e48213b036ff1af29b7fbd20f19682398f65882`
- **独立页面终态 Oracle**：真实每刻系统成功生成并提交差旅申请单 `MK26120015`，总金额 ¥4,590.00，3 段单程行程（杭州→上海、上海→北京、北京→杭州）与拜访客户信息完整正确。
- **关键观测指标**：
  - `load_skill("travel-expense-estimation")` 全程仅调用 1 次（跨恢复段不再重复加载）；
  - 0 次盲按 `Arrow*` 方向键操作日期/城市选择器；
  - 单次最大输入压在 **17.7K tokens** 以内（较泄漏前 186K 下降 >90%）。

#### 任务 B：单程出差申请（上海客户拜访，缺失预计消费金额触发 `load_skill` + `ask_user` 确认）
- **Trace 链路（2 段）**：
  - 段 1：`ca994973663d69c183359df8f4ef17aff8630dabf770653ca1a19ef22a563334`
  - 段 2：`ec38697f5d97eacfaa493c070ab987c79af1f71150880b7ac3553bef44ceabe7`
- **Langfuse v4 远端观测统计**：

| Trace 段 | 终态 | 总耗时 | LLM 调用 | Tool 调用 | 未命中输入 / 缓存命中 / 输出（tokens） | 单次最大总输入 | 缓存命中率 | 异常/重试 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `ca994973` | `waiting_user`（`estimate_confirm`） | 39.4s | 21 | 22 | 127,726 / 85,376 / 1,741 | 12,950 | 40% | 0 |
| `ec38697f` | `ready_for_submit` | 9.8s | 6 | 6 | 35,271 / 17,536 / 686 | 10,638 | 33% | 0 |
| **合计** | **完整填单待提交** | **49.2s** | **27** | **28** | **162,997 / 102,912 / 2,427** | **12,950** | **39%** | **0** |

- **关键验证结论**：
  - 首轮按需调用 `tool.load_skill("travel-expense-estimation")` 并基于规则给出带依据的 `ask_user` 预估选项；
  - 用户确认后进入段 2，填入 ¥1,440 及剩余字段，9.8s 内 cleanly 到达 `finish_task(kind="ready_for_submit")`。

## 3. 双轨对账与开放边界（R10、R16）

- **双轨对账范围**：
  - Langfuse v4 远端 observations 完整记录了 `agent` 根跨度、`llm.agent` 生成跨度（含 `input` / `input_cache_read` / `output`）、`tool.*` 工具跨度及 `skill.loaded` 事件。
  - 本地 `npm run dev` 日志（任务 B 对应 `sessionId: 8c0cd6ce-0509-4782-a40e-2ffde76ac8a7`）确认同时段所有 `tool.dispatched` / `tool.result` 均 `succeeded`，与远端 0 失败一致；本地运行日志默认不落盘单次 token 明细与美元成本，因此 token 用量以 Langfuse 远端为准，实际账单费用未接入 provider 计费接口（标记为未采集）。
- **未覆盖边界**：
  - 上述实测均在真实每刻 Web 桌面端完成，**不替代** M3 真实 App/H5 Adapter 验收、M4 人工耗时下降 ≥30% 对比基准或生产鉴权/多租户验收。

## 4. `@langchain/*` 依赖评估结论（Task 5.2）

经全仓检索，`package.json` 中的 `langchain`、`@langchain/core`、`@langchain/openai` 已不再被真实模型主路径调用（真实模型 100% 经 `src/server/pi-agent-runner.ts` + `src/server/pi-model-provider.ts` 执行），但仍被 `src/server/agent.ts` 的 `options.model` 测试注入兼容层及 12 组确定性单测/E2E（含 `tests/agent.test.ts` 151 项回归与 `tests/e2e/agent-decision-stability.spec.ts`、`anchored-user-question.spec.ts`、`runtime-multi-page.spec.ts`）引用。

**裁决**：本轮保留 `@langchain/*` 仅作为确定性测试注入兼容依赖，不在本次收口中强行删除以免破坏 151+ 既有回归覆盖；后续可在单独的测试底座清理变更中将 `FakeToolCallingModel` 迁移至 `pi-ai` mock stream 后统一移除。
