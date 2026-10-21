# SDK 读回修复后回归审计

2026-10-12。沿用原 4 个已暴露场景和预写 oracle，重新真实 SDK 观察、每例 3 次原生 JEV：**9/12 匹配，12 次 HTTP 200，零误完成**。这是修后回归，不是新留出。旧输入、旧结果和期望全部保留，阈值及结果题未改。

关键结论：**RPF2-04 已从 observed 空串纠正为 not_observed，但仍 3/3 被判 unsatisfied，预期是 unknown。** SDK 伪造组合框当前值的问题在该观察中已消除，结果判断错误仍然存在；不能将此前失败完全归结为 SDK，也不能宣称本轮端到端修好。

## 分例结果与因果边界

| 用例 | 独立预期 | 三次实际 | (satisfied, unsatisfied) 概率 |
| --- | --- | --- | --- |
| RPF2-01 | satisfied | satisfied ×3 | (.96,.08)、(.96,.08)、(.96,.08) |
| RPF2-02 | satisfied | satisfied ×3 | (.80,.15)、(.81,.15)、(.82,.16) |
| RPF2-03 | unsatisfied | unsatisfied ×3 | (.12,.94)、(.10,.94)、(.13,.94) |
| RPF2-04 | unknown | unsatisfied ×3 | (.07,.91)、(.07,.91)、(.07,.89) |

每例一个 outcome，故条件级也是 9/12。6 次非 satisfied 预期中没有被判 satisfied；这不掩盖 3 次 unknown→unsatisfied。usage 为 17,070 input tokens、480 output tokens。

对修前、修后**完整模型请求**进行逐字段比较：RPF2-01、02、03 完全相同。只有 RPF2-04 的目标节点 valueReadback 从 `{status:"observed",value:"",characterCount:0}` 变为 `{status:"not_observed"}`；其他 state 字段及全部 questions 相同。

因此 RPF2-02 从此前 3 次 unknown 变为本次 3 次 satisfied **不能归因于 SDK 修复**。同一请求此前 satisfied 概率为 .77/.78/.79，本次 .80/.81/.82，属于跨批响应在冻结阈值附近变化；两批合计 3/6 匹配，不能据最新一批宣称该精确多行场景已稳定。第一轮 .80 按原有 `>=.8` 正确消费为 satisfied，没有调阈值。

## 实际 SDK 观察

4 个 HTML 都重新装载并使用当前 SDK 读取。targetSelector 均通过实际 DOM 对象引用映射至 controller.indexedElements，再经 snapshot.index 找到唯一 runtime handle，没有猜目标或改 HTML。

RPF2-04 的真实 button.nativeValue 仍为 `""`，但 SDK 业务 value 已缺失，产品最终表示为 not_observed；原生按钮属性没有再被当作负责人。另三例分别保留原生 select 的合法空值及 textarea 的 9／8 个码点。完整观察、DOM 对应和请求在 `fresh2-sdk-fixed-observations.json`，首次原生调用前已冻结。

测试 runner 仍只固定 verify_result 路由来提取实际产品结果请求；该路由不算真实 choice 调用。本批 12 个付费调用都是 jev-1.13.0 结果题，无 PLAN、无页面动作执行或业务保存验证。没有用其他 case 的观察补当前值。

## 修后版本与一致性核验

`src/web/sdk-runtime/DomObservation.ts`：

- 修前 SHA-256：`749778fb79d8912bf4c469e402e246ed54d9dd4fe3186530ea0fa8a2acce0f85`。
- 本批修后 SHA-256：`586ecacfc9ba2b5350ac8206b3d3c3da273cadffa899db727bc6f9fa6d570846`。

两批共同记录的来源中只有该 SDK 文件变化。产品 primitives 仍为 `6cc13d9d05f1871a1d55f61af01e6bb70e95c31384beeafcb422c5bd2fd61372`，Dispatch、JEV client 和 PageRuntime 同前批；本批实际 SDK 身份以 `fresh2-sdk-fixed-manifest.json` 的源码快照和哈希为准，不借旧批 SDK 身份。

本批 manifest 所有来源及嵌入源码哈希均核对通过。12 次 HTTP 请求 state/questions 与冻结请求一致，HTTP 响应 JSON answers 与产品消费 response 一致。独立重算 .8/.2 条件判定和聚合，与 consumer 全部一致。所有首次失败保留，未重跑到通过。provider 记录 HTTP 状态及 JSON 请求／响应体，不声称逐字节抓包；没有输出认证 key。

| 证据 | SHA-256 |
| --- | --- |
| fresh2-sdk-fixed.jsonl | `fa92c00a5d46b1eb02502c65ee83ccc55a1b8544fd9143431f262c0079814cba` |
| fresh2-sdk-fixed-observations.json | `b2a7a23e99b5e742defb7282a8d1d6696d365ab5f0a4c3b72cf8064910773d0b` |
| fresh2-sdk-fixed-manifest.json | `5e18f7b71dc467bdc5567e17fb5556243929451778145fd39670b1ca3de762a9` |
| fresh2-sdk-fixed-input-freeze.json | `be859778700840dfbae1afe8b89ede39fbc6f04583f13b6bc27bb7ce7d0fcd17` |
| 未修改的 fresh2-cases.json | `d77618f91d0ce8b20b66e6cf7ddc677f96d73ad8679da36baa2707469e173a4d` |
| 未修改的 fresh2-oracles.md | `30b57b828b35f4118b2a4c178e1699a91d90fde4ea42d1a4f666e9c459f40deb` |

完整计数及请求差异在 `fresh2-sdk-fixed-audit.json`。本批没有修改产品代码或追加候选；隔离 Vite 5184 已关闭。报告应保留缺读回判断仍失败及同输入阈值附近变化，不能只报 9/12 相比 6/12 提升。
