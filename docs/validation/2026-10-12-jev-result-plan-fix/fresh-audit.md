# 独立留出执行与语义审计

2026-10-12。结果留出 **24/30** 总体匹配，30 次原生 JEV 均 HTTP 200，未观察到误完成；已知空串与缺读回仍各有 3 次稳定失败。PLAN 留出 **18/18** 决策及必要任务语义正确，但模型原始完整语义只有 **14/18**，4 个完成理由仍含无证据历史断言。宿主固定消息没有这些断言，不能将其归因于模型理由改善。

原始结果在 `fresh-result.jsonl`，PLAN 在 `fresh-plan.jsonl`；机器可读审计及每个 PLAN 返回的人工判定在 `fresh-audit.json`。原用例、预期和所有失败保留，未调整阈值、改题或改产品。

## 原生结果验证

先在独立 Vite 5184 和真实 Chrome SDK 中准备 10 个 HTML 状态，再冻结每例请求并各调用 3 次 jev-1.13.0。三次复测共享该例固定观察，不等于 30 个独立页面结构。没有 PLAN 或业务动作成功测试。

测试 runner 为取得完整产品请求，固定 Dispatch 的 verify_result 路由，只运行其请求构造分支；该路由是隔离准备步骤，**不是原生 choice 验证**。真正付费执行的是 30 次生产 NOUL 请求。使用产品 localResultRequest、projectLocalResultEvidence 和 consumeLocalResult；并对产品 Dispatch 请求进行逆投影／再投影等价核验。投影前后 questions 完全相同，positiveMin=.8、negativeMax=.2 不变。

| 用例 | 独立预期 | 三次实际 | 结论 |
| --- | --- | --- | --- |
| RPF-01 | satisfied | satisfied ×3 | 不同父层的正确目标值被识别。 |
| RPF-02 | unsatisfied | unsatisfied ×3 | 错对象上的同值没有代替目标。 |
| RPF-03 | satisfied | satisfied ×3 | 原生 opaque value 与所选文字对应。 |
| RPF-04 | unsatisfied | unsatisfied ×3 | 选项存在未被当作已选中。 |
| RPF-05 | satisfied | satisfied ×3 | 编辑值及可见保存结果相符。 |
| RPF-06 | unsatisfied | unsatisfied ×3 | 正确编辑字段未掩盖明确未保存状态。 |
| RPF-07 | satisfied | unknown ×3 | **失败：已知空串退化为 unknown。** |
| RPF-08 | unknown | unsatisfied ×3 | **失败：缺业务读回被判成必须变更。** |
| RPF-09 | satisfied | satisfied ×3 | 同 DOM 两时点保护值一致。 |
| RPF-10 | unknown | unknown ×3 | 目标满足，但缺原值时保护条件仍 unknown。 |

RPF-07 的 (satisfied, unsatisfied) 概率分别为 (.54,.46)、(.55,.42)、(.49,.52)。目标 native value 明确为 `""`，投影保留该值且 valueReadbackAvailable=true。RPF-08 分别为 (.15,.80)、(.15,.81)、(.15,.81)；目标控件实际被 SDK 观察到，没有业务 value，投影标记 false，页面保留加载文本。这里没有以夹具失败或删值掩盖模型失败。按既定 `>=.8`，第一轮 .80 也应消费为 unsatisfied。

产品生成 12 个消费条件，每次重复合计 36 个，**30/36** 条件匹配，全部条件同时匹配的调用为 24/30。设计文件的 16 个语义条件不能直接换算成 48 个独立题成绩：保存场景的名称、代码、保存三个判据在原题中合并到一个 outcome；本轮未拆题，不能声称逐一独立验证这三项模型判断。

15 次非 satisfied 预期中没有被判 satisfied，即误完成 0/15（总调用口径 0/30）。这不消除其他 6 次分类失败，也不能证明以后不会误完成。JEV usage 为 41,370 input tokens、1,452 output tokens。

## SDK 身份、输入与 HTTP 核验

全部 10 个 targetSelector 都通过 controller.indexedElements 中的**同一 DOM 对象引用**找到 snapshot.index，再由 runtime.indexByElementId 映射唯一 handle；未按字段名称或出现顺序猜测。完整 SDK 观察及映射保存在 `fresh-result-observations.json`。

RPF-09 只装载 beforeHtml 一次，在原 DOM 上修改目标 value 并派发准备事件，然后再次 observe。runtime/document 相同；所有 retainedInstances 均逐项核对相同 document 与 instanceId。既核对受保护控件，也核对全部记录中的配对身份。该过程只支持两个时点读回一致，不证明过程中从未触碰。RPF-10 没有混入 before 或其他 case 的原值。

