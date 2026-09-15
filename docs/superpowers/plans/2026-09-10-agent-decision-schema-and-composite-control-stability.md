# Agent 决策 JSON Schema 与复杂字段循环稳定性实施计划

> **当前状态（2026-09-15）：** 该计划已分批实施并被当前 Structured Agent loop 基线承接；逐步复选框是历史执行方式，不代表当前待办。Task 1、3、4、5、7 的自动验证见文末执行记录；真实 provider/Langfuse 对比与真实 Maycur UAT 仍未完成。当前功能事实以 `docs/superpowers/CURRENT-BASELINE-2026-09.md` 为准。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 Agent 在 DeepSeek 结构化输出异常、动态候选组件和复杂字段语义不完整时仍能可靠规划、有限恢复并快速停止无效循环，同时保留安全批量执行的效率收益。

**Architecture:** Agent 模式新增一个可观测的 `AgentDecision` 调用适配层：模型只生成 DeepSeek strict 子集可表达的扁平 wire object，应用侧再转换并通过现有领域 schema；首次解析失败时携带原始 arguments 与具体错误修复一次。Runtime observation 为自定义控件补充通用字段身份和候选层归属，AgentCore 只批量执行稳定输入动作，并按字段目标与期望值判断真实进展和循环。脚本模式继续使用现有 `ScriptedRunner` 与 Runtime action schema。

**Tech Stack:** TypeScript、Zod 4.4.3、LangChain Core 1.2.8、`@langchain/openai` 1.5.8、Langfuse ingestion API、Vitest、Playwright。

**Spec:** `docs/superpowers/specs/2026-09-09-agent-tool-call-efficiency-accuracy-design.md`

**Supporting evidence:**

- `docs/research/2026-09-10-structured-output-article-assessment.md`
- `docs/superpowers/plans/2026-09-09-page-agent-backed-agent-loop-stability.md`
- Langfuse trace `53c3e9fb-75ac-4fe9-b8a6-85f3898ba45f`：终态 decision 连续两次产生不可解析 tool-call arguments。
- Langfuse trace `24193937-2f22-4540-bf2b-2c46f9d0dc5f`：危险城市批次造成字段错位，随后发生 22 次模型调用和复杂字段循环。

## Global Constraints

- `mode=scripted` 的 `ScriptedRunner`、脚本动作协议、脚本表单行为和现有脚本测试保持兼容。
- 所有新增协议字段必须可选；旧的 Runtime observation 和脚本调用仍能通过 schema。
- 不硬编码“出发地”“目的地”“上海”“杭州”或任何差旅、报销业务规则；只实现通用控件身份、候选归属、批次边界和进展判断。
- 模型仍只能引用当前 observation 的短 ID；完整 `ElementHandle` 不进入模型输入。
- Structured Output 最多修复一次；不使用 legacy page tools、正则修 JSON、`jsonrepair`、默认值、静默裁剪或自动切换强模型。
- 修复调用是基于同一 browserState 的受限 decision 重生成；它不能增加页面事实、改变用户任务或复用第一次未通过验证的动作。新 decision 仍必须通过领域 schema、当前 alias、affordance、batch policy 和禁用动作边界。
- 页面提交、审批、付款、删除和发送继续禁止自动执行。
- 第一版安全 batch 只包含稳定 `input` 和原生 `select`；`click`、`pressKey`、`focus`、动态候选和页面级滚动作为状态边界单独执行。
- `succeeded` 只表示事件已派发；字段进展必须由 before/after observation 中的字段事实确认。
- 每个任务先写失败测试，再做最小实现；任务完成后只运行相关测试，再运行脚本冒烟 `rtk npm test -- --run tests/maycur-expense-script.test.ts`、`rtk git diff --check`，重启开发服务并检查 `5173` 与 `8000/health`。
- 不回滚当前工作区中的无关修改；没有用户明确要求时不创建 Git commit。
- `LANGFUSE_CAPTURE_PROMPTS=1` 时才记录可能包含用户输入的原始 arguments；默认日志只记录错误分类、长度、哈希和 issue path。

---

## 1. 故障模型与验收基线

### 1.1 JSON decision 故障

Trace `53c3e9fb-75ac-4fe9-b8a6-85f3898ba45f` 的页面已达到可提交状态，但：

1. `model-call-10` 返回 `finish_reason=tool_calls`、406 completion tokens、`parsed=null`、`tool_calls=[]`。
2. LangChain 将非法 arguments 放入 `invalid_tool_calls`，当前 observer 没有记录该字段。
3. `model-call-11` 使用完全相同的输入再次调用模型，没有携带原始 arguments 或解析错误。
4. 第二次失败后任务进入 `AGENT_EXECUTION_FAILED`。

### 1.2 复杂字段循环故障

Trace `24193937-2f22-4540-bf2b-2c46f9d0dc5f` 的最早偏差是：

1. 第 3 轮把两个会打开同一动态候选层的 `click` 放入一个 batch。
2. 第二个 click 最后执行，候选层实际绑定到目的地；第 4 轮模型却认为候选层属于出发地。
3. 选择杭州后页面从 `出发地~目的地` 变成 `出发地~杭州市`，值进入了目的地。
4. 后续 observation 只暴露多个同名的 `上海市`、`杭州市` 嵌套节点，未提供稳定字段标签和候选层归属。
5. 多个 click 返回 `succeeded`，但字段值未变化；精确动作防重无法识别“打开字段—点击同值—关闭候选层”的语义循环。
6. 共出现 22 个 generation，其中一次格式修复；最后两个重复请求才被本地 exact-duplicate 保护拦截。

### 1.3 本计划验收目标

| 指标 | 当前 | 目标 |
| --- | ---: | ---: |
| malformed decision 可诊断性 | 只能看到 `parsed=null` | 能看到失败阶段、错误、原始 arguments（开关开启时） |
| 格式修复 | 原输入重放一次 | 携带原始错误的单次修复 |
| 危险 click batch | 可派发 | 编译阶段切断，只执行首个状态边界动作 |
| 自定义双字段 observation | 多个同名文本 | 两个稳定字段 label/value，候选项指向 owner |
| 相同字段无进展物理派发 | 多次 | 同一语义目标最多 2 次，随后 `waiting_user` |
| 脚本模型调用 | 0 | 仍为 0 |
| 城市任务 generation | 22 | mock 回归路径不超过 10；真实模型只记录实测值，异常路径必须有界退出 |

