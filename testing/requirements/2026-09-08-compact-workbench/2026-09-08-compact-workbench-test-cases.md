# 执行浮条：测试用例与单元测试点

> **当前状态（2026-09-15）：** 下方表格是初始测试设计快照，“全部为设计、待实现”不再描述当前状态。首批核心自动化已在文末执行记录通过；未执行项以文末“覆盖限制”为准。历史表格不逐项改写，避免破坏当时的测试设计证据。

## 范围与依据

依据为[测试分析 T-001 至 T-010](./2026-09-08-compact-workbench-test-analysis.md)及其引用的已确认实施计划。以下全部为设计，未执行；C-001 至 C-021 是单元测试切片，C-022 至 C-024 是集成/浏览器链路，C-025 至 C-028 是真实交互验证。

本文件 C 编号在本需求内唯一；表内 T 引用均指上述分析。已有行为检查列为回归保护，新增行为须先验证 RED。每个用例独立创建 Overlay/页面，不能依赖前一用例的产物。

## 数据与准备

- 单元沿用 `tests/collaboration-overlay.test.ts` 的 createShadowRoot、FakeElement、find、text、scriptedJson、deferred。用真实 CollaborationOverlay，只有 DOM 环境及外部控制回调替换。
- 启动场景：打开启动按钮、填入合法 scriptedJson、点击开始；显式调用 setTaskState 模拟权威状态。Agent 分区选择现有执行模式和合法 taskInput。
- 候选场景复用现有完整 candidate.request fixture，每条独立 confirmationId；2/4 项使用快速选择，5 项按现有原页面引导，不能假设都呈现账户按钮。
- 控制在途用 deferred/显式 setTaskState，不跑模拟网络定时器。每次断言查当前渲染树，不使用已被移除的旧按钮代替当前按钮。
- 预期来自实施计划的交互契约。表内“紧凑/完整”使用公开容器可见性，“回调”计数是外部动作契约，“记录”通过 DOM 文本及条目读取。
- 当前条件：所有新增交互均待目标实现及测试代码；已有回归的当前运行结果待核实。浏览器服务、产物版本与 viewport 在执行时核实。

## 单元用例

| ID / 来源 | 场景与操作 | 预期与区分力 | 最小证据 / 准备顺序 |
| --- | --- | --- | --- |
| C-001 / T-001 | 合法开始但未收到 running；随后注入首次 running | 开始中完整、onStart 一次；首次 running 才出现紧凑。阻止以本地点击冒充任务接受 | 两时点 DOM 与调用次数；Task 1 |
| C-002 / T-001 | 首次运行收缩→用户展开→重复 running、renderOffer、appendActivity | 始终完整；不会每条消息都收缩 | 当前容器与回调次数；Task 1 |
| C-003 / T-001 | 分别在紧凑/完整中走 paused→resuming→running | 恢复前后保持用户视图；不触发新任务首次收缩 | 参数化两组容器结果；Task 1 |
| C-004 / T-001 | 无效 JSON 点击开始；另例合法开始后 setTaskFailed，未曾 running | 无效输入不调 onStart；失败保留完整和错误、可新建任务 | alert 文本、onStart 次数；Task 1 |
| C-005 / T-002 | running 下展开→收缩三次，不注入任务事件 | pause/resume/cancel/reset 均零次，onStart 仍一次；历史内容相同 | 调用次数和记录文本；Task 1 |
| C-006 / T-003 | 紧凑无活动→一条→第二条多行活动，包含技术证据和 usage | 显示等待执行信息→第一标题→仅第二标题；无证据和 usage 泄漏到浮条 | 浮条文本；Task 2 |
| C-007 / T-003 | 追加两条含 token/transfer/失败用量记录，收缩后展开 | 完整记录保留标题、细节及原有用量展示，无重复/遗漏；三种 usage 分区 | 条目内容与数量；Task 2 |
| C-008 / T-003 | 独立样本 0、1、200 条；在第100条收缩，再追加至200并展开 | 条目数量及首尾均准确、顺序不变；compact 不实现日志截断 | 首/末条与条目数；Task 2 |
| C-009 / T-003 | 标题包含 `<img src=x onerror=...>`、引号、换行、中文长文本 | 以普通文本展示，不生成 img/script；长标题完整内容在详情可取 | DOM 节点种类、文本；Task 2，长文本尺寸另测 C-025 |
| C-010 / T-004 | running 点击暂停；注入活动导致更新；重新查询当前暂停按钮再次点击；再注入 pausing→paused | 一次 onPause；在确认前不得显示已暂停或可继续；paused 后继续可用 | 回调计数+逐时点按钮；Task 3 |
| C-011 / T-004 | paused 点击继续；活动更新后再次查询继续；注入 resuming→running | 一次 onResume；恢复中禁用，running 后暂停可用，视图不变 | 回调计数+状态文案；Task 3 |
| C-012 / T-004 | 在 pausing/resuming/cancelling 中注入活动；另例在等待响应时注入 failed | 过渡控制不可二次派发；failed 展示错误及新任务入口，无永久“正在…” | 三状态数据表+失败按钮；Task 3 |
| C-013 / T-004 | 完整视图点击取消，分别模拟确认框 false/true；接受后收到 cancelling→cancelled | 拒绝时 onCancel=0，接受=1；无继续；提示已填内容保留；紧凑不出现取消按钮 | 确认参数与计数；Task 3 |
| C-014 / T-005 | compact 收到 candidate.request，再收到 waiting_user，点击处理 | 保持紧凑直到点击；展开候选可达；onConfirm/onResume=0；不得出现可绕过候选的继续 | 两时点 DOM、回调计数；Task 3 |
| C-015 / T-005 | 待确认候选 A，展开→收缩→追加活动→展开；选择第二候选，随后同 confirmationId 重发 | 候选 A 数据不丢；确认值等于第二项 ID，一次确认；重发不能再次操作 | 候选 ID/文案、回调参数；Task 3 |
| C-016 / T-005 | 候选 A 等待异步引导结果时，用 B 替换；随后 A 的 deferred resolve | 仅 B 可操作，旧高亮/旧确认不复活 | 当前候选 ID、引导 DOM；Task 3，扩展既有保护 |
| C-017 / T-005 | 2/4/5 个候选分别在紧凑中出现并点击处理；另例未确认时进入终态 | 2/4 快选，5 项沿用原页面引导；终态不展示候选或继续，无自动确认 | 候选按钮/引导和回调次数；Task 3 |
| C-018 / T-006 | ready/failed/cancelled × 紧凑/完整；再注入“正在填写”晚到活动 | 终态展示优先、视图不变、无自动展开/消失；完整历史仍记录晚到活动 | 六组可见状态/按钮；Task 3 |
| C-019 / T-006 | running 时最新活动文字“已完成：保存明细” | 仍显示协作进行中，不能显示整任务完成；无活动时显示等待，不臆测模型思考 | 状态及辅助文案；Task 3 |
| C-020 / T-006 | 任务A已结束，用户展开并点击开始新任务；提交B且首次 running | reset 一次、设置完整、A活动清空；B首次 running 再收缩；不复用A候选/防重标记 | 历史、按钮、回调计数；Task 3 |
| C-021 / T-006 | 有待处理候选/异步引导时 destroy；随后 appendActivity/setTaskState/resolve | 没有启动按钮、面板、浮条或新回调；资源不会复活 | DOM与回调计数；Task 3，扩展既有保护 |

