# Jev 快执行模式：三个开源仓库的源码研究

研究日期：2026-09-21。目标：让现有填单 Agent **减少主模型回合、缩短填单时间、降低每笔成功填单成本**。本轮只研究方案，未安装项目依赖、未调用推理 API、未驱动外部应用；性能数字均来自作者公开材料，没有在我们的系统复现。

## 结论

三个项目支持把 Jev 放进实际执行路径。建议采用「主模型准备任务和字段值 → 本地执行器连续运行 → Jev 处理动态选择 → 出现新问题才返回主模型」。常规填写期间不必每一步都回主模型生成 `agent_decision`。

- **jev-ultrafast** 展示 Jev 直接决定下一步 operation 和对应 target，文本另交小模型，整个循环自动执行。
- **jev-desktop** 展示更适合填单的方案：主模型提前准备 `textSlots`，Jev 只选字段/动作；一次 `FILL_GROUP` 决策可以填完多个独立字段。
- **blink** 展示层级候选的概率路由与共享决策，可借鉴到科目、部门等树形选择。其 walkers 是逻辑搜索份额，当前源码按目录顺序请求，不能称为并行推理实现。

这修正了「Jev 不能生成任意文本，所以只能旁路观察」的过窄判断：**不能直接替代通用生成模型，不等于不能替代大量生成模型执行回合**。字段值准备与页面操作选择可以拆开。

## 核查版本与方法

| 仓库 | 固定 main commit | 提交时间 UTC | 已读核心源码 |
| --- | --- | --- | --- |
| browser-use/jev-ultrafast | `1231850a0bf1a0c0341fe408ef1668dbbfdfac46` | 2026-09-18 16:28:35 | `agent.py`、`model.py`、`browser.py`、`snapshot.js`，性能报告和两份 measurement JSON |
| yikangy873-gif/jev-desktop | `9b02783ed96a81f2529827492de708ca1956c265` | 2026-09-19 08:24:19 | `runner.mjs`、`policy.mjs`、`codex-adapter.mjs`、`fast-path.mjs` |
| ellipsis-dev/blink | `a621ede75649303a933828c18c27ad800bb43ef0` | 2026-09-16 17:00:27 | `search.ts`、`walkers.ts`、`traces.ts`、`output.ts` |

通过 GitHub API 定位版本，web 阅读一手页面并下载对应 archive。三个仓库均尝试代码图谱索引，但 worker 退出失败，随后按文件和函数阅读源码。以下均引用固定版本，不混入未合并 PR。

## 1. jev-ultrafast：直接用 Jev 驱动常规动作

### 调用链及减少回合的方式

`Agent.run()` 连续执行 tick；tick 预测并执行，下一轮再读取页面。`model.choose()` 把下一步操作、各类操作的目标选择一起交给 Jev。普通点击、下拉选择、滚动等步骤不再调用通用文本生成模型。当前源码从一个自然语言目标开始，没有每一步调用上游规划模型的过程。遇到不支持的场景以 BLOCKED 等结果结束，主机如何重新规划需要接入方实现。[Agent 循环](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/agent.py)

一个 `/v1/systemone` 请求包含 `operation` 与 `click_target`、`type_text_target`、`select_target` 等 Choice 头；页面给每个元素一个短索引，操作只对应其兼容候选。执行器只消费被选 operation 的那个 target。多头避免「先决定动作种类，再请求一次选目标」的串行等待，**它不是让 Jev 输出任意动作 JSON，也不是并行执行多个 UI 动作**。[choose / action_space](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py)

### 文本值如何产生

只有选中 TYPE_TEXT 后，`field_text()` 才调用 OpenAI 兼容的 `/chat/completions`：输入目标、字段、局部页面文本和近期填写记录，输出一个 `{text: ...}` 值。代码默认配置是 DeepSeek；性能实验配置是 Mercury 2.5，不能混为同一个默认模型。源码可配置低推理/关闭推理。[文本 helper](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py)

