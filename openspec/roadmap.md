# 项目路线、未交付能力与验证门槛

本文件保全产品方向与未来交付，不是完成声明或实现任务清单。当前采纳约束见 `specs/project-foundation/spec.md` 与 `specs/runtime-mode-isolation/spec.md`；历史原文保持原路径，逐份裁决见 `migration/foundation-review.md`。本次迁移仅做文档审查与源码核对，没有执行模型、业务页面或产品验收。

## 双路线与里程碑

| 标识 | 保留范围 | 当前证据边界与下一出口 |
| --- | --- | --- |
| M1 | 独立 TypeScript 页面工具 Harness；主表加两条顺序 Modal 明细；桌面与移动 viewport；脚本/Agent 调试 | 历史自动验收完成，保留 `/harness`。iframe/SSE/HTTP 不是正式接入。移动 viewport 不是 WebView/Native Bridge。 |
| M2a | 同页 IIFE、Shadow DOM、受认证 WebSocket、页面注册及工具通道 | 历史既定自动验收完成；静态脚本与动态注入共用 Runtime。生产 token 身份/页面/有效期集成仍需交付。 |
| M2b | 可验证活动、简单候选、复杂候选原生 GUI 引导、暂停/接管/恢复 | 基础自动验收完成；当前协议不采用旧 session.patch/FormSession SDK 快照。后续工作台布局不回滚成旧侧栏。 |
| M2C/M2D 与 M2 后稳定化 | PageController/Generic DOM、fallback/handoff、workspace/context、observability、structured Agent、来源路由、启动超时、锚定问题、加载等待 | 已纳入既有自动回归；真实长任务、弱网首启、移动端视觉/无障碍及真实业务证据并未因此补齐。 |
| M3 | 真实 Maycur Web 与 App/H5 Adapter Spike：动态主表、顺序 Modal 明细、全屏 Modal、稳定定位和字段语义 | **部分完成（M3-A Web `ng` 旗舰版已完成真实对照验收，见 [`REPORT.md`](../docs/validation/2026-12-maycur-web-adapter-spike/REPORT.md)；M3-B App/H5 与 `pms`/`aiaudit` 尚未交付）。** 以代表性真实 Web 和 App/H5 两套证据判断可适配性，不承诺全量单据。 |
| M4 | 将 M3 证明的路径收敛为 Maycur 费用报销可用集成：填写、保存草稿、失败接管；附件仅提示/关联 | **未完成、效率未测。** 同信息条件下，达到草稿保存的总人工时间至少下降 30%，计入确认、接管、修改和返工。草稿保存与最终提交分开验收。 |
| I1 | 独立标准表单路线的 Platform Connector Spike；读取定义、候选、创建草稿；初版可适配 MCP，后续可替换开放接口 | **未实现。** 不做标准表单 UI；M3 字段/子表单事实可约束契约，I1 不依赖 M4 完成。 |
| I2 | Maycur 专用标准表单，展示填写主体、离散可信状态、来源与依据；用户确认后经 Connector 创建草稿 | **未实现。** 与 M4 验证不同交互路径；I2 证明价值后再讨论多平台通用渲染。 |
| M5 | 实时 ASR 作为文字、候选确认、修改的输入方式；Final Transcript 入任务，Partial 仅展示 | **未实现。** M4 效率与可用性通过后排期；语音失败可回到文字，不取得额外页面/业务权限。 |

依赖：Embedded 为 M1 → M2a → M2b → 通用稳定化 → M3 → M4 → M5；Managed 为 I1 → I2，可受 M3 事实约束并与 M4 分别验证。旧 8 月 19 日“M2a 协作/M2b 语音/M4 仅条件 Adapter”编号保留为历史，不用于当前排期。

