# OpenSpec 项目入口

本库已由 OpenSpec 1.13.2 初始化（spec-driven，Codex + Claude，core profile，简体中文）。这是**全项目历史规格迁移**：产品背景、SDK、Agent/协作、模式、观测、JEV 和验证共同进入索引；原文不删除、不改写。历史研究/原始验证记录保留为证据，不机械复制成规范。

阅读顺序：

1. [项目背景与状态边界](project-context.md)：当前架构、来源优先级、文档/实现出入。
2. [项目路线与未完成工作](roadmap.md)：M/I/JEV 原编号、未来能力和待验项。
3. [逐文审阅与迁移总表](migration/README.md)：77份 Superpowers计划/规格的保留、取代、待验、来源与去向；背景文档另列。
4. `specs/*/spec.md`：现行采纳合同；`changes/*`：尚待实现/验证的增量。合同中已知不一致不被隐藏为“已通过”。

## 未完成变更

当前活动变更（以 `openspec list` 为准）：暂无。

**2026-12-09 `maycur-web-adapter-spike` 归档：** [`maycur-web-adapter-spike`](changes/archive/2026-12-09-maycur-web-adapter-spike/proposal.md)（9/9）已按用户确认同步至 `maycur-web-adapter`、`execution-observability`、`page-observation-execution` 与 `sdk-bootstrap` 主规格并移入[归档索引](changes/archive/README.md)；真实每刻 Web（`ng` 旗舰版）Generic vs Adapter 对照报告见 [`docs/validation/2026-12-maycur-web-adapter-spike/REPORT.md`](../docs/validation/2026-12-maycur-web-adapter-spike/REPORT.md)。M3-B App/H5、其他产品线（`pms`/`aiaudit`）、国际城市 Tab、附件上传及 M4 仍保持开放边界。

**2026-12-08 `pi-agent-skill-runtime` 归档：** [`pi-agent-skill-runtime`](changes/archive/2026-12-08-pi-agent-skill-runtime/proposal.md)（10/10）已按用户确认同步至 `agent-execution` 与 `skill-runtime` 主规格并移入[归档索引](changes/archive/README.md)；真实每刻 Web 差旅验收报告与 `@langchain/*` 依赖评估见 [`docs/validation/2026-12-pi-agent-skill-runtime/REPORT.md`](../docs/validation/2026-12-pi-agent-skill-runtime/REPORT.md)。该归档不替代 M3 真实 Maycur Web/App/H5 Adapter 验收或 M4 效率基线验收。

**2026-12-07 归档更新：** `audit-quality-remediation`（19/19）、`agent-long-task-efficiency`（13/16，delta 已同步 `agent-execution` 主规格）与 `preserve-active-calendar-projection`（7/10，delta 已同步 `agent-execution` 与 `page-observation-execution` 主规格）已按用户确认移入[归档索引](changes/archive/README.md)。归档保留未勾选的真实模型/性能门槛/原业务 UAT 任务，不表示默认开关已切换或所有业务验收已关闭。

**2026-10-14 产品方向更新：** JEV 自治填单降级为实验路径；普通 Agent ReAct 是通用填单主路径。Gate 位于 AgentCore 服务端执行边界，浏览器 SDK 不调用模型、不持有密钥、不做业务风险判断。后续 JEV 投入仅基于真实 trace 评估封闭候选排序和局部结果核验，未验证不进入产品。

**2026-10-20 研发优先级更新：** 四个暂挂的 JEV/Gate change 已移入[归档索引](changes/archive/README.md)，原任务状态和失败证据保持不变，delta spec 未同步到现行主规格。当前先提升普通 Agent ReAct 的填单速率和稳定性，再根据完整任务证据决定是否恢复 JEV/Gate 工作。归档不改变产品运行时的模式或 Gate 开关；`recover-agent-hidden-target` 等非 JEV change 不受影响。

**2026-10-21 模型接入归档：** GLM-5.3-FlashX、MiMo v2.6 Pro Ultraspeed 与 Qwen3.8-Flash 三个接入 change 已移入[归档索引](changes/archive/README.md)，其已采纳 delta 已同步到 `runtime-mode-isolation` 主规格。MiMo 归档时仍有 4 项真实 Runtime、业务结果与远端 trace 验证未完成，原复选框和失败结论保持不变；归档不表示 MiMo 业务采纳通过。

**2026-10-21 隐藏目标恢复归档：** `recover-agent-hidden-target` 已按用户决定移入[归档索引](changes/archive/README.md)，其已采纳 delta 已同步到 `agent-execution` 主规格。归档时进度为 5/6；日常服务重启核对和用户真实大表单复验仍未执行，不因归档视为通过。

**2026-12-08 JEV 与 JEV Gate 运行时移除：** 按用户确认，已移除 `src/server/jev-*.ts`、JEV 模式与 JEV Gate 运行时代码、前端配置开关、JEV 环境变量及 JEV 专用测试与基准脚本；高副作用拦截保留宿主显式 `requiresUserAuthorization` 声明与普通 Agent `ask_user` 确认，防重复保留确定性守卫。历史研究、验证报告与归档 change 保持完整不删除。

**2026-12-08 普通 Agent 投影默认启用：** 按用户确认，普通 Agent 的宿主事务摘要/按需页面投影与通用活动交互区域投影均已默认启用并移除实验环境变量开关；摘要异常时仍保留代码内基础投影回退，且不影响 Scripted 分支或 SDK 协议。历史实验记录保留于[归档索引](changes/archive/README.md)。

**2026-10-10 历史记录：** 当日先修订局部 PLAN/JEV 工具循环规划，随后实施局部模块、原语适配和操作后核对。扩展真实局部任务通过 6/12，入口及约束核验仍失败；当时未切换日常入口或重启服务。[当轮报告](../docs/validation/2026-10-10-jev-route-outcome/REPORT.md)保留真实 provider、SDK 边界及全链验收的区别，原八类/十二类/R6 门槛未降低。该方向已按 2026-10-20 决定[暂挂归档](changes/archive/README.md)，不是当前开发任务。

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