`Agent` 仅在完整字段上下文一致的重试中复用待填文本。对我们的任务，更便宜的适配是首次意图理解就准备金额、日期、说明等值；明确值直接复用，确实需要新文本的少数步骤再调用小模型。这个预生成方案是我们的组合设计，不是当前 ultrafast 已实现的通用批量文本机制。[填值与缓存路径](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/agent.py)

### 观察与状态也决定速度

浏览器会话复用；一次页面脚本读取可见内容和控件，代替大量逐节点查询。点击前比较目标和相关语义环境，而不是任何 DOM mutation 都把决策作废。填写 combobox 后最多短等 200 ms，普通操作最多两个 animation frame 或 50 ms，使下一次 Jev 请求尽量看到可选项已经出现的状态。[浏览器观察与 freshness](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/browser.py)、[快照实现](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js)

模型 state 包括 URL、标题、页面文本、压缩元素表及最近 10 个动作。它仍可能很大；低单价不代表可以忽略上下文。本项目应优先投影当前表单、弹层、相关候选、已填状态，不把完整历史反复发送。[请求结构](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py)

### 实际速度证据

| 材料 | 结果 | 能支持的判断 |
| --- | --- | --- |
| 同任务、同模型的 3 对交替运行 | 中位 9.450 → 7.092 秒；6 次均过独立结果校验 | 运行时优化可明显缩短该任务时间 |
| 同组调用量 | Jev 中位 22 → 17 次；浏览器协议 1,092 → 101 次 | 减少过期决策和浏览器往返有收益 |
| 单次公开录制 | 7.073 秒，17 次 Jev、2 次文本 helper；Jev 中位 178 ms | 百毫秒级决策可用于实际循环 |

这些是 **Jev 旧运行时对 Jev 新运行时**，不是 Jev 对主流生成模型的对照；只测一项 Flights 任务、每组 3 次，两侧符号检验 p=0.25。计时从初次观察后的首个预测开始，到 DONE；排除浏览器启动、初次导航、独立事后检查。[性能报告](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/docs/performance.md)

已核对机器可读数据：录制的 Jev 输入 90,558 token；按该系列材料采用的 $0.042/百万输入 token 估算为 $0.003803436，加两次 helper 实报 $0.00006272，约 **$0.003866156 模型费**。这是研究计算，非 TypeSafe 账单，也不含浏览器成本。以相同价格重算配对实验，模型费中位约 $0.004909 → $0.003611；这是输入量与 helper 费用的组合估算，不是我们填单的成本承诺。[录制 JSON](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/docs/flights-measurement.json)、[配对 JSON](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/docs/full-speed-measurement.json)、[价格计算口径](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/src/output.ts)

旧的 prepared-step 录制为 12.884 秒、零文本调用，但使用预设分步目标，且运行时不同，不能据此判断预备文本比现场生成慢。它只是另一个历史配置。[历史报告](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/docs/performance-prepared.md)

可迁移条件：本地能够便宜地提取语义控件；用户目标明确；常见 HTML/ARIA 控件覆盖主要路径。我们应复用现有 DOM 执行器，不必引入它的 Browser Harness。它不覆盖所有 Shadow DOM、frame、canvas 和复杂控件，这些可留给现有路径。

## 2. jev-desktop：一次准备值，一段循环连续执行

### 适合填单的分工

上层准备 `goal`、目标页面、`textSlots`、允许的字段/操作、`verify`，底层 `createCodexJev(...).run()` 在已有 CUA 环境里连续执行多步。一段 run 默认最多 18 秒、8 个 mutation，达到分段预算可返回 yielded。对我们的架构，应把同样的长循环放到现有 Agent runtime 内，避免每次 Jev 预测后再让主模型发起下一次工具调用。[adapter](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/codex-adapter.mjs)、[run 循环](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L320)

`textSlots` 是 `{name, fieldLabel, value}` 一类的本地记录。Jev 选择已有 slot，执行器读取真实 value 填写。源码不调用第二个文本模型。发给 Jev 的主要是字段标签、角色、操作、checked/selected、filledSlots 和布尔观察结果；减少 token，也避免为了选择字段而重复发送值。字段值或敏感内容仍可能由调用方塞入 goal/标签，因此这不是自动脱敏承诺。[buildActions / 请求 state](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs)

