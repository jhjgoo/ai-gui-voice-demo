# 六个 JEV 项目的真实请求参数与决策价值对照（B 组）

日期：2026-09-28。范围：Jev-cu、arc-cua、jev-desktop、ghosthands、computer-use-cache、system1-agents。只读固定源码快照并核对真实 HTTP body 构造，不运行外部代码、不调用付费模型、不操作页面。“决策价值”是依据调用链解释的信息作用，不是消融实验已经证明的准确率贡献。

取证沿用 `.logs/research/browser19-b/`，先用已索引 `jev-browser19-b` 的 search_graph/get_code_snippet，Jev-cu 与 jev-desktop 的 scripts 目录已知被索引器排除，直接读源。固定版本同 [9 月 24 日调查](./2026-09-24-jev-browser19-group-b.md)，不是宣称 9 月 28 日最新 HEAD。以下 URL 全部锁定提交。

## 1. Jev-cu：任务可由 caller 按步收窄，真实备值不进入通用决策请求

版本 `52d32ac24e2cea29c63d9d7c4bd6d4c401111f56`。实际 body 是 `{model,state,questions}`。[请求与题目](https://github.com/Sac-Y/Jev-cu/blob/52d32ac24e2cea29c63d9d7c4bd6d4c401111f56/scripts/jev-decide.mjs#L64-L213)，[caller 按步参数](https://github.com/Sac-Y/Jev-cu/blob/52d32ac24e2cea29c63d9d7c4bd6d4c401111f56/scripts/loop.mjs#L193-L327)。

| 真正发送的字段 | 内容与来源 | 对 JEV 选择有什么作用；不能推出什么 |
|---|---|---|
| `model` | 默认 `jev-latest`，可覆盖 | API 路由，不是页面决策证据 |
| `state.goal` | `planned.jevGoal ?? goal`；caller 的 resources 回调可逐步提供目标，否则原任务目标 | 可把下一步收窄，但代码没有自动生成子任务或已完成任务表；不能统称它总有精细 PLAN |
| `state.app` | caller app 名 | 区分操作环境，不等于当前对象身份 |
| `state.context` | AX 提取窗口头、少量静态文字与焦点，最多 1500 字符 | 有助识别当前阶段、焦点及结果文字；是局部观察，不是完整 AX |
| `state.candidates[].id/desc` | top40 AX 候选，`i{index}` 与清洗后的 `role:label` | ID 映射目标，角色/名称提供选择依据；与 target criteria 重复，不能作为“优秀项目从不重复候选”的证据 |
| `state.recent_actions` | 最近 6 项，例如动作、AX index、changed/no change | 为重复或无进展提供反馈；只有 changed 不代表子目标已完成 |
| `state.constraints` | `planned.jevPlan`、全局 `plan`、caller constraints 合并 | 明确顺序/约束。逐步计划存在这里，不是独立结构化进度 |
| `questions.target` | choice；instructions 中再放 goal；criteria=`iN: role/label` | 单独选目标；没有字段值槽位配对 |
| `questions.action` | choice；click_element/click_at/drag/set_value/type_text/press_key/scroll/wait/ask_user | 选操作类型；与 target 同批独立预测，并非先选 operation 再请求 target |
| `questions.done` | noul；当前 UI 是否明显达成 goal | 单独状态头，确实把完成判断交给 JEV |
| `questions.risk` | noul；instructions 与 true/false criteria 描述需授权/可逆操作 | 风控也放同次调用。与我们要求 Gate、Dispatch 分开不同，不应直接照搬 |

**仅宿主使用：** `resources.text/key/direction/at/from/to` 用于执行；普通 `decide` 请求不自动包含这些备值、坐标。若 caller 自己写进 goal/constraints 则另论。JEV 不是内容生成器，执行文本来自资源。maxSteps、policy 阈值、tracePath 都是宿主控制参数。[实际执行](https://github.com/Sac-Y/Jev-cu/blob/52d32ac24e2cea29c63d9d7c4bd6d4c401111f56/scripts/loop.mjs#L344-L365)

## 2. arc-cua：有真正 subtask，但输入并不“极简”

版本 `6d47ce6c906d7d8586d3553e277c1c3611c4f6af`。[body 构造](https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/policies/typesafe.py#L92-L114)，[全部问题](https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/policies/typesafe.py#L181-L319)。

| 真正发送的字段 | 内容与来源 | 对选择的作用及边界 |
|---|---|---|
| `model` | caller/env，默认 `jev-latest` | 路由配置 |
| `state.subtask.goal` | 外部 Planner 下发的子任务文本 | 限定局部目标；框架不替 caller 自动拆分 |
| `subtask.verification` | 必填、caller 提供的完成条件列表 | 让 JEV 知道“做到什么才算完成”；它仍需结合观察判断，条件文本不等于独立验证已通过 |
| `subtask.inputs` | caller 的 key→实际文本/数值/布尔值 | 为输入字段提供可选备值；不是 JEV 生成。也没有预先和具体字段一一绑定 |
| `subtask.constraints/metadata` | caller 约束与任意元数据 | constraints 可以限定正确动作；metadata 作用取决于实际内容，不能因为出现该字段就断言有价值 |
| `desktop.application/window` | AX/OCR backend 的应用及窗口名 | 错应用/错窗口判别 |
| `desktop.context` | backend context 原样；hybrid 含 backend、ocr_window_id/bounds、perception_sources、modal_active/bounds/count | modal 信息可能影响对象范围；backend、window ID、数量偏调试，源码仍发送，未证明它们提升判断 |
| `desktop.elements[]` | 所有 visible 元素 compact：id、role、name、source、actions；可选 value/focused/selected/expanded/parent_id/accepts_drop/metadata | 名称、值、能力、状态、父节点为目标选择证据；source 表示 AX/OCR 来源。任意 metadata 没有固定最小契约 |
| `recent_actions` | 最近 8 次：step、action、target、target_name/source/bounds、secondary_target、value、before/after_revision、state_changed、jev_latency_ms、elapsed_ms | 动作及读回变化有价值；版本号、耗时是额外管理数据。**坐标通过历史 target_bounds 确实发送**，不能笼统说它完全不发坐标 |
| `candidate_truncation` | 每种动作截断了多少候选 | 暴露观察/候选不完备，但不告诉模型被截掉的是谁，也没有单独“加载下一批”题目 |
| `questions.operation` | choice；criteria=本页支持的动作＋SUBTASK_COMPLETE/BLOCKED/NEEDS_AGENT；instructions=`subtask.compact()+rules` | 操作和终止路由同一头；与我们“不混任务状态”目标不同 |
| `questions.{kind}_target` | 可见 enabled 且支持该 kind 的前 240 项；criteria=元素 compact；instructions 再附 subtask/operation/rules | 按能力分组能减少不可能目标，但仍重复 subtask 与元素；不是每次只发送已选动作头 |
| `type_text_input/set_value_input` | key→`{key,value}`；前 240 个 caller input | 选备值；与 target 独立同批输出，组合一致性仍需验证 |
| `drag_to_destination/press_key_value/hotkey_value/scroll_direction` | 可投放元素或固定键/方向集合 | 将执行参数离散化，避免让 JEV 生成连续坐标 |

[compact 定义](https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/models.py#L67-L87)、[subtask](https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/models.py#L136-L165)、[history](https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/models.py#L223-L269)、[hybrid context](https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/backends/macos_hybrid.py#L180-L204)。

**仅宿主：** subtask.max_actions 没进入 compact；snapshot 顶层 revision/captured_at、当前元素的 bounds/定位后端句柄不在元素 compact 的固定字段中，但 backend metadata 与 context 可能带位置。动作预算、新鲜度校验、独立 verify callback 留 runtime。不能据此把“revision 永远不发模型”归纳为开源共识：历史确实发了 revision。

## 3. jev-desktop：小输入依赖 caller 先完成字段绑定

版本 `9b02783ed96a81f2529827492de708ca1956c265`。[候选与问题](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L63-L160)、[state](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L343-L366)、[HTTP](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/client.mjs#L39-L67)。

| 真正发送的字段 | 内容来源 | 决策价值 |
|---|---|---|
| `model` | config 或 `jev-latest` | API 路由 |
| `state.task/target` | caller goal/targetName | 整个**受限委托**的任务与目标应用/区域，不是自动细分出的子任务树 |
| `elements[].id/role/label` | 只保留有 allowed action 的 AX 元素；label redacted | 同名控件仍要靠局部作用域；短 ID 回映射 |
| `elements[].operations` | 本地已构造候选的操作集合 | 明确每个元素可做什么 |
| `elements[].checked/selected` | AX 当前状态 | 判断勾选/选择是否已满足 |
| `elements[].filledSlots` | 本地比较 node.value===slot.value，给出已满足槽位序号 | **真实值不发出去，也能给完成证据。**价值建立在 caller fieldLabel 正确绑定且本地比较适用的前提，不代表任意实体选择都可字符串等值判断 |
| `observations[].name/present` | caller 定义测试函数/文本，宿主运行后传布尔结果 | 可表达“预览已打开”“结果已出现”等局部状态；不能把 callback 的判定正确性归功于 JEV |
| `recentActions` | 最近 8 次 action/description/changed | 给动作历史及是否产生变化，避免盲目重复 |
| `questions.operation` | 支持操作＋DONE/BLOCKED；instructions=`goal/rules` | 选操作或返回状态；DONE 需本地独立 verify |
| `{operation}_target.criteria` | action ID→`{action,label?,element?,elements?}` | **候选直接绑定字段与 slot**，例如 fill_node_slot；group 绑定一组预备字段。JEV 只选准备好的组合 |
| `{operation}_target.instructions` | goal、operation、rules | 在特定操作头里选目标；所有头同批发送 |

**仅宿主：** textSlots[].value、具体按键、fillGroups 配置、原始 AX、ancestry/identity/value 的新鲜度 guard、各种 maxMs/maxActions/minConfidence/minProbability。slot 的语义 name 会在候选 description 发送，slot.value 不在固定 body 里。caller 若在 goal/name 中写值仍会泄露该值，不能把“不直接序列化 slot.value”当自动脱敏保证。

关键比较：它不是让 JEV 看到全表 values 自己配字段，而是 caller 预先绑定，再以 filledSlots 表达进度。但 narrow scope、clickLabels、fieldLabel 的生成工作已经由 caller 承担；我们不能只复制小 state，省略这些上游成本。

## 4. ghosthands：主选择用全局 goal，选中字段后再问值

版本 `29188609b29a9ffe6f60e981687e51eaa970b9bd`。[主请求](https://github.com/affirmitv/ghosthands/blob/29188609b29a9ffe6f60e981687e51eaa970b9bd/ghosthands/jev.py#L102-L210)、[state](https://github.com/affirmitv/ghosthands/blob/29188609b29a9ffe6f60e981687e51eaa970b9bd/ghosthands/dom_reader.py#L248-L256)、[第二阶段问题](https://github.com/affirmitv/ghosthands/blob/29188609b29a9ffe6f60e981687e51eaa970b9bd/ghosthands/jev.py#L397-L437)。

| 真正发送的字段 | 内容来源 | 决策价值与边界 |
|---|---|---|
| `model` | Config，默认 `typesafe/jev-1.13` | 请求路由 |
| `state.page.title/url/text` | Safari DOM，text 为截取页面文本 | 标识页面、给表单外提示/结果；不是截图 |
| `elements[].index/label/role/value/operations/options?` | DOM 提取后最多 80 元素，原生 select 可带 options | 当前值帮助不重复填、options 帮助看见可选内容；没有明确子任务完成列表 |
| `recent_actions` | 最近 8 项文本历史 | 上一步与人类反馈等上下文 |
| `operation.instructions.goal/playbook/rules` | 原任务 goal；playbook 清洗后最多 4000 字符；固定规则 | 全局目标＋操作指导，不存在强制子目标拆分；playbook 不等于动态进度 |
| `operation.criteria` | 支持 CLICK/TYPE_TEXT/SELECT，另有键盘/滚动/WAIT/VERIFY_STOP/DONE | 操作与状态同头 |
| `click_target/type_target/select_target.criteria` | index→role、label、当前 value 合成字符串，100 字符上限 | 按操作可执行性分组；value 有助选正确字段但可能被截断 |
| 各 target 的 instructions | goal＋选该动作目标的 task | 同批多头，并非上一头输出成为下一头输入 |
| 后续 `state.page.field` | **已经选中的** index/label/value，输入值选择还含 role | 将“给哪个字段选值”变成明确条件，减少 target/value 独立预测错配 |
| 后续 `text_value.criteria` | goal/playbook 抽取的字面值＋`__WRITE__` | JEV 选 exact literal，无法匹配则小 LLM 写值；LLM writer 提示词不是 JEV 参数 |
| 后续 `select_option.criteria` | 所选 select 的实际选项文本 | 将 dropdown 选择缩到一个字段；但仍复用完整 screen state，并非彻底最小输入 |

**仅宿主：** 当前 x/y/w/h、viewport/screen 尺寸映射为实际点击点；JEV 的元素表不发坐标。视觉 frame_path 虽在 Planner 接口出现，但 JEV fast lane 不发送图片。坐标执行仍有决策期间页面变化风险，和输入质量是不同问题。

## 5. computer-use-cache：比较“响应能否复用”，不能当 Dispatch 参数模板

版本 `8fcad8aa6c2c27ee24aeb6603677f6203261e5dd`。[请求构造](https://github.com/rohanarun/computer-use-cache/blob/8fcad8aa6c2c27ee24aeb6603677f6203261e5dd/src/jev.mjs#L4-L27)、[指令](https://github.com/rohanarun/computer-use-cache/blob/8fcad8aa6c2c27ee24aeb6603677f6203261e5dd/src/jev-question.json#L1-L7)、[归一化](https://github.com/rohanarun/computer-use-cache/blob/8fcad8aa6c2c27ee24aeb6603677f6203261e5dd/src/server.mjs#L155-L172)。

| 真正发送的字段 | 内容来源 | 为什么需要／是否有噪声 |
|---|---|---|
| `model` | config `jevModel`，默认 `jev-latest` | 与被缓存请求的 model 是两个概念 |
| `state.current` | 当前上游请求归一化结果：mode、model、messages/input、tools 等未被 ignore 的字段，以及 credential_scope、cache_key | 消息/工具 schema/输出约束是判断“可原样返回”的核心，不是让 JEV执行这些工具；scope/hash 主要是隔离/缓存管理，源码仍发送 |
| `state.candidates.candidate_N.request` | 最近缓存请求的同类归一化内容 | 对照实体、值、页面观察、权限等是否改变 |
| `state.candidates.candidate_N.response` | 先前完整缓存响应 | 不读旧响应无法判断它是否满足当前请求；不是动作候选 |
| `questions.reuse.type/instructions` | choice；要求逐项比较，只要需改写、新观察、执行或猜测就拒绝 | 狭窄判定契约，不能因为文本类似就复用 |
| `reuse.criteria` | `none`＋`candidate_N` 原样返回 | 明确拒选能力；none 在这里是正确业务输出之一 |

**宿主保留：** credential scope 的原始 credential、TTL 过滤、相同 mode/model/scope 候选检索、最多候选数、输入字符上限、阈值、HTTP deadline。注意 hash 隔离值却已进入 state；不能把“metadata 都不发”当外部事实。这里只研究判断问题如何限定，不把它的 whole request 输入方案搬到页面下一动作。

## 6. system1-agents：浏览器真实状态与目标放在不同位置

版本 `0f0b4c9eca03127875cfdf0d941fbd22c16478a4`。[动作空间与观察](https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/browser/action_space.py#L89-L167)、[问题](https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/browser/action_space.py#L170-L206)、[最终 JEV serializer](https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/decision_models/jev.py#L11-L61)。

| 真正发送的字段 | 内容来源 | 决策作用及边界 |
|---|---|---|
| `model` | transport：Typesafe 默认 jev-latest，OpenRouter 默认 typesafe/jev-1.13 | 配置，不是推理上下文 |
| `state.page.url/title/text` | 当前 DOM probe | 页面定位、提示、结果文字 |
| `state.elements[].index/role/label/value` | 所有 probe 元素重排短编号 | 目标语义及当前值；真实 target_id 不发送 |
| `elements[].checked/selected/expanded/region/blocked_by` | DOM 事实，有值时附加 | 选中/展开状态与区域归属直接影响动作；被遮挡元素仍作为观察证据存在 |
| `elements[].operations/options` | 能力生成的操作集合；select options index/label | 无可执行能力的元素仍有事实行，但没有操作候选；观察≠动作 |
| `elements[].click_did_nothing` | 本地历史按同 label 判定两次点击没变化 | 给重复无效果反馈；规则可能误伤同名对象，不是可靠跨对象进度 |
| `recent_actions` | 最近 10 项 `action/kind/text/page_changed` | 行为、写入值及页面是否变化；没有整任务已完成目标树 |
| `operation.instructions` | `goal/rules`；goal 来自当前消息，经 `_goal_from` 提取 | 原任务 goal，同一 run 保持；没有自动转换为我们设想的明确局部 PLAN |
| `operation.criteria` | 支持动作＋WAIT/DONE/BLOCKED | 操作和状态同头 |
| `{op}_target.criteria` | `{element:'[id] label',current_value,option?,role?,checked?,selected?,expanded?,region?}` | 明确当前值与区域；select 候选已绑定“字段＋option” |
| `{op}_target.instructions` | goal、operation、组合规则 | 全部头同批，单头条件以文字声明 |
| `text_value.criteria/instructions` | 可选 LLM 从 goal 提取的字面值＋none；goal 与固定选值规则 | 与 type_target 同批选择，有错配风险；不匹配再对已选字段调用 LLM。LLM 备值/最终回答输入不能列入 JEV body |

**宿主保留：** target_id 及其运行时校验、DOM定位句柄、预算、snapshot 部分滚动/遗漏/卡死信息。`can_scroll_*` 被转成操作是否存在，而不是原样发送。遗漏统计没有进入这里的 page/elements/history。

另有 **desktop 策略**，不能与 browser 参数拼成一份：state 为 goal/app/title/elements(role,label,value)/presses/progress(values,presses count)，可选 planned；candidate 为点击名称＋done/abstain。它显式展示 progress，却只是本地显示值及按键次数，不是所有 GUI 子任务完成跟踪。[desktop observe/candidates](https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/desktop/env.py#L79-L101)

## 7. 对本项目参数决策价值表的校准

| 之前可能形成的印象 | 六项目源码能支持的结论 | 不应越界的结论 |
|---|---|---|
| “成熟用法都给子目标” | arc-cua 的 subtask 契约明确；Jev-cu 可由 caller 提供 stepGoal；jev-desktop 是 caller 限定的委托 | ghosthands/system1 browser 仍直接用全局 goal。因此没有“全局 goal 必错”的外部共识；我们的多对象任务需要更清楚的阶段，是任务复杂度判断 |
| “只要删 metadata 就会更准” | ghosthands/system1 的 body 相对聚焦；jev-desktop 把 guard 元数据留宿主 | arc-cua 发任意 metadata、历史 revision/耗时，cache 发 hash；源码只能说明发送与否，不能证明删掉能提分 |
| “完成、none 不能是选项” | 六项目多处把 DONE/BLOCKED/none 等作为题目输出；它们确有结束/拒选职责 | 不能从这些实现推导我们也必须混头，亦不能说这些选项天然导致低置信度 |
| “有 recent_actions 就有进度” | changed/page_changed 是局部反馈，filledSlots 是针对预绑定字段的读回比较 | 都不自动证明保存成功、对象已创建、所有目标已完成；我们必须保留 unknown |
| “参数越小越先进” | jev-desktop 小 state 的核心是 caller 已准备候选组合；ghosthands 第二次问值明确选中字段 | 小输入常把复杂工作前移，不能省略上游计划、字段绑定、观察质量的成本和错误 |
| “多头等于分阶段链式决策” | arc-cua、desktop、ghosthands主选择、system1 均同批 speculative heads | 后一头不会读取前一头实际答案；ghosthands 的字段值/option 追加请求才是真正以已选字段为条件 |

最值得在我们审查表新增的比较维度：①谁负责先绑定对象/字段/值；②JEV 本次要选局部动作还是也要选任务阶段；③进度是读回证据、历史动作，还是推断；④输入值选择是否依赖已经确定的字段；⑤删掉的 metadata 是否承载跨字段关系。是否提升正确率需要同页面、同候选、同目标的配对回放，再做端到端验证；本轮没有性能或准确率实测。
