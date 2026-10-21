# 证据口径勘误（保留原始记录）

部分诊断脚本沿用先前脚本的design metadata：plan-thinking的scope、plan-grounded/grounded-full/review-draft的description或scope没有完整反映实际wrapper；review-draft metadata repeats=3，实际代码和原始行均为2次×10草稿。它们均为诊断记录，不据复制字段证明配置。真实参数以脚本、messages、原始callback/HTTP为准。

thinking比较实际上是enabled+auto对disabled+required，非单因素。正式loop-stable/loop-disabled逐HTTP验证配置，详情见loop-comparison.md。

plan-review-draft自动15/20是更严格的约束来源检查；人工任务语义20/20。不能把wasCorrect（旧oracle）与pass（新oracle）比较为回退率。完整35条人工语义扣分见loop-plan-audit.json。

所有summary是可重算的统计层；source manifest与原始JSONL不被汇总脚本覆盖。REPORT优先使用独立审计后的口径，而非单一pass布尔值。
