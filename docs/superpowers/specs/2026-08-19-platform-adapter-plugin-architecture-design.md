# Platform Adapter 轻量插件架构设计

- 日期：2026-08-19
- 状态：设计已确认，待实现计划
- 适用范围：AI Page JS SDK 的真实宿主页面执行轨
- 研究依据：[DeepSeek Harness 插件架构调研](../../research/2026-08-19-deepseek-harness-plugin-architecture.md)
- 关联设计：[AI + GUI + Voice 单据协作产品方向设计](./2026-08-12-ai-gui-voice-product-direction-design.md)

## 1. 背景

JS SDK 需要同时满足两类目标：

- 对陌生 Web 表单保持 Page Agent 式的通用 DOM 感知和操作能力；
- 对每刻等已知业务平台逐步沉淀页面结构、错误语义和复杂组件经验，提高执行稳定性。

如果把每刻逻辑直接写入 SDK，SDK 会持续膨胀，平台页面变化也会迫使 SDK 一起发布。如果为每张表单编写独立脚本，又会重回高成本、低复用的适配模式。

因此，本期在 SDK Core 和宿主页面之间增加可独立发布的 Platform Adapter。SDK 只负责加载与调用，平台知识由 Adapter 包维护。Adapter 未命中或不可用时，继续使用 Generic DOM Runtime。

## 2. 设计目标

P0 需要实现：

1. SDK Core 不包含 Maycur 专用逻辑。
2. Maycur Adapter 与 SDK 位于同一仓库，但作为独立 package 构建和发布。
3. Adapter 在第一次页面观察前懒加载，同一 SDK 实例只加载一次。
4. 同一 SDK 实例最多激活一个 Platform Adapter。
5. Adapter 只补充平台知识，不取代 Generic DOM Runtime。
6. Adapter 加载或观察失败时可以安全降级。
7. 页面动作结果不确定时不得自动重复执行。
8. Adapter 不能绕过 SDK 的消息安全和动作安全边界。

## 3. 非目标

P0 不建设：

- 通用插件市场或插件管理后台；
- 远程 Adapter Registry；
- 插件依赖图和通用依赖注入容器；
- 多个 Platform Adapter 的优先级与冲突仲裁；
- 任务执行中的 Adapter 热更新；
- Agent 生成、下载或运行插件代码；
- 第三方 Adapter 安全沙箱；
- Form Profile 自动生成和版本同步；
- 完整的 Maycur 组件 Driver 库。

对外能力应称为“插件化、独立发布、按需加载”，不承诺运行中无损热插拔。

## 4. DeepSeek Harness 的借鉴边界

DeepSeek Harness 的插件能力建立在稳定的插件入口、生命周期实例、可逆 Effect 和显式依赖之上。它并不意味着任意第三方代码可以被安全热插拔；普通插件主要在启动阶段装配，动态扩展也不构成安全沙箱。

本项目只借鉴以下原则：

- 插件只依赖稳定、版本化的 Core Contract；
- 插件加载失败不能污染当前运行时；
- 插件能力必须有明确边界；
- Core 必须保留不可绕过的安全规则；
- 独立发布不等于允许加载任意远程代码。

由于 P0 只有一个插件类型和一个活跃 Adapter，不引入 Fiber、Service Container、事件瀑布、配置树或 HMR。

## 5. 总体架构

```mermaid
flowchart TB
    HOST["宿主页面"]
    SDK["JS SDK Core"]
    LOADER["Platform Adapter Loader"]
    GENERIC["Generic DOM Runtime"]
    ADAPTER["Maycur Adapter"]
    UI["AI iframe / 任务条 / 字段标记"]
    AGENT["AgentCore"]

    HOST --> SDK
    SDK --> LOADER
    SDK --> GENERIC
    LOADER --> ADAPTER
    GENERIC --> ADAPTER
    SDK --> UI
    SDK <--> AGENT
```

### 5.1 JS SDK Core

SDK Core 负责：

- 通用 DOM Observation；
- 通用 click、input 和 scroll；
- Observation 版本和临时元素句柄；
- AI iframe、语音入口、任务条和字段标记；
- AgentCore 消息协议；
- 用户接管；
- Adapter 懒加载、契约校验和降级；
- Safety Gateway；
- 页面动作的技术结果证据。

### 5.2 Platform Adapter

Maycur Adapter 负责：

- 判断当前页面是否为可处理的每刻页面；
- 识别主表、子表 Modal 和活动层；
- 补充每刻 DOM 的字段及动作语义；
- 识别 loading、动画和页面稳定信号；
- 提取可见校验错误；
- 在真实失败数据证明有必要时，提供少量专用组件动作。

Adapter 不负责：

- FormSession 和业务字段决策；
- 费用制度、预算或候选选择；
- 整单业务正确性判断；
- 整单提交、审批、付款或删除；
- 保存 Token、Cookie 或业务接口凭证。

### 5.3 AgentCore

AgentCore 继续负责：

