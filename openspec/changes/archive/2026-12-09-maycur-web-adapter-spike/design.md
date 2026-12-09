# Design

## Context

参见 [proposal.md](proposal.md) 的背景与目标。当前仓库已经具备：
- 浏览器侧 `PageAdapter` 接入缝：[PageAdapter.ts](../../../../src/web/sdk-runtime/PageAdapter.ts)（`supplement` + `plan` + `loadPageAdapter` + `executePageAdapterPlan`）、[DomObservation.ts](../../../../src/web/sdk-runtime/DomObservation.ts)、[PageRuntime.ts](../../../../src/web/sdk-runtime/PageRuntime.ts)、[iife-entry.ts](../../../../src/web/sdk-runtime/iife-entry.ts)（`RuntimeInit.platformAdapter.load`）。
- 服务端可观测底座：[model-observer.ts](../../../../src/server/model-observer.ts) 已支持向 Langfuse v4 同一 `traceId` 写入结构化 `ObserverEvent`（如 `skill.loaded`）和 `tool.*` span。
- 构建配置：[vite.config.ts](../../../../vite.config.ts) 已支持 `--mode iife` 输出 `dist/ai-page-runtime.iife.js`。

本设计承接 [2026-08-19 Platform Adapter 轻量插件架构设计](../../../../docs/superpowers/specs/2026-08-19-platform-adapter-plugin-architecture-design.md) 与 [openspec/roadmap.md](../../../roadmap.md#L41-L53) 的约束，用最小、无过设计的演进方式完成 M3-A（Maycur Web Adapter Spike）。

## Goals / Non-Goals

**Goals:**
1. 建立 **Opt-in 脱敏 DOM 骨架快照 → Langfuse 同 Trace 关联** 通道，让真机 Generic 基线采集一次即可同时拿到“脱敏真实 DOM 骨架 + AI 看到的 `PageObservation` + 每步 LLM/Tool 耗时”。
2. 在不破坏现有 `DemoPageAdapter` 兼容性的前提下，为 `PageAdapter` 补齐 `manifest` 整数版本校验、页面级观察 Hook（`observePage`）与状态诊断。
3. 提供同仓独立构建产物 `dist/maycur-page-adapter.mjs`（以及开发态监听），严守 SDK Core 与平台代码物理隔离。
4. 基于 Phase 1 真实 trace 数据，沉淀脱敏 Fixture 单测，定向实现 Maycur Web Adapter 并通过同条件真机 A/B 对照评估收益。

**Non-Goals:**
- 不改变 LLM Prompt 上下文或 `PageObservation` 的核心协议版本（保持 `protocolVersion: 3` 向后兼容）。
- 不引入远程 Adapter Registry、插件市场、多 Adapter 冲突仲裁、热更新或第三方沙箱。
- 不在 Adapter 中引入长期 `MutationObserver`、全局事件监听、定时器或 `dispose()` 生命周期（坚持无状态 P0 契约）。
- 不覆盖 App/H5（M3-B）或 M4 人工耗时验收。

## Decisions

### 1. Opt-in 脱敏 DOM 骨架采集与 Langfuse 同 Trace 关联

- **为什么走独立旁路而不是塞进 `page.observe.result`**：
  - `page.observe.result` 直接进入 `AgentCore` 状态机并投影到 LLM 上下文，塞入 DOM 骨架会污染核心协议并存在误入 Prompt 的风险。
  - 在 `src/shared/runtime-protocol.ts` 的 `sdkToCoreMessageVariants` 新增可选消息 `diagnostic.dom_snapshot`（携带 `sessionId`、`pageId`、`pageRevision`、`triggerReason: 'initial' | 'structure_change' | 'action_failure'`、`url`、`title`、`truncated`、`snapshot`），由 `src/server/server.ts` 路由到当前活跃任务的 `ModelObserver.recordEvent({ event: 'dom.snapshot', ... })`。
- **双端显式开关（默认关闭）**：
  - 客户端：`RuntimeInit.diagnostics?.captureDomSnapshot === true`（仅本机调优书签/测试开启，默认 `false`）。
  - 服务端：环境变量 `CAPTURE_DOM_SNAPSHOT=1`（默认关闭；未开启时即使收到 `diagnostic.dom_snapshot` 也直接忽略，不写入 Langfuse、不落普通日志）。
- **脱敏结构化序列化策略**（新模块 `src/web/sdk-runtime/DomSnapshotCollector.ts`，纯函数可单测）：
  - 跳过 `<script>`、`<style>`、`<noscript>`、`<iframe>` 跨域内容及 `<svg>` 内部 path（保留 `<svg>` 标签与 class/aria-label）。
  - 仅保留对编写 Adapter 有价值的白名单属性：`id`、`class`、`role`、`type`、`name`、`placeholder`、`aria-*`、`data-*`（过滤明显长 token/base64）、`disabled`/`readonly`/`checked`/`selected`。
  - 通过 `DomObservation` 的当前映射为已观察元素附加 `obsIdx` 属性，使 Langfuse 里的 DOM 骨架与 `PageObservation.elements[i]` 一一对应。
  - 文本与值脱敏：`input[type="password"]` 恒为 `[redacted]`；普通输入框 `value` 只保留长度/类型摘要（如 `[value:len=8]`）或按短非敏感控件标签截断（≤48 字符），避免真实业务敏感数据直接泄露到观测层。
  - 体积与触发节流：单帧序列化硬上限（如 `48 KB`），超出时截断并置 `truncated: true`；基于轻量结构指纹（活动 Modal/Drawer/Portal 数量与根元素特征）去重，仅在首帧、结构变化帧或动作失败帧发送。
- **替代方案与取舍**：
  - *替代方案：仅靠手动在 DevTools 复制 HTML*。缺点是与 AI 每一步看到的 `PageObservation`、`pageRevision` 和卡点时间线脱节，无法复现瞬态弹窗/下拉 Portal。因此选同 Trace 关联方案。

### 2. `PageAdapter` 合同扩展与向后兼容

- **复用入口**：直接演进 [PageAdapter.ts](../../../../src/web/sdk-runtime/PageAdapter.ts)、[DomObservation.ts](../../../../src/web/sdk-runtime/DomObservation.ts) 和 [PageRuntime.ts](../../../../src/web/sdk-runtime/PageRuntime.ts)，不新建第二套 Adapter 运行时。
- **扩展后的 `PageAdapter` 合同**：
  ```ts
  export type PageAdapterManifest = {
    id: string
    version: string
    apiVersion: 1
  }

  export type PageAdapterPageSupplement = {
    matched: boolean
    state?: 'loading' | 'blocked'
    validationErrors?: Array<{ message: string }>
    activeLayer?: { kind: 'main' | 'modal' | 'drawer' | 'popover'; label?: string }
  }

  export type PageAdapter = {
    manifest?: PageAdapterManifest
    platform?: string
    observePage?(document: Document): PageAdapterPageSupplement | null | undefined
    supplement?(element: Element, current: ...): PageAdapterSupplement | undefined
    plan?(action: RuntimePageAction, observation: PageObservation): PageAdapterPrimitive[] | undefined
  }
  ```
- **版本兼容与状态所有权**：
  - `manifest` 在过渡期设为可选以兼容现有 [DemoPageAdapter.ts](../../../../src/web/demo-adapter/DemoPageAdapter.ts) 及历史单测；但若提供了 `manifest`，`loadPageAdapter` MUST 校验 `manifest.id`、`manifest.version` 非空且 `manifest.apiVersion === 1`，不满足则拒绝启用并标记状态为 `unavailable`。
  - Maycur Web Adapter 自身 MUST 声明完整 `manifest: { id: 'maycur-web', version: '0.1.0', apiVersion: 1 }`。
  - `DomObservation` 持有当前 document 的禁用标志（`adapterDisabledForDocument`）：`observePage()` 或 `supplement()` 任意一次抛错即对该 document 禁用 Adapter，并返回未受损的 Generic 观察结果；若 `observePage()` 返回 `null` 或 `{ matched: false }`，本轮跳过 `supplement()`（以及 `plan()` 的平台触发），零开销退回 Generic。
  - `observePage().state` 只能将页面状态收紧（如 `ready → loading`），不能把 Generic 判定的 `loading`/`blocked` 强行降级为 `ready`；`validationErrors` 做文本去重后合并进 `PageObservation.validationErrors`。
  - `PageRuntime` 与 `iife-entry.ts` 将 Adapter 状态（`not_loaded` / `ready` / `disabled_for_document` / `unavailable` 及 `manifest.id`/`version`）输出到脱敏 `RuntimeLogger` 诊断事件中。

### 3. 独立构建产物与受信加载方式

- **构建拆分**：在 [vite.config.ts](../../../../vite.config.ts) 新增 `--mode adapter-maycur`（输出 `dist/maycur-page-adapter.mjs`，ESM 格式，导出 `maycurWebPageAdapter` 与 `default`），在 [package.json](../../../../package.json) 的 `build` 与 `scripts/dev.mjs` 中纳入构建与产物校验；[tests/build-output.test.ts](../../../../tests/build-output.test.ts) 增加断言确保 `dist/ai-page-runtime.iife.js` 不包含 `maycur-web` Adapter 标识，而 `dist/maycur-page-adapter.mjs` 可独立加载。
- **书签 / 本地真机加载**：保持 `MaycurAiPageRuntime.init({ ..., platformAdapter: { load: () => import('http://127.0.0.1:5173/dist/maycur-page-adapter.mjs').then((m) => m.maycurWebPageAdapter) } })` 由宿主/书签侧显式传入，不接受服务端或 Agent 消息下发 URL。

### 4. 证据驱动的 Maycur Web Adapter 适配策略

- **绝不拍脑袋写选择器**：Phase 1 先用纯 Generic + `captureDomSnapshot` 在真实每刻 Web 跑出基线 trace，再按实测数据排序确定 Phase 2 具体实现的组件清单：
  1. 页面匹配规则（宿主根容器/稳定特征，陌生页面返回 `matched: false`）。
  2. 页面级事实（loading/spin 遮罩识别、活动 Modal/Drawer 识别、表单红字校验错误提取）。
  3. 高频复合组件（按基线 trace 消耗排名的 TOP 2~3 类：日期/日期范围选择器、城市/远程搜索下拉、顺序 Modal/Drawer 明细交互）的 `supplement` 语义增强与 `plan` 原语组合。
- **纯技术边界**：所有规则只依赖组件结构、ARIA、DOM 状态与通用选择器特征，**禁止**出现“星巴克”“差旅”“提交”“报销金额”等任何业务样例文案或风控黑名单（业务样例只进脱敏测试 Fixture）。

## Risks / Trade-offs

- **[Risk] 真实每刻页面 DOM 体积过大导致 WebSocket 帧超时或 Langfuse 丢弃** → 单帧硬上限 48KB + 结构指纹去重 + 仅关键帧采集 + 异步 fire-and-forget 上报，不阻塞 `tool.result` 返回。
- **[Risk] 脱敏不彻底导致真实业务数据进入 Langfuse** → 采集器默认关闭且需双端开关；密码框恒脱敏、输入值仅留长度摘要、文本截断、属性白名单过滤；编写专门的脱敏单测覆盖敏感字段。
- **[Risk] Maycur Web 前端版本升级导致选择器失效** → 所有 `observePage`/`supplement`/`plan` 规则严格容错并保留未派发回退 Generic 路径；每个适配组件配套脱敏 DOM Fixture 回归测试。
- **[Risk] `plan()` 多步原语在异步远程搜索场景下出现竞态** → `plan()` 仅在每步 `executeCore` 返回最新 `observation` 后按真实可见候选推进；无法定位时若未派发则回退 Generic，已派发则停止并交回 AgentCore，绝不盲重试或重放。

## Migration / Rollback Plan

- **渐进启用**：Phase 1 的 DOM 快照采集默认关闭；Phase 2 的 Maycur Web Adapter 作为独立产物按需由宿主传入 `platformAdapter.load`。
- **零成本回滚**：关闭 `CAPTURE_DOM_SNAPSHOT` 或移除宿主 `platformAdapter` 配置即可瞬间 100% 回到纯 Generic DOM 运行时，无需修改 SDK Core 或服务端代码。

## Open Questions

- **多产品线拆分边界**：每刻 Web 存在多条产品线（如 `ng` 旗舰版费控、`pms` 云票、`aiaudit` 智审），页面与布局各异。本 Spike 先聚焦旗舰版费控（`ng` 线），后续按产品线拆分独立 Adapter 产物（如 `maycur-ng-web`、`maycur-pms-web`）完全契合“单实例至多一个 Adapter”约束，无需引入多 Adapter 仲裁。
- **M3-B（App/H5）是否共享同一 Adapter 入口**：待 M3-A Web Spike 真机 A/B 数据出来后，再结合真实 H5 DOM 形态单独决策（不阻塞本 change）。
