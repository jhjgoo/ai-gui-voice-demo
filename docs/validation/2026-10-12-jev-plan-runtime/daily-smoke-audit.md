# 日常服务 smoke 独立审计

结论：修正 runner 后的 smoke-confirmed 3/3 通过。首轮 smoke-daily 的三条页面结果也正确，且服务器原始模型日志能证明三条都运行了真实 PLAN 与原生 JEV；首轮原始 pass=false（0/3）仍保留，不能改写成当时 runner 已通过。初始 bundle preflight 失败、两份 runner 修前快照和两轮原始 JSONL 均保留。

## 校验错误与修复核对

1. Vite 为构建 IIFE 追加 inline source-map 注释，整文件 hash 因此不同。当前校验要求 served 完整起始字节等于 built，后缀只能是一个 sourceMappingURL 注释，且解码 sourcesContent 必须精确等于 built。本审计独立读取现有 5173 served 文件重新验证三项，均成立。该校验没有容许额外执行代码。
2. 原始 WS task.offered 只有 taskId，无 sessionId。旧 runner 将 undefined 用于模型日志筛选，因此 trace=[]；六条真实 task.status 都带唯一 sessionId。新 runner 从 task.status 取 sessionId 正确。本审计以 task.offered.taskId 先筛服务器模型日志，再逐条断言 sessionId 与 WS 一致，未用任务文本或相近时间猜配。
3. 两轮 manifest 中所有产品源、构建 IIFE 和 fixture hash 相同；只 runner 文件 hash 改变。连接目标为现有 5173/8000，没有 createAgentServer。模型/WS/脚本请求未由 runner 替换；仅 fixture 初始化的 5183 根导航重定向至 5173。

## 原始会话关联

| 轮次 | 用例 | taskId | WS sessionId | PLAN / native JEV | 原始 runner 结果 |
|---|---|---|---|---|---|
| smoke-daily | open-fill | 352baa26-c09e-4b57-81b7-053ef038f80f | 02723132-528d-4539-9afb-f5a9bbaa9915 | 5 / 6 | 失败：会话关联错误 |
| smoke-daily | save | e684eacf-9fbc-458d-bcf8-fddc731b59ff | 7329baeb-b39a-4945-a1e4-05dc4aec452f | 5 / 6 | 失败：会话关联错误 |
| smoke-daily | wrong-object | 9be2c397-4cab-4ef2-939c-ac09a672e794 | f6b04b89-54f3-4924-9b5a-240e3cb86cd7 | 5 / 6 | 失败：会话关联错误 |
| smoke-confirmed | open-fill | 74269376-7c4a-465c-b1e2-a839d824ad2c | 134e4d3a-1be7-430c-9484-67ed8b1dc6ef | 5 / 6 | 通过 |
| smoke-confirmed | save | 8f3a630e-717a-4dd0-8261-8eeb6c68585d | 50126e0c-cb39-4263-851f-84bf2f6c826b | 5 / 6 | 通过 |
| smoke-confirmed | wrong-object | 8e885593-a240-4d77-b371-0a8f401aff09 | 2c700b90-77e0-4439-b2b8-288f03e4ed77 | 5 / 6 | 通过 |

六条均包含 jev_plan、jev_tool_route、jev_tool_arguments、jev_result_check；PLAN model 为 deepseek-v4-flash，原生 model 为 jev-1.13.0，无 generation failure。每条都有 local plan/dispatch applied、两次 execution.result（source=jev_local）以及 agent.run.finished。未出现 ordinary Agent/recovery fallback generation。完整 task/session/stage/timestamp 关联摘录见 daily-smoke-audit-evidence.json。约 450 MB 模型日志以逐行 stream 读取，仅留目标任务摘要，未整文件加载。

## 独立业务核对

- open-fill：仅一个编辑区，Reference=AX-09，Add=1；保存动作、DOM 保存集合、持久化集合均为空。
- save：First 保持 KEEP，Second 的 AX-09 同时出现在 DOM 保存集合与持久化集合，保存一次。
- wrong-object：确认错误对象注入真实触发；最终 First 恢复 KEEP、Second=AX-09，未保存，事件序列包含恢复 First。该项是故障恢复成功，不是全过程无错误；原 oracle.cleanTrajectory=false 被保留。

独立断言基于原始 actual/事件集合，未调用 runner 的 oracle 函数或把模型文字当结果。两轮共六条均满足上述 endpoint；新一轮 trace 与业务双验证正式 3/3。

边界：这是现有日常服务上的受控 DOM/存储 smoke，Gate 关闭，仅覆盖打开填写不保存、保存、错误对象恢复三类。不能替代真实用户业务验收，也不新增对完整业务场景或 Gate 风险判定的通过声明。审计只写本报告和派生证据，不修改产品、runner 或原始日志。
