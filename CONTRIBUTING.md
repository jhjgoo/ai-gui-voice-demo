# 开发与协作规范

## 分支

- 主线分支保持随时可构建、可通过确定性门禁。
- `feature/<任务号>-<简述>`：功能、重构、文档和工程配置（无任务号可省略，如 `feature/active-region-projection`）。
- `bugfix/<任务号>-<简述>`：缺陷修复。
- 简述使用小写英文和连字符；不再新建长期个人混合分支（如继续在 `codex/*` 上叠加多个独立 change）。每个短期分支聚焦一个可独立评审的 OpenSpec change（或一轮关联小迭代），验收并归档后及时合回主线并删除短期分支，避免多变更混在同一工作区导致无法拆分。

## Worktree 并行开发

- **使用边界**：单任务串行开发直接在主仓库切短期分支即可；当主工作区正在运行或验收本地 Web/AgentCore 服务同时需要并行修 bug，或多 Agent / 多会话同时修改代码时，使用 `git worktree` 隔离。
- **目录与依赖**：worktree 统一建在仓库平级目录 `../ai-gui-voice-demo-wt/<branch-slug>`（禁止建在仓库内部），创建后安装依赖（`npm ci` 或复用锁文件）。
- **端口与运行时隔离**：并行 worktree 启动本地服务或浏览器验收时，必须使用独立 Web/Server 端口与独立日志路径，严禁覆盖或干扰主工作区正在验收的服务进程；改动 SDK/Web 后须在对应 worktree 内重新执行 `npm run build` 再验收构建产物。
- **收尾清理**：分支合回主线并推送后，依次执行 `git worktree remove <path>`、`git branch -d <branch>` 与 `git worktree prune`；临时截图、草稿与调试导出统一放 `/tmp` 或 `.gitignore` 覆盖目录，不留在仓库根目录。

## 提交与合并

- 提交信息采用 `type(scope): 简述`（如 `fix(projection): 避免全背景场景区域投影超限报错`），`type` 使用 `feat`、`fix`、`refactor`、`test`、`docs`、`build`、`ci`、`chore`。
- 共享分支不重写历史；不将密钥、真实业务页面正文、原始 Trace 或个人调试记录提交进仓库。

## OpenSpec / SDD 与验证

- 行为、协议、投影策略、安全边界或验收口径变更统一走 `openspec/changes/<change>/`（proposal → spec delta → design → tasks），先更新合同再实施，任务勾选必须对应真实版本化证据。
- 常用本地检查：

```sh
npm run typecheck
npm run docs:check
npm run spec:check
npm test
npm run verify:contract
git diff --check
```

- 默认自动化测试不得触发真实付费模型调用；真实模型对照、Langfuse 双轨对账与原业务页面复验须在明确授权下单独执行并留证。
