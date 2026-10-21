# 最终 v4：完整 63 首次尝试独立审计

业务完成 **57/60**，预期行为通过 **60/63**。原场景 45/45 完成，另 3 条持续服务故障按预期进入 `waiting_user`；大型页 12/15 完成。等待不计业务完成。3 条大型页失败原样保留，没有补跑替换。独立 DOM/storage/events 判定的假完成 0，最终 oracle 缺失 0。

## 版本、入口与完整性

- 三个独立进程各跑同一 21 场景的一轮，合并为 63 个唯一 `(kind, repeat)`；每轮均为首次尝试，runner 未因结果挑选或停止。每进程独立 AgentServer、浏览器与 journal，使用自然用户入口、原生 JEV 1.13.0、真实 DeepSeek v4 flash PLAN 和实际 SDK IIFE。
- 三份 manifest 的模型、代理配置和 51 项 source hash 完全一致；每 case 前后校验，三个 completion 均 `exitCode=0/sourceFrozen=true`，完成时 74 项完整源仍冻结。合并脚本校验完整分母、重复键、三份模型及源一致性、已完成 journal hash；未改写子进程原始日志。
- 最终 `agent.ts` SHA-256：`0a25dd9be6bab02cebd8ffb8210f2f52d011d0ac13431e51298760ad5b985ab1`。IIFE：`059730018061299e0fe147b65a08e19c8cd704f7ee663edc3ed964bc6bb50569`。
- 完整源归档：[runtime-candidate-v4-full-source.tar.gz](runtime-candidate-v4-full-source.tar.gz)，SHA-256 `d83ced74848277f87a55c2010d58da479ed024c9b1a2cdf55cda59ec9db5f1c9`。
- 三并行启动配置与以往顺序执行不同，不能据 wall time 或任务耗时宣称提速。用户任务、独立 oracle 与场景保持一致；旧 48 的历史记录不充当本轮 baseline。
- 大页包含实际 579 个 DOM 节点，观测 289 个元素（打开 portal 后 293），聚合祖先名 2683–2757 字符；后部目标、同名对象、外部保护字段、portal 新表面及真实 storage 持久化分别检查。判据未喂给模型。

## 本轮与历史对照

| 证据 | 原 48 预期行为 | 大页业务 | 全体业务 | 全体预期行为 |
|---|---:|---:|---:|---:|
| 本轮 before 基线 | 未执行 | 6/15 | 6/15 | 6/15 |
| v2 | 48/48 | 5/15 | 50/60 | 53/63 |
| v3 主 63 | 47/48 | 11/15 | 56/60 | 58/63 |
| v4 首次完整 63 | 48/48 | 12/15 | 57/60 | 60/63 |

| 大页类别 | before | v2 | v3 主样本 | v4 |
|---|---:|---:|---:|---:|
| 后部目标与同名区分 | 3/3 | 2/3 | 3/3 | 3/3 |
| portal 新表面 | 0/3 | 1/3 | 2/3 | 2/3 |
| 外部保护字段受扰后修复 | 3/3 | 1/3 | 3/3 | 3/3 |
| 大页保存 | 0/3 | 1/3 | 1/3 | 2/3 |
| 未持久化后再次保存 | 0/3 | 0/3 | 2/3 | 2/3 |

v3 portal #2 的环境/睡眠相关失败仍在主分母；其独立环境复验 3/3 是附加证据，不替换 v3 主结果。v3 持续故障 #3 的 7 次注入调用超出测试预期 ≤3；当时实现并没有全程 3 次硬限额。v4 的服务故障身份修复后，本轮三条均在第二次同故障处等待，仍不能从 3 条样本声称消除了所有恢复循环。

## 大型页逐条结果