## 2. Planned Interfaces

### 2.1 Provider wire schema 与领域 decision 分离

在 `src/shared/agent-decision.ts` 增加只供模型 tool schema 使用的扁平结构：

```ts
export type AgentDecisionWire = {
  evaluationPreviousGoal: string
  memory: string
  nextGoal: string
  kind: 'actions' | 'ask_user' | 'waiting_user' | 'ready_for_submit'
  message: string
  actions: Array<{
    type: 'click' | 'input' | 'select' | 'scroll' | 'pressKey' | 'focus'
    target: string
    value: string
    direction: '' | 'up' | 'down' | 'left' | 'right'
    amount: number
    key: '' | 'Enter' | 'Space' | 'Escape' | 'Tab' | 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'
    reason: string
  }>
  questionId: string
  question: string
  options: Array<{ id: string; label: string }>
  allowFreeText: boolean
}

export function decodeAgentDecision(input: unknown): AgentDecision

export type AgentActionEntry = AgentDecision['actions'][number]
```

Wire schema 只使用 object、array、string、number、boolean 和 enum；每个 object 的属性全部 required 且 `additionalProperties=false`。Provider schema 不包含 `oneOf`、`minLength`、`maxLength`、`minItems` 或 `maxItems`。长度、数量、inactive sentinel 和 action 分支规则继续由应用侧 `agentDecisionSchema` 验证。

Inactive 字段固定使用空字符串、空数组、`false` 和 `0`：例如 click 的 `value=''`、`direction=''`、`amount=0`、`key=''`。`decodeAgentDecision()` 只做确定性转换，不猜测缺失字段，也不修复业务值。

### 2.2 可观测 decision 调用结果

新建 `src/server/agent-decision-invoker.ts`：

```ts
export type DecisionFailureStage =
  | 'missing_tool_call'
  | 'invalid_json'
  | 'wire_schema'
  | 'domain_schema'

export type DecisionAttempt = {
  decision?: AgentDecision
  failure?: {
    stage: DecisionFailureStage
    message: string
    issuePaths: string[]
    rawArguments?: string
  }
  raw: unknown
}

export type AgentDecisionInvoker = {
  invoke(messages: BaseMessage[]): Promise<DecisionAttempt>
  repair(messages: BaseMessage[], failure: NonNullable<DecisionAttempt['failure']>): Promise<DecisionAttempt>
}
```

Invoker 给模型只绑定一个 `agent_decision` tool，并显式选择该 tool；不绑定任何页面工具。它自行读取 `tool_calls`、`invalid_tool_calls` 和 `additional_kwargs.tool_calls`，解析 arguments，验证 wire schema，再调用 `decodeAgentDecision()`。

`repair()` 在原 messages 后追加一条有界修复消息，包含失败阶段、issue paths、解析错误和最多 8 KB 的原始 arguments；要求基于完全相同的 browserState 重新调用同一个 `agent_decision`。对于不可解析 JSON，系统无法证明新 decision 与原始意图逐字段相同，因此把它视为一次受限重生成，并依靠领域 schema、当前 alias、affordance、batch policy 和禁用动作边界保证可执行安全。第二次结果仍走完全相同的解析和领域校验。

### 2.3 通用控件身份与候选归属

在 `PageElement` 增加两个可选字段：

```ts
control?: {
  id: string
  label: string
  value?: string
  groupId?: string
}
optionFor?: string
```

- `control.id`：当前 document 生命周期内稳定的控件身份；document 变化后重置。
- `control.label`：来自原生 label、ARIA、placeholder 或同一结构槽位首次可证明的标签。
- `control.value`：当前控件值；label 不随 value 替换。
- `control.groupId`：同一复合组件内字段共享的稳定组身份。
- `optionFor`：候选项所属的 `control.id`；只有 Runtime 能从 `aria-controls/aria-owns`、active element 或刚执行的字段 trigger 明确证明时才提供。

`DomObservation` 使用 composed DOM ancestry 与同组 sibling ordinal 建立可重算的结构槽位；slot 只包含 document、active surface、tag/role 路径和 sibling ordinal，排除 mutable accessibleName/value。document-scoped `Map<structuralSlot, ControlDescriptor>` 用于跨 React 节点替换保留 control id/label；`WeakMap<HTMLElement, structuralSlot>` 只作为同一节点的快速索引，不能成为稳定 ID 主键。document 改变时清理两类缓存。

`PageRuntime` 只在以下联合证据全部成立时消费一次 active control hint 并关联 `optionFor`：trigger 已识别为 control，且具备 combobox 或 `aria-controls/aria-owns/expanded` 证据；动作后新出现的 surface 是 listbox/menu，或具备 Runtime `active-surface + repeated-sibling-group` 证据；候选 option 是该 surface 的 composed descendant。点击同时出现 tooltip、dialog 或无关 portal 时不得归属。候选层关闭、动作失败或 document 改变时清理 hint。无法证明字段或 owner 时省略字段，不按文本猜测。

`ModelElement` 对应增加：

```ts
field?: { id: string; label: string; value?: string; group?: string }
optionFor?: string
```

### 2.4 安全批次编译

在 `src/server/action-batch-policy.ts` 新增：

```ts
export type CompiledActionPlan =
  | { kind: 'atomic'; action: AgentActionEntry; deferredCount: number }
  | { kind: 'batch'; actions: AgentActionEntry[]; deferredCount: number }

export function compileActionPlan(
  actions: AgentActionEntry[],
  observation: PageObservation,
): CompiledActionPlan
```

规则：

