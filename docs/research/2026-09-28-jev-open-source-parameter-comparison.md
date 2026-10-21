# JEV 开源项目实际入参与本项目的对比

研究日期：2026-09-28。范围：用户最近明确指定的 Browser & computer use 19 项，加重点参照 jev-ultrafast、jev-browser，共 21 个项目。更早列举的审查/数据库/交易/路由类项目不混入本次页面 Dispatch 的同类比较。没有运行外部项目、调用推理 API 或修改生产代码。源码实现只能证明“它发送什么”，不能证明“这些参数导致它更准确”。

## 证据与版本

重点两仓本轮联网查询 HEAD：browser-use/jev-ultrafast=`1231850a0bf1a0c0341fe408ef1668dbbfdfac46`；Ying-Kai-Liao/jev-browser=`e35ab134f65033d29c528132d92bf06e8d6adcb5`。本地 browser 工作树 clean 且 HEAD 相同。其余项目沿用 9 月 24 日固定提交的源文件复核，不冒充全部更新到今天 HEAD。

- [A组逐项目参数表](./2026-09-28-jev-parameter-comparison-a.md)：surf-cli、webctl、fast-browser-use、jev-use、playwright-recast、jev-browser-skill。
- [B组逐项目参数表](./2026-09-28-jev-parameter-comparison-b.md)：Jev-cu、arc-cua、jev-desktop、ghosthands、computer-use-cache、system1-agents。
- [C组逐项目参数表](./2026-09-28-jev-parameter-comparison-c.md)：ulka、hookmeter-jev、jev-mac-voice、jev-for-chrome、lkclean、jev-ultrafast-mcp、jev-chat-for-twitch。
- 本项目对照是 [707c 实际输入](../validation/2026-09-28-jev-707c-input-audit.md) 与 [决策价值表](../validation/2026-09-28-jev-707c-decision-value-review.md)，不把计划中的架构冒充已实现。

## 必须先纠正的推论

jev-ultrafast 明确使用完整用户 goal，没有先生成语义子任务树。JevBrowser 的 do(goal) 使用调用方传入的目标，粒度由调用方决定，库内没有自动 LLM 拆分器。两者都将执行历史/页面状态带入下一次决策。因此，“完整 goal 本身必然不适合 JEV”“所有开源项目都先做子目标拆分”没有源码支持。

我们已确认的缺口是：本次整单 goal 同时包含多个对象与字段，而 Dispatch 请求没有明确的子目标进度、最近执行结果、页面变化等信息，候选范围又包含无关导航。哪一因素主导低置信需要分别验证；不能单靠换成小 goal 的静态设计就承诺效果。

## 1. browser-use/jev-ultrafast

