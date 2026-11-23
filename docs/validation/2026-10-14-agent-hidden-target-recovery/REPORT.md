# Agent 局部视图旧目标恢复验证

日期：2026-10-14。变更：`openspec/changes/archive/2026-10-21-recover-agent-hidden-target`。

## 真实失败还原

Langfuse trace `606f545f0f05dfda11eedef8b410d64b6864c072fb1b4bf37ff12c2e5a074141`：

- 任务进入差旅申请单日期选择器后，模型先执行 `inspect_scope s3/s4`。
- 展开后当前投影的日期格子为 `e97-e103` 等，目标 `2026-10-15` 不在本页展示。
- 模型输出 `target=e114`。`e114` 是此前城市候选视图中的“郑州市”/首页列表容器，不属于当前投影。
- 旧实现由 `resolveModelTarget()` 抛出 `TerminalAgentError`，没有 SDK action request，整单 failed。

## 行为回归

- 新增用例：首次决策使用当前局部视图外 `e0`，修复决策改选当前可见 `e61` 后成功派发。
  - 旧实现红：`expected [] to have a length of 1 but got +0`，直接 task.failed。
  - 新实现绿：1 次 SDK action request，写入值为修复后的值；修复反馈包含 `invalid_target`；任务 ready_for_submit。
- 反向用例：修复响应仍引用 `e0`，任务 failed，且没有任何 SDK action request。
- 既有测试“rejects a remembered target alias that is omitted from the current compact view”保留并继续通过，用于确认默认首次非法目标不再直接失败后的历史安全预期已被本变更合同替代。

## 回归结果

- `npx vitest run tests/agent-compact-action-space.test.ts tests/agent-decision-invoker.test.ts tests/agent.test.ts`：160 passed / 4 skipped。
- `npx tsc --noEmit`：无错误。
- `npm test`：1442 passed / 6 skipped，65 个测试文件通过、1 个跳过。

## 边界

- 只修结构化 Agent 默认路径；未结构化 Agent 保持直接失败。
- 不执行隐藏目标、不恢复旧 handle、不修改 action space、Agent 系统提示词、JEV/Gate/scripted。
- 真实大表单任务仍需用户复验；本报告只证明机制层旧行为已由红绿测试覆盖。
