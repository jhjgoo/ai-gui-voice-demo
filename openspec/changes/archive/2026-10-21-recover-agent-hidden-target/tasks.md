## 1. 行为回归

- [x] 1.1 在 `tests/agent-compact-action-space.test.ts` 固化真实失败形态：scope 展开后首次决策使用旧 `e114`，无 SDK action request；第二次决策改选当前可见目标后继续并完成。先运行确认旧实现 task.failed（红）。
- [x] 1.2 增加反向场景：修复响应仍引用非法目标时任务 failed，且没有任何 SDK action request；保留失败诊断。

## 2. 最小实现

- [x] 2.1 在结构化 Agent decision 编译链中把当前投影目标解析失败转换为 `DecisionAttempt.failure`（新 `invalid_target` stage），进入既有一次修复；复用 `AgentDecisionInvoker.repairInput()`，不新增循环或提示词系统。
- [x] 2.2 保持未结构化 Agent、JEV/Gate/scripted 行为不变；目标守卫仍基于 `modelAliases/modelVisibleAliases`，禁止执行隐藏目标。

## 3. 验证与交付

- [x] 3.1 运行 `tests/agent-compact-action-space.test.ts`、`tests/agent-decision-invoker.test.ts`、`tests/agent.test.ts`、`npx tsc --noEmit`；随后运行 `npm test`，记录结果到变更验证报告。
- [ ] 3.2 重启 5173/8000 日常服务并核对 health/runtime；真实大表单任务由用户复验。用户复验通过前本任务不得勾选，只记录服务已就绪。
