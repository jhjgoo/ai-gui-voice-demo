# Agent 高效准确 Tool Call 方案

> **状态（2026-09-15）：** 结构化决策、批次编译、上下文投影、ask_user、锚定问题和 `wait_page` 已进入当前实现；本文早期 `kind=observe` 与 legacy fallback 表述已由当前实现取代。当前事实以 [`../CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md) 为准，真实模型长任务和真实 Maycur 页面仍未完成验收。

## 目标

让 Agent 在一次页面观察后尽可能完成一组安全的顺序动作，减少重复模型交互，同时保持页面事实、句柄安全、人工接管和脚本模式兼容。

这份方案针对最近几次真实运行暴露的问题：

- 模型单轮只返回一个动作，导致每个动作一次模型调用；
- batch wrapper 和 Runtime wire schema 不一致，`reason` 泄漏后直接失败；
- Structured Output 顶层 union 被 DeepSeek 拒绝；
- 单动作被错误路由到要求至少两项的 batch tool；
- Structured Output 返回空解析后被当成空 tool call，任务误报完成；
- 模型需要用户补充金额时没有可恢复的问答路径；
- 页面 observation 中完整 handle、parentHandle、affordance evidence 和重复文本占据大量上下文。

## 核心原则

1. 模型只产生高层决策，Runtime 只接收经过编译的安全页面动作。
2. 页面句柄、revision、documentId 和 evidence 留在 AgentCore/Runtime 边界，不作为模型长期记忆。
3. 一次模型调用只允许返回一个结构化决策；决策内部可以是一个动作或一批动作。
4. 1 个动作走原子执行，2 个及以上动作才走批量执行。
5. Structured Output 解析失败必须失败或重试，不能转换为空动作，也不能标记完成。
6. `ready_for_submit` 只能由明确终态产生；模型自然停止不等于完成。
7. `ask_user` 是 Agent 专用能力；脚本模式保持原有 ScriptedRunner 和 Runtime 行为。

## 总体流程

```text
AgentCore 首次/上一步结果自带的最新页面观察
  ↓
ModelProjection（短 ID、精简元素、最近事务）
  ↓
Structured AgentDecision
  ├─ wait_page
  │    └─ 有界等待 → page.observe.request → 新 projection
  ├─ actions[1]
  │    └─ page.execute.request → 结果 observation → 新 projection
  ├─ actions[2..12]
  │    └─ page.execute.batch.request → 按序执行 → 批次末尾 observe → 新 projection
  ├─ ask_user
  │    └─ user.question → waiting_user → user.answer → fresh observe → 新 projection
  ├─ waiting_user
  │    └─ 保持 waiting_user，不发送完成事件
  └─ ready_for_submit
       └─ 发送 task.ready_for_submit
```

## 1. 统一模型决策结构

模型使用一个顶层 JSON object，避免 DeepSeek 对顶层 union/nullable JSON Schema 的兼容问题：

```json
{
  "evaluationPreviousGoal": "success",
  "memory": "报销标题已填写，费用类型待选择",
  "nextGoal": "选择客户工作餐对应的费用类型",
  "kind": "actions",
  "message": "",
  "actions": [
    {
      "action": {
        "type": "input",
        "target": "e6",
        "value": "上海客户交流差旅报销"
      },
      "reason": "填写报销标题"
    }
  ],
  "questionId": "",
  "question": "",
  "options": [],
  "allowFreeText": false
}
```

字段固定存在，使用空字符串、空数组和 `false` 表示当前决策不使用的字段。这样生成的 JSON Schema 顶层始终是 object，不使用根级 `anyOf` 或 nullable union。

决策含义：

| `kind` | 必须使用的字段 | 执行结果 |
| --- | --- | --- |
| `wait_page` | 无 | 页面外壳或任务预期内容可能仍在异步加载；有界等待后由 AgentCore 重新观察 |
| `actions` | `actions` 非空 | 1 项原子执行或 2～12 项批量执行 |
| `ask_user` | `questionId/question/options/allowFreeText` | 发问题并等待回答 |
| `waiting_user` | `message` | 保持等待，不结束任务 |
| `ready_for_submit` | `message` | 结束并允许用户检查后提交 |

模型返回 `parsed=null`、未知 kind、缺少必填内容或 provider 返回普通文本时，AgentCore 记录原始响应，执行一次格式修复重试；重试仍失败则发送 `task.failed`，不发送 `task.ready_for_submit`。

## 2. 页面 observation 的 ModelProjection

Runtime 继续生成完整 `PageObservation`，但 Agent 输入使用单独的 projection。Runtime wire schema 不改。

模型看到：

```json
{
  "page": {
    "title": "书签 Runtime 验收",
    "url": "/runtime",
    "revision": 7,
    "surface": "差旅报销单"
  },
  "elements": [
    { "id": "e6", "role": "input", "name": "报销标题", "value": "", "actions": ["input"] },
    { "id": "e8", "role": "combobox", "name": "法人实体", "value": "", "expanded": false, "actions": ["click"] },
    { "id": "e22", "role": "tab", "name": "费用明细", "selected": false, "actions": ["click"] }
  ]
}
```

AgentCore 内部保存：

```text
e6 → 完整 ElementHandle(documentId, observationId, pageRevision, elementId)
e8 → 完整 ElementHandle(...)
```

模型输出短 ID 后，编译器必须从当前 observation 的 alias map 还原完整 handle。找不到、重复或 revision 不匹配时，返回 stale 并要求重新观察。

### 投影规则

- 删除完整 `handle` 和 `parentHandle` 的重复页面字段；仅保留短 `id` 和短 `parent`。
- `affordances` 和 `availableActions` 合并为 `actions`；source 只保留 `native/declared/inferred/legacy`。
- 详细 `evidence` 不进入普通 projection，保留在 Runtime debug 和 action result。
- 删除 label、down icon、table cell、聚合 div 等没有直接页面动作的元素。
- 输入控件合并 label/accessibility name，避免重复发送。
- 只保留 active surface、viewport/top-layer 和必要的 semantic landmark。
- `choices` 只在展开控件或原生 select 上发送。
- 每个 name/value/content 设长度上限，超长文本截断并保留摘要标记。
- 首次 observation 发送完整 projection，后续只发送变化元素和当前 revision。

当前样本 23,376 bytes、约 5,834 estimated tokens；目标是 P0 投影后不超过 1,800 estimated tokens。依据和 page-agent 源码对比见 [页面输入压缩研究](../../research/2026-09-09-page-agent-observation-input-compression.md)。

## 3. Tool call 编译规则

### 原子动作

```text
actions.length === 1
→ execute_page_action
→ page.execute.request
```

模型的 wrapper：

```json
{ "action": { "type": "input", "target": "e6", "value": "..." }, "reason": "..." }
```

发送到 Runtime 前编译为：

```json
{ "type": "page.execute.request", "payload": { "action": { "type": "input", "target": { "documentId": "...", "observationId": "...", "pageRevision": 7, "elementId": "handle-6" }, "value": "..." } } }
```

`reason` 永远不进入 Runtime payload。

### 批量动作

```text
actions.length >= 2
→ execute_page_actions
→ page.execute.batch.request
→ Runtime 按序执行
→ 批次结束统一 observe
```

批量执行规则：

- 2～12 项；
- 所有动作必须来自同一 observation/revision；
- 不允许打开候选层、切换页面结构、产生新 handle 的动作；
- 第一项返回 stale/rejected/uncertain/blocked 时停止剩余动作；
- 批次结果包含每项结果、停止位置和最终 observation；
- 批次失败后 Agent 必须重新规划，不得重放整批。

## 4. ask_user 人机协作

Agent 可以在金额、日期、业务类型或页面不确定时调用：

```json
{
  "kind": "ask_user",
  "questionId": "expense-amounts",
  "question": "请补充高铁票和客户工作餐的金额",
  "options": [],
  "allowFreeText": true
}
```

执行链路：

```text
Agent → user.question
SDK → 协作面板问题卡片
用户 → user.answer(option/free_text/skip/cancel)
Server → 恢复当前 Agent
Agent → fresh observe
```

问答状态要求：

- questionId 单次有效，重复回答被拒绝；
- 断线、取消和关闭不会标记任务完成；
- 用户回答进入下一轮 taskInput/projection，但不伪造页面事实；
- 恢复前强制重新观察；
- 脚本模式不发送 user.question，也不依赖 user.answer。

## 5. 失败恢复和降级

### Structured Output 解析失败

1. 在 Langfuse 和 `.logs/model-calls.jsonl` 保存 raw response、parsed response 和 parse error。
2. 使用同一 projection 进行一次格式修复重试，提示只修正 JSON，不重新规划。
3. 重试仍失败时进入 `task.failed`，显示“模型输出格式无法解析”。
4. 当前实现不自动 fallback 到 legacy tool call；不得把空解析当成完成。

### Runtime 动作失败

- stale：重新 observe；
- rejected：保留失败原因，换策略或 ask_user；
- uncertain：waiting_user，等待用户检查；
- batch partial：从最终 observation 重新规划未完成动作。

### 终态

只有显式 `ready_for_submit` 才发送完成。模型停止、空响应、解析失败和普通文本均不能直接完成。

## 6. 观测和性能指标

每次 Agent run 的 Langfuse trace 记录：

- `decisionKind`；
- `decisionMode=structured|legacy`；
- `decisionParseStatus`；
- raw/projected input bytes 和 estimated tokens；
- `batchActionCount`；
- `askUserCount`；
- Runtime action count；
- stale/rejected/uncertain count；
- terminalReason；
- 总耗时和模型调用数。

核心验收指标：

| 指标 | 目标 |
| --- | --- |
| 首次 projection | ≤ 1,800 estimated tokens |
| 单动作结构化调用 | 不进入 batch min=2 schema |
| 2+ 独立动作 | 一次 batch request，批次末尾一次 observe |
| structured parse failure | 不误报完成 |
| ask_user 恢复 | 回答后 fresh observe 并继续 |
| scripted run | 与改造前行为一致，模型调用数为 0 |
| full Agent run | 每次终态都有可追溯 terminalReason |

## 7. 分阶段落地顺序

### P0：先保证正确性

1. 完成单动作/批量动作编译和 structured parse failure 保护。
2. 修复 `parsed=null` 不得完成。
3. 增加 structured raw output 记录。
4. 通过真实 smoke 后再开启 structured 默认模式。

当前执行进度：batch 归一化、Structured Output 顶层 object、单动作路由、空解析失败保护、短 ID projection、reflection/memory/nextGoal 和 `wait_page` 已实现；真实 smoke 只覆盖局部链路，长任务稳定性仍需真实模型/UAT 证据。

### P1：压缩模型输入

1. 添加 ModelProjection 和短 ID alias map。
2. 去掉完整 handle、父句柄、重复 evidence 和装饰节点。
3. Langfuse 记录压缩前后 token。

当前执行进度：ModelProjection、短 alias、pageDelta 和 Agent prompt 的短 ID 约束已实现；尚未完成 tokenizer 级预算门禁和 token 目标的真实页面验收。

### P2：补齐人机协作

1. ask_user server resume E2E；
2. 用户回答、跳过、取消、断线回归；
3. 锚定问题层与高副作用授权确认回归。

### P3：完整回归

```text
npm test
npm run build
npm run test:e2e
git diff --check
```

## 8. 设计审计补充：必须在实施前固定的规则

### 8.1 Structured Output retry 与未来 fallback 前提

原方案只说“重试一次”和“可配置 legacy fallback”。当前实施删除自动 fallback，采用以下状态机：

```text
structured invoke
  ├─ parsed decision → 执行决策
  ├─ parsed=null / schema error
  │    ├─ 同一 projection 格式修复 retry（最多 1 次）
  │    ├─ retry parsed decision → 执行决策
  │    └─ retry 仍失败 → task.failed
  └─ provider/network error → 按现有模型错误路径 task.failed
```

第一版不自动 fallback 到 legacy tool call，避免同一轮同时拥有两套协议和重复动作风险。若未来重新引入 fallback，必须先满足：

- 使用新的模型调用序号和新的 Langfuse generation；
- `decisionMode=legacy-fallback` 明确记录；
- 不复用 structured 调用已经返回的未知动作；
- fallback 只从最新 projection 重新规划一次；
- fallback 失败进入 `task.failed`。

### 8.2 Structured schema 的字段语义

当前固定字段 object 需要明确空值规则：

- `kind=wait_page`：`actions=[]`、`questionId=''`、`question=''`、`options=[]`、`message=''`；
- `kind=actions`：`actions` 非空，其他字段使用空值；单动作由编译器路由到原子工具；
- `kind=ask_user`：`questionId/question` 必填，`options` 可以为空但 `allowFreeText` 必须为 true；
- `kind=waiting_user` 和 `kind=ready_for_submit`：`message` 必填，其余字段使用空值；
- 任何 kind 与字段组合不符合上述规则都进入 parse failure，不由业务代码猜测。

### 8.3 Alias map 生命周期

原方案没有固定短 ID 的有效期。实施规则：

- alias 只在一个 `observationId + pageRevision` 下有效；
- 每次新 observation 覆盖旧 alias map，不跨 revision 复用；
- alias 格式固定为 `e1`, `e2`…，按 observation 元素顺序稳定生成；
- 模型返回不存在的 alias、旧 alias 或重复 alias 时返回 stale，不尝试按名称猜测目标；
- full ElementHandle 只保存在 AgentCore 内存和 Runtime，不进入模型 prompt。

### 8.4 Batch 独立性和停止语义

“互不依赖”不能只靠模型文字声明。第一版使用可验证规则：

- batch 内所有 target 必须来自同一个 alias map；
- 禁止 `click/pressKey` 目标当前为 expanded combobox、menu、listbox、dialog trigger 或 active surface 变化源；
- 禁止包含无 target 的页面级 scroll 与其他动作混合；
- `input` 同一批可以作用于不同稳定输入控件；
- `select` 只有在 choices 已包含目标值且控件不会打开动态面板时允许批量；
- Runtime 返回第一项 `stale/rejected/blocked/unsupported/uncertain` 时，立即停止后续项；
- batch result 必须带 `completedCount` 和 `stoppedAt`，Agent 只能从最终 observation 重新规划剩余目标。

### 8.5 ask_user 生命周期

原方案没有固定断线、取消和重复回答的状态转移。第一版状态表如下：

| 当前状态 | 事件 | 结果 |
| --- | --- | --- |
| `running` | `ask_user` | `waiting_user`，生成唯一 questionId |
| `waiting_user` | 正确 questionId 的 answer | `resuming`，先 observe 再继续 Agent |
| `waiting_user` | 重复/未知 questionId | 拒绝，不改变状态 |
| `waiting_user` | skip | 以空回答恢复，模型必须重新决定 |
| `waiting_user` | cancel | `cancelled`，不标记完成 |
| `waiting_user` | socket disconnect | 保留服务端 pending 状态，超时后 `failed` |
| `resuming` | fresh observe 失败 | `failed`，不发送 ready |

第一版 pending question 超时固定为 10 分钟，超时日志记录 `ASK_USER_TIMEOUT`。脚本模式不创建 pending question。

### 8.6 Projection 压缩边界

原方案给出了目标 token，但没有固定不能删除的字段。以下字段必须保留：

- `page.revision`、`page.url`、`page.title`、`temporalContext`；
- 可执行元素的短 alias、role、accessible name、value、disabled/readOnly/expanded/selected 状态；
- select/combobox 当前展开时的 choices；
- active surface 的最小语义边界；
- 当前动作结果和 failure code。

以下字段默认只进入 debug/trace，不进入普通 model projection：

- 完整 ElementHandle；
- parentHandle 的完整对象；
- affordance evidence 细节；
- 重复 label/容器文本；
- 完整历史 observation。

如果压缩投影无法唯一定位一个动作目标，必须扩大投影或 ask_user，不能让模型自行猜测。

### 8.7 脚本兼容验收边界

脚本兼容不是“测试没失败”这么简单，必须固定以下 oracle：

- scripted run 的模型调用计数为 0；
- scripted run 不创建 AgentDecision、pending question 或 structured trace；
- ScriptedRunner 原有 `waitForUser` 只产生现有 waiting/活动行为；
- scripted page tool request 的 JSON schema 和顺序不变；
- 同一表单在 scripted 模式下的最终字段状态与改造前 characterization fixture 一致。

### 8.8 当前实施顺序调整

为避免在 structured provider 还不稳定时同时引入压缩和 ask_user，执行顺序固定为：

```text
P0-a  structured parse failure + retry/terminal guard
P0-b  单动作/批量动作编译与 schema 回归
P0-c  provider smoke + Langfuse raw output
P1-a  ModelProjection + alias map
P1-b  projection token/动作成功率回归
P2-a  ask_user pending/answer/resume server E2E
P2-b  ask_user UI/断线/取消回归
P3   scripted + full Agent + build + E2E 全量门禁
```

验证通过后重启 `npm run dev`，再用真实页面验证一次 batch、一次 ask_user、一次脚本模式。
