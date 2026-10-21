# 补充回答后的跨目标约束更新

2026-10-09，继续`jev-recovery-acceptance` 2.2，关联1.2/1.3/2.1、参数2.5及TCON-JEV-03/05/08/09。**专用PLAN patch提示词局部优化已接入，完整JEV参数优化仍未完成。** 恢复0/10、参数7/11、对象5/8不变。

## 根因与改动

上轮自然语言补值的两个失败，完整材料、用户回答及页面均已进入PLAN patch。说明goal带有“金额稍后补充，暂不填写”的条件；用户提供金额后，patch只更新金额goal，说明goal上的旧条件仍存。随后JEV面对过期限制，不能正常继续。

原patch后缀要求“only changed goals”及“When only a value changes, preserve the existing constraints”，却没有明确条件受回答影响的其他goal也属于changed。当前修改仅替换这段：先检查每个goal的条件，再选择需要更新的goal；解除因缺值而暂时等待的条件，保留仍有效的对象范围、只填不保存等限制；明确约束变化本身就是goal变化。无新事实时不应改约束，不把新值重复写成条件。

本轮只有`src/server/jev-plan-prompts.ts`的patch后缀发生生产代码变化，见[精确增量](changes.patch)。initial/repair提示词、schema、控制器、SDK、普通Agent、Gate、采纳阈值均未改。用户要求的“PLAN负责材料语义、SDK负责机械执行”边界保持。

## 受控PLAN对照

配置：deepseek-v4-flash，thinking关闭，生产工具schema，无provider重试；264次实际离线调用。每例两臂交错各3次，expected不进入请求。

| 数据与候选 | 基线显式检查 | 候选显式检查 | 语义审阅结论 |
| --- | --- | --- | --- |
| 候选1：8旧patch例+2实际失败，60次 | 29/30 | 30/30 | 实际失败输入的过期等待条件解除1/6→4/6；仍漏其他goal，未采用 |
| 候选1：8新条件场景，48次 | 21/24 | 23/24 | 有无新事实却改条件、已知值仍留user_fact gap；原始失败保留 |
| 候选2：上述18例回归，108次 | 50/54 | 52/54 | 实际失败输入解除2/6→5/6；候选仍1次结构错误、1次已解决gap残留、1次旧等待残留 |
| 候选2冻结后的8新输入，48次 | 24/24 | 24/24 | 是已声明的场景变形，不是8个独立业务域；仍有无新事实时删等待文字，原缺值gap及no-save保留 |

显式检查涵盖值、引用、缺口等，**不会自动判断全部自由文本条件语义**。原`semanticVerdict`保持pending，不能将24/24当全面语义通过。结构/显式结果见[plan-summary.json](plan-summary.json)，有界人工判断与反例见[manual-review.json](manual-review.json)。候选1未采用；候选2凭后续真实patch/浏览器的局部改善接入，不宣称根治。

## 真实博查与浏览器验证

每进程`JEV_MODEL=bocha-jev-v1`，Dispatch A、Gate关闭，真实Chrome/SDK和合成页面；未进行每刻UAT。未修改全局.env、未统一重启服务，未核验用户当前服务是否加载此版。

| 批次 | 完整成功 | 证据边界 |
| --- | --- | --- |
| patch-baseline.json | 未运行任务 | 隔离脚本移到.logs后root路径未调整，SDK构建失败；0次任务，不计模型失败 |
| patch-baseline-fixed-harness.json | 4/6 | 交替冻结两个实际错误初始PLAN，各3次；真实问答→真实patch→博查→SDK。失败两次均未更新说明goal旧条件 |
| patch-candidate.json | 6/6 | 相同冻结初始材料；六次均真实回答、真实patch解除旧条件并正确填值、正常结束 |
| supplement-natural.json | 2/3 | 无预置PLAN。三个都实际回答且页面值正确；一个字段读回停滞，完整任务仍失败 |
| two-object-natural.json | 3/3 | 无预置PLAN，当前批次正确创建两条记录；此前名称漏备值失败未被此批抹去 |

所有结果、原始失败与独立页面oracle见[browser-summary.json](browser-summary.json)。冻结组的初始fill_plan由隔离脚本返回，**实际初始LLM调用为0**；Observer可能记录这次模型接口调用，不能据此声称真实初始规划。每组6次patch确实由真实主模型返回，JEV调用真实博查；脚本及hash单独保留，原benchmark harness hash不能代表隔离脚本。两批按基线后候选执行，未随机化时间顺序；样本小，不能证明统计显著、整体性能或成本收益。

## 新暴露的读回断点

自然语言失败轮的独立页面读回为“项目茶歇”和“66”，旧条件已经清空。patch同时把说明goal的outcome从“费用说明字段填入项目茶歇”改写成“费用说明字段填入项目茶歇，金额字段按后续补充单独填写”。因此不满足上一轮仅允许“除constraints外完全相同”的绑定保留条件；`applyPatch→clearChangedGoalState`清除了说明字段位置绑定。

下一题progress为unknown，候选却是费用说明label的click，博查yes约0.595低于0.8，被正确拒绝后停滞。它不是provider挂了、不是金额未填，也不是完成判断的低置信。完整证据为raw中的`natural-readback-failure.json`。

下一步仍在既有1.3/2.1内：区分“字段位置绑定的有效性”和“整个目标完成证据”。当前仅纯约束删减保留位置过窄，但不能直接放宽为任意语义改写保留。须先固定此次PLAN/patch/读回，沿字段意图、objectRef、value revision、document/target及新约束核对消费者，增加改对象/改字段/改值/新条件的反例；新完成仍以新鲜读回及当前约束为准。该生命周期调整本轮尚未实施，不降低阈值或增加label点击兜底。

初始PLAN漏名称和多动作排序弃权也仍开放。名称问题已经历多轮局部指令实验，不能因为当前3/3又宣称提示词足够；后续应连同材料表达和执行消费核对，而不是继续堆同义提醒。

## 工程证据与范围

- 定向单元/契约435项通过：PLAN evaluator、Agent、controller、task material。
- build通过：tsc、两个Vite产物及2项产物检查。
- JEV浏览器契约40项通过。
- 未重跑整个单元集；上一轮1144通过属于上一轮证据，不冒充本轮结果。
- 没有新增镜像提示词文本的单元断言；本改动的行为验证是同输入真实模型对照与真实patch/浏览器。沿用已有契约回归验证模式隔离。
- OpenSpec严格校验16项通过，迁移检查688条本地链接通过，git diff --check通过；仅是文档结构与溯源检查。
- 完整十二类/普通Agent配对、远端Langfuse闭环及业务R6未完成，原tasks不勾选、不归档。

## 复现与版本

[manifest.json](manifest.json)记录dirty工作区源码、prompt/schema、脚本、数据和raw哈希。[raw-evidence.tar.gz](raw-evidence.tar.gz)保留所有成功/失败及隔离脚本，无.env。解压到仓库`.logs/jev-constraint-revision-20261009/`；真实模型日志绝对路径按仓库位置调整。单独patch模式的复放是故障隔离，不能替代自然语言验收。

```sh
node --env-file-if-exists=.env --import tsx scripts/evaluate-jev-plan.ts --live --dataset .logs/jev-constraint-revision-20261009/candidate2-eval.json --repeats 3 --out .logs/next-constraint-eval.jsonl
JEV_MODEL=bocha-jev-v1 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case debug-missing-value-supplement --repeats 3 --dispatch-shape A --out .logs/next-constraint-browser.json
```
