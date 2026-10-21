# 基础组逐份语义审查

审查范围为 foundation 清单的 14 份历史文档，均全文阅读；735 行设计与 579 行计划分段读完。另全文阅读 README、CONTEXT、CURRENT-BASELINE 与 testing/TCO。没有依据文件名、日期、标题、checkbox 或旧测试数量猜测完成状态；没有修改/删除旧文档、生产代码或创建伪历史 archive。

本次核对先查 codebase-memory 项目与覆盖；图谱 generation 为 2026-09-23，关键源文件 metadata_changed，测试为 fast-pattern excluded，检索不足后直接读取必要源码/测试范围。源码核对只证明所读逻辑，不等于本次执行验证。未运行业务页面、模型或测试。

## 跨文档裁决

1. 本次用户约定优先：SDK 只观察执行，不判断提交/删除/付款等业务；智能在 AgentCore；普通 Agent 保留 ReAct；PLAN/Dispatch 仅 JEV；Gate 独立可关。早期风险词拦截不再作为当前规范。
2. M1 iframe/SSE/HTTP 是 Harness；正式架构为同页 IIFE + WebSocket。旧 M2a 协作/M2b 语音编号不覆盖当前 M2a Runtime/M2b 协作/M5 语音。
3. Runtime 的 session.patch/完整 FormSession 快照为历史方案，当前采用页面事实、taskInput/runRef 与运行状态；SDK 不臆造业务 fieldCode。
4. README/CONTEXT 宣称 platformAdapter 未加载，但 iife-entry.ts 调用 loadPageAdapter，PageAdapter.ts 提供 supplement/plan。保留现存 seam，真实 Maycur/M3 仍未交付；旧 manifest/observe/execute 合同留作 M3 待评估设计。
5. M1 closeout 宣称裸 FormSession 兼容已移除，但 server.ts 仍有无 options 的兼容分支。只把严格 run.start 作为正式 Runtime 契约，记录 Harness 例外，不伪称代码已修复。
6. CURRENT-BASELINE 的 9 月 22 日整体未实现提示，与 TCO 的 S0～S5 机制/自动证据不一致；按层级保留后续证据和 No-Go，TCON-JEV-04/05/08 曾因反例复开；9月28日恢复计划的执行状态已记录机制修复及974/145回归，而真实完整任务未通过。TCO的“未实施”有漂移；区分历史反例、已修机制与未闭合任务验收，不无条件称当前未修。

以下每份包含具体保留、取代依据与未交付/待验项；机器索引见同名 JSON。证据路径是本次读取的文件，历史文档中的命令/目标只是被审阅内容，不是已执行指令。

## 1. `docs/superpowers/plans/2026-08-19-ai-gui-voice-demo-m1.md`
处置：历史实施计划；提取持续边界，初始化命令与旧链路仅作 Harness 取证。
去向：`openspec/specs/project-foundation/spec.md`、`openspec/specs/runtime-mode-isolation/spec.md`、`openspec/roadmap.md`。

**保留约定**
- 独立 TypeScript Demo 不修改/复制 js-sdk、front、aix-py；AgentCore 拥有唯一智能循环，SDK 不含 LLM。
- Zod 消息判别、requestId 关联、超时终止、临时句柄失效与动作后回读；主表加两条顺序同 document Modal 是原 M1 验证范围。
- 默认确定性验证与显式真实模型取证分开；移动 viewport 不能证明 WebView 或 Native Bridge。

**取代内容及依据**
- 默认宿主 iframe/postMessage、SSE/HTTP 中继由 M2a 同页 IIFE/WebSocket 替代，仅 /harness 保留；依据零侵入设计与 main.tsx。
- 按提交/审批/付款/删除/发送词命中在 SDK 拦截被本轮 SDK 只观察执行约定取代，业务判断归 AgentCore。
- DEMO_MODEL/OPENAI_MODEL 环境选执行模式被严格 per-run 模式替代；旧 M2a 协作、M2b 语音、M4 条件 Adapter 被双路线里程碑重编。

