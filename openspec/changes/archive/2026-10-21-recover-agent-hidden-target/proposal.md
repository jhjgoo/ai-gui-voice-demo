## Why

2026-10-14 真实 Agent trace（Langfuse trace `606f545f0f05dfda11eedef8b410d64b6864c072fb1b4bf37ff12c2e5a074141`）显示：大页面 scope 展开后，模型把旧城市候选 `e114` 当作当前日期格子目标；系统正确拒绝执行，却把“当前视图未展示元素”当成终止错误，导致填写进度丢失。用户业务目标是普通 Agent 主路径在局部视图切换后仍能继续纠错，而不是因可恢复引用错误退出。

## What Changes

- 结构化 Agent 决策中的非法/未展示目标不再直接终止任务：首次发生时作为决策失败回给同一决策链修复一次，仍未修复才终止并保留诊断。
- 继续禁止执行未展示目标；不放宽 action space、不恢复旧 handle，也不改变 scope 语义。
- 未结构化 Agent 路径保持现有直接失败行为，避免扩大本次修复范围；后续如真实 trace 证明同类问题高频再单独立项。
- 不修改普通 Agent 提示词、JEV/Gate/scripted 行为。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `agent-execution`: Fresh executable observation 增加局部视图非法目标的可恢复处理要求。

## Impact

- `src/server/agent.ts` 的目标解析、结构化 decision 编译与修复路径。
- `tests/agent-compact-action-space.test.ts` 增加旧实现会失败、新实现能继续的行为回归。
- 真实失败来源：Langfuse trace 中的 `llm.agent` 输出 `target=e114`；当前输入只有 `e97-e103` 等日期格子。
- 非目标：不改变 action space 剪枝算法、不新增业务判断、不把日期/城市控件写入 SDK。
