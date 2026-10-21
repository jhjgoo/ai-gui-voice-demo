# OpenSpec 与讨论、历史文档一致性审计

日期：2026-09-28。审计阶段：规格迁移后的语义复核，未实施修正。

**结论：架构方向没有反转，但不能认定迁移已经语义完整。发现 1 项 P1、6 项 P2，以及 1 项 P3。主要问题是把已确认的具体约束压缩成抽象要求，导致新的 Requirement/Scenario 不能阻止历史失败重新出现。**

本报告区分三件事：原文仍然存在、迁移登记声称保留、现行规格具有可执行约束。前两件成立，并不自动证明第三件成立。下文的“遗漏”主要指现行合同表达不足，并非历史文件丢失，也不直接断言运行时代码存在相同缺陷。

## 范围与证据边界

- 审计对象：13 份主规格、3 个 active change 的 proposal/design/specs/tasks，以及 OpenSpec 入口、项目背景、roadmap、迁移裁决。
- 对照依据：本对话已确认的架构边界；历史 Superpowers 设计和实施计划；README、CONTEXT、CURRENT-BASELINE、testing/TCO；按发现定向回查历史条款。
- 迁移登记包含 77 份主计划/规格、4 份背景文档；本轮不是重新逐字审阅全部 77 份原文。134 份 supporting evidence 仍为引用保留，不能称为本轮逐份语义审计通过。
- 审计基于当前未提交工作区，Git HEAD 为 `45e81e49f541c5ede9d9dece43adc36d1bb48516`；HEAD 单独不足以重建该工作区。
- 本轮只新增本报告；未修改现行规格、历史资料或产品实现。没有执行模型调用、真实页面任务或业务验收。

## 发现

### F1 · P1 · 全局验收把“未保存”无条件视为失败

**新文位置：** [acceptance-evidence](../../openspec/specs/acceptance-evidence/spec.md) 第 7、21～25 行。这是跨模式契约，但要求判定器拒绝“未保存”，并规定 controller.completed 为真但对象未保存时任务未完成，没有限定用户目标要求保存。

**历史依据：** [PLAN prompt 评测方案](../superpowers/specs/2026-09-28-jev-plan-prompt-evaluation.md) 第 28、41 行明确“只填不保存”仍使用 field_state；[Dispatch 方案](../superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md) 第 235 行要求按用户指定终点判断。新的[对象进度 delta](../../openspec/changes/jev-object-progress-evidence/specs/jev-dispatch/spec.md) 第 37～39 行本身也正确限定了“用户要求保存”。

**偏移与影响：** 原来是“要求持久化时不能把填写当保存”，迁移后被扩大成“所有任务都必须保存”。正确的只填任务可能被验收拒绝，开发者也可能为了通过测试加入用户没有要求的保存动作。

**最小修正：** 按用户目标的完成类型选择 oracle；仅在要求保存时检查持久化完成。同步检查 recovery design 中“拒绝已填未保存”的表述，避免同一歧义。

**验收反例：** 用户要求只填不保存，字段正确且未保存应通过；用户要求保存，同样页面状态应失败；不能通过擅自保存使前一任务通过。

### F2 · P2 · 写入值引用与首次字段绑定条件没有进入主合同

**新文位置：** [jev-task-material](../../openspec/specs/jev-task-material/spec.md) 第 25 行、[jev-dispatch](../../openspec/specs/jev-dispatch/spec.md) 第 25 行，仅概括保留值、依据当前目标和备值选择动作。

**历史依据：** [Dispatch 方案](../superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md) 第 73～85 行要求显式字段意图和值关联、hints/outcome 不暗藏待写数据、首次绑定经过语义判断，唯一字段不自动匹配；[开发验证计划](../superpowers/plans/2026-09-24-jev-development-validation.md) 第 222 行限定“新鲜绑定＋当前目标唯一＋机械兼容”才允许 code 执行；[参数价值方案](../superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md) 第 95 行再次否定“裁剪到单候选就直执行”。[迁移裁决](../../openspec/migration/jev-autonomy-review.json) 第 142～143 行将这些列为 retained。

**遗漏与影响：** 只遵循新主规格，仍可能从 hint 猜值归属，或者把裁剪后的假唯一当作正确绑定。对象进度 change 关注读回归属，不能替代首次写入前的绑定条件。

**最小修正：** 材料规格补充每个写入值的显式声明与 goal/fieldIntent 引用；Dispatch 规格补绑定和机械执行前提。不新增路由器或重做 schema。

**验收反例：** 当前只有一个可见输入框，但语义不匹配，不得直接写入；正确绑定已过期不得重用；值只存在于 hints 中不能作为合法备值执行。

