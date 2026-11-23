# 仓库瘦身与文档勘误

日期：2026-11-17。范围是清理无引用的过期临时文件、已保全的重复日志，以及文档中的现行状态冲突。未修改产品源码、测试、依赖或运行配置，也未重启日常服务。

## 删除结果

共删除 46 个被 Git 忽略的文件，文件内容合计 4,379,077 字节，约 4.18 MiB。该数字不含目录开销，也不是 Git 历史缩减量。

| 对象 | 文件数 | 字节数 | 删除依据 |
| --- | ---: | ---: | --- |
| `.logs/quality/` 下五轮日志 | 36 | 3,976,594 | 与 `2026-11-17-quality-remediation/gate-01` 至 `gate-05` 的对应文件逐字相同；删除前再次核对 SHA-256 |
| `.tmp/` 中诊断脚本、截图、日志及 PID | 10 | 402,483 | 未发现仓库正文或 JSON 中的文件名引用；没有进程打开这些文件，PID 90777 已不存在 |

[删除清单](deleted-files.json)逐项记录原路径、大小、哈希；日志副本另记保留路径。删除前确认所有对象仍为普通文件且被 Git 忽略，哈希未变化；删除后确认路径已消失。没有使用 `git clean` 或清理未跟踪文件的通配命令。

10 份临时诊断文件未另存原内容，删除依据是引用与进程检查，而非证明存在等价副本；不能据此宣称它们从未包含独有诊断信息。

## 文档修正

- [CONTEXT](../../../CONTEXT.md)明确点击开始后的自动 `task.accepted`，补齐 `jev`、`gateEnabled`、`jevModel`，区分服务端授权判断与 SDK 呈现，移除“Agent E2E 仅测协议”的过时限定。
- 同一术语表将 Maycur Page Adapter 和 Component Driver 标为 M3 待验证设计，并按 `platformAdapter.load`、`supplement`、`plan` 描述现行扩展接口。没有恢复已退休的占位代码。
- [OpenSpec 入口](../../../openspec/README.md)合并 2026-10-10 的规划与实施叙述，明确当轮失败和后续暂挂，避免历史“未改代码”被读为现状。
- [历史迁移入口](../../migrations/README.md)说明引入调研、preview 中的“未启用”仅指 2026-09-28。两份原文受迁移哈希保护，保留原字节，不改写历史身份。

实现依据为 `src/web/sdk-runtime/iife-entry.ts` 的 `showMessage`、`RuntimeClient.ts` 的 `RuntimeExecutionOptions`、`PageAdapter.ts` 的 `loadPageAdapter`，并与 `openspec/project-context.md`、`testing/TCO.md` 的现行职责交叉核对。

## 保留项

- `docs/validation/` 的历史成功、失败和压缩归档，以及冻结的 Superpowers、迁移源文档。日期旧、文件大不构成废弃依据。
- `.tmp/` 中七份 `langfuse-*.json` 和 `e322-last-add.json`。未证明它们有等价保全副本，不能仅因位于临时目录删除。
- `.logs/model-calls.jsonl`、服务日志、`.superpowers/` 的引用证据、代码图缓存及日常服务构建。此次不做日志轮转或服务生命周期变更。
- 既有 75 个修改、308 个删除和 614 个未跟踪路径。起始 HEAD 为 `247a6e50e529cc14a64db43ba8bf6a695a615e21`，完整状态见 [workspace-before.txt](workspace-before.txt)；这些既有改动不计入本次删除成绩。

## 验证与边界

清理前 `npm run docs:check` 通过，包括 7 项迁移回归和 901 个本地链接；`npm run spec:check` 为 15 项通过。原始输出见 [docs-before.log](docs-before.log)、[spec-before.log](spec-before.log)。

清理后 `npm run docs:check` 通过，含 7 项迁移回归、902 个本地链接；`npm run spec:check` 为 15 项通过，保留一条既有的长 Requirement 信息提示；`git diff --check` 退出 0。输出见 [docs-after.log](docs-after.log)、[spec-after.log](spec-after.log)、[diff-check.log](diff-check.log)。

措辞复核发现初稿把 `accept()` 对应消息误写为 `task.accept`；读取 `RuntimeClient.accept` 的发送体后更正为 `task.accepted`。这不涉及协议实现变化，也说明链接和规格结构检查不能验证术语的业务准确性。

首次检查输出保留在 [docs-after-initial.log](docs-after-initial.log)，术语更正后重新执行的结果见 `docs-after.log`。[身份与清理核对](verification.json)记录相关文件 SHA-256、删除路径消失及保留副本匹配结果。独立复核确认 46 个删除路径与 36 个副本，指出的术语错误和报告未回填均已修正；复核代理未提供可核实的模型标识，不宣称跨模型复核。

适用规则为 R01、R10、R11、R12：本轮是文档勘误及临时副本清理，不创建产品 change；保留证据和失败，不借文档检查宣称产品验收。产品行为、测试入口、覆盖及长期风险未变，因此不改 `.test-privateer/project.md` 或 `testing/TCO.md`，不重复运行单元、构建、E2E、真实模型或业务 UAT。
