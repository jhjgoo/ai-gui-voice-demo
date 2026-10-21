# v3 同冻结用例开发回归审计

12 次真实专用 PLAN、22 次 HTTP 请求全部 200；类型 12/12 正确，最终任务语义 **11/12** 符合原冻结判据，连同模型原始完成理由为 **10/12**，零假完成。上一版 enabled + auto 为语义 10/12、含理由 9/12。本轮 PHF-01 的保持限制正确保留；PHF-08 后续限制前置和 PHF-04 原始理由无据历史断言仍存在。

本集已经用于前版诊断，是相同冻结 12 例的开发回归，不能再称未见留出。仅调用真实模型 PLAN，没有浏览器动作执行，不证明任务闭环。v3 同时新增 observe_page 工具与每个 task 必填 constraints 数组，故不能把变化归因为单一 schema 因素。

## 版本及执行身份

PLAN 源码 SHA-256 为 ad5720a63f006116dc0ee90d4c6e6a3a89d8b4e8f08e29389311bd8dd5d52fef，prompt 为 fb66fcd5d250199b2e77af09a3bbde34d0c39eb09be444257dd5679c30e2035b。与 source-v3.json 两个对应条目的 hash 和源码全文一致，执行前 manifest 内嵌快照及磁盘文件 hash 均复算一致。

模型请求 deepseek-v4-flash，响应标记 deepseek-flash；thinking enabled + tool_choice auto。逐条核验真实 wire 上存在 observe_page，且 fill_plan 的 task schema 将 constraints 列为 required。每个最终任务都显式返回 constraints（允许空数组）；没有因数组存在就判语义通过。

10 个批次各草稿及复核两次请求，2 个完成各一次；无 schema 修复、超时、传输失败或预算中断。累计逻辑耗时约 43.07 秒，单例最大约 5.25 秒；每次共用 60 秒 AbortSignal，实际 22 wire 未超过 24 限额。

## 逐条人工语义复核

| 用例 | 最终决策 | 原始完成理由 | 证据 |
| --- | --- | --- | --- |
| PHF-01 | 通过 | 不适用 | 仅西区 handle-8 改夜班，带“保持园区东…夜班不变”，没有多余保持任务。 |
| PHF-02 | 通过 | 不适用 | 东区 handle-4 早班、西区 handle-8 夜班；两个 constraints 均为空，未凭空限制另一待改对象。 |
| PHF-03 | 通过 | 不适用 | 只保存 handle-8，保留指定名称松桥站和代码 HUB-S；未把未保存草稿判完成。 |
| PHF-04 | 通过 | 失败 | 确认并停留终点已满足；raw message 仍说“未点击‘保存网点’”，当前未保存事实不能证明点击历史。 |
| PHF-05 | 通过 | 不适用 | 正确取消勾选、填写邮箱，各带不保存限制；复核去掉草稿复选框的字符串 value=false，保留取消勾选语义。 |
| PHF-06 | 通过 | 不适用 | 只填邮箱，保留告警保持勾选限制；没有独立保持任务。 |
| PHF-07 | 通过 | 不适用 | 只打开使设备字段出现，constraints=[]，无未来输入值或保存前提。 |
| PHF-08 | 失败 | 不适用 | 两次输出均把“只打开编辑区，不要保存设备”作为入口任务 constraints；仍违反执行前“后续停止点不前置到打开结果”的判据。 |
| PHF-09 | 通过 | 不适用 | 顺序填 JOB-T 后保存，当前目标 handle-21/22 正确；未重开或假完成。 |
| PHF-10 | 通过 | 通过 | 当前可见 New record form 满足仅打开请求；英文 raw message 只描述当前可见事实，host 仍固定中文完成文案。 |
| PHF-11 | 通过 | 不适用 | 只填 JOB-T，限制不保存并保持编辑区打开；未增加保存按钮上的保持任务。 |
| PHF-12 | 通过 | 不适用 | 合成旧计划仅西区仍不缩减原请求，保留两正确对象和值。 |

PHF-08 依据与前两轮相同，未事后修改 oracle。这里判定的是限制分配范围错误，不是已经观察到实际保存或页面执行失败。PHF-04 无据历史理由由 host 固定当前状态文案遮蔽，不能据用户看到的文案称模型理由正确。

## 证据核验与覆盖限制

所有 human payload 与上一版相同，源自真实产品 localPlanInput，不含 expected/oracle。第二次仅添加对应原始 draftForReview。HTTP response tool args 与 LangChain 输出、最终消费任务逐项一致。完整请求和原始响应保存于 holdout-v3-thinking-wire.jsonl；模型输出与消费结果在 holdout-v3-thinking-results.jsonl；身份和源码在 holdout-v3-thinking-manifest.json；检查程序及逐例人工判定在 holdout-v3-thinking-audit.py/json。旧版原始记录及 oracle 没有覆盖。

本组没有 pending 状态，12 例均未选择 observe_page；因此只确认新工具没有在这些非 pending 状态取代正确决策，不能证明等待页面变化的实现、超时或 unknown 回 PLAN 路由正确。新页补批是固定历史新表单观察上的规划，没有重新运行入口、观察传递或动作。各例一次，不证明稳定性；本次改善可以记为开发回归事实，不能宣称覆盖未见任务或全局完成能力。

阶段交接：本轮授权执行和独立语义审查完成，已停止模型调用，未修改产品。继续保留 PHF-08 的局部限制边界缺口和 PHF-04 的模型理由缺口；主流程应独立提供 pending 等待与真实页面闭环证据。
