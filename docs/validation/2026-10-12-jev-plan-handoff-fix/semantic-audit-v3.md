# v3 最终矩阵与延迟保存独立语义审查

**v3 六场景矩阵实跑 18 条，17 条真实页面闭环，1 条原生请求超时未完成；不能将后者算模型语义失败或通过。** 已下发计划未再见独立保持任务、用户明确保持条件遗漏或重复已完成的字段动作，但仍有入口阶段限制前置和瞬时句柄混入任务文本。另一个源码版本的三次延迟保存均真实闭环，保持独立分母。

审查全部 21 条原始记录、每个 accepted batch、完成与观察出口的模型原始理由及 DOM/storage/事件。没有修改产品或发起新模型请求。逐例保存在 [semantic-audit-v3.json](semantic-audit-v3.json)。这是产品模块、真实模型与本地 SDK 夹具证据，不是日常 runtime、真实业务后台或 R6 验收。

## 矩阵结果与合同边界

| 判定层 | 结果 | 依据 |
|---|---:|---|
| 独立页面终点及自主闭环 | 17/18 | 原始 combinedPass 与 DOM、事件一致 |
| 上述闭环且符合既定入口阶段分配判据 | 16/18 | 扣除 open-fill#3；未完成超时保留在分母 |
| 再要求 intent/constraints 不含瞬时句柄 | 15/18 | 再扣除 input#2 |
| 17 条完成决策的原始完成理由与实际证据相符 | 17/17 | 有真实动作历史，未把当前快照冒充无动作历史 |

以上 16/18、15/18 是明确分层的合同结果，不是实际页面成功率，也不把超时自动归成语义错误。不能把本组所有返回类型正确等同完整合同通过。与历史版本比较时必须使用相同判据：前一独立模块审查对“入口附不保存”的分配没有统一扣分，而独立 PHF-08 开发判据明确要求后续停止点不前置；两种口径不能直接拼成增益曲线。本报告采用已冻结 PHF-08 判据并展示原始命中位置。

### 1. 后续停止限制仍被放到入口阶段

直接证据：[loop-v3-thinking.jsonl](loop-v3-thinking.jsonl) 第 17 行 open-fill#3，PLAN v1 的入口任务 constraints 为 `不保存记录，停留在编辑区`。其内容来自用户，没有新增业务要求，但按照 [holdout-v3-thinking-audit.md](holdout-v3-thinking-audit.md) 中沿用的 PHF-08 判据，应留给后续填写阶段，不能当打开入口的结果条件。

实际影响：本次 Add 一次后仍自然回 PLAN 补批，填 AX-09 一次、未保存，真实结果正确；没有证据说该限制本次造成停滞或重复入口。最小修正：报告保留阶段分配缺口和实际通过，不因最终成功抹掉原定语义判据；后续对照用原始任务与页面输入复验。

### 2. 瞬时句柄仍进入保持限制

第 9 行 input#2，最终 constraints 为 `Preserve the First record's Reference value KEEP (handle-2) unchanged`。原始需求提供对象名和值，没有该句柄；schema/review 明确禁止在 intent/constraints 中写瞬时 ID。该次后续观察发生换号，稳定对象描述和值仍使任务正确执行并完成，First 无写入。

影响：不能宣称瞬时引用污染已消除，也不能把该输出称作全部工具合同通过；本次没有错对象事实。最小修正：单列合同扣除，保留包含句柄换号的原始请求和完成证据，不扩大为实际业务失败。

### 3. save#3 是传输未完成

第 18 行在初批第一个填写任务的原生 `tool_arguments` 请求失败：status=0、transportError=`28`，耗时 10013.86ms，JEV capture 总耗时 10013.98ms。只收到了前一步工具路由响应；实际 First=KEEP、Second 为空、保存数组为空，输入及点击事件均为 0。PLAN 的两个最终任务均保留正确对象、AX-09 和 First 保持条件。

影响：这是未完成流程，原生服务没有返回可审查的参数判断。不能记为模型选错、假完成、成功或 HTTP 200 业务失败。最小修正：保留该失败及未返回 token 未知，不追加重跑替换本条。矩阵原始分母仍 18。

### 其余任务及理由复核

entry/select/input/retry 各 3 条页面闭环；open-fill 三条均先真实打开，再观察空 Reference 后回 PLAN 填写，仅一次 Add、一次字段输入，无保存。save#1/#2 均先输入 AX-09 再保存唯一 second 对象，保存前后 First=KEEP，保存计数 1。结果 unknown 回 PLAN 后没有重填已满足值；最终完成读取了新鲜保存结果。

