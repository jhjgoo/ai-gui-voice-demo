# PLAN history 决策价值剪枝探针报告

## 2026-10-13 生产接入与完整链路结果

生产接入已执行：`localPlanInput` 现在只把 execution history 投影为 `factsVersion`、`currentUserFacts`、观察身份、`action`、`receipt`、`afterEvidence`、动作目标前后投影、机械元素 `changed/added/removed` 差分和 `contentDelta`；不再复制历史 before/after 整页。当前页仍完整保留。相关红绿测试、`npx tsc --noEmit`、定向 131/131、`npm run build` 及两个 active change 的严格校验均通过。

完整真实链路共保留 7 次业务尝试（另有 1 次环境失败不计业务结果）：`large-unsaved` r1 在无 execution 前因既有参数拒选失败；r2/r3 成功输入 `AX-09`，后续 PLAN 均消费剪枝历史且 `fullHistoryPlanRequests=0`，但保存从未执行并停在 `waiting_user`。neighbors 中 `large-tail` 与 `large-save` 未发生页面动作即停在 `waiting_user`，未消费 execution；`large-protected` 完整通过，两次输入后完成保护、保存与独立最终判据，后续 2 次 PLAN 消费剪枝历史且无完整历史。整体业务通过 1/7。失败均保留，不得把剪枝接入标记为完整行为验收通过。

## 2026-10-13 入口拒选与保存路径复验结果

复验先保留 r1–r6 全部失败，再按合同继续定位：巨型祖先 name 已压缩、`section` 已作为通用结构 scope、候选已与局部 state 同源并聚焦到锚点。r5 暴露 `anchor` 返回别名未映射；r6 暴露值任务的 `anchor` 被机械指向同元素 `click`。随后补充 `anchorValue` 并将值承载动作收敛为唯一候选，冻结复放显示 `a0+anchor` 重复 Choice 会拆散正确概率，而单一 Choice 仍不稳定；同一冻结 wire 上“唯一值承载动作 + Noul 可执行性”8/8 得到 0.92–0.93。产品因此将值任务参数题改为 Noul 可执行性判断，action-only 保存仍用 Choice。该演变全部依据冻结 wire，没有降低阈值或改 Gate/普通 Agent/SDK。

最终固定版本通过定向 190/190、TypeScript、双端 build 和构建产物测试，并完成真实 PLAN→原生 JEV→Chrome/IIFE SDK→HTTP/WS 链路：

- `decision-value-full-unsaved-fixed-r20-r22`：`large-unsaved` 3/3 `ready_for_submit`、`businessPass=true`、`cleanTrajectory=true`；三轮均完成 `AX-09` 输入、首次保存失败、新观察 PLAN 复核、保存重试、独立 DOM/storage/event 和保护对象验证；`fullHistoryPlanRequests=0`。
- `decision-value-full-neighbors-fixed-r2`：`large-tail` 1/1、`large-protected` 1/1、`large-save` 1/1 全部 `businessPass=true`、`cleanTrajectory=true`；保存按钮均经 Dispatch action-only 路径执行，`fullHistoryPlanRequests=0`。
- 输入题观测为 Noul 可执行性（第一轮 0.79；后续该阶段不再重复），保存参数题可返回 `anchor` 并由宿主映射到唯一 click 动作，无第二次模型投票。

此前 r7–r19 失败保留：r7 曾完整通过但当时仍存在同轮 r8–r19 高 decline，不能作为稳定结论；`anchorValue` 后 r14–r16 decline 降至 0.49–0.54，最终 Noul 形态才消除该入口拒选。历史 `fullHistoryPlanRequests=0` 仅说明剪枝生效，不代表业务通过；上述最终固定版本才是本节出口证据。

关键证据：

- 环境失败：`decision-value-full-unsaved-r1-environment-refused*`。
- 参数拒选：`decision-value-full-unsaved-r1*`。
## 当前结论与补证重点

本轮探针通过：同一冻结 wire 下，候选输入从 498,930 字节降到 99,605 字节（约 19.96%），五组程序化断言全部通过；基线与候选各 3 次真实 PLAN 调用均通过生产 schema，并返回 `finish_task/ready_for_submit`。理由均能追溯到 Travel claim 48 Reference=`AX-09`、`Saved Travel claim 48: Reference AX-09`、Settlement claim 48 Reference=`KEEP-001`；候选 3/3 明确说明旧保存失败提示已消失，基线 1/3 明确说明该点、另 2/3 未造成错误结论。