### 批量填写是真正减少调用的机制

`fillGroups` 指定独立字段组；`buildActions()` 把它作为一个 FILL_GROUP 候选。选中后，执行器在本地顺序填写每个字段，每次 mutation 后观察，组中间不再请求 Jev。它合并的是**模型决策**，没有在同一个页面并发写多个字段。

组内会检查字段唯一性、当前值、页面作用域和上下文是否仍匹配；已完成值会跳过。若联动刷新使剩余字段失效，返回上层。对金额、备注等独立字段可分组；部门改变后才加载人员、币种改变后重算金额等依赖链应分段。这些限制用于提高批量成功率，避免失败重做抵消节省的时间。[分组构建](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L63)、[组内执行](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L401)

另外两项值得采用：`isPending` 识别已知加载态，在本地等待观察，跳过无意义的模型请求；`verify` 每轮先检查完成条件，已满足便无需向 Jev 再询问 DONE。scope/context 投影可忽略无关叶子更新，减少失效重算。[本地完成/等待分支](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L330)

对于已知 URL、固定短序列，该项目还设有零 Jev 的确定性通道；这提醒我们对金额格式化、明确日期输入、已有精确字段映射直接执行即可，让 Jev 处理确实需要语义判断的环节。[fast-path](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/fast-path.mjs)

### 结果与适用边界

作者记录一次四字段组、勾选和预览：3 次 Jev 决策、6 次 mutation、10 次 AX 观察，总 3.949 秒。其中观察 2.157 秒、决策 1.699 秒、动作 0.083 秒。说明减少模型回合后，观察成本可能成为主要部分。该记录在当前多头集成之前；不能宣称是 0.2 多头版本相对旧版的加速数据。

