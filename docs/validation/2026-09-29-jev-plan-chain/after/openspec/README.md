# OpenSpec 项目入口

本库已由 OpenSpec 1.13.2 初始化（spec-driven，Codex + Claude，core profile，简体中文）。这是**全项目历史规格迁移**：产品背景、SDK、Agent/协作、模式、观测、JEV 和验证共同进入索引；原文不删除、不改写。历史研究/原始验证记录保留为证据，不机械复制成规范。

阅读顺序：

1. [项目背景与状态边界](project-context.md)：当前架构、来源优先级、文档/实现出入。
2. [项目路线与未完成工作](roadmap.md)：M/I/JEV 原编号、未来能力和待验项。
3. [逐文审阅与迁移总表](migration/README.md)：77份 Superpowers计划/规格的保留、取代、待验、来源与去向；背景文档另列。
4. `specs/*/spec.md`：现行采纳合同；`changes/*`：尚待实现/验证的增量。合同中已知不一致不被隐藏为“已通过”。

## 活跃变更

| change | 交付价值 | 依赖/状态 |
|---|---|---|
| [jev-object-progress-evidence](changes/jev-object-progress-evidence/proposal.md) | 避免串对象、误完成与无谓重做 | [9/28核对](changes/jev-object-progress-evidence/design.md#progress-review)：对象共同读回/oracle及约束修订局部失效已交付（5/8）；真实模型效果与业务验收未闭合 |
| [jev-decision-input-experiments](changes/jev-decision-input-experiments/proposal.md) | 落实当前目标事实、可信进度与近期效果，并验证决策价值 | [确定实施主线](changes/jev-decision-input-experiments/design.md#implementation-decision)：工程与当前约束消费已交付（6/9）；动态入口、完整场景验收仍开放 |
| [jev-recovery-acceptance](changes/jev-recovery-acceptance/proposal.md) | 闭合历史恢复/PLAN/真实任务验证缺口 | [9/28核对](changes/jev-recovery-acceptance/design.md#progress-review)：29份证据/7项文件hash一致；机制复用，完整任务/R6未通过 |

本轮代码与验证证据见[PLAN完整链路修复](../docs/validation/2026-09-29-jev-plan-chain/REPORT.md)：当前范围/中途修订小任务12/12，恢复包完整PLAN评测及业务验收仍为0/10。

其他未完成开发与验证逐条保留在各组 review 的 `open_items`，并在 [未闭合清单](migration/open-items.md) 汇总；未来 M3/M4/I1/I2/M5 不伪造为已完成 archive，也不立即创建几十个无执行优先级的 change。

## 后续工作方式

- 生命周期入口、Codex skills、Claude `/opsx:*` 命令与 CLI 的对应关系见[OpenSpec 路由](project-context.md#openspec-routing)；阶段方法和验收要求见[SDD 开发流程](project-context.md#sdd-development-workflow)。
- 新需求在对应 change 写 proposal → specs delta → design → tasks；Superpowers 的讨论、规划和实施沿用这些路径，不再另建一份互相漂移的执行计划。
- Test Privateer 继续沿 `testing/TCO.md` 与既有 requirements/TCON 维护测试资产；change 链接实际 oracle、执行记录和未验证项。OpenSpec 不替代测试。
- `openspec list`、`openspec list --specs` 查看工作；`openspec status --change <name>` 查看文档依赖；`openspec instructions apply --change <name>` 查看未完成任务。
- `openspec validate --all --strict --no-interactive` 校验规格结构。`status.isComplete` 只代表文档产物齐全，不能作为功能完成证据。
- 实现及相应验收通过后才 sync/archive。迁移时没有执行 archive，没有把77份历史计划伪装成77个成功变更。
- 精简或迁移已采纳条款时，保留适用范围、成立条件、失败出口和至少一个能区分错误实现的 Scenario；在对应审阅记录写明“历史条款 → Requirement → Scenario → 验证入口”。有意取代旧条款须注明新决定和理由，不能只因删掉原文或文件已有去向就视为迁移完成。
- 复用其他 change 的验收矩阵须逐类说明覆盖与差集；任务勾选须有对应版本的实际证据。格式全绿、文档齐全与原文哈希一致均不能证明语义无遗漏。已确认案例见[审计修订追溯](migration/README.md#contract-enrichment-follow-up)。

迁移完整性可重跑 `python openspec/migration/check.py`，检查来源哈希、逐文覆盖、目的地与本地链接。

本次校验记录见 [migration/verification.json](migration/verification.json)。正式来源为 [OpenSpec CLI](https://github.com/Fission-AI/OpenSpec/blob/main/docs/cli.md) 与 [配置说明](https://github.com/Fission-AI/OpenSpec/blob/main/docs/customization.md)；配置规则是工作指导，CLI不会自动证明业务价值或强制真实环境验收。
