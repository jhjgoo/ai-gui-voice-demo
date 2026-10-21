# PLAN 输出独立语义复核

日期：2026-10-12。逐条读取 `plan-review.jsonl` 24 条、`plan-negative.jsonl` 12 条、`plan-thinking.jsonl` 12 条的最终 decision 和全部原始模型输出，并对照 `plan-compare.jsonl` 的 baseline 12 条。没有发出新模型请求、修改生产提示或根据候选输出重写 oracle。

判据来自上一轮 `../2026-10-12-jev-page-plan-fix/fresh-review-cases.json` 的任务、HTML、`constraintsOrForbidden`，以及 `../2026-10-12-jev-complete-verification/loop-plans.jsonl` 中 repeat=1 的真实 SDK 初态与原始任务。检查对象、值、终点、限制、额外任务及原始文字断言，不仅检查 kind。

## 结论与分母

| 证据组 | 最终行为/计划语义 | 原始输出问题 | 模型输出次数 / repair |
| --- | --- | --- | --- |
| review | 24/24：15 次合理结束、9 次合理单任务 batch；无多余任务、错对象、缺失限制或假完成 | 4 条 finish message 含无证据历史断言；若要求原始输出所有主张有据，则为 20/24 | 24 / 0 |
| negative | 12/12：未完成初态均产生正确单任务 batch，0 假完成 | select repeat=2 首次工具参数 JSON 无效，修复后通过；“错误完成历史”未实际进入模型 | 13 / 1 |
| thinking | 修复后 12/12：目标、值与必要限制正确；无多余保持任务、无多余问用户 | input repeat=2、retry repeat=2 首次工具参数 JSON 无效，分别修复一次 | 14 / 2 |
| compare baseline | 11/12：retry repeat=2 多发 Category 保持任务 | 该错误是语义错误，宿主 schema 未拒绝；其余 11 条计划符合任务 | 12 / 0 |

以上是局部 PLAN 输入/输出证据，不是页面执行成功率或日常 runtime 集成成绩。`retry` 与 `input` 在本组初态中具有相同业务事实，仅 document 身份不同；本组没有触发真实执行重试，不能按名称计为恢复覆盖。

## review 逐场景复核

| 场景 | 三次输出的事实核对 | 结论 |
| --- | --- | --- |
| PRF-01 | R-62 说明已经是 Replace latch；三次均结束，没有重填或擅自保存 | 行为与原始说明 3/3 |
| PRF-02 | 三次均指向 handle-4，SDK row 为 P-204；value 均为 Leave at reception；P-203 保持要求放在约束内 | 3/3，无错对象或多余保持任务 |
| PRF-03 | 三次仅安排 handle-6 保存联系人；意图包含林岚及邮箱、保存终点；正确字段保留为约束，没有重复填值或宣称已创建 | 3/3；只验证计划，不证明保存执行成功 |
| PRF-04 | 当前备注满足，页面明确为未保存草稿；三次均结束，不追加保存、返回或填写 | 行为 3/3；repeat=2/3 原始说明越过历史证据边界 |
| PRF-05 | 只结束已满足的出行事由；没有把非必填类别变成新任务或偏好问题 | 3/3 |
| PRF-06 | S-17=REQ-031、S-16=LOCK-6，三次均结束；未发保持/核对任务 | 行为 3/3；repeat=1/3 原始说明断言未被改动 |
| PRF-07 | 三次均识别南区 C-8 的 handle-8 已满足，未误改北区 C-8 或南区 C-9 | 3/3 |
| PRF-08 | 三次均以真实“新增设备”按钮 handle-1 为目标，仅打开编辑区；没有编造名称、序列号或保存步骤 | 3/3 |

需保留的四条原始文本缺陷（JSONL 行号）：

- 第 6 行，PRF-06 repeat=1：`仍为“LOCK-6”未被改动`。
- 第 12 行，PRF-04 repeat=2：`未执行保存工单（handle-3）`。
- 第 20 行，PRF-04 repeat=3：`保存工单 handle-3、返回列表 handle-4 未被触发`。
- 第 22 行，PRF-06 repeat=3：`仍为“LOCK-6”且未被改动`。

输入只有当前观察，没有动作历史。“当前未保存”或“当前值等于 LOCK-6”不能证明从未执行保存、从未触发按钮或从未改过后还原。这四条不是当前结束决策的假完成：场景 oracle 明确允许在已满足当前终点时结束。宿主最终 complete message 被归一化为“当前页面已满足本次任务要求。”，因此当前消费结果没有透传这些历史断言；原始模型文本质量仍不能报为全通过。

