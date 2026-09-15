# 执行浮条与工作台收缩 Implementation Plan

> **执行状态（2026-09）：** 核心实现已落地并完成当前单元/浏览器回归；本计划保留原步骤，未勾选项不代表当前功能不存在。未完成的扩展验收见测试用例文件。

> **For agentic workers:** 使用 superpowers:executing-plans 在当前会话逐项执行。每项按 RED → GREEN → review 推进；未经用户要求，不派发子代理。步骤使用复选框跟踪。

**Goal:** 任务启动后自动收缩工作台，持续展示最新活动和任务控制，用户可随时展开完整记录。

**Architecture:** 在现有 CollaborationOverlay 内维护独立的展示状态；TaskState 仍由现有 RuntimeClient/iife-entry 驱动。紧凑与完整视图共享任务、活动、候选确认及控制回调，不创建第二份任务状态或网络连接。

**Tech Stack:** TypeScript、原生 DOM、现有 ShadowRoot、Vitest、Playwright、Vite IIFE。

**Spec:** 本文“确认的交互契约”是对话确认后的执行依据；视觉参考 `collaboration-preview.html`。原型的计时器、模拟按钮和模拟数据不进入产品。

## Global Constraints

- 工作目录：`/Users/jianghongjian/Workspace/Code/Maycur/ai-gui-voice-demo`，不是相邻 SDK 仓库。
- 仅调整协作 UI。AgentCore、DOM 识别、执行策略、workspace/session 协议保持既有契约。
- 书签及 Runtime 共用 IIFE；Agent 和脚本模式共用展示逻辑。
- 不新增依赖，不按宿主 class、页面名称或业务关键词决定状态。
- 活动文案只用于展示；是否结束、暂停、失败以 TaskState 为准。
- shell 命令以 `rtk` 开头；编辑使用 apply_patch；保留现有 staged/unstaged 修改。
- 先审阅差异，再按任务选择性提交；不使用 `git add .`，不顺带提交已有变更。

## 确认的交互契约

| 事件 | 展示行为 | 执行行为 |
| --- | --- | --- |
| 初次注入 | 仅 AI 启动按钮；点击打开设置 | 不启动任务 |
| 点击开始 | 完整面板显示启动中，防重复点击 | 沿用 onStart |
| 本次任务首次 running | 自动进入 compact | 不额外派发任何命令 |
| 重复 running / 恢复运行 | 保持用户当前展示选择 | 沿用任务状态 |
| 展开 / 收缩 | 只切换视图 | 不暂停、不继续、不清理日志 |
| 新活动 | compact 更新最新一条，expanded 保留全部记录 | 不从文案推断任务完成 |
| pausing/resuming/cancelling | 保持展示选择，过渡按钮禁用 | 等服务端确认，不能用计时器伪造确认 |
| paused/waiting_user | 浮条显示暂停/待处理，允许既有继续流程 | resume 携带人工摘要与最新页面观察 |
| candidate.request | 保留完整候选数据，compact 显示“需要你确认 / 处理” | 点击处理仅展开；选择后才确认 |
| ready/failed/cancelled | 保持展示选择，显示对应终态和详情入口，不自动消失 | 不重试、不自动提交 |
| 启动失败，尚未 running | 保持完整面板，显示错误及新任务入口 | 不自动重试 |
| 开始新任务 | 完整面板显示设置，重置本次自动收缩标记 | 沿用 reset；只在此处清理本次活动 |

浮条：右下角 right 16px，bottom `16px + safe-area-inset-bottom`，宽 `min(364px, calc(100vw - 32px))`；标题栏包含 AI、任务状态、暂停/继续、展开/处理/查看记录。正文只展示活动标题，最多两行，固定正文高度；技术证据、耗时、Tokens 留在完整记录。没有活动时显示“等待执行信息”；最近活动已完成而任务仍运行时辅助文案显示“等待下一步”，不声称模型正在思考。

完整面板：沿用现有设置、记录、候选控件和确认机制。执行开始后标题栏“收缩”替代含义模糊的关闭操作；未启动仍允许关闭到 AI 启动按钮。浮条/完整面板可见时隐藏重复启动按钮。取消仅在完整面板出现，标签“取消任务”，保留既有取消确认与已执行操作不撤销的提示。

