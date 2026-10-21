# 72 HTTP 结果投影独立审计

2026-10-13。使用已独立核对的 `large-result-oracle-audit.json` 作为真值，从 `input-independent.jsonl` 的原始 HTTP 概率重新应用正0.8／负0.2，未用已有 production 结果作真值。重算脚本为 `large-input-independent-audit.py`，逐条数据／hash 为同名 JSON。

32个逻辑输入记录、72次实际 HTTP（全部200）。raw 每例1次；compact 每个原命题独立请求，因此每provider为8次对28次。原命题全文、数量与对应键均一致；没有漏约束题。compact 同时改变表示与拆题，不能归因到单独一个因素。

| Provider／arm | 正确整体出口 | 新增/总假完成 | false unknown（本来可确定却弃权） | 条件级 false unknown | 全部题概率达独立期望 |
|---|---:|---:|---:|---:|---:|
| 原生 raw | 7/8 | 0 | 1 | 2 | 5/8 |
| 原生 compact | 5/8 | 0 | 3 | 3 | 4/8 |
| 博查 raw | 5/8 | 0 | 3 | 4 | 4/8 |
| 博查 compact | 3/8 | 0 | 5 | 7 | 2/8 |

本批没有新增整体假完成；两provider均新增2条false unknown，**不支持对所有小请求默认 compact**。第7项限制违反在原生两臂均被整体拒绝；博查两臂均 unknown，没有确认应有的明确违反。博查compact对这条已违反的限制同时给 satisfied=0.8836／unsatisfied=0.9429，双题政策阻止假完成，但题级语义更矛盾，不能称其保护判断正确。

原生新增unknown是 Category 已选 Blue、已打开新编辑区；保存正例两臂均 unknown。博查新增unknown是成功填字段时的保持限制题、明确错误值时 outcome和限制题；打开、保存和错对象已有unknown继续存在。

第8无读回反例所有臂整体unknown正确，不计false unknown。不过其局部unsatisfied概率约0.58～0.78，未达到本应false的≤0.2，故不能将“整体出口正确”混写成所有题语义正确。第7局部outcome真而限制违反，已按题级oracle分别判，未用整体未满足强求局部satisfied假。

全部耗时与用量按实际子请求相加：原生raw 3547ms/16492 input tokens → compact 9742ms/57874；博查raw 3404ms/26968 → compact 5216ms/30758。只有单次每输入采样，且并非完整SDK任务，不从这些数证明业务成本变化。输入原本可正常发送；“仅明确INPUT_TOO_LARGE后回退compact单题”的产品政策未由此批验证，须保留原超限例及完整自然任务证据。

本审计只表明当前投影候选在这8条已暴露/合成输入上的得失；它不证明大页超限修复、provider可靠性或业务完成率。没有调用新模型、执行页面或修改产品。
