# 项目背景、决策边界与实现事实

历史迁移日期为 2026-09-28，该轮仅做文档与工具接入。本页持续维护架构与来源裁决；活动变更只在[项目入口](README.md)列举，未交付能力见[路线图](roadmap.md)。冻结来源与持续维护文档的身份分别记录在[迁移总表](migration/README.md)，历史迁移结论不表示后续产品验收。

## 用户与成功定义

面向以自然语言提出页面操作需求的普通员工，支持信息零散、缺失、途中补充和修改。交付应减少填错对象/字段、漏明细、重复创建、返工与等待；正确性优先，然后比较含PLAN/patch/Dispatch/Gate/失败重试的每正确任务成本和总耗时。JEV调用更多、confidence更高、单测通过都不是用户目标。

项目保留嵌入宿主GUI与独立标准表单两条路线。当前实现重点是前者的独立Demo和通用页面操作；Managed Form、真实Maycur适配、App/H5、语音等范围见 roadmap。

## 历史 JEV 局部任务设计（2026-10-10；2026-10-14 已收缩）

> 2026-10-14 裁决后，JEV 自治填单和 Gate 不再是当前主路径开发方向。相关工作包已按 2026-10-20 决定归档，入口见[归档索引](changes/archive/README.md)：[简化 PLAN](changes/archive/2026-10-20-jev-recovery-acceptance/design.md#local-plan-design)、[JEV 工具循环](changes/archive/2026-10-20-jev-decision-input-experiments/design.md#local-tool-design)、[跨批次证据](changes/archive/2026-10-20-jev-object-progress-evidence/design.md#batch-evidence-design)、[Agent + Gate](changes/archive/2026-10-20-agent-gate-primary-mode/proposal.md)。普通 Agent ReAct 提速由 [agent-long-task-efficiency](changes/archive/2026-12-07-agent-long-task-efficiency/proposal.md) 跟踪（已归档）。

历史设计内容：PLAN输出当前观察target、独立intent、可选value/constraints；宿主生成身份和版本。JEV先选工具再组参数，非机械语义判断交JEV；内容/新理解/批后全局复核回同一PLAN，普通Agent原ReAct、scripted和独立Gate保持边界。它曾计划取代旧“模型三层引用材料/无瞬态target/全目标patch/宿主固定题型”路径；实际失败与开放证据保留在各 change 和 validation 报告。`TaskMaterial` 现仅服务独立 `JevFillController` 实验、直接测试和 benchmark，不是普通 Agent 运行时能力；不强制新 PLAN 继续生成它。原十二类、八类、R6与业务目标继续作为历史验收口径，不因方向收缩关闭。

## 当前职责

| 层/模式 | 责任 | 保留边界 |
|---|---|---|
| AgentCore/普通Agent | 原ReAct观察、工具决策、状态编排和用户协作 | 不被强制改为JEV PLAN+Dispatch，不改其prompt作为JEV实验的一部分 |
| JEV PLAN | 理解用户、对象目标、备值、gap、依赖与局部patch | 不生成瞬态句柄/点击脚本，不替页面宣告完成；估值遵守用户授权 |
| JEV Dispatch（实验） | 历史实验路径：当前子目标、相关页面事实、封闭动作选择；SDK读回后自治推进 | 已降级为实验路径；不再作为通用填单主路径优化入口，开放证据保留历史change |
| 独立Gate | 开启时三模式动作的风险/重复判断与授权；研发方向已暂挂，保留实验和已有运行配置 | 非Dispatch阶段；不规划、不生成内容、不选择控件；低置信/断服交用户决定当前动作 |
| SDK | 同document通用观察、机械校验、动作、读回、协作UI | 不按业务词推断风险/重复；保留句柄/幂等/显式宿主约束 |
| scripted | 服务端编译业务材料并确定性执行 | 不引入JEV PLAN；启用Gate时可做独立判断 |

正式Runtime由IIFE+Shadow DOM+WebSocket组成，宿主保有真实表单；M1 iframe/SSE/HTTP仅Harness回归。服务端TaskMaterial/PageActionIndex/journal/observer复用，不新建智能SDK或工作流引擎。类型/协议验收与应用真实值/对象保存是不同层。

普通 Agent 的长任务输入优化当前以服务端实验开关隔离：`AGENT_CONTEXT_PROJECTION_VARIANT=candidate` 才启用宿主生成的历史摘要和页面按需投影；默认、`baseline` 和未知值均沿用原模型输入。摘要只从 journal 事实生成，不调用第二个模型；旧事务 target 标记为不可执行，当前动作仍由最新 observation/alias map 校验。该机制通过不等于候选已采纳，真实 provider/完整任务门槛见 `testing/TCO.md`，未达门槛时回滚为 baseline。

## 规范、历史与证据如何裁决

1. 本会话明确决定优先于相冲突的旧设计；本次采纳职责在 specs 中写明。
2. 同一能力看逐文review中的保留/取代理由，**不按文件日期或checkbox自动选真相**。
3. specs 表示目前采纳的可验收合同；实现尚不符合处明确保留缺口，不能把已知bug写成正常行为，也不宣称迁移完成就实现了合同。
4. 已有但待验证的设计/优化进入 active changes 或 roadmap/open_items；已暂挂的对象进度、输入消融保留在归档中。恢复前建立新的 current change 并关联原任务及证据，不将归档或设计自动升级为交付事实。
5. 源码能证明接口/分支存在，不能证明当前业务可用。验证报告必须包含版本、环境、实际调用、独立判定及结果。
6. 研究属于设计依据，不能把别的项目成功或官方能力说明当本产品实测。原始trace/日志不复制入规范，密钥不进入任何迁移产物。

## 已发现的文档/实现差异

| 历史说法 | 本次处理 |
|---|---|
| M2a=协作、M2b=语音 | 保留历史版本，当前沿用零侵入/协作及M5语音路线，不改原文编号 |
| README/CONTEXT称platformAdapter仅占位 | 当前iife-entry调用loadPageAdapter，已有supplement/plan seam；真实Maycur Adapter仍未交付，旧manifest插件API不冒充现行API |
| M1 closeout拒绝裸FormSession | 当前HTTP Harness仍有兼容分支；仅正式Runtime严格run.start，不扩大例外 |
| SDK识别提交/删除等风险词、相同动作必拦 | 被通用SDK+独立Gate用户约定取代；当前Agent仍有连续失败/重复停止分支，需要判断误拦，不能宣布全已清理 |
| 9/22 Gate低置信交主模型/首次自动放行/不能关闭 | 被9/23独立开关、逐动作判断、低置信/断服人工授权和拒绝后重决策取代 |
| Agent零JEV调用 | 限定为无JEV PLAN/Dispatch；Gate开启时可合法调用JEV Gate |
| early unresolved/final_review混入计划或complete/no_match进入动作选项 | 被材料gap局部化、动作/状态分离和有拒选的Dispatch契约取代 |
| 固定2秒、全会话四次PLAN或任意失败自动ReAct | 历史调参不是现行强制业务规则；依技术恢复/语义无进展合同处理 |
| 9/22 CURRENT-BASELINE说未实施、TCO早段说只分析 | 后续实施记录存在；9/28恢复计划记录机制修复与回归，但真实任务验收未通过。按证据层保留，不改写为全部完成或全部未做 |
| PLAN评测文档说runner/候选未实施 | 后续runner和多轮候选实验已存在；active任务先核对版本，不按旧文重复创建；模型语义与任务结果仍有失败 |
| 字节/4近似预算等于tokenizer/硬预算 | 当前仍是估算且存在withinBudget=false；真实长任务/硬门禁保留开放 |
| 历史单元/E2E成功数等于JEV可推广 | 9/28完整任务仍未通过；旧成绩有自己的版本与层次，新参数实验未执行 |

这些差异不因本次迁移自动修复。完整项目开发缺口见 roadmap 与逐文 open_items，尤其焦点/重复误拦、真实页面实体选择、对象保存、长任务、生产鉴权及移动容器不能遗漏。

## SDD development workflow

本节是项目开发流程的唯一细则，适用于新增能力、缺陷修复、Prompt/模型输入变更、重构与验收；`AGENTS.md` 和 `config.yaml` 引用本节。用户已指定以下四组技能作为默认工作方式，无须每条消息重复引用。技能承载方法，OpenSpec 承载项目合同和任务；按本轮阶段加载实际 `SKILL.md`，不逐轮重跑整个流程。

### 技能分工与触发

| 技能入口 | 触发与职责 | 本项目落点 |
|---|---|---|
| `superpowers:using-superpowers` | 按任务选择工程流程：目标/方案不清用 brainstorming；异常用 systematic-debugging；已有计划用 executing-plans；行为变更用 test-driven-development；交付前做代码审查与 verification-before-completion | 使用当前 change 的 proposal/specs/design/tasks；已有决定不重新访谈，不另建平行计划 |
| `ponytail:ponytail` | 设计、实现、修复、重构和代码审查默认 full：先理解调用链，优先复用、标准库和最小共同修复 | 简化实现，不简化已承诺行为、边界校验或必要验证；案例只作证据，不能成为业务硬编码 |
| `ask-matt` | 开始一项开发工作或遇到流程缺口时选择技能路径；已有明确路由则沿用 | `/to-spec`、`/to-tickets`、`/implement` 的产物职责分别映射到当前 OpenSpec 变更包、tasks 与 apply；复用现有跟踪方式，不另建一套 issue/计划系统 |
| `test-privateer` | 涉及产品行为、测试分析、方案质检、执行或验收时，从当前证据缺口路由 | 从 `testing/TCO.md` 进入已有需求/TCON；异常调查用 investigating-findings，方案用 checking-solutions，Prompt 用 prompt-eval，整体 Agent 用 agent-eval，结论用 assessing-test-confidence；按需加载，不一律全部执行 |

技能按当前宿主目录或已安装插件发现，不把某个插件缓存版本路径写成项目依赖。`ask-matt`、`test-privateer` 当前用户安装位置为 `~/.agents/skills/<name>/SKILL.md`；插件入口以当前可用技能名为准，旧 `engineering-suite-ponytail` 可映射到已安装的 Ponytail。缺失时先查找；仍不可用则说明缺项，沿本节可执行步骤继续，不假称已使用技能。只有缺项确实阻断当前任务时才停下说明原因。

### OpenSpec routing

OpenSpec 管变更生命周期，前述四组技能提供各阶段的工程与测试方法，两者配合使用。以下六个入口已安装在仓库；操作前读取对应技能，沿用当前 change。用户已明确要继续实现时进入 apply，不退回 explore 或重新 propose。只有 change 无法从上下文唯一确定时才请用户选择。

| 意图 | Codex 技能（可附 change 名） | Claude Code 命令 | 行为与边界 |
|---|---|---|---|
| 调查问题、澄清方案 | [$openspec-explore](../.agents/skills/openspec-explore/SKILL.md) | `/opsx:explore` | 读取实现与证据、讨论合同；探索本身不代表获得实现授权 |
| 创建新变更及方案 | [$openspec-propose](../.agents/skills/openspec-propose/SKILL.md) | `/opsx:propose` | 按 schema 依赖生成 proposal/spec delta/design/tasks；产物齐全只表示具备实施材料 |
| 将新决定补入现有变更 | [$openspec-update-change](../.agents/skills/openspec-update-change/SKILL.md) | `/opsx:update` | 同步受影响的现有产物及任务状态，不直接改产品代码；缺少的产物按 status/instructions 补齐 |
| 开始或继续实施 | [$openspec-apply-change](../.agents/skills/openspec-apply-change/SKILL.md) | `/opsx:apply` | 读取 apply instructions 和依赖材料，按 tasks 实施、验证并回填证据；遇合同变化先更新同一包 |
| 把增量合同合入主规格 | [$openspec-sync-specs](../.agents/skills/openspec-sync-specs/SKILL.md) | `/opsx:sync` | 逐条合并 delta，保留未涉及的条款/场景；变更仍保持 active，按本项目证据要求判断是否适合同步 |
| 完成变更并归档 | [$openspec-archive-change](../.agents/skills/openspec-archive-change/SKILL.md) | `/opsx:archive` | 核对任务、验收与 delta 同步状态后归档；开放任务不能被归档动作伪装为完成 |

**CLI 是取上下文和执行结构检查的工具，不是上述技能的同名替代命令。** 以下为当前已安装 CLI 的常用入口，在仓库根目录执行：

```bash
openspec context --json
openspec list --json
openspec list --specs
openspec status --change <name> --json
openspec instructions <artifact-id> --change <name> --json
openspec instructions apply --change <name> --json
openspec validate <name> --strict --no-interactive
openspec validate --all --strict --no-interactive
```

- `context/list` 确认实际 root；`status` 确认 schema、依赖与产物路径；`instructions` 读取本次模板、规则和依赖，不能只凭记忆写文件。使用返回路径；本项目当前为仓库内 `openspec/`，若显式选择 store 则沿该技能保持相同 `--store`。
- 创建变更容器用 `openspec new change <name>`，随后按 instructions 写产物；该命令不会自动替你生成完整方案。已初始化的项目不重复 `openspec init`。
- `$openspec-update-change` / `/opsx:update` 更新方案；shell 的 `openspec update` 刷新工具生成的指令文件，**不是更新变更方案**。当前 CLI 没有 `openspec apply`、`openspec sync` 或 `openspec verify` 子命令；本项目也未安装 verify skill，真实验收沿 Test Privateer 和前述证据要求执行。
- `openspec archive <name>` 是会归档并处理主规格的写操作，不是验收命令；通过 archive skill 核对实际同步方案和验收后再操作。遵循当前用户授权，不因方法切换重复确认已授权事项；只请求尚缺的决定或必要授权。

### 开发顺序与阶段出口

1. **接续事实。** 先读当前 change、相关能力 spec、TCO 与最新验证记录，核对工作区已有实现和用户后续决定。明确本轮问题、业务价值、范围与未知；已有授权和结论沿用。只询问会改变行为或范围、且无法自行取证的事项。
2. **形成可执行合同。** 新增/改变产品行为时，在同一 change 维护 proposal → spec delta → design → tasks。proposal 关联用户问题与来源；spec 写可独立判定的行为和失败出口；design 指明实际代码入口、状态所有者、完整调用/恢复链、复用点和撤回方式。修复既有合同可沿用原 spec，补失败证据与任务；纯文档勘误/流程补充不强制新建产品 change。
3. **把任务拆到可验收。** 每项 task 写明对应 Requirement/Scenario、适用的原 TCON、依赖、修改入口、输入/输出或状态变化、可运行验证和完成条件。研究/对比任务与确定实施任务分开；尚未知的结论列为待验证假设，不能让实施者自行发明规则。进入实施前用 checking-solutions 检查“问题 → 作用点 → 行为 → 证据”，SDD 使用其契约链检查。
4. **按证据修复与实施。** 对缺陷先保留能失败的复现/模型输入，再沿真实调用链定位共同原因；用最小回归证明修复前后差异。复用现有测试工具；机制、消费者、模式隔离都需覆盖受影响路径。用户新决定改变合同时先同步 change，再继续已授权实施；不能通过缩小原承诺、降低阈值或改预期让测试变绿。
5. **核对完整业务结果。** 根据变更风险选择单元/集成、真实浏览器、真实模型和业务环境验证。模型决策或页面执行变更必须取得适用的真实链路证据，不能用手工理想 PLAN、mock 返回或 controller 自报完成代替自然语言起跑的任务验收。独立读取页面/应用产物，检查正确对象、值、用户要求的保存/结束状态，以及不应出现的额外操作；用正常邻例、反例和数据/顺序变形区分共同修复与案例耦合。
6. **审查、交接与归档。** 按实际 diff 与 spec 审查，并运行适用检查。只有对应完成条件已有证据才勾 task；未通过的完整行为保持未完成。结构校验使用 `openspec validate --all --strict --no-interactive`；涉及迁移文档另跑 `python openspec/migration/check.py`。sync/archive 前对账合同、实现与验收，不用文档齐全替代交付。

### 错题本与规则维护

设计、实现、审查和交付必须遵守 [AGENTS 项目硬规则](../AGENTS.md#lessons-and-recurring-mistakes)。[LESSONS.md](../LESSONS.md) 按“规则 → 原因 → 证据”保留来源；纠错更新及规则升级按其维护流程执行。审查必须指出违反的适用规则和缺失证据，未满足完成条件的任务保持开放；开发进度与验收状态仍由当前 change 和 TCO 管理。

<a id="quality-gates"></a>
### 四组交付门禁

实施前将适用组映射到原 change 的 task、合同及验证入口；交付时登记命令、实际结果和未验证范围。下表是 R01～R16 的执行索引，不取代原约束。自动检查只能证明其覆盖的层，不能替代人工语义审查、真实模型或业务验收。

| 触发 | 必须核对的规则 | 可判定的出口 |
| --- | --- | --- |
| 范围、合同、共享接口或纠错 | R01、R02、R12 | 对应 change 先更新合同；列出全部受影响调用方及模式；LESSONS 有可执行纠错规则；`openspec validate --all --strict --no-interactive` 通过只证明结构 |
| PLAN、JEV、Gate 或模型输入 | R03、R04、R07、R15 | 来源、题目所需事实和缺失行为可追溯；正常邻例与相反场景通过；真实完整任务、独立 oracle 与采纳阈值分别取证 |
| 运行、恢复、授权和派发 | R05、R08、R13、R14 | 定向行为回归覆盖无进展、部分成功、取消/过期、未知结果和授权单次消费；关联 requestId、派发状态与新观察；适用浏览器与模式回归通过 |
| 修复、观测、指标和交付声明 | R06、R09、R10、R11、R16 | 旧错新对证据、全部尝试、源码/配置身份和实际命令齐全；模型分析双轨对账；指标先证明分母；档案按解压内容哈希核对；迁移执行 `python3 openspec/migration/check.py` |

确定性默认入口为 `npm run verify:contract`，单独检查可用 `npm run typecheck`、`npm run docs:check`、`npm run spec:check`；具体顺序以根 `package.json` 和 `scripts/verify-contract.mjs` 为准。测试与 CI 边界见[测试配置](../.test-privateer/project.md)。质量入口尚未覆盖的规则在原 task 留作明确人工或专项证据项，不能用默认检查全绿自动关闭。

已有脏改动不自动使验证失效。开始时记录 HEAD、允许路径和相关文件哈希；并行任务只写各自路径，共享资产指定一个合成者。只有实际写入冲突或共享运行资源无法隔离时才另建 worktree 或串行，不强制搬离无冲突的已授权工作区。验收绑定相关产物身份，修改使证据失效时重跑受影响检查。

<a id="test-asset-maintenance"></a>
### 开发与测试资产联动

开发、验证或已授权归档交付后，检查是否影响测试资产。需要维护时读取 `~/.agents/skills/test-privateer/references/artifact-routing.md` 的“开发与测试资产联动”。测试入口或治理变化更新 `.test-privateer/project.md`；覆盖、长期风险或已知缺口变化更新 `testing/TCO.md`。局部进度仍留在原 change/Run；无影响不改。保留历史证据、原 M/I/JEV/TCON 编号和验收边界。

当前任务合成者是共享资产维护者，写前核对并发变化；不能写入时交回差异及恢复动作。TCO 结构重整前保留按字节冻结的历史来源并登记哈希；维护入口与冻结来源分别校验，今日快照不得冒充原迁移版本。

### 证据与运行版本

- 当前需求/TCON/测试资产留在 `testing/`，执行报告放 `docs/validation/`；change 的 tasks/design 链接这些产物，不复制出第二套真相。保留历史编号与文件；新结论以有版本的增量记录关联旧证据。
- 报告记录源码版本（dirty 工作区需相关文件 hash）、Prompt/schema/SDK/config、provider/model、环境、命令、原始结果位置、独立判定、全部尝试和失败/未执行项。不得将筛选后的成功样本充当成功率；耗时/成本收益按正确完成的完整任务比较，费用缺失明确标未知。
- 交接分别说明：**工程实现与机制检查、真实模型/浏览器任务、真实业务验收、运行服务版本**。一层通过不能代替下一层；只创建正确记录但未正常结束，仍是完整任务失败。
- 需要用户验收运行版本时，按已有授权重启必要服务，检查健康状态，并记录启动方式、构建/源码身份与冒烟结果。只有完成这些检查才称“新版本已生效”；未重启、未确认加载、仍有已知失败须直接说明。文档修改本身无需重启服务。
- 继续/压缩上下文后，从当前 tasks 和最新证据恢复：已完成、未完成、阻塞、下一动作。缺口影响验收则保持任务开放；授权范围内连续推进，不逐项重复索要确认。新增外部副作用或需要用户决定的范围变化另行说明。

## 证据入口

- [项目 README](../README.md)、[CONTEXT](../CONTEXT.md)、[九月历史基线](../docs/superpowers/CURRENT-BASELINE-2026-09.md)：使用与背景来源，已知过期段以本页裁决表解释。
- [唯一TCO](../testing/TCO.md)：测试地图与原TCON；后续状态结合具体验证报告。
- [9/28恢复验收](../docs/validation/2026-09-28-jev-recovery-acceptance/REPORT.md)：机制、模型和完整任务的不同结论。
- [参数价值方案](../docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)：新实验的业务价值链。
- [迁移总表](migration/README.md)：77份主文档逐份语义审阅；辅助研究/验证文件另有引用目录与审阅范围，未谎称原始日志全部重新验真。
