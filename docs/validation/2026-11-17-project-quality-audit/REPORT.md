# 项目开发与质量审计

## 合并审计与实施入口（2026-11-17）

本报告合并原项目审计 Q01–Q15 与[现代前端审计](../2026-11-17-modern-web-audit/REPORT.md) MW-01–07。下面原发现描述的是修复前版本；当前处置和验证以[整改报告](../2026-11-17-quality-remediation/REPORT.md)、[audit-quality-remediation tasks](../../../openspec/changes/audit-quality-remediation/tasks.md)和[本轮决策记录](../2026-11-17-quality-remediation/decisions.tsv)为准。

**整改结果：** 本轮确定性工程验收已通过，22项均有修复或有据处置；最终七步门禁、独立复核、全部失败尝试和未验证范围见整改报告。原发现及其当时验证结论保留，不将它们改写成修复后事实。

复核勘误：Q09 原“P0 计数覆盖错误”缺少共享分母合同，撤回；Q07 的 dirty tree 不可信断言撤回，已验证的压缩归档不是证据丢失；Q04 的 Qwen 用例也允许失败，不能作为完成 oracle 范本；“16条规则超过可记忆数量”没有测量依据，撤回。优化保留有效硬规则，将可机械判断部分落成门禁。

| 问题 | 处置入口 | 判定目标 |
| --- | --- | --- |
| Q01 日志泄露 | task 2.1 | 全路径日志不含敏感输入 |
| Q02 批异常无结果、Q08 停止位置 | task 2.2 | 一次结果、真实未知状态、统一零基索引 |
| Q03 迟到回执中断新任务 | task 3.1 | 同连接新任务不受旧回执影响 |
| Q04 完成 oracle 不严 | task 1.4 | failed/waiting 不能成为完整成功 |
| Q05 权威入口、Q06 身份、Q14 TCO | task 1.2 | 当前入口唯一，历史来源可独立核验 |
| Q07 交付边界 | tasks 1.1/1.3 | 保留初态并按增量核对，不强制清空脏树 |
| Q09 默认验证覆盖 | task 1.3 | 显式包含确定性 P0；不修改无据分母 |
| Q10 重复投影 | task 3.2 | 一事实一份摘要，不误称历史修改 active |
| Q11 半条候选协议 | task 3.4 | 正式问答使用可闭环协议 |
| Q12 不可达旧 JEV 状态 | task 3.3 | 正式模式与实验消费者分离 |
| Q13 Adapter 批单差异 | task 2.3 | 统一计划与故障边界，已派发不重放 |
| Q15 skip/弱测试/无入口文件 | tasks 1.3/1.4/3.4 | 保留替代覆盖，unused 和生命周期可检验 |
| MW-01 原生模态内 SDK 无法输入 | task 4.1 | 真模态中可聚焦、发送，宿主背景保持受限 |
| MW-02 hidden 被 grid 覆盖 | task 4.2 | 隐藏后不可见、不可 Tab 到 |
| MW-03 统计更新丢焦点 | task 4.2 | 控件/输入在更新与开关面板时保持合理焦点 |
| MW-04 outline 被行内覆盖 | task 4.2 | computed style 与实际焦点指示一致 |
| MW-05 标准夹具非真模态 | task 4.1 | 实际 :modal、Escape、焦点生命周期 |
| MW-06 输入缺持续标签 | task 4.2 | 可见标签与控件显式关联 |
| MW-07 定位请求未按帧合并 | task 4.3 | 一帧合并、销毁安全，未测性能不宣称提速 |

## 结论

本项目的核心分层是合理的。AgentCore 负责决策，SDK 负责观察、执行和读回，普通 Agent 保持 ReAct，实验能力有显式开关。OpenSpec strict 校验通过，验证证据归档的 320 个压缩文件校验通过。

当前问题不在于缺少规则。项目已经有 16 条硬规则、OpenSpec、TCO、Test Privateer 配置和大量验证报告。主要风险是规则没有变成自动检查，当前入口文档互相冲突，实验代码没有退出生产模块，关键异常路径缺少行为测试，工作区同时混入产品、测试、文档和大规模归档改动。

