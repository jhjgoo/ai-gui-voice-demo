# JEV 开源调用参数对照：A 组六项目

日期：2026-09-28。任务：核对**实际传给模型的内容怎样影响决策**，不把宿主变量、README 架构图或通用 LLM 输入冒充 JEV 参数。本轮只读固定源码，无付费模型调用、无页面执行、无生产代码修改；下面的价值判断是静态分析，不是删参效果实验。

复用 `.logs/research/browser19-a/` 的固定快照和 `research-browser19-a` 图谱，按图发现函数后核对请求构造及上游观察。下列 commit 来自上一轮研究，**不是宣称 9 月 28 日最新 HEAD**；本轮联网确认了 surf-cli、jev-use、jev-browser-skill 的对应固定版本页面可访问。其余读取已有完整快照。

| 项目 | 固定 commit | 比较资格 |
|---|---|---|
| nicobailon/surf-cli | f7792899abfac4eaa83929a443cf49d011d4a471 | 真实 TypeSafe JEV；find/act/verify 不同决策 |
| dorkitude/webctl | 6ded9629943d3a7e7376e29e67eae0967e2878c3 | 真实 JEV；搜索结果/正文相关性，不操作页面 |
| APUS-AI-Lab/fast-browser-use | 59f28463f29020925e006a99f67e40949fc02218 | **本地 Qwen，不调用 TypeSafe**；只能比较决策输入设计 |
| savka777/jev-use | b22e568adf110eeb64f89bf4d731a69d23c461dc | 真实 JEV；默认自主 cycle、可选 Planner grounding，以及另一 decide 路径 |
| ThePatriczek/playwright-recast | 398fe1b620ffcadcb5e444cb898eec65251517e1 | 真实 JEV；浏览器 PoC 与镜头导演应分开 |
| hqman/jev-browser-skill | 37b30fec7c50a646493f11a64edef8b01c6cdb59 | 真实 JEV；TypeSafe HTTP 和 Gateway 两条同语义路径 |

## 1. surf-cli：目标放题干，候选与正文放 state；并非逐子目标规划

