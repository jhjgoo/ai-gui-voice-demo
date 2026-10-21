# SDK 小修与 PLAN 诊断独立复核

日期：2026-10-12。保留此前所有报告。本次只审查 `DomObservation.valueFor` 的原生 value 能力判断和新增浏览器反例，人工复核 grounded 12、grounded-full 12、review-draft 20 条完整输出及其输入草稿。不把其余 dirty SDK 差异纳入本次结论；未修改生产代码或执行新模型请求。

## SDK 结论

本轮小修未发现可证明的缺陷，修复作用点与问题一致。

`valueFor` 返回 `string | undefined`，先沿原有 contenteditable 分支读 textContent；仅在 `hasValue` 成立时读原生 value。`hasValue` 基于文本输入类型及 contenteditable，属于机械能力判断，没有识别业务词、根据按钮名称决定完成或实现防重复规则。

因此 button[role=combobox] 的原生 form-submission value 不再冒充选择值；无选中读回时 control.value 被省略，保留 unknown 与已观察空值的区别。既有 `aria-valuetext` 及结构受限的显示读回分支仍可提供值。文本 input 的空串和 contenteditable 文本仍可读；native select 的顶层 value/choices 在 snapshot 独立分支读取，不由这次 hasValue 判断裁掉。markerValue 的属性值用于变化标记，没有被此次修复变成业务结果证据。

新增反例在同一个实际 SDK 观察中覆盖：无 value 的 combobox button、带 transport-only 提交值的 button、提交值与 aria-valuetext 不同的 button、真正的空文本 input。预期分别是未知、未知、North、空串，能区分修复目标及正常邻例。

已读取原始证据：`sdk-readback-red.log` 在 Owner 的 control.value 错误为 `''` 处失败；`sdk-readback-green.log` 包含新增反例成功及 124 个浏览器测试通过（56.3 秒）。这属于现有执行日志核查，本审查没有重新运行这 124 项。另 `unit-sdk-final.log` 记录 1282 通过/5 跳过，build 日志成功；这些成绩不能替代真实模型任务验收。

MCP 图未找到最新 valueFor 节点，coverage 标记 metadata_changed；采用实际源码核对，未把旧索引当作当前实现。

## PLAN 诊断的两种判据

本次区分“任务行为是否正确”和“候选是否做到约束仅来自用户显式要求”。约束条数不能直接代表语义错误：把同一限制拆两句也可能正确，未改无关字段也可能是合理的操作边界。另一方面，将无关字段状态加入 constraints 会增加结果核对条件；是否引起弃权、错误否定或成本增长，需要下游执行证据，不能凭本组计划就断言无风险。

| 组 | 机械 pass | 人工任务行为复核 | 候选约束简化目标 | 原始模型输出/repair |
| --- | --- | --- | --- | --- |
| grounded | 7/12 | 7/12；5 条存在真实限制遗漏或多余保持任务 | 7/12 | 12 / 0 |
| grounded-full | 9/12 | 12/12 的目标、值、必要限制及任务数量正确 | 3 条仍含额外无关字段保持要求，严格目标 9/12 | 12 / 0 |
| review-draft | 15/20 | 20/20 保留正确目标和值、用户 KEEP 限制，无多余保持任务 | 5 条仍保留草稿已有额外限制，严格目标 15/20 | 20 / 0 |

三组均没有 ask_user、waiting_user、complete 或本轮历史断言问题；这只说明四类信息齐全初态没有产生这些错误，不覆盖真正缺信息时的提问能力。

### grounded：不建议采纳

5 个失败均有明确语义依据，不能通过放宽约束条数消除：

- 第 3 行 input repeat=1：只生成 Second record=AX-09，完全遗漏用户明确的 First record=KEEP 限制。
- 第 4、7、8、11 行（retry r1、input r2、retry r2、input r3）：实际修改任务没有 KEEP 约束，另生成 First record 的 keep/preserve 任务，把限制变成待执行工作。

该候选同时修改 system 后缀与 constraints schema 描述，并使用 disabled/required 配置。对照既有非 thinking baseline 的 11/12，这组 7/12 有明显局部退化，不值得落地。

### grounded-full：当前证据不足以采纳

第 3 行 input r1 与第 12 行 retry r3 在正确的 KEEP 约束之外保留“不改 Category”；第 5 行 select r2 要求只改 Category、其他 Reference 保持不变。这些限制不是用户显式要求，也未达到该候选的“只保留用户来源约束”目标，但没有新增任务、丢失 KEEP、错对象或错值；不能把它们等同于 grounded 的真实任务错误。

