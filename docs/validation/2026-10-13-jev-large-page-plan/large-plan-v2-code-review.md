# PLAN v2 只读代码／Prompt 与架构审查

2026-10-13。使用 prompt-eval 与 checking-solutions 检查本轮 before→v1→v2 的完整两个PLAN文件、实际invoke组合、工具schema/description、恢复合同、新契约检查及v1失败定位。目标deepseek-v4-flash、thinking enabled、真实local PLAN宿主；不运行新模型，不修改产品。源身份和机械核对在 `large-plan-v2-code-review.json`。

**本读取范围内未发现可证明的新增代码或架构阻断。** V2对已明确失败的作用点合理，但文本合同不证明模型已经遵守；81条PLAN语义审计与候选63条完整runtime尚须分别完成，不能据此次静态审查关闭行为出口。

## 变化与证据连接

| 问题／直接依据 | V2共同作用点 | 审查结论与未证实部分 |
|---|---|---|
| v1 sample86漏用户“Reference保持AX-09”，当前值已满足却不再约束备注／保存 | `localPlanPrompt` constraints定义、localTaskPlanSchema、实际fill_plan工具schema/description和effectCompletionContract都明确已满足的显式保持仍约束每个affected task | 初次／恢复两路径一致；“只删目标重复项”与“保留显式保持”已区分。真实是否还漏交81条评测判 |
| v1日期回答误填Reference，字段归属错误 | value定义与实际工具字段要求每条回答绑定其所回答field/object，禁止将别处literal填到缺失字段 | 属通用字段/对象归属规则，没有日期、金额、Reference等业务词过滤或对样例ID分支 |
| 仅编辑时额外保存／提前阶段终点 | endpoint段和intent/schema/tool说明明确可见保存按钮不制造后续保存目标；未展开表面只能reveal | 不把用户本来要求保存删掉：仍依原请求endpoint；新规则未引入先全量固定阶段再执行的流程 |
| 未提供事件却起草“已核对、无误”，或snapshot被当作未发生历史证明 | value允许中性／未来起草，用户有依据的事实仍可忠实使用；finish/system同证据标准，指令不证明自已已履行 | 不采用禁词匹配或一律拒绝起草，生成授权仍在PLAN中裁决；实际文本真假仍需逐条语义审计 |

## 调用链和架构边界

1. `src/server/jev-local-plan.ts:172` 的invoke仍只组合共享localPlanPrompt、可选control、错误时repair、有效execution时effect补充。正常有效plan单次返回，只有实际无效输出才至多一次结构repair；本次未恢复draft→review固定双调。
2. `localPlanReviewPrompt`只是原有导出，当前invoke未引用，不能将其文本存在误认为线上新增阶段。新规则在真实使用的system／工具schema／effect tools上同步。
3. 用TypeScript scanner去掉字面文本后，before与v2两个文件的其余tokens逐一相同；完整diff只含提示与描述，没有修改schema字段、结构校验、identity/version、动作派发、loop预算、阈值或消息适配。这个机械结果只证实改动边界，不证明文案语义。
4. 旧legacy prompt前缀字节完全一致。普通Agent／Gate／SDK未被本次PLAN diff引入新业务词判断；PLAN继续理解用户、备值、范围和证据，SDK继续机械观察/执行/读回，符合项目职责。
5. 没有新解析器、sourceId协议、宿主场景分发、固定审查阶段或全局保护对象枚举。声明“已达目标不应新造限制”仍保留原请求最终核对，不在宿主把完成项从请求中删掉。长期上这些规则放在共用PLAN语义边界比按日期／金额／字段名特殊处理更贴近合同；不需要为此引入第二套工作流引擎。
6. `acceptLocalPlanDecision`仍对ready分支使用固定UI完成语；waiting／ask原始说明仍可能展示。静态审查不把“ready raw message不展示”当豁免：模型原始无据事实仍须作为材料合同缺陷记录，实际UI影响则另报。

## 证据限制和交接

新单测核对initial、有效execution和repair都收到了共享合同与schema描述，能防止消费者漏用；其断言主要检查传入文本，不是模型语义／页面结果证据。不要把该单测通过解释为显式保护已经稳定保留。真正保护行为的反例已有v1 sample86、P4 explicit protection，以及新大页外部保护扰动；正确保存仍需要storage／events独立判据。

当前大页baseline还确认SDK对button combobox宣称可input却机械拒绝，已在 `large-combobox-capability-gap.json` 独立记录。该能力不一致不由本PLAN提示改写或容量修复覆盖，也不能通过改fixture隐藏。容量v2及agent遥测不是本次两个PLAN文件静态审查的对象，应由对应审查和全链证据处理。

本审查没有提出无证据的代码修改。阶段为实施中／候选验证，当前可说明“共同作用点与架构边界符合设计”；不能说明“所有语义已修好”或“长期稳定性已证明”。候选完整63等待主线程正式冻结后启动。
