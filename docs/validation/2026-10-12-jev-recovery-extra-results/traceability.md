# 本轮问题—实现—验证对应

| 用户问题/保护行为 | 已知依据 | 产品作用点 | 独立验证 | 当前边界 |
|---|---|---|---|---|
| 需要PLAN纠错却反复检查 | 上轮wrong-object 取消阈值组0/3；混合unknown+constraint unsatisfied | decideLocalTool条件级消费，CONSTRAINT_VIOLATED优先 | 3条红绿；72条中的wrong-object 6条，逐条新批次和First真实值 | 不以回PLAN次数代替真正恢复 |
| PLAN漏判额外结果 | 上轮duplicate-entry双方3/3假完成 | 有有效execution时的localPlanEffectReviewPrompt及fill_plan/finish_task描述，对照执行前后及请求数量/对象范围 | 原12类duplicate-entry及独立明确数量/合法多对象邻例 | 无历史不得猜测，模块证据不代表runtime接通 |
| 正常填写仍可快速恢复 | 用户希望减少无谓升级PLAN | outcome unsatisfied且限制satisfied保留局部verification | retry和wrong-value首次结果，分别记JEV/PLAN恢复 | 不新增重复次数拦截 |
| Dispatch无概率否决 | 用户明确选择 | 原ask直接消费合法Choice保持 | 低概率/小差距单元回归及真实choice原始分布 | 结果题0.8/0.2不变；协议/过期校验不取消 |
| Gate/普通Agent不变 | 架构与用户本轮要求 | 未修改对应产品 | before.json与结束hash比较，全量回归 | 未重启/未接入新runtime不宣称部署 |

本轮基线含之前所有改动；历史文档不删除。活动勾选与产品验收分别管理。


v3进一步溯源：v2 duplicate-entry#3完整观察仍假完成 → 冻结原样payload确认不是投影遗漏 → 统一有执行历史时系统/工具/复核对“用户范围包含本次副作用纠偏”的解释 → frozen-extra-probe-v3三次开发诊断 → paired-v3全流程与plan-holdout-v3数量/既有对象邻例分别验证。初始工具/提示对照见review-v3.md；三个历史版本原始失败均保留，不汇总成选优成绩。
