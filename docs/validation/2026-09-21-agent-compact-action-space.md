# Agent Compact Action Space 验证记录

日期：2026-09-21

## 实施范围

- Agent 模式在 Server 侧从完整 `PageActionIndex` 生成策略视图；完整索引和 Runtime 句柄不裁剪。
- 小页面以及无法形成安全结构分区的平铺页面继续使用完整投影。
- 超过 100 个 Agent 动作目标，且至少存在两个真实 DOM/ARIA 结构分区时，首轮只投影 scope 摘要、未归属 scope 的动作和明确展开的 scope。
- `inspect_scope` 是 AgentCore 本地策略动作，只扩展当前 observation，不发起 SDK observe/execute 请求。
- 当前 AgentPolicy 视图未展示的短别名不能执行，防止模型从旧上下文猜测被省略目标。
- SDK 协议、DOM 观察和 PageRuntime 执行职责没有修改。

## RED → GREEN

1. 新增大结构页、选定 scope、平铺大页回归；首次运行 4 项失败。实现 `projectAgentPageObservation` 和 `projectContext.agentScopeIds` 后通过。
2. 新增 `inspect_scope` 严格 wire/domain 决策测试；首次运行 17 项失败。扩展统一决策协议并保留严格 JSON Schema 后通过。
3. 新增 AgentCore 集成测试：本地 scope inspection 后执行 `e61`，以及拒绝当前 partial view 未展示的 `e61`；首次运行 2 项失败，接入本地工具和可见别名守卫后通过。
4. 独立审查前聚焦回归：8 个文件，209 项通过、3 项跳过。
5. 独立审查发现普通工具调用可用完整句柄绕过 partial view，以及索引构建随 scope × target 平方增长。新增普通工具链回归后首次 2 项失败；统一别名解析和可见性校验，并改成每个 target 沿父链单次归组后通过。

## 当前证据

- 全量 `npm test`：48 个 test files 通过、1 个跳过；675 个 tests 通过、5 个跳过。
- `npm run build`：TypeScript、Vite Web、IIFE 和 build-output 2/2 通过。
- `git diff --check`：通过。
- 共享生产模块禁词/选择器扫描无命中。
- 通用合成夹具（两个原生 fieldset，每个 60 个 input）：完整投影 9,633 bytes；首轮 scope 摘要 493 bytes，减少 94.9%；展开一个 scope 后 5,247 bytes，减少 45.5%。原始数据见 [`2026-09-21-agent-compact-action-space.json`](./2026-09-21-agent-compact-action-space.json)。
- 索引与 Agent 投影微基准（20 次平均）：120/1,000/3,000 个目标分别为 0.222/1.254/3.748 ms；结果显示修复后的增长接近线性。该数据只衡量本地合成投影，不代表浏览器端到端延迟。
- 最终独立复审无 Critical、Important 或 Minor 遗留；复审聚焦 9 个文件，286 项通过、3 项跳过。

合成结果只证明序列化上下文可以缩小，不代表 provider token、决策调用数、准确率或端到端耗时已经改善。真实收益仍需同任务、同 Runtime、同业务 oracle 的 A/B 测试。

## 边界判断

- scope 来自原生 `form`、`fieldset`、`tr` 或通用 ARIA 结构 role，不解释业务标签。
- 代码只组织和展开候选，不替 Agent 选择业务字段、值或页面动作。
- 任意 scope 的候选别名沿用完整索引编号，展开前后不重新编号。
- 结构化和普通工具调用共用目标解析；partial view 中，短别名和完整句柄都不能引用未展示目标。
- scope 选择绑定 observationId；页面变化后旧选择不再应用。
- JEV 路径继续使用自身投影和概率/预算策略；Agent 模式不调用 JEV。

## 后续阶段

PreparedTask、已由策略选择的动作 continuation、JEV 多 scope/top-K 层级路由和真实 A/B/C/D 性能消融尚未实施。
