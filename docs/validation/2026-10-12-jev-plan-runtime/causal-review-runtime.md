# Runtime 审计方对因果归属修复的只读审查

本报告由 runtime_tests 审计方恢复于独立文件名，避免与另一审查方的 causal-review-independent.md 冲突。结论：读取范围内未发现可证明的阻断性实现问题；这不构成模型语义正确或真实业务验收通过。未改产品、测试、runner、IIFE，未发起新的 live。

采用 checking-solutions 的对症链检查。读取了 causal-implementation.md、修复前 snapshots、产品和相关测试 diff、route-diagnostic-audit.md 的 30 次原生诊断、null-value-red/green、causal-red/green/full-test/build-green 及 focused-final 日志。知识图谱符号命中旧行号，因此以实际源文件及 snapshots 核对。

- **缺值作用点正确：** jev-local-dispatch.ts:141 在 value===undefined 时省略键，明确空串仍传递。PLAN 保持 optional string，不接纳 null。原生 omit-null 对照 6/6 execute；原始及 full-observation 各仅 1/6 execute；缺内容 input 两臂各 6/6 return-plan。49 用例 red 的唯一失败是 undefined 被合成 null，green 49/49。它修复 wire 表达，不强制模型选择 execute。
- **unknown 动作历史没有被删除：** recordLocalExecution 保留 action、原 factsVersion、before、uncertain receipt，只在有真实 observation 时立即放 after；不再将 before 冒充 after。投影保留 unknown 历史并允许 after 缺省。
- **跨干预错误关联被切断：** takeover 与事实版本变化清 pendingReadback；terminal 或旧 factsVersion 的迟到 unknown 不能重挂。registerObservation 仅在非终止、同事实版本时补读回。in-flight takeover、unknown 后 takeover、amendment 三类测试直接检查恢复模型 wire：旧动作 retained/currentUserFacts=false、after 缺省、新人工值及新增对象在当前 page 独立提供。
- **真实读回仍可审：** 连续同版本 followup 可补齐，标 source=followup_observation；真实 SDK receipt 保留 after，附 source=sdk_receipt、factsVersion、interrupted。既有真实 after 不被后来人工页面覆写；跨干预真实 receipt 有来源标记。interrupted 不声称该读回是动作独有的效果。
- **数量合同在推理侧处理：** 基础 PLAN、effect prompt、review 及 effect tool 描述区分新增数量与全页总数，要求结合人工事实及证据来源；仍要求纠正独立证明的自动副作用，明确全局总数按用户要求。没有 Save/Add/editor2 业务词执行分支，没有禁止所有恢复删除，没有把全部页面对象机械变成 constraints。

已读取日志：causal-full-test 1338 passed / 5 skipped；causal-build-green 构建成功、2 项产物验证通过；causal-green-final 140 passed。既有成功读回断言仅加 after!，未使用可选链弱化。未重复已通过的检查。

原错误 PLAN 确实收到人工事实，因此静态修复不能证明 pendingReadback 是误删的唯一原因；它是已证实的数据归因缺陷，模型侧数量和来源解释也需真实复测。应分别确认人工新增保留、自动重复纠正、用户明确总量得到执行，并区分允许的必要恢复与禁止副作用。修订版 runtime 和 PLAN 实测尚在审计，初轮 38/39 不得覆盖新候选。

审查源 SHA-256：

| 源 | SHA-256 |
| --- | --- |
| agent.ts | d09d32b2bf90fb782a08099e191373b22aece0c4b1b6f5b133391f997dc0c2bd |
| jev-local-plan.ts | c9b71f0424d8c406eae115ff1d3e0ea3364bbfb6ec8c0de87371df23c2c8b2bf |
| jev-local-dispatch.ts | 4d735cd3624450bec076cf26587d19d6f9c7fe1b28cd22d552483dba15ec2256 |
| jev-plan-prompts.ts | f13d487894ad7c7fff1b1c460a432d8dce3b96084c864271f614819b52525f52 |