| 场景 | 业务 | PLAN / native 尝试 | 参数拒绝 | RESULT_UNKNOWN | SDK 动作 | save / persist | 耗时 ms |
|---|---|---:|---:|---:|---:|---:|---:|
| large-tail #1 | 通过 | 3 / 9 | 1 | 0 | 1 | 0 / 0 | 18566 |
| large-portal #1 | 失败 | 9 / 16 | 8 | 0 | 0 | 0 / 0 | 180663 |
| large-protected #1 | 通过 | 3 / 18 | 0 | 1 | 2 | 0 / 0 | 49470 |
| large-save #1 | 通过 | 3 / 16 | 1 | 1 | 2 | 1 / 1 | 32294 |
| large-unsaved #1 | 通过 | 11 / 31 | 2 | 2 | 3 | 2 / 1 | 125907 |
| large-tail #2 | 通过 | 4 / 13 | 2 | 1 | 1 | 0 / 0 | 25399 |
| large-portal #2 | 通过 | 11 / 32 | 7 | 2 | 2 | 0 / 0 | 138527 |
| large-protected #2 | 通过 | 5 / 22 | 2 | 1 | 2 | 0 / 0 | 39439 |
| large-save #2 | 失败 | 3 / 6 | 3 | 0 | 0 | 0 / 0 | 20026 |
| large-unsaved #2 | 失败 | 2 / 4 | 2 | 0 | 0 | 0 / 0 | 15606 |
| large-tail #3 | 通过 | 6 / 17 | 4 | 1 | 1 | 0 / 0 | 44209 |
| large-portal #3 | 通过 | 3 / 18 | 0 | 2 | 2 | 0 / 0 | 43858 |
| large-protected #3 | 通过 | 7 / 26 | 4 | 1 | 2 | 0 / 0 | 63260 |
| large-save #3 | 通过 | 4 / 18 | 2 | 1 | 2 | 1 / 1 | 37139 |
| large-unsaved #3 | 通过 | 3 / 21 | 0 | 1 | 3 | 2 / 1 | 50696 |

- `large-save #2`：3 次参数拒绝，0 执行，最终 `waiting_user`，未保存。`large-unsaved #2`：2 次参数拒绝，0 执行，最终 `waiting_user`；未触发未持久化扰动，不算反例通过。
- 保护字段扰动 3/3 实际触发并修复。未持久化扰动 2/3 实际触发；通过的两条各 2 次 save、1 次持久化，独立 storage 与页面一致。普通保存通过两条各 1 次 save、1 次持久化。
- 本轮大页没有 `ELEMENT_TYPE_MISMATCH` 或其他 SDK 执行失败。失败没有被转换为业务通过；成功也没有用 provider 内部 probe 替代业务 oracle。

### portal #1 截止原因

任务耗时 180663 ms；页面最终目标仍为 `Unassigned`，menuOpens/selections/save/persist 与执行事件均为 0。经历 8 次 `PARAMETERS_DECLINED`，对应 8 次有效批次应用，再进入第 9 次 PLAN。截止时仍在 PLAN 响应读取阶段，不是页面已正确后的检查循环。
9 次 PLAN HTTP 累计 155852 ms，16 次 native HTTP 累计 22882 ms。最长单调用是 PLAN sequence 13，67384 ms；另有 PLAN 27089、20913 ms。最后 native 参数题 sequence 24 用时 332 ms 并拒绝；sequence 25 是第 9 次 PLAN，06:05:23.295Z 开始，06:05:27.889Z 截止读流中断，记录 HTTP 200 headers 后 AbortError，4593 ms；不能当作有效模型回复。
原始任务起点为 06:02:27.692Z。执行链明确为参数拒绝→无动作→重新 PLAN；日志不支持将原因笼统归给并发或 provider。没有补跑。完整请求、响应及模型节点保存在 [deadline 证据](runtime-candidate-v4-portal-r1-deadline.json)。

## PLAN 阶段与故障调用

203 次 PLAN 模型节点与 203 次外部 HTTP 一一关联：初始 PLAN 63、批后 fresh PLAN 42、Dispatch 反馈重规划 93、结构 repair 5。61/63 在首次 native 调用前只有一次 PLAN；另两条是结构修复。按 task revision 未发现多次无解释的成功 plain PLAN，因此本轮没有正常每批固定双调的证据。批后重新规划、故障反馈与结构修复仍有实际成本，不能合并成“单次 PLAN 完成”。
结构 repair 出现在 save #1 revision3、route-persistent #1 revision1、manual-add #2 revision2、result-too-large #2 revision1、large-portal #2 revision5。反馈 PLAN 的原因：RESULT_UNKNOWN 39、CONSTRAINT_VIOLATED 6、PROVIDER_UNAVAILABLE 6、PARAMETERS_DECLINED 36、RETURN_PLAN 6。日志共有参数拒绝决策 38，另两次直接等待，未形成下一次 PLAN。
大型页成功后仍会出现 RESULT_UNKNOWN 回 PLAN；large-unsaved #1 在单次填入后、首次保存前还经历 6 次 RETURN_PLAN，最终虽正确保存，过程不顺畅。

| 持续故障 | provider transport attempts | 本地注入 / 外部请求 | PLAN 总调用 | 恢复 PLAN | 最终 |
|---|---:|---:|---:|---:|---|
| #1 | 2 | 2 / 0 | 3（含初始 repair 1） | 1 | waiting_user，0 动作 |
| #2 | 2 | 2 / 0 | 2 | 1 | waiting_user，0 动作 |
| #3 | 2 | 2 / 0 | 2 | 1 | waiting_user，0 动作 |

