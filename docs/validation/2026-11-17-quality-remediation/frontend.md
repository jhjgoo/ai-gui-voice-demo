# 前端质量修复交接

日期：2026-11-17。变更包：`audit-quality-remediation`。本切片负责 MW-01～07、Q11 的旧候选 UI 退休，以及对应定向回归。目标是让用户在宿主模态框中真实输入回答，并在进度刷新期间保留正在操作的控件。

后续最终集成已完成，当前交付版本和完整门禁见[总报告](REPORT.md)。本页保留切片当时的身份、失败及边界，不用后续成功覆盖原记录。

最终源码组件浏览器检查 **20/20 通过**，定向 UI 单元 **41/41 通过**。没有重试、跳过或真实模型调用。仓库 TypeScript 检查在并行修改期间有通过及失败记录，详见下文；不能据本切片宣布全仓质量门禁完成。

## 版本与验证边界

- HEAD：`247a6e50e529cc14a64db43ba8bf6a695a615e21`。保留既有 dirty 工作区，未提交、重置或覆盖其他代理的改动。
- 浏览器：Chrome `157.0.8103.79`。桌面 1280×800，窄屏 320×640 CSS px；另测 `forced-colors: active`。
- [身份文件](frontend-raw/identity.json)记录最终 21 个源码、测试、配置及锁文件的 SHA-256，删除文件记为 null。包含受其他切片维护的共享协议、PageRuntime、DomObservation、RuntimeClient，以标明实际测试依赖。
- 交接复核时，本切片所有产品与测试文件仍匹配该身份文件；并行 SDK 切片的 `PageRuntime.ts` 已继续修改。保留原验证身份，不用事后新 hash 冒充已测版本；主代理需在 SDK 收尾后集成复验。
- 原始产品基线 hash 从本轮未提交的 HEAD 对象恢复。没有把它说成执行前冻结的整个 dirty 工作区快照；中间修复尝试仅作诊断，最终验收绑定身份文件与最后一轮浏览器结果。
- [浏览器结果](frontend-raw/browser-final-2.json)记录每例浏览器版本、实际独立 origin、断言结果和时间。最终使用 `http://127.0.0.1:61766`，HTTP 监听端口由操作系统分配。
- Harness 用 Vite middleware、独立 HTTP 服务和独立临时依赖缓存；结束后关闭服务并清理自身临时缓存。页面网络只允许本 fixture origin。普通 UI 组件直接导入源码；入口测试导入真实 `iife-entry.ts`，仅 WebSocket 换为本地消息替身。
- 没有连接 AgentCore 或模型服务。provider/model/Langfuse 均不适用。本报告不涉及模型调用量、token 或远端观测分析。
- 未运行全量 suite、build、构建后 IIFE 注入或真实每刻业务。主代理负责最终集成，不以这份报告关闭既有真实模型/UAT 缺口。

## 修复与独立判据

| 项目 | 最终行为与作用点 | 实际验证 |
| --- | --- | --- |
| MW-01 | CollaborationOverlay 维护活动原生 dialog 顺序，把同一个 SDK 根节点移到活动 modal 内；关闭或移除后回到下一层 modal 或原挂载父节点。保留原根身份、Shadow DOM 和宿主模态状态；未修改 showModal、未提高 z-index、未解除宿主 inert | 初始化先于/后于 modal；两个同时打开的 modal；与 DOM 顺序相反的打开顺序；关闭、移除宿主、SDK 销毁；真实 focus、输入、发送一次，背景尝试 focus 失败 |
| MW-01 邻例 | 保留组件库 focus trap 的现有处理，以及无模态页面路径 | 实际 AntD Modal 可聚焦、输入、Tab 到发送并 Enter 提交；无模态页面输入、选项、状态更新正常 |
| MW-01 身份边界 | 移动原节点，继续沿用 `data-maycur-ai-runtime` 和既有 takeover 判定 | 真实源码 init → RuntimeClient → PageRuntime 观察不含 SDK 问题/标签；SDK 输入和点击不产生 user.takeover，宿主真实输入产生一次；销毁 SDK 不关闭宿主 modal |
| MW-02 | grid 仅作用于非 hidden 的补充输入容器 | 初始和收起后 computed visibility 隐藏且不能获得焦点；展开后可输入，收起/展开保留草稿 |
| MW-03 | 活动与新 execution.sequence 都仅更新活动区及统计文字；重复 task state 不重建控件；首次打开面板聚焦关闭按钮，关闭回 launcher | compact/expanded 暂停按钮在新统计后保焦点；重复统计与重复 paused 状态保留草稿及 selection；统计仍更新，继续只触发一次 |
| MW-04 | 删除两处行内 outline:none；统一现有焦点轮廓为较深的 `#5362e5` | 脚本/任务输入真实 `:focus-visible`、computed outlineStyle=solid；默认模式轮廓对白色相邻面板对比度 ≥3；强制颜色模式仍保留 outline |
| MW-05 | 标准费用夹具使用 ref + showModal/close 生命周期，close 同步 React 状态；移除伪模态 open/ARIA 声明 | `:modal` 为真，背景不能 focus；320×640 的 dialog 正好位于视口；Escape、取消、保存、重新打开，保存独立应用状态中的一条明细 |
| MW-06 | textarea 有持续可见的 label，for/id 显式关联 | 空值与填写后的 accessible name、labels 关系和实际 label visibility |
| MW-07 | 一个 pending rAF 合并事件；异步目标读回期间的新变化保留一次后续刷新；destroy 取消待执行帧 | 同步 20 次 resize + 20 次 scroll + mutation 合并为一次定位帧/一次目标读回；异步期间失效仍重新读取；锚点消失回退、窄屏避让 compact、销毁后无定位；迟到结果不复活旧问题 |
| Q11 | 删除 CandidatePrompt、renderCandidate、候选状态和 IIFE candidate.request 分支；正式 UI 只保留 user.question | 2/4/5 个现行选项可按当前折叠规则选择，optionId 与实际文案正确且只答一次；真实源码入口发送 user.answer；过期异步定位在替换/销毁后被忽略 |
| 问题终态生命周期 | 既有 collaboration-interface 的“问题生命周期结束”要求原先在终态没有兑现；IIFE 在 ready_for_submit/failed/cancelled 状态销毁旧问题 | 新增红例原先残留一个问题层，修复后三种终态均为零 |