固定源码：[model.py](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L46-L145)、[questions.py](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/questions.py#L3-L27)、[agent.py](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/agent.py#L100-L157)、[snapshot.js](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js#L90-L106)。

| 实际入参路径 | 谁生成、内容是什么 | 它帮助 JEV 作什么决策 | 与我们的区别 |
|---|---|---|---|
| model | 配置 TYPESAFE_MODEL，默认 jev-latest | API 模型路由，不是任务证据 | 同类协议字段 |
| questions.operation.instructions.goal | Agent 传入完整用户 goal | 决定本轮要推进什么最终需求 | 并没有子任务树；我们不能把局部 goal 当作该项目已有设计 |
| questions.*_target.instructions.goal/operation | 同一 goal + 固定本题 operation | 条件式问题：假如执行 CLICK，该选哪个目标；不依赖另一题返回值 | 比我们重复两次选择同一具体动作更明确地区分题目职责 |
| questions.*.instructions.rules | 固定 NEXT_ACTION/TARGET 文本 | 要参考当前值和历史；已满足不重复、输入搜索词不等于选中结果等 | 指令并不极简，而且含交互经验规则；不能称它没有启发式 |
| state.page.url/title/text | 浏览器读 URL、标题、可视正文（snapshot text 上限6000字符） | 判断在哪个页面、是否报错/加载/出现结果、表单周围语境 | 我们本次只有标题和五项表头，不包含该类正文证据 |
| state.elements[].index/label/role | 基于观察动作归并成元素表，短索引 | 区分目标语义以及响应索引到元素的关系 | 不发送我们那种每候选两个长身份哈希 |
| state.elements[].value/checked/selected/expanded | 浏览器当前值和状态，存在才传 | 不再选已满足字段；判断下拉、勾选的下一步 | 强调当前状态，并不是只传可操作按钮 |
| state.elements[].operations | 从真实动作集合归并 | 让每个元素的可用操作明确 | 能力与目标关联可见 |
| state.elements[].options[].index/label/value | 原生 select 的观测选项，索引为元素:选项 | 同时区分目标下拉和具体选项，避免另猜值 | 候选值来源为页面，不是用户备值库 |
| state.recent_actions[-10:].action/kind/text/page_changed | 宿主从实际执行历史选取四项；text 为曾输入文本，page_changed 为观察指纹对比 | 避免重复、理解已输入但仍待选择的阶段，判断上一动作是否改变页面 | 我们本次请求没有最近动作结果；不是因为宿主没有日志，而是没投影 |
| questions.operation.criteria | 当前支持的CLICK/TYPE_TEXT/SELECT及scroll/wait，再加DONE/BLOCKED | 选择操作/终止状态 | 此项目确实混合状态和动作，与我们已约定的分离设计不同，不能照搬 |
| questions.click_target/type_text_target/select_target.criteria | 只为对应操作支持的目标出题；元素标签、当前值、role和状态 | 在兼容目标中定位；选中 operation 后只消费相应 target 答案 | 多题分工，不是两题都做“选下一动作” |

它没有把全部 snapshot 原样送给 JEV。DOM node 引用、rect、page_key、guards、marker/fingerprint、视口宽高、omitted_actions 等留在宿主或执行器。本轮 choose 的白名单投影没有这些字段。模型不直接给坐标或脚本。

但它也不是“没有冗余”：goal/rules 在多题重复，部分元素属性在 state 与 criteria 重复；这体现共享事实与条件问题的组织方式，不证明所有重复都无害或必要。

TYPE_TEXT 被选中后，field_context(goal, action, page, history) 交给另一个生成模型。该生成请求包含选定 field 的 label/role/value、页面title/text、最近6项action/text，不能把这份 field_context 当成 JEV 输入。没有我们这种先备九项值再按引用操作的计划材料契约。

## 2. Ying-Kai-Liao/jev-browser

固定源码：[session.decide](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L184-L223)、[snapshot](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L140-L159)、[page-script](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/page-script.mjs#L70-L166)、[pageDiff](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/page-model.mjs#L31-L64)、[runGoal](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L360-L460)。

| 实际入参路径 | 谁生成、内容是什么 | 帮助什么决策 | 与我们的区别/限制 |
|---|---|---|---|
| state.task.goal | 调用方提供给 do 的 goal | 决定此次局部委托或完整任务的目标 | 取决于调用方粒度，库内不自动拆分 |
| state.task.values | 调用方准备的命名值字典，非空才有 | 决定输入/选择/上传使用哪个已准备内容 | 更接近我们的备值，但没有自动 values→fieldIntent 绑定保障 |
| state.task.history[-12:] | 已执行 action、element 简述、value键/option/key/destination/error 等，另含页面事件 | 判定上一步做过什么、失败是否因遮挡等，可避免机械重复 | 我们本次无此段；历史是观察依据，不是完成证明 |
| state.task.last_change | 宿主比较前后页面得到 added/removed/changed/reordered/url/metrics/new_text，按实际变化出现 | 解释动作产生的效果，帮助理解新增明细或错误提示 | 它提供变化语义，不用材料版本号替代变化内容 |
| state.page.url/title/text | 页面观察；可视正文限制2500字符 | 页面定位、结果与错误等语境 | 比我们本次的title＋字段值更完整，但不能因此全量正文无脑复制 |
| state.page.elements[].i/tag/frame | 观察索引、控件类型/role、iframe上下文 | 定位目标及区分操作类型、frame归属 | 语义＋短引用，无长哈希作为语义身份 |
| elements[].label/text/placeholder/name/near/href | DOM可见描述、近邻文本及链接地址 | 区分无标签控件、同名按钮和导航含义 | 我们本次关键c3/c4缺ownerContext，导航则重复标签 |
| elements[].value/options/suggestions | 当前值和页面候选 | 区分未填、已填、需要选中的候选 | 直接与控件放在一起，不仅靠跨数组关联 |
| elements[].checked/active/expanded/sorted/row_state | DOM/ARIA及部分class启发式提取 | 判断切换、选择、排序、重复行状态 | 不是业务完成oracle；class词匹配有启发式局限 |
| elements[].disabled/busy/hidden/covered | 观察是否可交互/被遮挡等 | 等待或换目标，避免点击被阻挡区域 | 有的宿主会先过滤，有的让模型看到限制，不能仅比较字段数量 |
| page.dialogs | 可见dialog/overlay文本 | 理解当前模态环境及阻挡原因 | 我们只有surface.kind，未带同等模态正文 |
| page.metrics | scroll_y/page_height/text_length/elements | 判断滚动、加载前后页面是否变化的背景 | 这类是页面事实统计，不等于 inputBytes 等纯请求统计；不应一概按 metadata 删除 |
| page.repeated_elements | 同类控件简述及数量 | 帮助判断重复行数量变化、区分“一条还是两条” | 计数本身有任务含义；仍非可靠对象身份 |
| questions.done/done_change/blocked/error/login/irreversible | 多个 noul 问题 | 对完成、阻塞、错误、登录、风险分别估计 | 该项目合在一次请求，不是我们 Gate/Dispatch 分离契约 |
| questions.tool.criteria | 固定操作集合，包括none | 下一步操作类别 | 并非全按元素能力先分区；兼容性部分在resolve补救 |
| questions.value.criteria | 命名值键→前200字符值描述 | 选用哪份准备内容 | 与 target 是独立问题，不能保证总是选对字段和值组合 |
| questions.target.criteria | 元素i→null，描述放在page.elements | 从索引选目标 | 不重复把完整元素描述塞入每个criteria |

大页面分两段，不是“删除多余字段”这么简单：超过240元素或page序列化超过70,000字符，第一段 page 只给 url/title/text/metrics/dialogs/groups（每组30元素，摘要最多700字符），问group并同时问common；按group概率累计至0.9或最多4组后，第二段给 url/title/text前1200字符/elements子集，保留task，仅问target。后续按已选操作，还可能专门问下拉选项、按键、拖拽落点。这是改变问题范围和观察分辨率。

注意 check()/choose() 等其他入口直接用完整page，不能宣称所有入口统一分层。它的 done/likely_done、阈值与风险策略不是我们已验证的业务成功标准。

## 3. 其余十九项目：实际参数结构横向表

下面是请求结构索引，不代替附录的逐字段价值判断。`goal` 放在 questions.instructions 也算模型已收到；不能只看 state。每行的固定提交、构造函数链接、内容来源和删参风险见对应 A/B/C 附录。

| 项目 | 实际发给模型的主要内容 | 决策问题与值得比较的边界 |
|---|---|---|
| surf-cli（A） | state: origin/title/readyState/modals/candidates/chunks；完整goal在题干 | 选完整动作；条件加入前提与证据题。chunks.refs关联正文与控件；实际输入值留宿主，普通输入框现值没有进入这份投影 |
| Jev-cu（B） | goal/app/context/candidates/recent_actions最近6项/constraints | target/action/done/risk；调用方可提供更窄goal，库内不是自动Planner |
| arc-cua（B） | subtask含goal/verification/inputs/constraints/metadata；desktop含application/window/context/elements；history最近8项、candidate_truncation | operation及条件target/input/key/destination；局部目标与验收条件由调用方准备。也发送部分revision/latency/bounds，不能称已全面去元数据 |
| webctl（A） | query/goal?/result或results或chunks | 每个搜索结果/正文块的score或noul；不是页面Dispatch。正文在state与题干重复 |
| fast-browser-use（A） | 本地Qwen文本prompt：完整任务/可选子目标、页面、当前字段值、最近6动作、完整动作候选 | **没有JEV API请求**；仅比较信息组织。默认不开Planner，另行生成输入文本 |
| jev-use（A） | 默认goal/dictation?/application/window/elements/available/recentActions/previous?/count?/otherWindows?；可选Planner路径为step+goal+application/window | 默认自主循环与Planner grounding是两种契约；后者由Planner先确定动作，JEV自由推进范围更小 |
| jev-desktop（B） | task/target/elements含filledSlots/observations/recentActions最近8项 | operation及targets；宿主提前绑定字段与文本slot，真实文本留宿主。小输入依赖这项上游准备 |
| playwright-recast（A） | goal/browser含controls当前值和box坐标/history最近8项/lastShot；镜头请求再加selectedAction | 浏览器动作与镜头决策分两次；场景配置提供输入值和成功断言，不是已解决通用备值 |
| ghosthands（B） | page/elements/recent_actions最近8项；goal/playbook在题干 | operation+targets；选定字段后另问text_value/select_option，无法从现有字面值选择时转生成模型 |
| computer-use-cache（B） | current归一化请求；candidates含历史request/response | reuse选择候选或none；这是响应复用，不是页面动作选择 |
| jev-browser-skill（A） | page含targets/屏外控件/已选配置；recentActions最近10项；goal/rules在题干 | 完整动作候选，并在criteria重复目标属性。TYPE_TEXT缺文字时回宿主索取 |
| ulka（C） | page/widget_state/elements/action_targets/tabs/scroll/recent_actions；时间与规则；条件加入verification_feedback/offscreen_controls；局部goal在题干 | 上层FX Agent下发browser_subgoal；operation及兼容targets。有日期专用规则，不能照抄到通用SDK |
| hookmeter-jev（C） | platform/target_audience/hook_text | 文案评分、模式分类和clickbait判断；不是页面Dispatch |
| jev-mac-voice（C） | 未取得可核实请求源码 | 保留证据缺口，不补造参数 |
| jev-for-chrome（C） | task/page/elements/recent_actions/run?；goal在题干再次出现 | operation/goal_done/stuck/targets；run是起始URL、步数、访问URL，不是子任务完成表 |
| lkclean（C） | user_interests/post含author和text | 帖子相关性、推广与诱导互动分类；不是页面Dispatch |
| jev-ultrafast-mcp（C） | 主请求page/elements/recent_actions，goal在题干；SELECT后续仅goal/field{name,current}/options | 主循环operation+targets；后续选项题真正按已选字段收窄。异常默认第一项的做法不应迁入 |
| system1-agents（B） | browser为page/elements/recent_actions，goal在题干；desktop另有goal/app/title/elements/presses/progress | 两条路径不能合成一张假想参数表。browser问operation/targets/可选text_value |
| jev-chat-for-twitch（C） | scope/channel/streamTitle/recentMessages/messages | 每条消息分类；不是页面Dispatch。指令提到currentScene但扩展构造器未提供，属于缺参反例 |

## 4. 对我们的逐项修正

| 比较维度 | 源码事实 | 对我们参数表的修正 |
|---|---|---|
| 完整goal与子目标 | ultrafast完整goal；browser调用方决定；也存在外部Planner局部任务实现 | 子目标是我们的候选设计，不是普遍最佳实践定论。比较完整goal+充分证据与局部goal+充分证据 |
| 已完成任务 | 多个项目没有completedGoals，而是当前值+最近动作+页面diff | 应讨论如何表达可信进度，不强制一种 completedGoals 字段形状 |
| 历史 | ultrafast仅选4字段10条；browser选12条且含错误与diff | 不是把完整trace塞回去，而是给与当前决策相关的执行事实 |
| 对象身份 | 短索引、近邻/行上下文、页面文本较常见 | 去长哈希前保留关系；单纯减少字段不能修复跨明细对象绑定 |
| 字段值 | ultrafast先选字段后生成；browser调用方备值再选key | 两种职责不同。我们的PLAN备值可以保留，但投影应减少不相关值并把归属表达清楚 |
| 双问题 | ultrafast的operation与条件target分工；browser多种判断合批 | 多题不是原罪；我们的next_action与candidate_feasible近似重复，还承担拒选/翻页/采纳规则，不可仅删题 |
| 元数据 | 有项目传时间、计数、坐标、页面metrics | 要区分业务可观察事实、关系编码与纯请求统计，不能把名字像metadata的字段全删 |
| 候选剪枝 | 能力分区、局部观察、分层分组、截断多种并存 | 应验证正确候选仍可召回，不能用硬裁剪换高confidence |
| 性能/准确度 | 源码记录请求结构与作者局部示例，不是本系统测试 | 不从“别人这样写”推出“我们照抄就起效” |

## 5. 后续可验证的对比方向（本轮未执行）

先固定同一任务、页面、供应商/模型和候选，区分三个问题：纯统计移出能否在成功基线不退化下减少输入；增加执行历史/页面差异能否解释当前阶段；在证据充分的条件下，局部子目标是否比完整goal更能避免跨对象错误。候选裁剪和题型改变另作实验，避免同时改十项后无法归因。除707c失败样本，还需成功基线、同名多对象、已创建一条继续第二条、无合适候选、分页后才有正确候选、用户途中改值。最终判据是正确动作及页面读回，不是confidence变高。

本轮产物为源码参数比较；未修改线上逻辑、未重启服务、未跑模型效果对照。
