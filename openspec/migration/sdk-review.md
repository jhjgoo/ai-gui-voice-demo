# SDK 历史文档逐份审阅与迁移

日期：2026-09-28。SDK 主读集合 22/22 份均全文读取，长文分段；背景全文读取 README、CONTEXT、testing/TCO、当前基线及 2026-08-28 P0 报告。旧文件全部保留，未归档为伪造的已完成 change。

本次是文档迁移：未运行产品测试、模型调用、benchmark、服务启动/重启，也未修改产品源码或旧文档。原计划勾选、待审阅标题及旧测试数量均不作为当前完成结论。

优先级为本次用户边界 → 当前明确契约/可核对代码 → 版本化验证事实 → 历史设计。保留 M2C/M2D、P0、TCON-DOM-01、TCON-LOAD-01、TCON-ACT-01、TCON-GATE-01～09；不重新编号。

关键冲突：SDK 不承担业务词风险或语义防重；V2 注册业务输入由 V3 run.start/runRef 替代；ExpectedEffect 是技术证据而非失败判定；默认 fixture 现为 baseline/off；受信 platformAdapter.load 缝实际已实现，README/CONTEXT 的“仅类型兼容”不再准确。

代码发现先使用 codebase-memory graph；定向 search 返回不足后读取精确文件。PageRuntime.observe/executeCore 由图谱读取，相关路径 coverage 为 metadata_match/no_recorded_issue（仅 best-effort，非完整性证明）。

已保留技术缺口：PageRuntime.executeCore 的 catch 仍会以 unsupported/not-sent 表达异常，派发后异常是否可靠区分未知需后续验证；不能把文档目标写成已修复结果。

## 1. docs/superpowers/plans/2026-08-25-demo-runtime-entry.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1–2：免 Token 仅由服务端显式 DEMO_RUNTIME_AUTH 控制，SDK 无 Token 时不追加 query。 Task 3–4：/runtime 动态加载与书签相同 IIFE；/ 为纯宿主、/harness 为 M1；加载失败与 pagehide 清理保留。

**废止/替代：** Task 3 示例第二次“接收并执行”由 2026-08-25-task-input-runtime-panel-design 的同次开始自动接受取代。 “Demo 始终只允许配置 Origin”已被 2026-08-26-local-bookmark-any-origin 的双开关例外补充；不能单开任意 Origin。

**去向：** `openspec/specs/sdk-bootstrap/spec.md`

**缺口：** 生产 Token 的用户、页面和有效期仍需外部 validateBootstrapToken 集成。

**依据：** 全文 284 行；README 本地接入；src/server/server.ts 的 Demo 双开关与 Token 握手边界；本次未执行历史验收命令。

## 2. docs/superpowers/plans/2026-08-25-floating-bookmark-runtime.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 2：同一 Shadow DOM 的 launcher，开始后设置固定，收起保留运行和状态。 Task 1/3：SDK 收集用户设置，模型只在 AgentCore；书签和 /runtime 复用构建 IIFE，不持久化模型设置。

**废止/替代：** Task 1 的 V2 page.register.execution 与固定三字段设置由 M2C V3 register/run.start 和模式互斥输入取代。 taskForScenario Fixture seed、Agent 完整填写固定 Fixture 不再有效，见 remove-demo-cheats；历史 150/21 测试数字不能作为当前结果。 旧终态立即解锁、第二次接收按钮由 task-input 与后续 workspace UI 契约取代。

**去向：** `openspec/specs/sdk-bootstrap/spec.md`、`openspec/specs/runtime-mode-isolation/spec.md`、`openspec/specs/collaboration-interface/spec.md`

**缺口：** Web/H5 视觉与可访问性深测不由该旧自动测试数量证明。

**依据：** 全文 228 行；CONTEXT RuntimeExecutionOptions；README 当前启动与结果态；tests 数量未重跑。

