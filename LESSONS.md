# 项目错题本：把纠错变成开发规则

修改前必须读取相关条目。每条先给出必须遵守的规则，再说明为什么及证据；正式规则以 [AGENTS.md 的项目硬规则](AGENTS.md#lessons-and-recurring-mistakes) 为准。记录日期：2026-10-13。规则已生效不代表相应产品缺陷已修复；实现与验收状态仍以当前 change 为准。

## 参考方法

已核对 Magpie 提交 `04ff9a775c72e85e0b4c91d89923f203f7eab334` 的 [LESSONS.md](https://github.com/yetone/magpie/blob/04ff9a775c72e85e0b4c91d89923f203f7eab334/LESSONS.md)、[AGENTS.md](https://github.com/yetone/magpie/blob/04ff9a775c72e85e0b4c91d89923f203f7eab334/AGENTS.md) 和 [code-standards.md](https://github.com/yetone/magpie/blob/04ff9a775c72e85e0b4c91d89923f203f7eab334/docs/code-standards.md)。它用“规则 → 原因 → 证据”组织教训，记录被不同日期审查发现的次数，将重复教训升级为开发规范，并要求审查检查规则。本项目按用户要求，将正式规则直接维护在 AGENTS.md。

## 怎样使用和维护

1. **修改前：** 按索引找到相关硬规则，读取原证据；在 design/tasks 中落实本次适用的行为和验证。已有用户决定沿用。
2. **纠错后：** 在交接前更新对应条目，首句必须是可执行要求，附最少原因和证据。原因未知则写待验证，不将猜测升级为产品策略。
3. **出现重复：** 同一已确认错误在独立事件中再次出现，或用户明确要求长期遵守，必须同步修改 AGENTS 对应硬规则；不得只给错题本增加一段事故经过。优先加强已有规则，避免同义条目。
4. **审查时：** 按 AGENTS 的适用规则核对实际 diff、调用方和执行证据；发现违反时写出规则编号、违反行为及缺少的证据，相关任务保持开放。
5. **新证据推翻时：** 修改规则及对应解释，注明日期和新证据，保留原验证报告。仅在有记录证明时统计复发次数；同一次实验的多次请求不能伪装成多次独立复发。

条目格式：**必须遵守的规则及 AGENTS 链接 → 最少原因 → 证据链接 → 待解决边界（如有）**。不复制原始 trace、密钥或敏感业务内容。`Lxx/Rxx` 仅为文档引用；开发任务留在当前 OpenSpec change，测试仍从 [testing/TCO.md](testing/TCO.md) 进入并使用原编号。维护流程接入 [SDD 规范](openspec/project-context.md#sdd-development-workflow)。

## 索引

| 条目 | 必须执行的规则 | AGENTS |
| --- | --- | --- |
| [L01](#l01) | 修复验证抓住原错误，业务结论绑定实际入口 | [R06](AGENTS.md#r06)、[R10](AGENTS.md#r10) |
| [L02](#l02) | 范围和合同变化先写入 change，再实施 | [R01](AGENTS.md#r01) |
| [L03](#l03) | 值、限制和授权有来源，历史推断不得冒充要求 | [R03](AGENTS.md#r03) |
| [L04](#l04) | JEV 每题只有一个决策方向，参数逐项说明判别价值 | [R04](AGENTS.md#r04) |
| [L05](#l05) | 修共同原因及全部消费者，遵守架构边界 | [R02](AGENTS.md#r02) |
| [L06](#l06) | 恢复看真实进展，部分成功不得清除整阶段失败 | [R05](AGENTS.md#r05) |
| [L07](#l07) | 模型方案凭完整任务结果采纳 | [R07](AGENTS.md#r07) |
| [L08](#l08) | 执行能力真实，结果独立读回 | [R08](AGENTS.md#r08) |
| [L09](#l09) | 可观测性按远端实收核验 | [R09](AGENTS.md#r09) |
| [L10](#l10) | 保留全部失败，交付和比较绑定实际版本 | [R10](AGENTS.md#r10)、[R11](AGENTS.md#r11) |
| [L11](#l11) | 纠错产出可判定的硬规则 | [R12](AGENTS.md#r12) |
| [L12](#l12) | Provider 瞬时故障有界重试，配置故障可观测且不绕过 Gate | [R09](AGENTS.md#r09)、[R10](AGENTS.md#r10) |
| [L15](#l15) | 决策题先证明可判定，风险与授权分离 | [R15](AGENTS.md#r15) |
| [L16](#l16) | 异常、性能和验收必须 Langfuse/本地日志双轨对账 | [R16](AGENTS.md#r16) |

<a id="l01"></a>
## L01：修复必须证明原错误被抓住，原任务在实际入口完成

**执行 [R06](AGENTS.md#r06) 和 [R10](AGENTS.md#r10)。** 回归检查必须能区分旧缺陷与修复；业务验收必须检查最终对象、值、保存和结束状态，不能用局部执行成功或 controller 自报完成关闭任务。

原因：工程全绿和受控流程通过后，大型页仍出现参数拒选和恢复失败。持续服务故障下正确等待是预期行为，不是填写成功；未点击保存的案例也没有验证保存失败恢复。

证据：[10/12 runtime 验证](docs/validation/2026-10-12-jev-plan-runtime/REPORT.md)、[10/13 完整流程及剩余失败](docs/validation/2026-10-13-jev-large-page-plan/REPORT.md)。受控页面证据不能关闭用户真实每刻后台验收。

浏览器交互验收须读取实际 `:modal`、可见性、焦点及计算后样式；宿主模态修复同时验证背景仍不可交互、SDK 观察排除及接管身份。退休用例必须列出现行替代覆盖或已删除行为的范围，测试名称与源码字符串不能替代行为断言。证据：[前端整改](docs/validation/2026-11-17-quality-remediation/frontend.md)、[测试质量整改](docs/validation/2026-11-17-quality-remediation/test-quality.md)。

回归必须执行发生缺陷的真实入口，替身仅放在故障边界；不得删除该入口或新增旁路后，用旁路通过证明原入口修复。批前缀补测曾将 `runtime.executeBatch` 设为 undefined，128 项通过仍遗漏真实 PageRuntime 故障；替换为实际 PageRuntime→RuntimeClient 的 marker 异常后得到[真实 RED](docs/validation/2026-11-17-quality-remediation/sdk-evidence/real-batch-prefix-red.log)与[GREEN](docs/validation/2026-11-17-quality-remediation/sdk-evidence/real-batch-prefix-green.log)，多余兼容循环已删除。

集合断言失败时，先逐项对照合同和实际节点，再修改成员筛选；不得为匹配过窄 expected 删除输入、键盘或非原生按钮能力。浏览器红例先核对布局尺寸，零尺寸夹具不代表产品丢失可见目标。每次运行日志使用独立路径，禁止覆盖失败输出。[活动区域实施记录](docs/validation/2026-11-23-active-calendar-projection/implementation/README.md)保留本次误判、已覆盖输出的证据缺口及重新建立的合同红绿。

<a id="l02"></a>
## L02：合同和依赖变化必须先更新 change

**执行 [R01](AGENTS.md#r01)。** 根因涉及 PLAN 时必须把 PLAN 输入、输出及下游消费纳入任务依赖；文档必须先于改变合同的开发。

维护协议术语时核对实际发送体的 `type` 与消费入口，不能从方法名推测消息名；现行勘误与冻结历史来源分开处理。[瘦身复核](docs/validation/2026-11-17-repository-slimming/REPORT.md)发现 `accept()` 发送的是 `task.accepted`，文档链接检查无法识别此类误写。

原因：用户多次纠正只优化 Dispatch 的范围，并指出更新文档前已开始开发。作用层选错时，下游局部补丁无法约束上游错误目标。

依据：[SDD 开发顺序](openspec/project-context.md#sdd-development-workflow)、[参数优化业务价值设计](docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)、[历史恢复验收设计](openspec/changes/archive/2026-10-20-jev-recovery-acceptance/design.md)。这不要求每次修复重写 PLAN，而是要求按证据安排依赖。

<a id="l03"></a>
## L03：历史模型推断必须重新核对来源

**执行 [R03](AGENTS.md#r03)。** 原始用户要求、有效回答、页面事实与旧模型推断必须可区分；修正污染时必须同时验证明确保护要求保留。

原因：来源对照支持旧 constraints 传播模型自行生成的限制，正向目标会变成禁止修改条件。跨字段回答和未来阶段压力例还存在偏差，不能通过删除用户限制消除问题。

证据：[PLAN 来源对照](docs/validation/2026-10-13-jev-large-page-plan/plan-source-diagnostic-report.md)、[PLAN 独立审计](docs/validation/2026-10-13-jev-large-page-plan/plan-v2-independent-audit.md)。部分回答例未跑真实 resume 包装，阶段条件也未完全隔离来源，仍需专项验证。

<a id="l04"></a>
## L04：决策方向和参数价值必须写清楚

**执行 [R04](AGENTS.md#r04)。** 动作选择与完成判定必须分开；每个参数都要说明它如何影响本次判断，裁剪以语义对照为依据。Gate 先保留目标及授权关联，再按总输入容量限制整页证据；不可裁掉完整动作值来换取请求成功，必需输入超限须单独归类和呈现。

原因：整份需求、多对象备值、候选与状态混合使局部题承担额外理解；历史审计发现执行状态投影不足。不能直接推断某一参数造成全部低置信度，也不能照搬历史三层备值协议。

依据：[参数业务价值审计](docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)、[已暂挂决策输入实验设计](openspec/changes/archive/2026-10-20-jev-decision-input-experiments/design.md)、[参数题失败对照](docs/validation/2026-10-13-jev-large-page-plan/parameters-question-scope-report.md)。

2026-10-15 补证：真实首屏 Gate 将 120 项整页证据连同单项 20,409 字符标签发送，Typesafe 422 报 36,615/32,768 tokens；旧用户文案误称服务不可用。冻结请求脱敏复放、新旧行为回归与完整对照见 [Gate 容量报告](docs/validation/2026-10-15-agent-gate-provider-retry/CAPACITY-REPORT.md)。这条规则不证明 Gate 语义风险判断已可靠。

<a id="l05"></a>
## L05：修复必须覆盖共同机制与实际消费者

**执行 [R02](AGENTS.md#r02) 和 [Architecture](AGENTS.md#architecture)。** 智能判断放 AgentCore，SDK 保持通用观察、执行和读回；共享改动必须核对所有受影响模式，provider 特例按验证范围采用。修 provider 协议约束（如 thinking 与强制 `tool_choice` 不兼容）时，必须先枚举该约束的全部请求构造点，逐点断言实际发出的请求形态，禁止只在报错路径或单个调用方修复后视为已修完。

原因：用户反复明确禁止 SDK 业务词判断、Gate/Dispatch 混用及普通 Agent 方案被 JEV 改造污染。共享 SDK 的机械能力错误影响决策候选，即使推理提示词没改也必须回归。

证据：[SDK 能力审查](docs/validation/2026-10-13-jev-large-page-plan/sdk-capacity-independent-review.md)、[容量跨 provider 审计](docs/validation/2026-10-13-jev-large-page-plan/large-input-independent-audit.md)、[thinking/tool_choice 漏修第三调用方](docs/validation/2026-10-14-glm-flashx-agent-model/REPORT.md)——同一 `thinking ? 'auto' : 强制绑定` 规则先修在 JEV PLAN 与评测脚本，主 Agent 路径仍强制绑定，用户勾选思考即 HTTP 400。案例只提供回归数据，不提供生产硬编码。

**协议变更后的替身核对：** 修改 JEV 题型或 Gate 问题顺序时，必须同时核对单测和浏览器 E2E 的注入 evaluator；分流须区分题目用途与类型，禁止把所有 Noul 当结果题，或把“没有 repeat_judgment”当 Dispatch。调查调用计数异常时，必须捕获 evaluator 实际请求及首个异常，不能把分支计数为零当作调用未发生；修复后必须跑原失败、邻例和完整浏览器回归。证据：[2026-11-17 六项 E2E 根因及修复](docs/validation/2026-11-17-jev-gate-e2e-investigation/REPORT.md)。

普通 Agent 的确定性替身同样必须消费当前决策 schema、投影字段和目标能力，不能继续返回退休工具协议或按同名首项选择标签。P0 完成检查必须读取当前公开终态及正确字段、完整保存行；禁止把样式差异当作选中值，失败分支不得无限等待不存在的提示。原协议/展示漂移和中间超时保留在 [P0 首轮](docs/validation/2026-11-17-quality-remediation/p0-directed.json)与[第二轮](docs/validation/2026-11-17-quality-remediation/p0-directed-02.log)。

原生 input/select/textarea 的值判断必须直接返回实际 value 的比较结果；不匹配时不得退到包含未选中 option 的 textContent。组件库 combobox 搜索输入与已选显示值分别处理。完整门禁曾通过但独立复核仍发现该假阳性，必须保留[真实浏览器错值反例](docs/validation/2026-11-17-quality-remediation/p0-native-select-red.log)，不得把门禁全绿当成 oracle 自证。

<a id="l06"></a>
## L06：恢复记录只随真实进展和完整阶段恢复更新

**执行 [R05](AGENTS.md#r05)。** 近义改写与部分成功不能重置同一障碍；技术可用与业务满足分别处理。

原因：容量分题 A 成功曾清掉 B 持续故障，红例复现后修复。完整结果 unknown 可以证明技术服务恢复，却不能证明业务完成。

证据：[服务恢复独立复审及红绿检查](docs/validation/2026-10-13-jev-large-page-plan/service-fault-capacity-independent-rereview.md)、[完整任务报告](docs/validation/2026-10-13-jev-large-page-plan/REPORT.md)。语义拒选后 PLAN 换措辞空转仍未解决，不能套用服务故障已修复的结论。

<a id="l07"></a>
## L07：模型优化必须通过语义反例和完整流程验证

**执行 [R07](AGENTS.md#r07)。** 固定版本、输入、场景和 provider 做对照，再验收完整任务；阈值、预算和保护条件按已确认合同执行。

原因：容量候选均返回 HTTP 200，博查却出现负例语义退化；补外部读回没有消除拒选，改写问题也未提高采用率。接收能力、概率与正确性不是同一指标。

证据：[容量独立审计](docs/validation/2026-10-13-jev-large-page-plan/large-input-independent-audit.md)、[外部读回实验](docs/validation/2026-10-13-jev-large-page-plan/parameters-external-readback-report.md)、[参数题对照](docs/validation/2026-10-13-jev-large-page-plan/parameters-question-scope-report.md)。失败候选保留，未验证 provider 不扩大采用范围。

<a id="l08"></a>
## L08：动作能力与业务结果必须用真实页面事实确认

**执行 [R08](AGENTS.md#r08)。** 能力声明必须能执行；带值任务的参数裁剪不得因为缺少直接值承载原语就丢弃唯一可观察交互入口，动作后的新观察仍须独立选择和核对；完成必须由正确对象的值及保存结果确认，额外对象的清理必须有来源证据。

原因：仅凭 ARIA 角色宣称可输入造成选中后无法执行；手工合法记录曾被 PLAN 当成自动产生的额外记录。点击与保存、未观察与不存在均不能等同。

证据：[SDK 能力审查](docs/validation/2026-10-13-jev-large-page-plan/sdk-capacity-independent-review.md)、[手工记录误归属](docs/validation/2026-10-12-jev-plan-runtime/REPORT.md)、[额外结果复核](docs/validation/2026-10-12-jev-recovery-extra-results/REPORT.md)。

批请求的正常、接管及异常分支必须返回同一请求类型的回执；中途抛错保留已成功前缀和实际停止位置。Adapter 只能在明确未派发时回退，`uncertain` 不等于未派发；新观察失败不得借旧观察宣称成功。审计复核已复现接管后双重执行、前缀丢失和批回执类型错误，闭环证据由 [SDK 整改记录](docs/validation/2026-11-17-quality-remediation/sdk.md)与 [change tasks](openspec/changes/archive/2026-12-07-audit-quality-remediation/tasks.md)维护。

读回缺失时仍须将已知动作及结果落为独立 journal 事务，不得留在会被恢复或下一动作覆盖的 pending 状态；批次统计只附于本批事务。验证必须经过实际恢复后再执行下一动作，核对成功前缀、未知派发和历史归属。证据：[原失败](docs/validation/2026-11-17-quality-remediation/journal-null-red.log)、[8 模块回归](docs/validation/2026-11-17-quality-remediation/journal-null-green.log)。

<a id="l09"></a>
## L09：遥测交付必须证明 Langfuse 实际收到完整节点

**执行 [R09](AGENTS.md#r09)。** 用实际调用身份和 IO 对账，而不是数节点名称；缺失、重复及失败归因必须有对应层证据。

原因：本地有调用不代表远端收到；多次 PLAN 也可能分别为复核、障碍重规划或结构修复。日常核验仍缺一条远端 PLAN，不能声明全部观测完整。

证据：[当日 trace 审计](docs/validation/2026-10-13-jev-runtime-recovery/today-trace-audit.md)、[远端逐条对账](docs/validation/2026-10-13-jev-large-page-plan/daily-final-audit.json)。容量子题远端字段尚未被该日常冒烟覆盖，须保持未验证。

<a id="l10"></a>
## L10：验收统计和交付必须绑定全部尝试与实际版本

**执行 [R10](AGENTS.md#r10) 和 [R11](AGENTS.md#r11)。** 补验独列，失败保留；交付前核对实际运行产物，提速降本按完整任务对照。

身份清单须由文件内容生成并逐项校验，不手抄哈希；发现记录误写时保留原清单并附更正，不用当前哈希冒充缺失的历史身份。证据：[提交范围核对勘误](docs/validation/2026-11-17-code-review-followup/REPORT.md)。

归档分类必须按清单的处置字段与 Git 跟踪状态交叉计数；压缩文件数减去已跟踪删除数，不能推断为保持原样的数量。处置数量必须互斥且合计等于清单总数。证据：[剩余改动分类更正](docs/validation/2026-11-23-layered-staging/README.md#提交后剩余改动分类)。

分层提交的验证快照必须按路径及哈希冻结源码和配套文档，禁止整目录复制后续文档来证明前层独立通过；补验逐项保存命令、输出及退出码，未执行步骤不得写成完整门禁通过。只修正文档边界且产品输入未变时复用既有产品证据，另跑受影响检查。组装须同时验证新增、修改和删除，按相邻层补丁重放后逐层比较 tree；临时索引通过不能宣称主暂存区已更新，交付时必须读取主索引核对目标 tree。归档二进制输出不得写入文本执行日志。证据：[P/G2 快照边界及补验](docs/validation/2026-11-17-split-snapshot-validation/README.md)。

日常入口探针先按现行协议区分外层 `tool.result` 和内层执行结果。浏览器响应与构建不同须定位完整差异；开发服务器仅追加 source map 时，必须证明可执行正文逐字相同且附加内容只有已核对的映射注释，不能任意删改响应后称版本一致。临时诊断端口关闭须独立核对监听已消失。2026-11-17 的探针失败与修正见[入口收口记录](docs/validation/2026-11-17-quality-closeout/REPORT.md)。

原因：成功率改善不代表总调用量下降；并行调度和环境复验不能改写原成绩。测试模块与日常 runtime 可能加载不同实现。

证据：[v4 审计](docs/validation/2026-10-13-jev-large-page-plan/runtime-candidate-v4-audit.md)、[包含环境异常及全部失败的报告](docs/validation/2026-10-13-jev-large-page-plan/REPORT.md)、[日常实际版本清单](docs/validation/2026-10-13-jev-large-page-plan/smoke-daily-final-manifest.json)。

**2026-11-17 审计纠错。** 改动指标前，先列统计单位、有效样本、分子、分母、跳过/失败处理和对应合同，再用最小反例证明旧公式错误。多个字段不自动等于多个场景；只凭变量名或计数差异不能改变 P0 分母。认定资料丢失前，先读取归档清单，核对原路径到成员的映射和解压后哈希；已验证的压缩转换与真实数据丢失分别报告。历史报告的机制、受控浏览器、真实模型与业务结论保持原层级，文档或归档通过不升级验收。

工作树存在跨范围改动时记录相关文件身份与所有权，只在实际冲突时隔离；dirty 数量本身不能证明证据失信。规则数量也不能证明执行者存在某个记忆容量上限，门禁按可判定的失败与证据缺口设计。证据见[项目审计与勘误](docs/validation/2026-11-17-project-quality-audit/REPORT.md)；本轮治理检查见[治理记录](docs/validation/2026-11-17-quality-remediation/governance.md)。

**门禁取消必须独立于子进程退出码判失败。** 收到取消信号后不得执行后续检查；必须有界清理本次启动的进程树并落盘已执行/未执行记录。源码身份须覆盖全部 HTML 入口、夹具和配置，并检测运行中新增与删除的文件。独立复核已复现“子进程取消后 exit 0 仍执行后续检查”和“孙进程持有管道导致证据无法完成”；对应行为回归位于 [quality-contract.test.ts](tests/quality-contract.test.ts)，不能用正常退出测试代替取消测试。

清理必须覆盖本轮后代自行创建进程组的情形；取消前以 PID/PPID 归属记录本次树，禁止按端口或进程名盲杀。真实 Playwright P0 取消暴露遗留 Vite，已保留[独立进程组 RED/GREEN](docs/validation/2026-11-17-quality-remediation/gate-detached.md)，不向 Windows 扩大未验证承诺。

删除源码时同步验证所有清单生成入口：Git 仍可能列出已删除的受跟踪路径，当前内容清单应略过 ENOENT、保留删除的工作区记录，其他读取错误仍须失败。benchmark 因退休源码提前退出的[反例](docs/validation/2026-11-17-quality-remediation/benchmark-manifest-red.log)与[回归](docs/validation/2026-11-17-quality-remediation/benchmark-manifest-green.log)保留；不得恢复废弃文件掩盖清单缺陷。

<a id="l11"></a>
## L11：错题本必须产出可执行硬规则

**执行 [R12](AGENTS.md#r12)。** 新条目先写要求，再补来源；复发时加强正式规则，审查按规则判定。

原因：2026-10-13 用户指出首版只重复错误现象和原因，未提炼项目硬规则。初版将教训写成复盘报告，不能明确约束下一次开发行为。

依据：本次用户纠正，以及上方已核对的 Magpie 规则组织和升级方法。本次已将正式约束写入 AGENTS；文档检查只证明规则与链接一致，不证明未来每次开发都会自动遵守。

<a id="l12"></a>
## L12：Provider 故障必须先区分瞬时与配置问题

**执行 [R09](AGENTS.md#r09)、[R10](AGENTS.md#r10) 和 [R13](AGENTS.md#r13)。** JEV provider 的网络错误及 408/429/500/502/503/504 只能做一次有界重试；451、401、403、413、422 等配置/请求问题不得重试。失败记录必须保留安全的 `reasonCode` 与 HTTP 状态；诊断出口失败时必须确认产品请求实际经过代理，并用相同端点做直连/代理对照，不能用另一进程的成功请求推断 provider 自身随机失效。不得把连续 provider 失败伪装成 Gate 重复判断或自动绕过 Gate。

原因：真实 session `4b54da5a-d2e1-4cd6-ae11-dbb732e54870` 中 13 次 Gate 请求均为 provider 不可用，导致每个新动作都进入一次性人工授权；后续 Typesafe 451 对照发现直连返回 451、代理隧道成功建立，原生 JEV 旧实现却没有经过代理。此前“provider 随机区域路由”的归因证据不足。

证据：[2026-10-15 Gate provider 修复报告](docs/validation/2026-10-15-agent-gate-provider-retry/REPORT.md)。远端 Langfuse 逐节点 IO 尚未用同一身份复核，保持开放。

<a id="l13"></a>
## L13：Gate 判断与执行结果必须保持同一语义

**执行 [R08](AGENTS.md#r08)。** 已满足的值动作返回 `succeeded + dispatch=not-sent + effect=satisfied`，消费者不得落入拒绝恢复守卫或计为本轮新派发；新增 Gate verdict 时必须检查工具结果、恢复计数和用户活动文案三个消费者。

原因：阿里 JEV 真实运行中，机械判定 `CURRENT_STATE_SATISFIES_ACTION` 被 AgentCore 兜底映射为 `ACTION_NOT_AVAILABLE`，模型反复提出同一 select 并触发失败守卫。只修 verdict 映射仍会留下“动作已派发”的错误文案和完成计数。

证据：[同轮原生/阿里 Gate 复验与回归](docs/validation/2026-10-15-agent-gate-provider-retry/REPORT.md)；真实重跑仍待用户验收。

<a id="l14"></a>
## L14：授权恢复不能丢失派发历史

**执行 [R14](AGENTS.md#r14)。** Gate-only 授权恢复路径如果直接调用执行器，成功后必须记录原子动作签名和实际结果；下一次同语义提议应复用重复判断，不能因为页面刷新或恢复路径不同而重新按首动作询问风险。授权仍只覆盖用户确认的单次派发，不得扩大为后续动作的通行证。

原因：授权恢复不经过普通 Agent 主循环，而签名原先只在主循环记录。页面版本变化后同一动作因此被当作新动作，低置信时再次弹出授权。

证据：`tests/jev-common-gate.test.ts` 的 `consumes a Gate-only approval once after the authorization freshness observation` 已覆盖刷新观察、重绑定和单次消费；真实页面重复授权仍需完整 Agent+Gate 对照复验。

<a id="l15"></a>
## L15：决策题必须先证明可判定

**执行 [R15](AGENTS.md#r15)。** 修改题目时先核对“判断所需事实、来源、缺失行为、选项边界”四项；风险、授权、重复、完成各自独立。缺少动作效果证据时用显式弃权结果，不用低置信的安全/风险猜测替代；重试必须证明有决策相关证据增量。

原因：Gate 复发了 JEV Dispatch 的已知问题：`ordinary/authorization_needed` 混合动作效果与授权动作，输入包含完整目标但缺少“保存/创建”按钮的真实副作用，模型只能凭文案猜。刷新后核心证据不变却重复提问，低置信转为等待。用户明确指出这是历史错误未举一反三。

证据：[Gate-on r2 模型输入输出](docs/validation/2026-10-19-agent-gate-acceptance/gate-on-20261020-shared-protocol-r2.models.jsonl) 中 56 次调用有 12 次低置信，集中在“保存”“创建一次”“执行受控动作”；`authorization_needed` 与 `ordinary` 在刷新后摇摆，且 0 次选择 uncertain。历史同类教训见 [参数题职责边界候选](docs/validation/2026-10-13-jev-large-page-plan/parameters-question-scope-report.md)：复合题意和缺少决定性证据导致拒选/低置信，不能靠措辞或阈值修复。

<a id="l16"></a>
## L16：异常、性能和验收必须 Langfuse/本地日志双轨对账

**执行 [R16](AGENTS.md#r16)。** 任何涉及模型调用、恢复、失败、token、耗时或业务结果的分析，先固定 session/trace/call 身份，再把 Langfuse 远端节点与本地日志按稳定标识对账；报告必须保留远端和本地的计数、用量、失败、缺失与未执行项。对不上时只能交付有界结论，不能用本地日志单独代表远端实收。

原因：真实 Maycur 退化调查中，只有把 Langfuse generation 的 `projectionVariant`、输入 token、结构修复和最终错误与本地记录对照，才能确认实际运行是 baseline，并定位恢复后旧 target 复用；单看本地日志无法证明远端收到的输入或失败节点完整。

证据：[2026-10-22 Maycur 双轨调查](docs/validation/2026-10-20-agent-long-task-efficiency/real-maycur-triage-2026-10-22.md)。当前旧 trace 与最新 session 的任务、页面起始状态和恢复次数不一致，结论仍限于观察性失败证据，固定条件对照保持开放。