### F3 · P2 · “完成状态未知不能阻断所有动作”的修订没有进入主合同

**新文位置：** [jev-dispatch](../../openspec/specs/jev-dispatch/spec.md) 第 43～45 行规定动作依赖状态答案时先处理状态，但没有限制完成题成为每轮强制前置门槛。

**历史依据：** [Dispatch 方案](../superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md) 第 183～189 行明确完成判定独立、“不能以不知道完成阻止一切动作”；[开发验证计划](../superpowers/plans/2026-09-24-jev-development-validation.md) 第 223 行要求移除每轮强制 goal_state 前置。[迁移裁决](../../openspec/migration/jev-autonomy-review.json) 第 147、155 行保留该修订并取代旧阻断规则。

**遗漏与影响：** 新规格并未强制旧错误，但仍允许实现把完成题 uncertain 当成无法继续动作的理由，重现只问状态、不推进子目标。

**最小修正：** 明确完成证据不足本身不得阻止可独立判定适用性的下一动作。不要反过来把“尚未完成”当成任意动作适用的证据，也不要写死状态题调用频率。

**验收反例：** 完成尚不能确认，但有证据充分的下一动作时仍可选择它；动作本身也不确定时继续观察或明确请求恢复。

### F4 · P2 · Gate 拒绝后退回提议者被缩窄到服务不可用场景

**新文位置：** [action-gate](../../openspec/specs/action-gate/spec.md) 第 37～43 行涵盖低置信及高风险授权，但第 51 行只在服务不可用 Scenario 中规定拒绝后退回原提议者。

**历史依据：** [PLAN/Gate/Dispatch 方案](../superpowers/specs/2026-09-23-jev-plan-gate-dispatch-optimization.md) 第 34～38、141 行，以及 [Dispatch 方案](../superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md) 第 193 行，统一要求人工拒绝后退回 Agent/Dispatch/scripted 原提议者。[迁移裁决](../../openspec/migration/jev-root-review.json) 第 206 行保留此约定；本对话也已明确“先退回重新决策”。

**遗漏与影响：** 普通低置信或风险授权被拒绝后，直接失败、永久冻结或反复询问同一动作，没有统一条款约束。

**最小修正：** 将拒绝处理提升为授权 Requirement 的共同出口：不派发被拒旧动作，携带拒绝及当前事实回原提议者重新决策；无可行替代时明确等待或阻塞。不能理解为自动绕过拒绝。

**验收反例：** 分别对高风险、低置信、服务不可用拒绝授权，三者均返回对应提议者，不执行旧动作、不循环重问。

### F5 · P2 · 普通 Agent 的完成条件与空必填约束未进入现行合同

**新文位置：** [agent-execution](../../openspec/specs/agent-execution/spec.md) 第 57～79 行规定动作效果及进度归属，但全文未定义 ready_for_submit 成立条件；[页面观察执行规格](../../openspec/specs/page-observation-execution/spec.md) 第 25 行只覆盖 required 事实采集。

**历史依据：** [testing/TCO](../../testing/TCO.md) 第 39 行 TCON-REQ-01 要求 Agent 显式完成、自动完成和提交授权不能越过当前可见空必填项，scripted 不受影响；[Agent prompt 合同](../superpowers/specs/2026-09-17-agent-prompt-contract-hardening-design.md) 第 83～89、135 行规定目标已达到、剩余唯一动作需要授权且用户未要求时才能 ready_for_submit，并保留必填回归。[Agent 迁移审阅](../../openspec/migration/agent-review.md) 第 452～467 行取代的是业务词启发式与固定防重，不是这些完成条件。

**遗漏与影响：** 仅按新规格实现，可以在空必填或用户已要求的动作仍未完成时报告 ready，同时仍满足“派发不等于完成”的抽象要求。

**最小修正：** 补 Agent 完成条件 Requirement，链接 TCON-REQ-01/TCON-AUTH-01；职责仍在智能层，SDK 只提供 required、值和执行结果。不要恢复“所有最终动作永远禁止”或把同一约束无条件套到脚本模式。

**验收反例：** 可见空必填不能被整体完成信号绕过；用户明确要求的最终动作尚未完成不能宣称目标达到；目标满足但用户未要求最终动作时保留正确 ready 状态。

### F6 · P2 · Agent 批量稳定前缀规则被概括得无法充分约束执行

**新文位置：** [agent-execution](../../openspec/specs/agent-execution/spec.md) 第 81～87 行，只要求互不依赖且技术上可批量，以及动态页面后的重新观察。

