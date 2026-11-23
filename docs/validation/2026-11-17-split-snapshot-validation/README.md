# P 与完整 G2 快照验证

本报告验证七个混合源码文件的拆分顺序，不创建提交。三个隔离工作树均从 `247a6e50e529cc14a64db43ba8bf6a695a615e21` 建立。P 的定向回归与构建通过；在下述前置文档基础上的 P → G1 → G2 产品回归通过，后续补齐 G2 结束时的精确文档边界、完整类型检查和 P0。主工作区没有暂存或提交。

## 快照

| 快照 | 组成 | 目的 |
| --- | --- | --- |
| P | HEAD 加 [第一层补丁](../2026-11-17-mixed-source-split/01-prior-projection.patch) | 验证前序普通 Agent 上下文投影可单独构建和定向回归 |
| G2 缺 G1 对照 | P 加[第二层补丁](../2026-11-17-mixed-source-split/02-quality-remediation-mixed.patch)，再加全部 `quality_owned` 路径 | 证明两份前序 JEV/Gate E2E 夹具是完整 G2 浏览器回归的前置依赖 |
| G2 首次集成（历史） | G2 对照，加 G1 的两份 E2E 夹具；共享文档使用当时当前工作区内容 | 产品回归有效；文档包含后续改动，不能证明独立 G2 边界 |
| G2 收口快照 | 保留已验证产品输入，恢复 G2 结束时的 10 份文档，排除后续 G3/A/B 支持目录 | 验证 P → G1 → G2 的文档、规格、类型与 P0，冻结可审查的完整路径清单 |

首次集成的 `docs:check` 和 `spec:check` 只证明当时混合文档集合一致。该缺口现以独立历史哈希和文档补丁收口；旧日志保留，最终文档结论只引用本次补验。

## 精确文档边界

G2 终点取 [gate-05 身份](../2026-11-17-quality-remediation/gate-05/manifest.json)，叠加[整改收尾记录](../2026-11-17-quality-remediation/finalization-identity.json)中明确登记的五项 `postGateDocumentationChanges`。没有使用已包含部分 G3 主规格同步的 closeout 初始清单冒充 G2 终点。

- [g2-documents.patch](g2-documents.patch)：HEAD → G2 的累计文档补丁。10 份恢复文档均匹配独立历史哈希，包括三份主规格；未变化的文档不产生 diff。补丁在临时目录从 HEAD 重放并校验通过。
- [g2-doc-reconstruction.json](g2-doc-reconstruction.json)：历史补丁恢复来源和哈希，不包含完整私人会话。
- [g2-doc-boundary.json](g2-doc-boundary.json)：冻结 334 项快照变化，逐项记录路径、状态、内容哈希、来源和原分组；没有未归属路径。它是累计快照清单，不能整包归到一个 G2 提交。
- [g2-boundary-check.log](g2-boundary-check.log)：补丁重放、文档终点、190 项既有产品输入不变、后续目录排除、P0 身份和主索引检查。

累计快照保留前序 `prior_efficiency`、`prior_jev_fixture`、审计与既有迁移资料作为前置依赖，其中 **43 项 `prior_other` 路径**主要是既有模型／隐藏目标 change 归档及规格同步，精确路径在边界清单中。它们不能算作 G2 新增改动。后续 `quality-closeout`、`code-review-followup`、`repository-slimming` 三个证据目录移出临时快照，没有删除主工作区资料。G2 结束时的 300 项身份中 299 项逐字匹配；唯一未纳入的是此前独立归档工具 `scripts/archive-validation.py`，旧清单归为 `prior_archive`，它不属于本次 G2 产品范围，也不是这些验证命令的入口。因此本快照不是当时整个 dirty 工作树的逐字复制。

复建时从上述 HEAD 开始，按清单删除 `source=delete` 路径；其余普通路径只能复制哈希匹配的文件，历史文档由补丁恢复，不能从当前工作区整目录覆盖。分组提交仍按[拆分方案](../2026-11-17-mixed-source-split/README.md)审查；本报告没有执行暂存。

## 结果

结果、命令和原始输出写入同目录日志：

