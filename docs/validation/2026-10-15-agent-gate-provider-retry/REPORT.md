# Agent+Gate provider 故障根因与修复验证

日期：2026-10-15。对应变更：`openspec/changes/agent-gate-primary-mode`。

本报告只处理用户最近一次 Gate 反复授权现象的 provider 韧性和观测问题，不改变 Gate 的安全合同：JEV 低置信或服务不可用时，仍由用户决定是否放行当前这一动作；普通 Agent ReAct、SDK 职责和 JEV 自治填单均未改为 Gate 的职责。

## 真实 trace 根因

目标 session：`4b54da5a-d2e1-4cd6-ae11-dbb732e54870`；任务：`91f0e3d9-c281-4412-9fbe-136e0ba3eefd`；模式为 `agent + gateEnabled=true`，主模型为 `deepseek-v4-flash`。

- 10:26:36–10:32:18 UTC 共 13 次 `jev_gate` 请求。
- 13 次请求全部在 provider 层失败，随后都记录 `jev.gate.verdict / JEV_UNAVAILABLE / verdict=authorize`。
- 每次页面动作在用户选择“确认执行一次”后成功派发；页面最后达到 `ready_for_submit`。没有证据表明 Gate 把这些动作误判为重复，也没有证据表明授权缓存失效。
- 反复确认的直接原因是：一次授权只绑定一个动作和一份页面证据；当 provider 每次都不可用时，每个新动作都会重新进入“服务不可用 → 交用户决定”的安全分支。

失败原始记录来自 `.logs/model-calls.jsonl`（502170–502237 行）。同一请求体脱敏复放到 Typesafe 时返回 HTTP 200；本机 `curl`/Node `fetch` 也能得到 200。因此该轮更符合瞬时 provider/网络出口抖动，而不是 Gate 题意或重复判断错误。服务进程上下文曾出现一次 HTTP 451 观察，不能与 503/网络抖动混为一类。

## 修复

1. `src/server/jev-client.ts`
   - 对 HTTP 408/429/500/502/503/504 和可重试网络错误只做一次有界重试，默认退避 100ms；博查 HTTP 429 退避 1s。
   - 451、401、403、422、413 不重试；451 归类为 `PROVIDER_CONFIGURATION`，避免继续伪装成普通不可用。
   - 保留安全的 HTTP 状态和结构化 provider code，禁止把响应正文、请求内容或密钥写入异常。
2. `src/server/agent.ts`
   - Gate provider 失败的本地/Langfuse 记录增加 `details.providerFailure`，包含 `reasonCode` 及安全的 HTTP 状态/结构化诊断；失败不再只显示笼统的 `JEV_REQUEST_FAILED`。
3. `tests/jev-client.test.ts`
   - 新增 503→成功的红绿回归，证明一次瞬时故障会重试且只发送两次。
   - 新增 HTTP 451 分类回归，证明地区/配置阻断可观测且不重试。

## 检查结果

源码身份：Git HEAD `45e81e49f541c5ede9d9dece43adc36d1bb48516`，工作区有历史未提交改动；本次相关文件当前为工作区文件：

- `src/server/jev-client.ts` SHA-256 `d232debdf3b8961151899887e93c6526776e03df0478d3cfdbcc4e3fbe47e954`
- `src/server/agent.ts` SHA-256 `e347e42bf368242633c5dfb2c90fcd360fbf45e8e4d0c0d2705c48aaa9837d25`
- `tests/jev-client.test.ts` SHA-256 `5bc94ccdb24c8cd997c77f8393b4b14d5d474b237f4e8bbbb6eb4703f2ef0eb7`

命令结果：

- `npx vitest run tests/jev-client.test.ts tests/jev-action-gate.test.ts tests/jev-agent.test.ts tests/agent.test.ts`：248 通过，1 失败。
- 唯一失败是既有 `tests/agent.test.ts` 的 DeepSeek thinking/tool_choice 断言：期望 `bindTools` 1 次、实际 2 次；该失败来自工作区已有 thinking/tool_choice 改动，不在本次 Gate provider 修复路径内，已单列，未从结果中删除。
- `npx tsc --noEmit`：通过。
- 日常服务已重启；`GET http://127.0.0.1:8000/health` 返回 `{"agentAvailable":true,"jevAvailable":true}`；`GET http://127.0.0.1:5173/runtime` 返回 HTTP 200。

## 仍开放的验收边界

- 本轮没有用同一 Langfuse 身份做远端逐节点 IO 对账，因此“远端已收到完整 providerFailure 字段”仍按 R09 保持开放；本地 JSONL 已包含该字段。
- 需要在当前重启后的服务上重新跑一次 Gate-on 真实任务，才能确认瞬时故障不再放大为连续授权。
- 如果重试后仍出现 HTTP 451，属于 provider 区域/出口配置问题；修复会把它明确显示为 `PROVIDER_CONFIGURATION`，但不会为了通畅而自动绕过 Gate。