数据结构保持现有 TaskState/ExecutionSnapshot。新增状态仅为 modal 顺序、原父节点、待执行 frame 和异步期间待刷新标记。没有新增业务判断、配置或依赖。QuestionAnchorLayout 算法未改，现有 6 个布局单元继续通过。

方案比较中舍弃了“SDK 自己再开 modal”的做法，因为它会阻断用户继续操作宿主 dialog。选择移动同一 SDK 根节点，并通过真实浏览器验证观察排除和接管身份。`moveBefore` 有能力检测；不支持或节点已断开时使用 append，再恢复 SDK popover 与已有 SDK 焦点。该 fallback 在 Chrome 中关闭 moveBefore 后独立测试，不表示其他浏览器已认证。

## 退休映射与调用方

删除的是不可达 candidate UI 专属测试，不删除历史文档、原始失败证据、现行 user.question 回归或服务端未知消息拒绝检查。

| 退休测试原名（tests/collaboration-overlay.test.ts） | 理由及保留的现行覆盖 |
| --- | --- |
| compact candidate remains accessible while waiting for user and confirms once | 内嵌 candidate 已退休。独立问题层、compact 状态与一次答复由 runtime-injection 既有 user.question 用例及本轮源码入口覆盖 |
| renders two and four candidate options as exact quick-choice buttons and confirms once | 2/4/5 选项迁至本轮 `user.question retains … exact options` 浏览器用例；组织规则仍由 anchored-user-question-prompt 单元覆盖 |
| does not resend a confirmed candidate while activity rerenders the panel | 现行选项双击加活动刷新只产生一次答复；原 confirmationId 状态不再保留 |
| guides five candidates to the native form without recreating a picker | “超过四个候选就强制返回宿主”属于被退休协议的行为，不迁为当前问题要求；当前多个选项折叠/展开并保留原身份 |
| keeps a large candidate paused with a current-form guide when it has no target | 同上。当前无锚点问题使用可操作视口回退，保留当前问题选项 |
| draws a temporary Shadow-DOM guide only after a current target produces opaque geometry | 本轮真实问题层目标高亮、位置和无 SDK 观察污染；原 CandidatePrompt 临时计时高亮不保留 |
| does not draw a Shadow-DOM guide when PageRuntime reports a stale candidate handle | 现行锚点失效浏览器回归继续覆盖无高亮及视口回退 |
| drops a late highlight result after a newer candidate replaces it | 本轮 `late question anchor results … replace` 验证迟到结果不影响新问题 |
| drops a late highlight result after the overlay is destroyed | 本轮 `late question anchor results … destroy` 与待执行帧销毁用例 |

调用方核对使用 graph search/trace 及协议字面量搜索。生产 `CollaborationOverlay` 消费者为 `iife-entry.init`，CandidatePrompt 仅被 Overlay 引用。本轮删除所有这些候选引用；最终 src/tests 搜索只剩 runtime-protocol、runtime-client、agent 测试中有意保留的已退休消息拒绝反例。主代理已通知共享 schema 退休，RuntimeClient.confirm 由 SDK 切片移除。本切片没有修改共享协议、PageRuntime、DomObservation、RuntimeClient、server 或 package。