## 集成、浏览器与探索任务

| ID / 来源 | 场景与操作 | 预期 / oracle | 最小证据 / 条件 |
| --- | --- | --- | --- |
| C-022 / T-002 | 实际 IIFE 运行已接受，记录 WebSocket 帧基线；展开/收缩；再点击暂停一次 | 展开/收缩新增 run.start/task.resume/task.pause/user.takeover 为0；暂停新增 task.pause 为1。排除正常 observe 等业务消息，不能要求总帧数不变 | type 和关联标识计数；待实现集成用例 |
| C-023 / T-007 | 紧凑暂停，收到 paused 后人工修改宿主值，点击继续；读取 task.resume 及随后观察请求 | resume 带既有 handoff 事件/目标/结果描述，观察反映新值；不重放旧操作。复用现有结果描述契约，不擅自要求日志传完整敏感值 | 脱敏帧+宿主值+顺序；待实现集成用例 |
| C-024 / T-008 | Runtime baseline/scripted、Runtime adversarial/scripted、Runtime baseline/Agent、书签static/Agent、书签dynamic/scripted、Runtime adversarial/Agent | 所有路径首次接受后收缩；用户展开后不受重复状态影响。Agent用mock消息；至少一条scripted真实填写到ready并断言宿主值；不实际提交 | 入口/模式矩阵+消息+宿主结果；待构建与浏览器用例 |
| C-025 / T-009 | 390px/1280px 宽；短/超长中文标题；桌面200%缩放；暂停/待处理/终态 | 浮条在视口内，无横向溢出；标题最多两行且不压住控制；浮条外宿主字段可操作，紧凑高度不随内容增长 | boundingBox、截图、宿主输入值；待浏览器 |
| C-026 / T-009 | Tab至暂停/展开按钮，持续注入活动；键盘展开/收缩；prefers-reduced-motion | 未因活动重建丢焦点；切换后焦点到对应展开/收缩按钮；按钮具有可读名称，aria-live仅最新活动；reduced-motion无脉冲。屏幕阅读器实际播报若未实测，单独保留限制 | activeElement、ARIA/动画状态；待浏览器 |
| C-027 / T-009 | 完整历史溢出；距底部分别23/24/25px时追加新活动；用户向上阅读再收缩展开 | 23/24px跟随到底，25px保持原scrollTop；阅读位置在展示切换后保留；候选控件聚焦/选择不被活动更新清空 | 更新前后scrollTop/scrollHeight/clientHeight与焦点；待浏览器 |
| C-028 / T-010 | 探索章程：用模拟事件流覆盖快速进度、暂停确认延迟、候选弹出、宿主Modal和用户编辑交错；桌面及移动各走一遍 | 固定oracle：无重复控制消息、确认入口可达、宿主可编辑、终态清楚。观察遮挡和阅读负担，不编“100ms内完成”性能SLA。发现丢状态/误派发立即记录最小事件序列并停止该链 | 最小事件序列、截图或短录屏；待实现及授权执行 |