本审计按当前工作树取证。起始 HEAD 为 `247a6e50e529cc14a64db43ba8bf6a695a615e21`。当前工作树有 31 个修改、306 个删除和 377 个未跟踪文件。静态清单覆盖 4,240 个文件，其中 3,911 个位于 `docs/`。没有运行真实模型、Langfuse、真实 Maycur 或生产数据操作。

预期负载按当前项目定位判断：单个浏览器页面和单个 Runtime 连接串行执行任务；一个连接可连续启动多个任务；服务端需要正确处理取消、超时、迟到回执和页面卸载。生产多实例状态持久化尚未交付，本报告不按已交付生产系统评价该部分。

## 必须修复

### 1. Debug 日志可能泄露密码和输入值

- 证据：`src/web/sdk-runtime/PageRuntime.ts:247` 的调试信息直接复制全部 DOM 属性和 `outerHTML`；`src/web/sdk-runtime/PageRuntime.ts:836` 又直接记录完整 `action`。密码的结构化 `value` 被替换为 `[redacted]`，但 `value` 属性、HTML 和动作参数没有统一脱敏。
- 触发：打开 `logLevel=debug` 后观察或操作密码、Token、身份证号等输入框。
- 后果：浏览器 Console、录屏、诊断导出或日志采集可获得明文。Debug 默认关闭只降低发生概率，不改变泄露结果。
- 最小修复：建立一个日志边界脱敏器。密码目标不记录动作值，删除敏感属性，只生成清洗后的元素摘要。所有观察和执行日志只能记录该摘要。
- 验证：用值为 `do-not-leak` 的密码控件执行观察和输入，断言全部日志序列化结果都不包含明文。

### 2. 批处理连续失败时可能不返回工具结果

- 证据：`src/web/sdk-runtime/RuntimeClient.ts:418` 捕获 `executeBatch()` 异常后再次调用 `runtime.observe()`。第二次调用在 catch 内没有保护。`src/shared/page-protocol.ts:307` 又要求批结果必须含非空 observation。
- 触发：页面执行批次时卸载、跨文档跳转或 Runtime 故障，导致批执行与恢复观察同时抛错。
- 后果：原 `requestId` 没有 `tool.result`。AgentCore 只能等待超时，已派发动作也失去可对账结果。
- 最小修复：先更新批结果合同，使失败或不确定批次可以携带 `observation: null`。随后保证每个合法工具请求恰好返回一次结果。
- 验证：同时让 `executeBatch()` 和 `observe()` 抛错，断言客户端仍发送一个与原 `requestId` 对应的不确定结果。

### 3. 取消任务的迟到回执可能关闭下一任务的连接

- 证据：`src/server/server.ts:330` 在取消结束时登记 stale request；`src/server/server.ts:341` 只在 phase 为 `run` 时消费 stale result；`src/server/server.ts:469` 在 phase 为 `tools` 时把没有 active task 的回执视为协议错误并关闭 WebSocket。
- 触发：任务 A 的工具请求未完成，取消等待 5 秒后结束。用户在同一连接启动任务 B。随后任务 A 的迟到结果到达，此时任务 B 已进入 `tools`。
- 后果：服务端以 1008 关闭连接，任务 B 被无关的旧回执中断。
- 最小修复：在 phase 分派之前按 `sessionId + requestId` 全局消费已登记的 stale result。不要在各 phase 重复维护不同规则。
- 验证：同一连接顺序运行 A、B。A 取消超时，B 开始后注入 A 的迟到结果。断言连接保持，B 继续完成。

### 4. 两条真实模型测试允许未完成状态通过

- 证据：`tests/e2e/real-llm-expense-flow.spec.ts:123` 和 `:160` 只等待页面字段。`tests/e2e/real-llm-expense-flow.spec.ts:127` 和 `:161` 同时接受“填写完成”“协作未完成”和“等待你处理”。第一条还在 `:137` 固定输出 `terminal: ready_for_submit`。
- 触发：模型写对字段后进入 `waiting_user` 或 `failed`。
- 后果：测试通过并被报告为真实模型成功，违反独立完成判据。页面值正确只能证明部分结果，不能证明任务完成。
- 最小修复：统一所有用例的完成 oracle，包括也允许 failed 的 Qwen 用例。完成必须同时满足独立页面值、明确 `ready_for_submit`、未提交和无失败终态。
- 验证：构造“字段正确但 waiting_user”的受控结果。旧断言应通过，新断言应失败。