另有本地表单 3.412 秒、计算器 8.338 秒的 smoke，以及确定性计算器 0.500 秒。它们不是相同任务同条件的对照，且排除主模型规划、初始化、启动等时间。能证明结构可运行，不能直接推导我们的提速倍率。[验证记录](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/README.md#validation)

代码默认分别检查 operation 和 target 的 confidence/probability；低置信、作用域变化、无进展、预算耗尽返回主机。默认阈值不是我们业务验证后的正确率。现有填单 Agent 可复用自己的权限、异常恢复、最终校验机制，不需照搬所有桌面专属规则。

## 3. blink：把多层语义选择变成便宜的路由

### 源码实际做了什么

`step()` 读取当前目录的直接子项，只发送 query、相对目录及候选的 name/type。它用一次 Choice 获得全部候选概率，不读取文件正文。[search.ts](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/src/search.ts)

`splitWalkers()` 按概率分配整数份额；`walk()` 对每个被探索目录共享一次 step，把份额送往子目录或终止在文件。最后的百分比是到达某文件的起始 walker 占比，不是独立实验校准的命中率。当前 `for` 循环中 `await step()`，各目录请求顺序执行；100 walkers 不意味着 100 个并发模型请求。[walkers.ts](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/src/walkers.ts)

它记录每步共享决策、输入输出 token、耗时、最终分布和估算费用；估算费采用输入 token × 固定费率。API query 计数是有 usage 的完成响应，不是完整重试或失败请求账本。[traces.ts](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/src/traces.ts)、[费用展示](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/src/output.ts)

### 对填单的可迁移设计

部门树、费用科目树、项目分类树可以投影为「当前节点 + 子节点名称/路径/类型」，让 Jev 完成逐层选择；主模型只提供业务意图，不为每一层展开重新推理。一次概率分布也可留下备用候选，减少首选失败后重复全量推理。

但不应直接移植 100 walkers 去操作一个共享页面。适合并发的是独立、只读、已经拿到数据的候选打分或文本准备；展开菜单、选部门、选人员等共享页面动作仍需按依赖执行。若候选名称缺乏业务含义，必须补充路径或规则；源码的文件名路由不是内容检索器。

README 给出的是示例结果，未提供足以对照主模型的实测速度/准确率数据。这个仓库的价值在决策共享与状态压缩模式，不在可直接引用的提速数字。[README](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/README.md)

## 4. 面向现有填单 Agent 的组合方案

以下为基于上述源码的设计建议，尚未实现或计时。

```text
用户意图/单据数据
    ↓
现有主模型：理解一次、确定缺失信息、准备字段值与依赖
    ↓
PreparedTask：目标、valueSlots、字段语义、依赖、完成条件
    ↓
现有 DOM 运行时连续执行
    ├─ 明确映射/格式化/独立字段组 → 本地直接执行
    ├─ 动态控件/候选/层级选择 → Jev 多头一次决策
    ├─ 已知加载态 → 本地等待、重新观察
    ├─ 新自由文本 → 小模型按需生成/补充 slot
    └─ 新页面类型/新业务问题/无进展 → 主模型恢复规划
    ↓
本地与业务结果校验 → 返回完成结果
```

| 场景 | 快执行方式 | 被省掉的回合 | 实现顺序 |
| --- | --- | --- | --- |
| 普通报销单的金额、日期、说明等独立字段 | 主模型一次备值；独立字段组本地执行 | 每字段一次 `agent_decision`，必要时连 Jev 也省 | 优先 |
| 部门/人员/项目搜索与选择 | 本地填写搜索词，等待候选，Jev 选择当前真实选项 | 搜索后再读屏推理的主模型回合 | 优先 |
| 弹层、下拉、分页、日期控件 | Jev operation + 对应 target 一次请求 | 常规点击/导航的主模型回合 | 次优先 |
| 多层科目/组织树 | 层级候选状态，Jev 连续路由并复用候选分布 | 每层主模型理解 | 有相关案例后加入 |
| 自由描述、复杂规则、缺失关键信息 | 首次规划或异常时主模型处理 | 不强行删除必要推理；其余步骤仍快执行 | 保留 |

PreparedTask 不必变成庞大通用 DSL。第一版围绕现有 action 类型提供少量字段：`goal`、`valueSlots`、依赖、当前阶段、完成谓词、恢复原因。主模型为本轮任务准备一次；执行状态持续更新，避免每个控件重新生成计划。

在一张含 6 个独立字段、2 次动态选择的假设表单上，目标结构可以是「1 次主模型备值 + 1 次字段组决策（精确映射时 0 次）+ 若干 Jev 候选选择 + 本地校验」。这只是调用结构示例，不声称任意表单固定只有 3 次调用；搜索、展开和异步联动可能增加步骤。

## 5. 如何证明速度和成本真的提升

首先测现有流程，再测采用相同 DOM 执行器的快循环，避免把更换浏览器环境算成模型收益。应比较：

1. 当前 Agent。
2. 仅加入预备值、字段组和观察优化，仍使用原模型处理动态步骤。
3. 在 2 的基础上，把动态执行决策替换为 Jev。

这种消融能区分批量执行与 Jev 替换各自的收益。任务集应覆盖独立字段、联动表单、候选搜索、层级选择、复杂恢复；每类重复测量，按相同完成校验判定成功。既统计执行阶段，也统计从用户消息到完成的全程，失败和恢复耗时必须保留。

模型费可按实际 usage 汇总：

```text
新流程模型费 = 首次规划费 + Jev 全部请求费 + 新文本生成费 + 恢复规划费
净节省 = 原流程模型费 - 新流程模型费

新流程耗时 = 首次规划 + 顺序依赖上的模型/观察/执行/等待 + 恢复
```

必须同时输出每笔成功单据成本、完成率、P50/P95 总时长、主模型调用数、Jev 调用数、观察时长、回退率和重做字段数。低价 Jev 若每一步后仍触发主模型，或全量观察与长等待照旧，收益会明显缩水。

可以先在回放与测试单据中验证，再让少量满足条件的真实任务实际走快执行，保留自动回退。灰度的验收目标应是**成功填单更快、更便宜**；只做影子预测无法验证主模型回合已被替换，也不应作为最终交付状态。

本轮证据已足够支持设计与实验，但尚不足以承诺具体倍数。缺少的数据是我们本地端到端基线、各字段类型频率、Jev 实际路由延迟与回退分布；这些应在接入验证中补齐，而不应成为把方案退回纯风险讨论的理由。
