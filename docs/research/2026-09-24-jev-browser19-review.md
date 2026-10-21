# 19 个 Browser & computer use 项目的 JEV 实际用法研究

研究日期：2026-09-24。范围严格采用用户列出的19个仓库，不以目录当前分类数量扩大范围。本轮为源码研究，没有运行这些项目、调用其模型服务、操作业务页面或修改本项目运行代码。

## 研究方法与证据口径

逐项核对：观测来源 → 候选/内容生成者 → JEV问题与state → 响应如何被采用 → 执行和失败去向。记录固定commit；引用实现文件，而非只引用README。

项目所处位置需区分：完整自主执行循环、单步语义定位、LLM辅助筛选、缓存验证、内容过滤。前述机制均可能有价值，但不能用其中一类的速度证明另一类的端到端能力。效果证据分为作者宣称、作者记录的实验、代码中的mock/单元测试；本轮未独立复测。

三份分组源码笔记承担逐项目的证据链；本篇汇总差异、可迁移机制及本项目待验证项。

实际完成18项固定提交的核心源码核查；`jev-mac-voice`当前直接访问/API返回404，仅网页缓存中的第一方文档可读，未核验源码或commit。无一项目的速度/成功率由本轮独立复测。

- [A组：surf-cli、webctl、fast-browser-use、jev-use、playwright-recast、jev-browser-skill](2026-09-24-jev-browser19-group-a.md)
- [B组：Jev-cu、arc-cua、jev-desktop、ghosthands、computer-use-cache、system1-agents](2026-09-24-jev-browser19-group-b.md)
- [C组：ulka、hookmeter-jev、jev-mac-voice、jev-for-chrome、lkclean、jev-ultrafast-mcp、jev-chat-for-twitch](2026-09-24-jev-browser19-group-c.md)

## 19项完整对照

下表按用户给出的顺序。每个链接指向核心实现或受限的第一方文档；每项的版本、响应消费、失败分支及证据强度见对应分组笔记。