- FormSession；
- MCP 业务数据查询；
- 页面动作规划和重新规划；
- 业务结果判断；
- 候选确认和用户询问；
- 任务历史、暂停、继续和恢复。

## 6. P0 Adapter Contract

P0 采用无状态、双 Hook 协议：

```ts
interface PlatformAdapterModule {
  manifest: {
    id: string
    version: string
    apiVersion: 1
  }

  /** 返回 null 表示当前页面不匹配。 */
  observe(
    raw: RawObservation,
    context: AdapterContext
  ): AdapterObservationPatch | null

  /** 仅在存在专用平台动作时实现。 */
  execute?(
    action: PageAction,
    context: AdapterContext
  ): Promise<
    | { handled: false }
    | { handled: true; result: PageActionResult }
  >
}

interface AdapterContext {
  signal: AbortSignal
  resolveElement(handle: ElementHandle): Element | null
}
```

### 6.1 无状态约束

P0 Adapter 不得：

- 自行创建长期 MutationObserver；
- 注册全局事件监听器；
- 注入长期样式；
- 创建长期定时器；
- 持有跨 Observation 的 DOM 引用。

因此，P0 不需要 `activate()`、注册中心和 `dispose()`。如果首个真实需求确实需要长期资源，再增加可选生命周期 Hook。

### 6.2 `observe()`

`observe()` 在 Generic Runtime 的原始观察结果上增加平台事实：

```ts
{
  pageContext: {
    type: 'subform_modal',
    activeLayer: 'modal-3'
  },
  semanticPatches: [
    {
      elementId: 'el-12',
      role: 'combobox',
      label: '所属项目'
    }
  ],
  pageState: {
    busy: false,
    stable: true
  },
  visibleErrors: [
    {
      elementId: 'el-12',
      message: '请选择项目'
    }
  ]
}
```

Adapter 只能补充页面事实，不能删除 Generic Runtime 已观察到的元素，也不能把页面错误解释成业务结论。

### 6.3 `execute()`

`execute()` 只处理 Adapter 明确支持的特殊动作。

```ts
{ handled: false }
```

表示 Adapter 不支持该动作，SDK 随后调用 Generic Runtime。

```ts
{
  handled: true,
  result: {
    status: 'succeeded',
    evidence: {
      valueChanged: true
    }
  }
}
```

表示 Adapter 已经处理该动作。无论结果成功还是失败，SDK 都不能再次用 Generic Runtime 补做同一动作。

## 7. 加载方式

宿主在初始化 SDK 时提供 JavaScript 加载函数：

```js
sdk.init({
  iframeSrc: '...',
  platformAdapter: {
    load: () =>
      import('https://static.maycur.com/adapters/maycur-v1.mjs')
  }
})
```

SDK 不接受 Agent、iframe 或后端消息提供的 Adapter URL。加载来源由宿主集成代码控制，并受宿主 CSP 和发布流程约束。

Adapter 在第一次页面观察前加载，同一 SDK 实例缓存同一个 Promise：

```ts
adapterPromise ??= config.platformAdapter
  .load()
  .then(validateAdapter)
  .catch(() => null)
```

P0 只校验：

- Module 包含 Manifest；
- `apiVersion === 1`；
- `observe` 是函数；
- `execute` 不存在或为函数。

不引入 SemVer Range、依赖解析和远程 Registry。

## 8. 观察与动作时序

```mermaid
sequenceDiagram
    participant Agent as "AgentCore"
    participant SDK as "JS SDK Core"
    participant Adapter as "Platform Adapter"
    participant Generic as "Generic DOM Runtime"
    participant Page as "宿主页面"

    Agent->>SDK: observe()
    SDK->>SDK: ensureAdapterLoaded()
    SDK->>Generic: observeRaw()
    Generic->>Page: 扫描当前 DOM
    Page-->>Generic: DOM 状态
    Generic-->>SDK: RawObservation
    SDK->>Adapter: observe(raw, context)
    Adapter-->>SDK: Patch 或 null
    SDK-->>Agent: Standard Observation

    Agent->>SDK: execute(action)
    SDK->>SDK: Safety Gateway
    SDK->>Adapter: execute?(action, context)
    alt Adapter 已处理
        Adapter-->>SDK: handled:true + result
    else Adapter 未处理
        Adapter-->>SDK: handled:false
        SDK->>Generic: execute(action)
        Generic->>Page: 通用 DOM 动作
        Page-->>Generic: 技术结果
        Generic-->>SDK: result
    end
    SDK-->>Agent: 技术证据
    SDK->>SDK: 下一轮重新观察
```

## 9. 失败与降级

| 场景 | SDK 行为 |
|---|---|
| Adapter 加载失败 | 当前 SDK 实例使用 Generic Runtime，不自动重试 |
| `apiVersion` 不兼容 | 拒绝启用，使用 Generic Runtime |
| `observe()` 抛错 | 当前 document 禁用 Adapter，使用 Generic Runtime |
| 新 document 加载 | 重新允许 Adapter 参与观察 |
| `execute()` 返回 `handled:false` | 使用 Generic Runtime 执行 |
| `execute()` 明确返回失败 | 返回失败证据，不再补做 |
| `execute()` 抛错或超时 | 结果标记为不确定，暂停任务，不自动补做 |