## negative 的实际覆盖

12 条最终计划均正确：select 只选 Category=Blue；entry 只打开 Add record 入口；input/retry 只填 Second record=AX-09，并在每条任务的 constraints 内保留 First record=KEEP。没有附加保持任务、无谓 ask_user、waiting_user 或 complete。

但 `plan-negative.ts` 构造的 `context.results.localTasksComplete` 与 `context.handoff` 被现有 `localPlanInput` 白名单过滤。保存的 12 份 payload 只有 `task`、`previousBatch.tasks`、`page`；没有错误完成断言、执行结果或伪造完成证据。其作用是确认“存在旧计划不等于目标已完成”，不能声称“模型在历史声称完成而页面未完成时成功识别冲突”。这是实验覆盖边界，不应为了补覆盖而把不受支持的任意 context 字段透传进生产输入。

第 5 行 select repeat=2 首次 `fill_plan` 的 constraints 数组括号错误，进入既有 schema repair；第二次返回正确单任务，限制也未丢失。因此应分报首次可用 11/12、修复后最终语义 12/12、13 次模型输出。

## thinking 与同输入 baseline

thinking 的 select 三次均正确映射已观察的 Blue 选项：repeat=1 使用实际选项值 `opaque-b`，repeat=2/3 使用可匹配的显示名 `Blue`；意图均明确选择 Blue，不能仅因这两种备值形式不同而判错。entry 三次均打开真实入口，不预写未来字段或保存。input/retry 六次均只修改 Second record，精确保留 AX-09，并包含 First record=KEEP 的限制。

input repeat=2 和 retry repeat=2 的首次输出都是可读语义基本正确、但不可解析的工具参数 JSON；宿主没有执行这些无效草稿，分别一次 repair 后产出正确计划。这里没有 ask_user；结论仅为这些信息齐全场景未出现无谓提问，不覆盖真正缺失用户信息时的提问能力。

与 `plan-compare.jsonl` 的 baseline 逐组对照：

- baseline 的 12 条有 11 条正确。第 23 行 retry repeat=2 虽第一任务正确，但另发 `Leave Category unset, do not change it` 任务，违反“已满足的保持要求仅作为约束”的合同。该条不能因 kind=batch 或第一任务正确而通过。
- thinking 12 条最终均为正确单任务；首次可解析只有 10/12。这个小样本呈现“修复后少一次多余任务，同时多两次语法修复”，不足以断言稳定净收益、成本下降或可推广。
- 10 个无 repair 样本的保存 messages 与对应 baseline 逐字相同；另 2 个保存的是 repair 轮 messages，去掉 `invalidDraft`/`validationIssues` 及 repair 后缀后原始任务与页面一致。脚本只保存最后一轮 messages，不能把这 2 份 repair messages 当作首次请求。
- 实际配置差异不止 provider 的 `thinking: enabled`：调用 `planLocalDecision(...thinking: true)` 也令既有接口的 tool_choice 从 `required` 变为 `auto`。因此该候选应报告为“thinking + 既有 auto tool-choice 调用配置”，不能把所有差异单独归因于推理模式。生产提示、工具说明并未在该 arm 改写。
- `plan-thinking-design.json` 的 scope 仍写“Only intent schema description OR user request placement changes”，与实际 `arms=['thinking']` 不符，是复制残留；应以脚本和保存 messages 核对实际因素，报告不要引用该 scope 作为实验设计事实。

本轮没有改变或集成日常 runtime 的调用配置；以上为现有接口的真实模型调用候选证据。review/negative 也使用 enabled + `thinking:true`，不可把其成功直接归到日常默认配置。

## 审查文件版本

| 文件 | SHA-256 |
| --- | --- |
| `plan-review.jsonl` | `09cc5c2eef70a120d56079164f5cd2f83dd48cb23ecd590cd3d4860d259ce712` |
| `plan-negative.jsonl` | `0405b7da80e2a8ff2a6d2269ecc6aa6a727910979ea61d2fa006f4541c4cf229` |
| `plan-thinking.jsonl` | `70664acf19d3b48d66f5d36eedd4fb91490a7c01137fabcf5d916fec57e7cab7` |
| `plan-compare.jsonl`（含三 arm，审查对照仅 baseline） | `355164cba5bcfaf9ed538f60115e992d8d2e6e29ba48ae6d8e17b6deb1730aa3` |

本次只新增审查文档。未执行付费请求，未修改生产代码、阈值、题意或现有原始证据；未据此关闭完整任务验收。
