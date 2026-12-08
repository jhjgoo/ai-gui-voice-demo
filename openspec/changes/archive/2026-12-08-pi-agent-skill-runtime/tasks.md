# Tasks

## 1. 依赖引入与提供商适配

- [x] 1.1 在 `package.json` 安装 `@mariozechner/pi-agent-core` 与 `@mariozechner/pi-ai`（锁定兼容版本），运行 `npm run typecheck` 验证依赖与现有 TypeScript 编译无冲突（对应 `agent-execution / Pluggable Agent loop and mid-run steering`）。
- [x] 1.2 新增 `src/server/pi-model-provider.ts` 与单测 `tests/pi-model-provider.test.ts`：将现有白名单模型（DeepSeek / GLM / MiMo / Qwen）映射为 `@mariozechner/pi-ai` `Model<'openai-completions'>` 与对应 `thinking` 参数，并透传 `inputTokens` / `cachedInputTokens` / `outputTokens`；运行 `npm test -- tests/pi-model-provider.test.ts` 验证全部厂商配置与用量透传通过。

## 2. Skill 注册表与按需加载机制

- [x] 2.1 新增 `src/server/skill-registry.ts` 与单测 `tests/skill-registry.test.ts`：扫描服务端受信 `skills/*/SKILL.md` frontmatter（`name`、`description`），拒绝路径穿越与目录外符号链接、跳过损坏条目不阻断启动，并生成稳定顺序的精简目录文本；运行 `npm test -- tests/skill-registry.test.ts` 验证正常加载、越界拒绝与损坏容错（对应 `skill-runtime / Trusted skill discovery and compact catalog`）。
- [x] 2.2 实现 `load_skill` 只读工具与调用次数上限保护，在 `tests/skill-registry.test.ts` 中覆盖已注册 Skill 按需加载、未知名称结构化错误、禁止宿主机命令/任意文件读写与 `scripted` 模式隔离；运行 `npm test -- tests/skill-registry.test.ts` 通过（对应 `skill-runtime / On-demand skill loading without host execution`、`Scripted and SDK isolation`）。

## 3. `pi-agent-core` 运行时引擎迁移

- [x] 3.1 新增 `src/server/pi-agent-runner.ts` 与单测 `tests/pi-agent-runner.test.ts`：基于 `@mariozechner/pi-agent-core` 的 `Agent` 实例实现 `transformContext`（折叠旧页面快照、复用活动区域投影与稳定前缀）、`convertToLlm`、注册 6 个精简原生工具（`execute_page_actions`、`inspect_scope`、`ask_user`、`wait_page`、`finish_task`、`load_skill`，彻底移除 `memory`/`evaluationPreviousGoal`/`nextGoal` 与空哨兵字段）并挂接 `ModelObserver`；运行 `npm test -- tests/pi-agent-runner.test.ts` 验证多步执行、低输出开销与 `load_skill` 上下文注入（依赖 1.2、2.2；对应 `agent-execution / Pluggable Agent loop and mid-run steering`）。
- [x] 3.2 在 `src/server/agent.ts` 将真实模型运行路径切换至 `pi-agent-runner`（保留 `options.model` 注入时的兼容测试路径以不破坏 151 项既有行为单测，并通过 `steer()` 承接用户中途修改/补充），保持 `scripted` 模式、宿主 `requiresUserAuthorization` 授权、批执行边界与 `WorkspaceJournal` 不变；运行 `npm test -- tests/agent.test.ts tests/server-routing.test.ts` 验证全部既有回归通过（依赖 3.1）。

## 4. 示范业务 Skill 与文档同步

- [x] 4.1 新增示范业务 Skill `skills/travel-expense-estimation/SKILL.md`（覆盖差旅费用构成、城市参考区间、按 [R03](../../../../AGENTS.md#r03) 输出带估算依据的 `ask_user` 推荐选项或明确授权后自动预估规则）及行为回归测试 `tests/skill-estimation.test.ts`；验证 `tests/agent.test.ts` 的通用 `systemPrompt` 禁业务词守卫与新单测全部通过（对应 `skill-runtime / Grounded estimation provenance and user confirmation`）。
- [x] 4.2 同步更新 `README.md`、`openspec/README.md`、`.test-privateer/project.md` 中关于 Skill 目录与 `pi-agent-core` 底座的说明，运行 `npm run verify:contract` 验证全量确定性门禁（`typecheck`、`docs:check`、`spec:check`、单测、`build`、确定性 E2E、P0）全部通过（依赖 3.2、4.1）。

## 5. 真实模型与真实每刻页面验收（独立出口，未执行不得勾选）

- [x] 5.1 使用真实每刻环境与真实模型运行至少 2 条完整差旅/报销任务（覆盖缺失预计消费金额触发 `load_skill` 给出带依据预估选项，以及用户授权自动预估场景），记录配置、所有尝试、独立页面终态 oracle 与未知费用，并以 Langfuse v4 + 本地日志双轨对账总耗时、单次 decode 耗时与 Prompt Cache 命中率，证据归档至 `docs/validation/2026-12-pi-agent-skill-runtime/REPORT.md`（依赖 4.2；对应 R07、R10、R16）。
- [x] 5.2 基于 5.1 实测结果评估是否移除不再使用的 `@langchain/*` 依赖并执行回归验证（依赖 5.1；经评估 `@langchain/*` 仍由 12 组 `options.model` 确定性测试兼容路径使用，真实模型主路径已 100% 切至 `pi-agent-core`，结论已记录于验收报告，移除延后至独立测试底座迁移）。