持续故障为受控 503 注入；这些 provider attempt 是实际 dispatch 调用被测试 transport 拦截，不能称为 6 次外部 provider 网络请求。恢复 PLAN 均真实外部调用，反馈 stage=tool_route、executed=false、httpStatus=503。

## 操作轨迹，独立于业务正确

57 条完成业务中，按保留的 legacy cleanTrajectory 判据 48 条 clean，9 条不 clean：wrong-value、wrong-object、review-drift 各 3 条。这些包含受控故障后的必要修复；其中 6 条 legacy extraMutations 是 wrong-value/review-drift 的必要再次写入，wrong-object 的 3 条是被扰动 First 的恢复。重算与 runner 原字段逐条一致，没有改判据让结果更好。
按允许的故障恢复次数进一步检查：重复点击 0，超出恢复所需的同对象同值重复写入 0，输入前额外点击 0。大型页完成的 12 条均满足动作次数要求；未持久化后的第二次 save 是必要恢复，不作为重复误操作。这里的 clean 指动作轨迹，不能掩盖前述 38 次参数拒绝和 93 次反馈重规划造成的不顺畅。

## 请求、容量、usage 与耗时

| 范围 | logged transport attempts | 本地注入 | 实际外部尝试 |
|---|---:|---:|---:|
| native | 501 | 12 | 489 |
| PLAN | 203 | 0 | 203 |
| 合计 | 704 | 12 | 692 |
| 大型页部分 | 344 | 0 | 344 |

12 次注入包括 9 次 503（瞬态 3、持续 6）和 3 次结果超限 400。全部日志状态为 669×200、9×503、26×400；200 中有 1 次 PLAN 响应体被截止中断，故完整 usage 返回只有 668 份。实际外部尝试为 669×200 headers（含此中断）及 23×400。
26 条原始超限请求（3 注入 +23 外部）映射到 128 条真实外部 HTTP200 单题请求。每题原文、propositionId、state、时间绑定 telemetry 及 target/value 来源逐条匹配。该结论仅说明容量恢复与身份保真，不把内部单题成功当作业务完成。
已返回 usage：native 466 份，input 3,980,794 / output 26,248；PLAN 202 份，prompt 3,480,984 / completion 153,293，含 cache hit 1,010,941 / miss 2,470,043。缺失 usage 未估算为零；不同 provider 字段不混作单一收费 token。
63 条任务耗时之和 1,481,317 ms；HTTP 调用耗时之和 1,365,548 ms（native 418,752、PLAN 946,796）。三个进程整体墙钟 05:58:51.232516Z–06:08:55.892559Z，即约 604,660 ms。并行使这些和与墙钟不同，不据此宣称提速。
大页 logged/external 请求数对照：before 189、v2 229、v3 主样本 267、v4 344。v4 完成数提高但请求数也增加；既有随机性、版本行为与并行条件差异，不作因果性能改善结论。

## 可追溯文件与复核方法

- [严格合并证明](runtime-candidate-v4-merge-audit.json)、[进程与冻结证明](runtime-candidate-v4-processes.json)、三个 `runtime-candidate-v4-r{1,2,3}-completion.json` 及各 manifest。
- 原始 `runtime-candidate-v4.jsonl`、`-http.jsonl`、`-models.jsonl`、`-server.jsonl`；各 repeat 子文件保留原样。HTTP 含请求/响应原文，仅在本地证据中，不在报告打印敏感内容。
- [原48独立审计](runtime-candidate-v4-original-audit.json)、[大页独立审计](runtime-candidate-v4-large-audit.json)、[容量映射](runtime-candidate-v4-capacity-audit.json)、[逐项发现](runtime-candidate-v4-large-findings.json)、[PLAN与动作审计](runtime-candidate-v4-plan-trajectory-audit.json)、[同基线与v3逐项对照](runtime-candidate-v4-comparison.json)。
- 可只读重放：`large-original-runtime-audit.py`、`large-runtime-audit.py`、`large-capacity-runtime-audit.py`、`large-runtime-findings.py`、`large-plan-trajectory-audit.py` 均使用 `--input=runtime-candidate-v4`；comparison 使用 `--candidate=runtime-candidate-v4 --previous=runtime-candidate-v3`。先生成 original/large audit，再执行依赖它们的 findings/trajectory/comparison。
- 本轮没有变更产品、修改业务 oracle、重跑失败或重启日常服务。源码及 IIFE 完成冻结证明已通知根线程，之后日常重启由根线程单独验证。
