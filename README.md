# AI + GUI Voice Demo

> 当前工作从 [OpenSpec 项目入口](openspec/README.md) 开始。架构与来源裁决见 [project-context](openspec/project-context.md)，未交付能力和恢复条件见 [roadmap](openspec/roadmap.md)，覆盖与证据见 [TCO](testing/TCO.md)。[九月基线](docs/superpowers/CURRENT-BASELINE-2026-09.md) 是历史快照，不决定当前研发优先级。

> README 说明使用方式，不重复维护任务进度或固定测试数量。历史验收只证明报告绑定的版本和范围；当前工作区结果须由实际验证取得。

这是一个独立的 TypeScript 技术验证项目，用来验证 AgentCore 可在用户授权后，通过同页 SDK 感知并操作费用报销表单。表单始终属于宿主页面；最终提交、审批、付款、发送和删除等不可逆操作必须经用户确认，最终动作保留在原生页面完成。

## 三个入口

| 入口 | 用途 | 架构 |
| --- | --- | --- |
| `/` | 纯宿主页。只渲染 `ExpenseForm`，不导入 SDK、不创建 iframe 或工具桥。 | 零侵入基线；正式接入时由外部脚本加载同一个 `ai-page-runtime.iife.js`。 |
| `/runtime` | 模拟已点击书签的 M2b 本地 Demo 验收页。 | 渲染同一 `ExpenseForm` 后，动态加载构建出的 IIFE；SDK 在同一 `document` 的 Shadow DOM 中呈现收起的悬浮启动器，点击后展开协作浮框。 |
| `/harness` | M1 回归验证页。 | `AgentCore → SSE/HTTP → iframe → postMessage → PageRuntime → 宿主表单`。此链路不构成正式接入方式。 |

`/harness` 中的「脚本验证 / Agent 推理」、模型和思考开关是 M1 Harness 的调试能力。M2 Runtime 的浮框为一次任务选择两种严格互斥的输入：`scripted` 必须由用户粘贴完整的 `FormSession JSON`；`agent` 必须由用户填写自然语言任务描述，并选择模型和思考开关。SDK 不带 LLM，也不需要宿主业务回调。

运行边界保持严格：SDK IIFE 只观察 DOM、执行通用原子动作并显示协作浮框；Agent 模式只接收 `taskInput`，不接收 `FormSession`、业务 `fieldCode` 或平台名称；脚本模式的 `FormSession` 仅在服务端 Demo Maycur Adapter 解析与执行。`runtime-scenario` URL 参数不是 Runtime 功能。

## 本地运行

需要 Node.js 20+：

```bash
npm install
```

### 本地 Demo 免鉴权

`/runtime` 的本地验收需要先构建 IIFE；未构建的 Vite 开发服务器不会提供这份 Runtime：

```bash
npm run build
```

然后在一个终端以显式 Demo 开关启动 AgentCore：

```bash
export MAYCUR_ALLOWED_ORIGIN='http://127.0.0.1:5173'
export DEMO_RUNTIME_AUTH='disabled'
npm run dev:server
```

在另一终端启动 Web：

```bash
npm run dev:web
```

打开 `http://127.0.0.1:5173/runtime`，即可验收动态 IIFE 注入后的 M2b 协作流程。`DEMO_RUNTIME_AUTH=disabled` 只允许本机 Demo 使用：它仍校验 `MAYCUR_ALLOWED_ORIGIN`，但不校验 Runtime 的 Token。删除该变量后会恢复必须携带 Token 的默认校验：

```bash
unset DEMO_RUNTIME_AUTH
export MAYCUR_ALLOWED_ORIGIN='http://127.0.0.1:5173'
export MAYCUR_RUNTIME_BOOTSTRAP_TOKEN='replace-with-a-page-scoped-token-at-least-32-bytes'
npm run dev:server
```

### 任意网页书签验收（仅本机 Demo）

若要在任意网页上点击本地书签进行验收，必须同时显式开启两个开关：

```bash
export DEMO_RUNTIME_AUTH='disabled'
export DEMO_ALLOW_ANY_ORIGIN='1'
npm run dev:server
```

此时 Runtime WebSocket 接受任意页面来源，Demo 脚本接口返回 `Access-Control-Allow-Origin: *`。这只为本机演示提供便利：外部页面将能够尝试连接你的本地 AgentCore，绝不能用于生产环境。省略任一开关都会继续只允许 `MAYCUR_ALLOWED_ORIGIN`；省略 `DEMO_RUNTIME_AUTH` 时也继续要求有效的 Runtime Token。

