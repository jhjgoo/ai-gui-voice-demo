# 参数拒绝的已有真实邻例

本次只读抽取既有 `runtime-candidate-v2-http.jsonl`，没有追加模型调用。完整八个请求与响应、逐字比较结果见 [JSON](parameters-positive-negative-neighbors.json)。这里的“正/负”指实际采用或拒绝结果，不表示用模型自身选择充当业务真值。

失败请求紧凑 JSON 为 8759 bytes；root 聚合 name 为 2683 bytes，content 为 4199 bytes，两段原文本合计约占请求79%。它们确实占主要输入；但现有邻例表明，在**完全相同 page、questions、候选及 value**下也出现过采用，不能把文本大或保护值缺失单独当作充分原因。

| HTTP 行 | 场景 | 实際选择 | 与相邻请求的差异 |
|---|---|---|---|
| 124 → 127 | large-tail 第1轮 | decline → a3 | 只有 intent 改写，去掉 intent 内重复的停留不保存；两条 constraints 完全相同 |
| 188 → 191 | large-protected 第1轮 | decline → a3 | intent 改写，同时加入明确的不保存限制；不是减少限制才采用 |
| 210 → 226 | large-save / large-unsaved 第1轮 | a3 → decline | intent 末尾句号及保护约束 throughout / always 等措辞不同；page 完全相同，参数模型看不到 fixture 故障脚本差别 |
| 354 → 357 | large-tail 第2轮 | decline → a3 | intent/value/questions/page 相同，约束删去 at all times；不能据此把弱化用户“始终”当产品修复 |

这些是定位线索，不能认定提示词改写造成改善：调用并非固定输入随机交错的因果实验，重复波动仍可能参与。共同的巨大 page 文本可能影响稳定性，但它并不阻止所有正确选择；补外部值18次实验也没有解除拒绝。当前最有根据的下一步是保留这四对精确请求，明确待查变量为任务/时间限制表达及冗余聚合文本的交互，而不是无界试句子。未授权进一步模型调用，未提出可采用产品改动。