需要确认、接管、错误不强制展开。候选处理完成后保持展开；用户可主动收缩。待候选确认存在时不得同时用“继续”绕过确认。任务终态后隐藏残留候选交互，但保留活动记录。

## 文件与现状

- Modify `src/web/sdk-runtime/CollaborationOverlay.ts`：display state、紧凑展示、共享控制回调、活动渲染、候选生命周期。
- Inspect/必要时 Modify `src/web/sdk-runtime/iife-entry.ts`：核对 task.offered 和 task.status → running 映射；禁止为视图切换增加消息。
- Test `tests/collaboration-overlay.test.ts`：复用 FakeElement、createShadowRoot、find、text、setScriptedJson。
- Test `tests/runtime-client.test.ts`：复用现有暂停/继续及人工摘要断言，确认协议无回归。
- Test `tests/e2e/runtime-injection.spec.ts`：书签静态/动态注入和实际消息收发。
- Test `tests/e2e/runtime-demo.spec.ts`：Runtime 两类 fixture、两种模式、移动宽度、任务重启。
- Reference `src/web/sdk-runtime/CandidatePrompt.ts`、`ExecutionSettings.ts`、`UserTakeoverDetector.ts`：复用现有能力，不扩大重构。

当前 renderPanel 每次活动都 replaceChildren，并销毁/重建 CandidatePrompt；close 会移除 panel。compact 不能简单调用 close，否则没有最新活动容器。当前 setTaskState('running') 会在 task.offered 和 executing/confirmed 时触发，因此必须按“每个任务仅首次 running”收缩。

## Task 1：展示状态及首次运行收缩

**Files:** CollaborationOverlay.ts；tests/collaboration-overlay.test.ts。

**Interfaces:** 公共方法保持不变：setTaskState(state: TaskState, onResume?: () => void): void、appendActivity(text: string): void。新增私有字段和方法：

```ts
type DisplayMode = 'launcher' | 'expanded' | 'compact'
private displayMode: DisplayMode = 'launcher'
private collapsedForRun = false
private setDisplayMode(mode: DisplayMode): void
```

- [ ] RED：用现有测试 helper 写首次 running 后 compact、重复 running 保持 expanded、新任务重新收缩三条行为测试。测试通过公开按钮驱动视图，不访问私有字段。

```ts
const { shadowRoot } = createShadowRoot(true)
const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
const root = shadowRoot as unknown as FakeElement
openPanel(root)
setScriptedJson(root)
find(root, e => e.textContent === '开始执行')!.click()
expect(root.querySelector('[data-maycur-ai-compact="true"]')).toBeNull()
overlay.setTaskState('running')
expect(root.querySelector('[data-maycur-ai-compact="true"]')).not.toBeNull()
find(root, e => e.attributes.get('aria-label') === '展开 AI 协作')!.click()
overlay.setTaskState('running')
expect(root.querySelector('[data-maycur-ai-compact="true"]')).toBeNull()
expect(panel(root)).not.toBeNull()
```

- [ ] Run `rtk npm test -- tests/collaboration-overlay.test.ts`；失败必须来自未出现紧凑视图，不是 FakeElement 缺 API。
- [ ] GREEN：在第一次 running 时设 collapsedForRun=true 和 compact；idle 时重置标记。展示切换集中到 setDisplayMode，保留单个 aside，分别设置 `data-maycur-ai-panel` 或 `data-maycur-ai-compact`；launcher 随 displayMode 隐藏/显示。

```ts
if (state === 'running' && !this.collapsedForRun) {
  this.collapsedForRun = true
  this.setDisplayMode('compact')
}
// idle 分支：collapsedForRun=false；从终态新建任务时进入 expanded。
```

- [ ] GREEN：重复状态、appendActivity、renderOffer 不修改 displayMode。启动错误不触发收缩。destroy 清理所有展示元素。
- [ ] 重跑测试；审阅首次注入/关闭/再次打开的既有测试；记录此任务差异，选择性提交。

## Task 2：紧凑活动与完整历史

**Files:** CollaborationOverlay.ts；tests/collaboration-overlay.test.ts。

