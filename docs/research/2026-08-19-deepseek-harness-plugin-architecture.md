# DeepSeek Harness 插件架构及其对 Maycur AI Page SDK 的启示

> 调研日期：2026-08-19
>
> 研究对象：[deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
>
> 固定提交：[`99f6f02fecdb7dff40c3fbc9470f5907c29f74ca`](https://github.com/deepseek-ai/deepseek-harness/tree/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca)（`0.1.0-rc.7`）
> 证据范围：官方 README、架构文档、Cordis/Loader/HMR 源码、官方动态扩展源码；未采用二手文章。

## 1. 结论先行

DeepSeek Harness 的“一切皆插件”不是“任意代码包都能无条件热插拔”，而是三层事实：

1. **产品能力以 Cordis Plugin 组合**：模型适配器、工具注册表、Session、Agent Loop 都是插件，通过命名 Service、Typed Event 和可逆 Effect 协作；配置可替换提供者，而不是修改一个特权业务内核。[官方架构说明](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/docs/architecture.md#L9-L27)
2. **普通第三方插件主要是启动时装配的受信任 npm 包**：Profile 记录 Bundle 列表，Bundle 通过 `package.json.dsh.bundle.patch` 注入配置行；`dsh plugin` 本质是 `pnpm` 的薄封装。它有开发期 HMR 和配置热更新，但没有通用的“线上插件商店 + 权限沙箱 + ABI 协商”。[CLI 源码](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/apps/cli/src/plugin.ts#L1-L10) [Bundle 识别](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/apps/cli/src/plugin.ts#L30-L45)
3. **另有真正运行时 define/run/stop 的动态包系统**：它允许模型在内存中定义 Host/Client 两半代码，并运行、更新、停止；但官方明确声明 `node:vm` 只是协作式约束，不是安全边界，应按 Bash 权限看待，而且定义不落盘、不跨进程重启恢复。[动态扩展总览](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/packages/extensions/README.md#L1-L15) [沙箱源码声明](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/packages/extensions/cordis-host-runner/src/sandbox.ts#L1-L10)

对本项目最值得借鉴的是：

> **稳定的 Core Contract + 插件所有注册都可撤销 + 显式依赖/能力声明 + 固定身份与兼容性检查 + 失败时保留旧版本。**

不应照搬的是：完整 Service 容器、通用事件瀑布、配置树 DSL、模型动态写插件、Node VM 沙箱、跨 Host/Client 的动态包编排。

P0 应把“热插拔”收敛为：

> **预构建、受信任的 Platform Adapter Pack 可按需加载、可卸载；SDK Core 不认识 Maycur。运行中替换 Adapter 不是 P0 必需能力。**

## 2. “一切皆插件”的真实代码含义

### 2.1 最小 Plugin 协议

Cordis 接受三种入口形态：函数、构造器、带 `apply` 的对象。共享元数据仅包括 `name`、运行时配置校验器 `Config`、硬依赖 `inject`、提供能力名 `provide` 和服务拦截配置 `intercept`；真正的执行入口归一为 `(ctx, config)`。[Plugin 类型定义](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/registry.ts#L91-L145)

```ts
type Plugin =
  | ((ctx, config) => unknown)
  | (new (ctx, config) => unknown)
  | { apply(ctx, config): unknown }

interface PluginMetadata {
  name?: string
  Config?: StandardSchema
  inject?: string[] | Record<string, unknown>
  provide?: string | string[]
  intercept?: Record<string, boolean>
}
```

`ctx.plugin(plugin, config)` 完成入口归一、Runtime 复用、Fiber 创建和依赖解析；返回的 Fiber 既是运行实例句柄，也是可等待、可销毁的生命周期单元。[Registry 实现](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/registry.ts#L293-L336)

这意味着“一切皆插件”首先是一种**组合与生命周期模型**，不是一种包格式。npm Bundle、YAML 配置、HMR、动态包是在这个最小协议上另外叠加的设施。

### 2.2 Core 不是“什么都没有”

官方所说的“没有 privileged core”指业务能力均可由配置替换，不代表没有稳定内核。Cordis 本身仍提供：

- Context Proxy 与作用域；
- Plugin Registry；
- Fiber 状态机与 Effect；
- Service 注册/解析；
- Event Bus；
- Loader 与模块解析。

根 `Context` 构造时直接安装 `ReflectService`、`RegistryService`、`EventsService` 和 `LoggerService`。[Context 构造](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/context.ts#L70-L83)

因此，更准确的理解是：

> **业务 Core 被压缩为很薄的 Plugin Runtime Core，而不是完全取消 Core。**

## 3. 生命周期、依赖和组合

### 3.1 Fiber 与可逆 Effect

每个插件实例拥有一个 Fiber，状态为：

```text
PENDING → LOADING → ACTIVE → UNLOADING → DISPOSED
                 ↘ FAILED
```

源码把依赖快照、配置、Effect 和清理都归到 Fiber；`dispose()` 会等待清理完成。[Fiber 状态与职责](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/fiber.ts#L139-L200)

插件通过 `ctx.effect()` 获取外部资源，并返回 disposer。Effect 的 disposer 逆序运行，异步清理会被等待；重复释放是幂等的。[Effect 实现](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/fiber.ts#L402-L441)

内置注册 API 也依附到 Fiber：Service 的 `provide` 在卸载时注销并通知依赖者；Event Listener 也是 Effect。[Service 注销](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/reflect.ts#L267-L304) [Listener 注销](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/events.ts#L245-L301)

这是它能可靠卸载和 HMR 的根本，不是文件监听本身。

### 3.2 依赖不是加载顺序

插件以 `inject` 声明硬依赖 Service。缺少依赖时 Fiber 保持 `PENDING`；Service 出现后启动，Service 消失或被替换时，依赖插件卸载，恢复后重新加载。[依赖声明协议](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/registry.ts#L12-L19) [依赖变化驱动重载](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/fiber.ts#L597-L638) [Service 变化通知](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/reflect.ts#L307-L335)

因此，配置列表中的位置不保证启动顺序；依赖图才决定何时启动。[官方教程](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/docs/cordis-tutorial/01-first-plugin.md#L23-L32)

### 3.3 Service、Event 和隔离

- **Service**：命名能力通过 `ctx.<name>` 提供，消费方依赖能力名，不导入实现方。[Service 教程](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/docs/cordis-tutorial/03-services.md#L5-L14)
- **Event**：支持同步广播、并行、串行、bail 和 waterfall；waterfall 可包装或短路下游行为。[Event 模式](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/events.ts#L24-L32) [Waterfall 实现](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/events.ts#L224-L243)
- **Isolation Realm**：同一个 Service 名可在不同子树映射到不同 Symbol，从而在不同 Agent/组合域内使用不同实现；它是服务查找隔离，不是 JavaScript 安全沙箱。[Context isolate](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/context.ts#L109-L125) [Loader Realm](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/loader/src/config/isolate.ts#L25-L68)

## 4. 发现、安装、注册、加载与卸载

### 4.1 普通静态插件

| 阶段 | Harness 的真实机制 |
|---|---|
| 发现 | README 建议仓库加 `dsh-plugin` GitHub Topic；Core 没有自动扫描或中心市场。[README](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/README.md#L25-L29) |
| 安装 | `dsh plugin` 在 Profile 目录转发给 `pnpm`，安装成功后检查包是否声明 `dsh.bundle`。[CLI](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/apps/cli/src/plugin.ts#L114-L157) |
| 分发 | Bundle 是 npm 包，`package.json.dsh.bundle.patch` 指向一个配置 Patch。[架构文档](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/docs/architecture.md#L15-L27) |
| 注册 | Bundle Patch 把模块 specifier 与配置行加入 Profile 组合树。 |
| 加载 | Loader 根据相对路径或包名 `import()`，归一导出后交给 Registry。[Loader import](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/loader/src/config/tree.ts#L144-L161) [Entry start](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/loader/src/config/entry.ts#L277-L301) |
| 卸载 | 删除/禁用配置 Entry，或调用 Fiber/Registry 的 dispose；插件 Effect 随 Fiber 释放。[Entry dispose](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/loader/src/config/entry.ts#L124-L139) |

### 4.2 配置、校验和错误处理

插件导出的 `Config` 必须符合 Standard Schema。配置在执行插件代码前校验，失败进入 `FAILED`，不会让插件带着半有效配置启动。[配置校验源码](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/cordis/src/fiber.ts#L42-L62)

Loader 更新具备有限的事务语义：替换失败会尝试恢复旧配置/旧插件；Group 批量更新失败会移除新条目并重建旧条目。[Entry 回滚](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/loader/src/config/entry.ts#L194-L245) [Group 回滚](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/loader/src/config/group.ts#L59-L105)

但这不是进程级错误隔离：

- 插件与主程序通常运行在同一个 Node Realm；
- 普通插件 `apply` 抛错会导致 Fiber 失败，Boot 对启用但加载/激活失败的 Entry 会 fail loud；
- 恶意或失控插件仍能阻塞线程、污染进程或访问宿主权限。

### 4.3 版本兼容

仓库当前处于 Developer Preview，官方明确警告会有 breaking changes。[README](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/README.md#L9-L12)

普通插件没有独立的运行时 API/ABI 握手协议。兼容主要依赖：

- npm 版本与 `peerDependencies`；
- Profile 安装后的 Node 模块解析；
- 插件在运行时能否找到其 `inject` Service；
- Config Schema 能否通过。

这意味着“插件能被 import”不等于“与当前 Core 完全兼容”。这一点不宜照搬到浏览器 SDK；SDK 应额外增加显式 `sdkApiRange` 检查。

## 5. 是否真的支持运行时热插拔

答案是：**支持，但要分清三种不同能力。**

### 5.1 Profile/Bundle：主要是启动时装配

运行中的 `dsh` 是“boot 时由有序 Layer 组成的 Plugin Tree”。Profile/Bundle 的安装改变下次组合，不等于安装完自动把新 npm 包安全地注入生产进程。[架构文档](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/docs/architecture.md#L15-L35)

### 5.2 HMR/配置监听：开发和配置层的运行时替换

HMR 会监听模块和配置文件：

- 配置 Entry 用稳定 `id` 做 diff，可挂载、卸载或只更新变化项；
- 模块变化时清理 ESM/CJS Cache，先尝试 import 新代码，再删除旧 Runtime、挂载新 Runtime；失败时恢复 Cache 并重新注册旧插件。[HMR 重新导入与回滚](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/vendor/hmr/src/index.ts#L445-L548)

它之所以可行，是因为插件注册是可逆 Effect，而不是因为 JavaScript 模块天然可卸载。

### 5.3 Dynamic Cordis Package：真正的运行时 define/run/update/stop

动态系统确实支持：

- `define`：语法预检查后，在进程内创建 Plugin ID 与不可变 Package ID；[define 源码](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/packages/extensions/cordis-host-runner/src/index.ts#L146-L201)
- `run`：Host-only 包直接运行；包含 Client half 时创建请求，必要时等待用户批准；[run 源码](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/packages/extensions/cordis-host-runner/src/index.ts#L238-L312)
- `update`：用新的不可变 Package 替换当前版本，避免把“重跑当前版本”和“换版本”混淆；[版本模式校验](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/packages/extensions/cordis-host-runner/src/index.ts#L771-L807)
- `stop`：取消待批准请求、释放 Host Fiber、撤销 handlers 并广播 retract；[stop](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/packages/extensions/cordis-host-runner/src/index.ts#L452-L470) [retract](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/packages/extensions/cordis-host-runner/src/index.ts#L1219-L1229)

但它不是普通插件包的安全热安装替代品：Dynamic Package 只活在进程内，不写 Plugin 文件或 `cordis.yml`，重启即消失；Host half 的同步执行只有时间上限，异步代码可逃逸此上限。

## 6. 插件如何贡献 Tools、Context、Hooks 和能力

Harness 仓库并没有一个统一的 `capabilities: []` 清单驱动所有行为。真实机制是：

| 贡献 | 仓库中的真实机制 |
|---|---|
| Runtime capability | 插件在 Context 上 `provide` 一个具名 Service；其他插件用 `inject` 声明硬依赖，或 `ctx.get()` 探测可选依赖。 |
| Model tool | 插件依赖 `tools`，调用 `ctx.tools.register(defineTool(...))`；注册 disposer 归属当前 Fiber，卸载时工具自动消失。[Tool 示例](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/docs/cordis-tutorial/07-into-the-harness.md#L7-L49) |
| Model context | 插件可注册 System Prompt Section，或调用 `agent.inject()` 把上下文放入下一次允许的请求；官方架构把后者列为标准扩展点。[扩展点表](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/docs/architecture.md#L104-L127) |
| Hooks/interception | `ctx.on()` 订阅 typed event；waterfall listener 可改写或短路 Agent/Tool/Approval 流程。 |
| UI | Browser 插件向相应 Slot/Conversation Node 注册组件；动态 Client half 只获得白名单 Context Facade 和它显式 `inject` 的 Service。 |
| Host/Client RPC | 动态包的 Client half 只通过 JSON 调用自己 Host half 注册的 handler；代码不是跟广播一起下发，而是在精确 Run ID 校验后单独取回。[Client code 获取](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/packages/extensions/cordis-host-runner/src/index.ts#L376-L403) |

因此，“能力声明”在静态插件和动态插件中不同：

- 静态插件的 `inject/provide` 是服务依赖与提供关系，不是安全权限；
- 动态 Client 插件的 `inject` 同时参与白名单 Facade；
- 文件、网络、Shell、模型工具等真实权限由具体 Service/Policy 插件决定，不由 npm Manifest 统一授权。

## 7. 安全、供应链和隔离边界

### 7.1 静态 npm 插件

普通 npm 插件与 Harness 同进程运行，具有安装脚本和 Node 运行权限。`dsh plugin` 甚至专门提示 git-hosted 插件的 `prepare` 脚本会受 pnpm allowBuilds 限制。[安装提示](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/apps/cli/src/plugin.ts#L143-L154)

官方仓库没有展示以下通用机制：

- 插件签名或 SRI；
- 中心 Registry 审核；
- 声明式最小权限 Manifest；
- 每插件 Worker/进程隔离；
- Core API 的运行时兼容协商。

所以，“Profile 可安装插件”不能直接等价为“可以安全加载未知第三方代码”。

### 7.2 Dynamic Package

Dynamic Host half 使用 `node:vm`，移除/重定向 `require`、`fetch`、Node Timer 等全局，并提供受限 Context 和 Harness Helper；但源码首段明确写明：Host Realm Helper 仍可能成为逃逸路径，它不是安全 containment。[Sandbox Globals](https://github.com/deepseek-ai/deepseek-harness/blob/99f6f02fecdb7dff40c3fbc9470f5907c29f74ca/packages/extensions/cordis-host-runner/src/sandbox.ts#L84-L144)

Browser half 通过白名单 Proxy 访问生命周期 API和已声明 Service，能降低误用，但仍在活页面能力域内。它还需要处理用户批准、精确 Run ID、只传 JSON、Host/Client 两半回滚等大量复杂度。这套系统适合“Agent 修改自身运行时”的实验，不适合直接作为页面 Adapter 的 P0 加载器。

### 7.3 浏览器里的额外现实

页面 Adapter 如果需要直接读取和修改宿主 DOM，就必须与 SDK 运行在同一页面 Realm，或获得一个拥有等价权限的 Host Bridge。这样的 Adapter 实际拥有宿主页面能力：

- 可读取页面业务数据和用户输入；
- 可发起页面同源请求；
- 可修改 DOM、监听事件；
- 可影响 SDK 和其他 Adapter。

因此，浏览器内“既允许任意 Adapter 直接操作 DOM，又要求真正安全隔离”在架构上冲突。iframe/Worker 可以隔离代码，却不能直接操作宿主 DOM；一旦通过 RPC 暴露完整 DOM，隔离价值又会被削弱。

P0 的正确安全定位是：

> **Adapter Pack 是受信任的一方代码，不是用户可随意安装的第三方扩展。**

最低要求应包括可信 Registry、固定版本、SDK API 范围校验、可信域名/CSP、发布审计、失败回退和遥测。是否采用 SRI 取决于最终加载方式；原生动态 `import()` 本身没有统一的 SRI 参数，不能只在 Manifest 中写一个 hash 就宣称已校验。

## 8. 与 Maycur JS SDK 的对应关系

### 8.1 可以借鉴的机制

| DeepSeek Harness | 本项目映射 | 借鉴理由 |
|---|---|---|
| `apply(ctx, config)` | `activate(host, config)` | 插件只依赖稳定 Host Contract，不导入 SDK 内部实现。 |
| Fiber | `AdapterInstance` | 每次 SDK 实例加载一个独立 Adapter 实例，避免全局污染。 |
| Effect/disposer | 每个注册 API 返回 disposer，由实例统一释放 | 页面切换、SDK destroy、Adapter 替换时能完整清理 Observer、标记、事件和动作。 |
| `inject` | `requires` / `optionalCapabilities` | 加载前明确检查 SDK 能力，不靠运行到一半才报错。 |
| Config Schema | Manifest + config 校验 | 阻止不兼容或半配置 Adapter 启动。 |
| Service Definition / Provider / Consumer | Core Contract / Adapter Pack / AgentCore | SDK 定义页面能力协议，Adapter 实现平台差异，AgentCore 只消费标准页面能力。 |
| Entry 稳定 ID | `pluginId + version` | 便于缓存、诊断、灰度和回退。 |
| Loader 先加载新版本、失败恢复旧版本 | 可选的受控替换 | 避免真实业务页面在替换失败后失去能力。P0 可暂不实现。 |

### 8.2 不应照搬的机制

| Harness 机制 | 不适合本项目的原因 |
|---|---|
| 任意 Service Container | P0 只有页面观察/动作/错误/标记几个固定扩展点；通用 DI 会让协议难以治理。 |
| 五种 Event Dispatch 与 Waterfall | 顺序、短路和多插件冲突难排查；P0 使用明确的注册表与单向事件即可。 |
| YAML 配置树、Profile、Bundle Patch | 浏览器 SDK 不需要复刻一个应用装配系统；平台选择可由初始化配置决定。 |
| Node HMR | 浏览器模块 Cache、CSP、宿主页状态与正在执行动作使在线换码更危险；开发期交给现有 Bundler。 |
| 模型动态生成并运行 Adapter | Adapter 拥有业务 DOM 权限，而 Harness 自己也承认 VM 不是安全边界。 |
| Host/Client 双半动态包 | 当前 iframe AI 前端与宿主页 SDK 已有清晰边界；再引入一套动态双半协议会重复。 |
| 自动依赖重启图 | Adapter Pack P0 通常只有一个平台包；缺能力直接加载失败并退回 Generic Runtime 即可。 |

## 9. 推荐的最小插件模型（Ponytail / YAGNI）

### 9.1 P0 只定义一种插件：Platform Adapter Pack

不要先造“所有东西都能成为插件”的框架。本期只让平台差异成为插件：

```ts
export interface PageAdapterManifest {
  id: string                  // "maycur"
  version: string             // Adapter 自身版本
  sdkApiRange: string         // 例如 "^1.0.0"
  platforms: string[]         // ["maycur-web", "maycur-h5"]
  requires?: string[]         // 例如 ["dom-observation@1", "dom-action@1"]
}

export interface PageAdapterModule {
  manifest: PageAdapterManifest
  activate(host: PageAdapterHost, config: unknown): void | (() => void) | Promise<void | (() => void)>
}
```

`PageAdapterHost` 不暴露 SDK 内部对象，只提供少量可撤销注册点：

```ts
interface PageAdapterHost {
  semantics: {
    register(enricher: SemanticEnricher): Disposer
  }
  actions: {
    register(executor: ActionExecutor): Disposer
  }
  errors: {
    register(extractor: ErrorExtractor): Disposer
  }
  stability: {
    register(detector: StabilityDetector): Disposer
  }
  safety: {
    register(policy: SafetyPolicy): Disposer
  }
  lifecycle: {
    on(event: 'page-change' | 'destroy', handler: () => void): Disposer
  }
}
```

Adapter 负责平台级知识，仍然不要求每张表单或每个字段预定义：

- 页面/Modal/活动层识别；
- 平台 DOM 的语义增强；
- 经实际失败证明必要的复杂组件 Driver；
- 加载、动画和页面稳定信号；
- 可见错误提取；
- 平台级动作安全策略。

没有命中 Adapter 规则时继续走 Generic DOM Runtime，不让 Maycur Adapter 取代 Page Agent 式泛化。

### 9.2 P0 加载流程

```mermaid
sequenceDiagram
    participant Host as "宿主初始化"
    participant SDK as "JS SDK Core"
    participant Registry as "受控 Adapter Registry"
    participant Adapter as "Maycur Adapter Pack"

    Host->>SDK: init(platform = "maycur")
    SDK->>Registry: resolve("maycur", sdkVersion)
    Registry-->>SDK: 固定版本 Manifest + 可信 URL
    SDK->>SDK: 校验 id / sdkApiRange / requires
    SDK->>Adapter: import 受信任模块
    SDK->>Adapter: activate(restrictedHost, config)
    Adapter-->>SDK: disposer
    SDK-->>Host: ready(capabilities, adapterVersion)
```

失败策略保持简单：

1. Adapter 未配置或加载失败：SDK 进入 Generic Runtime，并上报 `adapter_unavailable`；
2. Manifest 不兼容：拒绝激活，不尝试猜测；
3. `activate` 失败：立即执行已收集的 disposers，回退 Generic Runtime；
4. 页面动作失败：不卸载整个 Adapter，由动作协议返回证据，AgentCore/用户接管；
5. SDK destroy：等待/执行 Adapter disposer 后再清理 Core。

### 9.3 “热插拔”本期的准确承诺

P0 建议对外使用“**插件化、按需加载**”，暂时不要承诺“运行中无损热更新”。

- **支持**：初始化时按平台加载不同 Pack；不同 SDK 实例可加载不同 Pack；销毁实例时卸载；加载失败回退 Generic Runtime。
- **暂不支持**：Agent 指定任意 URL；业务任务执行中换 Adapter；一个页面同时叠加多个平台 Adapter；在线安装未知第三方包；代码 HMR。
- **以后再做**：确有灰度/修复需求时增加 `replaceAdapter()`，采用“新版本先激活到暂存 Registry → 健康检查 → 原子切换 → 释放旧实例”；进行中的原子动作完成后再切换。

这保留了 DeepSeek Harness 最有价值的“可逆生命周期”，没有提前复制它为大型 Agent Runtime 准备的全部复杂度。

## 10. 对双轨方案的最终建议

```text
Managed Form Track（Demo 主轨）
  真实表单配置快照
  → Canonical FormSchema
  → 自有 Form Renderer
  → 验证 AI + GUI + Voice

Embedded Page Track（真实页面 Spike）
  JS SDK Core
  → 按平台加载一个受信任 Platform Adapter Pack
  → Adapter 已知路径
  → Generic DOM Runtime 长尾兜底
  → AgentCore / 用户接管
```

两轨共享 FormSession、字段业务语义、来源/依据、候选与任务协议；Adapter 的 DOM 规则、组件 Driver 和临时元素句柄只属于 Embedded Page Track。

### 建议立即冻结的四条架构原则

1. **SDK Core 不认识 Maycur**，Maycur 逻辑只存在于独立 Adapter Pack。
2. **所有 Adapter 注册必须返回 disposer**，SDK 能在 destroy/回退时完整清理。
3. **Adapter 是受信任代码**，只能从受控 Registry 加载；Agent 不能提供代码或 URL。
4. **P0 只做按需加载，不做通用热更新框架**；先用真实页面 Spike 验证 Adapter 能提高多少成功率，再决定是否建设版本回滚、灰度和 Form Profile。

## 11. 仍需通过 Spike 回答的问题

1. Maycur Adapter 只做语义增强时，Generic Runtime 的主表/子表成功率是多少？
2. 哪些复杂组件反复失败，值得成为第一个 Component Driver？
3. Adapter 需要依赖哪些稳定 DOM 契约；这些契约能否由费控研发明确维护？
4. Web 与 H5 是否能共享同一 Pack，仅通过能力探测分支，还是必须拆成两个入口？
5. SDK 初始化时能否可靠获得平台标识与页面版本；若不能，Adapter 的 `match()` 应返回什么证据？
6. 当前宿主 CSP、资源域名和发布链路是否允许受控动态模块加载？若不允许，P0 可仍拆独立包，但由宿主构建时传入模块，而不是远程加载。

这些是实现 Spike 前必须明确的事实；Form Profile 如何生成、插件市场、第三方 Adapter 沙箱和运行时无损热升级都可以等数据出现后再决定。
