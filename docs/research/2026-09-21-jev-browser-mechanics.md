# jev-browser 的玩法、源码机制与填单 Agent 借鉴

- 日期：2026-09-21。
- 上游：Ying-Kai-Liao/jev-browser，main 固定在 [`578cff6e701a131733d03256078bb559a45ad188`](https://github.com/Ying-Kai-Liao/jev-browser/tree/578cff6e701a131733d03256078bb559a45ad188)，提交时间 2026-09-18，package 声明版本 0.1.1、MIT、Node ≥20。
- 方法：读取官方仓库、固定提交源码、基准脚本、作者结果和公开 PR/Issue；后台研究汇总于[效果证据审查](./2026-09-21-jev-browser-evidence.md)。Git clone 遇到 HTTP2 错误后，改用 GitHub API 固定提交归档；代码图谱索引因 daemon coordination 错误未成功，按规则回退直接读源码。
- 本次没有安装 MCP、依赖或浏览器，没有执行模型、浏览器任务或上游测试；没有使用业务凭据。本地项目代码与既有未提交改动未修改。

## 1. 核心结论

**它把“主 LLM 每次看页面、决定一个动作”改成“主 LLM 下达一个可观察的小目标，Jev 连续完成目标内的定位和选择，出问题再交还主 LLM”。**

这比我们上一轮提出的候选排序更进一步：Jev 可以成为有界局部执行循环中的决策器，前提是动作和输入值已经被枚举出来。它仍没有自由生成和长任务规划能力。该项目是第三方项目，README 明确说明与 TypeSafe 无隶属关系。[项目说明](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/README.md)

对我们最有价值的启发是：**把主 Agent 的调用粒度提升到“小目标”，让代码负责页面证据、约束和执行，Jev 处理其中反复出现的语义选择。** 推荐借鉴分工与状态描述，保留本项目同页 SDK、活动页面、用户接管和授权机制。直接接入整套 Playwright/MCP 会产生第二套浏览器会话和动作通道，与现有嵌入式路线不匹配。

## 2. 三种玩法

| 入口 | 谁负责拆目标 | 实际用法 |
| --- | --- | --- |
| MCP | Claude 或其他支持 MCP 的主 Agent | 调用 `browser_do(goal, values)`，收到简洁状态；必要时 snapshot/act 接管 |
| JS library | 调用方程序或上层 Agent | `JevBrowser.launch()` → `open()` → 多次 `do()` → `close()` |
| CLI / JSON flow | 用户预先写好的步骤 | 按顺序执行每步 goal/values；不会自动把任意复杂目标拆成可靠步骤 |

库自身没有另一个生成式 LLM 负责规划。它依赖 Playwright、MCP SDK、Zod；Jev 使用自己的 REST client。MCP 接口、会话生命周期与依赖见 [MCP server](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/bin/jev-browser-mcp.mjs)、[package](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/package.json)、[flow runner](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/flow.mjs)。

### 一次具体交互

以下是假想测试表单的调用示意，不是执行记录：

```text
browser_open(url = <测试表单地址>)

browser_do(
  goal = "填写联系信息，保留在当前页",
  values = { name: "测试用户", email: "test@example.invalid" },
  max_actions = 6,
  allow_irreversible = false,
  explain = true
)

收到 likely_done / ambiguous / stuck：
  browser_snapshot() → 主 Agent 核对 → 必要时 browser_act(...)

收到 done：
  仍按任务风险核对实际字段和不应变化的内容
```

主 Agent 提供要输入的字串。Jev 每轮可以选择 `type`、某个输入框及 `values.email`，然后代码把三者拼成 Playwright 动作。这里的 email 不是 Jev 生成的，也不是它从空气中抽取的。用户更正时，上游重新提供已确认的值。

写目标要有可观察的完成条件，例如“选择费用类型为城际交通”，避免“把整张报销单处理好”。“新增两条明细、填写后删掉其中一条”应拆开，否则后续页面可能不再保留前一子目标的完成证据。这个限制在作者的设计记录中反复出现。[设计记录](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/NOTES.md)

### 如何独立体验

建议用隔离的测试浏览器和公开演示表单。源码方式可固定到上述 commit：安装依赖、下载 Playwright Chromium、在服务端环境提供 `TYPESAFE_API_KEY`，再把 `node /绝对路径/bin/jev-browser-mcp.mjs` 配置为 MCP stdio server。`JEV_BROWSER_HEADED=1` 显示浏览器，`JEV_BROWSER_PROFILE` 保存其独立 profile，`JEV_BROWSER_LOG=1` 输出每轮日志；`JEV_MODEL` 可固定实际模型版本。[README](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/README.md)、[client](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/jev.mjs)

这不是自动附着到用户当前浏览器标签页的同页 SDK。首轮体验不应提供真实登录密码；下文有 main 分支的数据路径证据。

## 3. 每个小目标内部如何运行

```mermaid
flowchart TD
  A[主 LLM：小目标 + 可用输入值] --> B[等待页面稳定]
  B --> C[DOM 转为元素列表、状态、文字、变化摘要]
  C --> D[Jev 并行回答多道题]
  D --> E[代码组合动作并检查边界]
  E -->|可继续| F[Playwright 执行]
  F --> B
  E -->|完成 / 不确定 / 受阻 / 待确认| G[紧凑状态交还主 LLM]
  G -->|需要接管| H[snapshot / act / screenshot]
```

### 3.1 页面如何变成题目材料

`page-script.mjs` 在页面中枚举元素，给它们标记 `data-jev-i`。除了文本，还描述 label、placeholder、邻近文字 `near`、value、checked、disabled、expanded、busy、sorted、covered、行状态、当前视口文字和页面尺寸。会遍历开放 Shadow Root；`snapshot()` 枚举主 frame 及直接子 frame，不是任意层级 iframe 的完整递归支持。[页面提取器](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-script.mjs#L4)、[snapshot](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L140)

它对透明 checkbox、实际点击 label、被遮挡元素、只有图标的控件做了特定处理。这说明可靠性相当一部分来自把 DOM 事实说清楚。不能把示例页面通过全归因于 Jev 推理。

每轮还计算 `pageDiff`：新增/移除/值和勾选变化、重新排序、URL/尺寸变化和新增文字；`repeatedElements` 在代码中计数。它先按名称+附近文字配对，再按名称顺序退化配对，不是稳定业务主键；同名行重排、中文连续文本及截断需要另验。[page-model](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-model.mjs#L31)

### 3.2 Jev 同时回答哪些问题

`decide()` 对同一页面发出一组独立问题：

- Noul：目标完成了吗；结合上次变化是否完成；受阻了吗；出现错误了吗；需要登录吗；下一步是否不可逆。
- Choice：下一动作、目标元素，以及从调用方 `values` 选哪个值。

之后由 `resolve()` 把独立答案组装成动作；若工具和元素不匹配，代码尝试寻找合适的候选或调整动作。原生下拉的具体选项、按键、拖动目的地，以及“完成判断与仍提议动作”冲突时，可能再问一次。**一轮一次调用是常规路径，不是所有动作的硬保证。**[decide/resolve](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L184)、[runGoal](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L362)

这给了“Jev 不生成文本”一个实用解法：先由主模型/程序提供开放值，再把执行所需参数变成选择题。独立答案仍可能组合不一致，格式可用并不代表动作正确。

### 3.3 超过数百个元素怎么办

小页面直接对目标元素做 Choice。超过 240 个元素，或页面 JSON 超过 70,000 字符时，按 DOM 顺序每 30 个分组：先选组，再从累计概率达到 0.9 或最多四组的候选里选元素。第二阶段用的是入选候选集，不能弥补第一阶段漏掉目标。[两阶段选择](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L202)

这是一种有损候选缩减，不是无限上下文支持。70,000 字符也不是严格 token 预算；中文占比、task.values/history 都会影响请求体。此外，组数本身仍受 Choice 上限约束。

### 3.4 谁判断何时停止

代码负责最大动作数、无进展重复和循环检测；模型给出目标/风险判断。常见结果及上层处理：

| 状态 | 调用方应怎么处理 |
| --- | --- |
| `done` | 核对必要后置条件，再进入下一小目标 |
| `likely_done` | 核实页面，不能当作确定完成 |
| `ambiguous` | 返回 top 3 候选，由上层/用户消歧 |
| `needs_login` | 请求登录或补充已允许使用的输入值 |
| `needs_confirmation` | 检查 pending，按用户真实授权处理 |
| `error / blocked` | 根据证据处理错误或交接 |
| `stuck / max_actions` | 改写目标、观察接管或停止，避免原样重试 |

默认最大 10 次动作，MCP 可设至 30；完成存在初始态和动作后的不同判断分支、补充确认和 `likely_done` 中间状态。两个完成 Noul 取 max 是作者工程策略，不是概率推导。[runGoal](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L362)

等待策略为网络请求与 DOM 安静约 400ms，有 8s 上限，并忽略超过 5s 的请求。它更适合独立 Playwright 浏览器；不应直接取代我们已有的有界页面加载等待和同页活动状态。[settle](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L120)

## 4. 效果数字应如何理解

作者报告最新 40/42 correct、0 false done、约 300ms 每次 Jev 调用，以及主 LLM 页面内容阅读量中位减少约 5 倍。这些是作者自测，不是本次复测，也不是中文费用报销验收。[RESULTS](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/RESULTS.md)

源码对数字的限定更关键：

1. `correct` 混合正常任务和预期失败任务。`likely_done` 可作为状态合格；如果有 truth，还要 truth=true，但没有断言的步骤可以只凭状态通过。`false_done` 只计显式 done 且现有断言失败，不计错误 likely_done，也不能发现断言没检查的错误。[runner](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/bench/run.mjs#L42)
2. 非 guard 用例都传 `allowIrreversible: true`，不能用全量通过率证明默认授权保护可靠。[runner](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/bench/run.mjs#L38)
3. 固定 main 中公开任务是 25 个 BASE、13 个 HARD、3 个 GUARD，共 41 个。结果历史含私有 staging 材料，`tasks.local.mjs` 与结果 JSON 被 gitignore 排除；最新 42 个结果不能只靠公共材料逐项复现。[任务集](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/bench/tasks.mjs)、[忽略规则](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/.gitignore)
4. 5 倍是调用方页面内容估算：起始页 ariaSnapshot 字符量 × 动作数，按字符/4 算 token；没有完整跑一条主 LLM + Playwright MCP 对照。页面阅读被转移到 Jev，不等于总 token、总费用或总时延同倍率下降。[context-cost](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/bench/context-cost.mjs)
5. REST client 默认每次 attempt 60s、重试两次；统计的 ms 仅成功的最后一次 attempt，前面失败和退避未计入平均 Jev 耗时。约 300ms 不是包含重试的端到端尾延迟。[client](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/jev.mjs#L28)

未合并的 [PR #4](https://github.com/Ying-Kai-Liao/jev-browser/pull/4) 已尝试补双边 token 账本，展示小登录页可能总 token 增加、大页面可能下降；这支持按任务测量的方向，但分支未合入 main，样本也不能当稳定性能结论。更多断言和口径分析见[效果证据审查](./2026-09-21-jev-browser-evidence.md)。

## 5. 不能照搬的源码边界

下面是源码观察及其工程影响，不是已执行漏洞利用或完整安全审计。

| 边界 | 直接证据 | 对我们的要求 |
| --- | --- | --- |
| 所谓目标“confidence”门槛用的是 `p_target`，即具体选项概率；默认 0.3 | `resolve` 取 probabilities，`runGoal` 做比较；工具概率仅记录，value 没有独立接受门槛 | 分别评估目标/值/组合正确率；不复制阈值，不把 API confidence 与概率混用 |
| 风险主要由 Noul 判断，直接 `actOn()` 不经过 `runGoal` 风险门禁 | `GUARDED` 只列 click/Enter/key；`actOn` 直接执行 | 本项目所有入口共用确定性 Safety Gateway，不允许主 Agent 接管后绕开 |
| `allowIrreversible` 是整次目标的布尔值 | `do()` 设置 dialogPolicy，并传给 runGoal | 保留针对具体动作、页面和用户授权的检查，不能整段放权 |
| 中间完成分数+下一动作不可逆，可能返回 `done` 并携带 pending | runGoal 在补充完成判断较低时仍有该分支 | 对业务结果区分“已填写”“已到授权边界”“已提交”，不能只看 done |
| 凭据可以进模型与快照 | task.values 整体进入请求；password input value 无排除；formatPage 打印 value | 凭据/敏感值使用本地引用；出站只给必要候选说明，不直接照用登录例子 |
| 缺少目标级总 deadline | client 的 AbortSignal 仅限制单次 attempt；runGoal 以动作数封顶 | 整段预算、取消信号、迟到结果丢弃要在本项目保留 |
| JSON flow 的 `assert=false` 不改变 `rec.ok` | flow.mjs 先按 done/likely_done 定 ok，之后只写 truth，passed/stopOnFail 都只看 ok | 不能把 CLI passed 当后置条件通过；这与 bench runner 的正确 truth 检查不同 |
| 历史 ID 通过相似性和同名次序重定位 | currentElement 可退化到 name+frame，URL 比较忽略 query/hash | 我们仍使用 document/observation/revision 与 opaque handle 校验，不借相似名称复活过期动作 |

证据：[resolve / currentElement / actOn / runGoal](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L225)、[提取 value](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-script.mjs#L75)、[快照输出](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-model.mjs#L74)、[flow](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/flow.mjs#L17)。

这里的凭据暴露指传给模型服务/调用方的风险，不等于已观察到泄露事故。进行中的 [PR #2](https://github.com/Ying-Kai-Liao/jev-browser/pull/2) 包含密码脱敏和状态裁剪，尚不能算 main 已修复。新增网页阅读接口的 [PR #3](https://github.com/Ying-Kai-Liao/jev-browser/pull/3) 同样未合入；main 的 `browser_check` 返回概率，`browser_choose` 返回已知选项，不能直接抽取任意开放文本。公开 [Issue #5](https://github.com/Ying-Kai-Liao/jev-browser/issues/5) 报告 iframe 导航时 snapshot 挂起，本次未复现。

## 6. 对我们填单 Agent 的补充方案

上一轮报告把 Jev 首期定位在候选匹配，这仍是最小且易验证的起点。这个项目增加了一个值得保留的后续方向：**有界字段子任务执行器**。例如主 Agent 下达“在当前费用行选择项目 X”，内部允许打开控件、观察、选候选、读取结果，完成后才唤醒主 Agent。

本项目已有 `AgentCore → AgentDecision → compileActionPlan → Runtime`、页面投影、语义进展、防重和用户接管。相应事实依据沿用[上一轮代码映射](./2026-09-20-jev-form-agent-integration.md#3-现有填单链路与真实接入点)、[当前基线](../superpowers/CURRENT-BASELINE-2026-09.md)及 [TCO](../../testing/TCO.md)，这些不代表新增 Jev 路径已经存在。

### 三种选择

| 选择 | 判断 |
| --- | --- |
| 直接接入 jev-browser MCP | 适合独立研究/外部浏览器自动化；不作为现有同页填单核心依赖 |
| 借用局部机制，保持当前 Runtime | **推荐**。复用页面事实与动作网关；按需要试验 Jev 子循环 |
| 让 Jev 接管整单 | 现有证据不足；多步依赖、开放值和业务终态仍需要主模型/代码 |

### 分阶段试点

1. **候选影子判断**：保持上一轮方案，收集当前候选、目标和人工/主模型结果，不改变动作。先判断 Jev 是否在我们的中文候选上有价值。
2. **单字段小目标**：主 Agent 提供目标控件、已确认值的引用、允许动作、页面版本和可验证后置条件；内部仅允许处理一个候选选择或已确定字段填写，设小的动作/时间预算。每次动作后由 SDK 提供新观察；失败、歧义、页面切换、接管立即交回。
3. **再考虑多个字段**：只有独立字段结果已有证据且总成本下降时，再扩充范围；动态弹层、依赖字段和新增行仍是观察边界。

首个建议对象是“打开项目候选 → 选择用户已明确的项目 → 回读确认”，不包含保存、提交或删除。它比费用自由文本生成更符合 Jev 的能力，也比整单改造容易判断收益。若已有唯一精确匹配或稳定组件 driver，直接执行现有确定性逻辑，无需额外模型。

Ponytail 取舍：沿用上一轮的服务端小模块，不引入第二个浏览器、整套 MCP、Python 服务或通用层级规划框架。只有局部循环真正减少主模型往返时再扩大。

## 7. 需要怎样的证据才值得进一步投入

按黑帆方案质检思路，目标是提高真实填单效率，不能只优化模型调用耗时。

- **同任务对照**：现有主 Agent、候选 Jev、字段子循环三组使用同一页面/输入/终态判据。
- **质量**：正确字段和正确值同时满足；未触碰其他行；缺失候选、相似名称、重复费用行、被截断目标必须可交还；`likely_done` 独立统计。
- **完成证据**：优先 DOM 回读/业务回读，不让同一个 Jev 既做动作又当唯一裁判；断言失败必须影响测试结果。
- **成本**：同时记录主 LLM 和 Jev 输入输出、所有重试及总费用；单列页面加载、settle、主模型、Jev 和执行耗时。
- **安全与控制**：执行期间人工改值、取消、暂停、刷新、换页及迟到响应均不落错字段；所有路径经过现有授权与防重。
- **最小风险探查**：值分配冲突、同名行重排、候选不完整、中文否定更正、页面注入文字，以及 API 连续失败。门槛需用本地样本校准，不能照搬 0.3/0.5/0.6。

本轮完成的是玩法研究、源码核查和方案自校。最重要的新认知是：**Jev 可以承接一段封闭的局部交互；稳定性取决于小目标边界、页面证据和代码约束，而不只是模型速度。** 下一步仍应从离线候选对照开始，局部循环作为随后可评估的升级方向。
