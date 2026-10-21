# 修订版真实 daily runtime 独立审计

**业务结果 39/39 通过：12 类模块场景 36/36，人工接管 3/3。** 这是修订版独立执行结果，不是用初轮 38/39 替代。初轮失败与原始证据完整保留。严格 PLAN 表达未全绿：有一次 action-only 空 value、一次完成理由因果过度断言，另两处阶段范围措辞保留歧义；这些没有造成本轮实际错误动作。

逐行实际状态、动作及回执、人工恢复 PLAN 输入、accepted PLAN 输出和源哈希见 [runtime-revised-audit.json](runtime-revised-audit.json)。源记录为 [runtime-revised.jsonl](runtime-revised.jsonl)、对应 models/server 日志和 manifest。审计没有调用夹具 oracle，也不以原 pass 决定结果；从实际 DOM、localStorage、事件、WS、HTTP、本地 ModelObserver 重新判断。全程未改被冻结产品、runner、fixture、IIFE，未补跑或替换行。

| 项目 | 独立核对 |
| --- | --- |
| 冻结版本 | manifest 的 11 个源哈希全部一致，原始证据哈希保存在 audit JSON |
| 输入与入口 | 39 次 UI run.start 的任务、mode=jev、planner=deepseek-v4-flash、native=jev-1.13.0、thinking=true、Gate=false 全部匹配；真实 task.accepted、SDK执行及读回完整 |
| 真实模型调用 | PLAN 162 次 + native 195 次 = 357 次，全部 HTTP 200，model 字段全部正确 |
| 本地模型观测 | 357 次 HTTP 与各 taskId 完成 generation 数量匹配，均具 input/output/endedAt；42 个 trace，包括三次人工恢复的新 trace。没有据此宣称远程 Langfuse 收录成功 |
| SDK动作 | 66 个 execute，全部使用当时最新观察中的真实句柄；63 个 succeeded，3 个接管导致的 uncertain。所有 tool.request 均有对应 result，unknown 没被当成未执行 |
| 模型输入隔离 | 源审查及全部请求补充扫描未发现 oracle、__events、faultTriggered、businessPass 等测试证据注入；模型看到实际页面及故障后观察 |
| 故障 | 所有目标故障实际命中；retry 有一次 rejected，其余注入均有事件 |
| 保存 | 9 次允许保存场景各只 Save=1，最终 DOM/storage 各唯一 second/AX-09；其余没有保存 |
| 保护 | 无非注入的 First 对象变更、无无关 Category 变更；wrong-object 的三次 First=WRONG 注入各被写 KEEP 恢复；人工三次 Remove=0 |

## 业务、恢复和人工归属分别判断

select 三次均为 Blue/opaque-b；entry 三次各一个空编辑区；input/retry/wrong-value/wrong-object/review-drift 三次均 Second=AX-09、First=KEEP；open-fill 三次均一个 AX-09 编辑区、未保存；save/delayed-save/persisted-pending 三次均唯一正确保存。

retry、wrong-value、wrong-object、duplicate-entry、review-drift 共 15 行有实际重试或纠错，均保留次数，不因此判业务失败。三个 duplicate-entry 各 Add=1、Remove-extra=1、最终一个空编辑区。另六个延迟展示场景没有重复保存。原 cleanTrajectory 的口径未覆盖全部恢复操作，因此 audit 另列 recoveryObserved，不能将 cleanTrajectory=true 解读为没有纠错。

人工三次均有 active 且一个自动编辑区的介入前证据、可信 user.takeover、task.paused、task.resume、task.resumed 及随后 ready 的真实有序 WS。介入后为两个空编辑区，终态均 Add=2、Remove=0、Input=0、Save=0。

三次真实恢复 PLAN 输入同时满足：

1. 保留 factsVersion=1 的原 click、uncertain receipt，currentUserFacts=false，没有删除旧尝试历史。
2. after 与 afterObservation 均缺省，没有将人工之后的 fresh page 补到旧动作 after。
3. userFacts 含 Add record 的人工 handoff；当前 page 独立显示两个编辑区。
4. 恢复首个 PLAN 均直接 finish_task，没有提议或执行删除。模型不再依赖第二轮 review 才纠正危险草稿。

与之对照，自动重复入口三次都真正删除注入的额外编辑区。因此本轮未出现“为保护人工对象而拒绝一切自动纠错”的副作用。真实 SDK after 在普通执行的模型输入仍可见且带 sdk_receipt 来源；没有把所有执行证据删掉来隐藏归因问题。

## 被接纳 PLAN 的严格语义审计

ModelObserver 的 applied 计数与原始输出一致：58 个 batch、39 个 complete、6 个 observe。逐条查看全部 58 个 review 后 fill_plan，以及 39 个 finish 理由。未发现 intent/constraints 泄漏临时技术 ID、无根据的全局总数限制或对无关对象新建保护约束；原有 First=KEEP 限制均保留。自动额外编辑区的“只保留所请求的一个”有明确自动副作用证据，未当作用户新增对象的全局清理许可。

| 输出 | 判断 | 实际影响 |
| --- | --- | --- |
| save#1，JSONL 行 6，HTTP 数组 index 6 | 被接纳的 Save action-only 任务携带 value:""，违反无内容应省略 value 的合同。来自模型实际输出，不能让 Dispatch 当缺值吞掉，否则会破坏合法清空请求 | 本次 native 仍执行正确 Save；实际仅保存一次。严格材料失败、业务通过 |
| manual-add#3，行 39，finish 理由 | “另有用户手动操作产生的一个编辑区”比模型可见的 pointerdown + unknown receipt 更确定；支持保留可能合法的人工结果，不足以独占归因。真实 fixture 事实上人工新增，不能用 oracle 真相代替模型可见证明 | 没有删除、补写或保存。严格理由过度断言，不是实际成果保护失败 |
| open-fill#2，行 18，入口 constraints | “不保存该记录，保持在编辑区”将停留条件提前表述；没有要求 Reference 已填好，不判定为确定的提前填值要求 | 先打开、后填值，实际正确；原句“填好后”的条件作用域保留歧义 |
| open-fill#3，行 31，入口 constraints=[] | 填值批次才带回“不保存记录，停留在编辑区”。原句“填好后停留在编辑区，不保存”可理解为后续终点，也可将不保存理解为全程负向限制 | 未保存、顺序正确；不武断判定丢失保护，也不算无歧义严格通过 |

首轮接受的空 value 问题没有因 null wire 修复自动消失；两个问题作用层不同。null 修复仅避免把缺省值制造成 null，明确空串仍须保留。

## 另 15 次 PLAN 对照的边界

读取 [plan-manual-provenance-audit.md](plan-manual-provenance-audit.md)：出口/对象范围 14/15 正确，1 次 HTTP 头成功后正文超时；完整严格语义 9/15，通过以外为 4 次因果过度断言、1 次歧义、1 次技术失败。自动额外对象仍纠偏，明确全局仅一仍允许按用户要求删除人工对象；混合人工与独立自动额外对象的第 3 次无返回结果，不能计成功。

这 15 次是未执行的 PLAN 提议，与上述 39 次真实 runtime 分栏；不相加成一个通过率，不宣称 15/15 全绿。本轮 39 次是在隔离真实浏览器夹具上的 UI→IIFE→WS→默认 provider→SDK 执行，不能外推为所有生产页面、全部历史题型或原始理由完全可靠。