## 复验：2026-10-15 11:15

用户再次看到“动作判断服务暂时不可用”。本地记录显示 session `a96561c1-2b41-4cc5-a75e-b4b6b8b19ce6` 的 `jev_gate` 失败为 `PROVIDER_CONFIGURATION`、HTTP 451，不是上一轮的瞬时 `PROVIDER_UNAVAILABLE`。当时同一机器用 `curl` 复放小请求得到 HTTP 200，但这只能证明另一进程的网络路径可达，不能证明服务进程已走代理；后续出口对照见下方更正。

已补充最小用户可见修复：当 Gate 捕获 `PROVIDER_CONFIGURATION` 时，确认框文案改为“JEV 服务访问被拒绝（配置或区域限制），需检查 Provider 配置或切换 JEV 模型”；普通瞬时故障仍显示原“暂时不可用”文案。相关测试 `tests/jev-action-gate.test.ts` 与类型检查通过。修复后文件 SHA-256：

- `src/server/jev-action-gate.ts`：`2c2a40167cc40d2438503be0771f7787e4948d74778446f15b9b3f9c31c1c5f1`
- `tests/jev-action-gate.test.ts`：`0a78acdab6f2a10eb3cafa2ebcfb15a6401e47adea5e887704a408bbb0d826ce`

服务已再次重启，`/health` 为 `{"agentAvailable":true,"jevAvailable":true}`，`/runtime` 为 HTTP 200。

## 复验：2026-10-15 阿里 decision-model-preview 死循环

用户同时复测原生 JEV 与阿里 JEV 后，session `a81f5e5f-db97-4394-aa01-6444f37e6351` 暴露了另一类问题：主模型连续三次提出同一个 `select`，但页面当前值已经等于拟写入值。Gate 的机械判断已经正确返回 `CURRENT_STATE_SATISFIES_ACTION`，却在 `gateExecution()` 的兜底分支被转换成 `rejected + ACTION_NOT_AVAILABLE`。因此 Agent 收到的是“失败/动作不可用”，没有收到“页面已满足、不要重复派发”的结果，随后重复提议并触发同一失败原因守卫，任务停在 waiting_user。

本次最小修复将该语义映射为 SDK 既有成功组合：

```text
status=succeeded, dispatch=not-sent, effect=satisfied
```

并返回“当前页面已满足该动作，未重复派发；请基于最新观察继续下一步”。它不调用 provider、不向 SDK 派发、不计入 recoverableFailures，也不更新 lastDispatched 状态。Agent 活动消息也不再把它称为“已派发”或计入新完成操作数。新增回归覆盖同一动作连续两次提议，确认不会触发重复失败停机。

验证：`npx vitest run tests/jev-common-gate.test.ts tests/jev-action-gate.test.ts` 通过（38）；`npx tsc --noEmit` 通过；`openspec validate agent-gate-primary-mode --strict --no-interactive` 通过。

本轮工作区文件 SHA-256：

- `src/server/agent.ts`：`7b2d3d4c8f522e4ed777b41481ece56a851ebf49936cd87052b340c739b3f70e`
- `tests/jev-common-gate.test.ts`：`56c2e1d96f189ba23a3a466397a05b4a158e7fa6e80134f3113b5f58e65f132d`

扩展相关回归 `npx vitest run tests/jev-common-gate.test.ts tests/jev-action-gate.test.ts tests/jev-client.test.ts tests/jev-agent.test.ts tests/agent.test.ts` 为 266 通过、1 个既有 DeepSeek thinking/tool_choice 断言失败（`tests/agent.test.ts:806` 期望一次绑定、实际两次）；类型检查和严格规格校验通过。完整 Agent+Gate 业务对照尚未执行；当时原生 JEV 的 451 与阿里链路的状态映射问题不能混算。451 的后续出口证据见下方更正。

已重新启动 Demo 后端；`GET http://127.0.0.1:8000/health` 返回 `{"agentAvailable":true,"jevAvailable":true}`，Web `/runtime` 为 HTTP 200。此健康检查只证明新进程与入口可达，不等于用户原案例已通过真实复验；本轮尚未核对远端 Langfuse 是否收到该修复后的调用。

## 出口更正与原生 JEV 代理接入

用户要求原生 JEV 走网络代理。当前 `.env` 已有 `HTTPS_PROXY`，但旧版 `createJevEvaluator()` 调用原生 `fetch` 未显式使用代理。对同一 `https://api.typesafe.ai/v1/systemone` 发送不带凭据的最小请求：直连 HTTP 451；经本机 HTTP 代理 `127.0.0.1:10808` 建立 CONNECT 后 HTTP 403（无凭据的预期响应）。这比此前“Typesafe 间歇性区域路由”的解释更具体：旧版产品路径没有证明经过代理，不能将 451 全归咎于服务商抖动。

