# 2026-09-29 当前目标约束取证与 Gate 恢复、观测修复

继续 `jev-decision-input-experiments` 2.4 与 `jev-recovery-acceptance` 2.3/3.2。参数包仍 **5/8**、对象包 **4/7**、恢复包 **0/10**。本轮修复的是共同 Gate 执行与观测缺陷；未证明菜单 Dispatch 已恢复、完整填单达标或成本下降。没有统一重启用户服务、提交、部署或推广。

## 参数主线的已证实缺口

`reproduce.mts` 经真实 `JevFillController.next → evaluate` 边界构造两份 schema 合法材料：其余字段相同，仅 request 中“仅在 Workspace A 操作、不要用 B”与反向约束不同。捕获的两次 JEV 请求完全相同。通过现有 patch 更新值/目标后，material.request 仍保留旧值。见 `reproduction.json`：

- `oppositeConstraintsHaveIdenticalWire: true`：当前契约允许影响决策的执行约束没有进入 Dispatch 输入。
- `oldRequestSurvivesValuePatch: true`：直接重新传整段旧 request 可能把已失效事实引回决策。
- 两次都是可控 evaluator 边界取证，**不是两次真实模型调用，也不是已有中文菜单失败的唯一根因证明**。

已提出并等待用户确认的范围变更：由 JEV 专用 PLAN 维护当前 goal.constraints，通过现有 goal patch 替换；只投影当前目标有效约束，避免整段旧请求/其他对象进入。当前任务2.4要求 PLAN 不变，因此按 openspec-apply-change 的显式范围要求询问。**未修改 schema、PLAN 提示词或 Dispatch 投影合同**；约束对确定性绑定路径的影响也须纳入后续 design，而不能只补一处 wire 字段。

## 本轮实现、价值与证据

| 修复 | 实际根因与价值 | 验证 |
| --- | --- | --- |
| Gate 刷新后重绑动作及 expectedEffect | SDK 每次 observe 都换临时 handle；原实现以旧 elementId 找新观察，错误判定同一 DOM 元素失效；即使找到也未将新动作送给 SDK。复用 jevIdentity 的 instance/owner/row 身份，唯一匹配后更新目标和读回目标 | 原反例失败；单测覆盖稳定、换文档、换实例、owner变更、改标签、歧义；真实 SDK 刷新后写入且实际读回 satisfied |
| 重复低置信进入用户授权 | lowConfidenceActions key 包含临时 target 及 expectedEffect.target，每次刷新相当于新动作，第二次低置信仍 reobserve。仅尝试key改稳定身份；结果缓存仍绑定新观察 | 原 low→low 两项失败，修复后进入 ask_user；真实 SDK 授权前零写入、一次授权后一个 input 事件 |
| Gate generation 唯一序号 | Gate 未调用 nextCall，沿用上一次 Dispatch 序号，造成 Langfuse 相同 trace/span ID 冲突 | 实际远端8条generation原来只有3个唯一ID；修复后8/8唯一，全部I/O和结束时间逐条对账 |
| Gate 日志遵守 capturePrompts | 原实现无条件写 request/answers。复用 ModelObserver 现有 observationIO 的摘要/去敏，失败仅记录分类；scripted与其他模式遵守相同开关 | capture false/true、成功/失败实链断言，旧1项失败；摘要不含任务/填写值/错误回显marker；不改变provider输入 |
| 既有 runner 支持 --gate | 原benchmark固定Gate关闭，无法覆盖共同Gate链。参数进入createRun、报告及版本身份；不支持Gate的确定性臂明确拒绝 | CLI红绿检查；已有scripted/agent/jev On/Off测试；没有新的常驻产品开关 |

实现复用既有 helper/runner/observer，无新依赖、SDK业务规则、业务词表、阈值调整或候选强制放行。普通 Agent systemPrompt 与本轮前逐字/hash一致（`ordinary-agent-prompt-check.json`）；AgentCore共享Gate机械路径有改动，不能称整个 agent.ts 未变。`implementation.patch` 以本轮快照为基线，不以带历史脏改动的 HEAD 为基线。

## 真实模型与浏览器链：所有尝试保留

均为本地受控 fixture + 真实 PLAN/Typesafe JEV + 真浏览器/SDK。不是 Maycur 业务验收；没有自动批准双对象任务的授权问题。

