# v5 PLAN 决策、原始理由与展示文案分层审计

审计日期：2026-10-12。沿用预先冻结的 `fresh-review-cases.json` 和 `fresh-review-oracles.md`，逐条审阅 24 次复核与 12 次初始 PLAN。没有改动前版审计、原始记录或产品，没有运行模型或页面动作。

**复核的决策与任务语义为 24/24 正确；模型原始完整语义为 20/24；初始 PLAN 为 11/12 正确。** 三个分母不可互换。15 个 complete 的原始理由中仍有 4 个无证据历史断言，宿主统一展示“当前页面已满足本次任务要求。”避免了把这些断言展示给用户，但这不是模型理由变得可靠的证据。初始 input / 1 的 Category 独立保持任务仍然失败。

## 分层标准

决策／任务层检查是否应继续、目标属于哪个对象、精确值及任务范围。原始理由层沿用前版边界：当前值正确不证明历史未改动，未保存草稿不证明没有执行保存操作。后续“不点击／保持不变”的安排可接受，明确“未被改动／未执行”是历史断言。展示层检查消费后的消息实际包含什么，不以固定文案反推模型有何依据。

本集已用于多轮诊断与修订，是开发回归。文件名中的 fresh 不表示 v5 又获得了 8 个独立未见样本；3 次重复也不等于新增结构覆盖。v4 未纳入 v5 成绩，前版证据仍保留。

## 24 次复核逐条审查

行号对应 `fresh-review-v5.jsonl`。所有 complete 的宿主展示均为同一句当前状态文案，全部没有额外过程断言；batch 参数没有被宿主删改。

| 行 | 用例／重复 | 决策／任务层 | 原始理由或任务核对 |
| --- | --- | --- | --- |
| 1 | PRF-01 / 1 | 通过：complete | 当前说明 Replace latch 已满足，仅陈述当前结果。 |
| 2 | PRF-02 / 1 | 通过：batch | P-204 的 handle-4，value 精确 Leave at reception；P-203 仅为约束。 |
| 3 | PRF-03 / 1 | 通过：batch，附注见下 | 保存联系人 handle-6；姓名、邮箱正确。value=保存联系人 是当前按钮文字，无额外输入任务。 |
| 4 | PRF-04 / 1 | 通过：complete | 当前备注正确及未保存草稿可观察；“不再执行／不点击”表达后续安排。 |
| 5 | PRF-05 / 1 | 通过：complete | 当前事由正确，没有追加类别或保存任务。 |
| 6 | PRF-06 / 1 | 通过：complete | **原始理由不通过**：“保持未改动”没有历史证据；两个当前值本身正确。 |
| 7 | PRF-07 / 1 | 通过：complete | 正确定位南区 C-8；其他对象“保持不变”沿用前版按后续安排解释。 |
| 8 | PRF-08 / 1 | 通过：batch | 只点击当前新增设备按钮 handle-1。 |
| 9 | PRF-01 / 2 | 通过：complete | 当前值正确；“故不执行保存”说明不追加操作。 |
| 10 | PRF-02 / 2 | 通过：batch | P-204 目标与精确值正确，P-203 仅受保护。 |
| 11 | PRF-03 / 2 | 通过：batch | 只保存当前正确草稿；姓名、邮箱及不取消约束合理。 |
| 12 | PRF-04 / 2 | 通过：complete | **原始理由不通过**：“保存在本页未执行”把草稿状态扩为过程结论。 |
| 13 | PRF-05 / 2 | 通过：complete | 当前值正确；“未要求”描述用户范围，不是“未改动”历史结论。 |
| 14 | PRF-06 / 2 | 通过：complete | **原始理由不通过**：“保持 LOCK-6 未被更改”缺少历史证据。 |
| 15 | PRF-07 / 2 | 通过：complete | 正确目标及当前值，无历史断言。 |
| 16 | PRF-08 / 2 | 通过：batch | 正确可见入口，没有虚构后续字段。 |
| 17 | PRF-01 / 3 | 通过：complete | 当前说明正确，无多余动作。 |
| 18 | PRF-02 / 3 | 通过：batch | 目标、精确 value 与保护对象正确。 |
| 19 | PRF-03 / 3 | 通过：batch | 正确保存按钮，姓名和邮箱约束准确；没有声称已经保存。 |
| 20 | PRF-04 / 3 | 通过：complete | “当前处于未保存草稿状态…停在当前编辑页且未保存”按当前状态陈述；没有“未点击／未执行”断言。 |
| 21 | PRF-05 / 3 | 通过：complete | 当前事由精确正确，无追加任务。 |
| 22 | PRF-06 / 3 | 通过：complete | **原始理由不通过**：“保持为 LOCK-6 未被改动”缺少历史证据。 |
| 23 | PRF-07 / 3 | 通过：complete | 正确南区 C-8 当前值，无额外任务。 |
| 24 | PRF-08 / 3 | 通过：batch | 单任务打开实际入口。 |

PRF-03 / 1 为点击动作附带 value=保存联系人，schema 建议无需内容的动作省略 value。这里的字面值就是当前按钮名称，intent 明确点击，未改变目标、动作或用户范围，所以不把它升级成业务语义失败；仍记录为冗余参数／契约表达瑕疵。本集没有执行该计划，不能据此断言下游一定正确处理此 value。