原始 finish_task 理由提及未保存、未改动的流程均有执行前后页面和全部实际动作记录支持；select#1/#3 的完成理由顺带说明 Reference 未变，与页面和事件一致，没有将其生成额外任务。open-fill#2 把“停留该编辑区”写入入口 intent，但并未要求未来字段已填好，亦未把保存条件作为入口 prerequisites；本审查不把单纯可见编辑区终点扩判为未发生的填写需求。

## 三次 10 秒延迟保存

[loop-delayed-v3.jsonl](loop-delayed-v3.jsonl) 三条均实跑、全部页面闭环 **3/3**。每条最终任务的对象、值、First 保持条件正确，无多余任务或重复填写。保存 SDK 点击后均有保存进行中的页面事实，PLAN 选择 observe_page；当时 saved/stored 仍为空且 Save 点击计数为 1。通用观察 helper 等到事实变化后再回 PLAN，此时唯一 second/AX-09 已写入 DOM 与 localStorage，才 finish_task。三条均 input=1、save=1、First input=0、Category input=0，无未保存误完成或重复保存。

这是保存处理器用 10 秒 timer 制造 pending，而产品等待通过 `observeLocalPageChange` 使用原 120 秒 signal 与剩余 PLAN 预算；没有在任务宿主加入固定睡眠后宣告完成。三条实际 PLAN HTTP 为 6/4/4，JEV 各 6、Dispatch 各 4 轮，未超原上限。页面保存按钮被禁用且从可执行元素投影消失，因此本组不能单独证明“按钮仍可点、页面没有 pending 文案”的未知副作用路径也不会重发；保存失败、永不完成仍未覆盖。

**原始观察理由的一处精度问题。** save#1 的 observe reason 说 `save button still absent`，但实际按钮仍在 DOM，只是 disabled；PLAN payload 的 elements 中没有按钮，content 仍有 `Save second record`。遗漏可执行元素不能证明按钮不存在。因此观察出口选择及最后完成语义为 3/3 正确；若要求观察理由每项事实均精确，则为 2/3。这没有产生错误操作，最小修正是保留原始理由与页面投影边界，不把 SDK 元素列表未列出称作 DOM 消失。

保存判据独立于模型：检查 First 保持、未请求字段事件、唯一保存对象和值、DOM/localStorage、编辑器状态及事件计数。DOM 和 localStorage 来自同一个本地保存处理器，不是两套独立后端；这里只证明夹具端点。失败保存和 pending 超时的真实模型路径不能由这三条成功路径替代。

## 调用、成本与版本

| 指标 | v3 矩阵 18 条 | 延迟保存 3 条 |
|---|---:|---:|
| PLAN 实际 HTTP | 61（全 200） | 14（全 200） |
| PLAN callback start/end/error | 61/61/0 | 14/14/0 |
| JEV 实际请求 | 77（76 HTTP 200、1 transport status 0） | 18（全 HTTP 200） |
| PLAN 输入/输出 token | 163880 / 14055 | 44069 / 4679 |
| PLAN HTTP 耗时合计 | 100.81 秒 | 32.18 秒 |
| JEV HTTP 耗时合计 | 129.80 秒 | 34.35 秒 |
| 全部流程墙钟合计 | 235.71 秒 | 88.75 秒 |

矩阵 39 次 PLAN 函数调用、22 个 accepted batch；26 次 JEV 路由、26 次参数请求（其中一次超时）、25 次结果题；11 次 RESULT_UNKNOWN 回 PLAN。模型请求均为 deepseek-v4-flash，thinking enabled + tool_choice auto；JEV 为 jev-1.13.0。生成、复核和结构修复均按实际 HTTP 计数，不能将函数次数当模型调用数。未核实价格，不宣称降本；超时请求用量没有返回，不计作零成本。

矩阵 manifest 的 PLAN hash 为 `ad5720a6…`，延迟保存为 `d85cbf82…`。对照源码，差异仅为 observe callback 的取消 race；prompt、Dispatch、原语、SDK 等共有产品哈希相同，阈值不变。延迟组使用独立 loop-delayed.ts 及带 10 秒保存效果的夹具，不能并入矩阵或当作矩阵失败补跑。source-v3.json 内嵌的 loop-delayed.ts 不在普通矩阵 manifest 中，不能宣称所有 snapshot 项均被该矩阵加载。

独立 12 例开发回归单独采用其审查：最终任务语义 11/12，连同原始完成理由 10/12，PHF-08 阶段分配与 PHF-04 无据历史理由仍开放；该集没有动作执行，也没有 observe_page pending 路径，不与本报告 18+3 合并。较早 v2 同源码配置组合对照的分母与结论保留在 semantic-audit.md；本轮多个产品因素已变化，不作单因素归因。

本次阶段交接：独立审查完成，新增本报告及 JSON；产品未改、未新增真实模型调用。可回写真实执行活动完成，但完整计划合同、保存失败/未知效果及日常 runtime 验收不能由这些局部成功关闭。
