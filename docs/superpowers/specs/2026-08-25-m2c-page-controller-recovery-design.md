# M2c：通用 PageController 与可恢复执行设计

- 日期：2026-08-25
- 状态：历史设计；通用 PageController 的剩余可靠性、复合控件与执行闭环由 [M2D 设计](2026-08-26-m2d-page-controller-parity-design.md) 承接
- 前置：M2a 零侵入 Runtime、M2b 浮动协作入口，以及 [Page-Agent 与 Midscene SDK 页面能力调研](../../research/2026-08-25-page-agent-midscene-sdk-capability-research.md)

## 1. 目标

将当前 SDK Runtime 从“可调用少量 DOM 工具的 Demo”提升为通用、无业务语义的页面能力层；同时让服务端 `AgentCore` 对可确定的页面局部失败进行观察、重规划和有限恢复。

M2c 的对齐对象是 [Page-Agent `PageController`](https://github.com/alibaba/page-agent/tree/main/packages/page-controller)，而不是其浏览器内 `PageAgentCore`、默认 Panel 或浏览器扩展。SDK 不持有 LLM、`FormSession`、平台名、字段编码或业务规则；所有 Agent 推理循环仍在服务端 `AgentCore`。

> 说明：M2C 记录协议去业务化、结果分类及基础恢复的已确认决策。后续针对复合控件、动态 `availableActions`、容器滚动、`focus`、`ExpectedEffect` 和有界恢复的统一演进，已移至 M2D；不得同时执行两份计划来改造同一个 Controller。

完成后，用户描述中的“高铁票”不会被 SDK 映射为任何业务类别；SDK 只会返回当前 DOM 的真实候选、控件状态和动作结果。AgentCore 依据用户任务与这些事实决定下一步，或请求用户确认。

### 1.1 实施后的边界修订（2026-08-26）

实现以 [Remove Demo-Specific Execution](../plans/2026-08-26-remove-demo-cheats.md) 为准：`AgentCore` 只持有 `RuntimeSession` 和通用页面工具；Agent 模式只接收 `taskInput`。Demo `FormSession` 及费用字段映射移到服务端 `src/demo/maycur-expense-script.ts`，通过窄 `ScriptExecutionPort` 执行，绝不回流 SDK IIFE。`runtime-scenario` URL 参数不构成 Runtime 行为。

## 2. 已确认边界

### 2.1 必须实现

1. 优先借鉴或选择性复用 Page-Agent 的 DOM 抽取、交互元素判断、索引、点击、输入、原生选择和滚动实现；仅在 SDK 契约需要时做最小改造。
2. 对齐其可见性、顶层元素、ARIA/原生控件、React 输入兼容与每步重新观察的能力。
3. 扩展为结构化、无业务的 `PageObservation`，包含原生 `<select>` 的真实候选与标准控件状态。
4. 将 `rejected`、`stale`、`blocked`、`uncertain` 区分开；只有真正无法确认副作用的情况才为 `uncertain`。
5. AgentCore 对 `rejected/stale` 进行有限 ReAct 恢复，对 `blocked/uncertain` 保持安全边界。
6. 将 `FormSession`、`fieldBinding`、`session.patch` 业务语义移出 SDK Runtime 协议。
7. Scripted 与 Agent 共用同一 SDK `PageAction` 执行面和 `PageActionResult`，不产生两套宿主操作链路。

### 2.2 明确不做

- SDK 内 LLM、Page-Agent `PageAgentCore`、Prompt、默认 Panel、`execute_javascript` 或浏览器扩展；
- 跨域/嵌套 iframe、多 tab、截图、坐标视觉定位、Canvas 与原生 App 自动化；
- 私有 Select、TreeSelect、DatePicker、虚拟列表、富文本的确定性 driver；
- 自动提交、删除、上传附件，或任何 Maycur/费用报销字段规则；
- M3 的真实 Maycur Adapter 实现。

## 3. Page-Agent 复用策略

### 3.1 以 PageController 为实现基线，选择性复用

M2c 以 `@page-agent/page-controller@1.12.2` 的源码、行为和测试思路为基线，但**不强制把它作为 SDK 的运行时依赖**。SDK 保留自己的 `PageControllerPort`，因为它需要：短期 `ElementHandle`、结构化 observation、WebSocket 工具协议、用户接管和零业务边界；这些并不是 Page-Agent 的公开 Controller 契约。

Page-Agent 已成熟验证、应优先借鉴或在保持 MIT 版权声明前提下选择性移植/改造的实现包括：

- `getBrowserState()`：刷新 DOM tree，输出 URL、标题、滚动信息和按索引简化后的 HTML；
- `clickElement()`：滚动、命中检查、合成 pointer/mouse 事件及 `click()`；
- `inputText()`：原生 value setter、`input` 事件与 React 兼容处理；
- `selectOption()`：按原生 option 文本精确选择；
- 纵向/横向滚动、元素可见性、ARIA/原生控件与同源 iframe 的通用 DOM 处理。

实施时按以下优先级取舍，而不是自由重写：

1. 现有 `SameDocumentController` 行为已等价且足够时，保留并补测试；
2. Page-Agent 的独立 DOM/动作实现可直接满足 SDK 协议时，以保留版权声明的方式选择性复用；
3. 因 SDK 的 `ElementHandle`、结构化 snapshot 或用户接管语义需要变化时，在同一算法基础上做最小改造，并写出与 Page-Agent 行为对齐的回归测试；
4. 不为“看起来更通用”另造一套交互识别、事件派发或滚动策略。

Page-Agent 依据见：[PageController](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/PageController.ts)、[DOM 抽取](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/dom/index.ts)、[原子动作](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/actions.ts)。

### 3.2 SDK 所需的最小扩展

现有公开 `PageController` 只返回简化 HTML，并把 `index -> DOM node` 映射保存在私有成员中；它不足以让外部 SDK 安全获得原生 select 的 `value/disabled` 等结构化事实。M2c 不以字符串解析绕过这一限制，而是在 SDK 自有的 PageController 中沿用 Page-Agent 的同一轮 flat-tree/index 建模，直接产生下列只读 snapshot：

```ts
type InteractiveElementSnapshot = {
  index: number
  tagName: string
  role?: string
  accessibleName?: string
  value?: string
  state: {
    disabled?: boolean
    readOnly?: boolean
    checked?: boolean
    selected?: boolean
    expanded?: boolean
    required?: boolean
  }
  choices?: Array<{ text: string; value: string; disabled: boolean }>
}

controller.getInteractiveElementSnapshots(): Promise<InteractiveElementSnapshot[]>
```

该方法必须与本次 observation 的同一 flat tree 和 index map 共用生命周期；`choices` 只从映射到的原生 `HTMLSelectElement.options` 读取。它不接收 `FormSession`、不接受 CSS selector、不过滤/解释任何业务文本。若直接移植 Page-Agent 的源码片段，保留原始版权和 MIT 许可；每次调整先以 Page-Agent 的已知交互语义为回归基线。

`enableMask` 保持关闭：Page-Agent 的 mask 会阻塞用户输入，而本项目必须允许用户接管。现有 Shadow DOM 浮框继续由本项目负责。

## 4. SDK 通用能力模型

### 4.1 PageObservation

`PageObservation` 只描述当前页面事实。`accessibleName` 仅可由 `aria-label`、关联 label、原生 name/title/placeholder 或 Page-Agent 输出的邻近可见文本推导；不能从业务字典补全。

```ts
type PageElement = {
  handle: ElementHandle
  role?: string
  accessibleName?: string
  value?: string
  state?: {
    disabled?: boolean
    readOnly?: boolean
    checked?: boolean
    selected?: boolean
    expanded?: boolean
    required?: boolean
  }
  choices?: Array<{
    text: string
    value: string
    disabled: boolean
  }>
}

type PageObservation = {
  page: PageIdentity
  state: 'ready' | 'loading' | 'blocked'
  content: string
  elements: PageElement[]
  validationErrors: Array<{ message: string }>
}
```

`fieldBinding` 被删除；不再从 SDK 发送 `fieldCode` 或 `lastWriter`。用户接管是 `ElementHandle` 和 page revision 级事实，由 AgentCore 自己关联其内部执行状态。

### 4.2 覆盖范围

| 类别 | M2c 能力 | 保证 |
| --- | --- | --- |
| input / textarea | value、placeholder、type、disabled/readOnly；上游 React 兼容输入；回读 | 原生与语义化输入 |
| 原生 select | 当前值和 `choices`；以 `choices[].text` 精确选择；change 后回读 | 原生 `<select>` |
| checkbox / radio | checked/disabled/required；以 click 执行、以观察验证 | 标准原生/ARIA 状态 |
| button / link / label | 可访问名称、禁用态、可见性、点击 | 一次原子交互 |
| contenteditable | Page-Agent 已有的通用输入路径 | best-effort；复杂编辑器不承诺 |
| ARIA combobox/listbox/menu/tab/dialog | role 及标准 aria state；点击/输入/滚动后重新观察 | 只保证事实观察与原子动作 |
| modal / 同源单层 iframe | Page-Agent 顶层、可见性与同源 DOM 范围 | 当前可见交互层优先 |
| Canvas、虚拟列表、私有控件 | click/input/scroll best-effort | 无确定性保证，M3 再由 driver 处理 |

SDK 保留现有 `click | input | select | scroll` 四个 `PageAction`。不因 M2c 引入 `setChecked`、`openModal`、`fillField` 等专用动作；checkbox/radio 使用 click 与状态回读，复杂控件使用原子动作组合。

### 4.3 Active Surface

每次 `observe` 都以当前顶层可见交互层为准。打开 Dialog/Modal 时，背景交互元素不出现在可操作 `elements` 中；页面或 Modal 变化后所有旧 handle 失效。该逻辑复用 Page-Agent 的顶层/可见性判定，不由宿主注册页面规则。

## 5. 动作结果与服务端恢复

### 5.1 结果协议

Runtime 协议升到 `protocolVersion: 3`，新增并严格区分：

```ts
type PageActionResult =
  | { status: 'succeeded'; message: string; observation: PageObservation }
  | {
      status: 'rejected'
      message: string
      failure: {
        code:
          | 'OPTION_NOT_AVAILABLE'
          | 'ELEMENT_NOT_INTERACTABLE'
          | 'ELEMENT_TYPE_MISMATCH'
          | 'VALUE_NOT_APPLIED'
      }
      observation: PageObservation
    }
  | { status: 'stale'; message: string; observation: PageObservation }
  | { status: 'blocked'; message: string; observation: PageObservation }
  | { status: 'uncertain'; message: string; observation: null }
```

- `rejected`：可证明动作没有生效，如 option 不存在、元素类型不匹配或值未应用；SDK 重观察后返回。
- `stale`：handle 来自旧 observation；SDK 重观察后返回。
- `blocked`：通用安全策略禁止的最终提交、删除、上传等动作；SDK 不执行。
- `uncertain`：可能已部分产生副作用、无法通过 DOM 确认；不自动重试。

### 5.2 Agent 模式的 ReAct 规则

AgentCore 是唯一恢复决策者：

```text
observe → LLM 选 PageAction → SDK execute
  succeeded → 下一步
  rejected  → 失败事实 + 新 observation 写回工具历史 → LLM 重规划
  stale     → Core 重新 observe → LLM 用新 handle 重规划
  blocked   → waiting_user
  uncertain → 暂停并要求用户接管/确认
```

恢复约束：

1. `select` 的动作值只能等于当前目标 `choices[].text`；直接复用 Page-Agent 的文本精确匹配，而不另行发明按 option value 写入的执行路径。
2. 收到 `rejected` 后，禁止模型重复相同 action、target 和 value。
3. 同一 target 连续可恢复失败上限为 2；超过后发送既有 `candidate.request` 或以明确原因进入 `waiting_user`。
4. 过程面板只显示可验证摘要：观察、动作、结果、重新观察、等待用户；禁止传递或展示隐藏推理链。

### 5.3 Scripted 模式

Scripted 不调用 LLM。`FormExecutionCore` 将既有 `FormSession` 编译为 `CompiledStep`，每步包含通用 `PageAction` 和验证条件：

```ts
type Verification =
  | { kind: 'value'; expected: string }
  | { kind: 'selected'; expected: string }
  | { kind: 'checked'; expected: boolean }
  | { kind: 'surface'; expected: 'modal-open' | 'modal-closed' }
```

`rejected/stale` 时，Adapter 可基于最新 observation 重新解析一次同一意图；不能改变 `FormSession` 的值。仍不能验证时进入 `waiting_user`，而不是试填其他业务值。

## 6. FormSession 与 Runtime 协议拆分

### 6.1 Runtime V3 不携带业务会话

SDK 与 AgentCore 的 WebSocket 只传通用页面能力和运行控制：

```ts
type RunStart =
  | { type: 'run.start'; mode: 'agent'; taskInput: string; model: ModelId; thinking: boolean }
  | { type: 'run.start'; mode: 'scripted'; runRef: string }
```

`page.register` 不再包含 execution payload；`session.assigned(session)` 改为只读 `task.status`；`session.patch` 不再下发 SDK。SDK 不导入或校验 `FormSession` 类型和 schema。

### 6.2 Demo 与生产的 Scripted 启动

为保留浮框粘贴 JSON 验证脚本的 Demo 体验，新增仅开发环境启用的服务端端点：

```text
SDK 将原始 JSON 文本转发给 POST /demo/scripted-runs
  → AgentCore 解析/校验 FormSession、创建 ScriptExecutionRun
  → 返回不透明 runRef
  → SDK 通过 WebSocket 发送 run.start { mode: 'scripted', runRef }
```

SDK 不解析 JSON 内容，仅处理“非空输入/服务端错误”。生产环境由 Main Agent 或 ADP 在服务端创建 `ScriptExecutionRun` 并提供 `runRef`；SDK 只接收并上送该引用。

### 6.3 Adapter 边界

一个平台 Adapter 包有两种独立入口：

```text
platform-adapter
├─ core entry：FormSession + PageObservation → CompiledStep[]
└─ web entry：复杂组件的 PageController/driver 增强
```

Core entry 运行在 FormExecutionCore，保留字段、来源、置信度和业务验证；web entry 可由 SDK 按需加载，但只能扩展通用 DOM 行为，不能让 SDK 核心解释平台字段。M2c 仅定义这个缝，不实现 Maycur Adapter。

## 7. 用户接管、安全与隐私

### 用户接管

用户真实输入触发 takeover 后，SDK 上报当前 page revision；AgentCore 暂停并废弃所有旧 handle。恢复必须先 observe，再重新编译或重规划；不得继续发旧 handle，也不得覆盖用户刚修改的值。

### 安全和最小化

- 始终掩码密码输入，不将 SDK 自己的 Shadow DOM 纳入观察；
- 排除不可见和被当前顶层遮挡的元素；
- 提交、删除、上传等通用高风险动作保持 `blocked`；
- 活动和审计记录只保留动作摘要、状态、失败码和 observation revision，不保留完整敏感 DOM 或模型隐藏推理；
- 可选的 DOM 掩码/黑名单仅是通用 PageController 配置或后续 Adapter 配置，不能要求宿主为每个字段改造。

## 8. 验收与测试

### 单元/协议测试

1. Page-Agent snapshot 到 V3 `PageObservation` 的映射：原生 select 的 choices、input 状态、checkbox/radio 状态、ARIA state 和无 accessibleName 情况。
2. 旧 handle 返回 `stale`；不存在的 option 返回 `rejected + OPTION_NOT_AVAILABLE`；异常副作用才返回 `uncertain`。
3. V3 schema 拒绝 `fieldBinding`、`FormSession`、`session.patch` 和所有未知业务字段。
4. SDK 的 IIFE 构建产物不包含 `FormSession` schema、`fieldCode`、`maycur-demo` 或 Demo 费用字段字符串。

### AgentCore/Scripted 测试

1. Agent 工具序列在第一次错误 select 后读取 `rejected` 与 choices，第二次选择真实候选，任务继续而非 `task.failed`。
2. 相同 action/target/value 第二次重复被 AgentCore 拒绝；连续两次可恢复失败转为 `waiting_user`。
3. Scripted 的重新解析只改变 handle，不改变原始 FormSession 值；验证失败进入 `waiting_user`。
4. takeover 后旧 handle 永远不可执行，恢复从新 observation 开始。

### E2E/手工验收

1. `/runtime` 和书签 IIFE 都由 V3 Runtime 驱动，浮框、收起/恢复、Agent/Scripted 输入体验不回归。
2. 真实模型手工冒烟：给出包含真实页面候选与不完全一致描述的任务，观察 Agent 修正选择并停在“由用户提交”；该检查不进入 CI。
3. Web 与 App/H5 同 document 全屏 Modal 均验证当前表面优先、顺序保存回主表和用户接管。

## 9. 迁移与完成标准

M2c 是 Demo 内 V2 → V3 的原子升级：服务端、IIFE、Runtime Client 与测试一起升级；不维护双协议。M1 Harness 的 V1 协议保持独立回归范围，不迁入 V3。

M2c 完成的标志是：SDK 以 Page-Agent Controller 为基础提供无业务的 DOM observation/action；AgentCore 能从可恢复失败中重规划；Scripted 能以 Core/Adapter 保持确定性；SDK Runtime 协议与构建产物均不再含 FormSession 或平台字段语义。
