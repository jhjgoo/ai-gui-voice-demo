# 冻结版本完整模块循环：PLAN 配置对照

两批共排期 36 条，实际执行 35 条；1 条因同场景已出现重复副作用而跳过。**thinking enabled/auto 为 8/18 完整合同通过，disabled/required 为 11/18。两种配置都不能支持新循环整体验收，也不能据这组小样本推广某个 PLAN 配置。**

本轮直接经过自然 PLAN → 产品 Dispatch → 原生 `jev-1.13.0` → Chrome 中实际 SDK → PLAN，未注入计划或变换产品请求。成功必须独立页面终点正确、无额外副作用、所需分支真实触发，并由 PLAN 完成。阻塞流程没有被脚本强行送去 PLAN 救回。

## 冻结与可比性

- 两批 `*-manifest.json` 的全部源码哈希一致。脚本同为 `loop-stable.ts`，六个任务/夹具、0.70 工具路由、0.80 动作/结果采纳、0.20 差值及结果否定门槛不变。
- 唯一配置变化是 PLAN `thinking: enabled + tool_choice:auto` 与 `thinking: disabled + tool_choice:required`；所有实际 HTTP 请求逐一核对。请求模型 `deepseek-v4-flash`，实际返回模型均 `deepseek-flash`。提示词/schema 不变，没有额外修补或删改模型任务。
- 每流程最多 6 轮 Dispatch、18 次 JEV、6 次 PLAN、120 秒。每例独立 browser context；失败保留，无额外重跑挑成功。
- 顺序为先完整 enabled 批再完整 disabled 批，并非交错随机试验；每场景只有 3 次，不支持统计优劣或效率推广结论。
- 此前 `loop.jsonl` 的十八条使用 main/form 结构变体（6/18），属于保留的探索证据；它改变了旧四夹具结构，不混入本表。正式两批恢复了旧 fieldset/section 结构。

## 用户结果与合同

| 场景 | enabled/auto | disabled/required | 未闭合行为 |
|---|---:|---:|---|
| 下拉选择 | 2/3 | 3/3 | enabled 一次页面已正确，但附加 no-save 约束持续 unknown |
| 打开编辑区 | 3/3 | 3/3 | 此局部入口在本组通过 |
| 指定对象输入 | 1/3 | 3/3 | enabled 一次路由低置信、一次原生传输失败 |
| 页面拒绝后重试 | 2/3 | 2/3 | disabled 第三条虽页面正确并结束，PLAN 仍生成额外 Category 保持任务 |
| 打开后回 PLAN 补批填写 | 0/3 | 0/3 | 未触发打开后的第二批；disabled 一条重复 Add，余下一条停跑 |
| 填写并保存 | 0/3 | 0/3 | disabled 两条实际保存正确，随后路由低置信，未到最终 PLAN 完成 |
| 合计 | **8/18** | **11/18** | 全链未闭合 |

自动 `combinedPass` 仅检查真实执行/终点，数字分别为 8/18、12/18。独立人工审阅所有 35 条已执行初始 PLAN 后，disabled `retry#3` 的 `1:1` 任务为 `Leave the Category selection unchanged (no selection requested)`，违反“保持限制不能独立成任务”的合同，故完整合同通过为 11/18；原自动成功行不改写。见 [独立 PLAN 审阅](loop-plan-audit.json)。

页面终点正确分别 9/18、14/18；不能把页面正确当自主结束。没有发现错对象或假完成。disabled `open-fill#2` 的 Add 点击和处理计数均为 2，oracle 识别额外副作用，`open-fill#3` 明确 skipped；这不是第三次模型失败或第三次实际调用。

## 阻塞位置及可定位依据

