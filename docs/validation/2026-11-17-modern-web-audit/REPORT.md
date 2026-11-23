# 现代前端专项审计

日期：2026-11-17。范围：`src/web`、入口 HTML、Vite/Playwright 配置，以及协作界面相关测试和现行合同。只新增审计材料，没有修改产品源码、夹具、项目规则或 CI。

## 结论

优先处理原生模态框中的 SDK 可操作性，其次修复隐藏状态、焦点和标签。当前已有 Shadow DOM、原生按钮/选择框、Popover 顶层增强、安全文本渲染及部分响应式布局；没有证据支持更换框架或整体重写。

本轮确认 1 项 P1、5 项 P2，以及 1 项 P3 优化机会。优先级表示建议处理顺序，不表示已测发生频率或完整 WCAG 符合性。

`modern-web-guidance legacy-scan src/web --json` 检查 38 个指南的 52 条规则，命中 0 项。工具自述仅覆盖约 20% 指南；下面的问题通过源码核对和真实 Chrome 组件探针发现，不能用零命中抵消。

## 版本、方法与证据

- HEAD：`247a6e50e529cc14a64db43ba8bf6a695a615e21`，在既有 dirty 工作区执行。9 个相关源码/配置/锁文件 SHA-256 见原始 JSON。
- 工具包：`modern-web-guidance 1.0.1`；搜索 skill-version：`2026_11_10-47b4c80e`。
- 浏览器：本机 Chrome `157.0.8103.79`；桌面 1280×800，窄屏 320×640 CSS px。
- SDK 检查通过 Vite 直接导入当前组件源码，挂载真实 Shadow DOM；回调为本地替身，不连接 AgentCore。标准夹具检查使用真实 React `/` 页面。不是构建后 IIFE 全链验收。
- 探针通过动态本机端口启动独立 Vite，拒绝跨 origin 网络请求，结束时关闭浏览器和服务；未修改日常服务。
- 沿用 `TCON-UI-01/02`、`TCON-RUN-01` 和 compact-workbench 的 C-025/026/027 作为相关测试背景。本次为这些范围的补充探查，不宣称完整用例通过。
- 合同依据：`openspec/specs/collaboration-interface/spec.md` 的 Anchored question interaction、Independent workbench presentation。

复跑命令（仓库根目录）：

```sh
node docs/validation/2026-11-17-modern-web-audit/probe.mjs
npx --offline -y modern-web-guidance@latest legacy-scan src/web --json
```

脚本内断言用于确认缺陷仍能复现，`reproductionAssertions=passed` **不表示产品通过验收**。后续修复应将对应 oracle 转成正常行为回归，不以继续通过缺陷断言为目标。

原始证据：

- [第一次组件探针](raw/browser-probe.json)：03:45:39–03:45:41 UTC，所有复现断言通过，零 pageerror。
- [第二次补充探针](raw/2026-11-17T03-46-37.730Z/browser-probe.json)：03:46:37–03:46:39 UTC，新增原生宿主模态框，所有复现断言通过，零 pageerror。
- [旧模式扫描](raw/legacy-scan.json)。
- [可复跑探针](probe.mjs)。

第一轮窄屏采样发生在 resize 的 rAF 定位完成前，得到旧坐标 bottom=784。第二轮等待两帧后 bottom=322、视口高640、无横向溢出。第一轮保留，但不把这个瞬时采样结果报告为持续越界缺陷。

## 已确认发现

### MW-01 / P1：原生宿主模态框打开后，问答层可见但无法输入