## 可直接实现的首批测试结构

在 `tests/collaboration-overlay.test.ts` 内复用现有 helper：

```ts
it('C-002: manually expanded workbench survives repeated running events', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const root = shadowRoot as unknown as FakeElement
  openPanel(root)
  setScriptedJson(root)
  const start = find(root, e => e.textContent === '开始执行')
  expect(start).toBeDefined()
  start!.click()
  overlay.setTaskState('running')
  expect(root.querySelector('[data-maycur-ai-compact="true"]')).not.toBeNull()
  const expand = find(root, e => e.attributes.get('aria-label') === '展开 AI 协作')
  expect(expand).toBeDefined()
  expand!.click()
  overlay.setTaskState('running')
  expect(panel(root)).not.toBeNull()
  expect(root.querySelector('[data-maycur-ai-compact="true"]')).toBeNull()
})
```

首次跑可能先在“compact 未出现”失败，这是 C-001 行为尚未实现。应先完成 C-001；之后 C-002 的有效 RED 应发生在最后“重复 running 仍完整”断言。不能将前置失败当作重复状态缺陷已被证明。

目标命令：

```sh
rtk npm test -- tests/collaboration-overlay.test.ts -t 'C-002'
rtk npm test -- tests/collaboration-overlay.test.ts tests/runtime-client.test.ts tests/user-handoff-journal.test.ts tests/user-takeover-detector.test.ts
rtk npm run build
rtk proxy npm exec -- playwright test tests/e2e/runtime-demo.spec.ts tests/e2e/runtime-injection.spec.ts tests/e2e/collaboration.spec.ts --reporter=line
```

## 执行记录

2026-09-08 已执行首批实现验证。以下记录只覆盖列出的断言，不将全部设计用例视为通过。

| 用例 | 版本 / 环境 / 时间 | 实际结果 | 证据 | 后续 |
| --- | --- | --- | --- | --- |
| C-001、C-002、C-006、C-007 | 当前工作区 / Vitest | 首次 RED 为首次 running 后 compact 为 null；实现后通过 | `compact workbench starts on acceptance and respects manual expansion` | 首次收缩、手动展开、历史与 Tokens 保留 |
| C-010、C-011、C-018 | 当前工作区 / Vitest | 通过 | `compact controls do not repeat across activity updates and preserve terminal state` | 活动更新后重新查找按钮、控制仅一次、失败不被晚到活动替换 |
| C-014、C-015 的单次确认 | 当前工作区 / Vitest | 通过 | `compact candidate remains accessible while waiting for user and confirms once` | waiting_user 仍可展开候选，处理不自动确认 |
| C-018、C-020 | 当前工作区 / Vitest | ready/failed/cancelled 三组通过 | `compact %s keeps its terminal message after late activity and resets for a new run` | 新任务重新收缩 |
| C-005、C-008 的200条、C-021 | 当前工作区 / Vitest | 通过 | `compact view switches preserve 200 activities without task commands and destroy is final` | 折叠不删历史，destroy 后不复活 |
| C-022 | 当前工作区 / Chromium IIFE | static/dynamic/without-randomUUID 三组通过 | runtime-injection.spec.ts `IIFE injection fills` | 展示切换后控制消息数量不变，真实脚本填写结果不变 |
| C-024 的 Runtime baseline/adversarial scripted、baseline Agent；书签脚本 | 当前工作区 / Chromium | 通过 | runtime-demo.spec.ts、runtime-injection.spec.ts、collaboration.spec.ts | Agent 为 mock；未调用真实模型 |
| C-025 的390px、C-026 的焦点、C-027 的阅读位置 | 当前工作区 / Chromium | 通过 | `compact workbench preserves keyboard focus, scroll position and host interaction` | 消息更新后焦点不变，scrollTop=20保留，宿主输入可编辑；截图在 test-results/compact-workbench-*.png |

汇总：全量单元 342 passed / 2 skipped；相关浏览器组合 28 passed / 4 skipped；构建及2条产物检查通过。跳过的是既有废弃手写复杂组件用例。首次浏览器失败因旧用例读取收缩后的详情，更新为主动展开后仍核验原有宿主值与完整日志。

覆盖限制：C-023 只回归了既有 RuntimeClient/handoff 单测，未新增完整“浮条暂停→宿主编辑→继续”端到端；C-024 尚未跑全部入口/模式组合；200%缩放、屏幕阅读器实际播报、23/24/25px边界及 C-028 完整探索章程未执行。这些不标为通过，页面验收可继续补证。

## 下一步

核心交互实现已可页面验收。继续补齐上述覆盖限制；真实模型及外部宿主测试需按实际环境记录结果，不能继承 mock/fixture 的通过结论。