## 3. docs/superpowers/plans/2026-08-25-m2c-page-controller-recovery.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1/4：Runtime V3 只传页面事实与 runRef，FormSession 服务端解析；Task 2：原生 choices、状态、opaque handle、新观察。 Task 3：恢复属于 AgentCore，Scripted 重定位不修改原任务值。

**废止/替代：** Task 2 提交/delete 文案由 SDK 一律 blocked 的业务规则被当前独立 Gate + SDK 显式授权/浏览器约束取代。 固定动作签名集合、同 target 两次失败是历史恢复策略，不覆盖 N-001/JEV-R 当前分类恢复。 旧五态结果由当前 dispatch/effect/unsupported/authorization_required 扩展；不把未勾选步骤当未实现。

**去向：** `openspec/specs/page-observation-execution/spec.md`、`openspec/specs/runtime-mode-isolation/spec.md`、`openspec/specs/sdk-bootstrap/spec.md`

**缺口：** 真实陌生页面恢复与 App/H5 尚未因此获得验收证据。

**依据：** 全文 247 行，含开头 M2D 与 remove-demo-cheats 承接说明；src/shared/page-protocol.ts；PageRuntime.executeCore；testing/TCO.md。

## 4. docs/superpowers/plans/2026-08-26-agent-action-reason.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1：操作前展示基于任务和当前观察的简短可验证理由；沿用 activity.append，避免展示隐藏思维链。

**废止/替代：** 旧 execute_page_action 必填 reason 1–80 字 schema 是当时低层工具合同；当前 structured AgentDecision 的决策/活动合同由 collaboration-interface 承接，不恢复旧工具接口。

**去向：** `openspec/specs/collaboration-interface/spec.md`

**缺口：** Step 5 明确待用户页面手验；不将其余勾选当作该手验已完成。

**依据：** 全文 70 行；README 正式 Server 默认 structured AgentDecision；源文 Task 1 Step 5。

## 5. docs/superpowers/plans/2026-08-26-dev-watch-launcher.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1：一个前台 npm run dev 管理服务，原生 node --watch，退出和子进程异常清理。

**废止/替代：** 旧仅 server/web 两进程、无 PID/端口管理已由 2026-08-28-ant-design-travel-demo-stabilization 与 scripts/dev.mjs 的 IIFE watch、进程组、受限回收取代。 dev:server 内置免鉴权已分成正常 dev:server 和显式 dev:server:demo；不是所有服务默认免 Token。

**去向：** `openspec/specs/sdk-bootstrap/spec.md`

**缺口：** 本次不启动服务，不证明端口当前可用；Windows 回收行为与 POSIX 不同，不能由静态配置断言全平台生命周期通过。

**依据：** 全文 45 行；package.json scripts；scripts/dev.mjs 全文，包含 waitForFileUpdate、recoverProjectPorts 与进程组清理。

## 6. docs/superpowers/plans/2026-08-26-local-bookmark-any-origin.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1–2：只有 DEMO_RUNTIME_AUTH=disabled 且 DEMO_ALLOW_ANY_ORIGIN=1 同时成立才允许任意 Origin 和 CORS *。 服务端 HTTP/WebSocket 边界决定例外，SDK 不知晓环境变量。

**废止/替代：** Task 2 Step 4“省略任一开关保留 Origin 和 Token”措辞过宽：只省略 any-origin 仍允许免 Token，但 Origin 受限；按独立两开关逻辑修正。 Task 3 重启 Demo 是当时执行步骤，不是迁移操作或当前服务状态。

**去向：** `openspec/specs/sdk-bootstrap/spec.md`

**缺口：** 任意来源例外只用于本机 Demo，生产身份集成仍待交付。

**依据：** 全文 109 行；src/server/server.ts:21–26、46、762–764；README 双开关说明。