- 入口：`src/web/sdk-runtime/CollaborationOverlay.ts:53` 将 SDK 根节点提升为 manual popover；`src/web/sdk-runtime/iife-entry.ts:43` 把根节点放在 body；`src/web/sdk-runtime/AnchoredUserQuestionPrompt.ts:64` 通过截断 `focusin` 应对宿主焦点管理。
- 复现：先创建 SDK Overlay，再在宿主页打开原生 `dialog.showModal()`，随后显示自由输入问题。探针读取到 `modal=true`、`popoverOpen=true`、`questionVisible=true`，但对问答 textarea 调用 `focus()` 后仍聚焦在宿主模态框输入框，`questionCanFocus=false`。
- 原因：原生模态状态下的外部内容不可交互，不是一个可以靠 `focusin.stopImmediatePropagation()` 修复的 JS 焦点争抢。现有 popover 顶层处理不足以保证这条路径可操作。
- 影响：需要人工补充才能继续的任务会卡住，直接不符合 Anchored question interaction 的宿主模态框场景。当前证据是受控原生宿主页，不能扩大为所有 Ant Design 或每刻弹框都失败。
- 建议：先在同一修复 change 明确 SDK 与活动宿主模态框的挂载、可交互范围和生命周期，再处理共同机制；不要移除宿主模态约束或只增加 z-index。保持宿主页其余区域原有不可交互行为。
- 回归：SDK 先/后于模态框初始化、原生/组件库模态框、无模态框邻例、问题替换/销毁、输入及实际发送一次；检查 `:modal`、真实焦点和回调。
- 证据：[原生模态框截图](raw/2026-11-17T03-46-37.730Z/native-host-modal.png)，JSON `nativeHostModal`。相关规则 R02、R06、R08；未修复。

### MW-02 / P2：补充答案区域设了 hidden，实际上仍然显示

- 位置：`src/web/sdk-runtime/AnchoredUserQuestionPrompt.ts:87` 设置 `.maycur-ai-question-form{display:grid}`，`:151` 和 `:178` 用 `hidden` 切换同一元素。
- 证据：初始 `hidden=true`，但 computed `display=grid`、textarea 可见；点开再收起后仍可见。
- 影响：“补充其他答案”处于未展开状态时就暴露输入和发送控件，视觉状态与 `aria-expanded` 不一致。
- 最小修复方向：让 grid 布局只作用于非隐藏状态，或明确该组件的隐藏样式。不要为了这个问题引入状态库。
- 回归：有选项时初始隐藏、展开/收起、无选项时直接输入；断言实际可见性和键盘可达性，不能只断言 `.hidden`。
- 证据：JSON `questionForm` / `collapsedFormStillVisible`；[桌面截图](raw/2026-11-17T03-46-37.730Z/question-desktop.png)。相关规则 R06、R08；未修复。

### MW-03 / P2：带新执行统计的活动消息会移除当前焦点控件

- 位置：`src/web/sdk-runtime/CollaborationOverlay.ts:89` 在 execution.sequence 更新时调用 `renderPanel(false)`，`:272` 重建 compact 子节点，`:496` 重建 panel 子节点。实际 runtime 在 `src/web/sdk-runtime/iife-entry.ts:133` 传入 activity.execution。
- 对照：聚焦“暂停协作”，普通活动更新后焦点仍在按钮；带更大 sequence 的统计更新后，shadowRoot.activeElement=null，document.activeElement=BODY。
- 影响：用户操作暂停/继续/展开时可能被正常进度刷新打断。已有只覆盖普通活动消息的保焦点证据不能覆盖统计更新分支。
- 邻近问题：首次用键盘打开面板、关闭面板后均落到 BODY；现有代码只为部分展开/收缩路径恢复焦点。
- 最小修复方向：保持交互控件节点稳定，局部更新文本和统计。对有意移除面板的操作显式选择合理回焦点位置；不要为非模态协作面板增加模态 focus trap。
- 回归：普通活动/新统计/重复统计、展开与收缩、暂停草稿输入、首次打开和关闭，均读真实 activeElement。
- 证据：JSON `plainActivityFocus` / `snapshotActivityFocus` / `firstOpen` / `closeFocus`。相关规则 R06、R08，以及现行展示与焦点合同；未修复。

### MW-04 / P2：已有焦点样式被输入框的行内 outline:none 覆盖

- 位置：`src/web/sdk-runtime/ExecutionSettings.ts:70`、`:74`；公共焦点规则位于 `CollaborationOverlay.ts:61`。
- 证据：脚本输入框 `:focus-visible=true`，但 computed `outlineStyle=none`，boxShadow=none。CSS 仍记录 outlineWidth=3px，并不意味着轮廓可见。
- 影响：项目声明的统一键盘焦点轮廓在这两个主要输入控件上失效。文本光标仍可能提供部分焦点提示，本报告不凭此单项宣告整页违反 WCAG。
- 最小修复方向：删除这两处行内 outline 抑制，复用现有焦点规则，并复核轮廓对比度及强制颜色模式。
- 现有测试 `tests/collaboration-overlay.test.ts:283` 只验证字符串含 `button:focus-visible`，无法发现 CSS 层叠后的结果。
- 回归：真实键盘聚焦脚本和任务输入框，检查渲染后的焦点提示；无需新增组件封装。相关规则 R06、R08；未修复。

