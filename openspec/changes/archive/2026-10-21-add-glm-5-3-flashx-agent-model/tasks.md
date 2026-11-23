# Tasks

## 1. 契约与配置

- [x] 1.1 更新共享 Agent 模型白名单为 DeepSeek 两档与 `glm-5.3-flashx`，并在 HTTP/WebSocket 协议测试中验证未知模型拒绝、三种模型通过；依据 `runtime-mode-isolation` 的 Mode specific input boundary。
- [x] 1.2 更新 `.env.example` 增加 `ZHIPU_API_KEY` 与 `ZHIPU_BASE_URL` 占位，并把真实密钥写入本地 `.env`；验证源码和测试不包含密钥明文，健康接口不返回密钥。

## 2. 服务端 provider 分流

- [x] 2.1 在 `AgentCore.model()` 中为 `glm-5.3-flashx` 使用智谱 OpenAI 兼容端点、独立密钥和 enabled thinking，DeepSeek 分支保持不变；用可观察构造测试覆盖 GLM 分流、缺密钥明确失败、thinking 不携带 disabled，依据 Per run model thinking and capability privacy。
- [x] 2.2 保持 Agent/JEV/Gate 的模式与开关行为不变，运行既有 Agent 模式隔离与协议回归，确认新增模型不改变默认 DeepSeek 请求和 Gate 独立性。

## 3. 用户入口与验证

- [x] 3.1 在 Runtime ExecutionSettings、RuntimeClient 类型和 M1 Harness 中新增 `glm-5.3-flashx` 选项和高速模型标识，验证 UI 值逐字传输为 `model=glm-5.3-flashx`。
- [x] 3.2 执行类型检查与相关测试，记录命令与结果；任务勾选仅代表机制验证，不声明业务成功率、速度或成本收益。
- [x] 3.3 用真实智谱密钥做一次最小结构化决策或任务冒烟，记录 provider/model、请求形态、失败或成功证据及完整 trace 位置；业务完整填单对照保持未验证。

## 4. 推理程度调节（用户追加）

- [x] 4.1 实测确认 `thinking.type=disabled` 对 `glm-5.3-flashx` 不可用（provider code 1210），并确认 `reasoning_effort` 仅接受 `max|high|low`；结论写回 design，禁止再按 disabled 方向实现。
- [x] 4.2 `agentModelProvider` 的 GLM 分支固定追加 `reasoning_effort='low'`，thinking 仍为 enabled；测试断言该取值且 DeepSeek 分支请求形态不变。
- [x] 4.3 用真实智谱密钥跑同一批结构化决策冒烟，记录 `low` 相对未设置时的 completion/reasoning tokens 与失败项，更新验证报告；业务填单正确率与端到端时延仍未验证，保持开放。

## 5. 思考模式工具绑定兼容（真实运行暴露）

- [x] 5.1 实测确认 DeepSeek 在 thinking enabled 下拒绝强制 `tool_choice`（HTTP 400），而智谱 GLM 两种形态均可用；把边界写回 design，禁止把该 400 归因于 GLM 接入。
- [x] 5.2 `AgentDecisionInvoker` 的绑定形态改由调用方传入，沿用 JEV PLAN 既有规则 `thinking ? 'auto' : 强制指定工具`，默认参数保持强制 `agent_decision` 以不改变其他调用方；缺少正确工具调用仍判决策失败。测试须复现旧实现在 thinking+强制绑定下会失败、新实现通过，并覆盖 thinking 关闭仍强制绑定。
- [x] 5.3 用真实 DeepSeek 密钥跑一次开启思考的 Agent 结构化决策冒烟，确认不再出现 HTTP 400；记录 provider/model 与请求形态，不声明业务填单正确率。