### 5. 当前权威入口互相冲突

- 证据：`README.md:3` 和 `CONTEXT.md:3` 把 `CURRENT-BASELINE-2026-09.md` 称为当前实现索引。`README.md:146` 和 `:194` 又把 Agent + Gate 对照列为推荐方向。`openspec/README.md:20` 明确 JEV/Gate 已暂挂归档，当前 active change 只有普通 Agent 长任务优化。
- 关联漂移：`openspec/specs/jev-dispatch/spec.md:7` 仍称参数与对象进度位于 active changes；`openspec/roadmap.md:31`、`LESSONS.md:54` 和 `LESSONS.md:72` 指向已经移动的 change 路径。
- 后果：自主开发从不同入口启动时会得到不同任务。执行者可能重建已归档 change、继续暂挂方向或忽略当前 active change。
- 最小修复：根 README 和 CONTEXT 只把 `openspec/README.md`、`project-context.md` 和 `roadmap.md` 定为当前权威。九月基线明确标成历史快照。所有归档 change 链接指向 archive，并说明恢复前需要建立新的 current change。
- 验证：增加 `docs:check`，核对 active change 实际目录、入口清单、Markdown 链接和反引号中的仓库路径。

### 6. 迁移检查和测试配置的版本身份已经失效

- 证据一：`python3 openspec/migration/check.py` 在 `openspec/migration/check.py:21` 失败，因为它把持续更新的 `testing/TCO.md` 当成不可变迁移来源。
- 证据二：`.test-privateer/project.md:9` 记录的提交 `c52587b8ff203284af9dcda52d81a1e9c38e35bf` 在当前 Git 对象库中不存在。
- 证据三：`openspec/changes/agent-long-task-efficiency/tasks.md:24` 和 `:30` 仍把迁移哈希与 checker 验证标为完成。
- 后果：配置无法恢复到声明的来源，迁移检查无法重跑，任务勾选高于当前证据。
- 最小修复：迁移 checker 只哈希冻结的迁移快照，不哈希实时 TCO。Test Privateer 配置记录可解析 HEAD、工作树 manifest 或已提交报告身份。依赖失效时，相关任务恢复为待验证。
- 验证：在 TCO 合法更新后运行 checker 仍应通过；配置中的提交必须能被 `git cat-file -e` 解析。

### 7. 当前工作区需要明确增量交付边界

- 证据：当前同时有 31 个修改、306 个删除和 377 个未跟踪文件。删除主要位于 `docs/validation` 和 `openspec/changes`，未跟踪文件又包含压缩归档、产品测试、脚本、OpenSpec 归档和本次修复。
- 后果：需区分产品行为、证据归档、文档迁移和测试修复。归档已验证通过，不能据脏树数量推断证据丢失或交付不可信。
- 最小修复：记录初态与本轮源码身份，按主题审查增量。共享文件存在冲突时再隔离 checkout；已有工作区不做破坏性重置。
- 验证：每个 change 的交付检查必须证明 diff 只包含该 change 的允许路径，或者列出经过确认的共享文件。

## 应当修复

### 8. 批次停止位置有两种含义

- 证据：`src/web/sdk-runtime/PageRuntime.ts:537` 把 `stoppedAt` 写成已产生结果的数量。`src/server/agent.ts:2443` 把它当零基索引再加一。Gate 分支在 `src/server/agent.ts:1673` 又使用 `1` 表示第一项处理后停止。
- 后果：第二项失败可能显示成“第 3 项停止”。统计和恢复也无法确定该字段是索引、尝试数还是下一项位置。
- 最小修复：在协议中定义唯一语义。推荐零基失败或停止索引。生产者写索引，用户文案统一加一。
- 验证：覆盖第一项失败、第二项失败和 Gate 阻止后续三种情况。

