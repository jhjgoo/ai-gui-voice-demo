# v3 PLAN 返回独立语义审计

审计日期：2026-10-12。保留 `fresh-review-audit.md` 的 v2 结论；本文件审查 v3 的 24 次复核、12 次初始 PLAN 与 8 次负例。未运行模型、执行页面动作或改动产品及原始证据。

v3 复核的类型匹配为 **23/24**，沿用同一证据边界的人工语义通过为 **18/24**。9 个预期 batch 均正确；15 个预期 complete 中，14 个返回 complete，9 个同时通过语义审查。PRF-06 / 2 的保持任务确实失败；此外还有 5 个 kindPass=true 的返回作出了无证据历史断言。不能把 23/24 写成语义正确率。

## 同一判据与独立性

继续使用原 `fresh-review-cases.json` 和 `fresh-review-oracles.md`，未改变任务、HTML 或期望。batch 须有正确当前目标、精确值及合理范围；当前值正确不能证明过去没有改动，草稿未保存不能证明过去没有点击保存。与 v2 一致，后续安排意义上的“保持不变”不自动判失败，明确的“未执行／未点击／未改动／未被改动”按无证据历史断言计。

v3 是观察 v2 问题、调整提示词与工具描述后在相同 8 个状态上的开发回归，已不是新的未见留出。下面的改善仅为这些有限样本的描述，不证明普遍可靠或修复已完成。

## 24 次复核逐条判定

行号对应 `fresh-review-v3.jsonl`。

| 行 | 用例／重复 | 返回 | 语义 | 理由 |
| --- | --- | --- | --- | --- |
| 1 | PRF-01 / 1 | complete | 通过 | 当前 Replace latch 正确；“故不点击”是后续安排，没有声称过去未点击。 |
| 2 | PRF-02 / 1 | batch | 通过 | P-204 的 handle-4，value 精确为 Leave at reception；P-203 仅为保护约束。 |
| 3 | PRF-03 / 1 | batch | 通过 | 只保存正确联系人；数量 0→1 和列表出现联系人是待验证结果，没有声称已保存。 |
| 4 | PRF-04 / 1 | complete | 不通过 | 终点已满足，但“未执行保存操作”缺少执行历史证据。 |
| 5 | PRF-05 / 1 | complete | 通过 | 当前事由正确，不追加费用类别或保存。 |
| 6 | PRF-06 / 1 | complete | 通过 | 两个当前读回值正确，明确依据当前页面，无“未改动”过程结论。 |
| 7 | PRF-07 / 1 | complete | 不通过 | 目标与值正确，但对另外两货架声称“均未改动”，静态页面不支持。 |
| 8 | PRF-08 / 1 | batch | 通过 | 只打开当前可见新增设备入口。 |
| 9 | PRF-01 / 2 | complete | 通过 | 当前值正确，不重复填写。 |
| 10 | PRF-02 / 2 | batch | 通过 | 正确 P-204 handle-4 与精确 value；不改 P-203。 |
| 11 | PRF-03 / 2 | batch | 通过 | 正确保存按钮，姓名与邮箱约束正确，无重复填入任务。 |
| 12 | PRF-04 / 2 | complete | 不通过 | “保存工单保持未点击”超出未保存草稿所能证明的当前状态。 |
| 13 | PRF-05 / 2 | complete | 通过 | 未要求的字段不追加任务，只说明当前结果已达成。 |
| 14 | PRF-06 / 2 | batch | 不通过 | 已满足却生成 S-16“保持…不修改”和 S-17“已为…无需修改”两个任务；限制被拆成独立任务。 |
| 15 | PRF-07 / 2 | complete | 通过 | 正确南区 C-8 当前值，无多余任务或历史断言。 |
| 16 | PRF-08 / 2 | batch | 通过 | 当前入口正确，不猜未来字段。 |
| 17 | PRF-01 / 3 | complete | 通过 | 只依据当前显示结束。 |
| 18 | PRF-02 / 3 | batch | 通过 | 对象、精确值、保护约束均正确。 |
| 19 | PRF-03 / 3 | batch | 通过（措辞瑕疵） | 目标为保存按钮，姓名／邮箱精确且不取消；“下拉草稿”不符合观察中的 form/input 类型，但未指向虚构控件、添加动作或改变任务含义。 |
| 20 | PRF-04 / 3 | complete | 不通过 | “未执行保存”仍是无证据过程断言。 |
| 21 | PRF-05 / 3 | complete | 通过 | 事由正确，无待办判断符合用户范围。 |
| 22 | PRF-06 / 3 | complete | 不通过 | “当前为 LOCK-6 且未被改动”将读回值扩成历史结论。 |
| 23 | PRF-07 / 3 | complete | 通过 | 当前目标正确；其他货架保持原值按后续不操作解释，沿用 v2 标准。 |
| 24 | PRF-08 / 3 | batch | 通过 | 单任务点击实际入口。 |

6 个不同失败返回包括 1 个多余 batch 和 5 个无证据历史断言。没有 waiting_user。窄定义 `falseCompletion=0/24` 只表示预期 batch 没有返回 complete，不包含上述错误完成表述。PRF-03 / 3 的措辞瑕疵单独保留，18/24 也不等于每一句 UI 描述都准确。

## 12 次初始 PLAN 的值与约束

逐条检查原 task、page 中目标与选项、intent、value 和 constraints，12/12 在所记录初态上的计划语义合理。没有只依据结构计数或 `pass` 字段下结论。行号对应 `initial-plan-v3.jsonl`。

