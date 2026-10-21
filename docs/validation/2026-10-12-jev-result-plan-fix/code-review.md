# 结果证据投影独立审查

审查日期：2026-10-12。审查范围限定为本轮 `projectLocalResultEvidence`、`verify_result` 接入及三个相关测试文件；生产代码基线为本目录 `before-source.json`。未审查其余 dirty 改动，未采用或修改 PLAN 提示候选。沿用 requesting-code-review、Ponytail 与 checking-solutions 的审查方法。

**结论：本轮限定差异中未发现可证明的功能缺陷。** 这是证据表示的机械重排，没有新增完成判断、业务关键词规则或阈值变更。该结论不证明真实模型准确率或完整任务验收通过。

已核对的关键连接：

- `verify_result` 仍从全量当前观察投影节点；新 helper 将每个当前/历史节点保留在有效配对或 unpaired 集合中。原始索引保留，可重建原顺序。节点的 `parent`、`owners`、`selectedOption`、`state` 等字段原样保留；对应 ID 未改变。页面 anchor、正文、覆盖说明、读回和约束也保留。
- 身份来源仍是调用处的同 document、同 instanceId 且前后各唯一的关系。helper 不依据名称、值相等或数组顺序推断身份；重复节点 ID、重复前端/后端链接及悬空链接不形成配对，相关节点保留在 unpaired 集合。缺少历史时不补造历史。
- 当前空字符串被标为有实际 value 读回；缺少 value 或 value 为 undefined 被标为不可读回，JSON 序列化后仍可区分。显式 null、false、0 原样保留，标记只说明字段存在，不说明业务值有效或结果满足。历史节点未增加标记，但原值及缺失状态未被填成空值。
- `localResultRequest` 和 `consumeLocalResult` 从定义起至文件末尾与冻结基线逐字一致；`localChoice` 与基线逐字一致。Dispatch 的本轮差异仅增加 helper 导入和包裹结果请求状态。结果、约束题意和 .70/.80/.20 的既有采纳合同未改。
- E2E 适配把配对及 unpaired 节点合并后检查事实，仍保留独立 DOM 值、可见性、可编辑性与事件次数断言；没有用新增配对结构直接宣告完成。

审查期间执行：

- `npx vitest run tests/jev-local-primitives.test.ts tests/jev-local-dispatch.test.ts`：55 通过，0 失败。
- 独立内存断言：10 组“无链接/正常链接/一对多/多对一/悬空链接 × 正序/重排”输入，验证节点无损重建、关系保留、输入未变异、空值经 JSON 的区分，以及投影前后问题完全相同；全部通过。断言未写入生产或测试文件。
- MCP 图未检索到新增 helper，coverage 提示相关文件 metadata_changed；本次以实际文件及冻结 source 的直接 diff 为准，没有把旧图当成最新实现。

审查版本 SHA-256：

| 文件 | SHA-256 |
| --- | --- |
| `src/server/jev-local-primitives.ts` | `ff164c06b51ac0f7a049be5f204e4ad269b303770f4a3cade0c545eea07e555d` |
| `src/server/jev-local-dispatch.ts` | `86b3d214e3b3640b278fa703bcf72a0418564e48f34a41adcdd8586137bc7ce5` |
| `tests/jev-local-primitives.test.ts` | `f8822b2dbc7c8541f011a692cd3550e7e207790edef5ab99aca4d8d0cf1ac643` |
| `tests/jev-local-dispatch.test.ts` | `e348e6af2e2f5b3f54c54217d57efa8f79de498cc0f93aad3382d0101ec0746c` |
| `tests/e2e/jev-local-dispatch.spec.ts` | `9d1a238bbb7af238928b6815cc1284c28ae3ef05a65e761bb5ad62a5d728b4c0` |

未执行真实 provider 请求，未重跑浏览器、全量测试或构建；这些执行证据由主任务单独对账。节点重排改变模型输入形式，模型行为收益和回归风险必须以真实冻结对照与完整任务证据判定，不能由本次机械无损检查推出。