### 9. 默认验证未包含确定性 P0，且没有 CI 门禁

- 证据：原 `verify` 只运行单测、构建和默认 E2E，Playwright 默认排除 P0；审计时没有 CI 配置。
- 勘误：discovery 机械检查和 matrix 任务可拥有独立分母，未找到应相加的合同，因此不更改计数。
- 结果：原默认列表186项不包含 P0 与真实模型；独立 P0 阈值入口需被完整工程门禁显式调用。
- 最小修复：新增不调用真实模型的 `verify:contract`，包含默认回归和确定性 P0；CI 复用此入口，真实模型保持显式执行。
- 验证：CI 计划中必须出现 P0 spec；未执行 P0 时门禁失败，而不是显示全绿。

### 10. Candidate 投影重复事实并保留所有历史修改

- 证据：`src/server/context-projector.ts:132` 将摘要事务放入 `transactions`，随后又把相同完整对象复制到 `completedTransactions` 和 `unknownDispatches`。`src/server/workspace-journal.ts:233` 返回全部历史修改，`src/server/context-projector.ts:166` 将它们标为 `activeUserModifications`。
- 触发：长任务有多个完成事务，或同一字段被连续修改两次。
- 后果：摘要重复抵消 token 优化。被后续修改取代的旧要求仍可能被模型看作当前有效要求。
- 反证：Candidate 默认关闭，因此当前 baseline 不受影响。真实 token 和完整任务对照仍是开放任务。
- 最小修复：每个事务只序列化一次，分类字段代替复制数组。修改事实只保留具备任务版本和适用对象的当前记录；无法安全判断取代关系时，不单独声明“active”。
- 验证：同字段相反修改、不同字段连续修改和未知派发各有反例；同一 source sequence 只能序列化一次。

### 11. Shared Runtime 保留了一条无法闭环的候选确认协议

- 证据：`src/shared/runtime-protocol.ts:164` 和 `:245` 定义 `user.confirmation` 与 `candidate.request`。`src/web/sdk-runtime/iife-entry.ts:136` 和 `RuntimeClient.ts:145` 实现 UI 与回传。服务端没有发送 `candidate.request` 的入口，`tests/agent.test.ts:2571` 又明确要求服务端拒绝 `user.confirmation`。
- 后果：协议和 UI 暗示能力可用，实际一旦触发就断开连接。维护者还需同时理解 `candidate.request` 与现行 `user.question` 两套用户选择机制。
- 最小修复：若当前合同不需要候选确认，删除消息、`confirm()` 和对应 UI 测试。若仍需要，先补现行合同、服务端待确认状态和过期规则。
- 验证：Shared 协议中的每个双向消息都必须有生产者、消费者和至少一个闭环测试。

### 12. 旧 JEV Controller 仍嵌在 AgentCore

- 证据：`src/server/agent.ts:2139` 在 JEV 模式直接进入 `runLocalJev()`，因此后面的 `jevEvaluate` 分支无法由正式 `run()` 进入。`createRun()` 在 `src/server/agent.ts:997` 仍同时初始化 `localJevState` 和旧 `jevState`。旧 Controller 由测试和 benchmark 直接消费。
- 后果：正式 Runtime 持有两套 JEV 状态和恢复分支。`agent.ts` 已达 3,291 行，旧 `jev-fill-controller.ts` 为 2,658 行。维护者很难判断哪套状态控制正式行为。
- 最小修复：从 AgentCore 移除正式入口不可达的旧初始化、恢复和分支。仍需实验时，把旧 Controller、TaskMaterial、benchmark 和对应测试放到明确实验边界。
- 验证：Agent、JEV、scripted 三模式只初始化本模式状态。实验入口单独运行。

### 13. Adapter 的单动作与批动作走不同路径