1. 安全 `input` 必须是不同目标的 `input/textarea`、具有 native input affordance、非 disabled/readOnly、没有 combobox/expanded/controls 迹象；安全 `select` 必须是不同目标的原生 `select`、具有 native select affordance 和当前 choices。只有连续满足这些谓词的动作构成安全前缀。
2. 安全前缀长度大于等于 2 时只执行该前缀 batch，并把其余动作标记为 deferred，下一轮基于新 observation 重规划。
3. 第一个动作是 `click/pressKey/focus/scroll`、动态 select 或候选项时，只执行第一个 atomic action。
4. 不在同一模型 decision 内跨越状态边界继续执行后续动作。
5. 编译结果和 deferredCount 写入 journal/Langfuse；不把被延后的旧 handle 放到下一轮执行。

### 2.5 字段级进展与循环状态

在 `src/server/semantic-action-progress.ts` 新增：

```ts
export type SemanticActionIntent = {
  key: string
  controlId?: string
  expectedValue?: string
  operation: 'open' | 'set-value' | 'other'
}

export type SemanticProgress = 'changed' | 'unchanged' | 'unknown'

export function semanticIntentFor(
  action: RuntimePageAction,
  observation: PageObservation,
): SemanticActionIntent

export function evaluateSemanticProgress(
  intent: SemanticActionIntent,
  before: PageObservation,
  after: PageObservation,
): SemanticProgress
```

- input/native select：`controlId + expected value`。
- 属于候选层的 option click：`optionFor + option accessibleName`。
- 字段 trigger click：`controlId + open`。
- `open` 的 changed oracle 是字段 `expanded: false→true`，或 after observation 新出现至少一个 `optionFor=controlId` 的候选项；两者都没有出现则为 unchanged。
- 无 control 证据时退回现有 logical action signature，结果为 `unknown`，不伪造字段变化。若 stable projection fingerprint 也未变化，增加 run-level `unknownNoProgress`；连续两次后进入 `waiting_user`，任何真实 fingerprint 变化都会清零该计数。
- 相同 `controlId + expectedValue` 连续两次物理派发后仍未改变字段事实，进入 `waiting_user`。
- 相同 `controlId + open` 连续两次仍未满足 open oracle，同样进入 `waiting_user`。
- 第一次 unchanged 作为完整 step 返回模型，允许一次不同策略；第二次仍针对同一语义目标且字段事实不变时不再调用 Runtime。
- exact duplicate、local rejection 和 deferred action 不使 observation 失效，也不重置无进展状态。

---

### Task 1: 固化两条真实故障的确定性回归夹具

**Files:**

- Create: `tests/fixtures/agent-malformed-decision-trace.ts`
- Create: `tests/fixtures/agent-city-picker-loop-trace.ts`
- Modify: `tests/agent.test.ts`
- Modify: `tests/model-observer.test.ts`
- Modify: `tests/model-projection.test.ts`

**Interfaces:**

- Produces: `malformedDecisionTraceFixture`、`cityPickerLoopTraceFixture`。
- Consumes: 现有 `PageObservation`、fake model、Journal 和 model observer helpers。

- [ ] 从 trace `53c3...` 提取可证实的脱敏失败外壳：`finish_reason=tool_calls`、空 parsed/tool_calls；另按 LangChain `invalid_tool_calls` 公开结构人工构造最小 malformed arguments。夹具必须标记 synthetic，不能声称恢复了历史 trace 已丢失的原文。
- [ ] Task 3 上线完整日志后，从下一条真实 malformed trace 补充一个脱敏真实样本；没有自然失败时保留 synthetic fixture，不循环调用模型等待随机失败。
- [ ] 写 failing test：observer 应保留 failure stage、parser error 和原始 arguments，但当前实现只能得到空 `tool_calls`。
- [ ] 从 trace `2419...` 提取最小城市状态：`出发地~目的地`、`出发地~杭州市`、`上海市~杭州市`、`杭州市~杭州市`，删除人员、URL 和公司信息。
- [ ] 写 failing test：双字段首次 observation 能区分两个字段；值替换 placeholder 后仍保留相同字段 label/id。
- [ ] 写 failing test：两个会打开候选层的 click 不得形成 Runtime batch。
- [ ] 写 failing test：模型持续纠正同一字段时，物理派发和 generation 必须有上限。
- [ ] 运行 `rtk npm test -- --run tests/agent.test.ts tests/model-observer.test.ts tests/model-projection.test.ts`，保存预期 RED 结果。
- [ ] 不修改生产代码；将失败原因记录在本计划的 Execution Record。
- [ ] 运行脚本冒烟、`rtk git diff --check`；重启服务并检查两个 HTTP 端点。

**Acceptance:** RED 测试分别指向日志丢失、危险 batch、字段身份丢失和语义循环四个独立断点，不依赖真实模型或 UAT。

### Task 2: 分离 provider wire schema 与领域 schema

**Files:**

- Modify: `src/shared/agent-decision.ts`
- Modify: `tests/agent-decision.test.ts`

**Interfaces:**

- Produces: `agentDecisionWireSchema`、`AgentDecisionWire`、`decodeAgentDecision()`。
- Consumes: 现有 `agentDecisionSchema` 和 `AgentDecision`。

- [ ] 写 failing test：生成的 provider JSON Schema 顶层和 action item 都是 plain object，不含 `oneOf`、nullable 和 DeepSeek strict 未声明支持的长度/数组关键字。
- [ ] 写 failing test：所有 wire object 属性均 required，`additionalProperties=false`。
- [ ] 写 failing tests 覆盖 click、input、select、scroll、pressKey、focus 的 sentinel 转换。
- [ ] 写 failing tests 覆盖错误 sentinel、缺字段、额外字段、超过 12 个 actions、空 actions、错误 reason 层级和无效终态。
- [ ] 实现最小 wire schema；只在 `decodeAgentDecision()` 中转换到现有嵌套 action 结构。
- [ ] 使用现有 `agentDecisionSchema` 做最终领域校验，保持所有业务边界一致。
- [ ] 运行 `rtk npm test -- --run tests/agent-decision.test.ts` 和 TypeScript 检查。
- [ ] 运行脚本冒烟、`rtk git diff --check`；重启服务并检查两个 HTTP 端点。