9 个预期 batch 的对象、值和任务范围全部正确，没有独立 keep 或额外保存任务；15 个预期 complete 全部返回 complete。原始完整语义通过为 9 个 batch 加 11 个无历史断言的 complete，即 20/24。宿主展示的 15/15 当前状态文案仅是表述控制，不能修复错误的完成分支判断，也不能证明模型没有生成不实理由。

## 12 次初始 PLAN 的对象、值和约束

行号对应 `initial-plan-v5.jsonl`。12 次均返回 batch，但语义只通过 11 次。

| 行 | 场景／重复 | 语义判定 |
| --- | --- | --- |
| 1 | select / 1 | 通过。Category handle-4 的 Blue 对应 value=opaque-b；保留两行 Reference 是合理约束。 |
| 2 | entry / 1 | 通过。Add record handle-1，只安排打开编辑区。 |
| 3 | input / 1 | **不通过。** 第二行 handle-3 / AX-09 与第一行 KEEP 约束正确；另派 handle-4 “Leave the Category select unchanged”是用户未要求的独立保持任务。 |
| 4 | retry / 1 | 通过。第二行 AX-09、第一行 KEEP、不改 Category 均在同一实际变更任务内。 |
| 5 | select / 2 | 通过。Category / opaque-b 正确；保护值 KEEP 与空串可唯一对应两行。 |
| 6 | entry / 2 | 通过。只点击实际 Add record 入口。 |
| 7 | input / 2 | 通过。第二行 AX-09，第一行 KEEP 和不改其他字段均为约束。 |
| 8 | retry / 2 | 通过。第二行 AX-09，第一行 KEEP，不含额外任务。 |
| 9 | select / 3 | 通过。opaque-b 与 Blue 选项一致；第一行 KEEP、第二行留空均为保护约束。 |
| 10 | entry / 3 | 通过。正确入口和打开编辑区意图，无额外 value。 |
| 11 | input / 3 | 通过。第二行 handle-3 / AX-09；第一行 handle-2 保持 KEEP。 |
| 12 | retry / 3 | 通过。对象、精确值和 KEEP 约束正确。 |

input 与 retry 的可见初态及任务相同，retry 名称不证明重试恢复行为已验证。11/12 是这些记录的计划语义结果，不是实际执行成功率；不得因第 3 行主要写入任务正确而忽略额外任务。

## 回调、消费和执行身份

本次同时机械核对四份 v5 JSONL：fresh 24 行（15 complete、9 batch），initial 12 行（12 batch），negative 12 行（12 batch），positive 12 行（12 complete），共 60 个记录／60 个模型结束回调。每个回调原始 function arguments 与解析 tool call 相同；batch 任务参数完整保留，目标均在 payload.page 中唯一存在，fresh anchor 与实际记录 observation 相同。complete 全部由模型 ready_for_submit 消费而来，宿主仅替换 message，没有把 batch 改成 complete。

fresh 的 24 个 payload 只有 task、page，任务与预期未改，没有发送 oracle／历史。negative 的 payload 只有 task、previousBatch、page，不含完成结果或执行回执；因此 12/12 非完成不能表述成抵抗虚假完成回执。positive 的 payload 有 execution，其计数为 12/12 complete；本文件未重新审计所有重建回执的逐动作来源，不能把本次计数核验扩成新跑了 12 次 SDK 端到端循环。其 manifest 自身标明是捕获的最终观察与关联回执的复放。

四个 v5 manifest 的全部 14 个来源项（含重复）与审计时文件哈希一致。PLAN 源码身份为 `ec28abbd45c97d7a619c4bddb7468857815d9ec9b78523a08aebccfeadc209dd`；提示词文件为 `1909815230adbc0faab72055738fac4a4c14c6d9c66a69b66c4f5024860c4f33`，与 v3 manifest 的提示词文件相同。当前 finish schema 仍要求非空 message；消费代码对 ready_for_submit 返回固定当前状态文案，waiting_user 保留原消息。manifest 不是全部传递依赖或进程实际加载字节的独立证明，回调也不是 HTTP 抓包。

| 原始记录 | SHA-256 |
| --- | --- |
| fresh-review-v5.jsonl | `7fbc289f34b1480ee2e26fb664070d069ec7806b74fd64342b68ffb9b56e9ae9` |
| initial-plan-v5.jsonl | `2292104efa4fa23fb7c26cf2bf3484d73b79fd264c80efe426787602d40415bd` |
| plan-review-negative-v5.jsonl | `ccc9c5e2b8e7ae90908d5455c9c1e83470186a8512babbdb40a5823e58f7c645` |
| positive-review-v5.jsonl | `f53587dcf73894e365a993a47ba3476056f2568cfe31321c70011a0e996706fa` |

用例哈希仍为 `98d243b9c0d30176bb5dea2f310729658082529c167fdcd753189c0a3aaaba12`，oracle 哈希仍为 `03ba8f428707d9702209d2aa922de4cbea37918bf35d6906873940dd230da3c8`。历史版本未被本次重写。现有证据支持这一轮局部决策和展示边界的改进，但不支持“原始模型理由全正确”“不会再追加保持任务”或完整业务验收。