来源：`docs/superpowers/specs/2026-08-24-two-track-roadmap.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`CONTEXT.md`、`testing/TCO.md`。

## JEV 专项与项目路线的关系

**2026-10-20 普通 Agent 优化 change：** 依据真实长任务 trace，当前 active 变更为 [`agent-long-task-efficiency`](changes/archive/2026-12-07-agent-long-task-efficiency/proposal.md)。它只研究 AgentCore 的有界模型输入投影与长历史表示，保持普通 Agent ReAct、SDK 机械观察/执行/读回、JEV/Gate 暂挂状态和 M3/M4 验收门槛不变。采用必须同时有 provider 实际 token、完整任务正确率、每正确任务耗时、对象/字段归属和保存结果证据；未达门槛保留 baseline，不以 OpenSpec 结构通过代替产品验收。基线证据见 [`trace-analysis.md`](../docs/validation/2026-10-20-agent-long-task-efficiency/trace-analysis.md)。

**2026-10-21 实施状态：** 已接入默认关闭的 candidate variant、投影观测、宿主 history digest、用户修改保留及页面 revision/结构变化时的完整 action-space 回退；确定性回归只证明机制边界。真实 provider 的 baseline/candidate 交错任务集、独立对象/字段/保存 oracle、费用和真实 Maycur Web/App/H5 仍未完成；因此运行默认继续使用 baseline，JEV/Gate 仍保持暂挂，不据此调整 M3/M4。

保留 N-001、JEV-S0～S6、JEV-R0～R6 及 TCON-JEV-01～12、TCON-RAK-01～08、TCON-GATE-01～09 等原编号；它们不是新的 M 编号，也不构成“JEV 全部推广成功才可进入 M3”的门槛。普通 Agent 保留 ReAct，PLAN/Dispatch 仅用于 JEV，Gate 为三模式可选的独立服务端能力。

`testing/TCO.md` 已记录 S0～S5 机制/自动回归和 S6 合成浏览器配对证据，但 JEV 自治填单推广仍为 **No-Go**；`CURRENT-BASELINE-2026-09.md` 中 9 月 22 日“尚未实现”的整段提示不能抹去后续分层证据。9 月 28 日曾复现回答误触发重规划、PLAN 错误穿透 ReAct、无进展 patch 被接受及低置信直接 failed；随后恢复计划的执行状态明确记录机制修复已经落地，974 项单元/集成通过（5 跳过）、145 项浏览器回归通过（4 跳过）及构建通过。这是历史执行报告的回归证据，不能把上述缺陷无条件称为当前未修。真实模型完整任务验收仍未通过：candidate8 五字段复测 5/6，新增对象和菜单仍受阻，原定八类完整矩阵未全部建成/通过，业务 R6 未执行。TCON-JEV-04/05/08 的任务级关闭与 JEV-R1/R3/R4/R5/R6 后续出口继续在 [已暂挂恢复任务](changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md) 跟踪。

**2026-10-14 方向裁决：** JEV 无法生成内容、维护长任务状态或在候选缺失时自救，不再继续作为完整填单自治执行器优化主线；`jev` 保留实验路径。普通 Agent ReAct 回到通用主路径。Gate 只做已提出动作的重复/风险/授权判断，不规划、不生成内容、不选择控件；SDK 保持机械观察与执行。后续 JEV 投入仅限真实 trace 证明价值后的封闭候选排序与局部结果核验。

**2026-10-20 研发优先级调整：** 先以普通 Agent ReAct 为对象定位填单速率瓶颈、验证提速方向；具体工作由 [agent-long-task-efficiency](changes/archive/2026-12-07-agent-long-task-efficiency/proposal.md) 跟踪。四个暂挂 JEV/Gate change 已移入[归档索引](changes/archive/README.md)，原复选框、失败样本和历史验收证据保持原样，未完成项没有被关闭，delta spec 没有同步到主规格。归档只改变研发跟踪位置，不更改运行时 Agent/JEV 模式、Gate 开关或服务状态。`recover-agent-hidden-target` 当时不在该批归档范围内，后于 2026-10-21 单独归档；其用户真实大表单复验仍保持开放。

后续出口须分开：机制修复、本地完整任务验收、真实业务推广。保留 9 月 24 日多方案与 9 月 28 日参数业务价值方案的实验身份，不把“设计完成”改写成执行通过。真实费用、当前版本 provider/trace、真实 Maycur、Web/App/H5 和配对收益仍需各自补证；本文件不重新认证既有统计数字。

来源：`testing/TCO.md`、`docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md` 的“执行状态/当前证据与出口”；专项逐份语义见 `migration/jev-autonomy-review.json` 及 JEV 组其余报告。

## M3 平台适配待验证设计

三类扩展须分开：Page Adapter 在浏览器补页面事实/组件动作；Task Compiler 在服务端把脚本业务材料变为页面意图；Platform Connector 对接标准表单读取与草稿写入。不能为了共用名称让 Adapter 持有 FormSession、替用户选业务候选或直接调用创单接口。

当前 `src/web/sdk-runtime/iife-entry.ts` 和 `PageAdapter.ts` 已提供 `platformAdapter.load` 与 `supplement/plan`；这与 README/CONTEXT 的“参数仅占位、不加载”不一致。迁移保留该实现事实，不据此宣布 M3 完成。8 月 19 日的插件合同仍是待验证设计：

- 同仓独立构建发布、受信静态来源、单实例至多一个 Adapter、首次观察前按需加载；Agent/消息不得供应代码或 URL。
- manifest/API 整数版本及无状态 observe/可选 execute、按 document 禁用、handled 与不确定结果不重复派发，需结合当前 supplement/plan 合同重新裁决，不能直接照搬成已实现 API。
- 不引入市场、Registry、依赖容器、热更新或第三方沙箱；长期资源真实出现再考虑 dispose，组件反复成为失败源再增 Driver，第二仓库/团队再拆 contract package。
- 真实 Spike 比较 Generic 基线与 Adapter 增益，保留陌生页面降级。Web 与 H5 共享入口需要证明，不能用 Demo fixture 推断。
- 早期持久化 Playwright 认证上下文注入只证明 DOM/组件兼容；CSP、CORS、生产注入/鉴权与真实 App 容器仍单独验收。

来源：`docs/superpowers/specs/2026-08-19-platform-adapter-plugin-architecture-design.md`、`docs/superpowers/specs/2026-08-19-ai-gui-voice-independent-demo-design.md`、双路线 Roadmap。

## 产品旅程与尚未交付的体验

保留产品定义：高频业务人员通过文字、附件或语音表达需求，AI 利用可信业务上下文选择正确单据，减少查找、复制、录入和返工；用户始终看到同一份真实表单并可修改、接管。当前 Demo 不等于已经交付全部旅程。

1. **任务与数据入口：** 后续连接 Main Agent 的业务澄清、MCP 发票/消费记录/历史单据/项目数据，以及附件和实时语音。Main Agent 可生成业务材料，但不能成为 SDK DOM 执行桥；普通 Agent/JEV 当前自然语言入口不得被改回强制 FormSession。
2. **单据选择：** 唯一可信时自动打开，歧义时提供候选，复杂差异交由用户结合真实业务上下文判断。综合意图、附件、MCP、历史与权限，不只使用模型自报概率。
3. **填写与更正：** 可信来源、唯一候选/明确规则、可逆字段和匹配页面状态支撑自动填写；缺失不猜测，冲突询问，用户修改不擅自覆盖。平台联动、错误和稳定字段语义由真实适配验证。
4. **协作呈现：** 简单候选快捷确认、复杂候选回原生选择器；早期 2～5 候选改为 M2 不超过 4 个的基础协议边界。当前工作台与锚定问题层不回退到早期固定“Web 右侧/H5 底部”布局。来源、AI/用户填写主体、离散可信状态和可验证依据的完整字段增强，按 I2/M3 能力分别验证；不展示原始思维链和未校准百分比。
5. **终点与授权：** 首期填单验收停在可提交/草稿状态、保留用户可见控制；自动最终提交不是已承诺交付。不能把这个产品范围变成 SDK 对提交/审批/付款/发送/删除的风险词黑名单；是否动作和必要授权由 AgentCore 判断，SDK 仅执行技术职责。

独立 AI 工作台后置：统一入口多任务、跨系统查找复制、客户接受受控页面接入且使用价值可独立成立时再验证。独立表单引擎只有在目标页面不可用、稳定完整创建/校验 API、可同步 schema、用户不需二次检查、多个客户可摊薄成本时再扩展；当前 I1/I2 只是 Maycur 有界验证，不承诺通用低代码平台。

来源：`docs/superpowers/specs/2026-08-12-ai-gui-voice-product-direction-design.md`，并按双路线 Roadmap 与本轮职责约定收敛。

## 商业和试点假设

保留 AI 协作席位的商业方向，优先销售、交付、售前、差旅/项目人员及财务、行政、秘书等集中代填角色；业务/财务验收效率与准确率，IT/数字化/自动化负责人关注复制成本、权限、审计与 ROI。这些是方向与待验证假设，不是已发生销售或产品结果。

- 北极星：单据到“可提交状态”的总人工时间；M4 单独测到“保存草稿”的人工时间，两个终点不可混算。
- 辅助指标：自动填写后未被修改比例、每单确认次数、一次提交通过率、每条明细时间、修改/撤销/暂停/接管比例、高频用户留存，以及每席位模型、语音、运维和支持成本。
- 初始估计：高频用户每月 10～15 单、约 100 条明细，约 3～5 小时；降低 50% 可能节省 1.5～2.5 小时。未经测量，不能对外承诺或直接定价。
- 价值公式：节省小时 × 企业认可小时价值 + 减少退单返工价值 − AI 服务成本 − 部署/适配/支持成本。
- 试点设想：2～3 家客户、每家 20～50 名高频用户；2 周人工基线再 4 周 AI 协作；访谈业务和 IT，核实采购意愿与席位价格区间。**未执行。**
- 试点目标（未证明）：人工时间至少下降 50%、自动字段免改达到 70%、每单主动确认不超过 2 次、一次通过率不低于人工基线、4 周留存达到 60%。这些不是 M3/M4 的替代验收线。
- 止损信号：时间下降不足 30%、每单仍确认超过 3 次、自动字段修改超过 40%、大量主动关闭 AI、适配/支持成本随客户近似线性增长、服务成本吞噬可接受价格。出现时停止扩张并重新判断路径。

来源：`docs/superpowers/specs/2026-08-12-ai-gui-voice-product-direction-design.md` 第 3、4、10、12、13 节。

## 横向缺口与非目标

| 领域 | 当前限制 | 触发后续交付的依据 |
| --- | --- | --- |
| 真实业务验证 | Demo/受控模型/合成基准不等于真实 Maycur；法人、新建菜单、同日日期、同名对象、异步级联、补值与中途修改待复测 | 真实 Web 与 App/H5 分开取证，记录失败分母、对象结果与用户返工 |
| 上下文 | journal/checkpoint 为进程内；JSON 估算非 tokenizer；withinBudget 强制门禁待收敛 | 真实长任务曲线与 R-PROJ-01/TCON-PROJ-01 |
| 生产接入 | 默认环境 token 比较不验证用户/页面范围/有效期；生产权限、租户、审计、灰度和持久化断线恢复未交付 | 通过 validateBootstrapToken 等正式鉴权接入，并单独验收；Demo 免鉴权/任意 origin 不能当生产方案 |
| 界面质量 | 基础自动回归不证明弱网、200% 缩放、屏幕阅读器、移动可操作性和完整探索覆盖 | 真实浏览器与人工 UAT；TCON-UI-01/02/03、TCON-RUN-01 |
| 数据与凭据 | Debug 可包含真实页面信息，token query/模型材料需正确脱敏 | R-PRIV-01 与 R-DIAG-01；不得把历史日志默认当生产遥测 |
| 未承诺功能 | 附件自动上传、自动最终提交、任意桌面应用、多平台通用渲染、第二平台、插件市场、SDK LLM/轮询会话 | 真实业务需要与对应路线证据，而非提前搭建 |
| 回迁与组织 | SDK/UI 回迁既有系统、生产 AgentCore、ADP Gateway、正式业务材料生成、Deep Agents/持久化/Native Bridge | 独立 Demo 成果及真实失败说明必要性后再决策，不复制生产系统作为当前依赖 |

本文件不将文档冲突当作已修复代码，也不把既有测试标题、checkbox、旧测试数量或“完成”段落独立作为完成证据。
