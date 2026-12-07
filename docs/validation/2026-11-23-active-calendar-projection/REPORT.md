# 活动日历完整投影：调查与方案依据

状态：2026-11-23 完成 trace 调查后进入实施；红绿与工程结果见[实施验证](implementation/README.md)。**真实模型新旧对照及原业务任务复验仍未执行**。方案与待办在 [preserve-active-calendar-projection](../../../openspec/changes/preserve-active-calendar-projection/proposal.md)。

## 已确认的事实

- 远端 trace：`e2de24b8a1cbb2f080c5d7c942095ebc5a1b7ad64d521a3853a23981e58a755b`。
- 本地 trace：`eb632dda-b8b3-4da6-8f5a-b2ac05e1a1ea`；任务身份、原始文件 hash 和脱敏计数见 [summary.json](summary.json)。
- 时间：2026-11-23 18:15:41.277～18:17:06.625，Asia/Shanghai。
- 模型为 `deepseek-v4-flash`，投影为 `baseline`；本样本不能归因于未启用的长历史 candidate。
- 分析 HEAD：`9814d04313c06dad687f9b6ecdea0d9713e8e76d`。trace 未带源码提交身份，不能把分析版本冒充实际运行版本。

远端共有 52 个节点：35 GENERATION、16 TOOL、1 SPAN；本地本条运行 68 条：35 调用、16 adopted、16 result、1 finished。35 次模型输入/输出/起止/用量逐项匹配，16 次执行按 decisionId/requestId 及状态匹配，根节点起止和结果一致；选定范围缺失为 0，远端 ERROR 为 0。同 task 的 12 条后续 continuation 记录属于另一 trace，已排除。执行 succeeded 不表示日期正确。

输入 511,926 tokens，输出 14,185，合计 526,111；没有可核验费用。根终态为 `waiting_user`，不是整单保存或提交成功。

| 范围 | 调用 | 墙钟 | 模型 span 合计 | inspect_scope |
|---|---|---:|---:|---:|
| 区间日期 | 13～21 | 22.345 秒 | 18.500 秒 | 6 |
| 单日期及纠正 | 27～33 | 16.852 秒 | 15.290 秒 | 3 |
| 整条运行 | 1～35 | 85.348 秒 | 74.112 秒 | 17 |

日期主导区间合计 39.197 秒，约占本条运行 45.9%。区间以首个日期调用开始至下个非日期调用开始计；调用 27 还提出其他输入，所以这不是隔离日历 benchmark，更不是提速预测。模型/执行 span 合计不能相加替代完整墙钟。

## 原错误与作用点

1. 调用 13 打开日历；14 的模型输入无 gridcell，周行分为 s6～s11。14～17 连续检查不同 scope，18 才看到全部 42 格并选目标。
2. 选择开始日期后的新观察又清空 scope 选择；19 无 gridcell，额外检查后 21 才选结束日期。
3. 调用 28 想选 25 日，却明确引用名称为 23 日的按钮；SDK 成功执行该命令，随后读回为 23 日。重开并 inspect 后，33 选择 25 日，34 的新读回确认纠正。这证明模型已选错目标，不能称 SDK 把正确点击变成错误日期。

代码对应：`src/server/model-projection.ts` 的 100 目标紧凑门槛和显式 scope 展开；`src/server/page-action-index.ts` 的最近结构祖先；`src/server/agent.ts` 的 observationId/pageRevision 隔离。共享 scope 还参与 objectIdentity，所以修复应建立独立展示区域，不直接改执行身份。

进一步方案核对发现，`src/shared/page-protocol.ts` 没有焦点/区域成员字段；`DomObservation` 已具备通用 DOM、surface、关系和布局读取能力。仅靠模型投影或单 parent 关系不能保证 Portal 导航与静态标题完整。新 change 因此规划最少的通用区域事实扩展；SDK 不判断日期或业务。

## 证据保全与限制

原始 Langfuse 响应、本地调用、分析脚本和完整本地调查在忽略目录 `.tmp/date-picker-trace-e2de24b8/`，不把敏感页面或模型输入提交到仓库。这里的 summary 是其白名单摘要，含原始 hash、调用对账、来源身份与去业务化时间线；无法仅凭摘要重跑完整 IO 对账，复核须保留本地原件或重新从相同 trace 取证。

取证曾先尝试不受当前 CLI 支持的 `traces list`，后用 `observations list` 成功取得完整分页。分析脚本首轮假设所有输入均有 actionSpace，修正完整早期观察的缺省情况后完成对账。两项是工具准备失败，不是产品失败；原始输入未改写。原业务中的误选、返工及 waiting_user 仍保留。

调查阶段未新增真实 provider 调用，未操作用户业务页面，未修改代码或运行服务。后续本地实施与测试单列，日常服务未重启。单条 trace 不能证明所有日历组件具有同一问题；日历完整投影也不能单独保证模型选对。真正收益与原任务正确性均留在 change 的未完成任务。

## 规划检查

首轮 `npx openspec validate preserve-active-calendar-projection --strict --no-interactive` 与 `npm run docs:check` 均通过；后者包含 7 项迁移检查、912 条本地链接。随后自校修正了两项设计落点：静态区域上下文不插入原 elements，以免改变共享身份；任务复用实际存在的协议测试文件。最终版本检查另见 [planning-checks.json](planning-checks.json)。

已按 checking-solutions 完成实施前契约链自校，读取本 change、两份现行能力规格、相关投影/索引/SDK 协议与测试、双轨 trace 摘要。五个新增 Requirement 均有 scenario、C1～C7 oracle 及 tasks 落点；没有执行独立产品审查或产品验证，不能称方案已经实测正确。

规划阶段规则核对：R01/R02 通过本 change 固定通用作用点和职责；当时 R06/R07/R08 的红绿、模型任务与独立读回均为未完成任务；R09/R10/R11/R16 的调查已对账并披露运行版本缺口。后续实施证据独立绑定版本，不改写上述调查结果。主规格与提交历史未改。
