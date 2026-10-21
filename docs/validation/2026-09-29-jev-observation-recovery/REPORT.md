# JEV 拒选与异常调用观测修复（2026-09-29）

承接恢复包2.3、参数包2.3/3及TCON-JEV-06/09/10。**本轮修复两个已复现问题，完整任务验收仍未完成。** 参数/对象/恢复三个change仍5/8、4/7、0/10；未扩展待确认的goal.constraints材料合同，未改PLAN提示词或JEV采纳阈值。

## 1. 高置信拒选被错误标为低置信

当前真实AgentCore→provider adapter→观测路径的受控响应中，`candidate_feasible=none`、概率1，`next_action=c0`、概率1。controller先接受可行性题的none，返回NO_CANDIDATE并重新观察；这是正常拒选，不是概率不足。

`readableJevOutput`却把所有未通过联合采纳的next_action统一写成LOW_CONFIDENCE。该日志会夸大“低置信”的数量，混淆“模型明确认为动作不适用”和“模型不确定”。**它不解释此前真实菜单概率约0.6的失败，更不意味着实际低置信问题已修好。**

最小修复：只有next_action被达到原`.8/.2`门槛的none挡住时，观测reason改成NO_CANDIDATE，adoption为not_dispatched_no_candidate。低置信none仍为LOW_CONFIDENCE；原controller执行判断完全不变。修改只落在JEV日志格式化函数，普通Agent提示词、SDK、Gate及动作选择未改。

验证：两个AgentCore链用例，概率`.94`拒选在旧代码失败、`.6`邻例仍通过；修复后均通过，且都零派发、等待用户、无ReAct接管。[红测](refusal-red.log)、[定向结果](focused-green.log)、[前代码](agent-before.ts)、[后代码](after/src/server/agent.ts)。

## 2. benchmark超时退出可能截断观测上传

原benchmark在普通run timeout及总watchdog到期时会`process.exit(2)`，未等待异步Langfuse请求完成。真实子进程回归启动Chrome/SDK、挂起本地HTTP PLAN响应、延迟OTLP确认：旧进程退出时已发起2条上传，确认数为0；修复后等待确认再退出。

两个退出位置复用已有ModelObserver.flushAll，另设**固定2秒收尾宽限**，独立于LANGFUSE_INGESTION_TIMEOUT_MS。超过宽限会输出remote trace may be incomplete警告并继续退出，不能为了观测把硬截止无限延长。正常产品运行时的provider超时和决策预算未改。

首次修复直接await flushAll；独立审查指出它受可配置遥测超时拖延，新增fake-timer反例复现后修正为有界等待。[初始红测](shutdown-red.log)、[宽限红测](grace-red.log)、[审查及处理](review.md)。真实子进程检查覆盖普通1秒任务timeout，硬watchdog复用同一已测有界函数并已核对调用位置；**没有把它写成已实际等待61秒触发硬watchdog的E2E**。该宽限只能等待已排队的上传，不能挽救SIGKILL、进程崩溃或尚未生成的观测。

这证明测试进程有截断风险，不证明历史Langfuse缺节点都源于同一原因，也没有证明Typesafe整体故障。[官方短生命周期flush说明](https://langfuse.com/docs/observability/features/queuing-batching)与此一致；本项目继续复用现有HTTP观测实现，未引入新SDK或依赖。

## 3. 真实Langfuse回读：四个受控分支

[探针](observe.mts)使用真实Chrome/SDK/AgentCore/provider HTTP适配器及真实Langfuse上传、CLI回读；PLAN使用FakeToolCallingModel，provider由本地HTTP故障服务控制。仅隔离fixture使用250ms超时；未修改.env或生产配置。**这验证传输、归类和观测，不验证Typesafe模型决策能力或服务可用性。**

| 分支 | 本地HTTP请求 | 远端JEV generation | 真实SDK动作 | 观测与结果 |
| --- | ---: | ---: | ---: | --- |
| timeout | 1 | 1 | 0 | ERROR / PROVIDER_TIMEOUT；等待，输入保留，responseAvailable=false |
| malformed | 1 | 1 | 0 | ERROR / PROVIDER_MALFORMED_RESPONSE；等待，无假响应 |
| refusal | 2 | 2 | 0 | 观察一次后仍拒选；两条next_action均NO_CANDIDATE |
| no-call | 0 | 0 | 1 | 确定性将Name改为Nora，独立读回成功；没有伪造JEV generation |

此外四个场景各有一个受控PLAN generation，共8个远端generation。8/8 ID唯一、input/output与本地记录逐项相等、都有endTime，无分页遗漏；完整记录和trace ID见[对账结果](reconciliation.json)、`remote-*.json`、[实际动作/读回](controlled-results.json)。不能把这4个受控PLAN称为真实LLM调用。

第一次harness错误要求refusal只能调用一次，遇到现有观察重试后失败；实际发生2次请求，无SDK动作。修正为允许重新观察且如实记录请求数，未改产品。前版`before-controlled*`和`before-observe.mts`保留，未将它计为完成用例；本轮前后两批共8次本地受控JEV HTTP请求、7次受控PLAN响应，无新增收费Typesafe/主模型请求。坏响应分支保留错误类别，不保存被adapter拒绝的原始非法响应体；不宣称该错误体完整可见。

## 4. 验证、范围和下一步

- OpenSpec严格校验16/16、迁移核对77份计划/4份背景/600条本地链接通过；文档校验不计产品通过。
- 最终全量单元/契约：**1024通过，5跳过**；构建含2项产物检查通过。前一轮40项、后续323项定向检查及全部失败记录保留。见[unit-final.log](unit-final.log)、[build-final.log](build-final.log)。本轮未重跑完整浏览器套件；上述子进程回归和四个真实SDK探针是本轮浏览器证据。
- 生产变更仅JEV观测标签；benchmark改变收尾时序，任务自身耗时记录位置不变。前后快照及66份源码hash可核验，不以同一HEAD代表同一版本。
- 恢复2.3仍开放：真实PLAN patch、完整B/Gate组合和生产异常矩阵尚未全部闭合。正常菜单/完整多对象、成本效率及业务R6问题没有被本轮观测修复解决。
- 菜单失败的候选和展开事实均已提供，此前参数措辞试验不能解决全部失败；目标约束在材料/投影间丢失的证据仍在。新goal.constraints合同待用户确认，不越过参数包要求PLAN不变的范围；不降阈值、不用业务词表放行。
- 未统一重启用户服务、提交或部署。原脚本按执行时`.logs/jev-observation-recovery-20260929/`路径归档；新回归测试已在tests目录，可直接运行。