| 项目 | JEV实际角色与材料来源 | 剪枝/组织机制 | 对我们的意义及限制 |
| --- | --- | --- | --- |
| [surf-cli](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-cli.cjs#L180-L226) | DOM语义操作，caller提供输入槽 | 逻辑导航对象合并、动作类别轮转预算；默认候选截断 | 同一对象去重有价值；仍有字段×值及强停止策略 |
| [Jev-cu](https://github.com/Sac-Y/Jev-cu/blob/52d32ac24e2cea29c63d9d7c4bd6d4c401111f56/scripts/loop.mjs#L15-L153) | AX文本选目标/动作；caller提供内容 | role和目标词打分取top40 | 包含日期/search词表，低分交回；不宜作为通用SDK模板 |
| [arc-cua](https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/policies/typesafe.py#L92-L319) | 外部Planner下发goal/inputs/verification，AX+OCR转文本 | 按操作能力分head，每类前240；state仍宽 | 角色契约相近；独立target/input预测可能错配，verify可选 |
| [webctl](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/chunks.go#L107-L257) | 搜索/正文相关性过滤 | token预算分批，明确过大错误二分 | 值得借预算与错误分类；不是页面执行，逐题缺答路径有遗漏风险 |
| [fast-browser-use](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/docs/design.md) | **不调用JEV**，本地Qwen单token打分 | 完整合法动作元组、局部状态；另生成文字 | 可借动作契约，性能不能归给TypeSafe |
| [jev-use](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevDesktop/JevDesktopApp.swift#L699-L864) | AX→JEV循环，可选LLM规划 | 能力head、目标词优先截断、原句片段提取 | 自主循环可参考；含词表和代码替换动作，不是泛化最佳实践 |
| [jev-desktop](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L63-L160) | caller先给allowed labels和textSlots，JEV局部执行 | 已绑定字段—备值对、小作用域、强制独立verify | 关联备值有价值；限定范围来自caller，非自由表单发现 |
| [playwright-recast](https://github.com/ThePatriczek/playwright-recast/blob/398fe1b620ffcadcb5e444cb898eec65251517e1/demo/jev/model.ts#L57-L107) | 主要视频导演；浏览器PoC由scenario备值 | root与精确label限定，完整动作，独立断言 | 适合有界实验，不证明自然语言通用填单能力 |
| [ghosthands](https://github.com/affirmitv/ghosthands/blob/29188609b29a9ffe6f60e981687e51eaa970b9bd/ghosthands/jev.py#L249-L437) | Safari DOM→JEV→硬件执行；视觉另路 | 视口前80，目标选定后再取值/选项 | 承认多合法目标概率分散；低阈值搭配业务门控，不能孤立复制 |
| [computer-use-cache](https://github.com/rohanarun/computer-use-cache/blob/8fcad8aa6c2c27ee24aeb6603677f6203261e5dd/src/jev.mjs#L4-L28) | 判断旧响应能否原样复用 | 同模型/身份/TTL的近期8候选，过大跳过 | 不是Dispatch；freshness敏感的实时页面动作不宜语义缓存 |
| [jev-browser-skill](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L95-L128) | 宿主下发goal，JEV循环，TYPE_TEXT返回needs_text | 操作—目标元组，200目标，host补值后重新核验 | 补材料契约很接近PLAN patch；每次填字都回host不适合直接照搬 |
| [ulka](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/vercel-jev.ts#L108-L192) | FX规划、JEV执行子目标、独立text engine | DOM+AX关联、共享元素表、head引用、单目标免问 | 最值得看输入去重与阶段契约；日期/重复限制和逐字段生成仍有代价 |
| [hookmeter-jev](https://github.com/ehui1226/hookmeter-jev/blob/0f495b9bf21dfb6ca0c14489dce288c1346f5178/hookmeter_engine.py#L56-L124) | 文案开头评分 | 已知对象前200字符、并行指标 | 小state来自窄产品问题，不是通用页面剪枝 |
| [jev-mac-voice](https://github.com/brudarko/jev-mac-voice) | 缓存文档称Realtime/Swift操作Mac，可选JEV浏览器委托 | 源码当前不可获取，机制未核验 | 仅文档线索，不能作JEV原生Mac执行能力证据 |
| [jev-for-chrome](https://github.com/chy4pro/jev-for-chrome/blob/c792c61679631be67131bdc1bbb43bc2f60780bb/src/shared/action-space.ts#L97-L194) | DOM→JEV循环，填字用小LLM | 前250动作、操作head、终态Noul交叉检查 | 有真实失败记录可学；同模型再问不等于独立验收 |
| [lkclean](https://github.com/stefw/lkclean/blob/85b2882cbf527e6915f43638efb933db52d0f836/src/background.ts#L26-L214) | LinkedIn帖子过滤 | 每帖一个对象，按设置增减问题、缓存 | 可借按需出题；不承担下一步页面动作 |
| [jev-ultrafast-mcp](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/policy.py#L283-L317) | 一次MCP委托中多次JEV决策/生成/执行 | 观察250、head120，role/可达优先，同名补context | 有明确误剪案例与终态断言；SELECT失败选第一项不可借鉴 |
| [system1-agents](https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/browser/action_space.py#L99-L167) | Browser JEV循环+备值模型；Desktop另有窄策略 | 元素表与动作head分离、遮挡证据保留、执行/观察合并 | 观察与动作分离、耗时拆分很有用；label重复退休和旧目标重找有风险 |
| [jev-chat-for-twitch](https://github.com/ethanplusai/jev-chat-for-twitch/blob/80d33c4b0f39d471e817414caff06b6d1984515f/extension/jev.mjs#L19-L44) | IRC消息分类 | 批量独立Choice、共享短上下文、留存分布 | 可借未判断状态和分布观测；不证明页面控制能力 |

## 相比上一轮研究，新证据改变了什么

### 1. 优先做无损去重，不能一上来靠更小TopK

ulka把元素语义保留一份，多个操作head引用；system1保留被遮挡元素的观察行而不提供动作；surf-cli在逻辑身份相同时合并多种导航表示。三者分别解决重复传输、证据与执行混淆、重复候选问题，不必先猜任务关键词。这比增加一个语义过滤器更适合首轮实验。

单候选免问也要限定：已经确定操作及兼容目标集合后，目标唯一才可省掉那一道target题；不能把“当前只有一个按钮”解释成可以自动点击。需要保留该动作是否适合当前目标的判断。

### 2. 固定截断确实会删掉动态菜单，并非假想风险

jev-ultrafast-mcp作者在源码注释中记录：菜单新增的正确目标位于195候选中的第189位，前120截断使其没有进入问题；位置优先还曾让视口外提交按钮输给大量导航链接。本轮核对了实现与注释，没有复跑作者案例。新排序只缓解，不保证完整召回。[直接证据](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/policy.py#L283-L317)

因此我们的“新建费用无法操作”类问题，应该先核对观察→候选→请求三层是否都包含新菜单目标；不能先归因为模型不理解。“aria-controls/owns或触发关系关联新弹层、保留遗漏索引再扩展”是本项目待验证方向，不是该项目已经实现的保证。

### 3. 低置信度接管不是使用JEV的必然代价

所读项目采用政策差异很大：arc-cua/ulka的普通动作没有统一最低confidence拒绝；ghosthands operation/target用不同低门槛且配其他人工门；jev-desktop有双门槛；surf-cli更严格；jev-browser-skill的最低概率是可选配置。它们的失败率、任务范围和额外检查不同，不能抽一个阈值迁移。

我们的比较应分三类：正确目标没进入候选、候选在但证据不足、多个候选都合法。第三类可以分散相对概率，第一类也能制造错误高概率。先修候选/证据契约，在开发集校准采用政策，冻结后在留出集评估；不以“别人直接执行”作为降低门槛的证据。

### 4. PLAN备值方向有源码支撑，但字段和值不能拆散

arc-cua是Planner提供inputs，jev-desktop是caller给配对槽位，jev-browser-skill把缺文字显式返回宿主，ulka有独立text engine。这些都确认JEV选动作与生成内容是不同工作。

我们可以保留PLAN一次准备可复用的内容，只在真实缺材料时局部patch；不用模仿每个字段调用一次生成模型。关键补充是把对象—字段意图—valueRef关联清楚。未建立映射时可由JEV匹配，已有可靠映射则复用；不要把“选字段”和“选值”当成完全独立问题再盲目拼接，也不要以中文标签词表替代关联。

### 5. 效率还来自减少观察往返和等待中的无效决策

system1把动作与下一次probe合成一次往返，WAIT在页面内等待变化；arc-cua等待UI稳定时不会每次轮询都问JEV；jev-desktop作者的一次局部测量中，AX观察耗时高于决策耗时。这些来源支持分开计时，不证明本项目瓶颈完全相同。

应该优先测observe/decide/execute/settle/PLAN patch各段。合并“一次执行+其后读回”可探索，但不能省掉目标身份校验，不能把多步动态操作在旧snapshot上预执行。system1的batch路径跳过部分runtime验证并用role/label重找，不能原样复制。

### 6. 故障分类和验证，比“再问一个模型”更重要

webctl只对明确过大请求拆分，jev-browser-skill对执行异常保留“可能已生效”状态，ulka区分内容服务坏掉与选错字段；这些值得借鉴。反例包括webctl成功HTTP下逐题缺答未登记、ultrafast-mcp SELECT第二阶段异常默认选第一项。我们需要显式区分未判断、判断不适用、服务失败、动作未发、已发效果未知，不能用一个NO_MATCH/LOW_CONFIDENCE兜住。

jev-desktop要求独立verify；ultrafast-mcp可选断言能纠正false DONE和false BLOCKED；jev-browser-skill明确done_unverified。其价值是“模型结论≠页面结果”，不意味着每个子目标必须交主模型复核。我们的Dispatch可按SDK读回自行核验并继续，但不能把同模型多问一次当独立终态证据。

## 本项目值得优先实验的组合

| 顺序 | 借鉴机制 | 复用/修改作用点 | 可证伪的验证 |
| --- | --- | --- | --- |
| 1 | ulka共享元素表；system1观察/动作分离 | 现有PageActionIndex与JEV请求投影；SDK只补通用事实 | 可执行集合保持，状态/对象证据不丢，token减少；遮挡存在时不误点 |
| 2 | jev-desktop关联备值；arc-cua局部任务契约 | TaskMaterial与agent-core候选生成 | 同名不同对象、不同字段同值、用户途中改值不串填；无需每字段回PLAN |
| 3 | surf-cli逻辑去重；ultrafast-mcp误剪教训；webctl预算构造 | 现有分段/对象/恢复路径 | 动态portal、新增尾部目标、超预算后正确候选仍可找回，逐题缺答不算否定 |
| 4 | arc-cua/system1的稳定等待与观察合并 | SDK泛化执行读回及控制器调度 | 异步页面少做重复JEV请求，目标过期仍拒绝；成功任务总耗时下降 |

这些是机制实验排序，不是本轮实施计划或已证明收益。先不加入新缓存服务、额外全页排序Agent、业务词表与逐动作强制LLM。Gate仍是独立执行边界；Agent模式提示词和ReAct基线保持原状。

自校（checking-solutions）：推荐的作用点对准候选/证据构造及观察往返，没有把SDK变成业务推理层；没有将作者限额/阈值当规则；没有把模仿项目当架构验收。尚未闭合的是自动语义绑定、遗漏恢复、中文判断及真实业务端到端收益，均需后续实验。

## 官方边界：用来审视项目，不代替项目验证

- JEV的state目前只支持文本/JSON；图像、音频不能直接作为其视觉输入。桌面项目若使用截图，需查明是谁做OCR或视觉理解。[State](https://docs.typesafe.ai/concepts/state)
- 一次请求的问题共享state、各自独立判断；可以推测性并行询问，但不能把同批另一个答案当成已知输入。[Fan-out](https://docs.typesafe.ai/patterns/fan-out)
- Choice是在所给选项之间选择；confidence概括概率分布形状。它不是候选覆盖证明，不能与最高选项概率混称。Noul是肯定概率，没有独立confidence字段。[Confidence](https://docs.typesafe.ai/confidence)、[Noul](https://docs.typesafe.ai/primitives/noul)
- 255是单Choice的选项上限，不是建议所有任务只保留某个更小固定数量。官方对同一分类问题建议提供完整选项，层级很大时再逐层选择。因此“减少无关state”不能偷换成“任意少给合法选项”。额外问题仍消耗token，不能把并行低延迟等同零成本。[Choice](https://docs.typesafe.ai/primitives/choice)
- 无关state、多层间接推理、数字计算、生成内容是已说明的薄弱处；输入和值生成应由其他机制承担，不能从“闭集选择很快”外推为完整规划能力。[Jev 1.13能力边界](https://docs.typesafe.ai/model-jaggedness/jev-1.13)

## 与本项目对照时使用的事实基线

本轮只读复核当前工作区：图谱定位后，`jev-fill-controller.ts`索引提示metadata_changed，因此以下以实际源码为准，不引用旧索引行号。

- `goalCandidates`（当前576行起）为当前目标的备值与给定可写控件生成组合，另受输入类型、当前值等条件约束；不是毫无限制的全页笛卡尔积，但仍会产生局部字段—值错配候选。
- `statusElements`（当前1059行起）仍按标签在goal文本中出现或当前值匹配等词面条件裁证据；此前真实trace已显示这会丢入口和收尾控件。
- `choiceEvidence`（当前519行起）采用最高选项概率0.8与差值0.2；provider confidence仅记录。对每个项目需要查清其实际用哪一种量，不能只比较都叫confidence的日志字段。
- 当前动作请求采用每段250候选及分段适用性判断（当前1105行起）；因此改进应复用或修正已有分段/对象机制，不能声称系统没有任何覆盖路径。
- `buildPageActionIndex`已提供scope、短别名、父子包含关系和nearestScope，可承载通用结构组织；本轮不建议另造检索服务。[现有动作索引](../../src/server/page-action-index.ts)

当前文件：[JEV控制器](../../src/server/jev-fill-controller.ts)。以上不是新增运行测试；真实失败证据见[低置信度调查](../validation/2026-09-24-typesafe-jev-confidence-root-cause.md)。架构约束沿用[JEV专用PLAN、独立Gate、自治Dispatch](../superpowers/specs/2026-09-23-jev-plan-gate-dispatch-optimization.md)，同时承认其状态题和候选构造仍需后续证据修正。Agent ReAct基线与SDK业务中立保持不变。

## 怎样判断开源机制值得迁移

| 对照问题 | 需要的证据 | 不能混淆的指标 |
| --- | --- | --- |
| JEV是否真正减少主模型执行 | 分开统计规划、备值、视觉感知、单步操作、修复的调用 | 主模型不点按钮，不等于主模型没有逐步参与 |
| 剪枝是否有效 | 原候选、保留候选、遗漏与补回；包含必要前置动作的可达性 | state更短、confidence更高，不等于正确候选保留 |
| 是否正确完成 | 页面或应用状态的独立核对 | 选中目标、点击成功、JEV说done不是同一件事 |
| 快从哪里来 | 感知、网络、决策、执行、等待、校验分别计时 | 本地单token、远端JEV响应、完整任务耗时不能直接横比 |
| 缓存是否可用 | 同目标/对象/值/页面前提是否成立，失败后能否重新观察 | 缓存命中不等于旧动作仍可执行 |
| 测试覆盖了什么 | 真模型还是mock，真实页面还是固定demo，是否跨任务/随机顺序 | 代码存在、测试通过、作者宣称提速均非我们环境实测 |

后续如进入实验，应复用既有真实失败trace和通用页面变形，而非新增报销词表或只重演作者demo。当前研究仅为选择实验对象，不构成实施已验证或推广结论。
