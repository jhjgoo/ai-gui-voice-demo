@/Users/jianghongjian/.codex/RTK.md

# Project work

For project development, debugging, design, review, and acceptance work, the user has selected **Superpowers, Ponytail, ask-matt, and test-privateer as the default workflow**; repeated @-mentions are not required. Read and follow [the SDD workflow](openspec/project-context.md#sdd-development-workflow), then load the applicable installed skills. Superpowers drives engineering steps, ask-matt routes missing workflow knowledge, Ponytail keeps implementation minimal, and Test Privateer connects business outcomes to independent test evidence. Route by the task; do not run every skill or restart requirements discovery on every turn.

Before implementation, read the current authority chain and apply the [SDD steps](openspec/project-context.md#sdd-development-workflow). For investigate/propose/update/apply/sync/archive, load the installed skill selected by [OpenSpec routing](openspec/project-context.md#openspec-routing); skill calls and CLI commands are distinct. Keep proposal/spec/design/tasks in one change, preserve historical paths, and distinguish structural validation from product acceptance.

Use `testing/TCO.md` as the single test-context entry; keep original M/I/JEV-S/JEV-R/TCON identifiers. Link independent oracles and actual versioned evidence from change tasks; do not mark unexecuted work complete. Known contract/implementation gaps are explicit in OpenSpec migration records. Preserve the dirty workspace and never overwrite unrelated changes.

After development, verification, or authorized archival delivery, apply [test-asset maintenance](openspec/project-context.md#test-asset-maintenance). The current task synthesizer owns shared assets; preserve historical evidence and acceptance boundaries.

# Codebase Knowledge Graph

Prefer codebase-memory-mcp for code discovery: `search_graph`, `trace_path`, `get_code_snippet`, `query_graph`, `get_architecture` (or `search_code` when available). If not indexed, run `index_repository`. Fall back to rg/file reads for literals, configs/non-code documents, or insufficient/stale graph results.

# Architecture

AgentCore owns reasoning and intelligent decisions. SDK owns generic observation, mechanical execution and readback; no business-word risk/repeat rules. Ordinary Agent remains ReAct; historical JEV autonomous fill and JEV Gate runtimes were removed on 2026-12-08 (research and validation records remain archived). See [architecture lessons](LESSONS.md#l05) when changing shared capabilities.

# 技术栈、常用检查与当前基线

- **技术栈**：TypeScript、Node.js（npm）、Vite（Web + IIFE）、WebSocket、Vitest、Playwright、OpenSpec。
- **常用检查**：
  - 确定性全量门禁：`npm run verify:contract`
  - 快速单项检查：`npm run typecheck`、`npm run docs:check`、`npm run spec:check`、`npm test`、`npm run build`、`openspec validate --all --strict --no-interactive`、`git diff --check`
- **当前基线（2026-12）**：JEV 自治填单与 JEV Gate 运行时已于 2026-12-08 彻底移除（历史研究与验证证据保留于归档目录），主线聚焦普通 Agent（ReAct）在大页面/长任务中的正确率与效率。活动变更以 [openspec/README.md](openspec/README.md) 与 `openspec list` 为准；真实模型、Langfuse 双轨对账与原业务页面 UAT 仍为显式开放边界，不得以确定性门禁通过替代。

# 分层测试护栏、活文档防漂移与分支规范

- **分层测试向导护栏**：
  - **小改动 / 边界补丁**：核对 [testing/TCO.md](testing/TCO.md) 受影响节点，先写 RED 再写 GREEN 定向回归，运行 `typecheck`、`docs:check`、`spec:check` 与受影响单元/浏览器测试。
  - **大特性 / 新投影策略 / 新状态机 / 长任务流程**：交付验收前 MUST 走一轮 `/test-privateer` 精简闭环，运行 `npm run verify:contract`，并按对应 change 补齐构建产物实机旅程与必要的真实模型对照证据。
- **活文档防漂移门禁**：在 change 阶段切换（如方案→实施→工程验收）、规格同步或归档前，MUST 同步核对 [README.md](README.md)、[openspec/README.md](openspec/README.md)、[openspec/project-context.md](openspec/project-context.md)、[testing/TCO.md](testing/TCO.md) 与 [.test-privateer/project.md](.test-privateer/project.md)，确保状态声明与 `tasks.md` 事实一致。
- **分支与 Worktree**：遵循 [CONTRIBUTING.md](CONTRIBUTING.md)；主线保持随时可构建，新工作按单个可独立评审的 OpenSpec change 切短期分支（`feature/<slug>` / `bugfix/<slug>`），不再新增长期 `codex/*` 混合分支。并行开发或并行服务验收使用平级 worktree（`../ai-gui-voice-demo-wt/<slug>`）并隔离端口。

<a id="lessons-and-recurring-mistakes"></a>
# 项目硬规则

以下规则约束开发、审查和交付，不增加产品运行时拦截。修改前必须读取 [LESSONS.md](LESSONS.md) 的相关规则来源；交付时逐条核对适用规则。违反适用规则的任务不得标记完成；未验证项必须留在现有 change 中，并说明缺少什么证据。规则编号仅用于文档引用，不替代已有任务和测试编号。

进入实施及交付时按 [四组门禁](openspec/project-context.md#quality-gates)记录适用规则、验证入口和证据。R01～R16 的锚点和全部约束继续有效；规则数量或工作树脏状态本身不构成不合格证据。

<a id="r01"></a>
1. **先改合同，再改实现。** 用户决定或根因分析改变范围、架构、输入输出、恢复路径、阈值策略时，必须先更新同一 change 的受影响 spec/design/tasks，再实施；每项 task 必须写明修改入口、依赖和可判定的完成条件。修复既有合同可复用原 spec，禁止另建相互冲突的计划。纯文档修改不强制新建产品 change。[来源](LESSONS.md#l02)

<a id="r02"></a>
2. **修共同原因，覆盖所有受影响调用方。** 实施前必须查清实际运行入口、同类分支和消费者；共享协议或工具变化必须同步检查上下游。禁止用真实案例的业务名称、固定值或控件文案编写定向补丁。遵守上方架构边界；特定 provider 的修复不得未经验证推广到其他 provider，共享 SDK 变更必须回归受影响模式。[来源](LESSONS.md#l05)

<a id="r03"></a>
3. **模型推断不得升级为用户要求。** PLAN 的值、限制和授权必须能追溯到用户输入、有效回答或允许使用的页面事实；用户授权估算/生成的值必须标明生成来源及授权依据。历史 PLAN 只能作为待核对的推断。禁止把目标值变成禁止修改条件，禁止跨字段借答案补缺，禁止把未来阶段条件提前应用。变更必须验证明确保护条件仍被保留。[来源](LESSONS.md#l03)

<a id="r04"></a>
4. **一个 JEV 请求只解决一个决策方向。** 工具选择、参数选择、任务结果判定必须分题；动作候选不得混入完成状态。新增或修改输入字段时，design 必须说明来源、它影响的具体判断和缺失风险；输入裁剪必须验证对象归属、必要读回和用户限制未丢失，禁止整份上下文无差别塞入。Gate 页证据须按目标、局部关联、显式授权优先做总量有界投影；完整动作、当前值或任务材料自身超限应归为输入错误，不得冒充服务不可用。[来源](LESSONS.md#l04)

<a id="r05"></a>
5. **恢复必须依据实际进展。** 计划换措辞不得当作新进展；部分子请求成功不得清除整个阶段的失败记录。修改恢复逻辑必须覆盖无进展重规划、部分成功、真实新观察、完整阶段恢复、取消及过期；服务恢复与业务完成必须分别判定。[来源](LESSONS.md#l06)

<a id="r06"></a>
6. **修复必须有能抓住原错误的验证。** 机制缺陷必须保留旧实现会失败、新实现会通过的行为回归；模型质量修改必须保留脱敏真实失败输入，进行固定条件下的新旧对照。两者均须验证正常邻例和相反场景。禁止只测 schema、内部实现形状或手工理想 PLAN；编译错误、跳过、反复重跑直到成功不能充当修复证据。[来源](LESSONS.md#l01)

   回归必须经过发生缺陷的真实入口，替身只注入故障边界；禁止删除入口或新增兼容旁路后，用旁路通过替代原路径证据。[来源](LESSONS.md#l01)

<a id="r07"></a>
7. **模型方案按完整任务结果采纳。** 决策变更必须验证自然请求经实际模式完成任务：JEV 走 PLAN—Dispatch—SDK—新观察复核，普通 Agent 保持 ReAct。必须记录 provider/model、实际输入及独立结果；HTTP 200、输入变短、概率升高、单题通过均不能代替业务正确。阈值、预算和保护条件只按已确认的 change 修改，禁止为使测试通过临时放宽。[来源](LESSONS.md#l07)

<a id="r08"></a>
8. **完成判据必须独立于执行器自报。** SDK 声明的能力必须与实际可执行能力一致，ARIA 角色不得单独作为可输入依据。带值任务的参数裁剪不得因缺少直接值承载原语而丢弃唯一可观察交互入口；动作后的新观察仍须独立选择和核对。必须读取正确对象的实际值及用户要求的保存结果；点击成功不等于持久化成功，未观察到不等于不存在。清理额外结果前必须确认来源，禁止将用户已有数据当成本轮错误产物。[来源](LESSONS.md#l08)

   Gate 返回的“已满足”只能表示当前页面值已符合拟议动作；`dispatch=not-sent` 不得转成拒绝/失败、派发成功文案或新完成动作计数，也不能据此宣告整个任务完成。[来源](LESSONS.md#l13)

   批执行的接管和异常分支也须返回匹配请求类型的唯一回执，保留已成功前缀；未知派发禁止 Adapter 回退重放，新观察失败不得用旧观察替代。[来源](LESSONS.md#l08)

<a id="r09"></a>
9. **观测修复必须核对远端实收。** 必须用同一调用身份核对 provider 请求、本地记录与 Langfuse 节点的输入、输出、用途和起止；仅有本地日志不得声明远端观测恢复。必须区分规划、复核、重规划、结构修复及真实子请求，禁止将 start/completed 计成两次调用，或把输入错误统一归为服务不可用。[来源](LESSONS.md#l09)

<a id="r10"></a>
10. **失败不能从验收结论中消失。** 报告必须保留同轮所有尝试、失败、超时、跳过和未执行项，补验单列；业务成功、预期等待、工程通过分别统计。性能比较必须覆盖完整任务的 PLAN/JEV/恢复/SDK 耗时与调用量。用户原案例未通过实际入口复验，业务问题必须保持开放；受控页面通过只能标记该层验证通过。[来源](LESSONS.md#l01) / [来源](LESSONS.md#l10)

   改统计公式前须用合同及样本证明单位、分子和分母，反例必须区分旧错与新对；不能因名称推断指标有误。认定证据丢失前先核对压缩包成员、解压哈希及来源映射；归档转换通过只证明保全，不证明产品成功。[来源](LESSONS.md#l10)

   门禁被取消必须返回非成功，停止后续步骤、有界清理本次进程树并记录未执行项；子进程自行返回 0 不能覆盖取消状态。[来源](LESSONS.md#l10)

<a id="r11"></a>
11. **验收证据必须绑定交付版本。** 报告必须记录相关源码/构建身份、Prompt、配置、模型及实际命令；改动使证据失效时必须重跑受影响检查。声明“新版本已生效”前必须核对必要服务健康、实际加载产物与 runtime 冒烟。禁止拿旧版本或独立测试分支的成功证明当前日常入口；文档修改无需重启。[来源](LESSONS.md#l10)

<a id="r12"></a>
12. **每次纠错必须产出防止重犯的规则。** 用户纠正、验证推翻结论或同类缺陷复发后，交接前必须更新 LESSONS：先写可执行规则，再附最少原因和证据。重复教训及用户明确的长期要求必须同步加强本节对应规则；禁止只追加事故叙述、“注意”“加强测试”等无法判定遵守情况的建议。审查必须指出违反的规则及缺失证据，不能用“已记录教训”关闭未修复任务。[来源](LESSONS.md#l11)

<a id="r13"></a>
13. **Provider 故障必须有界恢复并区分配置问题。** JEV/模型网络错误与 408/429/500/502/503/504 只允许一次有界重试；451、401、403、413、422 等配置或请求问题不得重试。失败观测必须保留安全的 provider reason code 和 HTTP 状态；遇出口/区域失败须核对服务进程实际代理路由，并做同请求直连与代理对照，不能仅凭独立 curl 的成功断定 provider 间歇故障；不得为绕过故障自动关闭 Gate 或放行后续动作。[来源](LESSONS.md#l12)

<a id="r14"></a>
14. **Gate 授权恢复必须记录实际派发状态。** 授权恢复若绕过普通 Agent 动作循环，成功派发后 MUST 写入与执行器一致的原子动作签名和结果状态；后续相同语义提议必须进入重复判断，不能因缺少历史签名重新按首动作做风险确认。[来源](LESSONS.md#l14)

<a id="r15"></a>
15. **决策题必须先证明可判定。** 新增或修改 JEV/Gate 问题时，必须先列出该判断所需的最小事实、来源和缺失时行为；选项只能表达同一决策方向，禁止把动作效果、用户授权、重复状态或任务完成混成一类。风险题缺动作效果证据时 MUST 判 `insufficient_evidence` 并交给控制器进入补证或人工决策，不得要求模型凭控件文案在安全/授权间猜测；用户批准只改变授权状态，不得改变风险分类。重新观察 MUST 带来与该判断相关的新证据，只有 page revision、observationId 或无关页面变化不得重复调用同一问题。[来源](LESSONS.md#l15)

<a id="r16"></a>
16. **异常、性能和验收分析必须双轨对账。** 涉及模型调用、恢复、失败、token、耗时或业务结果的分析，必须用同一调用身份将 Langfuse 远端节点与本地日志逐条或按可证明的稳定标识对照；报告同时记录远端/本地计数、输入输出用量、失败与缺失节点，并明确未能对账的范围。只有本地日志、单一远端截图或模型自报结果不得单独支撑结论。[来源](LESSONS.md#l16)
