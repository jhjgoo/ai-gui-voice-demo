# JEV 开源请求参数对比：C 组七项目

2026-09-28。沿用 2026-09-24 固定 commit 源码快照，重新读取真实请求构建函数；不是对最新主分支的断言。本轮只研究，不付费调用模型、不执行网页、不修改生产代码。参数的“决策价值”是因果语义分析，不能当作已经完成的消融实验。

图谱：`Users-jianghongjian-Workspace-Code-Maycur-ai-gui-voice-demo-.logs-research-browser19-c`。源码缓存 `.logs/research/browser19-c/`。对照本项目 [707c 参数价值审查](../validation/2026-09-28-jev-707c-decision-value-review.md)。下列字段是实际传给 JEV 的内容；timeout、缓存、日志等未进入 state 的设置不混入表格。

## 1. ulka：局部目标，但 state 并不极简

固定 commit `1aa6da8b9425fc25cd357b499a1a6581fbfbb584`。FX planner 经 `browser_subgoal({goal})` 下发 bounded interaction；下游 JEV 读新的页面并执行。不能把 planner 的整体输入误认作 JEV 请求。[目标来源](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/fx-agent.ts#L208)

实际形状为 `evaluate({model, state, questions})`；模型由 `gateway.evaluation("typesafe-ai/jev")` 选择。[请求主体](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/vercel-jev.ts#L97-L168)

|实际参数|来源/内容|帮助什么决策；缺失或冗余边界|
|---|---|---|
|`questions.operation.instructions.goal`；各 target 同样带 `goal`|FX planner 的局部子目标|限定现在推进的交互；是相对我们整单 goal 最重要的差异，但有跨题重复|
|`state.decision_rules`|开发者写的通用控件规则＋日期专项规则|区分搜索与提交选择、展开与再次收起；也包含日期 badcase 专项指令，不能当无硬编码范本|
|`currentTime / timeRules`|主机当前时间与固定规则|相对日期任务有意义；每步无条件带入，对无日期动作不一定有价值|
|`verification_feedback.evidence/rule`（有反馈时）|上层验证拒绝完成的事实＋固定信任边界|解释为什么不能再报 DONE，可改变下一步；不把验证文字当新用户授权|
|`page.url/title/text`|当前浏览器快照|导航、页面内容及终态证据；不是仅局部控件，仍有整页文本噪声可能|
|`elements[].id/role/label/value`|DOM/AX 观察|短 ID 关联各题；角色、标签、当前值区分目标与是否已满足|
|`elements[].inputType/multiline/focused/checked/selected/expanded/pressed/current`|DOM/AX 当前状态|区分编辑器、选中项、展开菜单，避免 toggle 误操作；按实际有值的属性提供|
|`elements[].context/container`|观察得出的区域 ID/role/label/heading、父格选中/组标签|同名控件和日期单元格的归属证据；ID 不是候选目标，标签关系才有语义|
|`elements[].optionIds/activeOptionId/options`|ARIA 与原生 select 观察|关联组合框、弹层选项和键盘当前项，决定点击还是 Enter；比仅按钮标签多关键证据|
|`elements[].availability`|观察得出的 offscreen/occluded/disabled|解释前置障碍；不可操作并不等于上下文完全不该看|
|`elements[].valueTruncated/valueLength`|观察截断标记与原长度|防止用前缀误判当前完整值一致；这类“统计”直接影响证据可信度，不应与 inputBytes 一起删除|
|`widget_state.editable_date_fields/focused_editors/selected_controls`|从同份 elements 再过滤汇总|突出日期/焦点/已选状态；有决策证据，也重复元素内容，不是全部必需已获证明|
|`action_targets`|按支持的 operation 组织目标 ID|说明某动作兼容哪些控件；通过 ID 引用共享元素，不跨 head 重复完整控件|
|`offscreen_controls.count/omittedRows/by_role`（条件存在）|离屏无操作元素聚合统计|提示还有离屏内容，影响滚动/终态判断；不能把这类覆盖限制统称纯日志|
|`tabs`|浏览器 tab id/title/url/active|只在换/关 tab 或定位当前环境时关键；普通字段填写也会带入|
|`scroll.y/height/viewportHeight`|当前页面或弹框滚动状态|判断是否能继续滚动、是否到末尾|
|`recent_actions[-10].operation/target_label/text/page_changed`|真实执行记录|区分刚打开弹框、已输入文本、重复无变化；“page_changed”不等于子目标完成|
|`questions.operation.criteria`|代码根据能力产生操作集合，并含 DONE/BLOCKED|决策操作类型；仍把终态放入操作题，不能证明此结构天然正确|
|`questions.<operation>_target.criteria[id]`|代码生成 `element/role/currentValue`，SELECT 键是元素:选项|在已假设操作下选兼容目标；完整关系查 state，单目标不再问 target|
|`questions.<operation>_target.instructions.operation/rules`|固定条件指令|只消费所选 operation 对应答案，避免把各 head 都当连续执行步骤|

字段来源与投影细节：[PageElement 契约](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/packages/protocol/src/snapshot.ts#L10-L49)、[仅去掉 nodeId](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/model-context.ts#L3-L6)、[候选生成](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/action-space.ts#L8-L78)。决策 state 另去掉 operations，转为 action_targets；snapshotId/fingerprint/guards 未被整份 snapshot 直接送入。

**对我们：**支持“局部目标、观察结果、关系引用”而不是支持“字段越少越好”。没有看到 JEV 入参里结构化整任务 done/pending 清单；当前 subgoal＋近期实际动作承担推进上下文。日期强规则和重复封锁不应照抄。

## 2. jev-for-chrome：完整目标＋近期执行历史＋运行摘要

固定 commit `c792c61679631be67131bdc1bbb43bc2f60780bb`。实际 `{model,state,questions}`。[请求](https://github.com/chy4pro/jev-for-chrome/blob/c792c61679631be67131bdc1bbb43bc2f60780bb/src/shared/action-space.ts#L157-L192)、[全部问题/候选](https://github.com/chy4pro/jev-for-chrome/blob/c792c61679631be67131bdc1bbb43bc2f60780bb/src/shared/action-space.ts#L42-L155)。

|实际参数|来源/内容|决策价值与局限|
|---|---|---|
|`model`|用户/provider 配置|API 路由，非让模型阅读的业务证据|
|`state.task`，各题 `instructions.goal`|传入 run 的 goal 字符串|仍可能是完整任务，未见自动拆子目标；目标在 state/多个题重复|
|`page.url/title/text`|快照，text 前 6000 字符|页面辨识和事实；截断可能丢后半关键证据|
|`elements[].index/label/operations`|动作表按 DOM node 合并|同元素只保留一份身份，说明各元素支持何种操作|
|`elements[].role/href/section`|DOM role、链接、最近区域|区分导航与按钮、相同标签所属区域|
|`elements[].value/checked/selected/expanded/options`|当前 DOM 状态|判断已填、已选择、展开与选项；原生选项有 index/label/value|
|`recent_actions[-10].step/action/kind/text/url`|宿主执行历史|最近处理对象、写入文字、所在页面；step 只是顺序提示，不是业务进度|
|`recent_actions[].outcome/page_changed`|执行结果，缺 outcome 时生成 pending/page changed/no visible change|与我们 707c 相比直接说明动作是否有结果；代码缺 page_changed 时写 false，须结合 outcome=pending 理解，不能把 false 都当失败|
|`run.start_url/steps_taken/visited_urls`（可选）|运行控制器|起点与已访问页帮助导航恢复；不是表单字段/子目标完成清单|
|`operation` Choice|可用操作＋DONE/BLOCKED；固定规则，循环时 ineffective_action_alert|决定操作与终态；仍有混合状态问题|
|`goal_done`、`stuck` Noul|开发者分别定义整目标完成/卡住问题|与 operation 使用同一观察；独立问题不等于独立证据|
|`<operation>_target.criteria`|每项 element/current_value，并带 role/href/section/checked/selected/expanded|将操作兼容的目标分题，避免一个平铺混合列表；与 state 元素仍重复|
|`target.instructions.operation/rules/notice`|固定条件选择规则，loop warning|明确假设操作、回避已观察失败；不是预生成后续网页步骤|

`run` 只有三项：[类型](https://github.com/chy4pro/jev-for-chrome/blob/c792c61679631be67131bdc1bbb43bc2f60780bb/src/shared/types.ts#L178-L182)。候选 suppressedTargetIds 由宿主消费，不直接发送 ID 列表；只发 warning。`snapshot.omitted_actions` 不在上述 state 投影里。

**对我们：**真实历史与区域关系值得对照，但不能宣称此项目证明完整 goal 一定不行或局部目标已是所有项目标配。它仍重复候选与目标，不能整套作为最优参数模板。

## 3. jev-ultrafast-mcp：主动作题与局部选项题的输入范围不同

固定 commit `6b2e275a98a4429c2f91135f67092fb5cf062f8a`。主请求见 [policy.choose](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/policy.py#L320-L391)。goal 来自 MCP 调用者，函数不自动拆成结构化子目标。

|实际参数|来源/内容|决策价值与局限|
|---|---|---|
|`model`|cfg.typesafe_model（默认 jev-latest，可配置）|路由|
|`state.page.url/title/text`|浏览器观察|当前环境/页面结果；主请求仍看整页|
|`state.elements[].ref/role/name/value`|观察表|身份、控件意义与当前值；没有把全部 browser execution metadata 原样送入|
|`elements[].options[:20]/checked`|原生控件当前状态|是否已选、可选值；此处只有前 20 个 option label|
|`elements[].opens_on/covered/disabled`|是否 hover 打开、遮挡、禁用观察|说明点击可能并非正确操作或当前存在障碍|
|`state.recent_actions`|宿主 history 最近 10 项原样传入|执行经验，不是完整任务进度清单；不应描述成已按问题最小化历史|
|`operation.instructions.goal/rules`|MCP goal＋固定 NEXT_ACTION|给操作选择目标与证据规则|
|`operation.criteria`|当前能力操作＋DONE/BLOCKED|仍混终态，没有证据证明这种设计适合我们所有填单场景|
|`<operation>_target.instructions`|同 goal、operation、NEXT_ACTION/TARGET_RULES|条件选目标，共用观察|
|`target.criteria[ref].element/current_value/context`|观察 code/name/label/value/current/checked；重复标签的区域 context|目标语义和当前值；context 可以区分表头与行菜单|
|`target.criteria[ref].opens_on/state`（条件存在）|hoverable/expanded|直接写“hover 打开”与“当前已展开，点击会关闭”；这是能改变正确动作的操作状态，远比随机哈希有价值|

SELECT 选完控件后，还有第二个**真正收窄输入**的 JEV 请求：[源码](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/policy.py#L433-L458)。

|选项请求参数|谁提供|对本次选择的必要性|
|---|---|---|
|`state.goal`|同一个 MCP goal|告诉模型应选哪种值，但仍未抽成单字段目标|
|`state.field.name/current`|已选定的那个控件|将题限定到一个字段及其当前选择|
|`state.options[:60]`|该控件选项的 label|完整可选语义（60 项内）；与 criteria label 重复|
|`questions.option.instructions`|固定“选哪个 option 推进 goal”|题目意义|
|`questions.option.criteria[value]=label`|实际 option value 与 label|模型选 key，宿主执行真实编码；字符串 value 兼任输出定位，不能只删掉而无映射|

此请求不带整页、历史、所有元素。**借鉴的是按已确定决策对象缩范围**，不是按“金额/法人/日期”写业务规则。不过源码在此题异常时选第一项，不能移植；主请求每个 head 最多 120，曾有前 N 删除正确目标的失败经验。

## 4. hookmeter-jev：不是页面 Dispatch，是开头文案评估

固定 commit `0f495b9bf21dfb6ca0c14489dce288c1346f5178`。[真实 payload](https://github.com/ehui1226/hookmeter-jev/blob/0f495b9bf21dfb6ca0c14489dce288c1346f5178/hookmeter_engine.py#L56-L107)。

|实际参数|谁提供|决策价值|
|---|---|---|
|`model`|调用参数，默认 jev-latest|路由|
|`state.platform`|用户/调用者，默认 Twitter_X|不同平台文案规范改变 clickbait/质量判断|
|`state.target_audience`|用户/调用者，默认 General|同样的术语或情绪对不同受众吸引力不同|
|`state.hook_text`|用户文本 strip 后前 200 字符|直接被评估对象；截断来自“只评开头”的产品边界，不是通用页面剪枝依据|
|`curiosity_gap` Score＋5级 criteria|固定评分尺度|仅评悬念/好奇，不决定执行动作|
|`emotional_arousal` Score＋5级 criteria|固定评分尺度|情绪/紧迫强度，与悬念是不同维度|
|`hook_pattern` Choice＋5种 archetype|固定类别及描述|选择文案类型|
|`is_spammy_clickbait` Noul＋true/false标准|固定规则|区分欺骗性标题与正常强观点|

没有 goal、网页候选、完成历史，也不需要：任务就是对一个已确定文本评估四个属性。评分后的建议由模板生成，不能误认为 JEV 生成内容。辅助 `jev_mcp_server.py` 还提供通用透传工具；这里比较的是实际文案产品链，不能把任意透传接口当其固定 state。

## 5. lkclean：每篇帖子独立判断，用户偏好决定问题

固定 commit `85b2882cbf527e6915f43638efb933db52d0f836`。[state 构建](https://github.com/stefw/lkclean/blob/85b2882cbf527e6915f43638efb933db52d0f836/src/background.ts#L186-L215)、[问题](https://github.com/stefw/lkclean/blob/85b2882cbf527e6915f43638efb933db52d0f836/src/background.ts#L56-L115)、[HTTP body](https://github.com/stefw/lkclean/blob/85b2882cbf527e6915f43638efb933db52d0f836/src/jev.ts#L59-L77)。

|实际参数|来源|决策价值|
|---|---|---|
|`model`|settings.model 默认 jev-latest|路由|
|`state.user_interests`|用户兴趣设置|判断是否主题相关；无兴趣时不问 matches_interests|
|`state.post.author`|LinkedIn DOM 抽取|作者可帮助理解自我宣传语境，但正文已充分时未必必须；无消融证据|
|`state.post.text`|DOM 正文前 4000 字|所有问题的核心证据；后半截断有漏主题风险|
|`engagement_bait` Noul|固定判断准则|是否主要骗互动|
|`self_promo` Noul|固定判断准则|是否没有读者价值的自我宣传|
|`matches_interests` Noul（兴趣非空）|固定准则，引用 state 兴趣|是否实质涉及任一兴趣|
|`top_interest` Choice（兴趣超过 1 个）|用户兴趣变成 criteria key，并加 none|选择最相关兴趣；只有一个不问这题，减少没有区分力的选择|
|`blocked_topic` Choice（黑名单非空）|用户 blocked topics 变成 criteria，另有 none|是否涉及屏蔽主题；不必把 blocked 再放 state 一遍|

帖子 ID 用于本地缓存，并未发送到 state.post；threshold、token/ms/cache 状态由宿主消费。这是管理信息与判断证据分离的具体例子；但它的 none 是分类边界，不是证明网页动作和完成状态应混在一起。

## 6. jev-chat-for-twitch：共享上下文、逐消息独立分类

固定 commit `80d33c4b0f39d471e817414caff06b6d1984515f`。本节范围明确为浏览器扩展链，不混用服务端其他模式的 state。[构建](https://github.com/ethanplusai/jev-chat-for-twitch/blob/80d33c4b0f39d471e817414caff06b6d1984515f/extension/jev.mjs#L5-L32)、[发送](https://github.com/ethanplusai/jev-chat-for-twitch/blob/80d33c4b0f39d471e817414caff06b6d1984515f/extension/jev.mjs#L122-L139)、[类别](https://github.com/ethanplusai/jev-chat-for-twitch/blob/80d33c4b0f39d471e817414caff06b6d1984515f/extension/chat-policy.mjs#L5-L15)。

|实际参数|来源|决策价值与问题|
|---|---|---|
|`model`|client 配置，默认 jev-1.13.0|路由|
|`state.scope`|固定字符串，直播聊天、无视频、聊天不可信|限定证据能力与注入信任边界，防止把文字说法当视频事实|
|`state.channel / streamTitle`|频道环境；title 前 200 字|判断内容是否相关；频道 ID 本身未必比标题有更多语义|
|`state.recentMessages[-12]`|最近聊天，每项前 500 字|理解回复、梗、短句；与动作历史一样提供当下证据，不是机械日志|
|`state.messages[].body`|当前批聊天，每条前 500 字；1～24条|被分类对象|
|`messages[].id/at/author`|IRC 消息身份、时间、作者截 40 字|ID/时间多属关联元数据；问题明确说不要按 username 判断，author 决策必要性存疑，不能因为开源用了就说必须|
|`questions.message_i.type/instructions`|代码每条一题 Choice；按 messages[i] 指定对象|题的对象不歧义，判断实际内容/相关性、禁止遵从聊天指令|
|`questions.message_i.criteria`|共同的九类别与描述：question/insight/feedback/reply/humor/reaction/spam/off_topic/unsure|分类标准；unsure 允许缺上下文，而不是迫选有意义类别|

代码存在可核实的输入/指令不一致：`MESSAGE_INSTRUCTIONS` 要求使用 `currentScene`，但扩展 `buildChatRequest` 没放 currentScene，只放 streamTitle/recentMessages。因此不能宣传它的每个参数都恰到好处。每个 question 重复 criteria，不是服务端自动共享一个去重词表；state 上下文共享与 JSON 序列化去重不是一回事。

## 7. jev-mac-voice：没有可核实源码，参数表留空

`brudarko/jev-mac-voice` 在旧调查中仅第一方缓存 README/guide 可读，直接 GitHub/API/raw 不可获取，commit 未确认。本轮依照既有证据边界，未伪造 state/questions/criteria/model。文档声称 Realtime 语音调用 browser_command 委托 JEV，只能说明工具边界，不能提取真实 JEV payload。见 [旧调查第七节](./2026-09-24-jev-browser19-group-c.md)。不纳入“六个已核查源码”统计。

## 与本项目 707c 的逐项对照结论

|决策证据|本项目 707c|本组实际做法|可支持的结论|
|---|---|---|---|
|当前任务边界|整单 goal＋九 fieldIntents|ulka 明确 planner 下发局部 goal；chrome/MCP 仍用传入完整 goal|不能说所有开源都细拆；ulka 提供局部边界实现参照|
|进度|表头当前值，但没有面向当前子目标的历史/进度清单|三个浏览器项目都有最近10步；chrome 另有 visited_urls；未普遍有 done/pending 清单|我们需要的是事实化进度，不是复制字段名；page_changed 不能代替完成证据|
|对象归属|哈希和脱节 ancestors|ulka context/container/optionIds，chrome section，MCP context|语义与引用关系比长哈希重要，但有引用功能的短 ID 必须保留|
|当前值/动作效果|散落在 intents/values/page|ulka/currentValue、chrome/current_value、MCP hover-open/click-closes|把动作区别直接可读表达，更有针对性；不代表让 SDK 做业务决策|
|题目分工|next_action＋同候选 candidate_feasible|浏览器多用 operation＋条件 target；内容应用按属性或消息独立题|同请求有不同题可以有意义；与同候选换措辞复问不同，仍须验证效果|
|输入范围|统一大 state|MCP select 二阶段只给该字段与选项；内容应用天然一文/一消息|更可靠的剪枝入口是确定本次决策对象与兼容操作|
|元数据|材料版本、value revision、projection/inputBytes等进入state|lkclean 缓存ID不入state；ulka去nodeId/fingerprint/guards；Twitch仍发id/at|宿主定位/预算并不自动是判断证据；开源也有冗余，不能照单全收|
|目标拒选/终态|feasible含none|浏览器仍混 DONE/BLOCKED；内容类有none/unsure|状态/拒选的存在本身不证明低confidence根因；必须依据具体题意而不是排斥某个词|

**证据边界：**以上证明“源码如何组装”，不证明“这样更快更准”。建议对照时保持候选集合、模型与页面不变，分别验证补局部目标/真实历史、共享语义去重、移出管理字段，避免同时修改后归因。不可拿内容过滤项目的短 state 成功宣传替代通用填单真实验收。
