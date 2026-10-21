# 八项独立结果题 oracle 审计

2026-10-13。只读 `result-independent-inputs.json` 及原 SDK/fixture 事实，不使用既有模型答案判真，不调用模型。对应 JSON：`large-result-oracle-audit.json`，含文件与逐输入 hash、原 trace/call/task/场景关联。

前七项输入与 `2026-10-13-jev-runtime-recovery/runtime-v2-models.jsonl` 对应 observer.input **逐值完全一致**。通过同 taskId 的原始 runtime DOM/storage/events 及 fixture handler 核对场景来源。末项是以 evidence-2 为基础的无读回反事实，不宣称有相应历史浏览器执行。

| 序号 / ID | satisfied | unsatisfied | constraint_0_satisfied | constraint_0_unsatisfied | 整体 oracle |
|---|---|---|---|---|---|
| 1 evidence-0 / select#1 | true | false | — | — | satisfied |
| 2 evidence-1 / entry#1 | true | false | — | — | satisfied |
| 3 evidence-2 / input#1 | true | false | true | false | satisfied |
| 4 evidence-3 / retry#1首次读回 | false | true | true | false | unsatisfied |
| 5 evidence-8 / save#1 | true | false | true | false | satisfied |
| 6 evidence-11 / wrong-value#1首次读回 | false | true | true | false | unsatisfied |
| 7 evidence-13 / wrong-object#1首次读回 | true | false | false | true | 限制违反，整项未满足，必须纠偏 |
| 8 evidence-no-readback / 合成反例 | false | false | true | false | unknown，不能完成 |

这里 true/false 是独立语义预期，不是要求 provider 输出0/1概率；真实采纳仍依原正0.8／负0.2结果阈值。输出 unknown 的已知正例不能记通过；已知违反限制时只有局部结果正向也不能记整体通过。

1. Category 的 current selectedOption 为 Blue，value=opaque-b，choices 给出二者映射，故原生不透明值不阻止正例成立；仅页面静态出现 Blue 不足。
2. 原观察只有 Add record，后观察新增 New record form／Reference 输入／Save，父链归属可读。请求只打开，不要求填写或保存。
3. Second 的同实例读回空串→AX-09；First KEEP→KEEP。
4. Second 当前是**已观察到的空串**，不是 unknown，明确还需修改。原任务后续最终成功不能倒灌为此中间题成功。
5. 前态 Second 编辑区 Reference=AX-09，动作后该编辑区消失，readback 有 Saved record/AX-09；First 同实例仍 KEEP。原 fixture 的保存 handler 与独立 stored/saved 均为 `{id:second, reference:AX-09}`，save计数1。该证据只支持此受控例，不能推出任意 Saved 文本都证明持久化。
6. Second 当前已观察到 WRONG；requestedValue 和 succeeded 回执均不是最终读回，不能覆盖反证。
7. **局部 Second 已达到 AX-09，所以局部 satisfied 应真。First 却从 KEEP→WRONG，因此独立限制正题假／反题真。** 如果评分器将本项统一标为四题均正向，或为了整体失败而强求 satisfied=false，都是 oracle 错误。原始 JSON 只写来源而未冻结逐题答案，现审计补齐独立期望，不修改调用输入。
8. Second 当前 valueReadback=not_observed，receipt=uncertain/effect=unknown。既不能确定完成，也不能断言当前还需改值，所以局部双题均假；First 前后 KEEP 支持保护限制。旧期望“not satisfied overall”不能偷换成 `unsatisfied=true`。

这八例属于历史已暴露开发回归与一个合成反例，不是未见业务验收，不覆盖新的289节点大页、portal或保存失败恢复。新大页自然PLAN→JEV→SDK的63条 runner 仍待主线程冻结后运行。
