# Tasks

本轮已进入实施。具体红绿和中间失败见[实施记录](../../../../docs/validation/2026-11-23-active-calendar-projection/implementation/README.md)；只在完成条件已有证据时勾选。真实模型和业务验收保持独立。

合同缩写：A1 = [Complete bounded interaction region projection](specs/agent-execution/spec.md#requirement-complete-bounded-interaction-region-projection)，A2 = [Explicit region budget and inspection fallback](specs/agent-execution/spec.md#requirement-explicit-region-budget-and-inspection-fallback)，A3 = [Fresh region reconstruction without identity changes](specs/agent-execution/spec.md#requirement-fresh-region-reconstruction-without-identity-changes)，P1/P2 = [区域观察与能力隔离](specs/page-observation-execution/spec.md)。C1～C7 为 [design 验证矩阵](design.md#d5验证从缺陷入口向完整任务递进)。

每项实施证据统一写入 `docs/validation/2026-11-23-active-calendar-projection/` 的独立轮次目录：记录实际命令/退出码、源码/Prompt/schema/SDK/config 身份、全部失败和跳过、独立 oracle。[REPORT](../../../../docs/validation/2026-11-23-active-calendar-projection/REPORT.md) 保留原调查并链接实施结果；早期被覆盖的日志明确标记缺口，不补造。

## 1. 冻结失败输入与浏览器红例

- [x] 1.1 冻结脱敏真实失败输入和回放清单。入口为本地 trace 调查材料、现有 ModelObserver 记录；依赖为已完成双轨调查，无产品改动依赖。保留调用 14/19/28/33 的输入结构、动作和读回，替换无关业务信息，记录原始/脱敏 hash 与变换规则，不从模型投影伪造原 DOM。完成条件：人工复核无敏感业务内容，重新分析能区分“候选缺失”和“已有候选但选错”；对应 A1/A3、C1/C4/C7、TCON-PROMPT-01/PROJ-01，输出受控 evidence manifest。

  证据：[回放身份](../../../../docs/validation/2026-11-23-active-calendar-projection/replay-identity.json)、[脱敏模型输入](../../../../docs/validation/2026-11-23-active-calendar-projection/sanitized-model-inputs.json)、[可重跑变换](../../../../docs/validation/2026-11-23-active-calendar-projection/freeze-replay.py)。原始三份文件 hash 与调查一致；输出只保留枚举、别名、完整日期、布尔/数字及中性替换文本，不含原 DOM。调用 28 的可见按钮误选与 14/19 的日历格省略分别保留。
- [x] 1.2 在 `tests/model-projection.test.ts`、`tests/agent-compact-action-space.test.ts` 及新增浏览器日历夹具建立原路径红例。依赖 1.1；使用当前 SDK 观察真实 >100 背景控件、六周网格与 Portal 导航，DOM 独立枚举期望成员。运行 `npm test -- tests/model-projection.test.ts tests/agent-compact-action-space.test.ts` 及定向 Playwright；旧实现必须因目标/上下文被省略失败，不能以编译错误或 mock 不匹配冒充 RED。对应 A1/P1、C1、TCON-DOM-01/PROMPT-01。

## 2. 通用区域事实与能力边界

- [x] 2.1 按 D1 扩展 `page-protocol.ts`、`DomObservation.ts`、`PageRuntime.ts`，同时补现有 `tests/protocol.test.ts`、`tests/runtime-protocol.test.ts`、`tests/page-runtime.test.ts`。依赖 1.2；当前 DOM 节点索引转换为区域成员当前句柄、可选 owner、只读 context 与活动事实，不向原 elements 插入上下文节点。完成条件：P1/P2 所有场景及 C3/C4/C6 在 `npm test -- tests/protocol.test.ts tests/runtime-protocol.test.ts tests/page-runtime.test.ts tests/page-action-index.test.ts` 通过；Portal 导航/标题完整、多 owner 未知、labelled-by 不串组、旧观察可解析、共享索引身份和能力不变。记录新旧 schema 兼容方向；TCON-DOM-01/ACT-01。

## 3. Agent 有界投影与新观察重建

- [x] 3.1 在 `model-projection.ts` 实现独立区域目录与 D2 预算，扩展既有投影测试。依赖 2.1；输入完整当前观察，输出原背景投影、完整区域或明确降级，沿用原 eID，不改共享 nearestScope/objectIdentity。完成条件：`npm test -- tests/model-projection.test.ts tests/page-action-index.test.ts` 证明 C1/C5 的集合完整性、100/101、32 KiB 边界、合计超预算、长标签、巨型业务 grid 与不增背景范围；原 RED 对应断言转 GREEN。对应 A1/A2、TCON-PROJ-01/PROMPT-01。
- [x] 3.2 在 `agent.ts` 将 `inspect_scope` 接到同一当前 sID/rID 目录，并接入 D6 独立开关；同步现有配置说明及最少模型输入字段说明，不改日期推理 Prompt。依赖 3.1；新观察重建活动区域，关闭开关恢复旧投影。完成条件：`npm test -- tests/agent-compact-action-space.test.ts tests/agent.test.ts tests/context-projector.test.ts` 覆盖 C2/C6：开始→结束无需逐周查找、旧 rID/eID 零派发、关闭重开/接管、baseline/candidate 正交及未知开关值关闭。对应 A3/A2、TCON-ACT-01/PROMPT-01/PROJ-01。

## 4. 浏览器整链与确定性回归

- [x] 4.1 完成 `tests/e2e/agent-active-region.spec.ts` 和对应中性夹具，复用正式 Runtime、现有模型注入 seam。依赖 3.2；按 D5 的 C1～C6 覆盖已安装组件、独立语义 dialog、Portal 双面板和内联 grid，并做域名/class/语言/业务标签变形。运行 `npm run test:e2e -- tests/e2e/agent-active-region.spec.ts`；独立读取正确字段及应用状态，故意点击错误日期即使 SDK succeeded 也必须被 oracle 拒绝。完成条件包含全部当前日期/导航首次输入可见、真实原语派发、当前句柄和无新增副作用；不得用测试直接点击替代 Agent→SDK。对应 A1～A3/P1/P2、TCON-DOM-01/PROMPT-01/ACT-01。

  1.2～4.1 的配对证据及兼容方向见[实施验证](../../../../docs/validation/2026-11-23-active-calendar-projection/implementation/README.md)。最终浏览器定向命令包含 `agent-active-region.spec.ts` 与 `interaction-region-boundaries.spec.ts`，22/22 通过；Agent 定向 224/224 通过。已知早期日志覆盖缺口保留，不用于扩大验收结论。
- [x] 4.2 在最终相关源码身份下运行 `npm run verify:contract`，保存每步结果及所有失败，检查 JEV/Gate/scripted 的协议、身份和输入没有意外变化。依赖 4.1；沿既有门禁运行 docs/spec/typecheck/unit/build/P0/E2E，不另外重复已包含的全套命令。完成条件为适用确定性门禁通过和 C6 消费者审查完成；同步 TCO 的覆盖/残余风险，仍不关闭真实模型与业务。对应全部新增合同、TCON-DOM-01/ACT-01/PROJ-01/PROMPT-01。

  证据：[完整门禁](../../../../docs/validation/2026-11-23-active-calendar-projection/implementation/gate-01/manifest.json)七步退出码均为 0，310 个输入在运行期间无变化；单元 1572 通过/7 跳过、构建产物 2 通过、E2E 228 通过、P0 六任务及全部门槛通过。[实施记录](../../../../docs/validation/2026-11-23-active-calendar-projection/implementation/README.md)列出 C6 消费者核对、兼容方向、历史失败及跳过原因；TCO 仅更新受控工程覆盖，真实采纳继续开放。

## 5. 获授权后的模型与业务采纳

- [ ] 5.1 执行 C7 真实模型对照，先冻结脱敏失败输入单步对照，再由自然请求经正式 Runtime 完成受控日期任务。依赖 4.2 和明确的真实模型调用授权；复用现有 Agent/ModelObserver/测试 runner，固定 D5 条件、每条件至少 5 次交错运行。完成条件：独立对象/日期/保存终点正确，全部尝试及原失败回放可追溯，报告首次误选、返工、inspect、完整耗时、tokens 和未知费用，并完成 Langfuse/本地双轨对账。对照不能把只填日期算作整单成功；未过采纳门槛保持开放。对应 A1/A3、TCON-PROMPT-01/PROJ-01/ACT-01。
- [ ] 5.2 获用户授权后核对日常服务和实际 IIFE 身份，从原业务入口复验原案例及邻例。依赖 5.1 和实际页面操作授权；不得自行提交或清理用户既有业务数据。完成条件：正确日期、对象归属、用户指定终点由独立读回确认，原误选和重新选日期行为不再发生于已冻结验收样本；全链耗时、失败和费用按 R10/R11/R16 记录。未验证或仍误选时原业务问题保持开放，不能以受控页通过替代。对应 A1/A3、C7、TCON-DOM-01/ACT-01，M3/M4 只更新本次证据不整体关闭。
- [ ] 5.3 在已完成证据基础上决定默认启用或继续实验；同步测试资产、相关配置说明及本 change 任务。依赖 5.1/5.2；保留既有 15%/10% 等性能门槛与未通过项，不自动切换长历史 candidate。完成条件：采纳或不采纳的具体依据、影响范围、D6 回退步骤及日常版本证据完整；只有用户后续要求才 sync/archive 或提交。对应 A1～A3/P1/P2、TCON-PROJ-01。
