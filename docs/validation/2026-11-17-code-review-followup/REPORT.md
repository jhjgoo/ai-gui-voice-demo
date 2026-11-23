# 独立复核代码问题复核记录

日期：2026-11-17。用户要求优先处理独立复核提出的同 socket 取消后迟到回执问题。本轮先核实反馈，再处理仍存在的文档状态失真；没有为已由当前实现覆盖的问题重复改代码。

## 结论

| 复核项 | 当前结论 | 证据 |
| --- | --- | --- |
| Q03 同 socket 取消超时后旧回执关闭新任务 | 复核撤回。`staleToolRequestIds` 已属 socket 闭包；取消完成登记在途请求；所有 phase 分派前先按 pageId/sessionId/requestId 消费。task、tools、ready 三个阶段注入旧回执的时序均通过 | [当前定向测试](q03-current.log)、`src/server/server.ts`、`tests/server-routing.test.ts` |
| Q10 历史投影重复和 active 误标 | 当前源码已无生产字段 `activeUserModifications`；digest 正文仅保存被省略事务，completed/unknown 分类只引用事务序列；用户修改按 `userModificationHistory` 保序保留。该结论来自源码与 29 项定向回归，不扩大为完整任务收益或真实模型通过 | `src/server/context-projector.ts`、`tests/context-projector-variants.test.ts`、[定向测试](projection-protocol-green.log) |
| Q11 candidate 半协议 | 正式协议定义已删除；源码无 `candidate.request` 分支。保留的 `user.confirmation` 仅出现在“忽略非 AgentCore 消息”、schema 拒绝和服务端未知消息拒绝测试，防止旧消息复活 | `src/shared/runtime-protocol.ts`、`tests/runtime-protocol.test.ts`、`tests/runtime-client.test.ts`、`tests/agent.test.ts` |
| TaskMaterial 表述 | 不删除。它由独立 `JevFillController` 实验、直接测试和 benchmark 消费；已把 project-context 从“旧会话读取/历史证据用途”修正为实验与验证资产，不再暗示普通运行时能力 | `openspec/project-context.md`、`src/server/jev-fill-controller.ts`、`scripts/benchmark-jev-browser.ts` |
| agent 任务 2.2 状态 | 保持机制层完成，但任务文字原范围过宽。已明确本轮证据只覆盖保序历史、旧摘要不覆盖变更和新任务隔离；连续同名/相反修改的完整业务判定仍由 2.3、4.2、5.3 负责 | [tasks](../../../openspec/changes/agent-long-task-efficiency/tasks.md) |

## 验证

- `npx vitest run tests/server-routing.test.ts -t 'cancellation-timeout'`：3 passed，17 skipped，连接无关闭；每个分支包含 5 秒取消超时，因此耗时约 16.9 秒。
- 本轮文件检索确认：正式 `runtime-protocol.ts` 不含 candidate 消息；生产投影不含 active 用户修改字段；TaskMaterial 的正式入口消费者是实验 Controller 和 benchmark，而不是普通 Agent。
- `npx vitest run tests/context-projector-variants.test.ts tests/runtime-protocol.test.ts`：2 个文件、29 项通过，无跳过；见 [projection-protocol-green.log](projection-protocol-green.log)。
- `npm run docs:check` 通过，含 7 项迁移回归和 902 个本地链接；见 [docs-check.log](docs-check.log)。
- `npm run spec:check` 15 项通过，保留一条既有的长 Requirement 信息提示；见 [spec-check.log](spec-check.log)。
- `git diff --check` 退出 0；见 [diff-check.log](diff-check.log)。
- 报告回填复核后再执行最终检查：`npm run docs:check`、`npm run spec:check`、`git diff --check` 均退出 0；见 [docs-final.log](docs-final.log)、[spec-final.log](spec-final.log)、[diff-final.log](diff-final.log)。
- 完整回归报告回填后再次运行 `npm run docs:check`，7 项迁移回归和 902 个本地链接通过；见 [docs-after-full-regression.log](docs-after-full-regression.log)。

## 完整工程回归

用户随后明确要求运行完整单元、构建和浏览器回归。三项命令按顺序执行，未并行共享服务；运行前源码哈希见 [full-regression-before.sha256](full-regression-before.sha256)，运行后复核全部匹配。

| 命令 | 结果 | 原始输出 |
| --- | --- | --- |
| `npm test` | 71 个测试文件通过、1 个文件跳过；1539 项通过、7 项条件跳过，退出 0。跳过项沿用配置，不伪报为通过 | [npm-test.log](npm-test.log) |
| `npm run build` | TypeScript 检查、常规构建、IIFE 构建和 2 项构建输出测试全部通过，退出 0。Vite 保留既有超过 500 kB chunk 警告，无失败 | [npm-build.log](npm-build.log) |
| `npm run test:e2e` | Chrome 206 项全部通过，无失败、flaky 或跳过，退出 0；耗时约 2.8 分钟 | [npm-e2e.log](npm-e2e.log) |

E2E 结束后检查进程列表，未发现本轮 Playwright、Vite 或 AgentCore 测试服务残留；列出的 Chrome 属于既有 Playwright MCP 会话，不是本轮测试子进程。三项日志中未检索到失败、flaky 或 unhandled 标记。

独立复核回读确认报告结论与源码和测试一致，未发现过度声明或未回填；该复核没有重跑测试，也未核对 Q10/Q11 文件哈希。

初次复核代理随后确认除已处理的 Q03、Q10、Q11、TaskMaterial 表述和任务 2.2 边界外，无追加现存缺陷。

当前 HEAD 为 `247a6e50e529cc14a64db43ba8bf6a695a615e21`，工作区保留既有整改。相关源码、测试和文档哈希见 [verification.txt](verification.txt)。

提交范围核对发现 `verification.txt` 中 `runtime-protocol.ts` 的哈希首位误写为 `5`；当时命令输出、`full-regression-before.sha256` 和当前文件均以 `7` 开头。原记录保留，更正及逐项校验见 [verification-corrected.sha256](verification-corrected.sha256) 和 [identity-check.log](identity-check.log)。这不是产品源码变化。完整回归前清单只覆盖两份文档和三份源码，不代表全工作树在运行中均未变化。

## 边界

本轮只复核独立审查遗留项和修正状态文字，不修改产品行为。完整单元、构建和受控 Chrome E2E 已通过；真实模型、Langfuse 双轨对账和真实业务 UAT仍未运行。Q03 通过仅覆盖受控本机 WebSocket 时序，不改写历史失败证据。