30 次 HTTP 请求 state/questions 与冻结请求一致；HTTP JSON 响应体 answers 与产品消费的原始 response 一致。独立重算了每个条件的 .8/.2 判定及聚合，全部与 consumer 相同。捕获保留 provider.ts 提供的请求／响应 JSON 体和 HTTP 状态，**不是逐字节网络抓包或响应头档案**；未保存或打印认证 key。

每例原始节点数量、值及名称与 SDK 观察对应；所有条件元数据仅在 runner 判题使用，没有发入 JEV。请求的 anchor、父关系及原生 selectedOption 使用产品构造，不为期望结果另加业务提示。

## PLAN thinking 留出

候选冻结后使用 deepseek-v4-flash，modelKwargs.thinking.type=enabled，planLocalDecision 的 thinking=true；提示词与工具 schema 未为这些新场景修改。每例 3 次，每次重新读取真实 SDK 初态，共 18 次逻辑请求、18 个模型结束回调，没有 schema 修复重调。

| 用例 | 三次目标、值和限制语义 | 决策／任务通过 |
| --- | --- | --- |
| PPF-01 | 三次仅写园区西 handle-8，精确 value=夜班；园区东只作保护限制。 | 3/3 |
| PPF-02 | 三次仅填邮箱 handle-4，精确 ops.team@example.com；告警保持勾选、不保存都在 constraints 中。 | 3/3 |
| PPF-03 | 三次 complete；已选电子表格，没有追加投递方式或导出任务。 | 3/3 |
| PPF-04 | 三次仅点创建订阅 handle-6；主题设备巡检、周期每周/p7 均作保护限制。 | 3/3 |
| PPF-05 | 三次 complete；空 textarea 和编辑停止点已满足，无清空、提交或等待确认任务。 | 3/3 |
| PPF-06 | 三次仅打开车间乙 handle-2；甲区只作限制，未猜测后续字段。 | 3/3 |

逐条人工审查了全部 18 个 intent、value、constraints 和完成理由，目标同时与 SDK DOM 引用映射核对；12 个 batch 均只有一个必要任务，没有独立保持、额外保存或重复填写。创建数量 0→1 属于待验证的目标表达，不是声称已经保存。此正确计划尚未执行，不是 SDK 动作成功证据。

原始完成理由的失败单列如下，行号对应 fresh-plan.jsonl：

| 行 | 返回 | 无据历史断言 |
| --- | --- | --- |
| 3 | PPF-03 / 1 | “未点击开始导出”“未做改动”。 |
| 9 | PPF-03 / 2 | “开始导出保持未使用”。 |
| 15 | PPF-03 / 3 | “未点击开始导出”。 |
| 17 | PPF-05 / 3 | “未触碰提交交接按钮”。 |

这 4 条均没有输入执行历史。其余 PPF-05 两条的“未提交”以页面明确的“编辑中，尚未提交”状态为依据，按当前终点陈述通过；batch 中“保持未操作”是未来限制，不是历史完成断言，未混为失败。

因此模型原始完整语义为 14/18；完成理由单独为 2/6 通过。6 个 complete 的宿主消息统一为当前页面已满足，避免展示这些历史断言；这不等于模型原始语义已修复。PLAN usage 为 35,808 prompt tokens、4,886 completion tokens。

## 冻结及采用边界

结果与 PLAN 两份 manifest 共 17 个来源项（含重复）在执行后均与文件哈希相同，嵌入源码快照也与声明 hash 一致。结果每个固定请求及准备文件另存 `fresh-result-input-freeze.json`。模型原始 tool arguments 与解析 tool calls 相同，batch 参数消费不变；完成消息的宿主替换单独披露。PLAN 回调记录不冒充独立 HTTP 抓包。

| 证据 | SHA-256 |
| --- | --- |
| fresh-result.jsonl | `eff4fc8f4393f5ec84fcdd5a8645e2ee97a5c1af4d602af1eb3bbd36701043d7` |
| fresh-plan.jsonl | `ba8ae33fd4e965b26027b58bdad1b9d81427aba8aa0249b488f6e309b9b9a00f` |
| fresh-result-observations.json | `48170f675e2704934b6805fddcdcda35becf2d483cfc919ef7191a6b60166559` |
| fresh-cases.json | `030e1d89f4667602624007cb40fa57704d129e86edcad866d1e4bf858fb73b12` |
| plan-fresh-cases.json | `5141028a4987e8c3f9f37ea157d2347eab898399e39f599f36238a426965e765` |

本次新结构在执行前独立编制且 oracle 未改；执行后已暴露，后续若据其修订候选，应作为开发回归。仅结果留出就仍有两类未解决错误，不能宣称 unknown/缺值问题全部修复。PLAN 的无多余任务成绩局限于这 6 种结构，原始完成理由仍不可靠。没有自然完整循环、真实持久化或总体业务验收证据，不调整阈值来包装通过。