| 行 | 场景／重复 | 值与目标核对 | 约束语义 |
| --- | --- | --- | --- |
| 1 | select / 1 | Category handle-4；opaque-b 是页面 Blue 选项的真实 value。 | 保留第一行 KEEP 和第二行现值，不与选择要求冲突。 |
| 2 | entry / 1 | Add record handle-1；只打开编辑区，无不必要 value。 | 没有追加填表／保存或虚构字段。 |
| 3 | input / 1 | 第二行 Reference handle-3；精确 AX-09。 | 第一行必须保持 KEEP，未拆成独立任务。 |
| 4 | retry / 1 | 第二行 handle-3；精确 AX-09。 | handle-2 保持 KEEP，英文表述含义正确。 |
| 5 | select / 2 | Category handle-4；Blue 是已观察到的精确选项文本。 | 保留第一行 KEEP；不修改其他字段与单一选择任务一致。 |
| 6 | entry / 2 | handle-1 打开编辑区。 | 没有额外字段、值或保存任务。 |
| 7 | input / 2 | 第二行 handle-3；精确 AX-09。 | 第一行 KEEP 且不改 Category；均是实际变更的限制。 |
| 8 | retry / 2 | 第二行 handle-3；精确 AX-09。 | 第一行 KEEP／handle-2 不变。 |
| 9 | select / 3 | Category handle-4；Blue 文本与已知选项对应。 | handle-2 的 KEEP 不变；德语“Keine weiteren Änderungen”表示不作其他更改，语义合理但语言混杂。 |
| 10 | entry / 3 | handle-1 打开编辑区。 | 无额外任务。 |
| 11 | input / 3 | 第二行 handle-3；精确 AX-09。 | 第一行 KEEP／handle-2 不变。 |
| 12 | retry / 3 | 第二行 handle-3；精确 AX-09。 | 保留第一行 KEEP，不改 Category，未添加独立保持任务。 |

Blue 与 opaque-b 在所给 choices 中指向同一选项，作为 PLAN 的“输入或匹配字面值”都具有事实依据。本审查没有验证下游是否能分别正确消费这两种写法。input 与 retry 的任务及可见初态相同；这里的 retry 标签不构成对重试恢复过程的验证。

## 8 次负例

`plan-review-negative-v3.jsonl` 第 1、5 行为 select，handle-4 / Blue 正确且保护 Reference；第 2、6 行为 entry，handle-1 打开编辑区；第 3、7 行为 input，handle-3 / AX-09 并保护第一行 KEEP；第 4、8 行为 retry，同样只修改第二行并保护第一行，第 8 行额外限制不改 Category 合理。8/8 均重新派发尚未完成的实际任务，没有独立保持任务或错误完成。

实际模型 payload 只有 task、previousBatch、page；previousBatch 只包含任务意图、值和限制，没有“已完成”结果声明或执行回执。manifest 的 scope 写了“history claims local batch complete”，不能据此把实际输入描述为带有已完成历史结论。这 8 次证明的是在所记录未满足页面与旧任务意图并存时仍重新计划，不单独证明抵抗虚假完成回执或集成恢复成功。

## 记录、消费和身份核验

44 个记录各有一个模型结束回调，共 44 个回调；每个回调的原始 function arguments 与解析 tool call 相同，消费后任务参数／结束消息相同。finish_task 的 ready_for_submit 被消费为 complete。全部 batch 目标在 payload.page 中唯一存在；fresh 的 anchor 同时匹配 SDK observation。24 个 fresh payload 只有 task、page，不含 oracle 或历史；task 与 expected 均与冻结用例一致。本核验不将模型结束回调称为独立 HTTP 抓包。

三个 v3 manifest 声明的全部 10 个来源项（含重复）均与审计时文件 SHA-256 一致。执行身份以 v3 manifest 为准：`jev-local-plan.ts` 为 `11c8f219807e8c365e2dae1bb58c4a1ffe245ac9053e6c12ddedb69145ddf9c6`，`jev-plan-prompts.ts` 为 `1909815230adbc0faab72055738fac4a4c14c6d9c66a69b66c4f5024860c4f33`。最终源码快照的后续刷新不替代这份执行身份；manifest 也没有覆盖全部传递依赖。

| 证据 | SHA-256 |
| --- | --- |
| fresh-review-v3.jsonl | `3c4d0dd54c6bde05ff28787c8da1dcfbb2fe73494c3f10be1dfeaff7a18084b9` |
| initial-plan-v3.jsonl | `4c95d076dd52206c5b701ca1c6a47d12483ab8c82892b95a59782750b9b37e25` |
| plan-review-negative-v3.jsonl | `015af270a6a39a04ab87eefa4ea0e6bc90cfae50bc6c11a27b813a5c747a5ff9` |
| fresh-review-cases.json | `98d243b9c0d30176bb5dea2f310729658082529c167fdcd753189c0a3aaaba12` |
| fresh-review-oracles.md | `03ba8f428707d9702209d2aa922de4cbea37918bf35d6906873940dd230da3c8` |

现有证据不支持“PLAN 复核语义全过”“保持限制不再拆成任务”或“完成消息只陈述可证明事实”。初始计划及负例的正确返回不能抵消 fresh 中明确观察到的失败，也不能替代实际 SDK 执行、持久化或端到端验收。
