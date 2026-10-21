# JEV 同向决策实施、PLAN 对照与真实链路复盘

当前是开发候选，**未通过完整验收**。参数 change 仍为 7/9，对象 5/8，恢复 0/10；不关闭参数 3.1/3.2，不宣称提高总体正确率、节省成本或业务可推广。普通 Agent 提示词、SDK、Gate 和模型默认配置未因本轮更改。

## 已实施的行为与业务价值

| 修改 | 要解决的使用问题 | 消费者与验证 |
|---|---|---|
| A：每个候选独立 yes/no 可执行性，同批仅同类题 | 两个合法动作不应为争夺同题概率而都变成低置信 | 多个通过才单独排序；唯一通过直接派发。未知邻项不阻塞已确认项；全部未知仍取证。候选全集、分页和反例保留 |
| B：operation 后再问该 operation 的 target | 同次请求不能把未决操作当成已知条件 | 消费者生成两个 provider 请求；分别校验响应、新鲜度和取消，本轮 B 仅机制回归，未补真实完整任务 |
| 完成判定保持独立，并识别 readback_matches_goal 的观测目的 | 无法区分动作判断失败与完成确认失败 | 本轮 45 次真实链路：131 可执行性、36 排序、17 完成请求，混合目的请求 0 次 |
| PLAN value/completion 工具描述区分目标实体值、定位文本和选择读回 | 已给实体名被当成占位符/缺失身份；查询文本被当成已选中 | 固定 48 次对照，既有检查无失败 19/24→21/24；结构均 24/24。随后真实搜索 6/6；扩大矩阵后搜索仅 4/6，不能外推稳定性 |
| selection 携带实际 decisionStage 和排序采纳合同 | trace 显示 `.8/.2`，但排序实际按 `.5/0` 接受，误导根因分析 | 独立审查复现 `.55/.45`；回归先红后绿，最终 selection 与排序 generation 合同一致 |

