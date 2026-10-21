# OpenSpec 项目入口

本库已由 OpenSpec 1.13.2 初始化（spec-driven，Codex + Claude，core profile，简体中文）。这是**全项目历史规格迁移**：产品背景、SDK、Agent/协作、模式、观测、JEV 和验证共同进入索引；原文不删除、不改写。历史研究/原始验证记录保留为证据，不机械复制成规范。

阅读顺序：

1. [项目背景与状态边界](project-context.md)：当前架构、来源优先级、文档/实现出入。
2. [项目路线与未完成工作](roadmap.md)：M/I/JEV 原编号、未来能力和待验项。
3. [逐文审阅与迁移总表](migration/README.md)：77份 Superpowers计划/规格的保留、取代、待验、来源与去向；背景文档另列。
4. `specs/*/spec.md`：现行采纳合同；`changes/*`：尚待实现/验证的增量。合同中已知不一致不被隐藏为“已通过”。

## 未完成变更

| change | 交付价值 | 依赖/状态 |
|---|---|---|
| [agent-long-task-efficiency](changes/agent-long-task-efficiency/proposal.md) | 结合真实长任务 trace，降低普通 Agent 重复上下文与无进展往返的成本，同时保持完整任务正确性 | 新建；实现前先固定 trace 基线及输入表示对照 |
| [recover-agent-hidden-target](changes/recover-agent-hidden-target/proposal.md) | 结构化 Agent 遇到局部视图旧目标时可恢复一次，避免业务进度直接丢失 | 5/6；只差重启日常服务并由用户真实大表单复验 |
| [add-mimo-v2-6-pro-ultraspeed-agent-model](changes/add-mimo-v2-6-pro-ultraspeed-agent-model/proposal.md) | 接入小米 MiMo 模型并验证工具调用、Runtime 与观测边界 | 8/12；机制与 trace 关联修复有红绿证据，真实 Runtime 仍失败，业务采纳开放 |
| [add-qwen3-8-flash-agent-model](changes/add-qwen3-8-flash-agent-model/proposal.md) | 接入百炼 Qwen3.8-Flash 模型并验证协议、观测与受控 Runtime 任务 | 8/8；单字段真实 Runtime 通过，不外推完整报销单收益 |
| [add-glm-5-3-flashx-agent-model](changes/add-glm-5-3-flashx-agent-model/proposal.md) | 接入智谱 GLM-5.3-FlashX 并修复 thinking 与工具绑定兼容 | 13/13；机制层完成，完整业务对照不是本 change 完成声明 |

**2026-10-14 产品方向更新：** JEV 自治填单降级为实验路径；普通 Agent ReAct 是通用填单主路径。Gate 位于 AgentCore 服务端执行边界，浏览器 SDK 不调用模型、不持有密钥、不做业务风险判断。后续 JEV 投入仅基于真实 trace 评估封闭候选排序和局部结果核验，未验证不进入产品。

**2026-10-20 研发优先级更新：** 四个暂挂的 JEV/Gate change 已移入[归档索引](changes/archive/README.md)，原任务状态和失败证据保持不变，delta spec 未同步到现行主规格。当前先提升普通 Agent ReAct 的填单速率和稳定性，再根据完整任务证据决定是否恢复 JEV/Gate 工作。归档不改变产品运行时的模式或 Gate 开关；`recover-agent-hidden-target` 等非 JEV change 不受影响。

**2026-10-10 更新仅为规划。** PLAN局部任务→JEV工具循环→SDK读回是已确认待实施方向；主规格仍为基线，变更delta明确替代旧三表/patch及固定题型路径。原八类/十二类/R6门槛不降低，Bocha为真实验收provider。各tasks当前清单为执行入口，折叠历史保留原编号/当时状态和失败记录；完成数不是新架构开发百分比。未修改产品代码或重启服务。

**2026-10-10实施续行：** 已交付局部PLAN模块、原语适配与controller局部工具入口、Score/Noul消费及操作后核对（扩展真实局部6/12，入口及约束核验仍失败）；[最新验证报告](../docs/validation/2026-10-10-jev-route-outcome/REPORT.md)区分真实provider、SDK边界与尚未完成的全链验收。上一段是文档修订时的规划状态；当前已修改局部产品代码，但未切换实时入口或重启，整项完成数不变。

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