**未交付／待验**
- M1 checkbox 未勾选不能判为未实现；当前背景记录自动验收完成，但本次未重跑。
- 计划中的真实 LLM 人工验收不能从自动用例或期望输出推定通过；真实 Maycur、Voice、生产回迁均保留 roadmap。

证据：`docs/superpowers/plans/2026-08-19-ai-gui-voice-demo-m1.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/web/main.tsx`、`src/shared/protocol.ts`、`src/server/server.ts`。

## 2. `docs/superpowers/plans/2026-08-21-demo-model-thinking-controls.md`
处置：保留每次运行模型/思考契约；旧 UI 与默认回退归历史。
去向：`openspec/specs/runtime-mode-isolation/spec.md`。

**保留约定**
- 模型只允许 deepseek-v4-pro/deepseek-v4-flash；thinking 是 boolean，不接受任意 provider 参数。
- 服务端从 run-local options 构造请求；浏览器只呈现配置，不持有 provider key。
- Harness 控件不持久化；运行时禁用修改，不把设置写入环境或长期存储。

**取代内容及依据**
- “没有 UI options 时环境默认”不扩张为 Runtime 的输入合同；当前 Runtime run.start 必须显式 mode，Harness 无 options 仅有历史兼容。
- 只有 iframe 有模型/思考 UI 是当时范围，当前 Runtime Agent/JEV 同样携带已校验运行配置。

**未交付／待验**
- 勾选完成及旧全量验证记录仅为历史证据；本次读取 provider 构造代码，未调用真实模型。

证据：`docs/superpowers/plans/2026-08-21-demo-model-thinking-controls.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/shared/protocol.ts`、`src/shared/runtime-protocol.ts`、`src/server/agent.ts`、`src/server/server.ts`。

## 3. `docs/superpowers/plans/2026-08-21-m1-acceptance-closeout.md`
处置：局部采纳；明确记录 strict HTTP 声明与现存 Harness 兼容冲突。
去向：`openspec/specs/runtime-mode-isolation/spec.md`、`openspec/specs/project-foundation/spec.md`。

**保留约定**
- thinking=true/false 精确映射 enabled/disabled。
- 移动 scripted 验收复用 AgentCore→iframe→host 工具链，检查两条明细、同 document 和未提交，不使用移动专用执行器。
- 显式选择模式、provider 不可用时在请求边界失败；历史提交由用户处理。

**取代内容及依据**
- “裸 FormSession parser 已删除、所有 HTTP run 严格 wrapped”与当前 server.ts:687–698 不一致；当前存在无 options 的 M1 默认脚本兼容，正式 Runtime 仍严格。
- 固定测试数量和手动服务占端口前提不能复述为当前验证；README 已改为动态端口与最近输出。

**未交付／待验**
- 保留实现出入，不在本迁移删除兼容代码或伪称修复。
- 真实模型及真实 App/H5 结果仍须独立证据。

证据：`docs/superpowers/plans/2026-08-21-m1-acceptance-closeout.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/server/server.ts`、`src/server/agent.ts`、`tests/agent.test.ts`。

## 4. `docs/superpowers/plans/2026-08-21-runtime-mode-switch.md`
处置：保留模式隔离目标；按当前三模式及 Gate 约定扩展。
去向：`openspec/specs/runtime-mode-isolation/spec.md`。

**保留约定**
- 用户每次运行选择模式，scripted 不因模型选项变成 Agent；Agent 不可用明确失败，不自动脚本兜底。
- GET /health 只公开配置可用状态，不暴露凭据与 endpoint。
- Harness 控件值在页面存活期间保留，刷新重置；默认 E2E 不调用 provider。

**取代内容及依据**
- 只有 scripted/agent 的 enum 由当前 scripted/agent/jev 扩展；JEV 不加入旧 Harness UI。
- AgentCoreOptions.mode 测试 fallback 和旧 runContext 可选 options 不作为 Runtime 标准。
- Gate 与执行模式分离，当前 gateEnabled 可用于三种模式；scripted 无模型调用承诺仅针对 Gate 关闭的确定性路径。

**未交付／待验**
- 真实 provider 可用与真实运行效果不由 health 声明证明。
- JEV 恢复已知缺陷不得通过复用 Agent 模式或旧测试预期消解。 补充裁决：9月28日恢复计划已报告机制修复及974/145自动回归；TCO的未实施措辞有漂移，仍开放的是完整真实任务与业务推广验收，不能把历史反例直接称为现存未修。