**历史依据：** [决策 schema 与复合控件计划](../superpowers/plans/2026-09-10-agent-decision-schema-and-composite-control-stability.md) 第 188～194 行明确当前支持稳定、不同目标的原生 input/select 连续前缀；click/pressKey/focus/scroll、动态 select 或候选项起始时只执行 atomic action，其余 deferred 后重规划。[工具效率准确度设计](../superpowers/specs/2026-09-09-agent-tool-call-efficiency-accuracy-design.md) 第 340～348 行还要求首个 stale/rejected/blocked/unsupported/uncertain 立即停批。[Agent 迁移审阅](../../openspec/migration/agent-review.md) 第 178～185 行宣称保留稳定前缀。

**遗漏与影响：** “看似独立”的动态动作可能被纳入 batch，或者异常后继续派发余项。Gate 开启时的逐项规则不能替代 Gate 关闭时也有效的技术批量合同。

**最小修正：** 补当前支持范围、状态边界原子执行、异常停批及未执行项以新观察重规划；明确这是当前批量能力，不是永久禁止扩展。此处是执行技术条件，不是 SDK 对提交、付款等业务含义的判断。

**验收反例：** 稳定原生输入前缀可批量；动态控件边界拆开；首项被页面拒绝后不派发余项；Gate 关闭仍满足以上条件。

### F7 · P2 · 参数实验接入八类恢复矩阵，没有说明原十二类的覆盖差集

**新文位置：** [参数实验 design](../../openspec/changes/jev-decision-input-experiments/design.md) 第 16 行将完整任务验证指向恢复 change；其 [tasks](../../openspec/changes/jev-decision-input-experiments/tasks.md) 第 11～12 行没有十二类映射。恢复 [design](../../openspec/changes/jev-recovery-acceptance/design.md) 第 13 行使用八类各三次。

**历史依据：** [参数价值方案](../superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md) 第 164 行及 [JEV 测试分析](../../testing/requirements/2026-09-21-jev-mode/2026-09-21-jev-mode-test-analysis.md) 第 28 行保留十二类×三次；具体十二类在 [Dispatch 方案](../superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md) 第 231～237 行，包括级联日期、大页面/折叠/虚拟列表，以及原生和自定义下拉分别验证。

**遗漏与影响：** 八类恢复矩阵没有显式证明上述十二类全被覆盖。完成新任务清单不代表参数剪裁和覆盖扩展已经具备完整浏览器证据。单决策快照覆盖也不能替代完整任务。

**最小修正：** 在参数实验任务 3.1 链接十二类原矩阵，逐项标出八类中可复用的运行及剩余补跑项；不复制两份测试计划，不把两种探索规模当统计充分性保证。

**验收反例：** 每类都能追溯到实际任务、版本、provider、初态、全部尝试和独立结果；未覆盖项明确阻止“十二类完整验收”结论。

### F8 · P3 · 已保留的操作前理由没有落到协作规格

**新文位置：** [collaboration-interface](../../openspec/specs/collaboration-interface/spec.md) 第 61～71 行覆盖活动完整与展示状态，[project-foundation](../../openspec/specs/project-foundation/spec.md) 第 72 行覆盖意图与已验证结果，但没有操作开始前简短解释。

**历史依据：** [操作理由计划](../superpowers/plans/2026-08-26-agent-action-reason.md) 第 29～35、54～60 行要求执行前展示基于任务和当前观察的简短理由。[SDK 迁移审阅](../../openspec/migration/sdk-review.md) 第 61～65 行保留该行为，只取代旧工具 reason 参数签名。

**影响和最小修正：** UI 重构可能移除用户判断下一操作的依据。补一句可核查的执行前动作理由和一个展示场景即可；不恢复旧 schema，不要求展示内部推理，不重复展示相同说明。

## 已保留的约定，不应误报为遗漏

| 对话/历史约定 | 当前承接 | 本轮判断 |
| --- | --- | --- |
| SDK 通用观察执行，智能层承担业务决策 | project-foundation、page-observation-execution、project-context | 架构边界保留 |
| 普通 Agent 保持 ReAct，不被 JEV PLAN 提示词污染 | runtime-mode-isolation、agent-execution | 模式隔离保留 |
| JEV PLAN 理解需求和备值；Dispatch 封闭决策、自主推进；内容问题回 PLAN | jev-task-material、jev-dispatch、recovery change | 角色保留，具体条件见 F2/F3 |
| Gate 与 Dispatch 分离；开关覆盖三模式，开启时每动作判断 | action-gate | 保留；默认关闭已明确 |
| Gate 低置信/断服由用户授权，高置信高风险也需授权 | action-gate | 保留；拒绝后的共同出口见 F4 |
| 不以业务词或单个 bad case 写死通用 SDK/PLAN | project-foundation、jev-task-material | 保留 |
| 对象可信进度、决策输入价值实验、恢复验收 | 三个 active change、roadmap、open-items | 有明确承接，未冒充已完成 |
| 八项参数业务价值链 | object 包；decision 包；execution-observability 第 49～65 行及 recovery 2.3 | 没有整项失踪 |
| A/B/C、provider 分报、校准和真实任务证据 | decision/recovery change、acceptance-evidence | 保留；完整场景差集见 F7 |
| 旧里程碑编号和未决状态 | roadmap、迁移 registry、原文链接 | 没有以新编号覆盖原编号 |

