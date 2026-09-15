# Page-Agent 与 Midscene：SDK 页面能力调研

- 调研日期：2026-08-25
- 范围：只使用两个项目的官方 GitHub 仓库、官方文档和源码。
- 目的：为本项目确定通用 SDK 的最小能力边界。既不把费用报销/Maycur 业务知识塞进 SDK，也不把 `FormSession` 编译职责下放到 SDK。

## 结论先行

两个框架验证了同一个分层，但实现取向不同：**页面层如实观察并执行，Agent 层计划、恢复和决定何时询问用户。**

本项目应借鉴 Page-Agent 的 DOM 控制器与“动作失败仍进入下一轮观察”的语义；借鉴 Midscene 的“Agent 模式与确定性脚本模式并存”、显式动作空间、缓存失效回退和可回放报告。不要直接接入任一完整 Agent：两者都假定其自身拥有模型调用和推理循环，这与本项目的服务端 `AgentCore` 冲突。

推荐目标链路：

```text
FormSession ──> FormExecutionCore / Platform Adapter ──> PageAction
                                                          │
用户任务 ─────> AgentCore（服务端 loop） ──> PageAction ──┤
                                                          ▼
                                      SDK：PageObservation / PageAction / PageActionResult
                                                          │
                                                          ▼
                                                    宿主真实 DOM
```

SDK 没有 `expenseType`、字段编码、表单平台或“高铁票应对应何种类别”等业务概念。`FormSession` 仅由 Core/Adapter 编译为通用动作；SDK 只返回实时页面事实并执行动作。

## 调研问题与证据

### 1. 页面观察：DOM、ARIA、视觉与控件候选

