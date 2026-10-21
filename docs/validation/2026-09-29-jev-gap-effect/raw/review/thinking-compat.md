# thinking / tool_choice 兼容性独立窄审

范围：本轮 thinking 条件选择、AgentCore 与 benchmark 透传、PLAN/repair/patch 工具校验及取消/patch 陈旧保护。不修改产品源码、不调用付费模型。

## 当前结论（runner 修复后复核）

此前 P2 已修复：正式 `scripts/evaluate-jev-plan.ts` 的 initial/patch 共用绑定改为 `thinking ? 'auto' : selectedTool.name`，manifest 增加 `toolChoicePolicy`。本子代理只读核对源码及主代理实际 smoke 记录，未新增测试或模型调用。原发现保留在下一节。

`../runner-thinking-smoke.jsonl.manifest.json` 记录 model=deepseek-v4-flash、thinking=true、toolChoicePolicy=auto、requests=2、maxRetries=0；对应 JSONL 两条均有实际工具输出和 token 用量，没有 providerFailure：

| 案例/阶段 | 实际返回 | 结构/语义记录 | 用时/推理 tokens |
| --- | --- | --- | --- |
| search-exact / initial | 单条 fill_plan，供应商精确值上海示例供应商，field_state，无 gap | structuralValid=true；semanticVerdict=pending；semanticFailures=[] | 6735.48 ms / 1012 |
| PLAN-EVAL-14 / patch | 单条 fill_plan_patch，baseVersion=2，金额200、source=agent-estimate，关闭 gap_amount | structuralValid=true；semanticVerdict=pending；semanticFailures=[] | 6284.34 ms / 1239 |

两条记录支持“正式 runner 的 thinking initial/patch 已能发出兼容请求并得到工具结果”，不等于完整语义审查、真实浏览器执行成功或业务收益改善。报告下方 12 项受控保护检查仍属先前实际执行，未重跑。修复后源码和 smoke 证据身份另见 `thinking-runner-followup-manifest.json`。

## 原发现与首次审查结论（保留历史）

产品 PLAN 初始、一次结构修复和 patch 路径在 thinking=true 下使用 auto，false/undefined 保留 named tool。现有工具名、数量与 schema 验证未削弱，未发现 auto 输出可绕过验证直接执行的路径。

**P2（首次审查发现，现已修复）：离线 PLAN 评测入口当时仍存在同一兼容缺陷。** `scripts/evaluate-jev-plan.ts:97–99` 的 `--thinking` 启用 thinking，但 `:120` 当时无条件绑定 `tool_choice: selectedTool.name`，同时影响 initial 的 fill_plan 和 patch 的 fill_plan_patch。这是已有同因遗漏，不是本增量新引入的产品回归；当时不能把 controller 已修表述为所有 PLAN 入口均已兼容。该判断基于静态请求配置、已有 HTTP 400 证据与官方合同，未重新发送付费请求。

[DeepSeek Chat Completions API](https://api-docs.deepseek.com/api/create-chat-completion/) 的 tool_choice 条款明确：thinking 模式不支持 required 或 named tool，返回 400；auto 可返回普通消息或一个/多个工具。因此运行侧继续严格验收单一正确工具是必要的。本轮已实际浏览核对；本地失败记录见 `../thinking-error.json`。

## 调用链与边界

| 入口/阶段 | 核对结果 |
| --- | --- |
| AgentCore.runLangChain | 唯一产品 JevFillController 构造点透传 context.runOptions.thinking；baseModel 仍由同一 runOptions 控制 enabled/disabled。普通 Agent 的绑定、prompt 和默认值未在该增量改变。 |
| prepareSharedMaterial | plannerModel(cli) 和 controller 均使用 cli.thinking。 |
| deterministicRun | 另一个 benchmark 构造点使用 unavailablePlanner 和预置 material，不发 PLAN；未传 thinking 不构成真实模型漏传。 |
| prepare / prepareOnce | 初始与修复复用条件绑定；响应必须恰好一条 fill_plan，随后 schema 和 material 引用校验；非工具内容、错误工具或多工具不能成为 material。 |
| patchMaterial | 每次 patch/结构修复均使用条件绑定；响应必须恰好一条 fill_plan_patch，否则 raw=undefined，schema 拒绝；仍核对 baseVersion、实质进展及实际应用结果。 |
| 取消 | signal 继续传给 invoke，收到响应后仍调用 abort；捕获 AbortError 不转成 provider 成功或材料更新。 |
| patch 迟到结果 | material identity、pendingAnswer identity 与 baseVersion 检查未改；新材料或新回答到来后旧 patch 不应用。 |

调用点先通过 codebase-memory inbound trace 定位（AgentCore.runLangChain、prepareSharedMaterial、deterministicRun），metadata_changed 后读取当前源码，并补查 src/scripts 内直接 tool_choice 字面量，发现上面的离线评测遗漏。图覆盖属 best effort，结论限定这些运行/脚本入口。

## 本子代理实际执行

脚本：`thinking-guard-checks.mjs`；原始 stdout：`thinking-guard-checks.log`。

```sh
node --import tsx .logs/jev-gap-effect-20260929/review/thinking-guard-checks.mjs > .logs/jev-gap-effect-20260929/review/thinking-guard-checks.log 2>&1
```

退出码 0，12 项通过：初始与 patch 各自 none/wrong/multiple/invalid 共 8 项；取消后收到成功响应的初始/patch 共 2 项；patch 期间 material/answer 改变共 2 项。非法输出均有界拒绝，patch 材料不变，无任何真实模型或 SDK 操作。

另只读核对主代理日志：`../thinking-compat-green.log` 为 316 项通过；`../thinking-route.log` 为 54 项通过并包含新增 thinking true/false Agent 透传例。这些不是本子代理重新运行的套件。

兼容修复仅消除该请求参数的 400 原因。真实 thinking 搜索/补值能请求但任务仍失败，不推断准确率、任务完成率、速度或成本提升。auto 允许不产生工具调用是协议特性，此时应按现有有界修复/失败出口处理，不能放松输出验证。
