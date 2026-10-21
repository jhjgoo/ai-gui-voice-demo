# Tasks

> **状态：暂挂（2026-10-20）**：用户决定先集中提升普通 Agent ReAct 的填单速率，再重新评估 JEV/Gate。暂停本 change 的新增实现与验证；不归档、不调整现有复选框或证据。恢复前须重新确认本 change 在 Agent 提速后的价值与验证范围。此状态只记录研发优先级，不改变当前运行时模式、Gate 开关或服务。

## 1. Contract and routing

- [x] 1.7 将共用默认执行预算从 40 提高至 100（2026-10-17 用户要求）。入口：`src/server/agent.ts::MAX_AGENT_STEPS`；依赖现有计数机制；完成条件：默认值为 100、显式低预算回归仍通过、类型检查通过并核对后端新进程健康。不改变 Gate 阈值或耗尽行为。
  - 验证：直接 import 断言默认值 100；`tests/context-bound-agent-loop.test.ts` 5/5，通过 `tests/agent.test.ts` 指定 step-limit 回归 1/1（其余 140 未运行）；`tsc --noEmit`、change strict 校验通过。Node watch 已因源码修改重启，后端 PID 18325→28254，health 两项 available 均 true。未重跑用户完整行程任务。

- [ ] 1.1 更新运行入口文案与推荐状态：agent 为通用主路径，Agent+Gate 为待验证推荐组合，jev 标注为实验路径，不宣称自治提速或稳定。
  - 入口：`src/web/sdk-runtime/ExecutionSettings.ts`、相关 UI 测试。
  - 完成条件：用户可以明确选择 agent+Gate；文案不误导为 JEV 自治；scripted/agent/jev 输入边界不变。

- [ ] 1.2 核对并记录 Agent+Gate 实际执行链路：Agent 动作必须经 `gateExecution()` 后到达 SDK；Gate-on batch 只执行首个动作；Gate-off 不产生 JEV 调用。
  - 入口：`tests/jev-common-gate.test.ts`、现有 runtime 集成测试。
  - 完成条件：链路观测与本地/Langfuse 记录一致，不新增 SDK 模型调用。

- [ ] 1.3 修复 Agent+Gate 低置信重复授权：Gate 每次只问一个方向；首次动作问风险，疑似重复先问重复、仍需要再问风险；机械已满足值不调用 JEV。
  - 入口：`src/server/jev-action-gate.ts`、`src/server/agent.ts::gateExecution()`、`tests/jev-action-gate.test.ts`。
  - 完成条件：复现 2026-10-14 真实失败形态的回归通过；普通 Agent 提示词和 SDK 职责不变；刷新后证据仍低置信时才请求一次性授权；授权流程中的新页面观察必须重新绑定动作并消费授权一次，不因观察版本变化再次询问；机械 `already_satisfied` 返回 `succeeded + dispatch:not-sent + effect:satisfied`，不进入失败恢复守卫、已派发文案或新完成操作计数。
  - 当前证据：`tests/jev-common-gate.test.ts` 的 `consumes a Gate-only approval once after the authorization freshness observation` 已通过；真实页面重复授权仍需在完整 Agent+Gate 对照中验证，任务保持未完成。

- [ ] 1.3a 闭合用户回答恢复入口：`ask_user` 与 `finish_task(waiting_user)` 都必须产生可恢复的问题；回答按 `questionId` 和用途校验后进入 `resumeRuntimeTask`，不能只停在 `waiting_user`。
  - 入口：`src/server/agent.ts::finishTask`、`src/server/agent.ts::askUser`、`src/server/agent.ts::resumeRuntimeTask`、`scripts/benchmark-jev-browser.ts::liveRun`。
  - 完成条件：授权回答、缺值回答、授权拒绝和过期回答分别保留原页面与任务事实；报告的 `delivered/accepted/answeredQuestions` 与实际 `resumeRuntimeTask` 调用一致；不把未派发回答计为动作成功。
  - 当前证据：原始 round2 中授权和缺值两条均 `delivered=0/accepted=0`，原因分别是模型 `ask_user` 未带用途、`finish_task(waiting_user)` 没有问题入口；修复后需重跑四个聚焦场景。

