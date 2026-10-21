# Agent/JEV 共享动作索引首批验证

日期：2026-09-21

## 本批实施范围

- 在 AgentCore/Server 新增 `PageActionIndex`，从完整 `PageObservation` 构造通用动作目标、当前句柄别名、结构 scope 和包含关系。
- Agent `projectPageObservation` / `modelAliasesFor` 与 JEV `buildJevContext` 共用该索引，但继续生成各自的策略投影。
- `runContextBoundAgentLoop` 只调用 `decide()` 并顺序执行返回的工具调用；主模型投影、调用和一次 context compaction retry 迁入 `createContextBoundModelPolicy`。
- `AgentCore` 在 JEV 模式下先请求 JEV 决策，JEV fallback 才调用 Agent policy；Agent 模式直接调用 Agent policy。
- SDK 协议、DOM 观察和 PageRuntime 执行代码未因本批架构调整而修改。

## RED → GREEN 证据

1. `tests/page-action-index.test.ts` 初次运行因模块不存在失败；实现后 3/3 通过。覆盖 300 个动作不截断、child-before-parent 结构包含、affordance 动作派生。
2. Agent parent alias 和“多个 form 中只有一个实际可操作”的 JEV scope 测试初次运行 2 项失败；接入共享索引后相关 27/27 通过。
3. 决策循环新 API 初次运行 5/5 失败；实现 `createContextBoundModelPolicy` 和 `decide()` 后 5/5 通过。
4. Agent/JEV 聚焦回归：`tests/context-bound-agent-loop.test.ts tests/jev-agent.test.ts tests/agent.test.ts` 共 159/159 通过。
5. 独立审查发现原生 `fieldset` / `tr` 未进入共享 scope；新增无显式 role 的索引回归测试先得到 1 项失败，补齐通用结构标签后聚焦回归 187/187 通过。随后增加两个各含 100 个字段的原生 `fieldset` 集成用例，确认 JEV 会返回两个完整可选 scope，而不是无分区地整体回退。

## 全量验证

- `npm test`：47 个 test files 通过、1 个跳过；662 个 tests 通过、5 个跳过。
- `npm run build`：TypeScript、Vite Web、IIFE 和 build-output 2/2 均通过。
- `git diff --check`：通过。
- 对 `page-action-index.ts`、`context-bound-agent-loop.ts`、`model-projection.ts`、`jev-context.ts` 扫描 Maycur URL、业务字段词、`fieldCode`/`FormSession`、已知 trace ID 和页面 CSS selector，没有命中。
- 既有 `keeps the original Agent mode independent of Jev` 回归随全量测试通过，保证 Agent 模式不调用 JEV provider。

构建仍报告既有的单 chunk 大于 500 kB 警告；它与本批 Server 架构变更无关，没有新增依赖或前端模块。

## 独立审查

独立审查报告 1 项 Important：SDK 会观察无显式 role 的原生 `FIELDSET` / `TR`，而首版共享索引只识别原生 `form` 和结构 role，导致这些节点无法参与 JEV 大页面分区。本批已按 RED → GREEN 修复并补回归测试；复审范围内没有发现 Critical 或其他待处理问题。

## 尚未声称完成的阶段

本批只完成共享索引、通用结构 scope 和策略缝。Agent compact action-space 投影、AgentPolicy 生成的 PreparedTask、已选动作 continuation、JEV 多 scope/top-K 路由以及真实任务端到端性能消融仍未实施，因此不能据此宣称主模型调用数、总耗时或成功任务费用已经下降。