**Acceptance:** Provider schema 兼容公开的 DeepSeek strict schema 子集；非法 wire data 无法进入执行器；脚本模式未导入或调用该 schema。

### Task 3: 实现可观测的 decision invoke 与带错误反馈的单次修复

**Files:**

- Create: `src/server/agent-decision-invoker.ts`
- Modify: `src/server/agent.ts`
- Modify: `src/server/model-observer.ts`
- Modify: `src/server/server.ts`
- Create: `tests/agent-decision-invoker.test.ts`
- Modify: `tests/agent.test.ts`
- Modify: `tests/model-observer.test.ts`
- Create: `tests/server-shutdown.test.ts`

**Interfaces:**

- Produces: `AgentDecisionInvoker`、`DecisionAttempt`、`DecisionFailureStage`。
- Consumes: Task 2 wire schema/decoder、现有 `BaseChatModel` 和 `ModelObserver`。

- [x] 写 failing test：合法 tool call 能从 raw arguments 解码成 `AgentDecision`。
- [x] 写 failing tests 区分 missing tool、invalid JSON、wire schema 和 domain schema 四类错误。
- [x] 写 failing test：第一次 invalid JSON 后，第二次模型输入包含 error、issue paths 和原始 arguments，且与第一次输入不同。
- [x] 写 failing test：修复调用仍只绑定 `agent_decision`，没有 legacy/page tools。
- [x] 写 failing test：第二次失败后没有页面 Runtime request，也没有 `ready_for_submit`。
- [x] 写 failing test：大规模 malformed wire 的完整 repair feedback 不超过 12 KiB，保留 failure stage、首个 issue path 和 omitted count。
- [x] 写 failing tests：stalled ingestion 在可配置 deadline 后 abort，Agent 终态仍能完成。
- [x] 写 failing lifecycle tests：SIGTERM/SIGINT 停止接收连接，等待全局 observer drain 后退出。
- [x] 写 failing lifecycle tests：signal cutoff 后同一 observer 的 late record 与新 observer 只写本地 JSONL、不再入队远程 ingestion；cutoff 时已 pending 的请求被等待，持续 late record 不能延长 whole-shutdown budget。
- [x] 用单一 `agent_decision` tool binding 替换 structured branch 中会吞掉 parser error 的 `withStructuredOutput(... includeRaw)` pipeline。
- [x] 解析 `tool_calls`、`invalid_tool_calls` 和 `additional_kwargs.tool_calls`；原始 arguments 只用于诊断和修复输入，不直接执行。
- [x] `repair()` 追加完整 12 KiB 上限、最多 20 个 issue path 和单项 160-byte 上限的错误反馈，调用同一 invoker 一次；去掉当前相同 input 原样重放。
- [x] ModelObserver 增加 failureStage、issuePaths、rawArgumentBytes/hash；capture 开启时增加完整 raw arguments。
- [x] Langfuse generation id 由 `traceId + callIndex` 确定性生成；ModelObserver 维护 pending ingestion promises、可配置 deadline 和全局 registry，并提供正常运行的 `flush()`；signal 时 registry 原子关闭远程 enqueue 并返回 pending snapshot，server 只在固定 whole-shutdown budget 内等待该 snapshot。
- [x] 消除外层 catch 对同一 generation 的重复记录；测试重复 record 同一 callIndex 使用相同 generation id，并验证 flush 等待成功 ingestion 或在 stalled ingestion deadline 后返回。
- [x] 运行 Task 3 focused invoker、observer、server shutdown 和 structured Agent tests。
- [x] 运行脚本冒烟、TypeScript、`rtk git diff --check`；重启服务并检查两个 HTTP 端点。

**Acceptance:** 两次 provider 调用在 trace 中各有一条 generation；第二次能解释第一次错误；双重失败安全终止；Task 1 malformed fixture 转绿。

### Task 4: 为复合控件保留字段身份和候选层归属

**Files:**

- Modify: `src/shared/page-protocol.ts`
- Modify: `src/web/sdk-runtime/DomObservation.ts`
- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Modify: `src/server/model-projection.ts`
- Modify: `tests/protocol.test.ts`
- Modify: `tests/model-projection.test.ts`
- Modify: `tests/e2e/page-runtime.spec.ts`

**Interfaces:**

- Produces: optional `PageElement.control`、`PageElement.optionFor`、`ModelElement.field`。
- Consumes: composed DOM relationships、ARIA/label/placeholder、PageRuntime 最近一次已派发字段 trigger。

- [ ] 在协议测试中增加含/不含 control metadata 的向前兼容案例；旧 observation 仍能解析。
- [ ] 在 Playwright 中构造通用双字段复合 picker：两个 placeholder、共享 portal 候选层、选择后 placeholder 被值替换。
- [ ] 写 failing E2E：第一次 observe 得到两个不同 control id/label；选择第一个值后第二次 observe 保留原 label 并更新 value。
- [ ] 选择后 fixture 必须用 React 风格 replace/rerender 替换字段 HTMLElement；新节点仍需重算出相同 control id/label，禁止只验证同一节点的 WeakMap 缓存。
- [ ] 写 failing E2E：打开第二个字段后，portal 中每个 option 的 `optionFor` 都指向第二个 control id。
- [ ] 写 failing E2E：点击字段同时出现无关 tooltip/dialog/portal 时，这些元素和其后代不得获得 `optionFor`。
- [ ] 实现结构槽位身份：composed ancestor + sibling ordinal；document 变化时清理缓存。
- [ ] 优先使用原生 label/ARIA/placeholder 建立 label；只缓存有证据的初始 label，无法证明时省略。
- [ ] PageRuntime 在成功派发字段 trigger 后记录 active control hint；候选层关闭、动作失败或 document 改变时清理。
- [ ] 将 field/optionFor 投影给模型，并纳入 stable projection/delta；value 变化必须产生 changed delta。
- [ ] 运行 `rtk npm test -- --run tests/protocol.test.ts tests/model-projection.test.ts`。
- [ ] 运行 `rtk npx playwright test tests/e2e/page-runtime.spec.ts` 的定向 picker 用例。
- [ ] 运行脚本冒烟、`rtk git diff --check`；重启服务并检查两个 HTTP 端点。