### MW-05 / P2：标准夹具宣称模态，实际使用非模态 dialog

- 位置：`src/web/host-form/ExpenseForm.tsx:54` 使用 `<dialog open aria-modal="true" role="dialog">`；窄屏 CSS 位于 `src/web/host-form/expense-form.css:16`。
- 证据：`open=true`、`ariaModal=true`，但 `matches(':modal')=false`；背景标题可获得焦点，按 Escape 后 dialog 仍在。
- 在 320×640 视口下，dialog 顶部约560、底部约1200；它并没有呈现声明意图中的视口全屏模态效果。页面可滚动，不据此声称内容永久不可达。
- 影响：语义与行为不符；这类夹具的成功不能证明 SDK 能在原生模态页工作。MW-01 就需要真实模态状态才能暴露。
- 建议：若此场景意图为模态，采用实际模态生命周期并将关闭事件同步到 React 状态；若意图为非模态，则去掉错误声明，并单独保留真正的原生模态回归夹具。不要一次替换所有 adversarial 控件，它们有特定测试目的。
- 证据：JSON `baselineDialog` / `backgroundCanFocus` / `dialogSurvivesEscape`；[窄屏夹具截图](raw/2026-11-17T03-46-37.730Z/baseline-dialog-320.png)。相关规则 R06、R08；未修复。

### MW-06 / P2：问答自由文本缺少持续可见且关联的标签

- 位置：`src/web/sdk-runtime/AnchoredUserQuestionPrompt.ts:152` 创建 textarea，仅设置 placeholder。
- 证据：labels.length=0、aria-label=null，placeholder 为“补充其他答案”。问题标题只通过 aria-labelledby 关联到外层 dialog。
- 影响：用户输入后 placeholder 消失，控件没有持续的标签。部分浏览器可能把 placeholder 用作名称回退，因此本报告不声称可访问性树里的名称必然为空。
- 最小修复方向：将可见问题或补充输入标签与 textarea 显式关联，把提示/示例与名称分开。
- 回归：空值与已填值的标签、键盘路径和可访问性名称；真实读屏播报另验。相关规则 R08；未修复。

### MW-07 / P3：rAF 包装没有合并同一帧内的定位请求

- 位置：`src/web/sdk-runtime/AnchoredUserQuestionPrompt.ts:206` 监听 scroll/resize，并观察 body 全部子树属性；`:273` 每次事件都排一个 rAF，但没有 pending frame 标识。
- 证据：同一轮同步派发20次 resize，排入20个 rAF 回调。`refreshing` 只覆盖异步 target 刷新期间，不能合并所有尚未开始的定位回调。
- 影响范围：证明冗余调度存在；没有测真实长页面 INP、CPU 占用或用户可感卡顿，不能报告性能收益百分比。
- 最小优化方向：一个待执行 frame 合并定位请求，读取尺寸后批量写样式；销毁时清理。先保留现有锚点失效和 reserved rect 避让语义。
- 回归：突发 scroll/resize/mutation 最终位置正确，销毁后无写入，相关锚点变化未遗漏；真实负载下测量后才判断是否进一步收窄观察范围。

## 保留的设计与未证实风险

- 保留 Shadow DOM 和组件局部文本渲染。检查的问答、候选和活动展示用 textContent，不能把这些视为需要 HTML sanitizer 的插值；这也不是全项目安全认证。
- 保留现有原生 button/select/textarea。不要仅为“现代化”增加 UI 库、拖拽、动画、暗色或 Service Worker。
- Overlay 已有 `showPopover` 能力检测和 z-index 回退，不能报告“完全没有使用原生顶层能力”。MW-01 是具体宿主模态互操作问题。
- QuestionAnchorLayout 不只有锚点贴边，还处理工作台 reserved rect 和窄屏回退。不能直接用 CSS Anchor Positioning 替换后丢掉这些行为；先确定支持政策，再比较可删除多少逻辑。
- 两帧稳定后的320px问题卡片宽度300px、无横向溢出，属于已观察的正常邻例；不等价于手机软键盘、系统缩放和安全区域验证。
- 现有内联样式可读性欠佳，但此轮没有证明“抽成一套设计系统”能解决上述行为缺陷，不建议先大规模搬动样式。
- 未在审阅的入口文档找到明确最低浏览器/内嵌 WebView 支持矩阵；Playwright 只配置 Chrome。这是产品支持边界缺口，不是 Safari/Firefox 已失败的证据。
- 问答层使用 innerHeight/100vh 且未监听 visualViewport。软键盘和 pinch zoom 仍需真机验证，未列为已复现缺陷。
- 活动历史存在完整重建路径，但未测历史规模下的耗时。不要预先引入虚拟列表，也不要给宿主页面批量加 content-visibility，避免改变 SDK 观察合同。
- 动态 aria-live 节点存在整体替换路径；本次未使用屏幕阅读器，播报丢失/重复仍为待验证风险。