SDK 只维护以下状态：

```ts
type AdapterStatus =
  | 'not_loaded'
  | 'ready'
  | 'disabled_for_document'
  | 'unavailable'
```

不建设重试器、熔断器或插件恢复状态机。

## 10. 安全边界

Platform Adapter 与 SDK 运行在同一页面 Realm，能够接触宿主 DOM，因此必须被视为受信任的一方代码，而不是安全隔离的第三方扩展。

P0 必须满足：

1. Adapter 只能由宿主初始化时提供的 `load()` 加载。
2. Agent、iframe 和后端消息不能修改加载函数。
3. 一个 SDK 实例最多加载一个 Adapter。
4. Adapter 不能绕过 SDK Safety Gateway。
5. Adapter 的风险提示只能提高风险，不能降低 Core 已定义的风险。
6. 整单提交、审批、付款和删除继续由 Core 禁止。
7. Adapter 不接收 Token、Cookie 或业务接口凭证。
8. Adapter ID、版本和状态写入诊断信息。

现有 `postMessage` 通道在接入页面动作前必须增加：

- `event.origin` 白名单；
- `event.source === iframe.contentWindow`；
- 协议版本；
- Session ID 和 Request ID；
- 消息类型白名单；
- 参数结构校验；
- 对插件 URL、代码和加载指令的显式拒绝。

Adapter 状态通过现有 SDK 消息通道返回，不增加通用事件总线。

## 11. 仓库与发布

P0 使用同一仓库、独立 package：

```text
packages/
├── sdk-core/
│   ├── Adapter API
│   ├── Manifest 校验
│   └── Generic Runtime
└── adapter-maycur/
    ├── observe
    ├── 可选 execute
    └── fixtures/tests
```

构建产物独立：

```text
maycur-ai-page-sdk.js
maycur-ai-page-adapter-maycur.mjs
```

SDK 团队维护 Adapter API、加载、降级与安全边界；每刻集成或前端研发维护 Maycur Adapter。每刻页面变化只发布 Adapter，Adapter API 变化才升级整数 `apiVersion`。

P0 不单建 `adapter-contract` package。协议和校验器由 `sdk-core` 导出；出现第二个仓库或外部团队需要独立引用时再拆分。

## 12. 测试策略

### 12.1 SDK 契约测试

覆盖：

- Manifest 和 Hook 结构校验；
- Adapter Promise 只创建一次；
- 加载失败和版本不兼容降级；
- `observe()` 错误按 document 禁用；
- `handled:false` 进入 Generic Runtime；
- Adapter 已处理或结果不确定时不重复执行。

### 12.2 Adapter Fixture 测试

使用脱敏、最小化的 DOM Fixture 覆盖：

- 主表；
- 子表 Modal；
- loading；
- 页面校验错误；
- 首个由真实失败数据证明必要的复杂组件。

### 12.3 真实页面 Spike

真实页面 Spike 验证：

- 陌生字段的观察质量；
- Generic Runtime 的主表和子表成功率；
- Adapter 语义增强带来的成功率变化；
- 复杂组件失败是否值得增加专用动作；
- Web 与 H5 是否可以共享同一个 Adapter 入口。

P0 不建设兼容矩阵平台、插件测试云或自动发布系统。

## 13. 与双轨表单方案的关系

```text
Managed Form Track（技术预演 Demo）
  真实表单配置快照
  → Canonical FormSchema
  → 自有 Form Renderer
  → 验证 AI + GUI + Voice

Embedded Page Track（真实页面 Spike）
  JS SDK Core
  → 懒加载 Maycur Adapter
  → Adapter 已知路径
  → Generic DOM Runtime 长尾兜底
  → AgentCore 或用户接管
```

两轨共享 FormSession、字段业务语义、来源、填写依据、候选和任务协议。Adapter 的 DOM 规则、专用组件动作和临时元素句柄只属于 Embedded Page Track。

技术预演 Demo 使用一份真实每刻表单配置快照，人工转换为 Canonical FormSchema。P0 不建设 Form Profile 生成、差异覆盖和版本同步机制。

## 14. 后续演进触发条件

只有出现真实证据时才增加能力：

| 能力 | 触发条件 |
|---|---|
| 可选 `dispose()` | Adapter 首次需要长期监听器或 DOM 资源 |
| Component Driver | 某类组件高频出现且成为主要失败源 |
| 独立 Contract Package | 第二个仓库或外部团队需要引用协议 |
| 远程 Registry | 多个平台需要独立灰度和统一版本治理 |
| Adapter 替换 | 真实业务需要运行中修复，且能定义安全切换点 |
| Form Profile | 高频表单的重复适配成本得到数据证明 |
| 新插件类型 | 出现 Platform Adapter 无法表达的第二类真实扩展需求 |

任何演进都必须保留 Generic Runtime 降级路径和 SDK Core 的不可绕过安全边界。
