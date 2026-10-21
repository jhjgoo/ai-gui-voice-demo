# 未知回执完成核对与宿主收口

2026-10-09，继续恢复包2.1/2.3及参数包2.6/2.7；博查`bocha-jev-v1`仅用于调试进程，主模型`deepseek-v4-flash`、thinking关闭、Gate关闭。没有改变全局provider、数值采纳阈值或普通Agent提示词，未执行统一服务重启/部署。本轮没有远端Langfuse回读。

## 已落实的两处根因修复

1. **Dispatch入口**：无备值的`object_state`目标原先必须有`succeeded+satisfied`回执，才可能进入完成核对。真实故障中SDK已读到页面变化，丢回执却让完成题不可达。现在保存派发前SDK内容；同document新revision且预期效果读回成立的未知click/pressKey，可进入独立完成题。变化仅允许提问，不能直接证明完成；no/低置信仍不重发未决命令，其他合法动作继续按既有路径判断。
2. **宿主收口**：Dispatch核对yes后，`finish_task`仍无条件以旧`uncertain`拒绝。现在仅当JEV TaskMaterial全部目标已核对、未决派发为空，保存本次完成决策对应的观察引用；同观察的finish可以采用此核对。每轮清空凭据，LLM工具参数不能生成它。**不改写原回执为成功**；普通Agent以及failed/rejected/stale/partial、必填项、展开候选等检查继续生效。

最终未知结构完成题仅提供`goal.outcome/objectRef/constraints`、SDK `before.content/current.content`。不混入动作候选、旧传输effect、内部completion枚举或空values；普通约束完成题保持原输入与题意。仍使用原`readback_matches_goal`和原概率阈值。完成诊断的decisionOrigin准确记为JEV，不再将这类核对写成确定性代码完成。

对照同一实际请求，最初候选1724 UTF-8 bytes/961输入token，最终687 bytes/490输入token；这是局部输入减少，不是端到端速度或成本收益。未知回包的15秒等待仍存在，博查价格仍未知。

源码差异：[controller](jev-fill-controller.ts.patch)、[宿主](agent.ts.patch)。PLAN/schema/SDK/Gate未修改。另新增一个有明确计数标签的浏览器变体，原裸计数和原失败数据完整保留，不能把换fixture当原场景修复。

## 真实模型与浏览器结果

所有42轮自然语言→真实PLAN→博查→真实SDK尝试保留，不把中间版本合并成最终成绩。

| 版本 | 正常创建 | 原裸计数丢回执 | 新标签丢回执 | 结论 |
| --- | --- | --- | --- | --- |
| 仅打通完成题入口 | 3/3 | 0/3 | 未运行 | 完成题仍拒绝结果 |
| 前后观察富视图 | 3/3 | 0/3 | 0/3 | 不能采用局部固定请求分数作产品证明 |
| 精简完成题，宿主未修 | 3/3 | 0/3 | 0/3 | 六次JEV均yes>0.92、计数均1，宿主uncertain阻止收口 |
| 宿主修复后的第一批 | 3/3 | 2/3 | 3/3 | 一次PROVIDER_TIMEOUT，保留为失败 |
| 同生产源码确认批 | 3/3 | 3/3 | 2/3 | 标签场景一次动作LOW_CONFIDENCE，计数0，未触发丢回执 |

最终两批各8/9完整；原丢回执场景确认批3/3自主收口、每轮只创建一次。不能宣布JEV模式稳定或全部任务完成。第一批模型超时恰逢本机检查严重变慢，但没有足够证据证明完全由本机资源造成；不删除、不改记成功。

固定输入共244次博查调用：入口探针18、四组对照72、单因素消融18、首轮留出30、结果聚焦40、最终54、约束12。全部请求/答案保留。最初仅去旧effect未改善，不能将其单独称为根因；结果聚焦与短同向完成题组合才改善本组行为。

最终54请求含10类已见回归及8类新留出，各3次。已见正例发布状态仍未采纳；新留出中上传/收起/归档可采纳，删除目标未采纳；错误删除邻例倾向yes约0.69但未越过阈值。**未误采纳不等于高置信正确判断**，三次概率相同也不代表三份独立泛化证据。另4类约束×3：正确工作区可完成，错误工作区、重复创建两条、尚未保存均拒绝。新留出现在均已见，后续不得再称盲测。

## 为什么先前自测没暴露宿主问题

原集成测试丢的是三个字段中的第一个回执，后续成功字段覆盖了`lastActionStatus`。这只能证明中途恢复，不能证明最后一步恢复。新增唯一/最后动作丢回执测试先失败，修复后完成，同时保留原状态uncertain；必填项未满足仍等待，普通Agent的完成声明不能绕过未知回执。没有用“把状态改成成功”修测试。

## 绑定冲突候选：实验失败，未合入

历史`jev-browser-284b7b80-41d3-48e0-844a-6788aa245dd2-two-object-create-3-jev-A`共34动作、7次JEV，数字与单位在同一框交替。`boundCandidate`及`nextIntentCandidates`两条确定性捷径放大了错误绑定。

候选令冲突目标复用`requiresJev`，并加入`otherIntentsAtTarget`。最初fixture未启动journal导致未触及该问题，修正后用隔离旧源码复放，两项有效红测均证明第三次绕过JEV；候选304项controller检查通过。但12次真实交错对照：将USD写入金额框的错误yes概率仍约0.960→0.912，恢复数字的yes却0.838→0.750。**候选路由和新参数均已撤回**，实验源码/测试保留在归档，未将其算入最终产品测试数或正确性提升。

这说明需要同时处理PLAN多备值、目标与字段的语义匹配、冲突绑定的恢复；简单增加一次JEV或追加state不能根治。该问题继续开放。

## 工程验证、版本与边界

- 最终串行全量1107通过、5跳过；构建及2产物检查通过；最终40浏览器回归通过。普通Agent prompt冻结检查通过。
- 一次并行全量异常耗时859.89秒，76失败、1worker错误，包含大量超时；后续串行31.70秒通过。原失败日志保留，不靠增大测试超时消除失败。异常批结束后观察到索引及系统元数据进程高CPU，属于环境线索而非已证实唯一原因。
- 红绿：`red.log`完成入口4失败/2通过；`host-red.log`最后动作失败；其普通Agent测试首版错用了outcome字段，后改查既有waitingForUser及事件，错误日志保留；`unit-serial.log`为最终完整检查。绑定候选另用`red-valid.log`隔离旧源码复验。
- OpenSpec严格校验16项通过，迁移审计670个本地链接有效，git diff --check通过；这些文档检查不算产品验收。
- 仍缺十二类完整矩阵、Agent同初态配对、两轮业务R6、当前远端Langfuse核对和成本收益。恢复0/10、参数7/11、对象5/8不变；未归档。

[逐次结果和源码hash](summary.json)，[全部原始证据与未采用候选](raw-evidence.tar.gz)。归档不包含.env/API key。`browser-confirmation.json`与最终产品源码对应；绑定候选已精确还原为其前版本。

复验（使用新的输出路径，勿覆盖历史结果）：

```sh
npx vitest run --maxWorkers=1 --no-file-parallelism
npm run build
npx playwright test tests/e2e/jev-mode.spec.ts tests/e2e/jev-observation.spec.ts
JEV_MODEL=bocha-jev-v1 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case unknown-dispatch-result --repeats 3 --dispatch-shape A --out <new-result.json>
```
