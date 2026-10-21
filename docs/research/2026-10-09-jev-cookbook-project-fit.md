# Jev Cookbook 对当前页面 Agent 的适配研究

日期：2026-10-09。范围：教程架构、实战配方、智能家居、浏览器应用、研究与 Agent 集成；对照官方文档及本项目当前实现。只形成研究结论与待验证建议，本轮没有修改产品代码、OpenSpec 合同/任务、阈值或启动模型测试。

## 结论

现有专用 PLAN → JEV Dispatch → SDK 闭环方向成立。下一步最有价值的是减少每道题隐含的推理工作：PLAN 提供正确的结果与备值；AgentCore 把已有材料、对象和页面事实组织成可以直接判断的局部命令；JEV 判断；SDK 执行并读回。不能用教程演示的流畅程度证明我们的 PLAN、候选覆盖和业务终点已经正确。

优先做 PLAN 缺口来源和 Dispatch 决策视图，随后验证同方向的条件扇出；大范围树搜索、长期记忆和模型级联不应同时引入。既有完成题与动作题分离、普通 Agent ReAct、独立 Gate、SDK 通用职责保持。

## 资料与证据分层

- 教程第 [3](https://datawhalechina.github.io/jev-cookbook/course/03/)、[4](https://datawhalechina.github.io/jev-cookbook/course/04/)、[5](https://datawhalechina.github.io/jev-cookbook/course/05/)、[6](https://datawhalechina.github.io/jev-cookbook/course/06/)、[7](https://datawhalechina.github.io/jev-cookbook/course/07/)、[8](https://datawhalechina.github.io/jev-cookbook/course/08/)、[9](https://datawhalechina.github.io/jev-cookbook/course/09/) 章；配套源码核对见[一手研究记录](2026-10-09-jev-cookbook-primary-patterns.md)，固定仓库 commit `902eac908998e7eabc0cf3e8f3722d5554e5be54`。
- 官方 [JEV 1.13 能力边界](https://docs.typesafe.ai/model-jaggedness/jev-1.13)最后审阅日期为 2026-10-02：直接问题、减少引用跳转、过滤无关状态、检验选项顺序、计算留给代码。这些是失效假设依据，并非本项目已验证的根因比例。
- 项目实际失败：[10 月 1 日报告](../validation/2026-10-01-jev-completion-chain/REPORT.md)完整 debug 矩阵 23/45；[10 月 9 日报告](../validation/2026-10-09-jev-unknown-dispatch/REPORT.md)6 次真实 PLAN 均虚构记录内容缺口，0 JEV 调用。后一批不能用于推断 JEV 本身的分类质量。
- 图谱工具本轮未暴露，源码通过文件读取核对。研究未执行教程中的 API 请求、模拟器或模型评测；任何收益均为待检验假设。

## 对当前代码的实质发现

### 1. PLAN：缺口必须有依据，输入也需要支持正确判断

`jev-fill-controller.ts:prepareOnce` 传入 task、temporalContext、previousMaterial、fields、nodes，不直接传 page.title/content。实际失败输入只有“创建一次记录。”、一个“创建一次”按钮及其动作，无名称、金额等必填字段证据。模型却提出需要这些内容的问题。

当前 `jev-plan-prompts.ts` 已有不编造内容、隐藏控件不是 gap 等指令；因此不能把修复简化成再加一句禁止。需要对照输入、任务结果表述和 gap 判定合同：区分“用户需求明确缺事实”“已观察到的必要数据缺失”“尚未展开、尚不知道页面下一步”。后者先让 Dispatch 获取页面证据，不提前制造用户问题；确实缺少用户要求的数据仍正常询问。

建议复用当前材料结构，先让 PLAN 接收与本目标相关的简短页面状态和入口能力；逐项评估哪些观察事实会改变 gap 判断，不传整页。输出保留稳定语义目标和约束，不生成固定点击路径。若现有 gap.detail 无法稳定记录缺口依据，再通过原 change 决定是否增加显式来源字段，不能边研究边扩 schema。

来源启发：[函数调用](https://docs.typesafe.ai/cookbooks/function_calling)明确区分闭集参数、未陈述可选参数及默认值；[SDE cascade](https://docs.typesafe.ai/cookbooks/sde_cascade)把候选内容与支持性核对分开。它们没有直接证明 PLAN 虚构 gap 的修复方式。我们的做法是迁移“先问信息是否真的被要求/支持”的原则，**不为通用表单偷偷补业务默认值**。

### 2. Dispatch：存储结构可以规范化，模型视图应减少关联查找

`describeGoalCandidate` 提供 intentId、valueRef、value、ownerContext 等；`nextMaterial` 另传 intents、progress、values、dependencies、page、coverage。候选已带部分值，因此不是完全没有语义；但字段含义、当前进度和备值角色仍散在不同表中。criteria 又通过 candidates.cN 间接指向动作。

建议只改现有请求构造：把与一个候选有关的字段含义、精确备值、当前读回、明确对象归属放在一起。短 cN 标识仍用于返回映射；内部 material/version/hash/句柄继续由宿主保留，不需要模型通过它们推断意义。与决策无关的追踪字段可只留 trace，但删除前须证明不会损失对象辨别或候选覆盖。

例如搜索式法人实体控件，候选应明确表达“把已备查询文本写入搜索框”；候选列表选项则表达“选择本次观察到的实体”。输入框值等于查询文本不能被描述成实体已经选定。动作效果描述必须来自既有 SDK affordance/协议或已验证绑定，未知效果保留未知，不能替 JEV 写出未经证实的业务结果。

这项修改的业务价值是降低拼接错误和输入噪声，而非追求最少 token。关联字段可以有适量重复；必须保留区分同名对象的最小证据。[官方 State](https://docs.typesafe.ai/concepts/state)与[结构化问题](https://docs.typesafe.ai/primitives/advanced)支持以有意义的字段组织材料；JSON 本身不自动提高准确度。当前客户端 criteria 类型是 string，第一轮不必为了对象型 criteria 改 provider 适配，可先在 state 中组织清晰候选。

### 3. 原子问题：保留方向分离，减少题内隐含条件

当前适用性题要求一次理解 goal、object、values、progress、constraints、页面证据以及是否能作为下一步；排序题另问最直接推进。语法上是 yes/no，不代表语义负担已经足够小。

应先由代码完成引用解析、版本一致性和精确值比较，让模型聚焦“该候选在当前局部目标下是否适用”；约束仍须提供，不能因为难判断而删除。所有已通过适用性的候选，排序只比较当前推进效果；不能同时问完成、风险授权或未来页面会有什么。

不建议把每个候选再增加六道必过审批题。先用已解析的证据和清楚的选项边界降低难度，再以失败数据决定是否真的需要拆题。`readback_matches_goal` 保持独立；none/拒绝的具体消费沿现有合同，不重引入 complete 与待填字段同一 Choice。

## 高阶技巧：采用边界

| 技巧 | 对本项目的判断 | 最小适配与限制 |
| --- | --- | --- |
| 条件扇出 / speculative fan-out | 值得在输入修正后验证 | 同一快照下，问操作及“假设采用该操作，应选哪个目标”；只消费实际分支。当前 B 已构造 operation/target 题但分两次发送，有直接对照点。不包含完成/Gate；不预执行页面副作用；新页面出现后重新观察 |
| 同类候选批量判断 | 已部分采用 | A 的 feasible_cN 已在同向请求内批量判断。优化应比较实际批大小、重复 state、延迟和未消费答案，不重复造一套并行层 |
| 渐进披露、层级候选检索 | 条件适配 | 候选过大或歧义时看区域摘要，再补具体证据；拒绝或未知可扩展范围。原分页和尾部入口必须保留。树结构可靠且规模实测有问题时再试小束宽；概率路径分数只是排序分数 |
| 支持性验证后局部重做（SDE） | 适合 PLAN 离线评测；在线需证明收益 | 先检查错误 gap、遗漏目标、错误备值；有证据才交 PLAN 修对应材料。不默认每个 PLAN 再加一个 JEV 审批节点，避免新增低置信阻塞 |
| 闭环反馈、局部记忆 | 已有机制，继续补质量 | 复用 goalDispatches、intentBindings、objectJournal、未决状态；记录已观察结果与未知，按实际证据失效。无需先建长期记忆数据库或重放整段动作脚本 |
| 复合评分 | 暂缓 | 当前主要问题不是缺一个加权分数。对象匹配、适用性和推进价值若混成任意权重，可能掩盖不适用动作；权重/维度须有独立依据 |
| 多次自一致性投票 | 仅作为离线波动诊断 | 不能反复问到高置信才执行；在线增加费用且相关错误可能一致。先修输入，再评估边界样本是否值得重问 |
| JevHarness / 离线编排 | 借鉴契约与评测方法 | 可离线打磨通用观察/决策协议；其节点默认仍读全部obs，相关性投影需由开发者设计。不能为每个业务表单生成固定路径并假装通用。适用能力进入 AgentCore，SDK 不承担业务判断 |

外部依据：[扇出](https://docs.typesafe.ai/patterns/fan-out)、[渐进披露式技能选择](https://docs.typesafe.ai/cookbooks/skill_suggestion)、[层级分类](https://docs.typesafe.ai/cookbooks/hierarchical_classification)、[SDE](https://docs.typesafe.ai/cookbooks/sde_cascade)、教程[研究边界](https://datawhalechina.github.io/jev-cookbook/course/08/)。这些模式是实验候选，教程的速度和准确率不作为本项目验收数值。

## 教程中不应照搬的部分

配套 Browser Use 的操作头包含 DONE/BLOCKED，且没有当前实现一样的置信度采纳门槛；函数调用 Notebook 有固定订单参数；智能家居是固定设备与房间的有限域，还包含 unknown 的默认处理。这些可运行演示省略了我们通用陌生页面必须面对的问题。源码逐项定位见一手研究记录。

可以吸收“操作条件头只消费相关答案”，不能据此合并完成题或放开低置信。智能家居里的复合命令并不证明 JEV 能生成自由文本；我们的自由备值仍由 PLAN 提供。教程提到的幂等 action_id 也不等于陌生 DOM 点击具有 exactly-once 保证；未知回执继续沿当前对账机制处理。

Pi 示例的演示命令与真实 tool hook 对中间概率的处理也不一致，不能当作 Gate 完整验收。Gate 只作为独立架构对照：教程第9章支持语义判断与执行权限分开，但它的具体硬规则不能移入我们的 SDK。已确认的 Gate On/Off 与用户授权路径不因这次研究改变。

## LOW_CONFIDENCE 的口径必须拆开

当前 `acceptedChoice` 使用选中项概率 ≥0.8、与第二项差 ≥0.2；providerConfidence 被记录但不是该函数的采纳门槛。`rank_applicable` 又使用单独的概率 ≥0.5 策略。因此现有 LOW_CONFIDENCE 不能一概解释成“官方 confidence 低”。

[官方 Confidence](https://docs.typesafe.ai/confidence)将 Choice confidence 定义为最高概率相对均匀分布的归一化量；二选一 p=0.8 对应 confidence=0.6。官方同时允许使用其他概率统计量，不意味着当前策略天然错误。后续按阶段记录拒绝究竟来自选中概率、间隔还是其他消费条件，再做风险—覆盖率分析；本轮保持数值门槛不变，不能为提升通过率直接换量尺。

还应分清：没有可执行候选、正确候选未召回、题意不清、多个动作都可行、状态已过期、真实材料缺口。它们不能都靠降低一个阈值解决。官方说明 JEV 主要训练语言为英文，因此中文语义也是待验证变量；若做中英对照，精确用户值/实体名保持原文，不默认翻译整页或新增逐步 LLM 翻译。

## 建议验证顺序与业务价值追踪

以下为原参数/恢复 change 的研究输入，不创建新里程碑、不改原任务勾选。

| 顺序 / 原任务 | 要改变的用户问题 | 作用点 | 独立判定与否决条件 |
| --- | --- | --- | --- |
| 先做：恢复2.2、参数2.5/3.1 | PLAN 无据追问导致 JEV 根本不能开始 | prepareOnce 输入、PLAN 合同与既有语义评测 | 纯动作不虚构字段；真实缺值仍问；已给但暂不可见值不丢。核对实际用户需求、页面可见证据与最终对象，不以 schema 合法为通过 |
| 接着：参数2.2/2.3/3.1 | 字段/对象/值多跳拼接，搜索、保存动作误判 | describeGoalCandidate、nextMaterial 请求构造 | 冻结同一实际 state，分别只改视图、只改题意、组合；同名对象、字段值交换、候选乱序、无关节点追加、尾部正确入口均保持正确可达 |
| 再做：参数3.1 | 每步串行调用开销 | 当前 B 条件头的请求组合与消费 | 同向分阶段基线对条件扇出；控制相同候选/观察，记录过期答案、无关头低置信、执行后需新观察。正确任务耗时/成本改善且错误不增加才采用 |
| 有规模证据再做 | 大页面读取成本与候选丢失 | 现有 scope、分页、projection | 先测正确候选召回，再测选择；扩范围能找到尾部入口。无依据硬截断或对象错归属即否决 |

评测沿已有 runner，不另建框架。分三层：①固定真实请求回放定位信息价值；②真实 PLAN/JEV + SDK 完整任务，核对应用状态/副作用；③模式回归与业务验收。冻结版本、模型、题目和阈值；同输入交错重复，保留全部失败，再用未参与修改的输入验收。

必须同时报告 PLAN 无据追问率、正确候选召回、已采纳动作错误率、自主完成率、未触发分支数，以及包含失败/修订的每正确任务费用和端到端耗时。改为“更多请求被采纳”不等于业务改善。JEV 自报完成或另一个模型打分都不能单独充当最终 oracle。[教程评测章](https://datawhalechina.github.io/jev-cookbook/course/06/)特别区分有效子集与全部计划任务的分母，正适合纠正我们历史上单测绿但真实链路失败的问题。

## 已质检的边界与版本

按 checking-solutions 的问题→依据→作用点→行为→证据链复核：没有宣称新方案有效，没有业务词黑名单，没有以高阶技巧替代 PLAN 修复，没有把教程纯判断投机变成页面写操作并发。探索仍停在研究阶段；未改设计合同或执行新验收。

当前 controller SHA-256 `49f37b7eb1679650a5f1dd0460b66e223fe8cd68f9440aeb8cbb5b129d0c23e2`；PLAN prompt `99b2bb0471cdf85abf13bb22f5696abc8f47b242520f4ef71e17e178821bede7`。代码事实对应本次本地读取，收益结论需后续实际实验。
