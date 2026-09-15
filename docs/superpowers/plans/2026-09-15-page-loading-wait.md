# 页面加载等待实施记录

> **状态（2026-09-15）：** 已实施并通过自动回归；真实 Maycur 手工 UAT 待补。当前功能事实同步至 `docs/superpowers/CURRENT-BASELINE-2026-09.md` 与 `testing/TCO.md`。

## 问题与证据

真实差旅申请任务曾进入正确 URL，但表单字段尚未挂载。旧 Agent 只能基于空 observation 进入 `waiting_user`，给出“页面表单字段尚未加载出来”的技术化提示，无法自动等待后重试。

证据：

- `.logs/model-calls.jsonl` 第 17031 行；
- trace：`ea60927e-b410-4235-8393-b5227451832c`；
- 页面已到达差旅申请编辑页；
- `browserState.state = ready`，共 54 个元素；
- 元素仅包含全局导航、`新建单据`、`提交`、`暂存`，没有任务需要的表单输入。

## Page-Agent 调研结论

- `getBrowserState()` 本身不等待页面内容；
- 上游提供显式 `wait` 工具；
- wait 扣除模型推理期间已经流逝的时间，避免固定 sleep；
- Extension 模式只等待 tab load，最多 4 秒；
- 不依赖不可靠的 `network idle`。

## 设计与实现

1. Runtime 初始空内容等待：
   - `SameDocumentController.waitForInitialContent()` 每 100ms 重扫；
   - 最多等待 3 秒；
   - 等到内容后重新读取 browser state 与 interactive elements；
   - 超时仍为空则返回 `state: 'loading'`。
2. Agent 显式等待：
   - legacy tool 与 structured `AgentDecision.kind` 均支持 `wait_page`；
   - 默认等待目标为 1 秒；
   - 用 `latestObservationAt` 扣除模型推理期间已经流逝的时间；
   - 等待后重新 observe，并把 observation 交回下一轮决策；
   - system prompt 明确 loading / URL 刚切换 / 目标字段未出现时优先 `wait_page`，多次无进展再询问用户。
3. 不使用 `network idle`，不把 3 秒初始等待和 1 秒 Agent 等待扩大为无限等待。

## 代码证据

- `src/web/sdk-runtime/PageRuntime.ts`
- `src/server/agent.ts`
- `src/shared/agent-decision.ts`
- `tests/page-runtime.test.ts`
- `tests/agent.test.ts`
- `tests/e2e/page-runtime.spec.ts`

## 自动验证

- PageRuntime focused：39 passed；
- Agent focused：121 passed；
- delayed initial form field E2E：passed；
- 全量 Vitest：478 passed / 2 skipped；
- 全量 Playwright：123 passed / 4 skipped；
- build：passed；
- `git diff --check`：passed。

## 剩余工作

- 在真实 Maycur 页面执行一次“进入差旅申请编辑页并等待表单字段”的手工 UAT，记录页面耗时、observation 数量和最终是否可填；
- 连续多次 `wait_page` 的累计上限与用户可见提示尚未单独实现；当前依赖 Agent 的有界决策和重复动作保护；
- 若真实页面 3 秒后仍稳定为空，收集 trace 和页面加载日志，不得盲目调大固定等待。
