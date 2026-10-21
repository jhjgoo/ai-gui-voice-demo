## Context

结构化 Agent 主路径已经有两个安全约束：`modelAliases` 只来自当前 PageActionIndex，`modelVisibleAliases` 只来自本轮投影。真实 trace 中日期面板通过 `inspect_scope` 展开，当前视图包含 `e97-e103` 等日期格子；模型却输出旧城市面板中的 `e114`。守卫正确拒绝执行，但 `resolveModelTarget()` 抛出 `TerminalAgentError`，越过结构化格式修复链，直接把任务置为 failed。

## Goals / Non-Goals

**Goals:**

- 保持“未展示目标绝不执行”的安全边界。
- 把结构化决策中的目标引用错误纳入同一次决策的可修复错误，与 invalid JSON/wire schema 一样给模型一次纠错机会。
- 保留观测诊断，能看到首次非法引用和修复后的目标。

**Non-Goals:**

- 不改 action space 剪枝、scope 选择、Agent 系统提示词或 SDK。
- 不恢复旧 handle，不按城市/日期等业务词做定向重绑。
- 不处理未结构化 Agent 的同类错误；该路径没有既有结构化修复链，且真实问题来自当前结构化默认路径。

## Decisions

1. **把目标解析错误建模为 `DecisionAttempt.failure`。** 新增 failure stage（如 `invalid_target`），在结构化 decision 编译前解析目标；解析失败时记录原始决策和错误，进入既有 `AgentDecisionInvoker.repairInput()` 修复链。这样复用已有一次修复、观测与终止逻辑，不新增循环状态。
2. **目标安全检查保持在 AgentCore。** 解析仍基于当前 `modelAliases/modelVisibleAliases`，浏览器 SDK 不感知模型别名。修复提示只描述“目标不在当前视图”，不提供隐藏目标。
3. **仅结构化路径启用。** `structuredDecisions=true` 是当前日常入口，已有决策修复机制；未结构化路径保持直接失败，避免为非默认路径增加行为面。
4. **最多一次修复。** 若修复决策仍引用非法目标，沿用现有“未返回可执行决策”的失败路径终止；不能反复消耗步数。

## Risks / Trade-offs

- [Risk] 模型可能重复输出旧 ID → 一次修复后终止并保留诊断，不无限循环。
- [Risk] 修复链掩盖严重页面观察缺陷 → 观测记录 `failureStage=invalid_target`、原始目标与 action space 统计，可从 trace 区分模型旧引用与投影缺元素。
- [Risk] 未结构化路径仍会失败 → 先按真实暴露范围修复默认路径；如后续同类 trace 出现，再按相同合同单独立项。

## Migration Plan

1. 新增行为回归：旧实现 task.failed；新实现第二次决策选择当前可见目标并成功。
2. 反向场景：第二次仍非法时任务失败且没有 SDK action request。
3. 运行目标测试与全量回归，重启日常服务，用户用同一大表单任务验收。
4. 回滚方式是移除目标解析 failure 的接入，安全守卫本身不需要回滚。