## 7. docs/superpowers/plans/2026-08-26-m2d-page-controller-parity.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1–3：动态 availableActions、结构关系、开放 Shadow DOM、focus 与目标容器滚动、原子动作技术回读。 Task 5：传输复用同一 PageAction schema，SDK 构建无业务模型。

**废止/替代：** Task 1/3 的 surface ExpectedEffect 与 EFFECT_NOT_OBSERVED rejected 被 2026-08-27 动作结果确认计划及当前 schema 删除。 旧同逻辑签名一次/同目标两次门禁不得取代当前服务端语义 Gate。 旧 active modal 一律排背景由后续 surface 可达性证据取代；旧五动作由有限 pressKey 扩展。

**去向：** `openspec/specs/page-observation-execution/spec.md`

**缺口：** 真实 Portal 动画和页面样本需分层验证；历史勾选不是当前通过证据。

**依据：** 全文 257 行；M2D 设计后改为 not-observed 成功；src/shared/page-protocol.ts；PageRuntime.executeCore。

## 8. docs/superpowers/plans/2026-08-26-remove-demo-cheats.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1–3：AgentCore RuntimeSession 不持业务表单；脚本 parser/compiler 限服务端 Demo；Agent 只接 taskInput。 Task 3–4：移除 runtime-scenario 候选/接管 seed；M1 Harness 隔离；IIFE 无 Demo 业务答案。 Task 5：Scripted 与 Agent 共用页面执行主干；接管后重新观察，不伪造 session.patch。

**废止/替代：** 开头保留“预填 Demo 任务”仅属于显式宿主 fixture，不能成为通用 SDK 默认答案。 验收矩阵“SDK Safety Gateway 按提交业务语义拦截”由独立 Gate 与显式授权机械校验取代。 计划内多处 git commit 是历史实施步骤，本迁移不执行。

**去向：** `openspec/specs/page-observation-execution/spec.md`、`openspec/specs/runtime-mode-isolation/spec.md`、`openspec/specs/adversarial-demo-validation/spec.md`、`openspec/specs/sdk-bootstrap/spec.md`

**缺口：** 构建字符串检查只是边界保护，不能单独证明没有隐式作弊；需独立 oracle 与真实业务 UAT。

**依据：** 全文 407 行；README/CONTEXT 运行边界；testing/TCO.md SDK 去业务化与真实 Maycur 待测。

## 9. docs/superpowers/plans/2026-08-26-runtime-debug-logging.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1–3：silent/error/debug，Console 本地输出，初始化失败、协议阶段、目标定位/命中和结果证据；Token 和完整 query 不记录。 Task 4：诊断可包含真实 DOM，必须显式开启且不作为生产遥测。

**废止/替代：** Task 2 所称 unsafe-control 的业务阻断不再是 SDK 判断职责；日志只记录实际技术约束或上层明确授权事实。 Task 4 重建/重启是历史操作，本次不重启，也不以勾选证明运行已正常。

**去向：** `openspec/specs/sdk-bootstrap/spec.md`、`openspec/specs/page-observation-execution/spec.md`

**缺口：** 错误级日志仍可能带页面证据，真实页面共享 Console 内容前需按实际内容处理；本规格不建立上传/存储渠道。

**依据：** 全文 143 行；README Debug 书签；PageRuntime.executeCore 的 debug 分段 timing；iife-entry 创建单 logger。

## 10. docs/superpowers/plans/2026-08-27-page-agent-inspired-action-outcome-verification.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** 第 1–2 节/Task 1–3：动作派发与任务达成分离；删除 surface effect；succeeded+not-observed 携新观察，不自动重放。 Task 4：只在 debug 记录 dispatch/observe/effect 总耗时；后续 settle 分段也可诊断。

**废止/替代：** 旧 VALUE_NOT_APPLIED 一律 rejected 不足以表达派发后的失败；现 schema rejected 只允许 not-sent，已 sent 路径保留 effect 证据。 当时“不加 MutationObserver/等待”是该修复局部范围，不禁止后来有界 settle/loading；不得变成永久否定动态页稳定机制。

