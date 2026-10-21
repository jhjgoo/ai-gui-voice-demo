# 参数题结构范围诊断（未采纳产品）

**博查 3/3 解除了输入超限并选择合理出发地祖先；原生 3/3 仍拒选。** 本诊断只调用模型，没有修改产品、既有测试或用户页面，没有继续盲调。不能据此宣布完整业务可执行，或改变主线程冻结的 48 场景版本。

原始输入沿用 trace `af77800b-e927-4400-bccd-d9e6289cc64d` / callIndex 9，计划入口为 n7“出发地”。机械规则只取锚点自身、沿 parent 的祖先、锚点的后代；本输入没有 owner/portal 关系，脚本对此有断言，因此不假称已经验证 portal 投影。保留节点为 n0(dialog)、n4、n5、n6(出发地)、n7(出发地)。

20 节点缩为 5；27 参数选项缩为 5（4 个对应节点的原 click 动作加原 decline）。所有保留节点原字段包括 actions 完整保留，所有保留 criteria 字符串逐字不变。task/intent/value/constraints、page.content 及其他 state 均未改；coverage 明确是局部且可 expand。没有语义筛选、业务关键词分支、修改 intent、简写候选字段或删除结果题整页。

**该候选改变了节点和候选范围，并非无损压缩。** 特别是祖先的其他子树不自动包含，本例的目的地、时间、往返模式、保存和关闭候选不在当前子范围。当前产品原候选集未修改。

| 请求 | 次数 | HTTP / 选择 | 用量及判断 |
| --- | ---: | --- | --- |
| 博查原始 | 1（复用已有同 hash 基线） | 422 token_budget_exceeded | counted_tokens=34194、limit=32768、count_complete=false |
| 原生原始 | 1（本次新增） | 200 / decline | input_tokens=2647；未选择目标动作 |
| 博查局部范围 | 3 | 均 200 / click n6 | 每次 input_tokens=3525；n6 是 n7 的出发地祖先，保留原 click 能力，属于合理揭示目标的提议 |
| 原生局部范围 | 3 | 均 200 / decline | 每次 input_tokens=1135；技术成功但没有选择进展 |

7 个新增响应均通过生产 `validateJevResponse` 的 keys、分布与类型检查。拒选不被绕过为执行。博查 n6 提议没有实际点击，所以不认证页面一定展开或城市设置成功。

之前只删 actions 的博查候选仍报 33610/32768；本次缩小结构范围和候选集合才解除该例超限。这支持“参数题扩展过宽会放大 provider 展开成本”的局部解释。因为本次同时缩节点与相应候选，不能精确分离每部分贡献；博查成功 usage 与失败中未完整计数的 expanded_input_tokens 不是可直接相减的同口径指标。

下一步依据：如后续计划采用结构局部候选，需独立验证本层无合适动作时可扩展、跨树 portal/owner 关系、真实需要祖先其他子树的路径，以及 full-page 约束仍正确。当前单个城市入口不是普遍适用性证据；原生仍拒选说明仅缩范围不足以解决该 provider 的语义选择。本轮不实施这些后续改动，也不继续试其他提示/删字段。

输入及 oracle（未进请求）：`provider-anchor-scope-inputs.json`；全部原始输出：`provider-anchor-scope-replay.jsonl`；脚本与日志同 stem。`provider-anchor-scope-verification.json` 保存响应验证、复用基线 hash 一致性及产物哈希。凭证仅经 `.env` 读取、未输出。
