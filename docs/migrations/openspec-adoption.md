# OpenSpec 引入与历史 Superpowers 文档迁移

日期：2026-09-28。结论：采用本仓库内的 OpenSpec `spec-driven`，先迁当前活跃 JEV 工作和所依赖的能力契约，再按需迁历史。保留 Superpowers 的讨论、TDD和审阅能力；OpenSpec 作为新工作的唯一规格与任务入口。

本轮是调研与临时目录演练。当前项目尚未执行 init，业务代码、服务和历史文档未被迁移或重启。示范包位于 [openspec-preview](./openspec-preview/README.md)，不是已生效规格。

## 1. 已核实的环境与问题

- 当前CLI：`/opt/homebrew/bin/openspec`，`openspec --version` 返回 `1.13.2`。已安装，不需要重复安装/升级，不把CLI加入应用运行依赖。
- 当前仓库没有 `openspec/`，也没有仓库级 `.agents/skills/` 或 `.claude/skills/`。用户提供的AGENTS规则继续有效，不能因根目录没有AGENTS.md就忽略。
- 历史有31份 `docs/superpowers/specs/*.md`、46份 `docs/superpowers/plans/*.md`。完整枚举见 [迁移盘点](./openspec-legacy-inventory.json)。盘点记录标题与checkbox统计，**没有据此判完成**。
- `CONTEXT.md`与`CURRENT-BASELINE-2026-09.md`仍含较早行为/状态说明，和9月28日JEV工作存在时点差异。例如基线的9月22日注记写“尚未实现/验证”，后续记录已有实施证据。这证明需要核对，不代表直接选择日期最新的一份覆盖全部约定。
- 无官方“把Superpowers历史计划自动语义转换”的命令已被本轮证实。`init`安装目录与工作流；内容梳理、冲突消解和验收关联仍需我们完成。

## 2. 初始化方式与实际演练

在仓库根目录拟执行：

```sh
openspec --version
openspec init --tools codex,claude --profile core --language 简体中文 --no-animation
```

不使用`--tools all`，不修改全局profile，不使用会清理旧布局的`--force`。本轮已在新建临时目录执行同参数命令，退出码0，生成：

```text
openspec/
  config.yaml
  specs/
  changes/archive/
.agents/skills/openspec-*/       # Codex的6个core工作流skills
.agents/skills/.openspec-target
.claude/skills/openspec-*/       # Claude Code的6个core工作流skills
.claude/commands/opsx/           # Claude Code对应命令
```

core包括propose、explore、apply、update、sync、archive。Codex使用skills，CLI明确跳过Codex commands；Claude使用`/opsx:propose`等命令。安装后按客户端提示重新加载技能/重启客户端，不需要为文档框架重启业务服务。`verify`不是本次core初始化生成的skill；CLI `validate`也不等于产品验证。