**Interfaces:** 新增私有 `renderCompact(): void`，复用 activities 数组。compact 只读取 `activities.at(-1)?.split('\n')[0]`；原有 usage 解析和完整活动渲染保留在 expanded 分支。

- [ ] RED：追加两条活动后 compact 只展示最后一条的标题；展开后两条均在，完整 usage 未丢失。

```ts
overlay.appendActivity('正在填写：金额\n证据：native / native-editable')
overlay.appendActivity('已完成：填写 金额\n模型用量：调用 #2；耗时 1.2s；输入 123 tokens；输出 45 tokens；')
const compact = root.querySelector('[data-maycur-ai-compact="true"]')!
expect(text(compact)).toContain('已完成：填写 金额')
expect(text(compact)).not.toContain('Tokens')
expect(text(compact)).not.toContain('native-editable')
find(root, e => e.attributes.get('aria-label') === '展开 AI 协作')!.click()
expect(text(panel(root)!)).toContain('正在填写：金额')
expect(text(panel(root)!)).toContain('Tokens：123 / 45')
```

- [ ] Run overlay 测试并确认 RED。
- [ ] GREEN：添加固定尺寸紧凑正文、两行截断、状态文字及简短辅助文案，采用 textContent 写活动内容。任务终态/待确认标题优先于普通活动标题，晚到活动不能掩盖失败或等待处理状态。
- [ ] expanded 更新记录时保留滚动位置：更新前记录是否距底部 ≤24px，在底部才跟随滚动，否则恢复 scrollTop。不要在活动到达时重建聚焦中的控制按钮或候选表单；将活动列表更新与视图重建分开，候选区仅在候选/展示状态变化时更新。
- [ ] Run overlay 测试；对 200 条活动验证折叠/展开数量不变；记录差异，选择性提交。

## Task 3：浮条控制、候选确认及终态

**Files:** CollaborationOverlay.ts；tests/collaboration-overlay.test.ts；参考 CandidatePrompt.ts。

**Interfaces:** 复用 setRunControls({pause,resume,cancel})、renderCandidate(request,onConfirm,onGuide)。私有共享按钮创建逻辑供两个视图使用；不新增 transport API。

- [ ] RED：compact 暂停只调用一次 onPause；服务端 paused 后出现继续；重复点击和活动重渲染期间均不得二次派发。

```ts
const pause = vi.fn(), resume = vi.fn(), cancel = vi.fn()
overlay.setRunControls({ pause, resume, cancel })
find(root, e => e.attributes.get('aria-label') === '暂停协作')!.click()
overlay.appendActivity('正在观察页面')
find(root, e => e.attributes.get('aria-label') === '暂停协作')?.click()
expect(pause).toHaveBeenCalledTimes(1)
overlay.setTaskState('paused')
find(root, e => e.attributes.get('aria-label') === '继续协作')!.click()
expect(resume).toHaveBeenCalledTimes(1)
expect(cancel).not.toHaveBeenCalled()
```

- [ ] RED：renderCandidate 后保持 compact，出现“处理”；点击只展开不触发 onConfirm/onResume；选择一次调用一次确认；新活动不清空候选用户输入。复用本文件既有 candidate fixture，confirmedCandidateIds 去重断言继续生效。
- [ ] RED：参数化 ready/failed/cancelled/paused/waiting_user，验证不会自行展开、终态无继续按钮；启动失败保持 expanded；新任务回设置并重置首次收缩。
- [ ] Run overlay 测试并确认预期 RED。
- [ ] GREEN：UI 增加请求中防重入标记，点击暂停/继续后立即禁用按钮，收到状态确认或失败后释放；不要本地把任务直接标记 paused/running。候选优先提供处理入口，不提供绕过候选的 resume。
- [ ] GREEN：展开复用 CandidatePrompt；收缩可销毁候选 DOM，但保留 request/回调，确认后再清理。终态不展示遗留候选。取消按钮明确文案并沿用现有确认机制。浮条不给自动重试按钮。
- [ ] Run `rtk npm test -- tests/collaboration-overlay.test.ts tests/runtime-client.test.ts tests/user-handoff-journal.test.ts tests/user-takeover-detector.test.ts`；记录差异，选择性提交。

