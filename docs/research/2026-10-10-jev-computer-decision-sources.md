# JEV 浏览器与桌面项目：决策失败处理的一手源码调查

调查日期：2026-10-10。范围：`forvela/jev-agent-browser`、`GoldenLoaf24h/browserclaw`（当前产品称 BrowserPaw）、`yikangy873-gif/jev-desktop`、`rohit9mehta/dwim`。本报告是设计研究，不修改产品或 OpenSpec，不运行外部代码、不调用收费模型。通过 GitHub CLI 获取固定提交的源码、测试和作者文档；报告中的实测数字均为作者自报，本轮未复现。

## 结论

这四个项目没有给出“通过某种问法就普遍修好 JEV 决策准确性”的可迁移证据。能直接借鉴的是**决策输入与执行证据的约束**：向模型提供当前值/选中状态；只暴露确实可执行的候选；把操作与其目标分别校验；先核对独立完成证据；对未知执行结果停止重放。阈值、margin、重复计数和 fallback 主要改变错误被执行的比例或恢复出口，不能当成模型准确率提高。

其中 `jev-desktop` 最接近“输入已完成却继续执行”和“完成判断不可信”的症状；`DWIM` 可作为独立候选适合度评分与 margin 的实验来源。`forvela` 和 `browserclaw` 的硬编码业务词、自动完成规则不宜移植。本项目应保留 AgentCore 智能决策、SDK 通用观察/机械执行、独立 Gate，以及状态题和动作题分离的边界。

## 固定源码版本

| 项目 | 本轮读取的提交 | 主要核查文件 |
|---|---|---|
| forvela/jev-agent-browser | `eb35251a13770419da5a2e3b78709d24d76acdb3` | `src/decision.js`、`src/loop.js`、测试、verification |
| GoldenLoaf24h/browserclaw | `7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e` | native-server JEV client/engine/heuristic、fill-core、benchmark |
| yikangy873-gif/jev-desktop | `9b02783ed96a81f2529827492de708ca1956c265` | `runner.mjs`、client、runner tests、README |
| rohit9mehta/dwim | `503bae83073c0ba227e5fb61e24b4be034778b22` | `app/main.swift`、README；仓库树仅 6 文件 |

临时来源快照位于 `/tmp/jev-computer-research/`，不是持久交付依赖。下列链接均固定至以上 SHA。

## 1. forvela/jev-agent-browser：输入槽、历史与有限恢复，但完成证据较弱

### 实际请求

