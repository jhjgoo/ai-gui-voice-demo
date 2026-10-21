# JEV页面取证、动作题意与PLAN兼容验证

日期：2026-09-29。参数change仍7/9、对象5/8、恢复0/10；完整矩阵、真实业务R6和推广未通过。本报告区分已实施修复、未采用实验、真实模型/SDK的合成任务与未验证项。没有修改默认模型/thinking、SDK、Gate、普通Agent提示词或数值采纳门槛；没有重启服务、提交或部署。

## 已实施及业务价值

1. **page_evidence不再阻断取证动作。** `readyTaskGoals`本已允许这类goal，controller却再次排除了它们。现在已有备值和现场控件时可执行并读回；只在关联goal实际完成后本次调度视其取证已满足，不持久化为已解决，以免patch后沿用旧结论。无候选、A/B拒选和对象暂时missing/ambiguous时临时让出给独立ready目标，依赖目标不能越过。真实缺值仍询问用户，plan/generated_value仍走原材料恢复。减少“页面尚未取证→禁止取证→永远无法推进”的自锁。
2. **A动作题区分直接应用备值与仅聚焦/展开。** 只补共同题意，候选集合、拒选、问题独立性和整套采纳逻辑保持。固定请求有局部改善，但新搜索输入仍会低置信，不宣称已解决JEV稳定性。
3. **点击入口不再伪装成写入备值。** 非option且无expectedValue的click在动作描述中省略value；目标values/valueRef、输入/实际选项值与内部执行合同保持。12个固定请求各3轮由33/36至36/36，未新增误采纳。完整搜索任务4/6，仍有PLAN缩写实体及终点低置信；尚非稳定性验收。
4. **已有thinking配置能够调用PLAN。** UI原本支持thinking，但initial/repair/patch强制named tool，实际返回400。现在沿runOptions.thinking传给JEV controller：开启用auto，关闭仍named；同规则覆盖共享benchmark和正式PLAN评测runner。auto仍要求恰好一个正确工具、引用/schema合法及原修复/陈旧保护。普通Agent绑定不改、不自动开启thinking。实际错误与[官方说明](https://api-docs.deepseek.com/api/create-chat-completion/)一致，参见[原始错误](raw/thinking-error.json)。这是兼容修复，不是模型准确率提升承诺。

源版本见[source-manifest.json](source-manifest.json)、[相对上一报告的变化](source-isolation.json)、[本轮差异](turn.diff)。产品变化仅controller与AgentCore的JEV构造参数；另修改两个现有评测脚本和现有测试。生产PLAN提示词和材料schema未采用本轮候选。

## 回归与独立审查

- 最终`npm test`：1066通过、5跳过；构建通过。后续正式PLAN runner仅修正同一tool_choice并实际调用initial/patch验证。
- `jev-observation.spec.ts`与`jev-mode.spec.ts`：40通过。page-gap/global-page-gap从受控材料、受控JEV到真实SDK输入、实际实体ID选择、完成均验证；不冒充真实PLAN/JEV成功。
- 缺陷先有失败证据：page gap、独立目标、missing owner、thinking+named。测试编写阶段的失败尝试亦保留，不只保存最后绿灯。
- [独立review](raw/review/README.md)发现的独立目标饥饿、对象重绑定早返回、正式评测runner漏修均已修复。thinking的非法工具、取消、陈旧patch共12项独立受控检查有脚本/原始stdout。较早16项gap检查原heredoc输出未落盘，重建脚本与当时执行说明已明确区分，未伪造原始日志。

## 参数与提示词实验

所有尝试、输入/输出、usage、时延在[raw](raw)；派生统计见[experiment-summary.json](experiment-summary.json)。数值是特定checker/固定请求结果，不能统称语义正确率。

| 对照 | 基线 | 候选 | 决定 |
|---|---:|---:|---|
| gap工具说明，8输入×3 | checker无失败19/24 | 21/24 | 不采用；纯动作仍虚构缺口 |
| gap依据段落，8输入×3 | checker无失败19/24 | 21/24 | 不采用；引用、名称/终点仍错 |
| 重组PLAN公共提示词，8输入×3 | checker无失败18/24 | 22/24 | 不采用；独立review另发现虚构城市字段及建议新建实体 |
| 上述候选扩至原24输入×3 | 结构71/72 | 69/72 | 不采用；不得把未人工判定的语义pending计为通过 |
| 动作增加expectedEffect字段，7输入×3 | 正确支持12/21 | 12/21 | 不采用；无提升，且推断的展开效果不等于观测事实 |
| A题意明确最直接推进，7输入×3 | 正确支持13/21 | 21/21 | 接入局部候选；仍需完整矩阵 |
| 上述题意邻例，7输入×3 | 20/21 | 20/21 | 无新增误采纳；同一查询后重展开输入仍p=.79弃权 |
| 非取值click不附value，12输入×3 | 33/36 | 36/36 | 接入局部修正；真实搜索4/6 |
| field_state完成题职责澄清，5输入×3 | 9/15 | 9/15 | 不采用；不能靠声称机械检查通过替代缺少的语义证据 |

固定搜索fixture只有oninput加载候选；初始click仅聚焦，未证明会推进搜索，因此该组preferred/progress oracle为input。不能将此例描述成“两个已证明有效的下一步”，也不能推广成所有combobox都必须先输入。只读、必要菜单、选项click分别作为邻例；候选和阈值均未删除/降低。

## PLAN配置诊断

- Flash+thinking+named：24/24为HTTP400技术失败，不能记作语义错误率；一次独立错误探针保存原文。
- Flash+thinking+auto：首轮8输入8条checker无失败；后续24条仅21条无失败，纯动作3次仍生造gap。非thinking+auto为23/24结构有效、20/24 checker无失败；同一时段非thinking+named为24/24结构有效、19/24 checker无失败。
- thinking+auto这24次PLAN中位耗时约4.08秒，非thinking+auto约1.71秒；输出token分别24975/9481。没有可靠费用单价及完整正确任务配对，不宣称降本或提速。
- 既有Pro+thinking配置单轮8输入结构/已有checker通过，但仅探针且耗时明显增加；完整语义/重复性未验收，没有修改默认模型。
- checker漏洞：候选合法数值200曾因source不是严格`agent-estimate`而报valueBounds；这不是越界金额。独立审查见[PLAN语义表](raw/review/plan-semantic.md)。反过来，checker未覆盖的凭空城市、新建暗示也必须计入问题，不能拿结构比例代替语义质量。

## 自然语言→真实模型→真实SDK

均为合成场景、实际DeepSeek PLAN和Typesafe jev-1.13.0、A模式/Gate Off。完整成功必须页面oracle与会话终点都正确，已填对但停住仍记失败。完整记录及每次ID见[runtime-summary.json](runtime-summary.json)。

| 本轮运行 | 完整成功 | 限制/失败 |
|---|---:|---|
| gap调度修复后、旧动作题意，Flash非thinking搜索 | 1/6 | 多次动作弃权；一次页面已选实体但完成判断失败 |
| direct题意，Flash非thinking搜索 | 3/6 | 1次PLAN虚构缺口/约束；1次已选实体但完成p=.61；1次初始动作仍低置信 |
| direct题意，Flash非thinking菜单 | 6/6 | 每个变体3次，局部通过 |
| direct题意，Flash非thinking双对象 | 2/3 | 失败那次两对象oracle正确但完成判断未通过 |
| 兼容修复后Flash thinking搜索 | 3/6 | 3次动作低置信；协议已不再400 |
| Flash thinking真实gap回答/patch | 1/3 | 1次PLAN漏金额目标且错误ready；1次实际金额66正确但完成判断停住 |
| Pro thinking搜索单轮两变体 | 1/2 | 只做配置探针，未达到重复次数 |
| Pro thinking补值单轮 | 0/1 | 未通过，不继续扩大该配置实验 |

上述不是同一PLAN固定输出的严格配对；自然语言规划存在随机差异，不能把1/6→3/6直接解释成题意带来的因果收益。所有失败保留。

## 当前根因与后续边界

- **PLAN语义仍是根部缺口。** 会从完整名称推导未要求的分类/字段、为纯动作创造前置缺口、遗漏用户明确待补充的金额目标。`coverage`也由同一PLAN生成，结构验证无法发现语义遗漏。thinking补值第2次金额为空却ready，独立页面oracle明确拒绝；必须保留为假完成反例。
- **Dispatch仍有输入事实和题型问题。** 原输入给同控件click与input都挂待填value，混淆了目标内容与动作实际写值；本轮已核对并修正非取值click投影，没有删除候选。A的两道多选一题还会概率竞争，已提出是否扩大范围验证逐候选二分类；现设计冻结整套采纳逻辑，因此尚未改题型/消费者。
- **完成验证仍可能重复判断未被表达清楚的约束。** 本轮改变完成题措辞无效，不能将它包装成修复或直接跳过检查。
- **完整测试仍缺类。** 原[十二类差集](../2026-09-29-jev-matrix-audit/COVERAGE.md)有效；没有新留出全部验收、三臂全矩阵、Bocha等价性、真实Langfuse全分支对账及业务R6。暂不推广、不关闭3.1/3.2。

回退范围：当前本轮差异可分别撤回directProgress题意、click-value投影、page-evidence调度、thinking兼容；保留上一轮已证明必要的可编辑搜索/实体读回修复。回退前按turn.diff和文件hash隔离本轮，不reset整个dirty工作区。

## 最后一次真实搜索复验

click-value-search：基础3/3、延迟1/3，合计4/6；成功均1次PLAN、无recover/verify/fallback。失败保留：延迟第1轮页面实体已正确选择但完成题低置信；第2轮PLAN将完整名称缩成搜索词，精确选项无法绑定，停MISSING_SURFACE。全部首步已输入，不能把后续失败归为同一首步竞争。修复有局部收益；8输入/24输入的PLAN候选仍未采用。新任务必须保留完整名称作为最终期望值，搜索词不能冒充选择结果。

click-value投影修复有红测、265项controller绿测，最终全量1066通过/5跳过及build通过。源码、SDK与报告hash在本目录清单；尚无重启/上线声明。

最终审查补证：[click-value窄审](raw/review/click-value.md)的10项受控邻例通过；36对请求仅value省略因素不同。固定36例包含6次正确拒选，不全是执行成功。40项相关浏览器回归再次通过，原始最终日志为raw/unit-final.log、build-final.log、browser-final.log。

文档验证：OpenSpec严格校验16项通过；迁移审计通过（77份历史计划/spec、4份背景、135份保留参考、640个有效本地链接）。这些结果只说明文档一致性，不证明业务通过。