证据：`docs/superpowers/plans/2026-08-21-runtime-mode-switch.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/shared/protocol.ts`、`src/shared/runtime-protocol.ts`、`src/server/server.ts`、`src/server/agent.ts`、`tests/runtime-protocol.test.ts`、`docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md`。

## 5. `docs/superpowers/plans/2026-08-24-m2a-closeout-m2b-handoff.md`
处置：历史交接记录；保留退出与不覆盖边界。
去向：`openspec/specs/project-foundation/spec.md`、`openspec/roadmap.md`。

**保留约定**
- 默认 / 纯宿主、/harness 历史桥；静态和动态注入共用同一 IIFE。
- 扩展同一 Shadow DOM root，不新增宿主业务映射；Generic 用户修改不得臆造 fieldCode。
- 接管使旧句柄失效；Generic observe-only 恢复不得自动重放旧写入。

**取代内容及依据**
- 交接中 M2b 未开始/未勾选并非当前未交付；背景与计划自己均注明已实施基础能力。
- session.patch 与 canonical FormSession SessionCoordinator 被当前 Runtime 状态/页面事实协议替代。
- “模型调试只属于 Harness”不再描述当前 Runtime 的 Agent/JEV 输入。

**未交付／待验**
- M3 真字段语义及安全局部续填仍未交付；自动回归不证明真实业务。
- 生产 token 用户/页面/有效期校验需正式接入，环境 token 比较不是完成证明。

证据：`docs/superpowers/plans/2026-08-24-m2a-closeout-m2b-handoff.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/web/main.tsx`、`src/shared/runtime-protocol.ts`、`src/web/sdk-runtime/iife-entry.ts`。

## 6. `docs/superpowers/plans/2026-08-24-m2a-zero-intrusion-runtime.md`
处置：保留零侵入架构；用当前协议裁决历史伪代码。
去向：`openspec/specs/project-foundation/spec.md`、`openspec/specs/runtime-mode-isolation/spec.md`、`openspec/roadmap.md`。

**保留约定**
- 同页 IIFE、受认证 WebSocket、Active page、类型校验、工具关联与串行下发。
- SDK 仅用户启动才连接，destroy 清理 SDK 资源不触碰宿主表单；/harness 与正式路径隔离。
- 初始化和静态/动态注入必须复用同一 Runtime，SDK 不轮询会话。

**取代内容及依据**
- session.assigned 传完整 FormSession、预种 fixture 及禁止任何用户脚本入口已被 taskInput/runRef 与服务端 Demo compiler 替代。
- 二次“接收并执行”按钮被用户启动后 SDK 自动 task.accepted 取代。
- demo-bootstrap-token 常量不是当前生产鉴权；platformAdapter 完全忽略也与当前 loadPageAdapter 不符。
- SDK 风险词阻断服从本轮职责裁决，不作为当前业务安全策略。

**未交付／待验**
- 原 Task 6 手工 Agent 操作与该阶段未提供模型 UI 矛盾；完成记录明确真实模型不是 M2a 出口，未据此声称通过。
- 真实生产 token、权限、跨路由/断线恢复与 M3 Adapter 未由 M2a 自动回归覆盖。

证据：`docs/superpowers/plans/2026-08-24-m2a-zero-intrusion-runtime.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/shared/runtime-protocol.ts`、`src/server/server.ts`、`src/web/sdk-runtime/iife-entry.ts`、`src/web/sdk-runtime/PageAdapter.ts`。

## 7. `docs/superpowers/plans/2026-08-24-m2b-collaboration-interaction.md`
处置：保留用户协作语义；不迁入被否决业务补丁及 demo cheats。
去向：`openspec/specs/project-foundation/spec.md`、`openspec/roadmap.md`。

**保留约定**
- 唯一 Shadow DOM root、可验证活动、简单候选至多四个、复杂候选回原生组件。
- SDK 仅上报用户事实；动作窗口外修改使旧 handle 失效，接管后的旧工具请求不得覆盖用户值。
- Generic 恢复重新观察后保持 waiting_user；迟到结果不能关联新 observe 或污染新 run。
- 禁止原始思维链、未经校准百分比；真实模型手工验收不在该次证据。

