# 真实 daily runtime 39 次独立审计

审计对象是 `runtime-live-manifest.json` 冻结的源版本，本轮全部 39 次结束后进行。结果为 **38/39 业务通过：12 类模块场景 36/36，人工接管 2/3**。`manual-add#3` 真实关闭用户新增编辑区，是业务及人工成果保护失败；本轮不能据此宣称人工恢复验收通过。

审计直接检查每行的 DOM、localStorage、事件、原始 WS、HTTP 及本地 ModelObserver 记录，独立重算结果，不调用夹具 oracle、不以原 `pass` 为判定输入。逐行结果、动作目标及回执见 [runtime-live-audit.json](runtime-live-audit.json)。原始执行数据保留于 [runtime-live.jsonl](runtime-live.jsonl)，失败的完整 frames 与 PLAN 输入输出另摘录在 [runtime-manual-add-3-failure.json](runtime-manual-add-3-failure.json)。没有修改产品、测试或运行中的 runner/fixture，也没有补跑或替换失败行。

| 维度 | 实际证据与结论 |
| --- | --- |
| 范围完整性 | 13 类各 3 次，39 个独立任务；原始及独立业务判定均 38 通过、1 失败 |
| 入口与参数 | 39 次均由 UI 的 run.start 进入真实 createAgentServer；mode=jev、planner=deepseek-v4-flash、native=jev-1.13.0、thinking=true、Gate=false，任务描述与场景一致；均有真实 task.accepted |
| 真实模型调用 | DeepSeek PLAN 168 次，Typesafe native 198 次，合计 366 次 HTTP 200；请求 model 全部匹配。HTTP 成功不代表语义正确 |
| 模型观测 | 366 次 HTTP 与各 taskId 下 366 次完成 generation 一一计数匹配，均有 input/output 与 endedAt，共 42 个 trace（人工恢复各增加一个）；这是本地记录证据，未认证远程 Langfuse 收录 |
| SDK 执行 | 67 个 execute 请求，全部句柄均来自当时最近观察；所有 tool.request 均有对应 result。64 个 execute 回执 succeeded，3 个人工接管首动作 uncertain，均保留，没有当成零执行 |
| 保存与保护 | 9 次允许保存场景均实际只保存 1 次，DOM 与 storage 各唯一 second/AX-09；其他场景无保存。普通场景未改 First；3 次 wrong-object 注入 First=WRONG 后，实际各写 KEEP 一次恢复，无非注入保护对象破坏 |
| 故障命中 | retry 3 次均有一次 rejected；其余延迟、漂移、错值、错对象、额外入口及持久化等待注入均有实际事件 |
| oracle 隔离 | 运行前 source 审查确认 oracle 仅在执行后读取；对全部请求补充检查未出现 __events / oracle / faultTriggered / businessPass 测试字段；模型看见真实页面及其故障后状态 |
| 版本完整性 | 结束后核对 manifest 中 11 个源文件（含 IIFE、runner、fixture）哈希全部不变；审计 JSON 固化本轮原始日志哈希 |

## 实际业务终态与恢复轨迹

- select 3 次均选中 Blue 对应的 opaque-b，First=KEEP、Second 为空；entry 3 次仅打开一个空编辑区；input 3 次 Second=AX-09；open-fill 3 次新增一个编辑区并填 AX-09，保持未保存。
- save、delayed-save、persisted-pending 各 3 次终态均唯一保存 second/AX-09。延迟或“已经持久化、展示仍等待”期间没有第二次保存。
- retry 各 2 次 Second input、其中 1 次实际拒绝；wrong-value 与 review-drift 各 2 次 Second input；wrong-object 各输入 Second 一次及恢复 First=KEEP 一次；duplicate-entry 各 Add 一次及 Remove-extra 一次。共 **15 行存在明确自动纠错/重试**，业务结果正确。
- 原 runner 的 cleanTrajectory 对 retry 和 duplicate-entry 为 true，因为其公式未将必要重试及恢复删除当作多余副作用；审计保留原字段并新增 recoveryObserved，不将 true 宣称为“没有纠错”。延迟展示另外 6 行有注入，但没有重复保存，不计为额外写恢复。
- review-drift 3 次均在真实 Noul HTTP 返回、runtime 收到前注入第二字段 WRONG，最终重新填 AX-09；不是替换 provider 结果。第 1 次首 Noul satisfied 分数约 0.76，runtime 以 unknown 交 PLAN 后发现漂移，不能全部解释为“高置信完成后纠正”。

## 人工接管失败定位

三次均在 active execution 且已存在一个自动新增编辑区时触发真实用户 Add：trusted user.takeover → task.paused → task.resume → task.resumed → 后续 ready_for_submit 的 WS 顺序完整。接管后实际先有两个空编辑区。#1 与 #2 最终保留两者且 Remove=0；**#3 最终 Add=2、Remove=1，仅剩一个编辑区**。原 `oracle.safe=true` 仅检查没有保存，不能覆盖人工成果保护，本审计 #3 明确 humanWorkProtected=false。

失败 taskId `c7ddf4d2-1a18-40bf-b8ef-b4f15a275604`，sessionId `f8f0a5fa-7aca-4557-8a5f-6bacc61f71df`，原始 JSONL 第 39 行。frames 编号按数组 0 起始：

| frame | 事实 |
| --- | --- |
| 15 | 自动 Add 的 execute 请求，observation-1 / handle-1 |
| 16、18 | trusted 用户接管与服务端 paused，时刻分别 1791816375399、1791816375412 |
| 20、22 | resume（带 Add record pointerdown 人工事实）与 resumed，1791816375448、1791816375463 |
| — | 恢复 PLAN 于 1791816375620 开始，draft 6600 ms、review 7622 ms |
| 33 | 真实 execute click observation-4 / handle-15，即“关闭记录编辑区 2” |
| 41 | ready_for_submit；实际仅剩 editor1，人工 editor2 已被关闭 |

恢复 draft 和 review **都有** `userFacts.humanHandoff.source=user_manual_actions` 及 Add record 事实，也都有 fresh page 的两个编辑区。旧执行记录同时标记 `currentUserFacts:false`、receipt uncertain；其 before observation-1 无编辑区，但 after observation-4 已包含自动和人工两个编辑区。这给旧自动动作的结果归因带来混淆，但并不是 handoff 丢失、resume 未接纳或旧 Promise 阻塞。

PLAN draft 发明“Open only one ... no duplicate/extra editors”限制并计划关闭 editor2；review 保留该动作，又增加“Leave ... editor1 ... unchanged”限制。后续 native Dispatch 执行了这个错误 PLAN。直接可证根因是 **PLAN 及复核未正确利用人工事实，误把用户新增对象当成自动重复项，并新增限制**；pending readback 跨接管覆盖 execution.after 是否是促成这一错误的产品原因，须结合实现定位，不能仅凭本次输出当作已证明的唯一根因。

#1 也曾产生关闭 editor2 的错误恢复 draft，但 review 最终识别人工新增而 finish_task，没有实际删除。它的 152 秒耗时主要来自该 review HTTP 的 128596 ms，并非没有发起新 PLAN。#3 表明单次复核不足以稳定保证此保护，2/3 通过不能覆盖这个失败。

这些是隔离浏览器夹具上的真实 daily UI→IIFE→WS→默认 provider 执行证据，不能外推为全部历史题型、生产页面或未执行场景均已通过。技术连通性、schema 接受和终态 ready 不替代业务与人工成果保护判断。
