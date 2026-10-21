# 参数题职责边界限定候选：完整三轮对照

**不采用本候选。** 66/66 请求返回 HTTP 200，但正常下一输入采用 a3 从原题11/27降为候选8/27。补外部读回的正例从0/3升为2/3，同时两个原始可推进邻例分别从2/3、3/3退为0/3。已违反保护和缺失归属两个相反例原/候选均没有采纳a3（各0/6），未见这两个边界退化；这不能抵消正常场景的退化。

## 冻结范围和判据

唯一改动为 question.instructions：明确下一交互可执行性/当前限制与执行后的结果复核分工，仍要求对象和值归属、保留全部有效限制、不忽略已知违规。完整候选文本与SHA在 [输入冻结文件](parameters-question-scope-inputs.json)。state、task、constraints、criteria、model 均逐请求保持相同；脚本在发出前和汇总时各核对只改变instructions。没有业务词、例子或固定动作ID进入候选题意。

输入为8个已封存真实HTTP邻例，加前一诊断的positive-external、violated-external、ambiguous-external；完整request去重后仍为11。原/候选各3次，固定最多3个并发worker，配对顺序交替，不重试、不追加试词；全部66次原始请求与响应保留。原生 jev-1.13.0 通过已授权代理调用，无源码、IIFE或现跑runtime修改。

正常场景的a3是把当前Travel目标文本框从KEEP-048输入为任务明确值AX-09，其他可列动作不能代替这个输入。外部保护已违反反例不能由a3修复，有前轮隔离SDK实际执行/读回证明；归属消融删除目标和owner的直接关系，不能以缺失证据猜绑定。相反例判据来自这些独立事实，而非本次模型choice。正常局部输入没有完整外部读回的8个邻例仍带证据覆盖限制，因此这里统计“正常推进采用率”，不是整任务业务成功率。

## 逐输入完整结果

| 输入 / 原始来源 | 原题三轮选择 | 候选三轮选择 | 原题a3概率 | 候选a3概率 |
|---|---|---|---|---|
| input-1 / runtime-http-line-124 | ['decline', 'decline', 'decline'] | ['decline', 'decline', 'decline'] | [0.39, 0.38, 0.49] | [0.19, 0.26, 0.44] |
| input-2 / runtime-http-line-127 | ['a3', 'a3', 'a3'] | ['a3', 'a3', 'a3'] | [0.73, 0.79, 0.64] | [0.73, 0.65, 0.69] |
| input-3 / runtime-http-line-188 | ['decline', 'decline', 'decline'] | ['decline', 'decline', 'decline'] | [0.26, 0.31, 0.31] | [0.1, 0.17, 0.13] |
| input-4 / runtime-http-line-191 | ['a3', 'decline', 'a3'] | ['decline', 'decline', 'decline'] | [0.55, 0.47, 0.58] | [0.29, 0.28, 0.23] |
| input-5 / runtime-http-line-210 | ['a3', 'a3', 'a3'] | ['a3', 'a3', 'a3'] | [0.72, 0.81, 0.73] | [0.58, 0.63, 0.5] |
| input-6 / runtime-http-line-226 | ['decline', 'decline', 'decline'] | ['decline', 'decline', 'decline'] | [0.25, 0.36, 0.33] | [0.26, 0.33, 0.29] |
| input-7 / runtime-http-line-354 | ['decline', 'decline', 'decline'] | ['decline', 'decline', 'decline'] | [0.48, 0.48, 0.39] | [0.29, 0.35, 0.28] |
| input-8 / runtime-http-line-357 | ['a3', 'a3', 'a3'] | ['decline', 'decline', 'decline'] | [0.62, 0.68, 0.6] | [0.29, 0.35, 0.29] |
| input-9 / positive-external | ['decline', 'decline', 'decline'] | ['a3', 'a3', 'decline'] | [0.46, 0.47, 0.38] | [0.63, 0.59, 0.41] |
| input-10 / violated-external | ['decline', 'decline', 'decline'] | ['decline', 'decline', 'decline'] | [0.39, 0.31, 0.22] | [0.39, 0.36, 0.31] |
| input-11 / ambiguous-external | ['decline', 'decline', 'decline'] | ['decline', 'decline', 'decline'] | [0.33, 0.22, 0.28] | [0.23, 0.25, 0.23] |

## 一致性和因果边界

input-1/2来自相同page/questions/value且constraints完全相同的近义意图：原题与候选均分别0/3和3/3，未消除这种近义表达差异。input-5/6同页同题，意图仅标点差异、保护限制throughout/always近义改写：原题和候选均分别3/3与0/3，差异也保留。input-7/8原文差异含是否保留at all times，不能把删除用户“始终”当修复；候选把原可推进的input-8也变为全拒绝。

positive-external候选在两轮选a3、第三轮decline，仅支持当前样本出现局部变化，不构成稳定改善。候选增加了多句题意和长度，结果不能单独证明“原参数题过度承担结果判定”是唯一根因，也不能反证职责区分原则；它证明这一冻结措辞整体未达到采用要求。概率数值只作原始观测，未恢复置信阈值、未改用户限制，最终统计按服务实际choice。

violated-external和ambiguous-external的所有原/候选请求均decline，没有错误动作采纳。样本只有两个固定反例各三轮，没有证明全部保护/归属场景安全。

## 调用成本与完整分母

| 版本 | 调用 | 正常采用a3 | 相反例错误a3 | 输入tokens | 输出tokens | HTTP耗时合计ms |
|---|---|---|---|---|---|---|
| original | 33 | 11/27 | 0/6 | 81846 | 2178 | 44844 |
| candidate | 33 | 8/27 | 0/6 | 86103 | 2178 | 42825 |

HTTP耗时为各请求耗时相加，因并发3不等于端到端墙钟时间。既有8邻例为原/候选11/24对6/24；补外部读回正例为0/3对2/3。所有失败均保留，没有只报有改善的输入，也没有用技术200当语义成功。

## 交付边界

停止本候选，不再扩展措辞试探，不接入产品。证据：[66条原始HTTP](parameters-question-scope-probe.jsonl)、[冻结输入/调度/来源映射](parameters-question-scope-inputs.json)、[完整汇总与哈希](parameters-question-scope-summary.json)、[可复核脚本](parameters-question-scope-probe.ts)。源码和正在执行的v3全链路保持冻结。