**Acceptance:** Task 1 城市 fixture 不再退化成无法区分的同名文本；候选项 owner 有证据可追溯；旧 Runtime payload 与脚本模式保持兼容。

### Task 5: 在 AgentCore 强制执行安全批次边界

**Files:**

- Create: `src/server/action-batch-policy.ts`
- Modify: `src/server/agent.ts`
- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Create: `tests/action-batch-policy.test.ts`
- Modify: `tests/agent.test.ts`
- Modify: `tests/e2e/page-runtime.spec.ts`

**Interfaces:**

- Produces: `compileActionPlan()`、`CompiledActionPlan`。
- Consumes: 当前 observation、Task 2 decoded actions、Task 4 control metadata。

- [ ] 写 table-driven failing tests：两个满足 eligibility 且目标不同的 input → batch；两个原生 select → batch；readonly/disabled/combobox input → atomic；重复目标 input → atomic；input,input,click → 只 batch 前两个；click,click → 只执行第一个 atomic。
- [ ] 写 failing test：同组复合 picker 的“打开字段 A、打开字段 B”永远不会进入同一 Runtime request。
- [ ] 写 failing test：候选 option click 后的旧 actions 全部 deferred，不能使用旧 observation handle。
- [ ] 实现保守的安全前缀编译器；第一版不为任意 click 建立 batch allowlist。
- [ ] 保留 Runtime 每项派发前的 current-handle/affordance 预检；写 E2E 让第一个 input 重建第二个节点，断言第二项以 stale/not-sent 停止、batch 为 partial，且不误报全部成功。
- [ ] 在 `compileDecision()` 中使用编译器，journal 记录原始 actionCount、executedCount、deferredCount 和 boundary reason。
- [ ] deferred action 只用于可观测统计；下一轮模型必须基于最终 observation 重新规划，不能自动续跑旧列表。
- [ ] Langfuse metadata 增加 `proposedActionCount`、`executedActionCount`、`deferredActionCount`、`batchBoundary`。
- [ ] 运行 `rtk npm test -- --run tests/action-batch-policy.test.ts tests/agent.test.ts`。
- [ ] 运行脚本冒烟、`rtk git diff --check`；重启服务并检查两个 HTTP 端点。

**Acceptance:** Trace `2419...` 的首个危险 batch 在服务器侧确定性切断；稳定输入仍保留一次观察、多项执行的收益。

### Task 6: 以字段事实判断进展并停止语义循环

**Files:**

- Create: `src/server/semantic-action-progress.ts`
- Modify: `src/server/agent.ts`
- Modify: `src/server/workspace-journal.ts`
- Modify: `src/server/context-projector.ts`
- Create: `tests/semantic-action-progress.test.ts`
- Modify: `tests/agent.test.ts`
- Modify: `tests/workspace-journal.test.ts`
- Modify: `tests/context-projector.test.ts`

**Interfaces:**

- Produces: `semanticIntentFor()`、`evaluateSemanticProgress()`、run-local semantic no-progress counters。
- Consumes: Task 4 control/option ownership、before/after observations、现有 exact duplicate guard。

- [ ] 写 failing test：点击属于 control A 的 option“杭州市”，只有 control A.value 变成“杭州市”才算 changed。
- [ ] 写 failing test：候选层开关、revision 增长或装饰节点变化不能冒充字段值进展。
- [ ] 写 failing test：选择与当前值相同的 option 返回 unchanged，并保留明确 semantic intent/result 到下一轮 prompt。
- [ ] 写 failing test：字段 open 只有 expanded false→true 或新出现 owned option 才算 changed；反复点击包装层属于 unchanged。
- [ ] 写 failing test：没有 control 证据且 fingerprint 不变的不同包装层点击，连续两次后也进入 waiting_user。
- [ ] 写 failing integration test：第一次 unchanged 允许一次不同策略；第二次仍针对同一 control/value 时不派发 Runtime 并进入 `waiting_user`。
- [ ] 写 failing test：字段 value 真正变化后清除该 control 的无进展计数。
- [ ] 写 failing test：exact duplicate/rejected 后模型再次返回同一语义目标，直接走已有停止边界，不产生额外 provider 或 Runtime 调用。
- [ ] 实现 semantic intent 和 progress evaluator；保留现有 exact action guard 作为更早的低成本防线。
- [ ] Journal step 增加 semanticIntent、semanticProgress；projection 只发送最近相关结果，不发送内部 handle。
- [ ] `succeeded + unchanged` 的活动文案明确为“动作已派发但字段未变化”，避免模型把它当作完成证据。
- [ ] 运行 `rtk npm test -- --run tests/semantic-action-progress.test.ts tests/agent.test.ts tests/workspace-journal.test.ts tests/context-projector.test.ts`。
- [ ] 运行脚本冒烟、`rtk git diff --check`；重启服务并检查两个 HTTP 端点。

**Acceptance:** Task 1 city loop fixture 在有界次数内进入 waiting_user；同一字段不会发生第三次物理派发；真实字段变化不会被错误阻止。

### Task 7: 脚本兼容、E2E 与真实 Langfuse 验收

**Files:**

- Modify: `tests/maycur-expense-script.test.ts`
- Modify: `tests/e2e/runtime-injection.spec.ts`
- Modify: `tests/e2e/runtime-demo.spec.ts`
- Modify: `tests/e2e/collaboration.spec.ts`
- Modify: `tests/agent.test.ts`
- Modify: `docs/superpowers/plans/2026-09-10-agent-decision-schema-and-composite-control-stability.md`，追加 Execution Record

**Interfaces:**

- Consumes: Tasks 1–6。
- Produces: 自动化回归证据、服务健康证据、真实页面 trace 与基线对比。