**去向：** `openspec/specs/page-observation-execution/spec.md`、`openspec/specs/sdk-bootstrap/spec.md`、`openspec/specs/collaboration-interface/spec.md`

**缺口：** 当前 executeCore catch 将异常包装 unsupported/not-sent，派发后异常的真实不确定性表达须单列技术债，文档不虚构修复。

**依据：** 全文 356 行；src/shared/page-protocol.ts 的结果 union；PageRuntime.executeCore 第 541–646 行静态核对。

## 11. docs/superpowers/plans/2026-08-28-adversarial-demo-runtime.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1–3：baseline/adversarial 显式配置，真实 controlled/Portal/虚拟列表/Modal 状态由独立 acceptance oracle 核对。 Task 4–5：服务端 PageIntent 与受信 Demo Adapter 分工；Adapter 不读取答案、不直写 React state、不进 IIFE。

**废止/替代：** 默认 adversarial/off、手写控件且不加组件库被 Ant Design 稳定化设计和 readFixtureOptions 当前 baseline/off 取代。 “全部配置共享相同简单 state”被复杂差旅状态扩展；必须用冻结可比较任务，不假设所有复杂场景同一 oracle。 旧 commit 和子代理文件所有权是历史实施安排，不是现阶段运行合同。

**去向：** `openspec/specs/adversarial-demo-validation/spec.md`、`openspec/specs/page-observation-execution/spec.md`

**缺口：** Demo Adapter 通过不代表 M3 Maycur Adapter；真实模型和真实组件 UAT 独立。

**依据：** 全文 227 行；2026-08-28 Ant Design 设计；src/web/fixture-options.ts；docs/validation/2026-08-28-p0-dom-benchmark.md。

## 12. docs/superpowers/plans/2026-08-28-ant-design-travel-demo-stabilization.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1：server/IIFE watch/web 一起管理并清理本项目进程，拒绝强杀外部端口占用者。 Task 2–5：两入口一致 baseline/off；真实 Ant Design 差旅组件及宿主业务校验；TravelExpenseSession 限 Demo 编译器。 Task 6：focus 工具结果协议回归、六路径无技术失败/异常断线与独立完成核对。

**废止/替代：** “待执行”的 checkbox 不反映当前代码：package/scripts 已有三进程、fixture parser 已存在，当前基线记录 TravelExpenseForm/DemoPageAdapter。 计划里的固定默认复杂任务只是 fixture；不能上升为 SDK 预设任务或产品智能。

**去向：** `openspec/specs/sdk-bootstrap/spec.md`、`openspec/specs/adversarial-demo-validation/spec.md`

**缺口：** 未重跑六矩阵；复杂差旅全规则是否当前完整通过不能由计划预期 PASS 推断。

**依据：** 全文 273 行；package.json、scripts/dev.mjs、src/web/fixture-options.ts；CURRENT-BASELINE Demo Ant Design 行；历史 P0 报告。

## 13. docs/superpowers/plans/2026-08-28-generic-dom-sdk-runtime.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1–3：逐动作 affordance、composed tree/surface、多点命中、机械派发与效果分离、有限 pressKey。 Task 4：受控 Adapter 补充/原语计划，已派发不得回 Generic 重做；Task 5：恢复智能留给 AgentCore。

**废止/替代：** 草拟 PageAdapter.id/match/patches API 与当前 supplement/plan/fresh-observation primitive 不同；迁移行为边界而非旧签名。 rejected+dispatch:sent 与当前 strict schema 不符；uncertain“只解析不产生”也不成立，PageRuntime settle revision 变化仍产生 uncertain。 旧固定恢复次数与 SDK Safety 文案分类不再指导当前 Gate/恢复设计。

**去向：** `openspec/specs/page-observation-execution/spec.md`、`openspec/specs/adversarial-demo-validation/spec.md`

