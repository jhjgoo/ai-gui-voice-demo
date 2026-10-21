# JEV 多表单入口与 PLAN coverage 合同修复

2026-09-29；参数2.4、恢复2.2，TCON-JEV-01/02/06/09/12。当前仍非完整业务验收。

## 改动及业务价值

1. `jev-context.ts` 删除预算内多个可操作form直接报SCOPE_AMBIGUOUS的分支。既有投影已经保留完整候选及各自祖先，数量本身不能替代语义判断。让自然语言目标真正进入PLAN/Dispatch，避免模型尚未调用就退出。唯一活动dialog/展开控件、selectedRoot有效性、预算分区及对象身份规则保持不变。
2. `task-material.ts` 的coverage工具字段补就地说明：只覆盖正向结果，每行至少引用一个已有goal/gap，禁止条件留在goal.constraints。只改变工具描述，不放宽结构/引用校验。目的是减少本可避免的PLAN repair，而非隐藏错误。
3. 复用现有同名字段浏览器测试，增加两个独立form布局；单位测试检查候选及各自父链同时保留。旧测试主要用一个form内多个group，未覆盖这道前置数量拒绝，是这次测试逃逸的具体原因。

设计、tasks和增量spec先写入再改生产文件。前后源码见[turn.diff](turn.diff)，全部当前源码hash见[source-manifest.json](source-manifest.json)。与前轮56项源码hash比较仅jev-context/task-material变化，见[隔离核对](isolation-check.json)。普通Agent ReAct、SDK产品代码、独立Gate、JEV题型和阈值均未修改。

## 多表单实际链路

真实DeepSeek v4 flash（thinking disabled、maxRetries=0）+ Typesafe jev-1.13.0 + headless Chrome/SDK；Gate Off。复用已有完整链路探针，仅将一个form内两个group改为两个独立form。每次从自然语言起跑，不注入完美材料；独立DOM读取A/B值及保存计数。

| 版本 | 尝试 | 正确页面和终点 | PLAN调用 | JEV调用 |
| --- | ---: | ---: | ---: | ---: |
| 原多form拒绝分支 | 3 | 0/3 | 0 | 0 |
| 删除数量拒绝；原coverage说明 | 9 | 9/9 | 15 | 18 |
| 再加入coverage字段说明 | 9 | 9/9 | 10 | 18 |

三类为只改A、只改B、B已同值但仍须填写A；后两版各类3次。每个正确任务仅一次实际写入、无保存，且最终由读回完成。旧3次均为模型调用前SCOPE_AMBIGUOUS；中间版6次首稿coverage错误被repair修复，最终版仍有1次“Workspace B remains unmodified”空coverage引用，需要repair。**不能声称首稿已稳定、系统整体提速或成本下降百分比。** 这是顺序小样本，不是随机配对或盲测；费用未核算。

原始输入、每次PLAN/JEV请求响应、SDK动作/回执和独立最终状态分别在`raw/jev-multiform-20260929/before-live*`、`after-live*`及`raw/jev-coverage-contract-20260929/live-final*`。这组是controller+真实SDK链，未覆盖完整AgentCore会话、授权UI或真实Maycur。

## PLAN工具说明独立对照

8个已见输入×两臂×3，共48次真实模型首稿。3个实际失败payload加创建双对象、授权估值、真实缺值、纯动作和只填不保存邻例。system、工具名称、类型、校验与输入均相同；冻结工具定义递归比较只有`coverage.description`不同，见`raw/jev-coverage-contract-20260929/results.jsonl.manifest.json`。

| 结果 | 基线 | 候选 |
| --- | ---: | ---: |
| 结构有效 | 21/24 | 23/24 |
| coverage空引用影响的请求 | 2/24（4行） | 0/24 |
| 纯动作误用field_state | 1/24 | 1/24 |

自动checker未报其他已编码语义断言失败，但不能当全面语义通过。人工复核仍见候选把“不保存”单独写成coverage行（虽有引用）、将一般缺值来源标为user-answer、多余的约束表达；基线也有禁止项coverage、泛化记录类型被备成值等问题。保留完整输出，恢复2.2仍开放。纯动作的工具completion说明与system对非值结构结果的描述尚需专门核对，未在本轮混改。

局部采用coverage字段说明，因为它与现有合同一致、未减少目标值/禁止约束，且固定输入及真实任务显示减少该结构错误；不据此采用其他措辞或关闭完整PLAN评测。

## 未采用的参数假设

此前两种字段剪枝无稳定收益，见[菜单参数审计](../2026-09-29-jev-menu-parameter-audit/REPORT.md)。本轮额外只改goal.outcome、把重复值留在原intents/values/对象条件中，54次固定输入：baseline18/27、候选15/27。菜单仍无改善，普通输入3/3退为0/3；没有采用，也没有把手工改述作为PLAN能力证据。原始在`raw/jev-goal-factor-20260929/`。

## 检查与边界

- 单位反例修改前1失败/18通过；删除拒绝后context/controller/agent共319通过。
- 浏览器双布局修改前单form通过、双form失败；修改后整个观察文件29通过。
- 最终全量单位/契约1047通过、5跳过，构建通过；日志在`raw/jev-coverage-contract-20260929/final-*`，按日志单列，不代替模型任务。
- 独立审查未发现这两项增量的可证实缺陷；独立验证267单位、双布局2浏览器通过。工具说明对照变量及分母已独立核验，未重复收费调用。

最终版本另跑真实菜单两种实现各3次，1/6正确，5次在第二步失败；见`raw/jev-coverage-contract-20260929/menu-final*`。没有将多form成功泛化到动态菜单。

参数6/9、对象5/8、恢复0/10；2.4的多form入口子问题修复，动态菜单及完整3.x出口未关闭。新留出、Agent/JEV完整矩阵、Gate On、Bocha、远端新节点观测和真实业务均仍待验。未统一重启、未提交、未部署。