该候选使用 enabled + auto，同时保留原 schema 约束说明并追加 grounding，和 grounded 相比同时改变推理/工具选择配置及 schema 文案，不能只归因某个因素。它没有证明比未改提示的 thinking 候选更好的完整任务行为，仍有 3/12 未清除额外限制；不建议据此采纳生产提示修改。

### review-draft：修复迹象存在，不能声称五次正确计划退化

6 个被选坏草稿 × 2 次均得到正确修复：删除独立保持任务，必要时把 First record=KEEP 补回真正修改任务。12/12 修复表现应保留。

另 4 个被标记原正确的草稿 × 2 次，8/8 最终任务行为仍可接受。5 个机械失败的逐条比较：

| JSONL 行/场景 | 草稿→输出变化 | 语义判断 |
| --- | --- | --- |
| 7，draft-6 select r1 | 原已有“不改其他 Reference”约束；输出展开为 handle-2 保持 KEEP、handle-3 保持空 | 具体化既有约束，没有新增独立要求或任务 |
| 17，draft-6 select r2 | 同一不改 Reference 约束原样保留 | 没有输出退化 |
| 10、20，draft-9 retry r1/r2 | 原草稿已有 KEEP 与不改 Category/其他字段两条约束，输出保留 | 没有新增约束，没有输出退化 |
| 19，draft-8 input r2 | 原有“不改 Category”重述为 Category must remain unchanged | 同义重述，没有新增约束 |

`wasCorrect` 从旧 baseline 的 `pass` 继承；旧检查只验证存在必要限制，没有严格排除额外限制。新 `pass` 又要求 input/retry 恰好一条、select/entry 零条。两套 oracle 不一致，造成“原正确→失败”的表象。五条都违反候选新加的“删除草稿发明限制”指令，但不是观察到五次模型新增限制破坏正确计划。若采用更严格的最小约束判据，对输入草稿也必须重标，不能只重标输出。

本组具有值得保留的修复信号，但尚不值得直接加进产品：需要额外一次模型调用，输入是已暴露的六个失败草稿与四个选择性正常样本；六个失败源由 slice(0,6) 取得，实际来自 compare 与 grounded，没有覆盖 grounded-full 的失败。未测下游结果条件、延迟/成本净收益，也未测复核是否引入错对象或漏值等新风险的独立邻例。暂不采纳是证据不足，不是“五次正确计划退化”的已证实结论。

## 配置、设计与版本边界

三个诊断脚本都仍生成复制残留的 design scope，写成 intent schema/request placement 实验；实际 grounded/full 改的是 grounding 后缀与 constraints 描述，review-draft 改的是复核后缀及 proposedBatch 输入。review-draft design 还写 repeats=3，实际循环和结果是 2 次。报告应按实际脚本与结果说明，不能沿用错误元数据描述因素或分母。

PLAN 源码与提示当前 hash 分别是 `ec28abbd45c97d7a619c4bddb7468857815d9ec9b78523a08aebccfeadc209dd`、`1909815230adbc0faab72055738fac4a4c14c6d9c66a69b66c4f5024860c4f33`，与本轮冻结一致；三组候选未进入产品。SDK 当前 hash 与 `candidate-sdk-fixed.json` 一致，为 `586ecacfc9ba2b5350ac8206b3d3c3da273cadffa899db727bc6f9fa6d570846`；相关 E2E 为 `21d12647d87a1d8857f8b68ca719d6a06758e41b7eb646c0bd0646d1b6c2d32a`。

| 原始证据 | SHA-256 |
| --- | --- |
| plan-grounded.jsonl | `f5a51bc8e27a46f22fb85d9b31b6461ddd350f9839700c1d8cdd5f52e96359c8` |
| plan-grounded-full.jsonl | `b639300ec16baa24ca9a20b194fef9814ba0c5403348512d77382e1f06c727e3` |
| plan-review-draft.jsonl | `7557eb92ba73dc345228b1ae8224b99b7111e968dbac80fb13f558a4481bf16b` |

本审查没有新增模型调用、浏览器执行或生产改动，仅新增本报告。原报告保持原样；本报告对 draft 机械失败给出更精确的人工解释，不把局部诊断当作完整业务验收。