**缺口：** 未知派发异常与 null observation 的当前 schema 表达仍有边界，保留缺口；不宣称全部旧目标已完。

**依据：** 全文 316 行；src/shared/page-protocol.ts、PageAdapter.ts、PageRuntime.executeCore；代码图谱 search/get_code_snippet 与覆盖 metadata_match。

## 14. docs/superpowers/plans/2026-08-28-p0-dom-benchmark.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Task 1：五指标门槛、零分母抛错、原始计数；Task 2：独立标注与负向过滤，不能改产品使 benchmark 过。 Task 3–4：六矩阵、状态与 DOM/state 双 oracle、构建隔离、deterministic/real 分栏、P50/P95/失败样本。

**废止/替代：** 勾选与“全部 exit 0 才 P0 达标”只说明当时版本，不能代替当前工作区重跑。 旧六矩阵是两规划模式×三配置；不据此宣称覆盖后来 JEV、真实业务或 App/H5。

**去向：** `openspec/specs/adversarial-demo-validation/spec.md`

**缺口：** 2026-08-28 报告 real model 未运行；当前真实模型、真实 Maycur 与费用收益仍开放。

**依据：** 全文 164 行；docs/validation/2026-08-28-p0-dom-benchmark.md 全文，指定旧 commit、30/30、30/31、17/17、0/10、6/6；testing/TCO.md。

## 15. docs/superpowers/specs/2026-08-25-demo-runtime-entry-design.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** 第 2/5 节：相同动态 IIFE、SDK Token 可选、默认宿主无 SDK、无伪 Token 签发 API。 第 6/7 节：本机显式例外与生产鉴权分开，加载错误可见。

**废止/替代：** 第 4 节常驻侧栏/二次接收已被浮动启动器及 task-input 自动接受取代。 “Demo 始终限定 Origin”由后续明确双开关 any-origin 例外补充。 “至少32字节 Token”只说明环境比较器，不证明用户/页面/有效期鉴权。

**去向：** `openspec/specs/sdk-bootstrap/spec.md`

**缺口：** 生产 Token 发放与身份集成仍非当前实现，真实 Maycur Adapter 不在本设计验收内。

**依据：** 全文 97 行；README 的生产 validator 限制；iife-entry.ts；src/server/server.ts 握手。

## 16. docs/superpowers/specs/2026-08-25-floating-bookmark-runtime-design.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** 第 2/3 节：按需 launcher，同根浮框，不改宿主业务状态，运行中收起仍执行。 第 5/6 节：用户输入模式互斥、设置内存态、SDK 无 LLM/Key/隐藏思维链。

**废止/替代：** 第 5 节允许 Agent 临时 fixture、page.register.execution/FormSession 传输由 M2C V3 与 remove-demo-cheats 明确撤销。 第二次接收、默认输入与终态自动编辑由 task-input/workspace 后续合同承接。 手写书签 8001/5175 是历史示例端口，当前默认 8000/5173 以 package/README 为据。

**去向：** `openspec/specs/sdk-bootstrap/spec.md`、`openspec/specs/runtime-mode-isolation/spec.md`、`openspec/specs/collaboration-interface/spec.md`

**缺口：** H5 抽屉属于当时后续方向，不能推断 Native/App 能力已交付。

**依据：** 全文 127 行；CONTEXT 当前 run.start/runRef；README 当前 UI 状态与端口。

## 17. docs/superpowers/specs/2026-08-25-m2c-page-controller-recovery-design.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** 第 3/4/6 节：Page-Agent 只是选择性行为基线，保留许可；同轮结构快照、原生 choices、opaque handles、V3 协议去业务化。 第 7 节：密码掩码、SDK UI 排除、用户接管使旧 handle 失效。

