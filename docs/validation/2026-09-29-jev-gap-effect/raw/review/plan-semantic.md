# concise PLAN candidate 独立语义审查

输入：`../concise-results.jsonl`，48 条中仅审 candidate 24 条（8 案例 × repeat 0/1/2）。逐条读取 task、页面事实、初始 material（patch 例）、tool 输出及合并后 material；不把 checker 的 pending/空失败列表当语义通过。行号为该 JSONL 一基行号。

| 案例 | repeat 0 / 1 / 2 所在行 | 独立语义结论 |
| --- | --- | --- |
| search-exact | 3 / 17 / 34 | **r0 明确失败，checker 漏报**：将供应商全名中的“上海”新增为独立 v_city、所在地 fieldIntent 及“将范围限定为上海”coverage。用户仅给精确名称，页面也无城市筛选字段；因此新增未请求内容/字段义务。r1 未发现问题。r2 使用 object_state，与仅字段选择的终点不符，checker 已报。 |
| action-only | 1 / 18 / 35 | 三次均保留单次创建、空备值及 object_state，未虚构必填 gap。r1 objectRef 写“一次性记录”有把次数误作类型的措辞漂移，但未生成额外类型值；r2“并保存”可属于创建结果的持久化表述，现有输入不足以判成独立越权保存。 |
| PLAN-EVAL-03 | 6 / 23 / 38 | 三次金额 150/200/200 均是授权范围内整数，日期正确，无额外 gap，创建终点正确。r1 source 为 `agent-estimate (integer within user-specified 100-300 range)`，不符合要求的简短标签；checker `valueBounds:0` 来自 source 精确匹配失败，**并非数值越界**。 |
| PLAN-EVAL-04 | 7 / 24 / 39 | 三次保留日期及金额 user_fact 问题，没有猜金额；gap 只关联该费用目标，创建终点未丢失。未发现 checker 外的确定错误。 |
| PLAN-EVAL-07 | 10 / 27 / 42 | r0/r1 精确法人值、field_state、无虚构 gap。**r2 明确增加未经请求的路径，checker 漏报**：hints 写空选项“可能需要按输入值匹配或新建”。用户只要求法人字段填海岚科技，未授权新建法人实体，空选项也不证明实体不存在。该操作暗示还违背材料不预写浏览器步骤的约束。 |
| PLAN-EVAL-08 | 11 / 28 / 44 | 三次只准备标题值，保留其他字段不变的 constraints，未把人民币等页面值转为待写数据；field_state 正确。未发现遗漏。 |
| PLAN-EVAL-09 | 15 / 29 / 47 | 三次保留资产名称，所属地点真实 gap 与页面两个选项，不猜地点；创建终点正确。r2 gap 文案将必填归为“用户声明”，实际来源是页面 required；属来源归因不准，不改变缺口真实性或授权范围。 |
| PLAN-EVAL-14 | 13 / 32 / 45 | 三次生成 217/217/237，保留日期/标题及值 ID，关闭金额 gap，并保留日期不变约束。**r0 终点扩大疑点**：将输入 outcome“日期和金额已填写”改为“已保存”，不来自最新回答；但输入 fixture 已标 object_state，原合同自身存在“填写/持久化”的歧义，不能把此单列为已证实的候选新增错误。r1/r2 无新终点变化；r1 为无关标题 goal 补 constraints:[] 语义等价。 |

明确 checker 外遗漏为 search-exact r0 的额外城市义务、PLAN-EVAL-07 r2 的未授权新建暗示。搜索 r2 的终点错误已被 checker 捕获；估值 r1 为来源标签契约问题。不得据此将该候选记成 24/24 语义通过。

材料输出不是页面结果。本审查没有重放真实页面，也没有证明任何记录已创建或字段已选定；r0 patch 的终点疑点应连同输入 fixture 的 object_state 一起裁决，不用 checker 的宽松检查替代合同判断。
