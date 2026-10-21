# 工作区盘点与本地归档记录（2026-10-21）

## 归档目的与边界

本次把当前工作树中积累的 Agent/SDK 实现、暂停的 JEV/Gate 资料、OpenSpec 迁移产物及验证证据作为一个可恢复的本地检查点归档。归档只保存当前内容，不代表所有功能完成、真实业务验收通过或允许发布；不推送远端。

历史文件维持原路径，以保留报告中的相对链接、迁移来源哈希和复现入口。四个暂挂的 JEV/Gate change 已按 [归档索引](../changes/archive/README.md) 独立归档；本记录不重命名、不删除或覆盖其历史材料。普通 Agent 的长任务输入优化仍是新建方案，15 项实施任务均未开始。

## 归档前工作区快照

| 项目 | 结果 |
| --- | --- |
| 分支与基线 | `codex/agent-prompt-contract-hardening`，基线 `45e81e4`（与 `main` / `origin/main` 同一提交） |
| 已跟踪变更 | 51 个文件 |
| 未跟踪文件 | 3,965 个文件（`git ls-files --others --exclude-standard`） |
| 历史验证材料 | `docs/validation/` 下 3,719 个文件，约 1.63 GB；其中 JSONL 原始记录约 1.36 GB |
| 安全与格式检查 | `.env.example` 中新增 API key 项均为空模板；对待归档文本执行凭据形状扫描，未发现匹配；归档前跟踪源码的 `git diff --check` 通过。历史日志/补丁保留原字节，包含原有尾空白或末尾空行，不做规范化 |

## 内容分组

1. **普通 Agent、SDK 与共享协议实现/测试**：当前分布在 `src/`、`tests/`、`package.json`、`package-lock.json` 与少量 `scripts/`。这些是尚未单独收口的实现检查点；全量单测与构建通过，但没有运行 Playwright E2E、真实 Provider 或真实 Runtime 业务验收。
2. **JEV/Gate 历史 OpenSpec 与研发材料**：四个暂挂 change 位于 `openspec/changes/archive/`；研究、计划、验证报告和逐次原始证据留在 `docs/research/`、`docs/superpowers/`、`docs/validation/` 与 `testing/requirements/` 原路径。
3. **OpenSpec 迁移与项目协作规则**：`openspec/`、`AGENTS.md`、`LESSONS.md`、`.agents/`、`.claude/` 保留项目背景、规则、主规格、迁移审阅及 change 状态。
4. **本次 Agent 长任务效率方案**：`openspec/changes/agent-long-task-efficiency/` 与 `docs/validation/2026-10-20-agent-long-task-efficiency/` 保存提案、设计、任务及真实 trace 分析，不与既有 JEV change 混并。

## 本次校验

- `npm test -- --reporter=dot`：66 个测试文件，65 通过、1 跳过；1,471 个测试通过、7 跳过。
- `npm run build`：TypeScript、Web、IIFE 与 build-output 验证通过。
- `python openspec/migration/check.py`：迁移来源、哈希、目的地与链接检查通过。
- `openspec validate --all --strict --no-interactive`：18 项通过、0 项失败；存在一条既有 delta 的 informational 提示，不影响本次归档校验。
- 未运行真实模型、真实表单业务验收、Playwright E2E 或部署冒烟；这些不能由本地单测/构建替代。

## 检查点状态

归档以两个本地提交分组：历史资料/OpenSpec 及盘点记录；Agent/SDK 源码、测试和工具。提交仅在本地分支，不推送远端。若后续发现任何项目归属错误，可以按提交边界恢复或拆分；两个提交 ID 以 `git log --oneline -2` 为准。