**废止/替代：** “仅四动作/不做复杂 DOM”由 M2D focus 和 Generic pressKey/composed/surface 扩展；M2C iframe范围自相矛盾由当前同源可读/跨域不可读边界收敛。 旧 blocked 按提交业务词分类、固定重复签名和 FormExecutionCore 持有 FormSession 的泛化描述由服务端 Demo compiler 与独立 Gate 分工取代。 复杂控件不保证仍有效，但不应误删后续通用复合控件观察能力。

**去向：** `openspec/specs/page-observation-execution/spec.md`、`openspec/specs/runtime-mode-isolation/spec.md`、`openspec/specs/sdk-bootstrap/spec.md`

**缺口：** Page-Agent 上游行为引用是历史研究材料，本次未联网复核或引入新依赖。

**依据：** 全文 294 行；含 1.1 后续修订；当前 page-protocol.ts 与 PageRuntime；testing/TCO.md 当前契约。

## 18. docs/superpowers/specs/2026-08-25-task-input-runtime-panel-design.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** 交互状态：同一次明确开始授权内自动接受 offer，取消第二次执行按钮；关闭不停止，结果态保留。 输入真实边界：Scripted 显式输入不回退 fixture，Agent taskInput 真正进入推理，未配置模型不得伪降级。 活动流只显示意图/目标/结果的可核查摘要。

**废止/替代：** 默认预填 Demo JSON/任务仅可在显式宿主 defaults，不成为通用 IIFE 固定答案。 page.register.execution 携完整 FormSession 被 V3 run.start/runRef 替代；新任务关闭通道/恢复预设的旧细节由 workspace run contract 承接。

**去向：** `openspec/specs/runtime-mode-isolation/spec.md`、`openspec/specs/collaboration-interface/spec.md`、`openspec/specs/sdk-bootstrap/spec.md`

**缺口：** 基础输入已迁移，源文明确“活动内容进一步丰富另行规划”，不当作未定义智能计划已完成。

**依据：** 全文 91 行；README/CONTEXT 当前 RuntimeExecutionOptions；iife-entry defaults 由 config 传入。

## 19. docs/superpowers/specs/2026-08-26-m2d-page-controller-parity-design.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** 第 4/5 节：节点 role 不等于静态权限；availableActions 来自动态证据，原子动作与 ExpectedEffect 区分。 第 6/7 节：not-observed 不自动重放，新观察评估；不接收 JS/selector，业务语义不进 SDK。

**废止/替代：** 仅五动作与完全不支持同源 iframe 的旧范围由 Generic DOM 六动作/composed 扩展。 原生 modal/aria-modal 即排背景由可达性证据替代；固定重复次数由当前服务端分类恢复/Gate 承接。 草图所有 FormSession 由 Core 编译的措辞缩为独立服务端 Demo compiler，不恢复 SDK/AgentCore 业务模型。

**去向：** `openspec/specs/page-observation-execution/spec.md`

**缺口：** 文头“待审阅”不代表现实现未落地；实际覆盖以版本化证据，真实 Maycur Spike 仍开放。

**依据：** 全文 245 行；当前 PageRuntime/page-protocol 与 CURRENT-BASELINE M2D 行；2026-08-27 ExpectedEffect 后续计划。

## 20. docs/superpowers/specs/2026-08-26-runtime-debug-logging-design.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** Goal/Decision：显式 logLevel，默认静默，本地 Console 诊断不改变语义。 Scope：生命周期、协议关联、观察和目标 rect/命中/HTML 证据；不记录 Token/query、不新建存储/上传/UI。

**废止/替代：** unsafe-control blocks 只记录当前技术/明确授权结果，不延续 SDK 业务词识别职责。 “no deferred requirements”是源设计自评，不证明真实页面诊断效果或后来的服务端可观测性已验收。

**去向：** `openspec/specs/sdk-bootstrap/spec.md`、`openspec/specs/page-observation-execution/spec.md`

**缺口：** debug 含真实页面内容，不能把本地诊断无条件当成生产遥测安全摘要。

