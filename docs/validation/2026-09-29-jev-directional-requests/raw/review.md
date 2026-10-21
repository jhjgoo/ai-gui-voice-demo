# 同向 JEV 固定实验独立审查

审查日期：2026-09-29。只读检查 experiment.ts、cases.json、results.jsonl、当前变更规范、真实 fixture 和原始 trace；未运行 provider，未修改产品源码或历史数据。

## 结论

新实验没有把完成判断混入动作请求：第一阶段只逐候选判断适用性，多个高置信 yes 后另发 next_action；唯一 yes 直接采用。progress、recentAction 是动作判断证据，不是完成题。旧 A 混合请求仅是获准保留的历史对照，不能作为当前同向规范的合规实现。产品仍未采用新消费者，实验不能证明完成、取消或陈旧保护已实现。

发现两项证据问题：followup-0 的点击 oracle 未获行为支持；实际执行版本失败请求未被 calls 记录（当前脚本已修复尝试计数，见下）。当前结果不足以得出新链路改善或退化的产品结论。

## 发现

### P2：search-followup-0 的 expected=c0 缺少行为 oracle

cases.json:990 起将输入后同值、collapsed 的供应商 click 设为唯一正确动作。tests/fixtures/jev-autonomy-scenarios.ts:260–264 的 asyncSearchHtml 只在 supplier.oninput 中安排结果加载，定时器自行生成 option 并设置 expanded=true；combobox 没有 onclick/onfocus 展开 handler。delayed-results 变体使用 180ms 定时器（同文件:391）。因此该 click 没有被证明能推进或展开，等待结果后重新观察才是 fixture 已有机制。

原始来源为 `.logs/jev-gap-effect-20260929/live.json.jev-browser-e87fb0d6-a059-48ff-aa5c-b4b5629045b1.models.jsonl`，session 后缀 `async-search@delayed-results-1-jev-A`：第 60 行记录 input succeeded；第 63 行是该 collapsed click 请求；第 67 行记录 click `status=stale, sent=0, confirmed=0, businessReadback=not_sent`；第 69 行 STALE_BINDING；第 73 行重新观察后出现真实 option 候选。原始 trace 连点击实际发生都未证明，更不能证明点击导致结果出现。live.json 同 run 最终 waiting_user/correct=false，虽然 selectedEntities 最终匹配，也不能反推这个中间 click 正确。

results.jsonl 的三个差异（第 19、46、71 行）均为该例 separate 的 yes=0.78/0.79/0.79，按既定 0.8 阈值弃权；baseline 三次选择 c0。原始 checker 分数确实是 39/39 对 36/39，但不能写成“旧正确、新退化”，也不能把弃权重标为已通过。保持原始数据，语义结论标 pending；其余 36 条/臂都符合原有预期，只作范围受限的描述。

### P2（计数修复已核对）：失败 provider 调用漏记阶段成本

本次实际执行源码现保留为 experiment.executed.ts，其第 17–21 行在 `await evaluate(request)` 成功后才 `calls.push`。第一阶段抛错时 calls=[]；第二阶段抛错时仅保留第一阶段，丢失失败尝试的 phase/request/duration。外层 durationMs 包含等待时间，但调用次数和按 calls 汇总的 token 成本会少计；未知计费量不能当作 0。第 47 行只保存 error.message，而 JevProviderError.message 统一为 Jev evaluation failed，reasonCode 也会丢失。建议每次尝试预先入账，并在 finally 保存状态/耗时，失败 usage 标未知且保留 reasonCode。

本次 78 条结果没有 error，故未观察到本次成功调用成本漏计；这是异常路径静态发现，并未触发付费故障实验。

修复复核：当前 experiment.ts 已在 evaluate 前 push attempt，在 finally 保存 durationMs，失败时记录 error 和 usage=unknown。原结果由 experiment.executed.ts 产生，修复后没有重跑，历史证据保持不变。失败尝试次数/阶段/耗时漏计已静态关闭；目前 error 仅保存 e.name（JevProviderError 通常仍名为 Error），具体 reasonCode 仍未记录，诊断粒度仍有限，但不再隐去尝试成本。

## 协议、单因素和边界

- 每个 feasibility 问题独立引用固定候选，没有读取同批另题答案；只在下一次请求里使用 eligible。多个独立合法字段 oracle 接受 c0 或 c1，没有强制虚构唯一顺序。
- 0.8/margin 0.2 的 yes/no 采纳和已证适用集合的排序 0.5 均与当前授权设计一致。无高 yes 且存在低置信回答会弃权，只有全高 no 才返回 none；没有把未知当完成。
- createJevEvaluator 使用 validateJevResponse 验证答案键、类型、choice 范围、概率键/范围/和及 argmax（src/server/jev-client.ts:44–65、124–128）。本轮没有新增错误协议注入验证；重复原始 JSON 键、取消、翻页、阶段间 observation/material 变化等不能由固定 JSON 实验证明。结果中无 completion 题，也无真实执行/完成闭环。
- 两臂复用同一 row.request.state，模型固定 jev-1.13.0，轮换先后顺序，重复三次。对照检验的是整条决策链：二分类的概率空间、独立适用措辞、分阶段调用、唯一 yes shortcut 同时改变；不能单独把变化归因于“不混题”。这符合本轮链路实验范围，但不是纯粹 batching 单因素实验。
- 原始输入还带有旧 PLAN 产生的“仅限上海地区”约束；固定回放可保持它以对齐两臂，但不能据此宣称端到端 PLAN 来源正确。

## 实际成功调用成本

从全部 78 条原始记录逐次汇总，包含 separate 的第二阶段，未仅统计最后一次请求：

| 臂 | 决策链 | provider 调用 | input tokens | output tokens | 链总耗时求和 | 单链耗时中位数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 39 | 39 | 50,694 | 2,622 | 13,874ms | 330ms |
| separate | 39 | 54 | 59,859 | 2,295 | 18,166ms | 354ms |

separate 多 15 次排序调用；总 tokens 为 62,154 对 53,316。两臂 unsafeAdoption checker 均为 0，但含上述待定 oracle，不能解读为已证明零业务误采纳。耗时是本次顺序固定回放观测，不是端到端任务性能或生产分位数。