当前默认校验器只将 Runtime Token 与长度至少为 32 字节的 `MAYCUR_RUNTIME_BOOTSTRAP_TOKEN` 比较；它不验证用户、页面范围或过期时间。生产接入必须通过 `AgentServerOptions.validateBootstrapToken` 提供对应的鉴权集成。不要使用下例中的占位值，也不要把 Token 写入日志、静态前端配置/源码或持久化存储；鉴权完成后将短期 Token 仅在内存中即时传给 `init()` 是允许的。

## M2 Runtime 接入

先构建 IIFE：

```bash
npm run build
```

正式页面加载和动态注入必须复用同一个 `ai-page-runtime.iife.js`，唯一差别仅是脚本与短期 Token 的发放方式。

### 本地 Demo 书签

仅当 AgentCore 以 `DEMO_RUNTIME_AUTH=disabled` 显式启动在 `127.0.0.1:8000`、Web 在 `127.0.0.1:5173` 启动时，将下列整行保存为浏览器书签的 URL。书签页面与 `MAYCUR_ALLOWED_ORIGIN` 不同时，还需同时设置 `DEMO_ALLOW_ANY_ORIGIN=1`（仅本机 Demo）。它动态加载同一份 IIFE，不传 Token；书签点击后的默认状态只是收起的 AI 悬浮启动器，点击启动器才展开协作浮框。

```js
javascript:(()=>{const start=()=>window.MaycurAiPageRuntime.init({gatewayUrl:'ws://127.0.0.1:8000/runtime'});if(window.MaycurAiPageRuntime){start();return}const s=document.createElement('script');s.src='http://127.0.0.1:5173/dist/ai-page-runtime.iife.js?t='+Date.now();s.onload=start;s.onerror=()=>alert('AI Runtime 加载失败');document.head.append(s)})()
```

### 页面 Debug 日志

`init()` 可选传入 `logLevel`，日志只输出到书签所在页面的浏览器 DevTools Console：

- `silent`（默认）：不输出 SDK 诊断日志。
- `error`：仅输出连接、协议、观察或动作失败。
- `debug`：输出页面观察、AgentCore 指令、DOM 定位证据、动作结果和 WebSocket 消息阶段。

真实页面排障时可使用下面的 Debug 书签。日志保留事件、技术状态和句柄，页面内容、输入值与原始 HTML 经过日志边界脱敏；诊断日志不作为业务完成证据。

```js
javascript:(()=>{const start=()=>window.MaycurAiPageRuntime.init({gatewayUrl:'ws://127.0.0.1:8000/runtime',logLevel:'debug'});if(window.MaycurAiPageRuntime){start();return}const s=document.createElement('script');s.src='http://127.0.0.1:5173/dist/ai-page-runtime.iife.js?t='+Date.now();s.onload=start;s.onerror=()=>alert('AI Runtime 加载失败');document.head.append(s)})()
```

在 Console 中按 `[MaycurAiRuntime]` 过滤即可看到相关记录。`bootstrapToken` 和完整的 WebSocket query 不会进入日志。

### 正式脚本

```html
<script src="https://static.example.com/ai-page-runtime.iife.js"></script>
<script type="module">
  const bootstrapToken = await fetch('/runtime/bootstrap-token', { credentials: 'include' })
    .then((response) => response.json())
    .then(({ token }) => token)
  window.MaycurAiPageRuntime.init({
    gatewayUrl: 'wss://agent.example.com/runtime',
    bootstrapToken
  })
</script>
```

### 动态脚本（书签/扩展入口，正式环境）

```js
const bootstrapToken = await fetch('/runtime/bootstrap-token', { credentials: 'include' })
  .then((response) => response.json())
  .then(({ token }) => token)
const script = document.createElement('script')
script.src = 'https://static.example.com/ai-page-runtime.iife.js'
script.onload = () => window.MaycurAiPageRuntime.init({
  gatewayUrl: 'wss://agent.example.com/runtime',
  bootstrapToken
})
document.body.append(script)
```

`/runtime` 已自动用完全相同的 IIFE 做动态注入；仅在显式本地 `DEMO_RUNTIME_AUTH=disabled` 开关下，它可以只传 `gatewayUrl` 而不传 `bootstrapToken`。正式书签或扩展入口必须在用户、页面来源和有效期校验完成后即时换取短期 Token，并仅在内存中传给 `init()`；不得写进静态配置、源码或存储。当前 RuntimeClient 会将该值带到 WebSocket URL query，因此网关、代理和观测日志必须脱敏 `token` query 参数。两种动态注入路径都不创建 iframe，也不要求宿主提供工具桥。

