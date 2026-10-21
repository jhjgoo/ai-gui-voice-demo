# 2026-09-24 上午五条 JEV trace 根因调查

调查对象为北京时间 09:54–09:55 的五条 JEV run trace。它们属于两个会话：第一条独立会话；后四条是同一任务在用户连续回答后的四轮执行。证据取自 `.logs/model-calls.jsonl`、`.logs/server.log`，并已确认五条 trace 在 Langfuse UAT 可读。本次只读调查未修改运行代码，也未操作用户页面。

| Trace | 本轮结果 | 本轮新增调用/动作 | 直接阻断点 |
| --- | --- | --- | --- |
| [4a1822cd](https://langfuse-uat.maycur.com/project/cmttirxma0219jx07xra4hild/traces/d228378bd7f1e9c0f93e5fa4fcc67c234b85b9674c932a8702e9947fad56fb8e) | `ready_for_submit`，由主模型完成 | PLAN 2、JEV 0、LLM recover 8 | 两次 `PLAN_INVALID`，随后 `PLAN_BUDGET_EXHAUSTED` |
| [caea73b4](https://langfuse-uat.maycur.com/project/cmttirxma0219jx07xra4hild/traces/0d28287435c4058d205202a26c21f768e77368102ba412ef1df3c562ba016b00) | `waiting_user` | PLAN 1、JEV 2、LLM recover 6、代码动作 1 | 两次 `PROVIDER_UNAVAILABLE`，进入冷却 |
| [b300c891](https://langfuse-uat.maycur.com/project/cmttirxma0219jx07xra4hild/traces/2d3d32e1dc24e85cddaadd6123db4e62b257d8b7a7abacb18bcbca3cd04d66e8) | `waiting_user`，同一会话续跑 | PLAN 0、JEV 0、LLM recover 5 | 五次 `PROVIDER_COOLDOWN`；未重新调用供应商 |
| [d3e08478](https://langfuse-uat.maycur.com/project/cmttirxma0219jx07xra4hild/traces/115903c5f7753b2d1cb9fbb2862cbd5135319857a0fad6877a630f72298cb75b) | `waiting_user`，同一会话续跑 | PLAN 1、JEV 8、LLM recover 4、代码动作 2 | 四次动作选择 `LOW_CONFIDENCE` |
| [22bdcc5f](https://langfuse-uat.maycur.com/project/cmttirxma0219jx07xra4hild/traces/7212ed87dc537f6081a7cc9230fd0e2b8f90dddc155519bbddc825ae3589b19f) | `failed`，同一会话续跑 | PLAN 1、JEV 0、LLM recover 0、代码动作 40 | 同一字段值交替覆盖，触发 40 轮上限 |

表中为逐 trace 新增量；运行结束时 UI 的 `jevCalls`、`llmRecoverCalls` 等是同一会话累计量，不能逐行相加。五条 trace 的 JEV 选择采纳数均为 0。`jevActions` 包含代码确定性动作，不能解释为供应商 JEV 采纳数。没有 `jev.gate` 调用；本报告分析的是 Dispatch，不涉及 Gate 判定。

## 证据与机制

1. **PLAN 契约先于 JEV 失败。** 第一条 trace 的两份 `fill_plan` 输出都多了顶层 `temporalContext`。用当前 `taskMaterialSchema.safeParse` 重放，两次均只报根节点 `unrecognized_keys: temporalContext`。PLAN 请求本身含此字段供日期推导，但严格材料 schema 不接受它作为输出。第二次 PLAN 未获得足以改变输出的结构化校验反馈，重复同一错误；每个事实版本最多两次 PLAN，之后六次路由直接为 `PLAN_BUDGET_EXHAUSTED`，供应商 JEV 从未被调用。通用问题是输入上下文与输出契约的边界不清，以及无效计划重试不携带可修正的错误反馈。
2. **博查输入上限被抽象错误码掩盖，并放大成跨轮冷却。** 第二条 PLAN 通过，但两次 `jev.dispatch.status` 输入分别为 2058、2185 字节，日志只记录 `PROVIDER_UNAVAILABLE`。使用保存的同一请求体分别复放到当前博查接口，均返回 HTTP 422，`detail` 为 `input exceeds checkpoint token limit`。历史 HTTP 状态未被记录，因此 422 是同入参复放证据，而非历史响应原文。客户端将非 401/403 的 HTTP 错误统一映射为 `PROVIDER_UNAVAILABLE`；第二次失败后 `cooldownUntil = now + 30000`。第三条是同一会话约 6 秒后恢复，五轮都命中此冷却，`providerCalled=false`。这不是 JEV 再次推理失败，而是没有再发请求。
3. **状态判断过度自信，动作选择又过宽。** 第四条的四次 `goal_state` 全选 `done`，置信度约 0.993–0.996；SDK 每次核验 `g_expenses` 均发现 `semanticEvidence=false`、`valueEvidence=false`，正确拒绝完成。随后 `next_action` 一次给 24–27 个候选，包含整页大容器 click、标签/页签 click、无关的报销标题输入，以及两条费用值对同一字段的交叉候选。最高候选概率仅 0.327–0.542，低于统一 0.8 且边际 0.2 的采纳门槛，于是四次都转主模型。此轮 PLAN 还把两条费用合为一个 `g_expenses` 目标，增大了同一时刻的值/动作歧义。高置信的错误状态与低置信的动作并存，说明不能把供应商 confidence 当作目标完成证据，也不能把候选污染简单归咎于阈值过严。
4. **确定性编译产生 A→B→A 振荡，回读成功未被识别为无进展。** 第五条 PLAN 将两条费用拆成两个目标，但第一个目标的值同时有“说明=高铁票”和“类型=交通费”。40 次 `jev.selection` 都是 `decisionOrigin=code`、`choice=deterministic`，40 次 SDK 返回 `succeeded/satisfied`，同一目标和同一 target alias；连续页面投影显示「说明」字段在“高铁票”和“交通费”之间交替，保存按钮始终可见且未被执行。代码在一次值读回后把它从候选值中排除；对象绑定的 `anchors` 又允许将当前目标值覆盖为另一个目标值。当只剩一个 `exactWrites` 时，确定性分支没有要求字段语义 hint 也匹配，便把“交通费”写到「说明」；下一轮又写回“高铁票”。动作级 readback 只证明本次输入生效，不证明子目标前进。语义动作键包含 valueRef/value，A、B 交替也没有形成单一连续重复动作。最终 `MAX_AGENT_STEPS=40`，抛出 `Agent exceeded the maximum number of model turns`，服务端记录 `AGENT_EXECUTION_FAILED`。

## 失败后实际由谁恢复

当前代码仅对 `MATERIAL_GAP`、`NO_READY_GOAL`、`MATERIAL_VALUE_MISSING` 先调用 `fill_plan_patch`，然后回到 Dispatch；补丁失败也会转主模型。`PLAN_INVALID`、`PLAN_BUDGET_EXHAUSTED`、`PROVIDER_UNAVAILABLE`、`PROVIDER_COOLDOWN`、`LOW_CONFIDENCE` 等 `fallback` 直接进入 `agentPolicy()`，用途标记为 `llm_recover`。带局部 recovery context 时仍是主模型的 ReAct 恢复，而不是 PLAN 节点。五条 trace 中没有 `jev_plan_patch`；后续出现的 `jev_plan` 是用户回答令事实版本变化后重建任务材料，不能算作失败后的 PLAN 恢复。第五条未进入 recover，确定性动作循环直至任务失败。

## 优先验证的通用修复方向

1. 在 PLAN 输出边界区分上下文与材料字段，并将具体 schema 错误反馈给有界重试；用本轮两个原始输出做回归，而非加某个业务词的定向补丁。
2. 按供应商可接受的输入预算压缩状态/动作问题，并把 422 输入过大与暂时不可用分开观测；冷却只用于适合重试的故障，跨用户回答恢复时重新评估。
3. Dispatch 的动作候选先按当前子目标和字段语义减少无关 click 与值×字段交叉；状态问题仍由 SDK 独立核验。对同一目标的两条费用需要可区分的对象上下文。
4. 确定性写入必须保持字段与值的语义配对；对同一目标、同一字段的 A→B→A 以及“动作成功但目标未前进”设置有界退出，再交局部修订或主模型，而不是把 SDK `satisfied` 当作持续进展。验证应覆盖这次原始振荡序列及正确保存后推进第二条费用。

本报告是根因调查，不代表上述方向已实施或真实填单成功率已恢复。