- 证据：`src/web/sdk-runtime/PageRuntime.ts:502` 的单动作会调用 `adapter.plan()`；`:522` 的批动作直接调用 `executeCore()`。`src/web/sdk-runtime/DomObservation.ts:567` 的 `adapter.supplement()` 异常也会击穿整个观察。
- 后果：需要 Adapter 拆分原语的控件可能单动作成功、批动作失败。Adapter 观察故障会让 Generic 观察一起不可用。
- 限制：真实 Maycur Adapter 尚未交付。当前结论是合同和调用链缺口，不是已复现的真实页面故障。
- 最小修复：单动作和批动作共享同一 Adapter 执行入口。派发前 Adapter 失败可禁用本实例 Adapter 并回到 Generic；派发后不得重放。
- 验证：批次调用 `plan()`，`supplement()` 抛错后 Generic 观察仍可用。

### 14. TCO 已变成第二份运行历史

- 证据：`testing/TCO.md` 有 385 行、179 个日期文本和大量逐轮执行数字。文件顶部同时出现“规划中”“已归档”“当前验收状态”和历史“当前可交验收”。
- 规则冲突：Test Privateer 的资产规则要求 TCO 保存项目覆盖、长期风险和入口；局部任务和单轮结果留在 change、Run 或报告。
- 后果：自主恢复时搜索“当前”或“下一步”会命中多个时代的状态。维护 TCO 还会持续破坏迁移哈希。
- 最小修复：TCO 只保留一段有日期的当前状态、覆盖地图、长期风险和索引。逐轮数字移到现有报告，TCO 保留链接，不删除历史报告。
- 验证：TCO 中无第二份任务进度表；每个“当前”都位于唯一状态节或有明确截止日期。

### 15. 永久 skip、源码形状测试和无入口文件增加维护噪声

- 证据：`tests/e2e/runtime-demo.spec.ts:231` 至 `:291` 有四条永久 skip。`tests/dev-launcher.test.ts:15` 和 `tests/benchmark/runner.test.ts:7` 多处只检查源码字符串。`src/web/demo-adapter/component-drivers.ts:1` 没有当前源码、测试或构建消费者。`tsc --noUnusedLocals --noUnusedParameters` 还发现 25 个未使用声明，其中包括 `src/server/jev-fill-controller.ts:1607` 的整个未调用方法。
- 后果：全绿结果长期带 4 个 skip，脚本保留字符串即可绕过行为回归，遗留实现看起来仍属于产品。
- 最小修复：删除已经被 Ant Design 替代的 skip 用例，或登记有期限的替代覆盖。脚本主流程至少保留一个真实子进程生命周期测试。删除无消费者文件和确定无用声明。
- 验证：禁止无原因和无期限的 `test.skip`。源代码 unused 检查先对 `src/` 启用，再逐步清理测试。

## 自主开发约束

保留16条规则的有效要求和稳定引用。下一阶段将可机械判断的要求变成检查，消除重复和漂移，不以未经测量的“记忆上限”删减约束。

### 1. 建立一个默认质量入口

新增 `npm run verify:contract`，按固定顺序执行：

1. TypeScript 和 `src/` unused 检查。
2. 单元、契约和构建产物检查。
3. 默认 E2E。
4. 确定性 P0 benchmark。
5. OpenSpec strict。
6. `docs:check`。
7. 证据和配置身份检查。

真实模型、Langfuse 和 Maycur UAT 保持独立显式入口。默认门禁不得调用付费模型或生产数据。

### 2. 把协议规则编码成契约测试

以下规则应由测试保护，不再依赖文字提醒：

- 每个工具请求恰好得到一个同 `requestId` 的结果。
- stale result 在任何 phase 都不会关闭新任务。
- 数字协议字段必须定义单位和索引基准。
- Shared 消息必须有生产者、消费者和闭环测试。
- SDK 日志必须先脱敏。
- JEV evaluator fixture 必须按实际题型生成响应，不在每个 E2E 文件复制协议判断。

### 3. 只保留一个当前状态入口

- `openspec/README.md` 是 active change 的唯一清单。
- `openspec/project-context.md` 是现行架构和裁决顺序。
- `openspec/roadmap.md` 是未交付能力和恢复条件。
- `testing/TCO.md` 是测试覆盖、长期风险和证据入口。
- README 只介绍使用方式并链接上述入口，不重复维护研发优先级。
- 历史报告不再使用无日期的“当前”和“下一步”。

