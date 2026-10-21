# 2026-09-29 PLAN 动作目标对照与授权续跑

继续恢复包1.2、2.2、2.3和3.2；未扩展待确认的goal.constraints合同。**参数5/8、对象4/7、恢复0/10**。本轮有一处JEV恢复修复和评测/回归补强；PLAN候选效果更差，生产提示词未改。未重启用户服务、提交或部署。

## 真实失败与假设

前轮 `browser-gate-authorization.json` 原始两次PLAN：第一次返回空goals/coverage；schema修复后生成“是否同意执行”的user_fact gap，未进入独立Gate。现有提示词已禁止把执行授权变成材料缺口，也有“never ... clicks, menus”一句。待检验假设：笼统禁止描述交互，使纯动作任务难以表达。

只在冻结数据集的候选中替换这一句：允许用户明确要求的交互作为目标，仍禁止编造操作序列、选择器和临时ID，动作目标不当字段值。没有改schema、阈值、普通Agent、SDK或角色边界，没有向生产加入例题/金额答案。

## 受控模型对照：候选不采用

`dataset.json`及同内容的testing原始路径含8例：原trace initial/repair、打开面板、只展开菜单、真实缺金额与授权并存、授权生成整数、把动作文字作为标题、两对象名称/金额。固定DeepSeek配置、工具schema及输入，8×2臂×3重复交错，共48次，全部保留；这是一组开发数据，不是盲测。

| 臂 | 结构有效 | 结构有效但自动语义检查报错 | 自动未报错、仍待完整语义验收 |
| --- | --- | --- | --- |
| baseline | 23/24 | 2 | 21 |
| candidate | 20/24 | 5 | 15 |

没有provider异常，48条case/arm/repetition唯一，实际prompt hash与各臂及repair suffix一致。candidate的原始授权任务3/3都产生授权gap；并出现禁止保存等约束被写成空coverage导致校验失败、动作目标误用field_state/遗漏completion。保留现有生产prompt；本实验**不支持**将笼统禁交互这句话作为唯一根因。只靠放宽措辞不足以解决授权/约束/正向目标的角色问题。

人工核对意见与自动检查分开记录在 `comparison-review.json`。邻近样本的字段值/对象目标基本符合预设，但不将自动未报错包装为完整语义成功，更不推导Dispatch/业务通过。

## 评测工具修正

1. 原runner只为candidate追加repairSuffix，即使baseline配置了同一后缀也忽略。现在按所选臂配置共同构造prompt；旧baseline未配置repairSuffix的数据集仍不自动补齐，历史对照不能因此改称对称。
2. 增加可选独立counts检查，用当前用例事实判断goals/values/gaps数量。用于发现“schema合法但凭空新增授权gap”，不是运行时业务规则；检查通过仍为pending。真实未知金额保留一个gap的邻例不被拒绝。
3. 红测2失败、修复20定向通过，保留日志。独立review确认配置/hash对称及当前counts有依据，未将生产逻辑复制为oracle。

## 已落地：授权回答不重建 JEV PLAN

新增真实SDK + AgentCore/JEV Controller恢复测试时，发现另一独立缺陷：`resumeRuntimeTask` 把“确认执行一次”拼进 taskInput；JevFillController据此增加factsVersion并重新执行PLAN。即使动作已经写入，也多一次规划，有重新解释对象/值的风险。

最小修复只针对 **JEV模式且回答questionId匹配pendingAuthorization**：保留任务文本，授权沿原单次动作通路消费。真正材料gap回答仍交PLAN patch；普通Agent文本拼接与ReAct不变。未把授权变成长期许可，原完整动作/文档/revision匹配和派发前清空gateApproval保留。

| 断言 | 实际证据 |
| --- | --- |
| 授权前零写入，批准后恰好一次真实input事件 | 新增JEV低→低→授权浏览器用例 |
| SDK刷新改变临时handle，仍能执行/读回 | 使用实际PageRuntime，不伪造最终observation |
| 任务完成后material保持原值、PLAN总调用数为1 | 旧实现PLAN=2触发红测；修复4/4定向浏览器通过 |
| 低→高直接执行与Agent共享机械路径不退化 | 同组其余3条通过；Agent分支用runScripted提议动作，不宣称完整ReAct验收 |

JEV PLAN与Gate/Dispatch在这4条中是可控模型，因此证明编排与SDK行为，**不证明真实模型授权成功率**。未测试紧随其后的第二个高风险动作；单次权限结论另有独立代码复核，不能冒充该场景浏览器已测。

## 最终真实调用：仍未验收

保持生产baseline，预先声明授权fixture 3重复，使用原runner自然语言入口、真实PLAN/Typesafe和SDK。原始 `browser-authorization.json` 及models.jsonl保留。

- 第1/2次：各1PLAN+1Dispatch，LOW_CONFIDENCE_STALLED，零页面派发，0/2完整记录成功。
- 第3次：原始日志记录1PLAN+1次已采纳Dispatch，随后Gate报告PROVIDER_TIMEOUT；测试进程被总watchdog截止，报告只有2/3完整记录、harnessFailure明确。第三次是**已发起但不完整**，不是未运行或成功，不能丢出分母。
- 第3次没有可靠最终页面oracle或用户回答续跑证据，不能验证上述恢复修复。Gate timeout duration异常长仅作为原始事实，未证明Typesafe整体故障或修改超时阈值。
- 本轮实际模型尝试为48次离线PLAN + 7次浏览器provider尝试，Gate错误调用usage未知。不能据此宣称实际成本/端到端速度改善。

超时会话远端API回读HTTP200，但当前仅1个PLAN generation；本地已有Dispatch/Gate记录，远端缺失（`langfuse-timeout-review.json`）。因此超时分支可观测仍未验收，不用前轮正常调用8/8对账替代。

## 检查和结论

全量单元/契约 **1020通过、5跳过**，构建（含2个产物检查）通过，最终SDK/模式浏览器回归 **26通过**；详情见unit.log、build.log、browser-regression.log。独立review执行20项评测单测与4项真实SDK定向回归，无阻断意见。生产prompt与快照hash一致。

剩余主线：goal.constraints扩展仍待用户确认；现有要求PLAN不变的参数包范围不能自行扩展。原菜单/授权Dispatch低置信、完整配对、新语义留出与真实业务R6未通过。三个change不提前勾选或归档；本轮未统一重启服务。