**取代内容及依据**
- session.patch、set-field 与 FormSession Coordinator 方案已由文件自身协议出入声明及当前 runtime-protocol 替代。
- URL 选择 candidate scenario/预置 fixture 不再是普通 Runtime 能力，不能迁为契约。
- 20 条历史上限、固定右侧/底部布局及二次接收 UI 被工作台与锚定问题增量改变，不回迁旧布局。

**未交付／待验**
- 137/17 等旧测试计数不作为当前结果；不从完成勾选推断真实业务通过。
- 无障碍、移动端视觉、真实页面字段绑定及平台恢复仍按 roadmap 补证。

证据：`docs/superpowers/plans/2026-08-24-m2b-collaboration-interaction.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/shared/runtime-protocol.ts`、`src/web/sdk-runtime/iife-entry.ts`。

## 8. `docs/superpowers/specs/2026-08-12-ai-gui-voice-product-direction-design.md`
处置：产品方向及商业假设保全；未来能力移入 roadmap。
去向：`openspec/specs/project-foundation/spec.md`、`openspec/roadmap.md`。

**保留约定**
- AI+GUI+Voice 减少人工录入查找返工，真实表单可见可改；高频业务和集中代填角色优先。
- 北极星是到可提交状态的总人工时间；包含确认、错误修改与返工，辅助指标和席位成本全部保留。
- 可信业务数据/MCP 与 GUI 执行分层、唯一可信才自动、缺失不猜、人工修改优先；不展示思维链或假精确百分比。
- 席位方向、2～3 客户×20～50 人、2 周人工+4 周 AI、目标与止损阈值均作为未验证假设迁至 roadmap。

**取代内容及依据**
- P0 同时具备实时语音/附件/MCP/字段来源增强不等于当前交付，语音后移 M5、独立标准表单 I1/I2 单独验证。
- 早期 2～5 简单候选被 M2 至多四个基础协议收窄；固定左右/上下布局不覆盖当前浮条/锚定层。
- 不可逆动作由用户控制的产品范围不得推导为 SDK 风险词判断；本轮智能职责归 AgentCore。

**未交付／待验**
- 10～15 单/100 明细、3～5 小时、50%/70%/60% 等数字未被本次验证；不可作对外承诺。
- 统一 AI 工作台和通用表单引擎的进入信号保留，均未声称上线；试点与正式 PRD/埋点仍待执行。

