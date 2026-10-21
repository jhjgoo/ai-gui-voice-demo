# v3条件效果契约独立代码审查

范围：仅比较冻结`jev-local-plan-v2.txt`、`jev-plan-prompts-v2.txt`与当前对应源码；未将历史dirty改动混入。读取新增单元与green-v3.log，并独立核对基础提示与工具表。

本次可见差异未发现可证明的代码缺陷：

- 工具选择依据`localPlanInput`已过滤后的execution是否非空，统一决定恢复工具描述与system追加内容；无历史/无效历史仍选原localPlanTools。
- 新恢复工具仅替换fill_plan/finish_task描述，名称及schema沿用原合同，ask_user/observe_page直接复用原实例。无修改全局原工具实例的操作。
- 已独立执行assert：基础和legacy PLAN提示、control/review/repair提示与冻结baseline相等；无历史四工具的name、description及zod导出JSON schema逐项相等。
- effect提示置于草稿review/repair之后，并明确说明本次事实支持的纠偏属于原任务工作。工具描述同样允许该纠偏，贴合v2已观察到的“没有另提清理请求所以忽略额外结果”冲突作用点。
- invoke的phase/attempt结构及batch-only review条件未改，没有给complete额外加模型调用；batch-only入口也通过所选工具表首项取得对应fill_plan。既定6wire/120秒预算没有在本改动中调整。
- 新增单元检查有效历史采用恢复描述、复用fill_plan schema、后续初始调用仍使用原工具且两次模型调用不增加。已有有效/无效历史测试保护统一条件。116项绿测证明这些机械合同，不证明真实语义成功。
- 独立hash核对普通Agent、Gate、结果原语与本轮before.json完全一致；未修改它们的职责。

保留风险：新说明仍需模型判定哪些额外效果是“不在用户范围内”，不能把任何新出现控件都当错误，也不能凭Extra标签取得删除授权。合法既有对象、多对象请求、无历史、显式数量以及标签中立变形必须继续覆盖。保持prompt/工具一致仅消除了可定位冲突，不能预先宣布假完成根因已彻底修复。

v2失败payload的三次冻结重测属于开发诊断，可判断原失败输入的候选表现；结果暴露后不再称未见留出，不替代新的完整72条/30条首次对照。仍需保留正文超时、原生传输失败和JEV↔PLAN无进展往返三类不同失败。
