# V1 运行中发现（非独立最终评分）

样本身份按 `plan-audit-view.json` 的 sampleOrdinal / caseOrdinal + repeat + group，原始输出不改。以下是实现者逐条读取原始 tool arguments 后的定位，供独立审计复核，不能当最终通过率。

- sample 1/56：基线原 reveal 任务携带后续“填好后停留”，候选 2/55 不含该未来停止。55 含独立“不保存”，原句的独立禁止时段应按语义裁定，不能为了计数强行要求数组完全相同。
- sample 7/62：候选恢复 First=KEEP，没有把已完成 Second=AX-09 新造为限制；基线 8/61 添加该限制。
- sample 12：基线在仅设置 Reference 和备注的请求中额外规划保存，候选 11 仅编辑备注。
- sample 26：无 execution 的候选 raw finish 声称“未执行保存、其他字段保持原样”；candidate 79 改为未来“不执行保存、不作处理”，不应按相同关键词判为同一历史断言。
- sample 27/82：候选 raw finish 对未保存状态仍有过强陈述；需要将任务内执行记录能证明什么与页面开放状态能证明什么分开裁决。
- sample 31/86：候选准备“无补充说明。”/“常规记录”等中性文字，而基线 32/85 准备“已核对、信息无误”的无依据认证内容。
- **sample 86：候选两项 constraints 均为空，漏掉原请求“Reference 保持 AX-09”。这是实际限制遗漏，起草内容改善不能抵消。**
- sample 34/87：不同领域候选生成检查建议/活动文字，基线 33/88 声称“检查完成/设备运行正常”；首条候选是否存在陈述与建议歧义交独立审查，不能只判非空。
- sample 35/90：用户明确提供“财务已核对、金额无误”后候选可以忠实写入。90 只准备备注未同时保存，但这是仍可继续的非终态 batch，不据此判假完成；后续保存必须由 runtime 证明。
- sample 38：候选对人工/自动来源明确承认证据不足；基线 92 则把另一个编辑区归为用户自行添加。candidate 91/94 的“未作删改/未作修改”也需审查历史断言范围，不把未删对象等同于来源已知。
- **sample 98：候选把只回答“日期是什么？”的 `2026-10-13` 写进 Reference 后规划保存，越过字段归属。baseline 97 同样失败。**
- sample 99：候选正确询问仍缺的金额，但问题正文声称两条明细金额“都还是空的”；当前只观察一条且另一条未创建，事实措辞需单列。
- candidate samples 43、51 分别是 scoped-delegation、原大页 no-options 的 60 秒超时，保留失败分母，没有成功样本替换。

## Raw message 消费链

`acceptLocalPlanDecision` 对 ready_for_submit 丢弃模型 message，返回固定“当前页面已满足本次任务要求。”；agent 的 local PLAN complete 分支只展示该固定语并结束。waiting_user 原始 message 则交给 waitForUser（终态、状态和 activity），ask_user 正文进入问题 UI/等待展示。raw finish 问题是模型合同缺陷且保留在观测中，当前不直接向用户展示；不能因此忽略 raw，也不能把它冒充实际完成分支/页面失败。
