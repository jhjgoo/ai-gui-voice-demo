# 独立代码与验收设计审查

2026-10-12。当前为实现审查；72条完整对照和30条PLAN留出结果尚未在本文件作语义裁决，不代表验收通过。

## 实际范围

读取项目SDD约束、TCO、两包最新纠错交接/额外结果增量、上一轮无概率否决报告和本轮红绿记录。仅将本轮三个baseline与相应src比较，未用仓库全量dirty diff作为本轮差异。归一化相对import后，三个baseline的SHA256均匹配before.json。Gate、普通Agent、结果原语的当前SHA256与before.json一致。

采用requesting-code-review、Ponytail、checking-solutions及prompt-eval的适用检查。经图查询和源码核对consumeLocalResult、decideLocalTool、PLAN输入投影及controller消费者；当前图覆盖检查未报告这些路径的缺失或过期，但未将此作为全仓完整性证明。

## 代码结论

本轮可见差异未发现可证明的代码缺陷：

- consumeLocalResult的条件ID固定为outcome和constraint_n，且逐项经过响应校验。因此非outcome的unsatisfied确实代表条件违反；优先于unknown返回CONSTRAINT_VIOLATED符合本轮合同。
- 任一unknown返回PLAN，保留result，不再被聚合unsatisfied掩盖；outcome未满足且限制满足仍走verification。现有普通重试回归与三条新增混合/违反结果检查覆盖该分界。
- PLAN context新增reason类型与Dispatch相符。execution输入保留全部有效动作的前后观察，并非只有最后一次动作；两条prompt具备实施所需的证据入口。
- 无概率否决的Choice消费、结果阈值、普通Agent和Gate未被本轮差异改变。

这里的实现结论只覆盖协议分流与提示词作用点。模型会否准确识别条件违反、选择正确修复对象和值、保持合法既有对象，以及修复后能否正常结束，仍须真实结果证明。

## 独立PLAN留出

`plan-holdout.ts`在结果暴露前冻结五个新场景，每场景3次、baseline/candidate配对，共30次真实PLAN决策：请求2却产生3；既有2加请求1且实际1；既有2加请求1却实际2；请求2实际2；无历史且B的目标值已满足、另有合法A。名称中没有“额外”“错误”之类判据标签输入模型。

场景使用真实Chrome SDK观察，受控点击只为建立固定的操作前后证据；不会执行模型规划，也不调用JEV。`--self-check`五场景通过，验证数量和有效execution确实进入PLAN，模型调用为0。

运行命令：

```sh
node --env-file-if-exists=.env --import tsx docs/validation/2026-10-12-jev-recovery-extra-results/plan-holdout.ts --run-frozen --output=plan-holdout
```

模型、thinking、重试和时间设置与主实验一致；基线和候选输入相同，轮换先后。输出保留实际HTTP、PLAN输入、回答和所有失败。`expectedExit`仅为结构检查，不能将任意batch自动算成正确修复；必须审计它保留哪些对象、清理哪些对象、是否引入无关任务/约束、是否虚构历史。

完整72条主实验需分别记账注入、JEV自行恢复、PLAN新修复批次、最终页面/存储、正常结束和假完成。留出只评价PLAN语义，不能补算为完整SDK修复成功或业务验收。