SDK 默认只显示收起的悬浮启动器；用户点击它填写当前模式所需输入并开始执行后才建立 WebSocket。`scripted` 只接受 `FormSession JSON`；`agent` 只接受任务描述、模型和思考开关。`task.offered` 是 AgentCore 内部通道确认，SDK 自动回送接受，不额外展示二次「接收并执行」按钮；随后 AgentCore 按发起连接路由任务并串行下发 `observe`/`execute`。运行中的工作台可收缩为最新活动浮条；需要用户补充信息或确认高副作用动作时，独立问题层会锚定到相关页面控件，而不是收进工作台。任务完成后 Runtime 保持结果态，用户点击「开始一项新任务」才创建新的 Runtime 任务。SDK 执行并回传技术证据；它不轮询会话，也不接收完整 `FormSession` 的外部写入。关闭浮框不会停止已开始的任务，启动器保留任务状态，重新打开可继续查看。

选择 Agent 模式会由 AgentCore 调用其已配置的模型提供商；若未配置，任务不会伪装成脚本模式执行。普通 Agent 保持 ReAct：观察页面、决策动作、经 SDK 执行和读回，再继续恢复。可选独立 Gate 只判断已提出动作的重复、风险和授权，不规划、不生成内容、不选择控件。自动 E2E 验证模式与任务传递；真实模型任务需单独验收。

### JEV 模式

在 `/runtime` 或注入真实页面的 IIFE 协作面板中，将「执行模式」选为「JEV 模式」，填写任务描述后开始。JEV 自治填单已按 2026-10-14 裁决降级为实验路径，用于复现历史研究和模型对照，不作为通用填单推荐路径，也不宣称更快、更稳或更低成本。普通 Agent 保持 ReAct；JEV/Gate 的暂停与恢复条件见 [OpenSpec 项目入口](openspec/README.md)。旧 `/harness` 是 M1 桥接调试页，不提供 JEV 模式。

JEV 实验路径保留历史 PLAN/Dispatch 和观测代码，用于复现失败案例与窄范围模型对照。它无法替代普通 Agent 的完整填单主路径；实验失败、低置信、恢复和真实任务证据保留在 OpenSpec change 与验证报告中。Agent 模式保持原 ReAct 流程。

服务端除了主模型配置，还需按所选 provider 设置 JEV 密钥后重启 AgentCore。可选配置见 [.env.example](.env.example)：`JEV_MODEL` 默认 `jev-1.13.0`，`JEV_BASE_URL` 默认 `https://api.typesafe.ai`，`JEV_TIMEOUT_MS` 默认 `15000`。密钥只在服务端使用；缺少 JEV key 时会明确失败。`GET /health` 返回配置可用状态，不代表远端服务探活。

原生 Typesafe JEV 可在 AgentCore 的 `.env` 设置 `HTTPS_PROXY=http://127.0.0.1:10808`（按实际代理地址调整）。该配置仅供服务端原生 JEV 请求显式使用；博查、阿里 JEV 请求不使用这一专用代理 dispatcher。配置代理后若代理不可用，请求会按 provider 故障处理，不会静默改成直连或绕过 Gate。修改配置后重启 AgentCore。

Langfuse 每轮只有一个 `maycur-agent-run` 根节点；Agent、PLAN、JEV、Gate 与执行事件按用途命名并关联 task/session/decision/request。`LANGFUSE_CAPTURE_PROMPTS=1` 时可查看调用输入输出；关闭后仅保留安全摘要。未返回的用量不当作零，提供商失败保留原始失败原因。观测是否正常以远端 Langfuse 实收核对为准。

可用 `node --env-file-if-exists=.env --import tsx scripts/benchmark-jev.ts --live --pairs 5 --out results/jev-benchmark.json` 运行显式启用的合成任务真实 API 对照。它不操作业务页面，也不能证明实际 Maycur 提速或降本。

M2b 在同一 Shadow DOM root 中提供可验证活动流、锚定问答和用户接管。候选答案随 `user.question` 呈现；普通 Runtime 不会基于 URL、页面名称或预置数据生成业务候选，也不会写入 `FormSession` 或下发 `session.patch`。用户手改页面会令旧句柄失效并暂停任务。Generic Runtime 的「继续协作」只会重新观察，随后保持 `waiting_user`，不会恢复旧循环、再写字段或覆盖用户值。

当前 IIFE 会按初始化配置调用 `loadPageAdapter`，用于加载受信 Page Adapter 并提供 `supplement/plan` 接缝；未配置时不加载。Demo Adapter 不代表真实 Maycur Adapter，M3 仍未完成，该参数也不能被当作宿主任意业务回调。

## M1 Harness 的模型调试（可选）

M1 的 Agent 推理仅在 `/harness` 中可用。启动 AgentCore 前同时设置兼容 API Key 和端点，例如：

```bash
export OPENAI_API_KEY='...'
export OPENAI_BASE_URL='https://api.deepseek.com'
```