state 包含 goal、URL、snapshot、refs，可选输入元信息、plan、subtask、history、recovery。snapshot 默认截取 18,000 字符；ref 采样偏向交互元素。单请求同时询问 operation、click/type/select target、已有输入槽选择，以及 goal_reached/stuck。target 有 `none_of_the_above`，operation 却含 `DONE`；这不是完全分离状态和动作的设计。[请求构造与候选定义](https://github.com/forvela/jev-agent-browser/blob/eb35251a13770419da5a2e3b78709d24d76acdb3/src/decision.js#L10-L59)、[state 构造](https://github.com/forvela/jev-agent-browser/blob/eb35251a13770419da5a2e3b78709d24d76acdb3/src/decision.js#L104-L119)。

模型文案明确“不要重复已经执行的点击”和“值已经填写就不要重填”。但是这属于提示，不是依当前字段值形成的完成约束。更值得警惕的是候选预筛：goal 含 filter/sort/task/library/language/license/category 时，前四次 CLICK/SELECT 排除被启发式判为内容卡片的 link；卡片依据名字包含分隔符或超过 100 字符。这会改变答案空间，收益不能归到 JEV 模型本身。[提示与硬编码预筛](https://github.com/forvela/jev-agent-browser/blob/eb35251a13770419da5a2e3b78709d24d76acdb3/src/decision.js#L66-L102)。

### 低置信、重复与完成

解析器保留 operation/target 等 probability 或 confidence，但所读 `runLoop` 没有依据动作/目标 confidence 做采纳门槛；主要门槛是 stuck/goal_reached 数值。`goal_reached >= 0.8` 直接成功；`>= 0.6` 时可由 `completionEvidence` 补足，而该证据只是“最近一步 BACK 且 goal 含 stop/done/complete/finish/return”。这不是对象结果读回的独立 oracle。模型选 DONE、却没有满足前述完成分支时，程序移除 DONE 重新决策，直至恢复预算耗尽。[解析概率](https://github.com/forvela/jev-agent-browser/blob/eb35251a13770419da5a2e3b78709d24d76acdb3/src/decision.js#L185-L224)、[完成/恢复消费](https://github.com/forvela/jev-agent-browser/blob/eb35251a13770419da5a2e3b78709d24d76acdb3/src/loop.js#L99-L151)、[completionEvidence](https://github.com/forvela/jev-agent-browser/blob/eb35251a13770419da5a2e3b78709d24d76acdb3/src/loop.js#L304-L308)。

重复签名使用 operation、role、name、input key；连续同签名达到 repeatLimit 后不执行，给 recovery/avoid 并重问，耗尽后 blocked。该签名不包含业务对象实例，因此相同字段标签跨对象重复可能被误合并。执行后保存有限历史，下一轮重新 snapshot。这属于止损/重选，不是证明正确结果已经发生。[重复处理与历史](https://github.com/forvela/jev-agent-browser/blob/eb35251a13770419da5a2e3b78709d24d76acdb3/src/loop.js#L180-L223)、[签名定义](https://github.com/forvela/jev-agent-browser/blob/eb35251a13770419da5a2e3b78709d24d76acdb3/src/loop.js#L322-L326)。

### 证据强度

作者 verification 列出 58 项测试和真实浏览器 navigation smoke；所谓“Live Jev navigation action smoke”明确通过 injected finite decision seam，不能算真实 JEV 决策质量实验。该文件没有提供问法对照的错误率或完整业务任务分母。[原验证记录](https://github.com/forvela/jev-agent-browser/blob/eb35251a13770419da5a2e3b78709d24d76acdb3/openspec/changes/goal-driven-browser-execution/verification.md#L5-L52)。

**可借鉴**：预备输入槽、带原因的结构化 handoff、观察/历史/recovery 一起送入决策。**不宜借鉴**：业务词预筛、BACK 推断完成、只按标签去重，或把没有门槛的 probability 日志当安全采纳机制。

## 2. Browserclaw / BrowserPaw：双层采纳门槛和机械读回，混有模型完成与规则 fallback

### 实际请求与采纳

state 是 task、URL/title、压缩 AX 元素、最近 5 条动作历史；最多 250 行、每行 120 字符、总 state 24,000 字符。七个并行问题分别是 action、click/type/select target、goal_done、stuck、destructive。三类目标共享全部索引候选并附 `none`；action 同时包含 done/escalate。[state 和七题](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/jev-client.ts#L77-L185)。

采纳有明确分层：action confidence 默认 0.55；target confidence 至少 0.45 且 chosen probability 至少 0.35，低于门槛返回 escalate，并回传 top3。choice 结构也核验候选集、概率和、区间和胜出项。注意 confidence 和 chosen probability 是两项不同数值，代码没有在 JEV 路径实施 top1-top2 margin。[结构验证](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/jev-client.ts#L188-L223)、[action 门槛](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/fast-decision-engine.ts#L333-L377)、[target 门槛](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/fast-decision-engine.ts#L409-L470)。

### 退出并不等于准确性修复

`goal_done >= 0.85` 可直接返回 done；即使未达到该条件，后续 action 选 done 也能成功返回，所读分支未要求独立对象结果校验。stuck >= 0.85 或启发式重复检查会停止。其启发式 `isStuck` 检查最近三项 action 字符串相同且无 URL/DOM/visualDiff 变化；注释声称“same target”，函数本身没有另行比较 target 字段，因此不能把注释当独立目标身份校验。[完成与 stuck](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/fast-decision-engine.ts#L283-L315)、[action done](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/fast-decision-engine.ts#L379-L407)、[重复函数](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/heuristic-engine.ts#L312-L334)。

JEV 服务失败会切到 heuristic 并把总步数上限压为 5；heuristic 的 confidence 是 `(top1.score-top2.score)/top1.score`，不是模型概率。其完成依据是页面包含至少 80% goal token，并且最近有 URL 或 DOM 变化。这个“页面变了且词出现了”只能说明弱相关，不能证明正确对象保存。把这种回退当“修好 JEV”会混淆决策来源。[服务失败切换](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/fast-decision-engine.ts#L257-L278)、[启发式 margin](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/heuristic-engine.ts#L225-L255)、[关键词完成](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/heuristic-engine.ts#L286-L310)。

执行工具确实尝试 `inPageVerifyInputCommitment`。但所读 fill 分支也有读回失败被 catch 吞掉、fallbackVerify 缺失进入 `committed=true` 的路径；所以“有 verify 函数”不能当所有结果经过验证。[读回调用](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/chrome-extension/entrypoints/background/tools/browser/fill-core.ts#L292-L315)、[缺读回分支](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/chrome-extension/entrypoints/background/tools/browser/fill-core.ts#L850-L869)。

另外它内置 submit/delete/pay 等 destructive 词，并用正则从自然语言 goal 抽 text payload；这些是应用策略和语义推断，不应塞进本项目通用 SDK。[业务词表](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/jev-client.ts#L16-L32)、[文本抽取](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/jev-client.ts#L225-L250)。

### 证据强度

FastDecisionEngine integration tests 使用 mock DOM 和模拟工具成功回执。`benchmark-real-sites.mjs` 是本地 decider-2b，而非同名即可等同 TypeSafe 原生模型；它导航到真实站点、问下一动作，然后仅比 `chosenAction === expectedAction`。目标正确性、动作执行后的业务终态不纳入 PASS，因此不能拿该脚本的 PASS 当完整任务准确率。[mock 测试入口](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/app/native-server/src/jev/fast-decision-engine.test.ts#L13-L81)、[benchmark 模型与执行](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/scripts/benchmark-real-sites.mjs#L102-L105)、[oracle](https://github.com/GoldenLoaf24h/browserclaw/blob/7e7ec5d11d7c57dd44999f7cc0d064ae4261c68e/scripts/benchmark-real-sites.mjs#L160-L221)。

## 3. jev-desktop：先独立验证、剔除已完成填写候选、未知回执不重放

### 真正减少错误动作的输入约束

调用方准备 textSlots、可点击标签、目标作用域与独立 `verify`。构造 fill 候选时要求字段匹配且 `node.value !== slot.value`；fill group 也只有至少一字段尚不相等才进入候选。当前值已是目标值时，模型无从再次选择同一 fill。这里依赖可信字段绑定与精确值比较，不是模型自己从说明里推测“已经完成”。[候选生成](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L63-L104)。

state 只投影许可元素、supported operations、checked/selected、filledSlots、调用方布尔 observations、最近 8 条动作和 changed。单请求包含 operation 与各 operation target；仅校验/消费被选中的 target head。分别要求 confidence >= 0.65 和 chosen probability >= 0.70。这些门槛没有在本轮所读材料中配套校准曲线。[请求和消费](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L345-L379)。

这套实现仍把 DONE/BLOCKED 放入 operation，不适合照搬本项目题型。可迁移的是完成判定权：初始化强制要求 verify；每轮在请求 JEV 前先 verify；如果 JEV 选 DONE 而 verifier 未通过，返回 `failed_verification`，不宣告成功。执行后也再 verify。[强制校验器](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L245-L248)、[先验完成核对](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L329-L343)、[DONE 处理](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L367-L379)。

### 状态变化和未知结果

每次 mutation 前重新观察；scope 或相关 snapshot 改变则重新决策，连续三次 stale 交回上层。动作前先记 trace，执行失败/超时就 poisoned，返回 needs_inspection；后续 run 不允许在同 session 重放。每步重新读 AX，连续两步无可观察变化才交回上层。它把“动作异常后必须检查”做成状态约束，而不是让模型再猜一次。[动作前重观察](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L380-L400)、[回执异常与后态验证](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L423-L441)、[poison 状态](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L308-L323)。

**适用边界**：校验器由调用方写，写成“文本包含某词”仍可能假通过；已完成字段候选剔除需要新鲜、同实例、可靠的值与绑定；checkbox 虽带 checked，但并非一律删掉其 click。它内置敏感/重大操作词表属于自身策略，本项目应把类似语义留给 AgentCore/独立 Gate，SDK 只提供事实。

### 证据强度

README 明确分开 123 自动测试、真实 TypeSafe 的单样本集成和 deterministic selector 测试，也保留 native timeout、慢样本与一次不确定点击后观察证实结果。记录的 3.949 秒等排除了规划、启动和准备；作者自己说明不是受控速度对比。这是可信的有限集成描述，仍不是完整业务泛化准确率。[验证与限制原文](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/README.md#L65-L88)。

## 4. DWIM：逐候选 Noul 与 margin；覆盖率和错误率的权衡最直观

DWIM 只做“自然语言请求 → 一个 Mac 菜单项”，不是多步 Agent。输入 state 只有 app/request；每个候选使用完整菜单层级路径，独立问“选这个菜单能完成请求或打开所需功能吗”，true/false 分别说明精确满足与仅松散相关。每批 64 个 Noul，并行请求；候选之间的分值不必加起来等于 1。代码消费 `noul`，没有消费独立 confidence 字段。[问题与并行 Noul](https://github.com/rohit9mehta/dwim/blob/503bae83073c0ba227e5fb61e24b4be034778b22/app/main.swift#L66-L122)。

UI 自动执行要求 top1 达阈值且与第二名差距达 lead，否则显示前五项供用户选择。源码注释称 72 个 intent 中，仅阈值 0.50 自动执行 65/72，有 3 个近义误选；0.70 + 0.15 lead 自动执行 47/72，无误选。它表明的是**降低自动覆盖率换取该样本更低采纳错误**，并非提高所有请求的模型准确率。默认实际仍是 0.50、lead=0，而不是注释中零误选的组合。在本轮完整 6 文件树及源码中，没有发现这 72 条输入、逐条 oracle、原始响应或可复现结果文件，所以只列为作者源码注释，不能当经过本轮核验的 benchmark。[阈值、默认和样本声明](https://github.com/rohit9mehta/dwim/blob/503bae83073c0ba227e5fb61e24b4be034778b22/app/main.swift#L167-L172)、[实际自动执行门槛](https://github.com/rohit9mehta/dwim/blob/503bae83073c0ba227e5fb61e24b4be034778b22/app/main.swift#L257-L278)。

它没有结果读取闭环：run 只执行 AXPress，失败 beep；菜单 opening dialog 也只是打开。CLI `--run` 更是直接执行 top match（只检查 enabled），不复用 UI 的 confidence/margin 门槛。因此不能推广成“所有入口均能低置信拒选”。[CLI 消费](https://github.com/rohit9mehta/dwim/blob/503bae83073c0ba227e5fb61e24b4be034778b22/app/main.swift#L125-L145)、[UI 执行](https://github.com/rohit9mehta/dwim/blob/503bae83073c0ba227e5fb61e24b4be034778b22/app/main.swift#L311-L319)、[单步边界](https://github.com/rohit9mehta/dwim/blob/503bae83073c0ba227e5fb61e24b4be034778b22/README.md#L55-L60)。

**可借鉴为实验**：给同名元素完整上下文路径；用独立适合度允许“所有候选都低”，再比较 top1 与 top2；统计采纳率与采纳后错误率。**不能直接采纳**：0.70/0.15 的阈值、风险词正则，或用户按下菜单就视为业务结束。

## 与本项目三类失败的对应

下表是由上述机制推导的研究建议，不是已验证方案，也不新增实施承诺。

| 当前失败 | 有价值的外部机制 | 本项目约束与需要证明的事项 |
|---|---|---|
| 输入已完成仍选择 execute | jev-desktop：同实例值证据、精确槽绑定、已完成填写候选不再供应；verify 先于动作选择 | 先确认“已填”读回是真的且归属正确；智能适用性留在 AgentCore。SDK 提供通用 currentValue/selected/readback，不依业务词剔除动作。比较模型决定、采纳决定与真实额外 mutation 三个层次。 |
| 入口低置信 | DWIM：完整路径候选和独立 Noul；BrowserPaw/desktop：operation/target 分开采纳 | 保留当前 status/action 分离；固定同一 provider 版本和真实输入做对照，独立统计低置信、错误高置信、候选遗漏。不能以降低阈值或换 heuristic 当修复。 |
| 结果核对 uncertain | desktop：独立 verifier、动作未知时不重放、观察后继续；BrowserPaw 反例：缺 verify 却 committed=true | 先证明对象身份、字段值和保存状态可观察；unknown 保留 unknown。仅工具回执/页面变化/关键词出现不能升级为成功；由 SDK 读事实，AgentCore 消费证据。 |

一次有辨识力的后续实验应至少同时包含：已填目标值、同名不同对象、旧快照、缺读回、仅成功回执、延迟完成、真实未完成、误选但高置信，以及邻近字段/候选重排。独立 oracle 读取页面/应用最终状态；分别报告决策准确率、采纳覆盖率、错误执行率、完整任务成功率、正确任务总耗时和成本。上述外部测试不能代替现有 TCON-JEV-01/02/04/06/09/10/12、十二类/八类/R6，也不能证明当前 provider 可互换。
