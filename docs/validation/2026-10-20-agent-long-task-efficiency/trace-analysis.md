# 2026-10-20 普通 Agent 长任务输入专项分析

## 范围与证据

本报告分析 session `b7fcee02-2c06-4e02-810f-c89a57ad0d7d` 的两个 Agent episode。数据来自本地 `.logs/model-calls.jsonl` 与 `.logs/server.log`；报告不复制用户请求、页面文本、字段值或模型完整输入输出。

| 证据 | 内容 |
|---|---|
| 模型调用日志 SHA-256 | `c09db5f2099c111c9a9b04c0ce952b4fc694cbd6a41f827328cb55a45d00667f` |
| 服务日志 SHA-256 | `e59a9db1844da958b0837927fc366e97cd820710a152f4b22529657994b4bacc` |
| 模型记录 | `deepseek-v4-flash`；日志未记录可核验的 provider 名称 |
| 运行时间 | 2026-10-20 17:03–17:06（Asia/Shanghai） |
| 观测限制 | 服务日志有 2 次 `run.started`、48 次 `tool.dispatched`、47 次 `tool.result`，没有 `run.terminal`；因此不能从这组材料判定最终表单正确或保存成功 |

## 量化结果

同一 session 共记录 63 次模型调用，分属两个 episode。第二个、较长的 episode 有 57 次模型调用，累计 provider 报告的 input tokens 为 1,760,197，模型调用耗时累计 146.071 秒。首轮到末轮的单次输入从 11,022 tokens 增至 46,660 tokens；该 episode 的单次最大值为 47,930 tokens。记录的调用输入体积从 40,003 bytes 增至 172,521 bytes，最大为 177,589 bytes。

模型输出的 56 个结构化决策包括 36 个动作、14 次 `inspect_scope`、5 次 `wait_page` 和 1 次 `ready_for_submit`。这能说明有较多决策往返及检查行为，但仅凭计数不能断言其中每次观察或等待都是多余的。

将每次模型输入中的用户消息 JSON 按投影字段拆分后，57 轮累计序列化体积为：

| 投影部分 | 累计 bytes | 占投影内容 |
|---|---:|---:|
| `agentHistory` | 4,762,959 | 88.0% |
| `browserState` | 624,622 | 11.5% |
| `agentState` | 14,415 | 0.3% |
| `taskBaseline` | 7,353 | 0.1% |
| `estimatedTokens` 与 `withinBudget` | 510 | 小于 0.1% |

较长 episode 中，单轮 `agentHistory` 从 18,098 bytes 增到 142,253 bytes；`browserState` 在 4,587–23,325 bytes 之间变化。输入增大的主要观察点是每轮重复带入的历史事务，而不是缩进或空格。

## 根因判断与边界

当前 AgentCore 将 `JSON.stringify(projection)` 作为模型输入；这是紧凑序列化，没有可通过去缩进直接获得的显著空间。压缩 HTTP 传输体积也不等于减少 provider 收到的 input tokens。当前投影包含用户请求、checkpoint、近期完整事务、task baseline 和最新页面投影；日志中最大的逐轮增长部分是 `agentHistory`。此外，预算估算字段 `estimatedTokens` 和 `withinBudget` 也被序列化给模型，但其累计体积不足 0.1%，移除它们主要是职责清晰，不是本次成本改善的主要来源。

这组 trace 支持“长任务重复上下文是模型输入成本的重要来源”这一待验证假设，不足以证明它导致任务未完成或模型推理变慢：缺少 provider 身份、终态结果和独立页面保存 oracle。输入格式是否能降低 tokenizer 计数，也必须用实际 provider usage 验证，不能从 JSON 字节数推断。

## 对新 change 的约束

1. 保持普通 Agent 的 ReAct 决策循环、现有 system prompt 和 SDK/Runtime 观察执行协议不变；只比较 AgentCore 送入模型的投影。
2. 先区分“格式表示”与“决策事实选择”：当前已是 minified JSON，应比较实际 provider input tokens，而不能把 gzip/缩进差异当作模型节省。
3. 历史精简必须以 AgentCore 可恢复且任务相关的进度事实为边界，保留用户原始要求、补充/修改、对象归属、尚未完成工作、失败/派发状态与必要的当前页面证据；工具调用与结果等因果事务不可拆散。
4. 每个候选都要使用相同 model/provider/settings 和等价页面轨迹对照；完整任务的对象、字段值、额外操作、保存结果由独立 oracle 判定。任何单纯 token 减少都不能替代正确率与每个正确任务的总耗时比较。