**依据：** 全文 75 行；README Debug 说明；PageRuntime.executeCore timing；iife-entry 的 createRuntimeLogger。

## 21. docs/superpowers/specs/2026-08-27-generic-dom-affordance-runtime-design.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** 第 6–9 节：composed tree、surface 可达性、逐动作三类证据、opaque handle、有限键盘与结果事实分离；closed root 不伪造。 第 13–15 节：Adapter 仅补事实/编译 Core 原语；独立 fixture oracle、六路径与 P0 五指标；Demo 不进 IIFE。 第 12 节：只记录实测延迟分布，不能把预期 75%–88% 写成实测成功率。

**废止/替代：** 第 14 默认 adversarial/off、手写同一状态场景由 Ant Design 稳定化与当前 baseline/off 取代。 “Runtime 不再生成 uncertain”与当前 executeCore 不符；旧 rejection dispatch 表格不包含派发后失败，不照搬。 第 11/13 SDK Safety Gateway 不保留业务风险/防重判断；独立 Gate 负责，机械句柄/授权校验保留。 “最多两个模块”与三方实施任务是当时组织约束，不是永久公共能力合同。

**去向：** `openspec/specs/page-observation-execution/spec.md`、`openspec/specs/adversarial-demo-validation/spec.md`、`openspec/specs/sdk-bootstrap/spec.md`

**缺口：** 真实 Maycur/中文候选与 App/H5 不由 P0 fixture 推广；当前派发后异常 schema 表达仍需技术核对。

**依据：** 全文 510 行，分 1–260/261–510 读取；src/shared/page-protocol.ts、PageAdapter.ts、PageRuntime.executeCore；历史 P0 报告。

## 22. docs/superpowers/specs/2026-08-28-ant-design-travel-demo-stabilization-design.md

**结论：** 合并有效约定，旧文件保留为历史；下列替代项不再指导新实现。

**保留：** 第 2/3 节：三进程与 IIFE watch 防版本漂移，两入口统一参数与 baseline/off 默认。 第 4–6 节：真实 Ant Design 差旅流程，业务字段/校验/金额只在宿主；脚本和 Agent 共用执行且默认不提交。 第 7 节：六路径严格协议/连接与真实状态验收，模型桩不等于真实 LLM。

**废止/替代：** 旧截图 1008 断线的版本漂移诊断为历史个案，不上升为所有 invalid runtime message 的唯一原因。 Travel 默认任务的固定城市/字段是 fixture 数据，不进入通用 Runtime 合同。 文头“待审阅”被当前代码/基线实现事实更新，但不捏造当前运行通过。

**去向：** `openspec/specs/adversarial-demo-validation/spec.md`、`openspec/specs/sdk-bootstrap/spec.md`

**缺口：** 差旅完整字段、规则与六矩阵当前通过需重跑；真实 Maycur 适配与生产金额/业务效率验收未完成。

**依据：** 全文 217 行；package.json/scripts/dev.mjs；src/web/fixture-options.ts；CURRENT-BASELINE；testing/TCO.md。

## 迁移自校反例

- 同名“新增”在新对象上再次合法执行：不因 SDK 历史签名被拒；传输幂等与业务防重不混为一谈。
- 点击后局部浮层已出现、pageMarker 未变：不得返回 EFFECT_NOT_OBSERVED 或自动再点。
- 任意 Origin 只开一项开关：不能得到宽松 Origin；免 Token 本身仍独立。
- Portal 无遮罩：不得因 aria-modal 声明就删除所有背景候选。
- Adapter 已派发一步再无法继续：不得 Generic 重做。
- Runtime ready 但第二行缺失：独立 oracle 判失败。
- 旧 P0 六路径全绿：不推导真实模型、JEV、Maycur/App/H5 或成本收益通过。
- 当前 README 说 Adapter 未加载：以受信 load 代码修正能力缝，但仍不宣称真实 Maycur Adapter 已完成。