- [ ] 写 Agent E2E：双字段 picker 从空表单完成两个不同值，期间不存在 click batch，字段方向保持正确。
- [ ] 写 Agent E2E：provider 首次返回非法 arguments，修复调用收到错误并成功返回 decision；页面动作只派发一次。
- [ ] 写 Agent E2E：连续格式失败进入 failed；连续字段无进展进入 waiting_user；两者都不进入 ready。
- [ ] 写脚本回归断言：ScriptedRunner 不构造 AgentDecisionInvoker、不调用模型，新增 control metadata 不改变脚本动作结果。
- [ ] 运行 `rtk npm test`。
- [ ] 运行 `rtk npm run build`。
- [ ] 运行 `rtk npm run test:e2e`。
- [ ] 运行 `rtk git diff --check`。
- [ ] 停止旧开发进程并重启 `rtk npm run dev`；确认只有一个 Web/Agent 服务实例。
- [ ] 检查 `http://127.0.0.1:5173/` 返回 200。
- [ ] 检查 `http://127.0.0.1:8000/health` 返回 200 且 Agent 可用。
- [ ] 在真实页面执行“明天去上海出差，周日回杭州”的空表单任务，不提交。
- [ ] 查询新 Langfuse trace，确认每个 generation 唯一、decision parse/repair 可见、批次边界可见、字段 semantic progress 可见。
- [ ] 将新 trace 与 `2419...` 比较：城市方向一次填写正确；无同字段第三次物理派发；记录 generation、耗时和 token 作为实测指标。`generation ≤ 10` 只由固定 mock 回归做确定性门禁，不以单次随机模型结果判定通过。
- [ ] 再执行一次会触发 malformed provider response 的固定 smoke；若自然样本未触发，使用 provider mock E2E 作为确定性证据，不重复消耗真实模型等待随机失败。
- [ ] 将命令、通过数量、健康响应、trace ID、模型调用数、token、总耗时和残余风险写入 Execution Record。

**Acceptance:** 自动化全绿；脚本模式无模型调用和行为回归；服务已重启可验证；真实 trace 不再出现危险 click batch或城市字段语义循环；格式失败具备完整证据链。

---

## 3. Test Matrix

| 风险 | 场景 | Oracle | 测试层级 |
| --- | --- | --- | --- |
| Provider schema 仍生成不兼容 union | 导出 wire JSON Schema | 无 `oneOf`/nullable/不支持关键字；属性全 required | schema unit |
| Wire 到领域转换猜测数据 | 缺字段、错误 sentinel、未知 action | `decodeAgentDecision()` 抛出确定错误，不产生 action | schema unit |
| parser error 再次丢失 | 非法 JSON tool arguments | failureStage=`invalid_json`，capture 开启时 raw 可见 | invoker/observer unit |
| “修复”仍是原样重试 | 首次 malformed、第二次 valid | 第二次输入含 raw/error；调用数恰好 2 | invoker integration |
| 修复重生成产生不可执行动作 | repair 返回失效 target、无 affordance 或禁用动作 | 当前 alias、affordance、batch policy 或安全边界拒绝；合法的新 decision 允许执行 | Agent unit |
| 两个动态字段被批量点击 | click field A + click field B | 只派发 field A atomic；B deferred | policy/Agent unit |
| 安全 batch 被全部禁用 | 两个独立输入 | 一次 batch、最终 observation 含两个 value change | Agent/E2E |
| placeholder 消失后字段身份丢失 | 选择第一个 picker 值后 observe | control id/label 不变，value 更新 | Runtime E2E |
| 候选项选到错误字段 | 打开 field B 后选 option | optionFor=B，只有 B.value 改变 | Runtime/semantic unit |
| overlay 变化冒充业务进展 | 打开/关闭候选层但值不变 | semanticProgress=unchanged | semantic unit |
| 循环保护过晚 | 模型持续修同一 control/value | 最多 2 次物理派发，随后 waiting_user | Agent integration |
| 循环保护误杀 | 第二次策略成功改变 value | 计数清零，任务继续 | Agent integration |
| exact duplicate 后继续调用模型 | 相同 observation 返回相同 action | local reject 后有界停止，无额外 Runtime | Agent unit |
| 脚本模式受 Agent schema 影响 | 现有 scripted expense flow | 模型调用 0，输出与基线一致 | unit/E2E |
| Langfuse generation 重复 | 首次 parse failure + repair | 两次 provider 调用对应两条 generation | observer/integration |
| 最终误报完成 | 最近 decision 或字段动作失败 | 不发送 ready_for_submit | Agent unit/E2E |

## 4. Per-Task Verification Template

每个 Task 完成后必须在本文件追加：

```markdown
### Task N Execution Record — YYYY-MM-DD

- RED：<测试命令与失败原因>
- GREEN：<测试命令与通过数量>
- Scripted smoke：<命令与结果>
- `git diff --check`：<结果>
- Restart：<停止旧进程、启动命令、PID/session>
- Health：5173=<状态>；8000/health=<状态>
- Langfuse trace：<适用时填写 ID，否则写不适用及原因>
- Remaining risk：<当前任务未覆盖但由后续 Task 承接的风险>
```

没有对应原始输出时不能写“已验证”；测试设计、mock 结果和真实页面证据必须分开记录。

## 5. 实施顺序与停止条件

任务严格按 1 → 7 执行。Task 1 只建立 RED 基线；Task 2–6 每次只修一个断点并完成独立验证；Task 7 才执行完整真实页面验收。

以下任一情况出现时停止当前 Task，保留测试、日志和 trace，回到根因调查：

- 需要硬编码页面字段名、城市名或差旅业务规则才能通过测试。
- 新增 control identity 无法在同一 document 生命周期稳定关联字段，或只能依赖可变 textContent。
- 安全 batch 需要在没有 observation 证据时猜测 click 是否会打开浮层。
- 格式修复需要执行正则/`jsonrepair` 后的动作才能成功。
- 第二次格式修复仍需要 legacy page tools。
- 为修复 Agent 必须改变 ScriptedRunner 或现有脚本 action wire schema。
- 真实页面仍出现同一字段第三次物理派发。
- 连续三个 Task 都需要修改本计划未列出的生产模块，说明边界判断失真，应先重新审计架构。

## 6. 明确排除范围

