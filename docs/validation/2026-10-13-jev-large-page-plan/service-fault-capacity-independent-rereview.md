# 服务故障容量分题恢复：独立复审

结论：旧审查 P2 已在本次冻结版本解决，未发现新的阻断项。该结论限定为恢复控制流及定向测试合同，不代表真实模型或业务任务验收。复审只读产品源码与现有执行证据，没有修改产品、调用模型或重跑测试。

## 冻结与原发现

当前五个源文件/测试文件的 SHA-256 均与 `service-fault-capacity-freeze.json` 相符。AgentCore 为 `0a25dd9be6bab02cebd8ffb8210f2f52d011d0ac13431e51298760ad5b985ab1`。

旧 `service-fault-independent-review.md/.json` 保留不变；其 P2 是同一结果阶段中 A 子题成功清掉 B 子题持续服务失败的恢复记录，从而重复回 PLAN。本次新增红例在旧实现上得到 B 失败 3 次，断言应为 2 次：`service-fault-capacity-red.log` 为 61 通过 / 1 失败，确实复现该机制。该复现不依赖原始整题输入超限错误被缓存；每轮整题超限后进入分题路径即可触发。

## 源码核查

- `src/server/agent.ts:1799` 仅在没有 `propositionId` 的完整 HTTP 请求成功时清当前阶段的服务故障。容量子题成功不再单独清理。
- `src/server/agent.ts:1876` 先检查取消和终止；第 1879 行仅在 `result_check` 的完整 decision 携带 `result` 后清理。Dispatch 收齐、检查新鲜度、校准模型并验证全部原题之后才返回此类 decision。缺答、部分失败、取消、过期或 blocked 不能通过这条清理路径。
- 完整结果为 unknown 或 constraint violation 时仍携带 `result`，因此技术服务恢复可以清障碍，业务结果则继续走既有 PLAN；没有把业务满足当作服务恢复的必要条件。
- 故障身份仍使用 progress / stage / model / reason，不引入子题 ID 或新的恢复次数上限。页面事实变化和成功 SDK 执行仍能更新 progress；route 成功不能清 argument/result 阶段的障碍。
- 变更局限于本地 JEV 恢复控制流；Gate、普通 Agent 的决策机制和 SDK 执行规则没有新增分支。

## 正反证据

| 合同 | 独立复审所见证据 |
| --- | --- |
| A 子题成功、B 持续 503，第二次同障碍停止 | runtime 第 630 行新增测试断言 B 失败 2 次、A 成功 2 次、PLAN 2 次、waiting、无 outcome、无动作；红例失败后新版通过。 |
| 全部分题成功后，新故障重新获得恢复机会 | runtime 第 650 行相反例：第 1 轮 B 失败，第 2 轮完整结果 unknown，第 3 轮新 B 失败，第 4 轮完整成功；断言四轮、两次失败、六个成功子题，最终 ready_for_submit。 |
| 有进展时仍可恢复；阶段隔离 | 保留的页面事实变化、SDK 成功执行、完整请求成功后新故障、route/argument 隔离、各服务原因及输入错误合同均在绿色执行内。 |
| 部分结果不能应用 | local-capacity 中 stale / cancel / missing / model / capacity 分支及 unknown / violation 测试包含于同一次绿色执行。 |

`service-fault-capacity-green.log` 记录 local-runtime、jev-agent、common-gate、local-capacity 四文件共 141/141 通过。冻结记录声明类型检查 exit 0，`service-fault-capacity-typecheck.log` 无错误输出；最初夹具字符串类型错误另存，未混入成功证据。

局限：上述是 AgentCore harness 与源码证据，没有新增真实 HTTP 或整体验收。是否消除实际 v3 同故障循环，仍由主线程冻结后的真实 runtime 证据确认；本复审不扩大该结论。
