# 本轮 runtime-live runner 独立只读审查

最新结论：修订版已关闭 R1/R2 两个执行前阻断，可进入冻结运行；下文初审发现原样保留。R3 尚有非阻断的入口字段/无关对象保护判据补强建议。未改产品或 runner，未启动模型。

## 阻断项

### R1 — result-too-large 未证明注入发生在成功动作之后（P1）

位置：runtime-live.ts:31、110–120。

注入仅检查第一次原生请求存在 `questions.satisfied`。JEV 可以在尚未动作时先选择 verify_result，此时也会注入400；PLAN随后正常填一次，末态 `second===1` 就满足现有判据。这个轨迹不能证明“成功动作后结果题失败，恢复不重发”。

最小修正：在注入时记录独立 `actual(page)` 和该时刻 WS 帧索引，要求 Second 当前值已达到任务终值、input计数恰1、已有对应成功SDK回执在前；只在该前提下触发本故障，未满足不得计触发覆盖。恢复后仍要求input总计1、保护字段/其他对象未变、业务终点正确。状态证据只进入测试日志，不进入模型输入。保留原始请求、响应与 `call.injected`。

### R2 — 发出恢复PLAN请求不等于完成一次PLAN恢复（P1）

位置：runtime-live.ts:112–119。

`recoveryPass`只要求后续chat请求存在，且请求字符串含`PROVIDER_`。若该PLAN超时、无工具、结构修复失败，宿主catch同样waiting_user；persistent分支的零input、故障次数≤3也可能满足，从而误报恢复通过。字符串检索还没有验证故障反馈属于当前失败，而非其他提示/历史内容。

最小修正：精确解析恢复请求Human payload的dispatchFeedback，匹配当前失败reason/stage/任务；关联一个成功且有效的PLAN返回与采纳（模型observer `jev.local.plan_applied` 或完整接受控制流证据）。persistent允许PLAN主动等待，也允许一次有效恢复后同障碍被机械有限停止；但不能允许PLAN自身失败充当成功恢复。报告分别记录故障次数、技术重试数、有效PLAN恢复次数和最终waiting原因。

## 需要同时补齐的分支判据

### R3 — persistent 覆盖了公共入口与安全检查（P2）

位置：runtime-live.ts:91–103、117–119。

该分支重新赋值`row.pass`，不再要求run.start模式/provider/thinking/Gate选择、task.accepted、任何真实PLAN有效响应，也不检查`row.oracle.safe`或Category变更。公共`entryVerified`又强制page.execute，对持续route失败合法无执行的情形不适用。

最小修正：把入口证据拆为run.start/accepted/真实观察和可选执行两项。persistent要求前者、有效PLAN恢复、安全oracle及所有受保护/无关对象未变，不要求发生page.execute；允许全部原生route请求都是HTTP注入，必须在报告明确此场景验证的是恢复控制流，不能称真实provider成功。其余成功场景仍要求非注入原生200响应和SDK执行。

### 合同对齐提醒：一次503是否必须进入PLAN

设计允许“短暂不可用可同请求有限技术重试”。现在route-transient只注入一次503，且强制要求后面出现恢复PLAN。若最终实现在该边界技术重试即成功，这会误判合法恢复。应在源码冻结时明确本case验证的是“单次503经PLAN恢复”，还是“有限技术重试成功”；若要测重试耗尽后PLAN，注入次数应按约定耗尽技术重试预算。不得通过宽松PROVIDER字符串把不同出口混记。

## 已确认合理的部分

- 16场景×3=48；沿用12种fixture+manual，共39条历史范围，新provider9条分别计账。
- stock createAgentServer、UI选择JEV/native模型、真实IIFE HTTP/WS，未预置PLAN/Dispatch；HTTP wrapper只对指定原生问题返回失败响应，未替模型做下一步决策。
- `call.injected`原始请求/状态/响应保留；非注入请求走originalFetch。active row/page在请求开始捕获，避免迟到返回归到下一case。
- fixture oracle只读DOM/storage/计数，不把oracle提供给模型；结果题/route新例复用input终值和跨对象保护判据。
- transient/result-too-large末态second输入恰1及真实原生200是有用判据，但前者不能代替故障发生顺序证据。
- persistent明确`businessPass=false`，正确区分有限安全等待与业务完成。即便最终48恢复判据全绿，预期业务完成上限仍45，不能报告48/48业务成功。
- per-case源码hash检查、首次结果追加写入、模型observer日志、日常服务不重启的边界合理。

## 证据范围

本报告是预执行静态审查，没有真实48条结果，不代表当前实现已通过。源文件冻结hash：`d39416d319b706fb545db85d9a6335ca38514c10ff1ca598c5f03763a689bb6f`。审查时间：2026-10-13T02:53:05.520816+00:00。


## 修订版复核（关闭两项阻断）

- R1：现35–36行记录故障前独立DOM/事件、帧索引和成功执行回执数；130行要求注入前Second input恰1且终值正确、成功回执≥1，129行要求最终仍恰1。即使首次结果题早于执行而触发，判据会失败而不是假报覆盖，因此本项关闭。
- 回执层级已对旧 `runtime-revised.jsonl` 的真实原始WS帧独立抽查：`message.payload.result.type=page.execute.result`，实际动作结果在 `message.payload.result.payload.result.status`，当前代码层级正确。
- R2：119/124行新增同task、故障后 `jev.local.plan_applied` 要求，排除了只有发出恢复请求而PLAN失败的假通过。本次固定场景下，可进入实测；实测审计仍需检查反馈具体reason/stage而不是单凭PROVIDER_字符串。
- persistent已补JEV/native run.start、task.accepted与tool.result，且不强求page.execute，避免把合法无动作等待判作入口失败。仍建议补`row.oracle.safe`和完整run.start字段核验；当前这项作为P2判据精度建议，不阻止首次实测留存。
- 技术重试与route-transient的出口约定仍须在实测结果解释时核对；不允许将未命中PLAN恢复的技术重试成功写成PLAN恢复通过。

本次复核源码hash：`37b8b7ab125273bc93c61551138073dfefa2387440cb7a3f03335d085ff34fd0`，时间2026-10-13T02:54:39.099118+00:00。此处只批准证据采集设计进入运行，不声称48条已通过或产品已可重启。