### 4. 保留 Rxx 编号，缩短 AGENTS

历史材料大量引用 R01 至 R16，不应重编号。AGENTS 可以只展示四组门禁，并链接到 LESSONS 的详细证据：

- 变更门禁：R01、R02、R12。
- 决策门禁：R03、R04、R07、R15。
- 运行与恢复门禁：R05、R08、R13、R14。
- 证据门禁：R06、R09、R10、R11、R16。

新增纠错先尝试编码为测试、类型、lint 或脚本。只有无法机械判断的业务裁决才新增文字规则。

### 5. 明确自主任务的改动边界

- 产品代码、测试资产和对应合同可在同一完整修复中交付；无关证据归档须明确区分。
- 自主任务开始时保存 HEAD、允许路径、工作树状态、active change 和验证入口。
- 工作树已有跨范围改动时，先记录初态和写入所有权；存在无法隔离的写入冲突时使用独立 worktree。
- 共享 TCO、配置和 OpenSpec 入口只由一个合成者写入。

### 6. 给实验代码设置明确边界

实验能力必须满足以下一种状态：

- 正式入口可达，并有当前合同和回归。
- 位于显式 experiment 目录或独立脚本入口。
- 归档后从生产模块删除。

历史文档、旧测试或注释不能单独证明生产代码仍应保留。

## 重构候选

以下是注释审计发现的形状问题。它们没有当前行为失败案例，不计入缺陷，不建议在本轮修复。后续触碰对应文件时可以顺手处理。

- `src/shared/agent-decision.ts:26`。schema 兼容注释说明的是 provider JSON Schema 边界，应把兼容规则移动或编码到 `agentDecisionWireSchema`。
- `src/server/context-projector.ts:67`。`projectionVariant` 的默认值掩盖了不同调用方的默认策略。调用方应显式传入 variant。
- `src/web/sdk-runtime/PageRuntime.ts:331`。用可选 DOM 方法猜测运行环境。应收敛成显式的最小环境能力接口。
- `tests/agent-compact-action-space.test.ts:229`。长段夹具叙述代替了自解释构造器。可提取旧 alias 和 stale alias 响应 builder。
- `scripts/benchmark-jev-browser.ts:544`。通过修改证据对象表示用户接受。应返回显式结果对象。

## 验证结果

- `openspec validate --all --strict --no-interactive`：14 项通过，0 失败；1 条 requirement 过长提示。
- `python3 scripts/archive-validation.py verify`：320 个归档校验通过，原始 864.5 MiB，压缩后 78.1 MiB。
- `python3 openspec/migration/check.py`：失败，原因是实时 TCO 哈希变化。
- `npm run test:e2e -- --list`：默认集合 186 项，排除 P0 和真实模型。
- `tsc --noEmit --noUnusedLocals --noUnusedParameters`：发现 25 个未使用声明。该命令不是当前默认门禁。
- `git diff --check`：所检查的源码、测试、规则和文档无空白错误。

## 保留项

以下内容不应因“精简”直接删除：

- M1 Harness。它仍是明确的回归入口。
- JEV 新 local PLAN/Dispatch 实验路径。产品已明确保留实验模式。
- P0 benchmark 和真实模型测试。问题是默认门禁和判定，不是它们没有价值。
- `docs/validation` 的历史失败与原始证据。应归档压缩，不应改写成功。
- R01 至 R16 的稳定编号。可以缩短入口，但不能破坏历史引用。

## 未覆盖

- 没有启动服务或浏览器执行新产品流程。
- 没有运行真实模型、Langfuse 双轨对账或真实 Maycur UAT。
- 没有逐行审阅 612 份 Markdown 或 3,911 个 docs 文件。静态链接扫描产生候选，本报告只采用人工复核过的当前入口问题。
- 没有审计依赖供应链漏洞、部署环境和生产多实例状态，因为当前仓库没有相应交付配置。
- Adapter 和部分 Runtime 异常问题只有静态调用链证据，仍需定向行为测试确认。