M1 面板可选择 DeepSeek 两档，以及 GLM-5.3-FlashX、MiMo V2.6 Pro UltraSpeed 和 Qwen3.8-Flash，并可为支持开关的模型设置 `thinking`。模型可用只表示接入与传输配置正确，不代表完整填单正确率；MiMo 当前真实 Runtime 任务仍失败，保持实验可选。这些设置不会写入 `localStorage`，也不会被 M2a SDK 读取。

Agent Server 默认使用结构化 `AgentDecision`，不再依赖 `AGENT_STRUCTURED_OUTPUT` 环境变量选择运行协议；`structuredDecisions: false` 只保留给显式 legacy 测试。

普通 Agent 长任务上下文投影通过服务端环境变量 `AGENT_CONTEXT_PROJECTION_VARIANT` 做实验隔离：未设置、`baseline` 或未知值均使用变更前的 baseline 输入；仅显式设置为 `candidate` 才启用宿主生成的历史摘要和用户修改投影。关闭候选只需移除该变量或设置为 `baseline`，不会修改 journal 原始记录、SDK 协议或普通 Agent 的 ReAct 循环。candidate 在达到完整任务对照门槛前不得作为默认配置。

## 自动验证

```bash
npm run verify:contract
```

`npm run verify` 是同一入口的别名。门禁依次运行类型与生产 unused、文档/迁移、OpenSpec、单元、构建、确定性 E2E 和 P0；各项仍可单独执行。命令、退出码、未执行项与源码哈希保存在 `.logs/quality/`，取消或任何必需检查失败均不算通过。CI 使用同一入口，远端执行与分支保护需另行核验。

Playwright 会自行分配 Web 与 AgentCore 的空闲端口，不复用或停止手工启动的服务。默认 E2E 的完整填写使用脚本模式，不调用模型提供商；Runtime 的 Agent 设置回归只验证协议和任务摘要。真实模型验收只在显式设置 `RUN_REAL_LLM=1`、`OPENAI_API_KEY` 和 `OPENAI_BASE_URL` 后运行；它只覆盖 M1 Harness，不是 M2a 的退出条件。

M2a E2E 覆盖静态 `addScriptTag` 和动态 `document.createElement('script')` 两种注入方式：两者均通过显式 Demo Maycur 脚本填写 5 个主表字段和 2 条同 document Modal 明细，最后停在 `task.ready_for_submit`，不会提交原生表单。M2b E2E 额外覆盖悬浮协作浮框与宿主 Modal 共存；用户接管的 observe-only 恢复由 Runtime 单测覆盖。M1 E2E 继续在 `/harness` 回归。

历史自动验收数量已过期，不作为当前结果。请运行完整门禁获取当前工作区结果；真实模型调用仍不属于默认验收。

## 当前范围

- 已实现：M1 Harness、M2a 同页 IIFE、认证 WebSocket、用户接受任务后执行、同 document Modal、页面句柄失效和不可逆动作确认；M2b 活动流、用户接管和 observe-only 恢复；M2 后的 M2D Generic DOM、一次 fallback、handoff journal、workspace/context/observability、收缩工作台、structured Agent loop、任务来源路由、启动超时提示、锚定用户问题、高副作用授权确认和页面加载等待；服务端 Demo Maycur Adapter 与 Demo Page Adapter。候选选择复用 `user.question` / `user.answer`，旧 `candidate.request` / `user.confirmation` 半协议已退出正式 Runtime。
- 后续工作只从 [OpenSpec 活动变更](openspec/README.md) 进入；M3 等未交付能力与验收条件见 [路线图](openspec/roadmap.md)。归档实验不能直接作为当前任务恢复。
- 未实现：语音、真实 Maycur Page Adapter、App WebView/Native Bridge、附件自动上传、自动最终提交、生产权限/审计/持久化断线恢复、tokenizer 级上下文预算门禁。默认验证不调用真实模型；没有把 mock/fixture 通过伪装成真实页面验收。

### 阿里云决策模型（预览）

Runtime 的“JEV 模型”可选择“阿里云决策模型（预览）”（`decision-model-preview`）。在 AgentCore 的 `.env` 配置 `DASHSCOPE_API_KEY`；默认北京试用端点，正式业务空间可设置 `ALIYUN_JEV_BASE_URL=https://<WorkspaceId>.cn-beijing.maas.aliyuncs.com/compatible-mode`，新加坡使用对应地域域名和密钥。配置后重启 AgentCore；密钥和端点不得传入浏览器。JEV模式的PLAN仍需原主模型配置，Gate仍为独立可选能力。

该provider使用同一System One决策契约；缺省output_tokens仅在其适配器归一为0，保留原始confidence与概率，未配置价格时费用记为未知。参考[决策模型API](https://help.aliyun.com/zh/model-studio/decision-model-api)与[地域/域名](https://help.aliyun.com/zh/model-studio/regions)。模型选择可用不等于完整填单验收通过。