证据：`docs/superpowers/specs/2026-08-12-ai-gui-voice-product-direction-design.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`docs/superpowers/specs/2026-08-24-two-track-roadmap.md`。

## 9. `docs/superpowers/specs/2026-08-19-ai-gui-voice-independent-demo-design.md`
处置：独立 Demo 的历史架构；持续约束与里程碑重新归位。
去向：`openspec/specs/project-foundation/spec.md`、`openspec/specs/runtime-mode-isolation/spec.md`、`openspec/roadmap.md`。

**保留约定**
- 独立全栈 TS、不复制生产依赖、服务端 Agent 循环、SDK 无 LLM。
- 观察→动作→结果→重观察、opaque handle、超时/步数上限、结果不确定不盲重放。
- 同 document 两条 Modal 明细及移动 viewport 验证范围；PageController 真实布局须浏览器验证。
- 后续回迁 SDK/UI、生产 AgentCore/ADP Gateway、业务材料生成及 Deep Agents/持久化/Native Bridge 都是待决策。

**取代内容及依据**
- iframe/SSE/HTTP 与 AgentCore 必须接收 FormSession 是 M1 架构，不是正式 Runtime；当前任务输入分模式隔离。
- 固定 PageController 1.12.2、只有两工具、fieldBinding.lastWriter 回写 FormSession 不作为当前协议。
- M2a 协作/M2b 语音/M4 条件 Adapter 改为双路线 M2a Runtime/M2b 协作/M3 Adapter/M4 可用化/M5 语音。
- 提交词拦截 SDK 归属被本轮约定取代。

**未交付／待验**
- 真实页面 Generic Spike 和 Adapter uplift 仍需 M3 证据；Playwright 注入不能证明生产 CSP/CORS/鉴权。
- 真实语音、MCP/业务收集、100 明细性能与生产平台非当前 Demo 完成项。

证据：`docs/superpowers/specs/2026-08-19-ai-gui-voice-independent-demo-design.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/shared/runtime-protocol.ts`、`src/web/main.tsx`、`src/server/server.ts`。

## 10. `docs/superpowers/specs/2026-08-19-platform-adapter-plugin-architecture-design.md`
处置：保留扩展职责；旧插件 API 作为 M3 候选设计。
去向：`openspec/specs/project-foundation/spec.md`、`openspec/roadmap.md`。

**保留约定**
- SDK Core 通用，平台知识独立；Generic 降级；只按真实失败添加组件能力。
- Adapter 受信任、不可由 Agent/消息供应代码，不持有业务材料/凭据、不做业务候选判断、不绕过 Core 技术边界。
- 加载/观察失败可降级，已派发或不确定动作不能再经 Generic 盲目补做。
- 不建 Registry/市场/容器/HMR/第三方沙箱；dispose、Driver、contract 包等均保留真实触发条件。

**取代内容及依据**
- manifest/apiVersion/observe/execute 无状态合同不是当前 PageAdapter API；源码为 supplement/plan 和按 Document 缓存加载。
- packages/sdk-core 与 adapter-maycur 独立发布只是设计，不据此声明生产包已交付。
- SDK Core 通过业务风险词禁止提交等被服务端智能判断约定替代；FormSession 不再普遍进入通用 AgentCore/SDK。

**未交付／待验**
- 真实 Maycur Adapter 尚未完成；PageAdapter seam 与 Demo Adapter 不能替代 M3。
- Web/H5 是否共享入口、稳定字段语义、版本/降级策略需真实 Spike；长期 hook 及发布治理按证据再收敛。

证据：`docs/superpowers/specs/2026-08-19-platform-adapter-plugin-architecture-design.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/web/sdk-runtime/iife-entry.ts`、`src/web/sdk-runtime/PageAdapter.ts`。

## 11. `docs/superpowers/specs/2026-08-21-m1-acceptance-closeout-design.md`
处置：局部采纳；区分设计意图、历史验收与现存兼容代码。
去向：`openspec/specs/runtime-mode-isolation/spec.md`、`openspec/specs/project-foundation/spec.md`。

**保留约定**
- 显式 thinking 精确映射 provider enabled/disabled；脚本动作不依赖模型。
- Mobile E2E 通过同一工具桥、保存两条明细并停在 ready_for_submit，不声称真实模型驱动或 WebView。
- 默认真实模型 E2E opt-in，schema/配置不可用应在信任边界拒绝。

**取代内容及依据**
- 标题 goal 写 Agent-driven mobile，但实际验证是 scripted，迁移按测试方法记录，不推成真实模型验收。
- “HTTP 只接受 wrapped 请求”被当前 server.ts 的裸 FormSession 兼容分支反证；只把严格 run.start 写入正式 Runtime 规范。

**未交付／待验**
- 当前 HTTP 兼容是否后续清理需独立变更，本次保留事实。
- 不复述旧通过数量，不把未跑真实模型记为通过。

证据：`docs/superpowers/specs/2026-08-21-m1-acceptance-closeout-design.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/server/server.ts`、`src/server/agent.ts`、`tests/agent.test.ts`。

## 12. `docs/superpowers/specs/2026-08-21-runtime-mode-switch-design.md`
处置：保留本次运行隔离原则；更新三模式和独立 Gate。
去向：`openspec/specs/runtime-mode-isolation/spec.md`。

**保留约定**
- 无需重启服务切换下一 run；mode 与 model/thinking 独立，运行固定选择。
- provider 不可用明确失败，无自动降级；health 不返回凭据/端点。
- Harness 页面内配置保留、不持久化；scripted 验证不要求真实模型凭据。

**取代内容及依据**
- 严格两模式和 iframe 控件只属于 M1；Runtime 已有 JEV、自然语言输入和 Gate 独立开关。
- legacy 环境回退仅历史兼容，不能覆盖显式运行配置；SDK 不拥有模型推理。

**未交付／待验**
- agentAvailable/jevAvailable 是配置检测不是远端 smoke。
- Gate 开启的 scripted 可触发服务端判断，不套用无 Gate 的零模型证明。

证据：`docs/superpowers/specs/2026-08-21-runtime-mode-switch-design.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/shared/protocol.ts`、`src/shared/runtime-protocol.ts`、`src/server/agent.ts`、`tests/runtime-protocol.test.ts`。

## 13. `docs/superpowers/specs/2026-08-24-two-track-roadmap.md`
处置：路线基准保留；按当前职责与代码收敛。
去向：`openspec/specs/project-foundation/spec.md`、`openspec/roadmap.md`。

**保留约定**
- Embedded 与 Managed 两路共享业务语义，不共享执行机制或验收。
- M3 真实 Web/App/H5 Adapter Spike、M4 人工草稿时间至少下降 30%、I1 Connector、I2 专用表单、M5 语音全部保留未交付身份。
- I1 不依赖 M4；JEV-S0～S6 不重定义 M1～M5/I1/I2、不新设 M3 前置门槛。
- 单宿主 init、同 IIFE、用户接管/复杂候选原生 GUI、无 SDK LLM/轮询/宿主业务回调。

**取代内容及依据**
- AgentCore 是全部 FormSession 真相、上游 Main Agent 必经路径与当前通用 taskInput/runRef 分离不符。
- 任务二次接收 UI 不再需要；SDK 风险词禁止不可逆动作由本轮职责约定取代。
- “M2a 不加载 Adapter/未来首次加载”作为历史范围保留，当前已有加载 seam，真实 M3 仍未完成。

**未交付／待验**
- 真实模型和真实 Maycur UAT、M3 范围与 oracle 仍需冻结；不能让 JEV fixture 通过替代。
- 生产权限/灰度/审计、第二平台、多平台表单、附件自动上传、自动最终提交不是已承诺交付。

证据：`docs/superpowers/specs/2026-08-24-two-track-roadmap.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/web/sdk-runtime/iife-entry.ts`、`src/web/sdk-runtime/PageAdapter.ts`、`src/shared/runtime-protocol.ts`。

## 14. `docs/superpowers/specs/2026-08-24-zero-intrusion-sdk-runtime-design.md`
处置：正式同页架构来源；冲突协议和业务职责明确废止。
去向：`openspec/specs/project-foundation/spec.md`、`openspec/specs/runtime-mode-isolation/spec.md`、`openspec/roadmap.md`。

**保留约定**
- 当前页面执行 DOM、AgentCore 下发控制、宿主只加载并 init、静态/动态复用同一 IIFE。
- 用户启动后注册页面，工具绑定 Active page/会话/request；断线不能切换 M1 通道兜底。
- 临时句柄、页面事实、用户修改优先；Generic 接管恢复需重观察，不自动覆盖。
- Shadow DOM 隔离、简单候选/原生复杂选择器、可验证活动与无思维链。

**取代内容及依据**
- 完整 FormSession 快照与 SessionPatch set-field 没有保留到当前 Runtime；服务端 Demo compiler 与自然语言 taskInput 替代强制上游 FormSession。
- 二次任务接收和旧固定侧栏/底部布局被当前启动/工作台流程替代。
- SDK Safety Gateway 拦截所有不可逆词义被本轮 SDK 机械执行约定取代；Gate 在服务端且可关。
- 静态 token 示例不是生产落地，当前默认比较环境 token 不证明用户/范围/过期鉴权。

**未交付／待验**
- 旧 M2b 完成条目仍写 session.patch，不能据其状态断言当前协议。
- 真实 Adapter、生产鉴权、语音与跨文档/持久化恢复需独立里程碑证据。

证据：`docs/superpowers/specs/2026-08-24-zero-intrusion-sdk-runtime-design.md`、`README.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`、`src/shared/runtime-protocol.ts`、`src/server/server.ts`、`src/web/sdk-runtime/iife-entry.ts`。