- [ ] 1.3b 建立 Agent/Gate 共享动作生命周期协议。**来源错题**：L06/L08/L13/L14、TCON-ACT-01、TCON-GATE-01～09，以及 JEV 历史授权后重复确认、`RESULT_UNKNOWN` 重复执行、回答未进入恢复、点击成功误报保存成功案例。**入口**：`src/server/agent.ts` 的动作签名、`request()` 回执记录、`resumeRuntimeTask()` 授权/输入恢复；`src/server/jev-action-gate.ts` 的 history 投影；`src/shared/page-protocol.ts` 的既有派发/效果/readback 契约；对应 Agent、Gate、Runtime 与 benchmark tests。**依赖**：先更新本协议，再实现；Gate 风险阈值、普通 Agent prompt、SDK 业务边界和用户授权策略不变。
  - 完成条件：canonical signature 不含 transient handle/page revision，含 document、动作类型/值/参数和当前观察里的语义目标；Gate-only、宿主授权、普通 Agent 执行都通过同一个 recorder 绑定签名、requestId、真实 dispatch/effect 和读回 observation ref；授权问题包含 questionId/purpose/action binding，错 ID/过期/拒绝/取消/目标歧义不能派发；`unknown` 无 readback 时需先新观察，不能伪装 not-sent/成功；SDK 点击/局部 satisfied 不得替代正确对象保存 oracle。每个旧实现会失败的新行为回归须先 RED 再 GREEN，并覆盖 Gate on/off 两边的共用消费者。
  - 当前证据：共享记录器与机制回归已实现；`tests/jev-common-gate.test.ts` 共享协议定向 4/4、Agent/Gate/JEV 定向集合 254/254、`tsc --noEmit` 通过。完整 Gate-off/on 对照仍未通过（Gate-off 12/16，Gate-on 6/16，见 [2026-10-20 shared lifecycle report](../../../../docs/validation/2026-10-19-agent-gate-acceptance/2026-10-20-shared-action-lifecycle.md)），因此本 task 保持开放，保存读回、授权恢复和 unknown 结果仍需共同消费者修复。
  - 2026-10-20 复核：`npx vitest run tests/jev-common-gate.test.ts tests/jev-action-gate.test.ts tests/agent.test.ts tests/runtime-protocol.test.ts tests/page-runtime.test.ts` 为 254/254；`npx tsc --noEmit` 和 `openspec validate --all --strict --no-interactive` 通过。该证据只关闭机制层回归，不能替代 Gate-on 完整任务对照；后者仍为 Gate-on 6/16、waiting_user 10/16，保持开放。

### Evidence update — 2026-10-15 Aliyun loop

- 已修复 Gate 机械 `CURRENT_STATE_SATISFIES_ACTION` 被错误转换为 rejected 的共同原因；新增连续两次相同提议回归，相关 directed tests 38 通过，`tsc` 与 OpenSpec strict 校验通过。
- 原生 Typesafe 的 451 仍单列为 provider 配置/区域出口问题，不作为 1.3 的业务正确性证据；完整 Agent+Gate 配对验收仍开放。