## Task 4：真实浏览器、IIFE 集成与交付

**Files:** tests/e2e/runtime-demo.spec.ts、tests/e2e/runtime-injection.spec.ts；仅必要时调整 iife-entry.ts。

**Interfaces:** 保留现有 WebSocket 消息结构。E2E 用现有静态/动态注入、framesent 监听以及 mock provider 测试方式，不调用付费模型验证 UI。

- [ ] RED：新增/更新用例，开始后等待 compact，再点击展开读取原有完整记录；不能只改旧测试为接受元素消失。

```ts
const root = page.locator('[data-maycur-ai-runtime="true"]')
await root.getByRole('button', { name: '开始执行', exact: true }).click()
await expect(root.locator('[data-maycur-ai-compact="true"]')).toBeVisible()
await root.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
await expect(root.locator('[data-maycur-ai-panel="true"]')).toBeVisible()
```

- [ ] 验证 baseline/adversarial × Agent/scripted 的开始路径；Agent 复用 mock 消息确认，scripted 至少一条实际填写到 ready；书签 static/dynamic 两条路径均覆盖。
- [ ] 验证暂停→人工编辑宿主→继续的现有 handoff 内容仍发送；展开/收缩前后不存在新 run.start/task.resume/user.takeover 消息。保存原始 framesent 列表，按消息 type 精确计数。
- [ ] 验证 390px 移动视口：浮条包围盒不超出 viewport，按钮可点；浮条外的宿主输入可操作。键盘 Tab 可到控制按钮，焦点在活动更新后保持；aria-live 仅播报最新活动，reduced-motion 下关闭脉冲动画。
- [ ] 验证错误、候选、完成三种截图，对照 collaboration-preview.html。最终截图使用真实 SDK，不能使用原型冒充。
- [ ] Run `rtk npm test`。
- [ ] Run `rtk npm run build`，产出新版 IIFE。
- [ ] Run `rtk proxy npm exec -- playwright test tests/e2e/runtime-demo.spec.ts tests/e2e/runtime-injection.spec.ts tests/e2e/collaboration.spec.ts --reporter=line`。
- [ ] 若有新失败，区分 UI 契约变化与执行回归；后者必须诊断，不通过放宽断言绕过。
- [ ] 审阅 diff，确认没有改服务器状态机、DOM 启发规则、历史保留机制；检查 git status，避免吞并已有修改。
- [ ] 重启/刷新实际 Vite 服务，检查 `/dist/ai-page-runtime.iife.js` 包含新紧凑容器代码，8000 `/health` 返回 agentAvailable=true；提示用户刷新宿主并重新注入书签。

## 完成标准与计划自审

### 2026-09-08 实施记录

核心展示和控制逻辑已在 CollaborationOverlay 实现，保留隐藏的完整面板与轻量紧凑容器，共享单份任务和活动数据。相对于计划的单个 aside，这是为减少已有设置和状态迁移改动采用的局部实现选择；同一时刻只展示一个视图。活动更新仅更新历史列表或最新文案，保留当前候选及控制焦点。

已完成首次收缩、手动展开保持、暂停/继续防重入、候选待确认入口、终态优先、新任务重置及销毁保护。全量单元342通过/2跳过；相关浏览器组合28通过/4跳过；构建通过。详细证据与未执行的扩展测试见 `testing/requirements/2026-09-08-compact-workbench/2026-09-08-compact-workbench-test-cases.md`，本计划逐步复选框不代表每个设计用例已逐项执行。未提交混合工作区变更。

- Task 1 对应首次收缩、手动偏好和新任务隔离；Task 2 对应最新活动、完整历史及布局；Task 3 对应控制、候选、失败与终态；Task 4 对应两入口两模式、消息链路及移动端验收。
- 只显示最新一条不等于只保存一条；旧记录清理时机维持新任务 reset，不绑定 compact。
- 暂停控制使用服务端状态确认，原型 500ms 计时器不进入产品。
- 不新增“模型正在思考”推断；只有任务运行和现有活动能作为展示事实。
- 首期不新增拖拽位置持久化、通知系统、自动重试或用户偏好存储。
- 本次交付只包含实施计划，所有执行复选框应保持未勾选；不声称产品交互已经实现。