**数值门槛需要澄清但不算本轮确认的废止：** recovery design 第 9 行沿用原任务 1～6，tasks 第 14 行承接原 R6；[JEV 迁移审阅](../../openspec/migration/jev-review.md) 第 487～489 行仍保留 LLM 调用、时延/成本、自主覆盖相关的 50%/20%/80% 目标。因此不能仅因 tasks 未重抄数字就声称原门槛被取消。建议执行任务链接到精确出口，区分探索目标、回归通过线和推广门槛，避免只“运行并报告”就勾选完成。

已明确被新讨论取代的两秒超时、固定规划次数、业务词判断、机械防重复硬停，不应因为历史出现过就迁回。历史里的实现状态也不能未经核实当成当前完成状态。

## 契约链与验证矩阵

| 契约链环节 | 现有证据 | 审计结果 / 缺口 |
| --- | --- | --- |
| 用户目标 → 主架构职责 | 对话、背景、13 份主规格 | 核心分工一致；不能扩大到所有运行时行为已正确 |
| 历史裁决 → Requirement | 77 份迁移登记及 retained/superseded/open 分类 | 文件级承接完整，F2～F6/F8 的保留条款没有充分落为合同 |
| Requirement → Scenario | 新规格与历史正反例 | F1 场景错误扩大适用范围；F2～F6 缺能区分正确/错误行为的场景 |
| Change → task → 验收覆盖 | 三个包及原测试矩阵 | F7 缺十二类与八类的复用/差集映射 |
| task → 实际执行证据 | tasks 未勾选，后续证据任务保留 | 没有伪造完成；本轮不证明产品正确率和收益 |
| 迁移文件与链接完整性 | check.py 和 OpenSpec strict | 通过，但不具备语义覆盖证明能力 |

本轮执行结果：

```text
python openspec/migration/check.py
77 reviewed plans/specs; 4 backgrounds; 134 reference-only;
470 valid local links; 3 active changes unexecuted; product_tests_run=false

openspec validate --all --strict --no-interactive --json
16/16 passed = 13 specs + 3 changes
```

这些检查证明格式、登记和链接等静态条件成立。它们不会发现“要求保存”的条件被删掉、retained 条款被抽象化，或八类矩阵没有说明十二类差集。因此“严格校验全绿”和本报告的问题可以同时成立。

## 为什么迁移时没有拦住

1. **追溯粒度停留在文件。** source → destination 能证明某份计划有去处，不能证明每条关键约束已进入 Requirement 和判别场景。
2. **压缩时保留了目的，丢失了成立条件。** “稳定批量”“正确完成”“封闭选择”等概括没有完整表达何时可做、何时不可做、失败后回到哪里。
3. **引用复用没有说明覆盖关系。** 两个测试矩阵各自合理，直接互相引用却不能证明覆盖集合相同。
4. **静态成功被赋予过强意义。** 格式校验不读懂业务目标；材料均已登记也不等于语义没有偏移。本报告不把文档问题反推成已证实的运行时根因。

## 最小修正顺序

1. 先修 F1 的目标终点，防止测试反向鼓励错误行为。
2. 补 F2、F5、F6 的值绑定、完成前置条件与技术批量边界；补能击穿旧错误的 Scenario。
3. 补 F3、F4 的推进和拒绝出口，保持 Gate/Dispatch 独立，不增加机械阻断。
4. 补 F7 的场景映射；F8 合并进协作规格小修。
5. 在现有迁移审阅中增加这几条的“原条款 → Requirement → Scenario → 验证入口”定位，不再造一个流程框架。修后重跑静态检查，并逐条人工回查本报告反例。

文档修正通过后，仍须在对应实现任务中运行相关回归、真实模型及页面证据；不能以此次审计或修文档替代产品验收。本轮状态为 **需要修正规格合同；未执行修正，未进行产品放行**。