- [x] 1.4 原生 Typesafe 请求在 AgentCore 传输层显式使用已有 `HTTPS_PROXY`，不扩散到博查/阿里或浏览器 SDK。
  - 入口：`src/server/jev-client.ts::createJevEvaluator()`、`tests/jev-client.test.ts`、`.env.example`、`README.md`。
  - 依赖：1.3 的 Gate 失败语义不变；配置只由服务端读取，代理失败不转为直连或自动放行。
  - 完成条件：旧实现会失败的 native/其他 provider 对照回归通过；真实 Typesafe 最小调用经代理成功，记录服务重启及健康状态；完整表单效果仍由 2.x 验收。
  - 证据：[出口更正、红绿回归、真实 provider 探针及重启核验](../../../../docs/validation/2026-10-15-agent-gate-provider-retry/REPORT.md#出口更正与原生-jev-代理接入)。

- [x] 1.5 修复首屏 Gate 输入容量与错误呈现。依赖 1.4；入口 `src/server/jev-action-gate.ts::currentGateEvidence/decide`、`src/server/agent.ts::gateExecution`、对应测试；保留目标、局部关系、拟写入/当前值、显式授权与读回，限制无关大文本，必需材料超预算和 provider 422 显示输入错误，不改阈值或绕过 Gate。完成条件：冻结超长首屏旧版失败新版通过；正常与风险反例、必需输入超大反例和全部受影响调用方通过；真实 provider 请求不再超限。证据：[容量复放、反例、红绿与版本身份](../../../../docs/validation/2026-10-15-agent-gate-provider-retry/CAPACITY-REPORT.md)。原生 JEV 风险漏判另列，未以此任务关闭风控质量。

- [ ] 1.6 在 AgentCore Gate 风险题中携带版本化有界风险政策。依赖 1.5；入口 `src/server/jev-action-gate.ts::actionRequestFor`、对应测试；SDK 不新增业务词清单或模型调用。完成条件：风险请求包含高影响与普通可逆类别及版本；原生 JEV 在提交/对外发送、删除/付款、权限/批量等正例上判 `authorization_needed`，普通填值/选择/打开临时 UI 反例不误拦；受控完整任务不因政策出现重复授权或输入超限。

- [ ] 1.8 修复 Gate 风险题可判定性与低置信重试。**来源错题**：L15；r2 中“保存”“创建一次”“执行受控动作”12 次低置信、0 次 uncertain，刷新后核心证据不变仍重复同题。入口：`src/server/jev-action-gate.ts::actionRequestFor/decide`、AgentCore 授权状态投影、`tests/jev-action-gate.test.ts`、benchmark 输入冻结脚本。依赖：先完成本合同，再改实现；不改 `.65/.65/.15` 阈值、普通 Agent prompt 或 SDK 业务边界。
  - 实现边界：风险选项改为 `reversible_local_effect` / `persistent_or_external_effect` / `insufficient_effect_evidence`；JEV 不决定是否询问用户；用户批准、拒绝和宿主强制授权独立传入授权状态；只有可信宿主/运行时元数据可作为动作效果证据，不得由 SDK 按按钮词推断。
  - 完成条件：旧版会把“保存”“创建一次”判成低置信 ordinary/authorization_needed 并二次调用；新版在无效果证据时显式 `insufficient_effect_evidence` 且不重复同题。用户已批准不改变风险分类；普通填值和明确持久化正例分别正确；pageRevision 变化但效果证据 fingerprint 不变时不产生第二次 JEV 调用。全部 r2 失败、邻例、原始 request/response 和调用次数保留。
  - 验收边界：本任务只证明风险题可判定性和恢复行为；完整 Agent Gate on/off 对照仍由 2.1–2.4 决定，不能因低置信次数下降或 token 减少而推荐默认开启。

## 2. Real validation

### Evidence update — 2026-10-15 capacity repair and controlled comparison

- [完整报告及每臂八项原始数据](../../../../docs/validation/2026-10-15-agent-gate-provider-retry/CAPACITY-REPORT.md)：受控 Chrome + 真实 DeepSeek/Typesafe，Gate-off/on 均 6/8 正确；on 累计耗时约 +51%、35 次 Gate 调用，原生 JEV 风险反例漏判。按 stop rule 暂不推荐默认开启，仅保留显式开关。
- 2.1–2.4 仍开放：以上是受控 fixture 与独立 DOM oracle 的完整任务对照，**不是**真实 Maycur 页面/用户原会话的配对验收；授权与缺值任务两臂均 waiting_user，远端 Langfuse 实收与费用仍未知。

### Evidence update — 2026-10-15 after proxy integration

- [同请求两条真实 Gate trace](../../../../docs/validation/2026-10-15-agent-gate-provider-retry/REPORT.md#代理接入后两条真实-gate-会话2026-10-15-12541256-utc)：一次在首动作因 `PROVIDER_INPUT_TOO_LARGE` 等待用户；另一次 12/12 Gate 放行、12 次动作本地 readback satisfied、会话 `ready_for_submit`。这是机制通畅证据，不是正确保存或风控收益证据。
- 2.1 前的输入容量缺口：首屏 120 项证据里单项约 20K 字符，实际 36,615 / 32,768 token 超限；下一轮须在同一 change 先明确相关证据投影合同并修复，验证保留风险/重复所需的邻域证据和失败反例，再启动固定条件配对验收。2.1–2.4 均保持开放。

### Evidence update — 2026-10-15

- 本轮只修复 Gate provider 韧性与失败观测，不改变 1.1–1.3 的产品合同，也不把 provider 可用性当作业务验收。
- 真实 session `4b54da5a-d2e1-4cd6-ae11-dbb732e54870` 的 13 次 `jev_gate` 请求全部 `PROVIDER_UNAVAILABLE`；逐动作授权是当前安全降级行为，详见 [provider retry report](../../../../docs/validation/2026-10-15-agent-gate-provider-retry/REPORT.md)。
- `src/server/jev-client.ts` 已对瞬时 HTTP/网络失败做一次有界重试，并把 451 分类为 `PROVIDER_CONFIGURATION`；`src/server/agent.ts` 已把安全的 providerFailure 写入 Gate 观测。
- 相关 directed tests 为 248 通过、1 个既有 thinking/tool_choice 基线失败；因此 1.3 的“真实重复授权复现已修复”仍不得勾选，2.1–2.4 也尚未完成 Gate-off/on 完整任务对照。
- 复验 session `a96561c1-2b41-4cc5-a75e-b4b6b8b19ce6` 确认新的失败为 HTTP 451 / `PROVIDER_CONFIGURATION`。`src/server/jev-action-gate.ts` 已把该类用户可见文案改为配置或区域限制，避免误称“暂时不可用”；这不是 1.3 的低置信重复授权修复。

- [ ] 2.1 冻结真实验证任务集与基线配置：同一任务、页面、Agent 模型、thinking、JEV provider、阈值和预算；记录源码/构建身份。
  - 完成条件：任务输入和 oracle 可复现，含正常任务、疑似重复、高风险或授权、动态控件、缺失值和用户修改。

- [ ] 2.2 运行 Agent Gate-off 基线。
  - 完成条件：记录完整任务正确率、首次通过率、总耗时、Agent 调用、失败和人工接管；不删除失败。

- [ ] 2.3 运行 Agent Gate-on 对照。
  - 完成条件：除 `gateEnabled` 和必要 JEV 模型配置外保持配置一致；记录 Gate 拦截、误拦、授权、provider 延迟和完整任务结果。

- [ ] 2.4 输出对比报告并决定 Gate 是否保留为推荐默认。
  - 完成条件：逐任务配对比较，不只汇总平均值；按 design stop rule 给出继续、仅显式开关或停止投入的建议。

## 3. Future narrow tools

- [ ] 3.1 仅在真实 trace 证明 Agent 存在稳定候选选择瓶颈时，创建 `rank_candidates` 独立实验合同。
  - 边界：宿主生成封闭候选；JEV 只排序，不生成动作或值；执行前仍过 Gate。

- [ ] 3.2 仅在真实 trace 证明 Agent 存在稳定局部读回误判时，创建 `verify_observation` 独立实验合同。
  - 边界：只判断局部结果；不宣布整单完成；最终仍需 Agent 或独立 oracle 复核。

### 2026-10-19 本轮执行细化（沿用 1.2/1.3/2.1–2.4）

- 1.2/1.3：先核对预算提高后的真实 trace；补强 `tests/jev-common-gate.test.ts` 的授权后继续行为与宿主授权路径，保留拒绝/失效/服务异常反例。若发现派发历史丢失，先冻结失败测试再修复 `resumeRuntimeTask`，以重复题实际输入和 SDK 派发次数判定。
- 2.1：`scripts/benchmark-jev-browser.ts::liveRun` 移除旧 35 次覆盖，记录实际默认 100；冻结 design 八项、seed、原生 JEV/Agent 模型和回答；依赖授权链工程回归通过。
- 2.2/2.3：分别执行完整 Gate-off/on 八项并上传 Langfuse；逐项保存结果、等待、失败和独立 oracle，不追加重跑替换失败。
- 2.4：报告本地/远端核对、逐任务结果、耗时与人工确认；明确真实页面仍缺哪些证据。文档索引同步当前勾选数。未实际验证的条目不勾选。

### Evidence update — 2026-10-19 budget/authorization/paired run

- 预算后的三条真实 session 已与远端 Langfuse 逐 observation 对账：46f8… 21/21、6589… 24/24、78a1… 29/29 agent calls，input/output 均匹配；三条均 Gate=0，均未超过旧 40 上限，不能作为 Gate 或 100 轮长任务验收。详见 `docs/validation/2026-10-19-agent-gate-acceptance/real-session-summary.json`。
- 授权链回归新增 Gate-only 和宿主授权后的重复提议验证，共 20/20 common Gate、10/10 agent 授权定向、46/46 client、25/25 action-gate（原 17 项混跑因环境代理污染失败，隔离后通过）；宿主授权路径现记录 sent/readback 历史，未发送结果不记录成功派发。真实页面重复授权仍需完整 Maycur 复验，1.3 不勾选。
- 对照脚本移除旧 `maxSteps:35` 覆盖并记录默认 100。Oct19 受控 fixture 已跑 Gate-off/on 五个场景（每臂一轮），原始报告和模型日志均保留；完整参数：每臂各五个场景及四个变形（共十组），Off 正确 6/10，On 主例正确 2/10，变体未通过（按十例计 0/4）；On 五字段两例通过但约 +11s，menu 保存对象缺失并等待；authorization 的 Gate-only 授权在第二次动作后又弹同页授权且 correlation 未闭；mid-run 修改后确认计数缺失，缺值两臂等待。原生 Gate 已经代理上传，远端核对到 8/4/5/4/1 次 `jev.gate`；报告含全部失败与变形。2.1–2.4 保持开放。

### 2026-10-19 恢复链修复与验收补充

- 1.3 补充：修复 provider HTTP 200 契约不合法只重发一次的红绿回归（`tests/jev-client.test.ts::retries one malformed success response`）；旧版直接 `PROVIDER_MALFORMED_RESPONSE`，新版第二次合法响应通过，第二次仍失败保留原失败契约。真实 trace 显示 authorization-boundary 第二次已是重复题且选择 redundant，但概率 0.64/0.46 被阈值拦为低置信，这属于 1.6 风控质量，不改阈值。
- 1.2 补充：menu-to-dialog 和 mid-run-modification 的保存/确认是受控持久动作，实验回答补 `action_authorization=authorize`；off/on 均配置后才能解释 Gate-on 的授权等待。
- 2.1：authorization-boundary 与 debug-missing-value-supplement 必须报告 delivered/accepted；回答未进入恢复入口时不计正确。

### Evidence update — 2026-10-19 recovery-entry and round-3 comparison

- 1.3a implementation is present: `finish_task(waiting_user)` now emits a resumable `purpose=input` question; benchmark compatibility handles legacy authorization decisions without a purpose. Mechanism regression and focused missing-value/authorization runs confirm answer delivery for the missing-value case (`delivered=1/accepted=1`) and the authorization fixture (`delivered=1/accepted=1`), but authorization dispatch still fails to close in Gate-on; leave 1.3/1.3a open.
- Complete debug cohort comparison is recorded in [`round3-gate-off.json`](../../../../docs/validation/2026-10-19-agent-gate-acceptance/round3-gate-off.json), [`round3-gate-on.json`](../../../../docs/validation/2026-10-19-agent-gate-acceptance/round3-gate-on.json), and [`round3-agent-gate.json`](../../../../docs/validation/2026-10-19-agent-gate-acceptance/round3-agent-gate.json). Gate-off: 10/16 correct, 5 waiting, 1 incorrect. Gate-on: 7/16 correct, 9 waiting. No complete-task recommendation follows; 2.1–2.4 remain open.

### 2026-10-20 shared protocol and full comparison plan

- 按用户决定新增 1.3b，把 JEV 历史错题中可复用的动作身份、派发账本、用户问题恢复和独立读回升级为 Agent/Gate 共享协议；不在 Gate 或 SDK 再堆独立 case 规则。
- 1.3b 机制回归后重跑恢复入口、Gate-only/宿主授权、unknown dispatch、结果读回四类冻结旧失败输入；然后重跑同一固定任务集的 Gate-off/on 完整配对对照，保留所有等待、失败、取消及 oracle 不符。
- 2.1–2.4 只有在固定集覆盖合同场景、版本/config/model 一致、双方原始结果齐全且业务 oracle 独立核对后才可更新；先前 2026-10-19 的 7/16 vs 10/16 成绩作为历史基线保留，不覆盖或与新版本混算。

### 2026-10-20 Gate 恢复与授权闭环续行

- 先冻结 r2 暴露的共同失败：低置信刷新后动作签名仍使用旧 handle，以及用户批准后下一次同语义动作无法消费一次性授权。修复入口为 `src/server/agent.ts::gateExecution`、`canonicalActionSignature` 与 `resumeRuntimeTask` 的 Gate-only 恢复；不改变阈值、风险政策、普通 Agent prompt 或 SDK。
- 回归必须覆盖：刷新后新 handle/同一语义目标只派发一次；动作值/目标/document 改变不复用授权；授权拒绝、过期和结果 `unknown` 不写成功派发；同一页面 revision 的重复提议不重复询问。
- 受影响的 1.3、1.3a、1.3b 保持开放，先完成机制红绿，再重跑固定 r2 Gate-off/on 对照；对照中所有等待、授权、未派发和 oracle 不符均保留。