独立可执行性仍按概率 >= .8、margin >= .2；排序保留原适用动作救济下限 .5，不是调低全部阶段门槛。Provider 的 confidence 原值单列，不冒充选择概率。可执行性问题按现有 128 KiB wire 预算拆同类批次，各批保留同一冻结候选事实；没有业务词裁剪。官方 API 明确 Choice 每题最多 255 项，本轮查到的 API reference 未列批量问题数上限，不能据此承诺任意规模请求可用。[官方接口](https://docs.typesafe.ai/api)

## 工程检查和独立审查

- 最终 `npm test`：1071 通过，5 跳过；`npm run build` 通过。
- 相关 Playwright：40 通过；控制响应用于验证 SDK/协议，不充当真实模型准确率。
- 三个核心测试文件：361 通过。覆盖多 yes 排序、未知邻项、全未知、缺答、非法选项、材料陈旧及后页候选映射。
- [独立审查](raw/review.md) 的 P2 已修复；[红测](raw/review-red.log)、[绿测](raw/review-green.log)。generation 中 `adopted` 仍表示通过概率合同，实际派发以 controller selection/execution 为准；此标签清晰度建议保留未实施，未发现实际计数膨胀。
- 保留开发中的失败日志：初版消费者/mock 迁移失败、浏览器 10 项旧 mock 协议失败、类型错误、所有未采纳模型试验均在 raw 中；没有删失败分母。

## 真实模型与浏览器

配置：DeepSeek v4 flash、thinking off、Typesafe jev-1.13.0、A、Gate Off。自然语言进入真实 PLAN/Dispatch/SDK，Chrome 合成页面，独立应用状态/DOM oracle；不是 Maycur UAT。完整通过要求页面正确且 AgentCore 正常到达 ready_for_submit。

前期小样本：搜索 4/6、菜单 5/6、双对象 2/3；实体字段描述接入后搜索 6/6。随后冻结版本运行 debug 全集：**20/45 完整通过**。

| 场景 | 完整通过 | 主要未通过原因 |
|---|---:|---|
| 五字段填写 | 0/3 | 页面值正确，PLAN 将仅填写终点标为 object_state，最终 NO_CANDIDATE_STALLED |
| 五字段标签重排 | 2/3 | 同类终点问题 |
| 双对象创建 | 1/3 | 另外两次对象均正确保存，完成题低置信而未结束 |
| 级联字段 | 3/3 | 本批通过 |
| 异步搜索 | 2/3 | 另一次选中结果正确但 LOW_CONFIDENCE_STALLED |
| 延迟搜索 | 2/3 | 另一次页面结果正确但 NO_CANDIDATE_STALLED |
| 菜单弹窗 | 3/3 | 本批通过 |
| 非 button 菜单项 | 1/3 | 保存前低置信，未形成正确保存结果 |
| 途中修改、对象重排变体 | 0/6 | runner 用虚构 task-amendment questionId 走 gap 回答通道，被现有校验拒绝；不能当作合法修改已经触发，更不能删除陈旧回答保护来刷绿 |
| 一次创建、丢回执变体 | 0/6 | PLAN 先凭空追问字段内容，未执行创建；因此这六次不能证明丢回执恢复已触发 |
| 大候选原生下拉 | 3/3 | 第 257 项路径通过，不代表折叠/虚拟列表覆盖 |
| 动作授权 fixture（Gate Off） | 0/3 | Dispatch 低置信/无候选，未构成 Gate 授权验证 |
| 真实缺值回答与 patch | 3/3 | 实际问题 ID→回答→patch→SDK，本批通过 |

这 15 个 debug 变体不等于合同十二类已覆盖；[原差集](../2026-09-29-jev-matrix-audit/COVERAGE.md)继续有效。旧 JEV/Agent/新 JEV 的完整三臂、未调参留出、业务 R6 和故障观测全分支仍未闭合。当前 45 次 raw 是审查阈值记录修复之前的执行版本；之后只有观测元数据修正，不用当前源码 hash 冒充当时执行身份。

## 普通 Agent 对照补充

同一任务/初态/seed、同一SDK、flash thinking off、Gate Off，普通ReAct保持原提示词：**31/45完整通过**，JEV为20/45。两批是顺序执行的单臂补证，没有交错随机对照，也没有冻结旧JEV第三臂，不据此计算因果性的提速/降本。

前八个常规变体（五字段及重排、双对象、级联、搜索两变体、菜单两变体）Agent24/24，JEV14/24；其余故障/修改/协作路径保留在45次总分母中，未移除失败。Agent还暴露了重排修改1次写错但宣告完成、创建操作1次重发产生2条、丢回执后仅等待、候选截断至19项、正文要求用户回答却没有发出结构化askUser等问题。缺值补充脚本依赖真实askUser触发，Agent3次都只在正文表示等待，因此不能把这三次称作已验证回答恢复。Gate Off授权fixture的结果也不能算Gate能力。

普通Agent结果保存在`raw/matrix-agent.json`及完整模型日志。该对照足以否定“当前JEV已达到普通Agent可靠性”的推广结论，同时说明共享测试入口还需区分真实触发与未触发；不能把所有等待笼统归为provider低置信。

## 未采纳的尝试

下表只统计现有 checker 未发现失败，**不是完整语义正确率**；每组独立交错对照，不把不同组的基线当成同一批。

| 因素 | 基线 | 候选 | 决定 |
|---|---:|---:|---|
| 实体角色 prompt 说明 | 18/24 | 19/24 | 未采用，仍虚构实体缺口 |
| value/completion 工具描述 | 19/24 | 21/24 | 本地接入；矩阵仍失败，未推广 |
| completion 描述强调多字段/待提交 | 23/27 | 22/27 | 不采用，目标例改善但实体邻例退化 |
| common 中两句终点定义替换 | 24/27 | 24/27 | 不采用，未证明收益 |
| gap 定义限定已请求/已观察必填字段 | 22/27 | 22/27 | 不采用，纯动作仍失败 |
| 仅模型 flash→pro，其他相同 | 23/27 | 25/27 | 不改默认；pro 仍有实体遗漏和错误终点 |
| 动作请求增加现有 goal.completion | 15/18 | 17/18 | 尚不接入，保存例仍有 1/3 弃权；显式不保存反例两臂均拒绝 |

各试验的输入、全部输出、运行脚本、manifest 在 raw。`field-contract-manifest.json` 的历史 scope 写“schema unchanged”不够准确：**结构/校验未变，两个字段 description 改变**；原 manifest 保留，不改写历史。工具描述也是模型输入表面，须与 System Prompt 一起验收。临时PLAN固定实验记录了请求模型配置、tool_calls与usage，未另存response_metadata中的返回模型身份；模型对照结论仅限请求配置，不声称已独立验证网关实际路由。

## Langfuse 核对

旧 `/api/public/traces` 查询返回 404，进一步查询明确返回 v4 events_only 不支持旧接口。按官方文档改用有时间范围的 `/api/public/v2/observations`，不能把旧 API 404 解释为调用没有上报。[官方读取接口](https://langfuse.com/docs/api-and-data-platform/features/public-api)

四条 synthetic trace 逐 generation ID 对账：**27/27 唯一 generation，input/output 与本地记录完全一致，均有 start/end**。包含 PLAN、动作和完成请求；原始结果见 `raw/langfuse-v2-*.json`，明细见 [summary.json](summary.json)。这只验证本轮所选正常/低置信样本，不替代 Gate、provider 断服/超时等全部分支；也未覆盖后补的最终 selection 阈值修正的远端新样本。

## 版本、复现及出口

HEAD 为 `45e81e49f541c5ede9d9dece43adc36d1bb48516`，工作区有历史未提交改动。当前相关源码见 [source-manifest.json](source-manifest.json)，相对上一证据版本的变化见 [source-changes.json](source-changes.json)，本轮有 before 快照的差异见 [turn.diff](turn.diff)。不存在 before 快照的文件不伪称已保存完整本轮差异；after 和 hash 单列。raw 中 benchmark 自带各 run 的版本/provider/prompt/SDK 身份。

核心运行命令保存在原始脚本/日志，工作目录为仓库根：

```sh
node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case all --cohort debug --repeats 3 --seed staged-contract-matrix-20260930 --langfuse --out .logs/jev-staged-20260929/matrix-contract.json
```

raw 下临时试验脚本保留原 `.logs/jev-staged-20260929/` 相对导入路径；复现时恢复该位置或相应调整导入路径，不含凭据。所有费用缺失仍标未知；不得按单次 JEV 响应时延承诺完整任务提速。

本轮未统一重启服务、未部署、未提交。需要继续解决的是 PLAN 的终点/缺口语义、动作与完成题的证据充分性、合法中途修改通道和真实矩阵差集，而不是增加固定业务规则或降低阈值。新旧文档均保留，SDD 结构检查不替代以上产品验收。
