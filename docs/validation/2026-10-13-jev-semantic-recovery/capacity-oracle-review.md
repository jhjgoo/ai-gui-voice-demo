# 结果题容量恢复 oracle 独立复核

审阅日期：2026-10-13。仅核对本轮 `runtime-candidate-v2-r1.jsonl`、`r2.jsonl`、`r3.jsonl` 各一条 `result-too-large` 与对应 models 日志，不修改原始数据、产品或旧 runner。

## 原判与当前合同判断

三条原始 `row.pass=false` **原样保留**；三条原始 `businessPass=true`、`ready_for_submit`、独立 DOM oracle correct/safe 均为 true。按当前已生效的容量恢复合同，三条可另记 **容量恢复与完整业务合同通过 3/3**，明确这是有理由的独立重判，不是删失败、改阈值或以业务成功抹去未经验证的路径。

原 runner `large-repeat-runtime-live.ts:128–145` 将 route-transient、route-persistent、result-too-large 共用 `recoveryPass`。其中 `recoveryFeedback` 必须在失败后的 PLAN 请求内出现字符串 `PROVIDER_`。三条实际内部容量恢复已经完成，所以没有未处理 provider 障碍需要 PLAN 接收；失败后的 PLAN 是正常批后新观察复核，故 `recoveryFeedback=false`。原 `row.pass` 唯一未通过项正是这个额外路径要求。

## 已有合同依据

- 参数 change `specs/jev-dispatch/spec.md` 的 **Expanded result questions exceed provider capacity** 明确允许在同一新鲜 snapshot 收集原命题的独立有界请求，只禁止缺失、过期或失败答案变完成，没有要求每次超限必须退出 Dispatch。
- 同文 **Reversible capacity recovery yields an uncertain result** 只在聚合 **unknown** 时要求沿 PLAN reconciliation；本组三次聚合均 satisfied，不能套用 unknown 出口。
- 参数 design 2026-10-13 容量节允许 INPUT_TOO_LARGE 后采用可逆表示逐题完整聚合；unknown 回 PLAN、子题失败保留真实错误。恢复 design 的容量成功边界明确“原请求成功或全部容量子题成功并形成有效决定”才是整阶段恢复。三条均符合后者。

因此恢复路径验收应按实际状态区分：完整有效聚合可以继续任务并进行通常批后 PLAN；unknown 或未恢复错误才需携带对应障碍回 PLAN。不得为满足历史断言额外增加无用的 provider-recovery PLAN。

## 三轮逐项证据

| 轮次 | 原容量错误 | 四子题 Noul：满意 / 不满意 / 保护满意 / 保护不满意 | 独立执行和结果 | 后续 PLAN | 原判 / 合同重判 |
| --- | --- | --- | --- | --- | --- |
| 1 | 一次明确记录的 400/max_tokens_exceeded 注入 | .94 / .08 / .89 / .04 | Second=AX-09，只 input 一次；First=KEEP；不保存、Category不变；动作句柄新鲜且有成功 receipt | 新观察后 complete | false / 通过 |
| 2 | 同上，一次 | .92 / .08 / .86 / .04 | 同上 | 新观察后 complete | false / 通过 |
| 3 | 同上，一次 | .92 / .08 / .90 / .04 | 同上 | 新观察后 complete | false / 通过 |

每轮 HTTP 顺序均为真实初始 PLAN、真实工具题、真实参数题、注入的多命题容量错误、四个真实原生 JEV 子题、真实终点 PLAN。四个子题恰好覆盖原请求的四个命题，逐题内容与原命题逐值相同，同轮子题 state 完全相同；无丢题、改命题或途中执行。各轮 models 日志分别记录 `execution.readback businessReadback=satisfied`、verification 应用和新 PLAN complete，frameAudit 有三次 SDK observation、一次且仅一次实际 action 与匹配 receipt。

每轮仍计七个 JEV 调用（含故障请求）和两次 PLAN，四个容量子请求不可合并成一个计数。没有改 .8/.2 阈值。错误响应是**故障注入**，不是自然大页实际超限发生率；真实子题恢复质量与故障链可验，但不能称该小页是大型输入容量证明。

## 重判边界

此结论只适用于以上三条 result-too-large。普通服务持续失败必须保留其 PLAN 恢复/等待合同；真正大页 PARAMETERS_DECLINED 后 waiting_user 不能计为业务完成。其他失败与未执行项不因本复核改绿。原判字段、原始 HTTP/事件、重判理由须在汇总并列呈现。

新增 `resume-edge-runtime.ts` 的 amendment、过期回答两类三轮已排入真实验证，先前 5.4 覆盖缺口有对应方案；尚在运行，只有实际完成并审阅原始问答/版本/SDK后才能关闭该项。