- 本计划不自动提交表单。
- 本计划不默认启用 DeepSeek strict Beta endpoint；wire schema 先做到兼容，再用后续独立实验决定是否开启。
- 本计划不建立通用视觉定位、截图理解或 OCR。
- 本计划不加入第二套 Agent loop 或引入 `@page-agent/core`。
- 本计划不为单个 UAT 页面编写 adapter；若通用 control 证据不足，任务应停止并保留 unsupported 证据。
- 本计划不以提示词新增更多“禁止重复”文字替代运行时边界。

## 7. Self-Review

- Root-cause coverage：覆盖最早危险 batch、字段身份丢失、无效成功、语义循环、格式错误丢失和无信息修复。
- Schema boundary：provider wire schema 与领域 schema 分离；wire 简单、领域严格；Runtime action schema不变。
- Script compatibility：协议新增字段可选；ScriptedRunner、脚本 wire action 和脚本表单流程不修改。
- Safety：自动修复结果仍需领域 schema、当前 alias、affordance 和禁用动作边界验证。
- Test oracle：每个场景都规定观察位置和可判定结果；没有用 revision、事件派发或测试设计代替业务进展。
- Efficiency：稳定 input/native select 继续批量；动态 click 只执行一个状态边界动作。
- Observability：每个 provider call 唯一，错误分类、repair、batch boundary 和 semantic progress 可在 Langfuse 追踪。
- Placeholder scan：无 TBD、TODO、未定义接口或依赖用户临场决定的实现项。
- Execution readiness：任务文件、接口、RED/GREEN 命令、健康检查、真实验收和停止条件均已明确，足以进入逐任务实施。

## 8. Execution Record

该计划已分批执行：下方保留各 Task 当天的原始执行证据。未逐项补齐历史复选框；真实 provider/Langfuse 对比和真实 Maycur UAT 不继承 mock/fixture 的通过结论。

### Task 1 Execution Record — 2026-09-10

- RED：初始 focused suite 为 112 passed、4 expected failures。review follow-up 按名称运行四个 Task 1 regression，仍为 4 failed：observer 丢弃 raw `invalid_tool_calls` 与 `additional_kwargs.tool_calls`，因此无法记录应用层 `invalid_json`；投影保留 `e1/e2` alias 但没有 `field.id/field.label`；两个候选层 trigger click 被送成 `page.execute.batch.request`；同一 `optionFor=city-origin` / `杭州市` 的无进展选择在 1 次允许派发后未进入 `waiting_user`。语义断言允许 1–2 次物理派发，以兼容现有 exact guard 的更早停止。
- GREEN：不适用。本 Task 只固化回归夹具和 RED 断点；生产实现留给 Tasks 3–6。
- Scripted smoke：`rtk npm test -- --run tests/maycur-expense-script.test.ts`，30 passed；另运行 `tests/dev-launcher.test.ts`，5 passed。
- `git diff --check`：通过。
- Restart：`rtk npm run dev`，Codex terminal session `65452`；启动器重启该项目开发进程。
- Health：5173=200；8000/health=200，响应 `{\"agentAvailable\":true}`。
- Langfuse trace：不适用；本 Task 不调用真实模型，malformed fixture 明确为 synthetic。
- Remaining risk：Task 1 仅建立证据和失败 oracle；provider wire 解码/日志持久化、field identity、batch policy 与 semantic-progress 限制尚未实现。

### Task 3 Execution Record — 2026-09-10

- RED：`rtk npm test -- --run tests/agent-decision-invoker.test.ts tests/model-observer.test.ts` 因 invoker 模块、malformed raw 层、诊断字段和 `flush()` 缺失而失败；Agent 定向用例分别证明旧 structured pipeline 未调用单一 tool binding、repair 输入未变化、终态未等待 ingestion，以及首次 provider error 没有 generation 记录。
- GREEN：invoker/observer 12 passed；Agent repair、双重失败、终态 flush、provider error 单次记录定向测试 4 passed；`rtk npm exec tsc -- --noEmit` 通过。额外 focused suite 为 120 passed、1 个 Task 6 预期 RED；该失败停在 Task 4 尚未提供 field/alias projection 的边界。
- Scripted smoke：`rtk npm test -- --run tests/maycur-expense-script.test.ts`，30 passed。
- `git diff --check`：通过。
- Restart：`rtk npm run dev`，terminal session `92145`。
- Health：5173=200；8000/health=200，响应 `{"agentAvailable":true}`。
- Langfuse trace：本 Task 未发送真实 trace；单测验证 ingestion payload 的 generation ID 由 `traceId:callIndex` 确定性生成、重复 callIndex 得到相同 ID、`flush()` 等待 pending ingestion，且完整 raw arguments 只在 capture 开启时写入。
- Remaining risk：Task 4–6 继续负责复合控件投影、动态 click batch 和字段语义无进展边界；Task 7 负责真实 provider/Langfuse E2E。标准 endpoint 未启用 DeepSeek strict Beta。

#### Review fix round 1

- RED：1,000 条 malformed action 生成的 repair feedback 为 1,602,120 bytes；never-settling fetch 使 observer/Agent 的 200 ms race 返回 `timed-out`；server lifecycle 测试因缺少 signal drain API 失败。
- GREEN：repair feedback 完整上限 12 KiB，issue path 最多 20 条且每条 160 bytes；observer/Agent stalled ingestion 在可配置 deadline 后 abort 并完成；SIGTERM/SIGINT 均停止 server、等待全局 observer registry drain 后 exit。invoker/observer/shutdown 16 passed，Agent Task 3 定向生命周期 5 passed，TypeScript 通过，scripted smoke 30 passed，`git diff --check` 通过。
- Restart：`rtk npm run dev`，terminal session `85042`；Health：5173=200，8000/health=`{"agentAvailable":true}`。
- Contract：保持标准 endpoint 的非 strict Beta binding；generation ID 继续为 64-character SHA-256；raw arguments 继续只在 capture 开启时完整写入。

#### Review fix round 2