真正请求由 provider 发 `{model,state,questions}`，默认 `jev-1.13.0`。`semantic.act` 的 goal 是调用方传来的**多步目标原文**，每步复用；没有在这条路径自动生成子目标或显式已完成清单。[HTTP](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-provider.cjs#L28-L59) · [state 构造](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-cli.cjs#L123-L137) · [动作问题](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-core.cjs#L279-L367)

| 实际模型字段 | 来源与内容 | 对这道题的决策作用；省掉的损失 |
|---|---|---|
| `state.origin` | 当前 URL 的 origin | 可识别应用/站点背景；同源执行校验另在宿主，模型看 origin 不替代该校验 |
| `title` | 页面标题 | 帮助区分导航到哪一页；泛化标题时增益有限 |
| `readyState` | DOM 加载状态 | 支撑 wait 与操作的区别；不能由最近执行过 wait 推断仍在加载 |
| `modals` | 当前弹框信息 | 告诉模型当前交互层，避免选择背景控件 |
| `candidates[].id` | ref 别名 | 连接 action 和 chunk refs；数字本身没语义，但关系不能无替代地删除 |
| `role/name/type` | DOM/可访问属性 | 描述控件是什么、叫什么、是否可填写；是区分控件的主要证据 |
| `text` | nearbyText | 同名按钮所属产品/区域的近邻语义；删除可能丢同名区分，不等同多余正文 |
| `candidates[].state.checked/selected` | 只投影选中状态 | 防止重复勾选或错误切换；**这份投影不含普通输入框当前 value**，不能称观察信息完整 |
| `chunks[].id/text/refs` | 页面正文分块及相关控件引用 | 提供控制之外的结果、先决条件、区域关系；refs 让证据能关联候选 |
| `questions.action.instructions` | 固定模板插入调用方 goal | 要求选可推进多步目标的一个动作；goal 不是自动规划过的局部步骤 |
| `action.criteria[actionId]` | kind＋角色＋名字＋checked/selected；scroll 方向，wait 毫秒 | 描述完整动作语义；同控件 click/fill 必须区别。填值内容本身不在描述中，slot 名在 action ID 内 |
| `action.criteria.stop` | 固定“已完成或无安全推进动作” | 提供拒绝继续；但把已完成/无匹配/安全阻碍混为一个出口，不能当我们独立状态机的最佳范例 |
| `questions.prerequisites` | 有 click/fill 才问，supported/blocked/uncertain | 与 action 不同：判断 goal 中产品/变体前提是否满足；加入了产品业务假设，不是通用 SDK 能力 |
| `prerequisite_evidence` | chunk ID＋none | 要求给前提判断定位证据；没有新增事实，但有独立“证据指向”职责，不能等同重复选动作 |

其余调用：`find` 是候选匹配＋none；`verify` 是 outcome 是否满足＋可选 evidence ID；`filter` 对 chunk 判断相关性。三者题意不同，不应合并成一张“下一动作输入”表。[find/verify/filter](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-core.cjs#L179-L255)

**只留宿主**：输入 slot 的真实文本（CLI `--input name=value`）、执行句柄/身份与 freshness、写授权 allowRefs、概率门槛、步数/时间预算、spentWrites。JEV 选择 slot 后代码取 `inputs[action.slot]` 执行。没有 LLM 自由生成文本链；省略秘密输入是合理边界，但 slot 命名不充分时模型可能无法正确配字段，不能以此证明“目标值完全不必给 JEV”。[构造与执行](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-cli.cjs#L391-L499)

**与我们差异**：不发 materialVersion/inputBytes/统计；有明确 near text→refs→正文证据关联。但同样用大目标、同样有 stop/none，写动作策略比我们更严格。它佐证“需要语义证据”，不能佐证“只有局部子目标才可运行”。

## 2. webctl：每题只评价一个搜索结果或正文块

请求 `{model,state,questions}`，默认 `jev-latest`。不是 browser Dispatch，没有动作 history 或表单值。Query 来自搜索请求；可选 Goal 来自调用方的研究目的，用于解释 query 的真实意图。[state/请求](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/qualify.go#L28-L85) · [协议](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/types.go#L20-L42)

| 路径及字段 | 实际内容/来源 | 对决策的价值与限制 |
|---|---|---|
| 所有 `state.query` | 实际搜索词 | 定义评估主题；缺少就不知道在筛什么 |
| 所有 `state.goal` | 可选最终研究目的 | 区分同一个 query 的不同需求；这是上层目的，不是页面动作子目标 |
| 单结果 `result.title/url/snippet/content?` | 搜索提供者对象 | title/snippet 是主题证据；url 支撑来源质量判断；content 若存在则补正文。搜索响应通常不是已验证事实 |
| 批量 `results[].id` | `result_N` | 每道题关联一个结果，ID 是协议/关系而非文本意义 |
| `questions.relevance.type=score`、`instructions`、`criteria[]` | 模板渲染 query/goal/title/url/snippet；四档相关性和来源质量量表 | 明确评的对象与尺度。一次一个对象不是对所有页面控件选动作，不可直接外推填单精度 |
| `questions.answer.type=noul` | 调用方问题＋单结果 | 评价明确是非命题；不使用候选菜单，criteria 不发送 |
| 批量 `questions.result_N` | 每结果独立 score/noul | 同批不同题是独立对象判断，和我们重复问同一组动作不是同一结构 |
| 正文 `state.chunks[].id/text/before?` | 页面切片＋前块尾部 | text 是被评对象；before 只解除指代/上下文歧义，不能作为本块有价值的替代证据 |
| `questions.chunk_N.type=noul/instructions` | 模板再插入 query/goal/before/text | 问“本块是否值得保留”。**state 和 instructions 重复正文**，源码甚至按约双份文本估计预算，不是极简输入范本 |

[结果结构](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/provider/provider.go#L16-L25) · [分块请求](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/chunks.go#L209-L257) · [实际题干](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/prompts/chunk-relevance.md#L1-L41)

**只留宿主**：并发数、token 估算、批次大小、未判定项、保留阈值、结果排序。摘要内容由其他生成模型做，JEV 只打分/判断，不生成摘要。

**与我们差异**：可以借鉴“一题有一个清晰被评对象、上下文与被评内容分开”。不能推导“共享 state 重复一定坏”或“全局 goal 一定错误”；这里带研究总目标恰是必要背景。

## 3. fast-browser-use：不是 JEV API，对照其信息组织而非云 JEV 效果

`choose` 调本地模型 `engine.score(prompt, candidateCount)`，以单 token label 给合法动作打分。**没有 state/questions/criteria/model 的 TypeSafe HTTP 参数表**。下表是文本 prompt 中的实际内容。默认 `FBU_PLAN=0` 使用 whole goal；启用 checklist 才使用子目标。[choose](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/fast_browser_use/model.py#L392-L499) · [设计声明](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/docs/design.md#L3-L6)

| 模型实际看到 | 来源 | 决策作用/删改风险 |
|---|---|---|
| USER TASK、GOAL/Subgoal | 用户任务；可选 plan 当前项 | 总任务负责背景，当前项限定范围；默认两者可能同一个任务，不是总会拆解 |
| policy | 固定操作规则 | 约束如何判完成、如何推进；规则很重要，但不是页面事实 |
| PAGE title/url/text前2400字符 | 浏览器观察 | 定位页面与结果证据；固定截断可能漏结果，短不等于充分 |
| RECENT ACTIONS 最近6项 | operation/action、输入text、无变化标记 | 提供刚做过什么和无效路径；避免仅凭动作名称当完成证据 |
| Current state | 字段 label/current value、checked 状态 | 判断需求差距；值在同一句直读，比我们的多数组 join 更直接 |
| CANDIDATES | 代码枚举合法 operation＋element＋observed option 的完整动作描述 | 避免各题独立选字段/值后组成非法动作；具体执行对象映射留宿主 |
| 独立 completion prompt（可选） | 当前 subgoal＋USER TASK＋当前字段/页面与动作 | 题意仅判断该 subgoal；不让整任务未完成导致局部迟迟不能完成 |

默认 joint 把 DONE 与动作同选；另一路先 binary completion 再选动作。同一 prompt 重复 Current page/Subgoal/Recent actions，也不是全面去重的范例。填值文字由同一本地生成模型另行 `text_for` 生成，不是离散选择模型凭空产值。[执行分支](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/fast_browser_use/agent.py#L138-L180)

## 4. jev-use：必须区分三种调用，默认自主循环并非 Planner 子目标

所有路径模型均 `jev-latest`。下列出自主 cycle 与 Planner grounding 的真实入参；另一个 `decide` 候选分组入口不能冒充当前默认循环。

### 4.1 默认 cycle

[CycleState及题目](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevCore/Decision.swift#L194-L290) · [构造内容](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevDesktop/JevDesktopApp.swift#L699-L777)

| 字段 | 来源/内容 | 对该决策的意义 |
|---|---|---|
| `state.goal` | 用户全句 | 定义整任务，模型每轮自行决定推进哪一步；没有独立子目标表 |
| `dictation` | 提取出的精确口述文本（若有） | TYPE_TEXT 的目标内容，不让模型生成；与 goal 不同，是可执行的字面文本 |
| `application/window` | 当前 AX 应用/窗口 | 判断当前环境是否满足开应用/网页等目标，区分操作 app 框架还是网页 |
| `elements[].index` | 屏幕顺序编号 | 用户说“第一项/最后一个”时直接改变正确对象；不是纯日志序号 |
| `role/label/value` | AX 观察 | 控件身份与现值；支持避免重复填写 |
| `place` | page/toolbar 等归属 | 区分浏览器地址栏和网页搜索框；比无标签的对象 hash 可理解 |
| `operations[]` | 控件能力 | TYPE_TEXT/CLICK 哪种操作适用；能力来自采样，不代表业务意图 |
| `available.apps/folders/sites/menus` | 宿主枚举的非页面候选 | operation 题须知道“打开应用/菜单”能作用于什么，才不会盲选一个操作类别 |
| `recentActions[].action/result/screenChanged` | 最近10次执行与结果 | 提供创建过新对象、输入已发生、执行无变化等时序证据。**result和screenChanged不等于最终业务成功** |
| `previous` | 刚向用户问过的问题 | 解释“另一个/第二个”等回答；常规轮为空，不需要强行补历史全文 |
| `count` | 宿主从目标抽取的次数 | 支撑剩余重复次数判断；这是用户需求数字，与 inputBytes 这种统计不同 |
| `otherWindows` | 当前 app 其他窗口数 | “所有窗口”目标下影响执行范围；其他场景非必需 |
| `questions.operation.criteria` | CLICK/TYPE_TEXT/OPEN_APP等＋WAIT/DONE/BLOCKED | 先选操作类别，但多个 target head 同请求预判，不是依赖前一道答案再生成 |
| `questions.*_target.criteria` | 候选ID→detail，部分有none | 选择具体控件/app/menu；ID映射回AX句柄，detail包含语义而非单ID |
| `type_from/type_to` | 用户 goal 每个词的序号和相邻词 | 当无dictation时选原句的连续文本边界，宿主截取；仅可提取已有词，不能生成估值 |
| `create_first/counted/every_window` | 按相关条件加入 noul 命题 | 专门判断新建先行、重复次数、批量窗口；是更复杂多题契约，不是全部参数都极少 |

cycleRules 含导航、搜索、输入、提交、新建、重复动作等具体策略；toolbar/menu 筛选还用了词表。**它不证明无需限制，也不满足我们的“SDK不做业务判断”原则。**

### 4.2 Planner grounding

可选 Planner 先生成 `PlanStep`，JEV 只做当前步骤目标落地。`state.step`（含动作种类、target、text/ordinal等计划内容）＋`goal`（原始总需求）＋`application/window`；`questions.target` 选候选/none，`already_done` 问当前窗口是否已体现该 step 的结果。值来自 Planner，AX 控件来自宿主。[grounding](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevCore/Decision.swift#L320-L353) · [Planner](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevCore/Planner.swift#L1-L76)

这个路径最直接佐证“局部步骤＋必要总目标”。但 PLAN 已给出动作种类，比我们希望的“语义子目标、JEV自我推进”更窄；仅 application/window 判断 already_done 对复杂保存成功也可能证据不足。

### 4.3 另一个 decide 请求

`state.command/application/window/completedSteps/overallGoal?/previousCommand?/previousAction?`；questions action 或 batch_N 选候选，另有 more/repeat 的 noul 题。`completedSteps` 明确是**已经执行的动作字符串**，不是读回验证的子任务完成清单。超过251候选分组再比较赢家。[请求](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevCore/Decision.swift#L55-L174)

**只留宿主**：AX句柄、执行代码、实际输入截取、窗口循环、API key、阈值。没有把坐标全量放入 CycleState；位置主要通过 index/place/detail 语义进入。

## 5. playwright-recast：浏览器 PoC 仍发全观察，摄像机需要另一个参数契约

浏览器 PoC 调 `queryJev`，默认 `jev-latest`；调用方 scenario 提供 goal、inputs（label/value）、root、success断言和预算。JEV 不生成输入内容。[schema/candidates/HTTP](https://github.com/ThePatriczek/playwright-recast/blob/398fe1b620ffcadcb5e444cb898eec65251517e1/demo/jev/model.ts#L3-L126) · [真实两次调用](https://github.com/ThePatriczek/playwright-recast/blob/398fe1b620ffcadcb5e444cb898eec65251517e1/demo/jev/director.spec.ts#L89-L153)

| 实际字段 | 来源 | 对决策意义/非必需部分 |
|---|---|---|
| `state.goal` | scenario整个目标 | 每轮选推进动作；未自动拆子目标 |
| `browser.url/title/text` | 当前DOM观察 | 页面位置、结果与任务相关事实；文字不是指令 |
| `browser.controls[].ref` | DOM编号 | 引用目标映射，不负责表示业务意义 |
| `tag/role/label/inputType` | 控件属性 | 区分按钮/可编辑/选择/checkbox等行为，label是匹配依据 |
| `value/checked/enabled/editable` | 当前控件状态 | 判断需要填/切换与可操作性；即使候选生成已部分过滤，这些信息仍完整发送 |
| `options[].value/label/disabled` | select现有选项 | 提供选择范围与显示/机器值对应；真正执行值来自宿主映射 |
| `controls[].box{x,y,width,height}` | DOM布局 | 镜头决策直接需要空间位置；浏览器动作选择已按ref和描述定位，坐标未必关键，不能因发送了就宣称每题都需要 |
| `browser.scroll{y,max,viewportHeight}` | 当前滚动位置 | 支撑滚动候选与剩余页面范围 |
| `history[-8].action/changed` | 执行描述与前后状态签名对比 | 识别反复无变化路径；changed=true不自动证明业务完成 |
| `lastShot` | 上次镜头framing/emphasis/hold | 对镜头连续性有价值，**对下一页面动作看不出明确必要性**，但源码确实发送了 |
| `questions.action` | choice，候选ID→完整描述 | 填值候选含具体填值、select含选项，另有wait/abort；无DONE，宿主独立验收 |
| 第二次 `state.selectedAction` | 第一请求真正选出的Action | 镜头题必须知道实际将操作谁；是串行依赖，不能先同时猜两题再拼 |
| 第二次 `framing/emphasis/hold` | 独立choice，固定相机动作描述 | 决定构图/强调/停留时长；**不是额外验证浏览器动作安全/适用** |

**宿主留存**：`scenario.root` 用于先限定DOM；`success.selector/text` 精确断言；maxSteps/minConfidence；候选→真实执行。Fill仅对input.label与控件label精确相等时构造，demo成功不能证明通用自然语言备值/字段映射已解决。

生产库 `JevDirector` 更是镜头决策 provider，不应把它当浏览器动作 Agent；其HTTP透传 `{model,...request}`，具体镜头候选由director调用方生成。[provider](https://github.com/ThePatriczek/playwright-recast/blob/398fe1b620ffcadcb5e444cb898eec65251517e1/src/director/providers/jev.ts#L30-L54)

## 6. jev-browser-skill：可读当前值＋操作历史，但整目标和大量专用规则依然存在

TypeSafe发送 `{state:{page:observation,recentActions:history[-10]}, model, questions}`；Gateway同义state先JSON字符串化，模型固定 `typesafe-ai/jev`。Goal放 `questions.action.instructions.goal`，不是state。**不能因此统计成“模型没收到goal”。**[两条请求](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-model.ts#L101-L187)

| 实际字段 | 内容来源 | 对动作选择的价值/缺口 |
|---|---|---|
| `instructions.goal` | CLI/宿主传的完整目标 | 规定做什么；没有内建PLAN子目标清单 |
| `instructions.rules/task` | 固定很长的操作策略 | 给进度、搜索、配置等判断标准；含storage/color/carrier/checkout等强业务经验，不适合直接迁入通用SDK |
| `state.page.url/title/text` | Playwright当前页面 | 页面身份、正文结果证据；DOM是事实而非授权 |
| `page.targets[].id/operation` | 观察生成短id和操作 | 一个候选就是operation:target组合，宿主闭包持有真实节点 |
| `label/value/option/role` | 目标属性/现值/选项 | 判断该字段是什么、填了什么、可选什么；选项和当前值是不同概念 |
| `checked/selected/expanded` | ARIA/DOM状态 | 判断该动作会保持还是反转期望；比仅给标签充分 |
| `href` | 链接目的地 | 导航到哪里可能决定是否相关；DOM id不能替代URL语义 |
| `offscreenControls.above/below` | 视窗外控件标签 | 为上滚/下滚提供方向证据，不能用未见目标直接推出无匹配 |
| `selectedOptions[].group/label/value` | 包含屏外的已选配置 | 不因滚动失去已选择状态；group帮助辨认同名选项所属字段 |
| `scrollUp/scrollDown` | 页面是否可继续滚动 | 控制滚动候选是否可用，也给模型“尚有范围可观察”的事实 |
| `recentActions` | 最近10个动作记录 | 避免重复、表达刚输入/刚导航；不能替代当前读回 |
| `criteria[operation:id]` | **又复制** operation,label,currentValue,option,role,checked,selected,expanded,href | 单项可直接比较，但与state.targets重复；不是无冗余最佳实践 |
| `criteria.WAIT/BLOCKED/REVIEW/DONE` | 固定控制选项，DONE仅有正文时添加 | 页面动作、全局状态与风险一起选；与我们约定独立Gate/Dispatch不一致 |
| `criteria.ENTER/SCROLL_*` | 有输入/历史或可滚动才提供 | 宿主根据通用状态生成可执行动作；也存在针对搜索/配置的策略假设 |

[观察类型](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-browser.ts#L4-L28) · [候选题干构造](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-model.ts#L13-L84)

**值从谁来**：JEV选TYPE_TEXT后返回`needs_text`给宿主，由宿主提供内容；CLI内部不调用生成LLM。回复后重新观察校验document/target/currentValue再输入。因此这条链不需要提前给JEV全量目标值库，却需要额外宿主往返，不能直接当我们低LLM参与目标的完成答案。[补值契约](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L95-L128) · [回复执行](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L201-L223)

**只留宿主**：真实Node/JSHandle、documentId与待回复状态、概率阈值、预算、API key；坐标没有列入Observation。DONE返回done_unverified，不能把模型选择当最终成功。

## 对我们决策价值表的校正

1. **不能以开源惯例证明必须移除全局目标。**本组surf-cli、jev-use默认cycle、jev-browser-skill、recast PoC都传完整goal；只有部分可选Planner路径给step+wholeGoal。我们的主张应是“本次大目标缺局部进度，需验证局部任务是否更好”，不是“全goal违背JEV用法”。
2. **不能说其他项目一律极简。**webctl正文在state和题干重复；browser-skill目标在instructions且候选重复；recast发坐标和lastShot。这些源码证明“有人这样发”，不证明这些字段有必要，更不证明可以反向照抄。
3. **history比九项备值更接近我们的真实缺口之一。**多项目发近6/8/10动作和结果，但必须区分performed与verified。我们的已满足字段必须有读回，不能把开源completedSteps名字拿来自动认证完成。
4. **省略值是能力与分工取舍。**surf仅slot，browser-skill缺值回宿主；recast在候选中给完整值；jev-use从原句选片段或Planner给text。没有一个模式可以同时据此证明“值都不用给”又“JEV自行生成所有页面内容”。
5. **关系ID不能按字符无语义就全删。**surf chunks.refs、jev-use index/ordinal、browser-skill group各自承担关联。可删无跨引用长哈希，不能删对象归属、顺序、同目标多操作映射。
6. **拒选、状态和多题的设计没有统一答案。**本组存在stop/none/DONE/BLOCKED混选，也有宿主精确断言。保留拒选能力合理，但“删第二题就提升”或“none导致低置信”都仍需控制变量验证。

对照后仍有充分静态理由将我们`materialVersion/valueRevision/projection.inputBytes/observationId`等留宿主：这些不会改变任务事实。真正待验证的不是少了几个字段，而是**当前任务差距能否从输入中被直接读懂、候选能否关联到正确对象、实际效果是否进入下一轮证据**。

阶段交回：六项目实际请求字段核查完成；字段裁剪效果、跨模型置信校准、端到端成功率均未测试。下一轮可用同一页面/目标/候选分别比较：只移除管理字段、保持关系的表示精简、补当前子目标和读回进度。不得同时改候选集合和阈值后把提升归因于参数裁剪。
