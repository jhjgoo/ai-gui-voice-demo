# 候选参数对照与验收输入接纳修复

2026-10-09，参数包2.6/2.7/3.1，TCON-JEV-05/06/09/12。**两种参数候选均未采用；本轮只落实验收报告的输入接纳计数修复。参数7/11、恢复0/10、对象5/8不变，整体未验收。**

## 参数对照

固定上一轮六条真实请求及六条已有语义反例/邻例，共12个输入、22个独立判断；三臂各重复三轮，共108次真实博查调用、每臂66个判断。重复结果完全一致，不能当成66个独立样本或稳定性统计。模型为bocha-jev-v1，置信度0.8/差距0.2不变。

| 方案 | 正确采纳 | 弃权 | 错误肯定 | 输入token合计 |
|---|---:|---:|---:|---:|
| 原始请求 | 39/66 | 21/66 | 6/66 | 124608 |
| 仅按候选显式引用裁剪字段、进度和值 | 39/66 | 21/66 | 6/66 | 123366 |
| 仅将yes/no选项中的间接引用展开成实际动作 | 48/66 | 9/66 | 9/66 | 134508 |

全部108次provider调用有有效返回。详见[逐题结果](comparison.json)，原始wire、返回、用量、耗时均在归档内。

裁剪仅实际改变了一个多字段请求；其余本就只含关联字段，或结构入口缺引用而保持原样。被裁剪的下拉正例yes从0.893降到0.830，依旧可采纳；总体token少约1%，没有任务推进收益。不能据此推断所有state都已最优，也不能把全部停滞归为信息过多。

直接展开动作使单字段选项0.775→0.980、延迟搜索0.771/0.789→0.878/0.862、正确对象金额0.707→0.889。但错误写值反例从0.762弃权变为0.862错误肯定，且只读限制中原来正确拒绝的一题变为弃权。已有单位错字段反例两臂仍错误肯定。提升confidence不等于提升正确性，因此不采用；不继续在同一批数据上反复改问法挑通过版本。

这批是固定请求诊断，包含合成反例，非留出集、非自然语言全任务成功率。没有修改生产Dispatch、PLAN提示词、Gate、SDK或阈值；排序及完成题仍独立。

## 已落实的验收修复

之前runner在调用resumeRuntimeTask之前增加userTurnsApplied。过期questionId的恢复函数正常返回，报告便把“已投递”误算为“已应用”。

现在沿实际RuntimeTaskChannel.resume回调记录runtimeAccepted，报告拆为userTurnsDelivered、userTurnsAccepted、inputReceipts与inputCoverage。correctedByUser仅统计已接纳的correction；完整成功还要求场景预定输入确实被接纳。旧报告原样保留，不能用新字段语义重解释历史userTurnsApplied。answeredQuestions仍是原始投递记录，接纳以inputReceipts为准。

runtimeAccepted只证明进入恢复流程，**不证明PLAN修订正确或页面写入成功**。这些仍由模型trace、材料版本及独立DOM/application-state oracle核对。没有伪造有效gap或绕过过期回答校验。

修改仅涉及benchmark脚本及既有Agent恢复测试，见[增量](changes.patch)。三项既有契约增加真实AgentCore接纳回调断言：连续三个有效补值、取消回答、过期回答。首轮红测是新helper不存在，证明检查尚无实现；旧报告误计的行为证据来自上一轮真实失败，不能把缺函数红测冒充旧业务行为复现。

## 真实浏览器复验

真实Chrome和SDK、合成页面、博查JEV、Gate关闭。详见[每轮证据](browser-summary.json)。

| 组别 | 结果 | 输入证据 |
|---|---|---|
| 自然语言缺值补充，真实PLAN/patch | 2/2完整正确 | 两轮均expected=1、delivered=1、accepted=1；patch分别调用2次、1次 |
| 冻结历史PLAN，中途修改原页面 | 0/2完整正确 | 两轮均delivered=0、accepted=0，尚未触发修改 |
| 同PLAN，重排页面 | 0/2完整正确 | 两轮均delivered=1、accepted=0；correctedByUser=false |

冻结组实际PLAN/patch调用均为0，只验证既有失败材料及消息入口。重排组仍用task-amendment-*作为questionId，被真实生产校验拒绝；此结果验证报告诚实区分接纳，并不说明主动修改功能已经修复。原页面在修改前就停滞，不能混归为恢复失败。

首次隔离脚本复制后仓库根路径错误，SDK构建失败，0个run执行、原计划4个；报告和脚本完整保留为harness failure，修正路径后另起文件跑上述4轮，不合并为模型失败或删除记录。

## 检查及下一步

91项定向测试通过，TypeScript检查通过；本轮未重跑全量单元或40项浏览器契约。真实6轮已覆盖本次报告变更的正反路径，四轮产品任务失败仍保留。OpenSpec严格校验16项、迁移检查694条本地链接及git diff --check通过，日志已归档；文档合法不能证明产品正确。

后续仍沿原任务：先厘清主动修改与回答已有问题的生产入口，再修该链路；参数优化需解决“动作符合目标字段/对象/精确值”与纯动作支持的语义区分。当前反例表明问题不是只降低阈值或把state变短就能解决。不能采用错误肯定退化的参数候选，也不能用输入接纳修复代替完整十二类/普通Agent配对/R6验收。

未重启或部署用户服务，没有本轮Langfuse远端回读或每刻UAT；全局.env未修改。

## 复现

[原始归档](raw-evidence.tar.gz)包含固定请求、全部响应、两个版本的隔离脚本、每轮页面oracle及检查日志；[manifest](manifest.json)记录当前dirty源码及归档hash。解包到仓库原路径后运行：

```sh
python3 .logs/jev-candidate-relevance-20261009/analyze.py
npx vitest run tests/jev-agent.test.ts tests/benchmark/jev-browser-cli.test.ts tests/benchmark/jev-autonomy-metrics.test.ts
```

provider probe有防覆盖检查，重新调用必须选新输出文件。隔离浏览器脚本使用冻结历史PLAN，不是自然语言规划验证；自然语言组使用仓库benchmark脚本。费用未核账，不以输入token差异声称整体成本或速度改善。