- RED：旧 `flushAll()` 对活跃 observer 调用 live `flush()`；existing WebSocket/run 在 signal 后持续 `record()` 时会不断扩展 pending set，且 cutoff 后才活跃的第二 observer 又不在原 observer snapshot 中，因此 shutdown 没有稳定覆盖边界。
- GREEN：signal handler 现在同步执行 remote-ingestion cutoff 并取得 immutable pending promise snapshot；同一 observer 的 late record 和 cutoff 后新 observer 仍追加本地 JSONL，但不启动或入队远程 ingestion。server 在固定 whole-shutdown budget（默认 2000 ms，可测试注入）内只等待 cutoff snapshot，随后 exit；每个请求原有 deadline 和正常 Agent `flush()` 行为保持不变。
- Tests：SIGTERM/SIGINT 均验证 pre-cutoff request 在 release 前阻止 exit、late local records 被保留且 remote fetch 未调用；持续 late recording + never-settling covered request 验证 whole-shutdown budget 内 exit。invoker/observer/shutdown 17 passed，Agent Task 3 定向生命周期 5 passed，TypeScript 通过，scripted smoke 30 passed，`git diff --check` 通过。
- Restart：`rtk npm run dev`，terminal session `17965`；Health：5173=200，8000/health=`{"agentAvailable":true}`。

### Task 4 review fix round 2 — verified ownership

Replaced the vacuous owner assertion with `{options, controlId}` and exact equality to `[controlId, controlId]`; options are created only inside the trigger click handler. The test also proves the hint is consumed on the next observation. The negative fixture checks both existing repeated options and newly created dialog/tooltip options remain unowned. The replacement fixture proves distinct control IDs and label/value retention after node replacement. All three tests use typed `runtimeModulePath` imports.

RED: 1 passed, 2 failed (hint persisted; existing options incorrectly owned). GREEN after snapshotting known options and consuming the hint once: picker Playwright 3 passed, 0 failed; protocol/model Vitest 33 passed; `rtk npx tsc --noEmit` clean. These results supersede prior incomplete ownership validation claims.

`clearActiveControl()` clears the known-option snapshot as well as the ID; failed clicks invoke it. A replaced document root clears the control caches and hint. The inferred owner path requires a newly observed visible option with at least two visible role=option siblings, excluding dialog/alertdialog/tooltip ancestry. Explicit aria-controls ownership remains supported.

### Task 5 Execution Record — 2026-09-10

- RED：新 policy/E2E 断言在实现前失败：安全前缀没有独立编译器，Runtime 将包含 stale 项的完整结果误报为 `succeeded`。
- GREEN：新增 `tests/action-batch-policy.test.ts` 10/10；`tests/page-runtime.test.ts` 32/32；替换节点 Playwright E2E 1/1；脚本冒烟 30/30；`rtk npx tsc --noEmit` 和 `rtk git diff --check` 通过。
- Files：新增 `src/server/action-batch-policy.ts`、`tests/action-batch-policy.test.ts`、`.superpowers/.../task-5-report.md`；修改 `src/server/agent.ts`、`src/web/sdk-runtime/PageRuntime.ts`、`src/server/workspace-journal.ts`、`src/server/model-observer.ts`、`tests/e2e/page-runtime.spec.ts`。
- Runtime：重启 `rtk npm run dev`，Codex terminal session `47972`；5173=200；8000/health=200，响应 `{"agentAvailable":true}`。
- Remaining risk：较宽 Agent suite 仍保留 Task 6 城市语义进展 RED；Task 5 未修改 semantic loop 或 provider invoker。无真实 Langfuse trace。

#### Task 5 review fix round 1

- 修正 batch metadata：`executedCount` 只统计 `status=succeeded && dispatch=sent`；stale/not-sent 结果保留在逐项 evidence，并以 `attemptedCount` 单独记录；未尝试的后缀才计入 `deferredCount`。
- 回归覆盖首项 sent success、次项 stale/not-sent 与 aggregate `partial`。
- 验证：policy/PageRuntime 42 passed；定向 Agent batch 3 passed；stale-node Playwright E2E 1 passed；scripted smoke 30 passed；TypeScript、`git diff --check` 通过。重启 terminal session `3180`，web/health 均 200 且 `agentAvailable=true`。Task 6 city semantic-progress RED 保持不变。

### Task 7 Execution Record — 2026-09-10

- RED：Task 7 scripted metadata regression was absent; existing deterministic Agent fixtures already covered dual picker, malformed repair, and failed/waiting terminal behavior.
- GREEN：`rtk npm test` — 427 passed, 2 skipped; `rtk npm run build` — passed (build-output 2/2); `rtk npm run test:e2e` — passed; `rtk git diff --check` — passed. Targeted scripted test: 31 passed.
- Scripted smoke：control metadata compatibility test confirms identical actions/activity and no model/invoker path.
- Restart：stopped prior Vite/tsx processes and ran `rtk npm run dev`, terminal session `30024`.
- Health：5173=200；8000/health=200，`{"agentAvailable":true}`。
- Langfuse trace：不适用；本次未提交真实模型/UAT，未伪造 trace、token、耗时或 generation 指标。Malformed repair and generation bounds remain covered by fixed mock tests.
- Remaining risk：需要授权的真实页面任务“明天去上海出差，周日回杭州”及 Langfuse trace 对比（baseline `2419...`）尚未执行；需人工浏览器边界时保留为 UAT 待办。

### Task 7 review follow-up — 2026-09-10

- Added deterministic browser tests for batch-result handling and failed/waiting terminal rendering.
- `rtk npx playwright test tests/e2e/runtime-injection.spec.ts --project=chrome`: 8 passed, 0 failed.
- Real provider/Langfuse validation remains pending and is not represented as passed evidence.

### Task 7 final gate follow-up — 2026-09-10

Typed dynamic imports fixed for runtime-injection E2E. Build and unit suite pass (427 passed, 2 skipped); targeted Playwright reports 8 passed. Full Playwright command exits successfully without emitting a summary in this environment. Real provider/Langfuse UAT remains pending.

### Task 7 password redaction follow-up — 2026-09-10

`DomObservation.controlFor` now redacts password values as `[redacted]`. Focused Playwright password test passed 1/1; build and diff check passed. Real Langfuse/UAT remains pending.
