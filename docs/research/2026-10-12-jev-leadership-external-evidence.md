# JEV 填单汇报：开源实践与官方能力边界复核

核对日期：2026-10-12。用途：为当前填单 JEV 模式的管理层讨论提供外部证据，不作为本项目产品验收。方法：经 agent-reach 的 GitHub／gh 只读路径重新读取七个仓库 HEAD 的原始源码、作者结果及最近一页公开 issues；读取 TypeSafe 官方文档。没有安装或执行外部项目，没有调用模型。原始临时副本保存在 `/tmp/jev-leadership-recheck/`；持久引用全部固定到提交。七库 HEAD 均与 10 月 10 日研究时相同。

## 1. 可以向领导明确说的结论

**类似问题在其他项目中也真实出现，并非只有我们遇到；也没有看到一个可直接复制、已证明适用于通用复杂填单的成熟方案。** 重复输入、完成识别失败、对象上下文缺失、预算耗尽和错误宣布完成，都有公开的一手记录。各项目主要通过缩小任务、提供更准确的观察、调用方预备内容、独立验证、或更强的站点工具接口改善表现。以下逐项标注证据强度，不能把“存在防护代码”说成“已经解决问题”。

## 2. 七个代表项目到底如何使用 JEV

| 项目 | JEV 实际负责什么 | 其他组件承担的工作 | 与我们相似的问题、证据与适配边界 |
| --- | --- | --- | --- |
| **browser-use/jev-ultrafast** | 同一请求并行选择 operation 和各操作类型兼容的 target，只消费被选操作对应的 target | DOM 提供可执行候选；TYPE_TEXT 仍调用小 LLM 生成文本 | 作者明确 DONE 需要独立结果验证。性能主要是单一航班任务 3 次重复；不是通用可靠性测试。公开 issue 报告同名字段缺元素身份和表单上下文，源码确实只给文字模型 label/role/value，缺目标对象信息。问题讨论不是已完成修复或大规模失效率证据。[请求与候选](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L48-L148)、[文字生成](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L151-L193)、[限制](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/README.md#L118-L138)、[issue 198](https://github.com/browser-use/jev-ultrafast/issues/198) |
| **Ying-Kai-Liao/jev-browser** | 上层给局部 goal 和 values；JEV 选动作、目标、已有值，并判断状态；大页面先选元素组再选组内目标 | 调用方拆任务、预备值；宿主处理完成冲突、重复和回退 | **最直接的相似实测**：add todo 重复输入；change 将已填内容误报 removed；缺行上下文。修正前后配对和变化描述后，作者该例 5/5 不再重复输入。作者还记录正确和错误完成概率重叠，单阈值分不开。它某些规则把“为避免越界而停止”写成 done，不适合本项目照搬。[请求](https://github.com/Ying-Kai-Liao/jev-browser/blob/84745e9059916ddf177e6abbe624d1659071e717/src/session.mjs#L276-L315)、[实际迭代记录](https://github.com/Ying-Kai-Liao/jev-browser/blob/84745e9059916ddf177e6abbe624d1659071e717/NOTES.md#L138-L178) |
| **yikangy873-gif/jev-desktop** | 从调用方允许的操作、目标和 prepared text slots 中选择 | 调用方预备文本与独立 verify；宿主先 verify，再问 JEV；已等于目标值的精确绑定字段不再生成 fill 候选 | 源码能够防止一部分已完成重填，JEV 的 DONE 不能覆盖 verify 失败。作者保留超时、慢样本、不确定点击后重新观察而不重放的记录。但没有公开“复杂通用表单稳定完成”的统计；真实集成只是受约束单样本，且耗时排除规划/启动。[候选](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L63-L104)、[完成核对](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L329-L379)、[真实测试边界](https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/README.md#L65-L88) |
| **chy4pro/jev-for-chrome** | ultrafast 风格 operation/target，另加 goal_done、stuck 问题 | 扩展维护历史、重试、预算；DONE 与 goal_done 冲突时复核 | **作者公开轨迹出现错误完成**：目标论文没打开，打开了别的论文，DONE confidence 87%、goal_done 51%。说明再加一个完成题不等于获得独立事实真值。普通低置信动作仍可执行，不可把它较少中断解释为更准确。[问题构造](https://github.com/chy4pro/jev-for-chrome/blob/d5c24de556ade0f0a9c7a4c6ebb9dab305e4209e/src/shared/action-space.ts#L119-L188)、[终态处理](https://github.com/chy4pro/jev-for-chrome/blob/d5c24de556ade0f0a9c7a4c6ebb9dab305e4209e/src/background/agent.ts#L446-L525)、[错误论文轨迹](https://github.com/chy4pro/jev-for-chrome/blob/d5c24de556ade0f0a9c7a4c6ebb9dab305e4209e/docs/e2e-suite-2026-09-19.md#L141-L152) |
| **nekuda-ai/WindTunnel** | JEV 选工具／动作 | Mercury 生成参数、字段值、最终回答；WebMCP 提供语义明确的应用工具，DOM 组则用页面候选 | 同一 49 任务各 3 次，DOM **76/147** 尝试通过，WebMCP **141/147**；是不同完整 harness，不能单独归因为工具接口。DOM 失败含 blocked 36、预算 19、无有效字段值 8；WebMCP 仍有 abstain 2、stall 2、答案失败 2。说明语义接口值得研究，也说明仍依赖 LLM 和验证。[版本与口径](https://github.com/nekuda-ai/WindTunnel/blob/5ca8644e23826ebb30108e7bad240b61043bfe67/results/2026-09-18-jev-mercury/PROVENANCE.md#L1-L19)、[原始 CSV](https://github.com/nekuda-ai/WindTunnel/blob/5ca8644e23826ebb30108e7bad240b61043bfe67/results/2026-09-18-jev-mercury/results.csv)、[选择后生成参数](https://github.com/nekuda-ai/WindTunnel/blob/5ca8644e23826ebb30108e7bad240b61043bfe67/experiments/jev/frozen/arms/decision-agent.mjs#L115-L178) |
| **jgridifier/jev-research-eval** | 基于 ultrafast 做真实网站导航评估 | 作者用独立页面落点 QC 重评分 | **验收方式本身会高估成功**：11 例自动 ok 7；人工 QC 完整通过 4、部分完成 1、失败 3、预期失败 3。搜索到了关键词但没进入论文页，自动成功被改成部分完成。与我们“值已写入但循环没结束／只看总通过数掩盖细项错误”属于相似的验收风险，不是相同故障根因。[逐例 QC](https://github.com/jgridifier/jev-research-eval/blob/6a4e9bbd9454cc96300ee3724ac613bc52d21351/fixtures/qc_rescored.json)、[方法](https://github.com/jgridifier/jev-research-eval/blob/6a4e9bbd9454cc96300ee3724ac613bc52d21351/docs/METHODOLOGY.md) |
| **rohit9mehta/dwim** | 自然语言到一个 Mac 菜单项；各候选独立 Noul 评分 | 宿主提供完整菜单路径，低置信展示选项让用户选 | 最窄的适配例：没有长任务规划和完整填单闭环。作者源码注释称 72 intent 中，较宽门槛自动处理 65、误选 3；较严门槛加领先差距自动处理 47、误选 0。未发现这 72 条完整原始数据，不能当已独立复验结果；它展示的是覆盖率与误选的取舍。[问题](https://github.com/rohit9mehta/dwim/blob/503bae83073c0ba227e5fb61e24b4be034778b22/app/main.swift#L66-L122)、[作者数字与默认值](https://github.com/rohit9mehta/dwim/blob/503bae83073c0ba227e5fb61e24b4be034778b22/app/main.swift#L167-L172) |

### 作者数字不能直接用作我们的目标正确率

Ying 的 **40/42 correct** 包括预期失败能正确拒绝，也允许 `likely_done` 状态；不是 40 个任务都由 JEV 完整自主完成。WindTunnel 的 **49/49** 是每任务三次尝试的多数票任务口径，对应尝试通过 **141/147**，不是 147 次全过。ultrafast 的 **3/3** 是一个航班任务重复，不是三类业务。以上每个数字必须连同分母、oracle 和统计边界一起说。[Ying 口径](https://github.com/Ying-Kai-Liao/jev-browser/blob/84745e9059916ddf177e6abbe624d1659071e717/RESULTS.md#L3-L15)、[WindTunnel 口径](https://github.com/nekuda-ai/WindTunnel/blob/5ca8644e23826ebb30108e7bad240b61043bfe67/results/2026-09-18-jev-mercury/PROVENANCE.md#L3-L10)

## 3. 官方说明对“模型还是架构”的判断有什么约束

官方说明 JEV 擅长的是：在明确 state 上回答原子问题，返回 Choice、Score、Noul。内容生成仍需生成模型；不应把多步推理藏在一道题里。**同一请求的多个问题被独立并行评估**，所以“多题放在一次请求”本身不是问题，也不能将本项目某个条件错误直接归因为题目互相串扰。[Introduction](https://docs.typesafe.ai/introduction)

官方 1.13 已知边界包括：字面理解、间接多跳问题、无关信息过多、选项顺序敏感、精确数字/日期运算和文字生成。对应集成责任是把对象、目标条件和相关观察讲清，机械计算留给代码。这些说明支持缩小判断范围，但**不承诺简单问法一定正确**。[Jev 1.13 jaggedness，页面标注 2026-10-02 复核](https://docs.typesafe.ai/model-jaggedness/jev-1.13)

`confidence` 是返回概率分布的统计量，不是独立检验的正确证明。Choice 当前公开公式为 `(p_max - 1/n) / (1 - 1/n)`；Noul 直接返回“是”的概率，不另带 confidence。门槛须按本领域数据校准。降低门槛可以让更多动作执行，却不等于判断更准；高置信错误也不能被门槛解决。官方现在已公布计算公式，不应继续引用历史笔记里的“公式未公开”。[Confidence](https://docs.typesafe.ai/confidence)

## 4. 对本项目的判断：先拆责任，避免二选一归因

以下是研究推论，须结合本项目报告中的真实调用与页面状态证据判断：

1. **SDK 已观察到结果，而发给 JEV 的局部 state 丢掉结果，是架构／输入链路问题。** 模型无法正确判断根本没得到的结构，先修投影和作用域，而不是换阈值。
2. **信息完整但必须跨对象、跨时间拼接，再自行推断是否满足任务，是任务建模与模型能力的交界。** Ying 的配对观察改善、WindTunnel 的语义接口差异都提供研究方向，但不是通用收益保证。
3. **明确、足够、同义稳定的原子输入仍反复判断错，才更接近模型适配上限。** 需在独立未见样本检验，区分低置信拒答、高置信误判、错对象和错完成；不能用同批失败样本调好后的成绩证明泛化。
4. **把所有非机械决策都连续交给 JEV，会放大单步误差和额外调用开销。** 这是当前架构需要实证回答的风险，而非已证明设计必错。应比较完整正确任务的总耗时、总费用、接管次数及副作用；不能只比较单次模型速度。
5. **外部最有力的共同经验是“让判断更直接，并保留独立结果证据”。** 它支持 JEV 作为有限局部任务的快速决策器；尚不能支持“JEV 应当独立覆盖任意自然语言填单、动态界面、新对象关系和整体结束判断”。

建议汇报措辞：**“目前有明确的输入链路缺陷，也有清晰输入下仍未解决的判断稳定性问题。我们还不能把失败全部归于模型；同样没有证据证明只修架构就能达到通用填单要求。需要用有边界的局部闭环和原生 Agent 对照，决定 JEV 的适用范围。”**

## 5. 本轮核对范围和未覆盖事项

- 七仓库源码均从 GitHub HEAD 重新读取，固定 SHA 见上文链接；GitHub issues 只检索了每库最近一页（含 PR 过滤后条目），不是全量 issue 审计。引用 issue 是报告者的一手观察／代码诊断，并未独立复现其线上故障。
- WindTunnel CSV 本轮重新复算：294 行，两组各 147；通过数 76、141及失败分类与上表相符。research-eval QC JSON 本轮重新复算：11 例、自动 ok 7、QC 分布 4/1/3/3。
- 没有读到通用企业报销填单、多行同名字段、途中补充修改与持久化保存全覆盖的外部成熟验收。未读到不等于不存在，更不等于其他项目没有问题。
- 外部文档没有证明我们的具体失败都属于同一根因。任何迁移方案仍需本项目独立 oracle 和完整链路对照，SDK 保持通用观察与机械执行，业务理解留在 AgentCore。