## 建议补的工程约束

沿现有 R06/R08/R11 落成浏览器检查，不再复制一份泛化“现代前端规范”：

1. **模态夹具必须证明自己真的模态。** 需要测模态时断言 `:modal` 和背景不可交互；单有 role/aria-modal 不够。为宿主原生模态、组件库模态和无模态分别保留场景。
2. **可见性、焦点与 CSS 由真实浏览器判定。** 隐藏应不可见且不可 Tab 到；活动和统计刷新不移除焦点；关闭后回到明确控件。FakeElement 的 CSS 字符串断言不能作为这些行为的完成证据。
3. **固定少量高价值状态。** 首次打开、收起/展开、自由输入切换、新统计消息、宿主模态、销毁；布局覆盖320px和桌面，200%缩放、强制颜色、真实软键盘另有明确执行入口。
4. **先声明浏览器支持政策，再选平台 API。** Vite target、CSS/API fallback 和 Playwright 项目应与之相符；支持多个引擎才添加相应验收，不从 Chrome 单测推断所有浏览器可用。
5. **原生特性按能替代的职责采用。** 原生 dialog/popover 解决焦点/顶层等相应机制；保留 SDK 的跨宿主和工作台避让要求，不为追新增加默认 polyfill 或移除必要回退。

建议顺序：先 MW-01 与 MW-05 建立可信模态回归，再处理 MW-02/03/04/06，最后在测量支持下处理 MW-07。实现前沿既有 OpenSpec 流程确认修复范围；本报告不将建议标为已采纳任务。

## Modern Web Guidance 使用记录

实际搜索：`accessible floating panel`、`responsive virtual keyboard`。

实际完整读取：`dialog`、`viewport-aware-dropdowns`、`drag`、`accessibility`、`performance`、`form-factor-adaptation`。

| 指南 | 本轮应用于审计的规则 | 对本项目的结论 |
| --- | --- | --- |
| dialog | “DON'T open it with show() or the open attribute.”（模态分支） | 对照 MW-05，并用真实 showModal 区分 MW-01 |
| accessibility | “Don't use placeholders as primary labels” | MW-06；同时按指南核对实际焦点、ARIA 与行为一致性 |
| performance | “DO debounce or throttle rapid event listeners” | MW-07 的突发事件探针；没有据此编造卡顿或提速 |
| form-factor-adaptation | “Keep content inside its box” | 检查320px实际布局，并保留采样时机纠正 |
| viewport-aware-dropdowns | 指南要求新平台定位能力保留相应回退 | 仅列渐进优化候选，不删除现有避让算法 |
| drag | 拖拽只解决移动，不决定展示、焦点或层叠 | 项目没有本轮需要的新拖拽能力，不采用 |

指南用于审计，没有应用产品代码变更。外部 web 查询未返回可用正文；本报告不独立背书指南内具体浏览器发布时间/版本矩阵，不据其日期宣称兼容性已通过。

## 完成与限制

已完成指南检索/阅读、旧模式扫描、定向源码/合同核对、两轮真实 Chrome 探针、截图检查与复现脚本自校。

未运行本轮全量 npm test/build/E2E；此前回归通过属于此前版本和范围。未运行 Lighthouse/axe、读屏、Firefox/WebKit、真实手机软键盘、200%浏览器缩放、性能基准、构建后 IIFE 全流程、真实模型或每刻 UAT。模型/provider/Langfuse 均不适用本次纯本地 UI 探针。
