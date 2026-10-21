# Browser / Computer-use 决策研究：测量证据与反例

2026-10-10；来源为用户提供的 yibie/awesome-jev，目录提交 `39ac1159932847a116fcb4ff9bfdab863fc16466`。本轮只读代码和已发布结果，未执行外部程序或付费模型。所有数字均为作者公开结果，本轮对 WindTunnel CSV、research-eval QC JSON 做了离线复算；并非本项目测试。

## WindTunnel：工具接口值得研究，但不能单因素归因

公开发布两组相同49任务、各3次尝试。CSV含294行，离线按success与task_id复算：WebMCP 141/147尝试通过、49/49多数票任务通过；DOM ultrafast 76/147尝试通过、25/49多数票通过。[发布口径](https://github.com/nekuda-ai/WindTunnel/blob/5ca8644e23826ebb30108e7bad240b61043bfe67/results/2026-09-18-jev-mercury/PROVENANCE.md#L1-L15)、[294行CSV](https://github.com/nekuda-ai/WindTunnel/blob/5ca8644e23826ebb30108e7bad240b61043bfe67/results/2026-09-18-jev-mercury/results.csv)。

发布者明确说明：这是**两个不同harness的完整配置，不是只变接口的消融实验**。两边Jev选择动作，Mercury生成参数/字段值/最终回答；WebMCP较高成功率不能归为“纯JEV更智能”，更不能直接用于我们通用DOM的收益承诺。失败尝试仍计入时间和费用；未知usage留单列reserve。[原始记账和trace发布说明](https://github.com/nekuda-ai/WindTunnel/blob/5ca8644e23826ebb30108e7bad240b61043bfe67/results/2026-09-18-jev-mercury/PROVENANCE.md#L13-L40)。

所读共享决策实现：工具目录给出id、description、inputSchema，state含task、当前工具、observation、history；选择之后才调用参数生成器。重复检查结合所选工具、参数和观察/最近结果；minConfidence默认0，并非我们的阈值策略。该版本仍把finish/abstain混入动作，不能照搬。[state](https://github.com/nekuda-ai/WindTunnel/blob/5ca8644e23826ebb30108e7bad240b61043bfe67/experiments/jev/frozen/arms/decision-agent.mjs#L10-L37)、[工具选择→参数](https://github.com/nekuda-ai/WindTunnel/blob/5ca8644e23826ebb30108e7bad240b61043bfe67/experiments/jev/frozen/arms/decision-agent.mjs#L115-L178)。

发布的WebMCP wrapper还有empty-only readiness等待，max_wait_ms1000、25ms轮询；空工具目录先等待注册，不马上当成无候选。此机制是技术可用性等待，不是用规则替代语义决策。[真实测量wrapper](https://github.com/nekuda-ai/WindTunnel/blob/5ca8644e23826ebb30108e7bad240b61043bfe67/experiments/jev/webmcp/arm.mjs#L1-L33)。

DOM组71个失败按公开failure_category复算：blocked36、budget exhausted19、无有效field value8、业务/答案predicate失败6、非法TypeSafe响应1、文本模型拒绝1。WebMCP仍有abstain2、stall2、答案predicate失败2。它们也没有完全消除拒绝/停滞。

**适配推论**：优先验证给JEV的任务/选项是否是可直接判断的语义单位，保留结构关系与当前结果；避免多层抽象工具决策再反推业务状态。已有WebMCP的站点可另作适配路线；不要为了复刻49/49把业务API/私有标签规则写进通用SDK。我们当前要求先选工具再组参数可保持，工具题意与独立结果核验的先后需在实验中单独比较。

## jkudish/jev-browser：有独立watcher，仍可能直接DONE或跳到第二候选

这与历史Ying-Kai-Liao/jev-browser不是同一仓库。state仅task、URL/title、页面摘录、交互元素描述、裁剪标志与history。每步action Choice加goal_done/stuck Noul；select另问option。[问题目录](https://github.com/jkudish/jev-browser/blob/d8f1ce0c6d09a8cbe43110ecbe884ecb842083ec/src/questions.ts#L1-L45)、[state与消费](https://github.com/jkudish/jev-browser/blob/d8f1ce0c6d09a8cbe43110ecbe884ecb842083ec/src/navigate.ts#L794-L855)。

值得保留：记录原提议和实际动作、完整分布、历史outcome，空可操作元素时仍有页面结果判断。不能照搬：action=done直接成功，不要求goal_done通过；goal_done>0.85也可先停止。连续同动作且上次typed/no_change时，从概率分布挑替代项；这不是重新获得新证据后的语义判断。[停止与替代分支](https://github.com/jkudish/jev-browser/blob/d8f1ce0c6d09a8cbe43110ecbe884ecb842083ec/src/navigate.ts#L825-L855)。

源码注明不因低动作置信直接覆盖，因为相近元素可能都是合法选项。这是合理的诊断视角，却没有证明任意第二候选可安全执行。本项目跨对象填单尤其不能按次高概率自动操作。所读文件/README有用例与测试，没有提供同任务集的独立真值问法对照收益。

## jev-research-eval：自动ok明显高估导航成功

独立于模型自报的作者QC非常有用：公开11例，自动ok7例，人工QC完整pass4、partial1、fail3、预期失败3。典型例子是搜索结果页面含论文关键词，却尚未进入目标论文页；不能算完成。数字来自本轮读取公开JSON逐例复算。[QC JSON](https://github.com/jgridifier/jev-research-eval/blob/6a4e9bbd9454cc96300ee3724ac613bc52d21351/fixtures/qc_rescored.json)。

作者方法明确区分agent done/URL子串与独立页面落点QC；需要保留每步history而非仅尾部。固定上游ultrafast版本，原始失败与预期失败分开；这是测试口径的修正，没有修复模型本身。[方法](https://github.com/jgridifier/jev-research-eval/blob/6a4e9bbd9454cc96300ee3724ac613bc52d21351/docs/METHODOLOGY.md#L1-L60)。

**适配推论**：本项目必须区分JEV请求成功、路由符合预期、首动作完成、对象最终正确四层；当前9/30路由和0/12两轮证据不应称完整业务成功率，允许合法observe中间步的全循环还需要独立验证。

## SystemOneHarness：有限环境把难题转成易题，但demo不等于通用页面

环境声明动作及参数候选、终态；encoder提供goal/observation/有限history，模型只选环境供应的值。设计明确少间接推理、计算由代码做、过滤无关state。[设计](https://github.com/HarnessRouter/SystemOneHarness/blob/ab8e8f08b4a6268c0633a474423d556599ee06a4/docs/design.md#L83-L120)。

公开bench文件15条均completed，但只有ship_cheapest、ship_fastest_gift、cancel_fraud三个声明式订单场景各5次。它是边界清晰的有限环境基线，不能拿15/15作为真实跨站表单泛化正确率。[原始bench](https://github.com/HarnessRouter/SystemOneHarness/blob/ab8e8f08b4a6268c0633a474423d556599ee06a4/docs/reports/bench-2026-09-19.json)。其action与goal混批、业务动作风险分类与本项目已有边界不同，研究时不等于采用。

## 官方能力约束与本地反证

官方[1.13已知问题](https://docs.typesafe.ai/model-jaggedness/jev-1.13)列出字面理解、间接多跳、无关上下文、条件矛盾及选项顺序影响。用明确命题，减少推理跳数，打乱选项做对照，符合其建议；这不能证明具体改写会有效。

[Choice](https://docs.typesafe.ai/primitives/choice)说明confidence来自概率分布的集中程度，不能把它与chosen probability互换；多个合法候选会分摊分布。[State](https://docs.typesafe.ai/concepts/state)说明Jev原生主要英语训练，CJK准确性较弱；不应将此直接推断成博查/阿里云同样语言特性，需各自验证并保留原始业务值。

本地[结果可观察性调查](../validation/2026-10-10-jev-result-observables/REPORT.md)已经证明：只删state、改句式、加对象绑定，未修好明确完成正例；双题改单正向会把历史12条未知误判成未完成。因此本轮建议不能再次包装为“加history/删字段/去反向题就能解决”。现有localToolPurposes已含verify、现有state已含当前值/selectedOption/recentResult，问题应从终点是否可直接读懂、核验是否被实际调用及目标归属来定位。

## 固定提交

- [nekuda-ai/WindTunnel](https://github.com/nekuda-ai/WindTunnel/tree/5ca8644e23826ebb30108e7bad240b61043bfe67)：`5ca8644e23826ebb30108e7bad240b61043bfe67`
- [jkudish/jev-browser](https://github.com/jkudish/jev-browser/tree/d8f1ce0c6d09a8cbe43110ecbe884ecb842083ec)：`d8f1ce0c6d09a8cbe43110ecbe884ecb842083ec`
- [jgridifier/jev-research-eval](https://github.com/jgridifier/jev-research-eval/tree/6a4e9bbd9454cc96300ee3724ac613bc52d21351)：`6a4e9bbd9454cc96300ee3724ac613bc52d21351`
- [HarnessRouter/SystemOneHarness](https://github.com/HarnessRouter/SystemOneHarness/tree/ab8e8f08b4a6268c0633a474423d556599ee06a4)：`ab8e8f08b4a6268c0633a474423d556599ee06a4`