## 所有尝试与红绿证据

| 执行记录 | 实际结果与归因 |
| --- | --- |
| [red.txt](frontend-raw/red.txt) | 初版浏览器 10 failed。9 个为产品红例：两种 modal 初始化、hidden、首次打开焦点、统计刷新焦点、两种颜色模式 outline、重复 rAF、伪模态夹具。另 1 个为 AntD 测试夹具 CJS/ESM 导入错误，不算产品缺陷 |
| [unit-red.txt](frontend-raw/unit-red.txt) | `-t 'keeps pause and amendment nodes'` 定向 1 failed，40 个其他用例被过滤跳过；证明新统计替换了原暂停节点 |
| [green-1.txt](frontend-raw/green-1.txt) | 9 passed，1 failed。产品初版修复通过；AntD 仍为夹具 createElement 导入错误 |
| [antd-2.txt](frontend-raw/antd-2.txt) | 修正测试夹具后 AntD 定向 1 passed |
| [unit-green-1.txt](frontend-raw/unit-green-1.txt) | 3 files、41 tests passed，含退休后 32 个 Overlay 测试 |
| [typecheck-1.txt](frontend-raw/typecheck-1.txt) | 132 条 TypeScript diagnostics，含并行切片尚未完成的接口变更，以及本切片 moveBefore 类型声明和 fixture union 读取问题；没有把编译失败充当行为红例 |
| [lifecycle-red.txt](frontend-raw/lifecycle-red.txt) | 6 passed，1 failed。失败为真实源码入口收到终态后仍留下问题层 |
| [contrast-red.txt](frontend-raw/contrast-red.txt) | 1 failed。现有浅色 outline 对白色对比度为 1.9935400148679114，小于该焦点提示检查的 3:1 判据 |
| [typecheck-2.txt](frontend-raw/typecheck-2.txt) | `tsc --noEmit` 当轮退出 0 |
| [browser-final.json](frontend-raw/browser-final.json) | 19 passed，1 failed。AntD 失败是隔离缓存移到临时目录后被 React refresh 错误转换的夹具问题，`$RefreshSig$ is not defined`。随后将隔离缓存放在临时 node_modules 子目录，并改为真实随机 HTTP 端口 |
| [browser-final-2.json](frontend-raw/browser-final-2.json) | **20 passed，0 failed，0 skipped，0 flaky**；afterEach 同时确认无 pageerror；本轮最终浏览器证据 |
| [unit-final.txt](frontend-raw/unit-final.txt) | **3 files、41 tests passed**；本轮最终单元证据 |
| [typecheck-final.txt](frontend-raw/typecheck-final.txt) | 该轮 `tsc --noEmit` 退出 2，仅余 `tests/page-runtime.test.ts:309`、`:310` 的 `.mock` 不存在错误，属于并行 SDK 测试切片；不能拿上一轮 0 错误替代这次结果 |
| [typecheck-handoff.txt](frontend-raw/typecheck-handoff.txt) | 主代理报告 typecheck green 后，本切片在 SDK/Gate 仍继续编辑时复核，捕获 `src/shared/page-protocol.ts:15` 两条 TS1128。该时点不是稳定集成出口，保留实际失败，交主代理最终重跑 |
| [typecheck-handoff-2.txt](frontend-raw/typecheck-handoff-2.txt) | 交接补验时 schema 语法错误已消失，只余 `tests/page-runtime.test.ts:687` 的 mock 返回 status 被推宽为 string，与 succeeded 字面量返回类型不符；退出 2。本切片不越界修该测试 |

复跑最终检查：

```sh
npx playwright test --config=docs/validation/2026-11-17-quality-remediation/frontend.playwright.config.ts --reporter=json
npx vitest run tests/collaboration-overlay.test.ts tests/anchored-user-question-prompt.test.ts tests/question-anchor-layout.test.ts
npx tsc --noEmit
```

前期浏览器检查用 `/tmp/frontend-quality.playwright.config.ts`，同样只选择本文件；最终配置已保存在本证据目录。所有浏览器命令均只运行 `modern-web-quality.spec.ts`，没有运行根 Playwright 配置中的整套服务/测试。无需模型 key。

原始审计 probe.mjs 与原 REPORT.md 未改。该旧 probe 的断言故意确认缺陷存在，修复后不再用它的“reproductionAssertions=passed”作为通过标准。

## 修改路径

产品文件：