- [P 定向单元回归](p-unit.log)
- [P 类型检查](p-typecheck.log)
- [P 构建](p-build.log)
- [G2 缺 G1 的失败对照](g2-without-g1-e2e.log)
- [首次集成文档与规格检查（历史混合支持层）](g2-docs-spec.log)
- [完整 G2 单元回归](g2-unit.log)
- [完整 G2 构建](g2-build.log)
- [完整 G2 浏览器回归](g2-e2e.log)
- [最终身份和工作区检查](identity-check.log)
- [G2 精确文档补验](g2-exact-docs.log)、[规格补验](g2-exact-spec.log)、[完整类型补验](g2-typecheck.log)，退出码汇总见 [g2-exact-checks.json](g2-exact-checks.json)
- [G2 P0 原始输出](g2-p0.log)、[结果](g2-p0-results.json)、[运行身份和环境](g2-p0-manifest.json)

失败对照不应从验收记录中删除：未加 G1 时相关 46 项浏览器用例为 40 通过、6 失败。失败是两项 controlled local Dispatch（`input`、`select`）和四项 low-confidence Gate 组合（Agent/JEV 各有是否授权两个变体）。G1 补入后，相同 46 项全通过；完整 Chrome 回归再执行。

| 快照 | 构建与验证结果 |
| --- | --- |
| P | 9 个定向测试文件、243 项通过；`tsc --noEmit` 通过；构建、IIFE 构建及 2 项输出检查通过 |
| G2 缺 G1 对照 | 相关 Chrome 46 项中 40 通过、6 失败，退出 1。失败用例和断言保留在日志 |
| G2 既有产品回归 | 单元 71 文件通过、1 文件跳过，1539 通过、7 条件跳过；构建和 2 项输出检查通过；Chrome E2E 206 通过 |
| G2 收口补验 | `npm run docs:check` 通过（7 项迁移检查、893 个本地链接）；`npm run spec:check` 15 项通过；`npm run typecheck` 两套 TypeScript 检查通过；`npm run benchmark:p0` 1 项浏览器测试通过，任务 6/6、机械操作 17/17、误点击 0/10，全部既定阈值通过 |

本次补验不是重新执行一轮原子的 `verify:contract` 七步命令。此前没有运行 P0，构建中的 `tsc --noEmit` 也不能代替新增 `typecheck` 的两套检查；两项缺口此次分别执行，命令、退出码和原始输出均已落盘。文档恢复未改变已验证的产品输入，因此没有重跑单测、构建和 206 项 E2E。

P0 使用 `deterministicEnvironment` 清空真实模型与观测凭据，由本地固定模型替身驱动实际浏览器流程；结果标记为 `deterministic-model-stub`，源码在运行前后未变。它只证明受控任务与现有阈值通过，不是模型质量或性能收益对照。没有执行真实模型、Langfuse 双轨对账、真实业务 UAT 或日常服务新版本核对。构建保留既有的 Vite 大于 500 kB chunk 警告，规格仍有一条长 Requirement 提示；迁移检查仍注明 TCO 原始迁移身份未验证，不升级历史证据完整性结论。

## 保留的失败与适用规则

首次身份汇总尝试错误地把后续瘦身修改的 `CONTEXT.md` 与旧 G2 身份做逐字比较，断言失败记录保留在 [identity-check.log](identity-check.log)。随后按快照契约重跑：P 的 16 项重建身份、完整 G2 的 16 项重建身份、48 个 `quality_owned` 产品代码/测试/脚本/包路径及 G1 夹具均匹配；共享文档作为明确的当前支持层，不冒充旧 G2 的逐字身份。

本次首次文档组装把新建的 G2 `tasks.md` 当成 HEAD 已有文件，`git show` 退出非零，组装停止。修正为支持 HEAD 中不存在的文件后，补丁重放通过；该尝试没有运行产品测试，也未修改主工作区产品代码。此失败与缺 G1 的六项浏览器失败均保留，不以补验覆盖。

适用 R02、R10、R11、R12：保留完整依赖，记录全部尝试，证据绑定快照，并将文档跨层纠错写入 [L10](../../../LESSONS.md#l10)。本次只补齐拆分证据，未改变测试入口、覆盖定义或产品合同；不新增 change，不更改 TCO 或产品任务完成状态。新报告与 LESSONS 增量归后续 B 组，不回灌到 G2 历史快照。

独立只读复核核对了实际快照、历史身份、补丁哈希和反向应用检查，未发现阻断快照进入审查的问题；明确要求保留上述 43 项前置范围、G1 顺序和分批验证边界。复核未运行产品测试，也未创建提交。报告维护后主工作区 `docs:check`、`git diff --check` 与空索引核对通过，输出见 [report-check.log](report-check.log)。