| 框架 | 已证实的做法 | 对本项目的含义 |
| --- | --- | --- |
| Page-Agent | 纯 DOM 方案，不截图、不依赖多模态模型；页面语义与可访问性直接影响准确性。[官方限制说明](https://github.com/alibaba/page-agent/blob/main/packages/website/src/pages/docs/introduction/limitations/page.tsx#L135-L153) | Web SDK P0/P1 优先保持 DOM/ARIA 观察，而非立刻加入视觉模型。 |
| Page-Agent | 每次 `getBrowserState()` 会刷新 DOM 树，输出 URL、标题、页面/滚动提示和带索引的简化 HTML。[`PageController.ts` L125-L218](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/PageController.ts#L125-L218)；默认输出含 `name`、`role`、`value`、`placeholder`、`aria-label`、`aria-expanded`、`aria-controls` 等属性。[`dom/index.ts` L193-L229](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/dom/index.ts#L193-L229) | `PageObservation` 应保留页面级元数据、可交互元素、实时状态和 version/handle；不要只发送几个手写字段。 |
| Page-Agent | 原生 `<select>` 操作按 `option.textContent` 精确匹配；实现本身不内置业务映射。[`actions.ts` L238-L254](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/actions.ts#L238-L254) | 我们应比它更显式：在通用 observation 中把原生 `<select>` 的实时 `choices`（原始 `text`、`value`、`disabled`）返回给 AgentCore。它们是 DOM 事实，不是“费用类型/交通费”等 SDK 语义。 |
| Midscene | 默认用当前截图做 Insight；Web 可按需加入 DOM。[`basics.mdx` L89-L92](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/basics.mdx#L89-L92) | 多模态/截图可作为后续 M4 的增强通道，不是修复当前候选项失败的前置条件。 |
| Midscene | 对任意界面要求提供截图、尺寸和 action space；动作参数可以包含坐标定位。[`integrate-with-any-interface.mdx` L93-L162](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/integrate-with-any-interface.mdx#L93-L162) | 这是跨原生 App/Canvas 的可行路径，但会使 SDK 引入截图、坐标和模型隐私成本；不适合当前 Web DOM Runtime 的 P0。 |

### 2. 动作模型、验证与可观测性

**Page-Agent。** `PageController` 是独立于 LLM 的 DOM 操作层；它先索引本轮 DOM，再用索引操作元素。[官方 PageController 文档](https://github.com/alibaba/page-agent/blob/main/packages/website/src/pages/docs/advanced/page-controller/page.tsx#L13-L19)；[`PageController.ts` L191-L209](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/PageController.ts#L191-L209)。其点击会滚动目标到可见区、模拟指针/鼠标事件；输入使用 native value setter 并派发 `input` 事件；这些实现可作为 React 页面兼容性的参考，而非整包复制。[`actions.ts` L57-L125](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/actions.ts#L57-L125)、[`actions.ts` L131-L232](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/actions.ts#L131-L232)。

**Midscene。** `aiAct` 根据最新界面持续规划、定位和执行；可将断言并入任务，断言失败会抛错。[`basics.mdx` L11-L47](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/basics.mdx#L11-L47)。它还把“单次确定动作”（`aiTap`/`aiInput`）与多步骤 `aiAct` 区分；前者不规划流程。[`basics.mdx` L49-L87](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/basics.mdx#L49-L87)。这与本项目的 Scripted/Agent 双模式相符：

- Scripted：`FormSession -> Adapter -> PageAction[]`，每步确定性执行和 DOM 校验；
- Agent：仅把实时 observation 和工具结果交给服务端 AgentCore，由它选择下一步；
- 两者共用同一 SDK `execute(action)`，不能出现两套宿主操作实现。

过程面板应记录可验证事件：观察版本、目标 handle、动作摘要、`succeeded/rejected/stale/blocked/uncertain`、重观察或候选询问。不要输出模型的隐藏推理链。Midscene 的“可回放每次 interaction/query/assertion 的 HTML report”也说明可观测性应该建立在可验证执行记录上。[Android 文档 L141-L147](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/platforms/android.mdx#L141-L147)。

### 3. 失败、重试、恢复与 Agent loop 归属

Page-Agent 的流畅性并非“不会选错”，而是失败结果通常作为普通工具输出留下来：控制器捕获点击失败并返回 `{ success: false, message }`，[`PageController.ts` L244-L268](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/PageController.ts#L244-L268)；Core 将工具输出写入步骤历史，[`PageAgentCore.ts` L429-L467](https://github.com/alibaba/page-agent/blob/main/packages/core/src/PageAgentCore.ts#L429-L467)，下一轮再次刷新 browser state，[`PageAgentCore.ts` L251-L288](https://github.com/alibaba/page-agent/blob/main/packages/core/src/PageAgentCore.ts#L251-L288)，并把历史中的 `Action Results` 放回 prompt。[`PageAgentCore.ts` L605-L624](https://github.com/alibaba/page-agent/blob/main/packages/core/src/PageAgentCore.ts#L605-L624)。

但不要把它描述成无限自动恢复：Page-Agent 仍有最大步数（默认 40）和终止 error 状态。[`PageAgentCore.ts` L348-L357](https://github.com/alibaba/page-agent/blob/main/packages/core/src/PageAgentCore.ts#L348-L357)。它还区分 LLM API retry（配置默认最多 3 次）和工具/页面失败；后者依赖下一轮模型决策，不是 Controller 内建业务重试。[官方 Core 文档 L141-L151](https://github.com/alibaba/page-agent/blob/main/packages/website/src/pages/docs/advanced/page-agent-core/page.tsx#L141-L151)。

Midscene 的缓存路径也提供了严谨的恢复模式：缓存的 `aiAct` plan 在运行时失效时，回退到正常 AI planning 并清除过时 flow；不会将“中途恢复的剩余步骤”错误写回初始态的 plan cache。[官方缓存文档 L17-L30](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/caching.mdx#L17-L30)。

因此本项目的 AgentCore 应负责恢复循环，SDK 不负责推理：

1. SDK 对“确定未执行且安全”的情形返回 `rejected`，并附一次新的 `PageObservation`；例如 option 不存在、元素类型不匹配、输入受 DOM 校验拒绝。
2. SDK 对句柄已过期返回 `stale`；AgentCore 必须重新 observe 后再定位。
3. SDK 对提交/删除等保留操作返回 `blocked`；仅由用户接管或明确确认后继续。
4. 只有 SDK 无法确认动作是否部分生效时才返回 `uncertain`；不应把每个局部校验失败升级为它。
5. AgentCore 对同类 `rejected` 设小的连续上限（建议 2），随后利用浮框请求用户选择或明确结束，避免循环。

当时 Demo 的差异可定位到 [`PageRuntime.execute()`](../../src/web/sdk-runtime/PageRuntime.ts)：它把 `dispatch()` 的任意非成功结果提升为 `uncertain`。这与 Page-Agent 的“失败消息仍可作为下一步输入”不同，是当时 `task.failed` 的根因；当前实现见 [当前基线](../superpowers/CURRENT-BASELINE-2026-09.md)。

### 4. 扩展点、Adapter 与浏览器内边界

Page-Agent 的明确边界是：页内库面向当前页面/SPA；多标签页、任意网页等浏览器级能力属于可选 Extension。[官方限制说明 L23-L83](https://github.com/alibaba/page-agent/blob/main/packages/website/src/pages/docs/introduction/limitations/page.tsx#L23-L83)。页内版支持同源单层 iframe，但不支持嵌套/跨域 iframe、坐标操作和多种复杂交互。[同页 L85-L153](https://github.com/alibaba/page-agent/blob/main/packages/website/src/pages/docs/introduction/limitations/page.tsx#L85-L153)。这与当前 App H5 全屏 modal、同文档内表单的优先范围一致；跨域/跨页不应在 M2c 宣称已支持。

它允许：

- 用 `interactiveBlacklist`、`interactiveWhitelist`、`includeAttributes` 调整**通用 DOM 提取**；[官方 Controller 文档 L69-L120](https://github.com/alibaba/page-agent/blob/main/packages/website/src/pages/docs/advanced/page-controller/page.tsx#L69-L120)
- 注册、覆盖或移除工具；[官方 custom tools 文档 L35-L108](https://github.com/alibaba/page-agent/blob/main/packages/website/src/pages/docs/features/custom-tools/page.tsx#L35-L108)
- 用自定义 `PageController` 接入 Puppeteer/Playwright 等非浏览器环境。[官方 Controller 文档 L261-L290](https://github.com/alibaba/page-agent/blob/main/packages/website/src/pages/docs/advanced/page-controller/page.tsx#L261-L290)

Midscene 的 `AbstractInterface` 更抽象：接口实现提供 `screenshotBase64`、`size` 与 `actionSpace`，可定义额外动作。[官方文档 L305-L350](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/integrate-with-any-interface.mdx#L305-L350)。Android 通过 ADB，[Android 平台文档 L5-L10](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/platforms/android.mdx#L5-L10)；iOS 通过 WebDriverAgent，[iOS 平台文档 L6-L10](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/platforms/ios.mdx#L6-L10)。两端是设备自动化，不是“把 Web SDK 注入 App WebView”；WebView 中的 H5 仍应优先走本项目的 DOM SDK。

**Adapter 结论：**不应把 Page-Agent 的 custom tool 或 Midscene custom action 直接作为 Maycur Adapter 的实现方式，因为它们会把平台语义暴露给通用模型工具。我们应采用内部插件：

```ts
interface PlatformAdapter<FormSession> {
  canHandle(context: AdapterContext): boolean
  compile(session: FormSession, page: PageObservation): Promise<CompiledStep[]>
  verify(step: CompiledStep, page: PageObservation): Verification
}
```

`CompiledStep` 的输出只能是 SDK 通用 `PageAction`；Adapter 不进入 SDK bundle。M3 可以针对真实 Maycur 的非原生 Select、日期组件、虚拟列表和全屏 modal 增加 driver，但每个 driver 必须由真实页面 Spike 和回归 E2E 证明，而不是预定义所有表单。

### 5. 可直接借鉴、不能照搬、暂缓事项

| 分类 | 建议 |
| --- | --- |
| 直接借鉴 | Page-Agent：刷新后的 DOM snapshot、稳定的 element handle/index、React 输入事件兼容、动作失败写回循环、滚动/页面元数据。Midscene：双模式取舍、行动/计划缓存的失效回退原则、可回放执行事件。 |
| 可选择性复用 | Page-Agent 的 MIT 许可 PageController 代码可作为实现或测试用例的参考；仓库为 MIT。[GitHub 仓库](https://github.com/alibaba/page-agent)。先评估 bundle、API 适配和维护成本；本期不直接把它作为 SDK 依赖。Midscene 同为 MIT。[GitHub 仓库](https://github.com/web-infra-dev/midscene)。 |
| 不能照搬 | Page-Agent 的浏览器内 `PageAgentCore + LLM` loop、其可选 `execute_javascript`（扩张权限边界）；Midscene 的截图/坐标定位和 `aiAct` 模型循环。它们会违反“AgentCore 在服务端、SDK 零业务侵入、运行时最小权限”的既定架构。 |
| 暂缓 | 视觉定位、截图上云、跨域 iframe、多路由/多 tab、附件上传、自动提交、移动原生控制、业务 Adapter 自动生成。 |

## 最小优化计划

### M2c：通用 Runtime 加固（本期）

1. **扩充 observation，但只暴露 DOM 事实。** `PageObservation.elements[]` 增加原生 `<select>` 的 `choices: Array<{ text, value, disabled }>`、当前选中 value、`disabled/readOnly`、可从真实 DOM 推导的 `accessibleName?`。无名称则缺失，不猜业务字段。
2. **引入可恢复结果。** 定义 `succeeded | rejected | stale | blocked | uncertain`；`rejected` 和 `stale` 返回刷新后的 observation。
3. **把恢复放回 AgentCore。** `rejected` 进入下一轮工具调用；只有连续失败超过上限才请求用户。保留 `blocked` 和 `uncertain` 的安全升级。
4. **统一 Scripted 与 Agent 执行面。** Scripted 由 Demo Adapter 编译 `FormSession`；Agent 由 LLM 产生 `PageAction`；二者调用同一个 SDK `execute`，共享 action result 与 trace。
5. **验证。** 先加 Runtime 单测（choices、reject/stale 分类），再加 AgentCore 工具序列测试（错误选项 → 新 observation → 正确候选 → 成功），最后 E2E。真实模型只作为手工冒烟，不作为 CI 的推理断言。

### M3：平台 Adapter Spike（后续）

1. 在真实 Maycur Web/H5 页面采集未覆盖控件：组件开放方式、可访问名称、modal 生命周期、保存后的主表回流、失败可观测信号。
2. 每个已证明高频且不稳定的组件提供最小 driver/renderer；把候选数据、定位规则、验证规则留在 Adapter，不进 SDK 协议。
3. 对稳定高频 FormSession 引入经验证的 step/locator cache，并采用 Midscene 的原则：缓存命中仍要校验，运行期失效则放弃缓存并重新规划；禁止把中途剩余路径覆盖为初始态缓存。
4. 仅当 DOM 无法表述目标或目标扩展到原生端时，再立项视觉/设备能力 Spike；它需要独立的隐私、延迟、成本与用户确认方案。

## 决策

不引入完整 Page-Agent 或 Midscene。M2c 只实现通用 DOM observation、可恢复动作结果与服务端恢复 loop；M3 才以独立 Platform Adapter 插件处理已被真实 Maycur 页面证明的组件差异。这样既吸取成熟框架的关键经验，也避免把“通用页面 SDK”做成隐形的业务表单引擎。
