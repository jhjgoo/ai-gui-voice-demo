# Agent 用量标题元数据 TCO

## 测试任务

验证协作浮层将单次模型调用的耗时与输入/输出用量折叠至关联活动标题，且不丢失普通活动详情或模型失败诊断。

## 当前测试重点

| 顺序 | 本轮重点 | 为什么现在 | 下一产物 | 启动条件 |
| --- | --- | --- | --- | --- |
| 1 | TCON-4 非首条用量行折叠 | 真实页面证据显示用量可位于“证据”或“完成摘要”之后，原红测遗漏该结构 | 可执行单元测试 | 无 |
| 2 | TCON-2 单次耗时 | 无耗时无法定位模型调用变慢或 context-length 前的延迟 | 可执行单元测试 | 无 |
| 3 | TCON-3 无 token/失败降级 | 提供方可能不回传 usage，且 context-length 会在输出前失败 | 回归测试 | 无 |

## 业务与系统上下文

AgentCore 的 LangChain 回调记录模型调用用量，并通过活动文本发送给 SDK。CollaborationOverlay 将活动文本拆为标题和详情，渲染在 Shadow DOM 时间线中。用户已确认标题元数据格式：`标题 | 耗时：X · Tokens：输入 / 输出`。

## 测试覆盖大纲

| ID | 产物类型 | 状态 | 内容 | 风险/证据 |
| --- | --- | --- | --- | --- |
| TCON-1 | 测试条件 | 已覆盖 | 有真实 token 的模型用量显示在关联节点标题，详情不重复 | RISK-1；用户截图；`collaboration-overlay.test.ts` |
| TCON-2 | 测试条件 | 已覆盖 | 成功调用显示非负耗时 | RISK-2；LangChain callback 生命周期；`agent.test.ts` |
| TCON-3 | 测试条件 | 已覆盖 | 无 token 时降级为字节量；失败时保留失败简述 | RISK-3；`collaboration-overlay.test.ts` |
| TCON-4 | 测试条件 | 已覆盖 | 模型用量位于任意详情行时仍进入标题，且证据/完成摘要保留 | RISK-4；用户截图；`collaboration-overlay.test.ts` |

## 产品风险

| ID | 风险 |
| --- | --- |
| RISK-1 | 用量仍占用详情区，用户难以扫读实际页面动作与证据。 |
| RISK-2 | 没有单次耗时，慢调用与上下文问题无法定位。 |
| RISK-3 | provider 未返回 token 或调用失败时，诊断信息被丢弃或伪造。 |
| RISK-4 | 活动文本的详情行顺序变化导致用量重新泄漏进详情区，影响用户扫读。 |

## 待确认问题

无。标题 token 的含义已确定为输入 / 输出。

## 当前测试轮次

第 2 轮：用户真实页面截图推翻了“模型用量总是详情第一行”的假设。继续使用 `appendActivity()` → Shadow DOM 时间线 seam，分别复现“证据后”与“完成摘要后”的用量位置。

## 测试分析与设计

- TCON-1：追加含 token 的标准模型用量活动；断言标题文本、详情节点数量。
- TCON-2：运行一次 FakeToolCallingModel 工具调用；断言活动含 `耗时`。
- TCON-3：保留既有 token 缺失及失败回归测试，并更新标题显示断言。
- TCON-4：分别构造截图同形的点击活动与完成活动；断言标题含 token 元数据，详情仅保留原证据或完成摘要。两条红测在旧实现下均失败。

## 执行证据

- `rtk npx vitest run tests/collaboration-overlay.test.ts tests/agent.test.ts`：106 passed。
- `rtk npm test`：297 passed / 2 skipped。
- `rtk npm run build`：TypeScript、Web、IIFE 与构建产物检查均通过。
- TCON-4 红测：`rtk npx vitest run tests/collaboration-overlay.test.ts --testNamePattern='after action evidence|after completion summary'`，旧实现 2 failed。
- TCON-4 绿测：同命令 2 passed；全量回归更新为 `299 passed / 2 skipped`。

## 下一步

用户可在真实页面执行 Agent 任务，确认“证据后”和“完成摘要后”的模型用量均已移动至标题；若真实提供方不回传 token，检查“传输：输入 / 输出”降级文案。