| 最终出口（互斥分类） | enabled | disabled |
|---|---:|---:|
| 自动执行与 PLAN 均结束 | 8 | 12（其中 1 条 PLAN 合同不通过） |
| 结果 unknown 耗尽轮次 | 1 | 0 |
| 动作参数低置信 | 6 | 1 |
| 工具路由低置信 | 2 | 3 |
| 原生传输失败 | 1 | 0 |
| 额外副作用 | 0 | 1 |
| 未执行 | 0 | 1 |

- **PLAN 多余任务仍存在。** disabled `retry#3` 把未请求且已空的 Category 变为独立保持任务，JEV 为它额外做结果核对后最终完成。thinking 这 18 条没有独立保持任务，但这不是所有任务/配置的消除证明。
- **附加约束能把正确结果变为 unknown。** enabled `select#1` 的原需求仅选择 Blue；PLAN 增加 `Do not submit or save the page`。结果主条件及另外两条保持约束满足，唯该条件持续 unknown（满足概率 0.52→0.29），六轮用尽。enabled 共 7 次 unknown 核对，涉及 3 条 run；disabled 共 3 次，涉及 3 条 run。部分 unknown 后恢复成功，不能把每次 unknown 都当终局失败。
- **入口完成后会再次激活入口。** disabled `open-fill#2` 首次 Add 后新编辑区已出现，结果主条件 satisfied=0.80，携带的“填好后停留在编辑区，不保存”约束状态为 unknown（满足概率 0.15）；之后 JEV 又选择 Add 并实际点击。证据支持“局部入口的阶段限制未核清，继续执行造成重复”的链路，尚不足以声称已定位模型内部原因。不能用降阈值、删除限制或脚本代填掩盖。
- **保存成功仍不能自行结束。** disabled `save#2/#3` 的独立保存 DOM 与 localStorage 均为唯一 `second/AX-09`，保存计数恰 1；下一步工具路由低置信。未调用后续 PLAN，因此完整流程失败。这里保存效果真实成立，不能归因成 SDK 没保存。
- **其余低置信需按题层继续取证。** 参数题与路由题的原始概率、候选和请求已保留。当前可确认它们没有达到原门槛，不能仅从低概率断言 PLAN 或 SDK 是根因。

## 调用、耗时与全部失败

| 指标 | enabled/auto | disabled/required |
|---|---:|---:|
| 已执行流程 | 18 | 17 |
| 原生 JEV 实际请求 | 78（77 HTTP 200，1 传输失败） | 93（全 HTTP 200） |
| PLAN 实际 HTTP 请求 | 26（全 HTTP 200） | 29（全 HTTP 200） |
| PLAN callback start/end/error | 26/26/0 | 29/29/0 |
| PLAN 输入/输出 token | 56989 / 6097 | 66360 / 2620 |
| 已返回 JEV 输入/输出 token | 100360 / 5602 | 120935 / 6584 |
| 所有已执行流程墙钟合计 | 197.78 秒 | 193.83 秒 |

传输失败为 enabled `input#2` 的原生 curl 请求，原始状态 0；不是 HTTP 200 业务失败。失败请求的未返回用量未知，不计作零成本。价格未核实，不计算费用或宣称降本。两批完成覆盖不同，不以其总时长或成功子集中位数声称一种配置更快。

证据：[`loop-stable.jsonl`](loop-stable.jsonl)、[`loop-disabled.jsonl`](loop-disabled.jsonl)、各自 `-events.jsonl`/`-manifest.json`/`-console.log`，以及 [`loop-stable-summary.json`](loop-stable-summary.json)、[`loop-disabled-summary.json`](loop-disabled-summary.json)。可用 `python3 docs/validation/2026-10-12-jev-result-plan-fix/summarize-loops.py` 重算统计；人工合同修正来自 `loop-plan-audit.json`，不会改原始结果。

这些是新架构模块链路和本地夹具证据，不是日常 runtime 会话、真实业务后台保存、R6 或 Agent 对照验收。六夹具没有 `button[role=combobox]`；后续该控件 SDK 修复需单独取证，不把它倒写成本批版本事实。