官方依据：[初始化](https://openspec.dev/docs/setup)、[CLI](https://github.com/Fission-AI/OpenSpec/blob/main/docs/cli.md)、[工具支持](https://github.com/Fission-AI/OpenSpec/blob/main/docs/supported-tools.md)。命令与文件结果以本机1.13.2演练为准，不假设未来main永远相同。

初始化后使用项目`openspec/config.yaml`的context/rules加入约束，示范见[候选配置](./openspec-preview/openspec/config.yaml)。先用默认schema；仅当实际证明默认产物无法承载流程时才fork schema。社区`superpowers-bridge`确有官方文档入口，但本轮没有审计其实现，不安装额外桥接层。

## 3. 各文档只承担一种职责

| 产物 | 保存什么 | 不保存什么 |
|---|---|---|
| `openspec/specs/<capability>/spec.md` | 已采纳的当前行为契约，Requirement与可判定Scenario | 下一版设想、逐文件修改步骤、通过率宣称 |
| `openspec/changes/<change>/proposal.md` | 为什么改、业务价值、范围、影响的capability、原来源与R/TCON映射 | 大段实现代码和所有历史尝试 |
| `changes/<change>/specs/<capability>/spec.md` | 本次行为增量：ADDED/MODIFIED/REMOVED/RENAMED | 尚无依据的“肯定提升”、旧代码所有细节 |
| `changes/<change>/design.md` | 技术作用点、参数来源与取舍、备选、迁移/回退 | 重复抄整份proposal/spec |
| `changes/<change>/tasks.md` | 依赖明确、可执行、每项带验收方式的任务；需求—任务—证据索引 | 仅“优化JEV”大任务，或从旧checkbox盲目继承完成状态 |
| `testing/TCO.md`及现有需求测试资产 | 测试地图、风险、TCON、具体用例及判定依据 | 第二套行为规格或任务勾选状态 |
| `docs/validation/`、原始trace | 实际执行、版本、输入输出、失败和收益证据 | 用计划中的命令代替已运行结果 |
| `docs/superpowers/`历史文件 | 原始讨论、决策沿革、执行记录与来源 | 已迁范围的第二份持续更新任务表 |

规格是规范性契约，不是“代码现状都正确”的说明书：已采纳规则若有已知缺陷，保留规则并关联未解决缺陷/修复change与缺口证据；不能将bug合理化成新规则。尚未采纳或尚未交付的新能力先留active change，不伪装当前已具备。迁移文档不构成一次新的功能交付。

## 4. 历史文件如何转，状态如何保真

按**能力和需求条目**转换，不按文件一一复制。一个旧文件可拆到多个产物；多份反复演进的旧文件应合成一份当前契约与一个未完成变更。

| 旧内容 | 迁移去向 | 核对与保留规则 |
|---|---|---|
| 有效设计中的行为约束 | 当前capability spec或active delta | 对照用户已确认约束、源码和执行证据；每条给可观察情景 |
| 原计划中的未完成业务结果 | active change的proposal/delta | 保留原JEV-R与TCON编号，change名是工作容器而非里程碑重编号 |
| 参数表、技术取舍、备选方案 | design | 保留业务依据；待比较项仍为实验，不写成所有参数必须上线 |
| 步骤与命令 | tasks | 拆成可验证纵向切片；每项写依赖、范围、完成检查和证据出口 |
| 已勾选任务 | 先核证据，再决定是否需要新任务 | 区分“已有实现”“本轮已验证”“历史测试通过”；不机械复制[x]，也不把已完成实现重复列为未实现 |
| 被新约定取代的状态题、SDK业务规则等 | 历史文件与迁移映射的superseded说明 | 不转成当前spec，也不删除原始调查证据 |
| 原始失败trace和研究 | 保持原位置，proposal/design引用 | 研究只能支持假设；trace链接不得携带密钥 |
| 有争议或无法确认的规则 | 迁移映射中的待核实项 | 标明冲突来源与影响，不猜成规范；阻塞相关切片，不阻塞无关能力迁移 |

迁移清单逐条至少记录：旧文件/章节 → 当前有效判断及依据 → 新capability/Requirement或change/task → 既有TCON → 证据/缺口。旧标识与新Requirement稳定名称同时保留，不新建一个平行编号体系。原始盘点中的所有文件都要有去向：迁移、历史保留、待核实或范围外，不能悄悄遗漏。

首批能力候选：`runtime-mode-isolation`、`page-observation-execution`、`jev-task-material`、`jev-dispatch`、`action-gate`、`execution-observability`、`task-lifecycle`。这是目录建议，正式创建前按内容确认边界，不为了凑齐目录生成空规格。

## 5. JEV迁移的具体安排

来源主线：9月23日PLAN/Gate/Dispatch边界 → 9月24日多方案与R工作包 → 9月28日恢复/PLAN评测及其实施证据 → 9月28日参数业务价值方案。日期只是索引，冲突按具体规则和用户后续明确约定解决。

| 拟建change | 业务出口与原编号 | 与其他切片的关系 |
|---|---|---|
| `jev-object-progress-evidence`（首个示范） | 同名多对象不串写、不凭模糊匹配跳过未完成项；R2/R4，TCON-JEV-02/03/05/09 | 包含所需对象/读回共同依据及进度投影；先确认这个依据，才允许后续依赖可信进度裁剪 |
| `jev-decision-context-efficiency` | 相关值/近期结果与管理字段精简，验证正确性、停滞与成本；R4/R5，TCON-JEV-06/07/10/12 | 已绑定对象的进度压缩依赖前项；纯管理字段移出可以独立试验。每项实验可决定不采用 |
| `jev-decision-question-evaluation`（有证据再启动） | 拒选、分页与A/B题型不误采纳、不无谓停滞；R2/R4/R5 | 使用固定、充分证据基线；不与降阈值或候选剪枝同时改变 |

这三项不是要求立刻并行创建并开发。只激活首个真实要推进的change；其他先在迁移映射保持排期。旧恢复/PLAN工作按已实现与待补证拆开：仍有独立恢复缺陷时保留独立change；没有新实现缺口则只建立必要验收任务，不能重复实现或因历史曾全绿就归档。

已准备首个[完整示范变更包](./openspec-preview/openspec/changes/jev-object-progress-evidence/proposal.md)，含proposal、delta specs、design、tasks。示范只提取相关范围，未把整个JEV优化计划压成一个巨大change。正式迁移若`jev-dispatch`已有同名Requirement，则以完整旧块为基线改成MODIFIED；不能照搬示范的ADDED导致重复定义。

## 6. 规格与任务颗粒度

一个Requirement描述一个可独立判定的行为；Scenario给触发条件与可观察结果。错误路径、相邻正常场景和允许的替代顺序必须表达，不能只列happy path。SDK success、模型done或confidence不是填单正确的唯一判定依据。

一个task可以在一个工作会话内完成并检查，按业务切片组织：反例/正常例 → 共同作用点修复 → 对应验证与文档。单测不证明模型有效，真实模型不证明真实业务正确，任务证据分层标注。不要拆成“改字段、改提示词、补测试”三个互不闭环任务，也不让所有验证堆到最后。

要求每项task关联具体Requirement/Scenario、旧TCON和业务结果；design保存精确文件/函数，spec不绑定内部函数名。OpenSpec本地task的1.1只是文件内顺序号，原JEV-R与TCON身份不被它替换。

## 7. 与Superpowers、Ponytail和测试流程的配合

OpenSpec负责产物与变更状态；Superpowers负责澄清、设计方法、TDD和审阅；Ponytail约束实现复杂度；test-privateer负责风险、oracle、实验和证据。ask-matt负责路由，无需另建第二套tickets或规划目录。

正式引入时在仓库规则和OpenSpec context明确：已迁范围的设计写入该change的design.md，实施计划写入tasks.md；不再同时维护一份`docs/superpowers/plans`活动计划。历史文件只追加迁移入口/取代关系，原内容保留。尚未迁移的能力仍使用已有入口，避免宣称全仓已完成切换。

默认schema加项目rules先约束：proposal必须有业务收益和非目标；spec必须有可判定场景及来源；tasks必须有依赖/验收/证据；归档前须检查实际结果、未解决项与回归影响。**这些rules是给Agent的指令，不是CLI强制业务门禁。**若后续仍出现漏项，再考虑小型自动检查或定制schema，不一开始安装新治理框架。

## 8. 校验、归档与避免双真相

```sh
openspec list --specs
openspec new change jev-object-progress-evidence --schema spec-driven
openspec instructions proposal --change jev-object-progress-evidence --json
# 编写proposal、spec delta、design、tasks后：
openspec validate jev-object-progress-evidence --strict --no-interactive
openspec status --change jev-object-progress-evidence --json
openspec validate --all --strict --no-interactive
```

`new change`创建变更容器，文档内容仍需生成/编写。`status`的artifact done表示文件齐全；tasks全勾选也只是状态声明；`validate`主要检验格式/结构，不运行产品测试、不证明需求正确或收益达标。

本轮演练实际观察到：严格校验1个change通过、0个主规格参与校验；`status`返回`isPlanningComplete=true`及`isComplete=true`，但只读的`instructions apply`同时返回7项任务、完成0项。因此迁移后的自动化或汇总不能用`status.isComplete`当“开发完成”。原始命令、退出码与输出保存在[演练记录](./openspec-preview-validation.json)。

归档前逐Requirement对账：实际源码/运行版本、对应测试层与结果、失败/延期、业务收益、模式回归。不可通过`--skip-validation`或仅把checkbox勾满绕过未解决核心行为。若实验决定不采用，记录结论，移除未实施的行为delta或改为实际交付范围后再校验；不能归档一个仍承诺未实现功能的delta。

归档/同步会更新主规格，不能为了目录整洁提前sync候选行为。已核验的既有能力做一次明确的baseline导入，不伪造77个“历史变更已验收归档”。只有本次真实完成的change进入OpenSpec archive；原Superpowers文件继续作为历史证据。

## 9. 最小实施批次与本轮边界

1. 在当前仓库执行已经演练的init；补项目config、最短工作入口规则；不改业务依赖或全局profile。
2. 核对JEV及共享边界，形成首批capability基线和旧文档到Requirement/证据的映射；冲突逐条记录，不默认全部历史已完成。
3. 将首个示范转为正式active change，按真实基线调整ADDED/MODIFIED，复核任务和TCON；运行strict validation与静态契约链审查。
4. 继续从这个change实施JEV优化。各任务拿到对应证据才更新状态；收益没有证实时保留实验/未完成边界。
5. 其余历史随能力被触及时迁移；最终映射77份文件去向，不一次性创造几十个空change。

本轮已完成：官方与本机CLI核对、77份文档盘点、临时init演练、示范变更转换与CLI校验。已按checking-solutions的SDD契约链自校：意图、行为场景、技术作用点、任务和证据出口均能对应；暂不宣称示范即为可直接执行的最终任务包，正式迁移仍须核对当前基线并补齐运行样本。未完成：当前仓库初始化、历史逐条语义核对、正式baseline导入、业务实现与真实模型测试。示范的结构通过不能替代这些工作。下一步范围已经具体化为上述批次1～3，无需安装新CLI或另建Spec平台。