本次仅在 Typesafe 原生模型且配置 `HTTPS_PROXY` 时，通过共享 `jev-client` 的 `undici.ProxyAgent` 发送请求；Gate、PLAN、Dispatch 均复用这一请求入口。博查和阿里不使用该 dispatcher。未配置代理时保留原直连路径；代理连接失败不回退直连，更不绕过 Gate。代理地址、密钥不写入浏览器或模型输入。

验证身份：`src/server/jev-client.ts` SHA-256 `0d02d42975ec28acb7e24d66cbecfea1edda2f57851af60e82be7871b8f567b2`，`tests/jev-client.test.ts` SHA-256 `dd61d9d7449889c6fe720005b21ce4c1d4b45776931b430f5189794d79689789`；`package.json` SHA-256 `f6f68318065f54f5b31dba4ed1260596487394b8060ff1b85df6af2aadc41426`，`package-lock.json` SHA-256 `31e03d491677a827655bb59d2273de0923b568c724e51a759ed61794810926a7`。

- 红测：旧实现配置 `HTTPS_PROXY` 后仍不向本地代理发 CONNECT；新实现观察到 `CONNECT api.typesafe.ai:443`，并有博查/阿里不使用专用代理的邻例。
- `npx vitest run tests/jev-client.test.ts tests/jev-action-gate.test.ts tests/jev-common-gate.test.ts tests/jev-agent.test.ts`：129 通过、0 失败；`npm run build`（含 TypeScript、两种 Vite 产物和 build-output 两项检查）通过；`openspec validate agent-gate-primary-mode --strict --no-interactive` 通过。
- `node --env-file-if-exists=.env --import tsx` 发起一次真实原生 JEV 最小 choice 请求，返回 `model=jev-1.13.0`、有效选项与非零 token 用量；不保存真实请求体或密钥。此探针证明同机当前配置下 provider 可用，不代表用户原业务表单已完成。
- Demo 后端已显式重启；`/health` 返回 `{"agentAvailable":true,"jevAvailable":true}`，`/runtime` HTTP 200。远端 Langfuse 逐节点实收及真实 Gate-on 完整表单仍待单独验证。

## 代理接入后两条真实 Gate 会话（2026-10-15 12:54–12:56 UTC）

来源：本地 `.logs/model-calls.jsonl` 的同请求两次运行，Git HEAD `45e81e49f541c5ede9d9dece43adc36d1bb48516` 加上述未提交工作区版本；主模型 `deepseek-v4-flash`、Gate 模型原生 `jev-1.13.0`。这里只使用本地 trace；远端 Langfuse 实收及页面独立结果尚未核对。

| 会话 | 本地直接证据 | 结论边界 |
| --- | --- | --- |
| `1d2eb38a-d6ae-4b03-b58e-8f7dd027c776` | 首次点击前 1 次 Gate 返回 `PROVIDER_INPUT_TOO_LARGE`，HTTP 422、`token_budget_exceeded`，计数 36,615 / 限制 32,768 token；随后 `JEV_UNAVAILABLE → authorize`，结果 `waiting_user`。输入 `currentEvidence` 有 120 项，某单项文本约 20,409 字符。 | 这是输入构造超限，不能算 provider 挂掉或 Gate 正常风控；用户未继续的失败尝试保留在分母。 |
| `6bdc8a1e-c740-43e2-81f1-760e18abe2f5` | 21 次主模型调用；12 次原生 Gate 均返回 `JEV_ACTION_ALLOWED`，无 provider failure 或人工授权；12 次动作派发的本地 readback 均为 `satisfied`；会话 `ready_for_submit`。Gate 输入合计 75,118 token、调用耗时合计 16,546ms，完整会话约 74 秒。首个 Gate 输入 120 项、34,848 字节；后续大多缩至约 9–12KB。 | 表明这条路径通畅；不证明 Gate 拦截收益、正确对象保存，也不代表用户请求的最终“提交”已发生。12 次全放行缺少反例来评估风险判断质量。 |

下一步先在同一 change 中修 Gate 的**决策相关证据投影**：当前 `currentGateEvidence()` 把目标与邻居后又拼进整页前 120 项，超长单项可单独撑爆预算。应保留目标、当前值、拟写入值、局部关联和显式宿主授权证据，再用首屏超长文本原例、正常邻例和风险反例验证；输入错误须与服务不可用分开观测。不要通过换阈值、截去唯一风险证据或要求用户替系统处理输入错误解决。

随后执行 `agent-gate-primary-mode` 的 2.1–2.4：冻结同任务同页面/主模型配置，分别跑 Gate-off/on，独立核对实际值、对象、保存/终点、授权、误拦/漏拦、总耗时和调用成本。此前不能将 Gate 设为默认推荐，也不扩大 JEV 自治填单；若 Gate 没有提高完整任务正确性或明显拖慢流程，按 design stop rule 保留显式开关，再推进 M3 的真实 Maycur Adapter Spike。