| 报告文件 | 结果 | 实际阻碍/意义 |
| --- | --- | --- |
| browser-gate.json | 0/1 | 保存前Gate低置信，刷新后临时handle失配，错误报告目标失效 |
| browser-gate-fixed.json | 0/1 | 已能重绑；第二次低置信因尝试key变化又要求刷新，仍错误停止 |
| browser-gate-attempt-fixed.json | 0/1，waiting_user | allow×3→reobserve→ask_user，机械恢复已正确；无用户答复，不算正常任务成功 |
| browser-gate-authorization.json | 0/1，waiting_user | 两次PLAN、零Dispatch/Gate；PLAN把动作授权生成为材料gap，未命中预期Gate授权分支。保留为PLAN语义缺口，不计授权成功 |
| browser-gate-observation-fixed.json | 0/1，waiting_user | 节点编号修复验证；1PLAN、2Dispatch、5Gate，8个唯一generation |
| browser-gate-final.json | 0/1，waiting_user | 最终生产源码（含日志采集修复）复跑；仍是正确等待授权，非任务完成 |

这6个运行均计入本轮尝试/成本分母，不能挑后一个等待当成功，也不能据此得出总体通过率或速度收益。final 的执行为1 PLAN、2 Dispatch、3次页面派发/读回，保存前等待用户；没有LLM执行接管。Gate实际5次另列，execution.jevCalls当前只计Dispatch，成本核算必须包含Gate原始调用。

## Langfuse 对账

`reconcile.py` 可在本目录运行，读取保存的原始API结果和本地模型日志，检查调用名称/startTime/I/O/endTime及节点唯一性。

| 样本 | 真实 generation / 唯一 ID | I/O匹配 |
| --- | --- | --- |
| 初始Gate运行 | 7 / 3 | 7/7；说明仅检查数量和内容会漏掉身份冲突 |
| 重试key修复后、观测修复前 | 8 / 3 | 8/8 |
| 观测序号修复后 | 8 / 8 | 8/8 |
| 最终源码复跑 | 8 / 8 | 8/8；1 PLAN、2 Dispatch、5 Gate |

所有表中远端查询HTTP200；原始 observation IDs/trace IDs 均在 `langfuse-reconciliation.json`。`langfuse-b.json` 另保留前轮B运行的读取结果，本报告不把它当本版本完整B验证。技术失败、PLAN patch等全部观测分支仍未齐；摘要采集与错误去敏本轮是受控测试证据，不宣称已覆盖全部真实服务错误。

## 自动检查与测试为何此前漏报

- 最终全量单元/契约：**1018通过，5跳过**，`unit-privacy-final.log`。之后仅将新增测试的联合类型spread改为相同运行值的显式input；最终构建通过（含2个build-output检查），`build-final-accepted.log`。
- 最终定向（测试类型修正后）：**53通过**，`gate-final-accepted.log`。OpenSpec **16/16**，迁移校验77计划、4背景、591有效本地链接；文档检查不证明产品成功。
- 最终真浏览器：**24通过**，`browser-final.log`。其中新增2条是可控JEV回答 + 真实SDK/AgentCore，验证低→高与低→低→用户授权；其余观察/菜单/对象读回/模式传输回归通过。这不是24条真实模型业务成功。
- 独立review最末53项定向通过，未发现新增阻断问题；保留review记录及全部红测/构建失败。后续测试报告不能隐藏早期TS失败。
- 旧Gate mocks在fresh observation中沿用elementId，未模拟SDK实际句柄轮换；缺少低→低授权路径、动作expectedEffect同步重绑断言。
- runner原来只测Gate Off；真实Gate行为无覆盖。
- Langfuse验证看generation数量及I/O，未断言同trace下ID唯一；模型调用成功不等于观测生命周期正确。

## 剩余出口

1. 等待goal.constraints范围确认，再细化材料来源、patch替换、确定性路径/Dispatch共同消费、反向约束及途中修改反例。不要直接塞回旧request。
2. PLAN把授权当材料缺口、原菜单Dispatch低置信等问题仍未解决；需要独立原始输入、受控单因素和新的未见语义验证。
3. 原八类24对、参数十二类、新PLAN留出、真实业务R6、Bocha兼容和成本/延迟收益未验收；三个OpenSpec总任务数与勾选状态保持原样。
4. 本轮真实模型回放期间无统一开发服务重启；benchmark自行加载源码不代表用户浏览器SDK/服务版本已升级。