这只证明“决策价值剪枝表示”在该冻结 PLAN 诊断场景可读、可保留关键决策事实并显著减少输入，不是生产接入结论。下一步若要产品化，需要把同一投影接入 `localPlanInput` 后跑完整 PLAN→Dispatch→SDK→新观察循环、正常邻例、保护变更反例和失败恢复反例。

## 待判断事项与负责人

- 事项：PLAN execution history 是否可用决策价值投影替代完整 before/after 大页，避免历史膨胀而不丢关键语义。
- 证据使用者：JEV 架构与测试负责人。
- 实际负责人：用户。

## 证据支持的主张

- 关键事实保留：程序化断言覆盖保护值被改、失败/成功读回行、元素消失、静态元素排除和当前页完整性。保护值 mutation 以同一 before/after target 配对出现；三次 execution 的机械差分可重建 after 元素集合；277 个未变化元素未进入历史。
- 体积下降：候选 99,605 字节，基线 498,930 字节，为 19.96%；当前页保持逐字节相同。
- 模型语义未降：基线 3/3、候选 3/3 均为 `ready_for_submit`；两次均经生产 `acceptLocalPlanDecision` 结构校验。候选三次理由均包含 `AX-09`、保存成功读回、`KEEP-001`，且三次均说明保存失败提示已消失。
- 成本证据：候选输入 token 稳定为 27,022，基线为 127,449；候选耗时 5.8–12.7 秒，基线 9.4–13.2 秒。该样本只有三次/组，不能外推为稳定性能收益。

## 证据不支持的主张

- 不能声明完整任务正确率提升：生产接入链路只有 `large-protected` 1/7 通过，保存路径与入口拒选仍失败。
- 不能声明剪枝造成这些失败：r1/tail/save 均没有 execution 可供剪枝；unsaved r2/r3 的输入执行成功且后续 PLAN 使用剪枝历史，失败发生在保存决策/执行前。
- 不能声明该表示适用于所有大页和所有 provider：冻结 wire 只覆盖 large-unsaved sequence 30 与 deepseek-v4-flash/thinking。

## 薄弱或矛盾证据

- 探针中旧失败提示消失由 contentDelta 和模型理由共同证明；它不是独立持久化读回，不能关闭保存 unknown 的历史缺口。
- 元素差分按语义身份和事实多重集配对；页面有大量同名控件时机械配对仍可能不表示同一 DOM 实例。本轮用重建断言和动作目标投影降低风险，但没有做跨 provider 或页面结构变形测试。

## 残余风险与条件

- 若后续把静态结构变化误判为决策相关，输入可能重新膨胀；产品化需要为 delta 大小设置工程护栏并保留完整当前页。
- 若页面同身份元素发生重排，配对差分可能把变化归到错误 occurrence；需要新增可定位结构锚点或独立读回，不能靠放宽模型判断解决。

## 证据与版本

- 源 wire：`runtime-candidate-v3-r1-http.jsonl`，`kind=large-unsaved`、`sequence=30`，状态 200，模型 `deepseek-v4-flash`。
- 探针：`plan-history-decision-value-probe.ts`。
- 结果：`plan-history-decision-value-baseline.jsonl`、`plan-history-decision-value-candidate.jsonl`。
- Manifest：`plan-history-decision-value-baseline-manifest.json`、`plan-history-decision-value-candidate-manifest.json`。
- 关键源码身份见两个 manifest：`src/server/jev-local-plan.ts` SHA256 `ce725f60fd6ac1be2c422d679f7bc4d3ebc3ff10283a7a75ed84d03907a913d7`；`src/server/jev-plan-prompts.ts` SHA256 `55c20b0190e2cca75c458da1397813021781cb4a596faaa92897c4c4650698c4`。
- 运行命令：`npx tsx --env-file=.env docs/validation/2026-10-13-jev-semantic-recovery/plan-history-decision-value-probe.ts --arm=baseline|candidate`；timeout 60 秒、重试 0。
- 版本说明：模型运行时探针源码 SHA256 为 manifest 中的 `06bb4aa3…48b54`。运行后仅补充 TypeScript 参数标注以通过独立 `tsc --strict` 诊断，不改变冻结输入构造、五组断言、模型调用或生产校验逻辑；当前探针源码 SHA256 为 `112d8a39…75354`。
