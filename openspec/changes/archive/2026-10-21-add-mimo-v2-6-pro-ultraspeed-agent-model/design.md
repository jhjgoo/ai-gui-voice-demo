# Design

## Context

当前 Agent provider 在 `src/server/agent.ts` 中按模型分流，DeepSeek 使用既有 OpenAI 兼容配置，GLM 使用独立智谱配置。共享 `agentModelSchema` 是 Runtime、WebSocket 和两个 UI 入口的共同边界。MiMo 官方 OpenAI 兼容端点为 `https://api.xiaomimimo.com/v1`，模型 ID 为 `mimo-v2.6-pro-ultraspeed`，支持函数调用、结构化输出和 `thinking.type=enabled|disabled`。

MiMo 文档要求：思考模式的多轮工具调用必须把上一轮 assistant 的 `reasoning_content` 完整传回；思考模式不支持自定义 `temperature`/`top_p`。当前普通 Agent 每轮由服务端投影用户消息、观察和结构化 `agentHistory`，不回放上一轮 assistant 工具消息，因此没有需要新增保存的 reasoning 字段。真实探针已验证 enabled/disabled 及工具调用均返回 200，enabled 的第二轮在回传 assistant 工具消息后可继续完成。

## Goals / Non-Goals

**Goals:**

- 让用户可以独立选择 MiMo Agent 模型，并且服务端密钥、端点和请求参数不污染其他模型。
- 保持 Agent 的既有结构化决策校验、普通 ReAct、JEV 和 Gate 边界。
- 在消息转换链路中保留 MiMo 思考响应的必要字段，使多轮工具调用可继续。
- 用固定测试和真实探针验证 provider 形态、协议传输与工具调用。

**Non-Goals:**

- 不修改 PLAN、Dispatch、Gate 或普通 Agent 的决策策略。
- 不新增 MiMo 专用 SDK、依赖、重试器或模型自动降级。
- 不把 MiMo 的速度、成本或业务正确率写成已证明收益。

## Decisions

1. **复用 `ChatOpenAI` 的 `configuration.baseURL`。** MiMo 是 OpenAI 兼容服务，使用现有 LangChain 客户端即可；不使用顶层 `baseURL`，避免客户端忽略该字段。`MIMO_BASE_URL` 去尾斜杠，默认使用官方实时推理地址。
2. **按模型分支读取 `MIMO_API_KEY`。** 缺少密钥时本次运行明确失败，不回退到 `OPENAI_API_KEY`、`ZHIPU_API_KEY` 或 JEV provider。这样可对照和回滚，不改变既有模型。
3. **thinking 只传官方字段。** `agentModelProvider` 对 MiMo 返回 `modelKwargs: { thinking: { type: thinking ? 'enabled' : 'disabled' } }`，不追加 GLM 的 `reasoning_effort`。MiMo 思考模式下不主动设置 temperature/top_p。
4. **不新增 reasoning_content 消息链。** Agent 的既有多轮状态以 `agentHistory`/journal 的结构化事实进入下一轮用户消息，不回放 assistant 工具消息；这天然避开 MiMo 要求。若未来改为原生 OpenAI tool 消息循环，必须在那个变更中引入 reasoning 保留，不能在本变更预先实现。
5. **工具绑定沿用既有兼容策略，但 MiMo 在 thinking disabled 的真实 repair 后也不稳定返回 tool_calls。** Agent thinking 开启时继续由调用方选择 `tool_choice='auto'`，关闭时保持强制 `agent_decision`；MiMo 探针允许两种请求，但真实 repair 会把指定工具退化为普通文本；非 thinking 首次请求保持指定工具；仅 missing_tool_call 后的 repair 使用已绑定的 auto ChatOpenAI 实例，其他 provider/mock 保持同一 bound model，invoker 的 agent_decision 硬边界不变。
6. **先机制、后业务。** 单元测试只证明配置和消息保留；真实探针记录 HTTP、finish reason、工具调用和第二轮 continuation。完整填单正确率与时延必须另做自然语言端到端对照。

## Risks / Trade-offs

- [Risk] 未来改成原生 assistant/tool 消息回放时遗漏 MiMo reasoning 字段 → Mitigation：本变更把官方边界写入设计；未来消息循环变更必须新增对应回归。
- [Risk] UltraSpeed 是定制服务，账号可能返回 429/402/地区或额度错误 → Mitigation：保留明确 provider 错误和本地证据，不自动切换模型。
- [Risk] thinking enabled 延迟高于 disabled → Mitigation：UI 保留开关，报告分开记录两种请求形态；不以单次探针推断业务收益。

## Migration Plan

1. 更新 OpenSpec 合同、协议白名单和服务端 provider。
2. 写入本地 `.env` 的 `MIMO_API_KEY`，用默认端点做文本和双轮工具探针。
3. 通过类型检查、目标测试和真实探针后重启 5173/8000 服务。
4. 用户可在 Runtime 下拉框选择 MiMo；异常时切回原模型即可，无数据迁移。

## Open Questions

无。

## 2026-10-15 Runtime failure follow-up

真实 session `e857db3e-be69-4fb9-a6e2-09cd77c7edbb` 首次响应含 agent_decision，但两个 options 未输出 recommended；wire 必填而 domain 可选造成拒绝。第二次 repair 仍绑定工具，但 MiMo 返回纯文本 JSON，故 missing_tool_call。不得将其称为工具绑定丢失，也不将普通文本伪装为工具调用。

最小修复：共享 decisionOptionWireSchema.recommended 缺省为 false，仅表示不突出推荐，不补业务事实；显式 true/false 保留，null/字符串仍拒绝。repair 已要求绑定工具，不凭一次失败堆提示词；先冻结两次真实输出，验证第一响应可直接通过、第二响应仍明确拒绝，必要时单独调查真实 repair。

观测核实：Langfuse v4 observations API 已收到原 trace 的两条 generation 和 root，均含输入输出和失败，不存在本次 MiMo 专属漏报。旧 traces API 在 events_only 部署返回404不可用，不代表 trace 不存在。补 generation metadata 的 localTraceId/callIndex，以本地身份反查远端；不新增重试器或更改上报超时。原报告保留勘误，前次自动测试是否启动缺乏证据，不能定性为业务失败原因。

验证路径：冻结真实输出→共享 invoker 回归→provider 隔离检查→实际 Runtime 启动/问答续行/最终页面值→同 session 的 Langfuse v4 实收核对。Gate、JEV Dispatch、provider 思考及 tool_choice 策略保持。测试需记录 WS 任务启动/终止/问答，不再仅等待180秒页面结果；未填必填信息不能当作模型失效。
