# 服务故障恢复与容量分题的完成边界修订

本次承接独立审查 `service-fault-independent-review.md` 的 P2：首版在每个 provider HTTP 成功时清除同 stage 服务故障。容量回退的 A 子题成功、B 子题持续503时，下一轮 A 的成功会清除 B 所属 result_check 阶段的旧故障，导致无进展重复恢复。

恢复身份继续使用 progress/stage/model/reason，绝不加入 propositionId。仅调整成功清除时点：普通单题或完整原请求成功保留原清除行为；有 propositionId 的容量 HTTP 不清除阶段故障。真实 `decideLocalTool` 完成全部分题校验、聚合并返回带 result 的 verification 或 return_plan 后，AgentCore 先核取消/terminal，再清除该 result_check 阶段的服务障碍。因此业务结果 unknown 或限制违反不妨碍服务阶段成功；缺答、抛错、stale、取消不会走该完整结果出口。

路由成功仍立即清自己的 route 阶段，后续 arguments 失败不改变这一事实；反过来，成功 route 不清 arguments 旧失败。原始完整 request 的输入错误身份、providerFailures 缓存和次数预算不改。完整相对 v3 差异见 `service-fault-capacity-agent.patch`，最终哈希见 `service-fault-capacity-freeze.json`。

新增运行入口合同：

1. 真实容量分支原多题 INPUT_TOO_LARGE → A200 → B503，两次同 B 故障后等待，无动作/假完成，PLAN只有原有一次恢复。首版明确红灯：B实际3次而非2次。
2. 第1轮 B503，第2轮全部child有效但业务unknown，第3轮新B503，第4轮全部child成功：允许新故障恢复且最终完成。没有把 HTTP 部分成功或业务满足混同为服务阶段成功。

`service-fault-capacity-red.log`：61通过、1失败。`service-fault-capacity-green.log`：四文件141/141通过，覆盖原服务近义改写、页面/执行进展、成功后新故障、跨stage隔离、不同reason与输入超限改材料。`service-fault-capacity-typecheck.log`：tsc exit0。新增fixture最初使用过宽string的类型错误单独留在 `service-fault-capacity-typecheck-initial-failure.log`，只收窄fixture可选模型类型后通过。

首版139检查、旧全量工程和 v3 真实任务都不冒充本修订版证据；全部保留。当前没有新增真实模型调用或重启。独立复审及主线程最终全量工程/63真实流程另行记录。