- `src/web/sdk-runtime/CollaborationOverlay.ts`
- `src/web/sdk-runtime/AnchoredUserQuestionPrompt.ts`
- `src/web/sdk-runtime/ExecutionSettings.ts`
- `src/web/sdk-runtime/iife-entry.ts`
- `src/web/sdk-runtime/CandidatePrompt.ts`（删除）
- `src/web/host-form/ExpenseForm.tsx`
- `src/web/host-form/expense-form.css`

测试与交接：

- `tests/collaboration-overlay.test.ts`
- `tests/e2e/modern-web-quality.spec.ts`（新增）
- `docs/validation/2026-11-17-quality-remediation/frontend.md`
- `docs/validation/2026-11-17-quality-remediation/frontend.playwright.config.ts`
- `docs/validation/2026-11-17-quality-remediation/frontend-raw/`

未改 `QuestionAnchorLayout.ts` 和 `runtime-injection.spec.ts`；其既有布局与 user.question 测试保留。后者的构建产物验证由主代理集成执行。

## 本轮 Modern Web Guidance

已读取安装的 modern-web-guidance SKILL.md，使用缓存工具实际执行：

```sh
npx --offline -y modern-web-guidance@latest search "native modal dialog" --skill-version 2026_11_10-47b4c80e
npx --offline -y modern-web-guidance@latest search "accessible form focus" --skill-version 2026_11_10-47b4c80e
npx --offline -y modern-web-guidance@latest retrieve "dialog,accessibility,performance"
npx --offline -y modern-web-guidance@latest retrieve persistent-top-layer-ui
```

前三份完整正文由工具保存于 `/var/folders/qp/y1qs3ch55zx74sfrjhm8lcxm0000gn/T/mwg-guide-5944-1794888503409.md`，本轮分段读完；persistent-top-layer-ui 的完整正文直接由 retrieve 返回。以下引文从本轮实际返回内容摘录，供主代理最终披露：

- **`dialog`**：我将标准费用夹具改为 showModal/close 生命周期，让浏览器实际控制背景不可交互和 Escape。原文短引文为 “**DON'T** open it with `show()` or the `open` attribute.”
- **`accessibility`**：我给补充输入添加持续可见的关联 label，移除行内焦点轮廓抑制并验证计算后的轮廓及对比度。标签规则原文为 “**Don't use placeholders as primary labels:**”；焦点规则原文短引文为 “**Prefer `outline` over other properties for focus rings:**”。
- **`performance`**：我用一个 pending frame 合并突发 resize/scroll/mutation，异步期间保留后续刷新，并在销毁时取消待执行帧。原文短引文为 “**DO debounce or throttle rapid event listeners**”。只证明调度次数变化，不声称 INP 或 CPU 收益。
- **`persistent-top-layer-ui`**：我对 moveBefore 做能力检测，保留原 SDK 节点；fallback 移动后恢复 SDK popover，不改变宿主 modal 状态。原文短引文为 “you MUST use feature detection before calling it.”

## 门禁核对与主代理待办

- R01/R02：沿用同一 change 和 collaboration-interface 当前合同。修复作用在 SDK UI 根节点与实际入口，源码入口回归验证观察排除和接管判定，没有跨入业务推理层。
- R06/R08：原生模态、可见性、焦点、标签、发送次数和实际保存状态均由浏览器独立读取；同时保留红例及正常邻例。结构、schema 和 callback 自报未代替这些 oracle。
- R10/R11：保留每轮产品失败、夹具失败、过滤跳过、类型失败和补验。最终源码 hash 与最新失败分开记录；没有宣布构建后新 SDK 已生效。
- R12：共享 LESSONS/TCO/change tasks 由主代理维护。本轮建议沿既有规则补入可执行要求：“宿主 modal 修复同时检查背景仍不可交互、同一 SDK 根节点观察排除和人工接管身份；焦点验收读取最终 computed outline 与对比度；退休测试必须给出协议退休理由或现行替代用例。”
- 主代理应把本报告挂到任务 4.1～4.3、3.4，并将新浏览器文件接入既有测试资产索引；不要更改原 TCON-UI-01/02、TCON-RUN-01 编号。
- 并行切片的类型错误记录交给原文件负责人处理；未在本切片越界修改。整仓 build/E2E/quality gate 待主代理串行集成。
- 本切片 diff --check 通过，报告中的本地证据链接已逐个核对存在。Poteto 的 Fix Root Causes 用于把修复放在根节点模态归属；Model the Domain 用于只保留必要生命周期状态；Prove It Works 用于以浏览器焦点、页面值和实际消息替代 CSS 字符串或 callback 自报。

未验证 Firefox/WebKit、宿主 Shadow DOM 内部的原生 dialog、真实软键盘、读屏和真实每刻页面；不据 Chrome fixture 推广这些支持边界。没有性能基准，也没有使用调度合帧结果宣称用户可感提速。
