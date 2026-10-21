# JEV Cookbook 高阶模式一手材料核对

研究日期：2026-10-09。只读源码与文档；未执行教程、设备动作、浏览器任务或付费模型请求。本文是研究材料，不是实施任务、验收结果或对当前项目源码的完整审计。

## 来源与版本

- 教程导读：[架构](https://datawhalechina.github.io/jev-cookbook/course/03/)、[实战指南](https://datawhalechina.github.io/jev-cookbook/course/04/)、[智能家居](https://datawhalechina.github.io/jev-cookbook/course/05/)、[实战应用](https://datawhalechina.github.io/jev-cookbook/course/07/)、[研究](https://datawhalechina.github.io/jev-cookbook/course/08/)、[Agent 集成](https://datawhalechina.github.io/jev-cookbook/course/09/)。导读是解释入口，以下行为以源码为准。
- 教程仓库固定为 [`902eac908998e7eabc0cf3e8f3722d5554e5be54`](https://github.com/datawhalechina/jev-cookbook/tree/902eac908998e7eabc0cf3e8f3722d5554e5be54)。读取第3章Notebook，第4章函数调用/层级分类Notebook，第5章Notebook/HTML应用，第7章browser-use核心代码/报告，第8章Harness分析，第9章Pi扩展。
- JevHarness 上游固定为 [`34d5c9602f6f73792e2c625cc31dd9ed7b4f39b5`](https://github.com/TianyuCodings/JevHarness/tree/34d5c9602f6f73792e2c625cc31dd9ed7b4f39b5)，核对 `auto_jev/runtime.py`、`spec.py`、`observations.py` 和 `docs/task-authoring.md`，没有复现作者实验。
- 官方对照：[fan-out](https://docs.typesafe.ai/patterns/fan-out)、[函数调用](https://docs.typesafe.ai/cookbooks/function_calling)、[层级分类](https://docs.typesafe.ai/cookbooks/hierarchical_classification)。官方在线文档不等同于教程冻结源码，接口以官方为准。

## 1. 最值得吸收：有条件的问题与回答消费

**源码事实。** 教程 browser-use 的 [`model.py:48–147`](https://github.com/datawhalechina/jev-cookbook/blob/902eac908998e7eabc0cf3e8f3722d5554e5be54/main/07_实战应用/app/browser-use/jev_ultrafast/model.py#L48) 将当前可执行动作分为 CLICK、TYPE_TEXT、SELECT，各类仅含自己支持的目标。`choose` 同时发送操作题及各类目标题，目标题明确假设该操作成立。返回后只校验、消费被选操作的目标头，其他头不会执行动作，也不参与本次返回的目标置信度。`action_space` 将同一个真实元素压为一个展示索引，并保留 current value / checked / selected / expanded 等事实。

**官方对照。** fan-out 是提前问多个可能需要的问题，代码按已选分支丢弃不适用答案；并不是提前执行所有分支，也不是让同一题同时完成不同语义任务。官方允许问题批量化，不承诺任意输入规模都等时延。

**对我们的推断。** 应借鉴条件题意与适用性掩蔽：候选动作必须与目标、值、对象归属直接对应，未采用分支的低分不应拖垮已采用动作。按用户既定边界，完成核对继续独立；当前阶段不因教程一批请求就把完成题和动作题合并。可先优化每类题的证据和选项，再用对照判断是否值得批量化同类独立问题。

## 2. browser-use 不是“已有子目标规划器”的证明

**源码事实。** [`agent.py:17`](https://github.com/datawhalechina/jev-cookbook/blob/902eac908998e7eabc0cf3e8f3722d5554e5be54/main/07_实战应用/app/browser-use/jev_ultrafast/agent.py#L17) 仅 `plan = [task]`，把整段目标当一项；`model.py` 操作选项含 DONE/BLOCKED。模型仅返回元素索引；输入文字由 [`field_context/field_text:151`](https://github.com/datawhalechina/jev-cookbook/blob/902eac908998e7eabc0cf3e8f3722d5554e5be54/main/07_实战应用/app/browser-use/jev_ultrafast/model.py#L151) 的另一个生成模型基于目标、字段语义、页面和近期动作产生，缺少文本模型key即报错。没有证明JEV能生成任意内容。

`validate_choice` 检查枚举、有限概率、归一化、选择是否最大值；该代码不设置低置信采纳阈值。它回传操作confidence及目标confidence供观测。少拦截可能少退出，但这不是更高成功率的证据。

**不能照搬。** 整体目标、DONE/BLOCKED混题、固定3次无变化停止，均不是当前项目应回退的方向。文本助手可映射到现有PLAN的局部补值/修补职责，无需为了跟随示例再增加一套在线内容Agent。

## 3. 智能家居：静态域使扇出容易，不代表通用页面已解决

**源码事实。** [`smart_home_playground.html:1046–1196`](https://github.com/datawhalechina/jev-cookbook/blob/902eac908998e7eabc0cf3e8f3722d5554e5be54/main/05_智能家居实验/smart_home_demo/smart_home_playground.html#L1046) 是固定5房间、灯/风扇/音响/咖啡机/门锁目录。`jevQuestions` 请求所有设备动作，`resolveDispatch` 按category仅采用该设备动作；信息问答、状态查询分支不写设备状态。这里所谓剪枝主要是**答案返回后的分支消费裁剪**，不是从无限页面发现未知动作。

需要警惕示例默认行为：房间不明确时灯默认客厅，门锁默认全部锁；动作 probability 被UI称为“置信”，没有生产校准保证。这些静态映射不可搬进通用SDK。

**复合指令事实。** [`JevPipeline.evaluate:1275起`](https://github.com/datawhalechina/jev-cookbook/blob/902eac908998e7eabc0cf3e8f3722d5554e5be54/main/05_智能家居实验/smart_home_demo/smart_home_playground.html#L1275) 仍调用LLM拆最多4条子指令，再由JEV判断依赖，之后逐子指令决策。`sequencingQuestions` 只问原序i<j的先后关系；`buildExecutionPlan` 用0.6阈值，有任何边便整组串行，不能当作完整一般DAG规划器。

**可借鉴。** PLAN提前备齐已有内容、形成子目标；Dispatch依据当前页面生成有界动作候选；执行结果回到下一拍。并行判断与并行副作用需要分开，浏览器共享焦点/弹窗不适合直接移植设备并行。第5章网页中的action_id和exactly-once是设计检查清单，明确不是模拟器已提供保证。

## 4. 函数调用：教程的“参数”实际上从哪里来

**源码事实。** [`07_函数调用.ipynb` cell12/14](https://github.com/datawhalechina/jev-cookbook/blob/902eac908998e7eabc0cf3e8f3722d5554e5be54/main/04_实战指南/07_函数调用.ipynb) 让JEV选择3个函数，却在调用端固定传入 `TS-2048`。它演示的是路由控制流，不能证明通用参数抽取已实现。无key/401会切人工离线答案，因此Notebook能顺利跑完也不证明模型正确。

**官方不同点。** 官方函数调用配方从类型签名解析闭集参数：Literal→Choice、list[Literal]→逐成员判断、bool→判断。开放文本/数字不产生题而保留函数默认值；`stated` 单独判断用户是否指定可选参数，避免Choice被迫猜值。该配方每条命令询问所有函数参数，但只消费所选函数对应答案。

**适配推断。** 对已有显式值做绑定时，JEV选引用或明确候选；对新内容返回PLAN。不能把“尚未给出字段”自动变成阻塞整个任务的gap：仅本次子目标确实需要、且必要性来自用户明确需求或已观察页面证据的内容，才有澄清/补值意义；不要求所有用户明确需求都必须先由页面再次证明。该推断用于检查PLAN虚构缺失字段，不是用静态业务字段名单修例子。

## 5. 树剪枝：保护候选召回，比盲目减token更重要

**源码事实。** [`16_层级分类.ipynb` cell24/26/32](https://github.com/datawhalechina/jev-cookbook/blob/902eac908998e7eabc0cf3e8f3722d5554e5be54/main/04_实战指南/16_层级分类.ipynb) 每次只问当前父节点的直接子节点；贪心会永久放弃其他路径，beam保留K=2按几何平均边概率排序。教程beam是逐路径串行简化实现，不能用官方并行版时延结论描述它。仅3条商品描述且支持手造离线分布。

**适配推断。** 页面对象/区域→目标控件的分层筛选可减少巨大Choice，但前层错误会让正确控件消失。优先在冻结失败输入上评估“正确动作是否仍在候选集”，再评估选中率；浅层含混时保留少量备选作用域或重新观察，而不是立即收窄到唯一scope。beam分数是排序量，不是业务成功概率。若我们的真实错误主要是PLAN错误、值角色缺失或执行读回，换树搜索无助于根治。

## 6. JevHarness：吸收显式契约与投影，不引入整套优化框架

**上游源码事实。** [`runtime.py:47`](https://github.com/TianyuCodings/JevHarness/blob/34d5c9602f6f73792e2c625cc31dd9ed7b4f39b5/auto_jev/runtime.py#L47) 先validate_spec/compile_flow；节点只见允许的上游outputs，但都能访问obs和同一memory快照。[`_execute:180`](https://github.com/TianyuCodings/JevHarness/blob/34d5c9602f6f73792e2c625cc31dd9ed7b4f39b5/auto_jev/runtime.py#L180) 通过节点state表达式投影实际模型输入，并记录input_context、state、questions、response、output和耗时。默认state为obs，所以它**不会自动保证最小相关证据**；投影质量仍取决于作者。

流程成功才计算memory_update；[task-authoring](https://github.com/TianyuCodings/JevHarness/blob/34d5c9602f6f73792e2c625cc31dd9ed7b4f39b5/docs/task-authoring.md) 还要求动作被宿主接纳后才传入下一轮memory，拒绝动作需回滚；任务适配器控制副作用和独立evaluator。这个“决策输出≠环境接受≠目标完成”边界比框架名称更值得吸收。

`observations.py` 是交易案例的时间窗/新闻截断，不是通用语义裁剪器；显式记录input_truncated值得参考，不能搬72条/1500字符常量。依赖检查是结构正确性，不能识别PLAN语义虚构。GEPA/冻结不替代留出集；选择集收益不等于最终独立效果。

**适配推断。** 利用已有PLAN/Dispatch实现每阶段输入投影和完整单节点观测，不增加PipelineRuntime依赖、Python执行层或在线自进化。冻结prompt/投影/题意/采纳政策版本后做消融；保持SDK通用机械边界。结构schema验证与“有没有擅自加需求、阻塞入口”的语义评测必须并存。

## 7. Agent Gate 示例存在实现与演示命令差异

**源码事实。** [`pi_jev_demo_extension.ts:143–159`](https://github.com/datawhalechina/jev-cookbook/blob/902eac908998e7eabc0cf3e8f3722d5554e5be54/main/09_Agent集成/pi_jev_demo/pi_jev_demo_extension.ts#L143) 命令演示将0.2–0.8归ask_user，但真正tool_call hook只对bash/write/edit调用，且只在noul<0.2时阻断，中间区间继续执行。服务异常才fail closed。无key走关键词离线替身。

**结论。** 教程能解释Gate位置，不能拿来证明全工具覆盖或低置信人工授权已正确实现。我们的Gate独立于Dispatch，按已确认开关与人工授权契约实现；本轮不扩张Gate范围。

## 建议的验证边界（研究建议，未运行）

1. 固定当前PLAN卡住样本，增加只操作入口、信息缺失但不阻塞当前步骤、途中修改、多对象同名字段；记录虚构gap率、可执行子目标覆盖，而不只schema通过率。
2. 对相同页面观测作等价语义输入对照：跨引用列表 vs 展开到候选附近的对象/值/目标角色。固定模型版本、阈值及候选集，比较选择错误、弃权率、token、总时延。
3. 若研究投机同类问题：明确每题的适用条件，记录used/ignored及原因；未采用头的低置信不改变已采用头结果。完成题保持独立。
4. 分层剪枝同时测候选召回与最终动作正确率；不允许只报告缩短输入后confidence变高。
5. 端到端必须独立检查页面最终事实、副作用次数、真实LLM与JEV调用数及失败样本；离线替身、真实SDK机制回放、模型在线验收分栏报告。
