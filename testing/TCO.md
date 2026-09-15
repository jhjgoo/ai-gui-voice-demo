# Maycur AI Runtime 项目测试覆盖大纲

## 测试使命

验证通用页内 IIFE、Runtime 协议与 AgentCore 在真实陌生页面上可安全协作：动作来自当前页面事实，用户可接管，运行可诊断，且长任务不会因上下文无限膨胀而失去可用性。

## 当前收口重点

| 顺序 | 本轮重点 | 为什么现在 | 关联 Spec | 启动条件 |
| --- | --- | --- | --- | --- |
| 1 | TCON-LOAD-01 页面加载等待 | 真实差旅页面曾出现“已到目标 URL 但表单未加载”的误判 | `2026-09-15-page-loading-wait` | 无 |
| 2 | TCON-UI-03 锚定问题与授权确认 | 问题层需独立于工作台并锚定相关页面组件 | `2026-09-15-anchored-user-question` | 无 |
| 3 | TCON-PROJ-01 有界模型上下文 | 自动回归已完成，tokenizer 级预算和真实长任务曲线仍待补证 | `2026-09-01-agent-context-projection-observability` | 无 |

## 项目级覆盖地图

| ID | 状态 | 内容 | Spec / 测试文档 |
| --- | --- | --- | --- |
| TCON-RUN-01 | 已有回归 | workspace 内连续 run、暂停、继续、取消及人工接管状态边界；来源路由由 `tests/server-routing.test.ts` 补充 | [workspace 测试 TCO](./workspace-run-controls/TCO.md) |
| TCON-UI-01 | 已有回归 | 协作时间线、活动标题模型用量与失败诊断显示 | [用量测试 TCO](./agent-usage-title-metadata/TCO.md) |
| TCON-UI-02 | 已有回归 | 首次运行收缩工作台、历史保留、终态与基础焦点/滚动边界 | [compact workbench 用例](./requirements/2026-09-08-compact-workbench/2026-09-08-compact-workbench-test-cases.md) |
| TCON-UI-03 | 已有回归 | 页面锚定问题层、多选项快速选择、过期锚点回退和高副作用授权确认 | `tests/anchored-user-question-prompt.test.ts`、`tests/question-anchor-layout.test.ts`、`tests/e2e/anchored-user-question.spec.ts` |
| TCON-DIAG-01 | 已有回归 | 服务端事件链能定位 runtime 终态并默认脱敏 | [observability 测试 TCO](./server-runtime-observability/TCO.md) |
| TCON-PROJ-01 | 基础回归已完成 | 受限 ContextProjection、checkpoint、recent tail 与一次长度恢复已有自动回归；tokenizer 级预算和 `withinBudget` 强制门禁仍待收敛 | [当前 Spec 测试](../docs/superpowers/specs/2026-09-01-agent-context-projection-observability-test.md) |
| TCON-LOAD-01 | 已有回归 | 初始空内容 3 秒有界重扫、`wait_page` 后重观察、扣除模型推理期间已流逝时间 | [页面加载等待计划](../docs/superpowers/plans/2026-09-15-page-loading-wait.md) |
| TCON-ROUTE-01 | 已有回归 | `task.offered/accepted` 只路由到发起连接；取消、断线和迟到结果不串页 | `tests/server-routing.test.ts`、`tests/e2e/runtime-multi-page.spec.ts` |
| TCON-AUTH-01 | 已有回归 | 高副作用点击映射为业务化确认文案，且不能被 `ready_for_submit` 绕过 | `tests/agent.test.ts`、Agent E2E |
| TCON-DOM-01 | 长期回归 | 通用 DOM discovery/执行不含业务侵入 | 既有 Runtime、E2E 与 P0 benchmark 测试 |

## 长期产品风险

| ID | 风险 | 跨 Spec 原因 |
| --- | --- | --- |
| R-PROJ-01 | 工具历史或 workspace 事实无边界进入模型输入 | 影响所有 Agent 页面协作与后续模型配置 |
| R-DIAG-01 | 多组件终态缺少关联证据 | 影响真实页 SDK、AgentCore、Run 控制和未来 Adapter 的排障 |
| R-PRIV-01 | 调试与摘要链泄露真实页面内容 | 横跨浏览器 debug、服务端 logging 与上下文管理 |
| R-RUN-01 | 旧 run/handle/人工接管状态泄漏到新 run | 横跨 workspace、工具 gateway 与 DOM 执行 |

## Spec 索引

- [执行浮条实施计划](../docs/superpowers/plans/2026-09-08-compact-collaboration-workbench.md) → [测试分析](./requirements/2026-09-08-compact-workbench/2026-09-08-compact-workbench-test-analysis.md) / [用例](./requirements/2026-09-08-compact-workbench/2026-09-08-compact-workbench-test-cases.md)。关联 TCON-UI-01、TCON-UI-02、TCON-RUN-01；核心自动化已执行，扩展视觉/探索验收见用例文件末尾覆盖限制。

## 协作 UI 的共享测试边界（2026-09-08 补充）

用户在宿主填单过程中通过 Overlay 控制 AI；Overlay 经 iife-entry/RuntimeClient 将暂停、继续、取消及人工交接连接到 AgentCore。视图变化与任务状态属于不同维度，UI 消息重渲染不得派发任务命令。核心交互已有单元和浏览器回归；200% 缩放、屏幕阅读器播报和完整探索章程仍未执行。

FakeElement 单测可验证公开事件、记录及回调次数，不能证明浏览器焦点、滚动、Shadow DOM 遮挡和移动端可操作性；这些由真实浏览器检查补齐。该限制同时适用于 TCON-UI-01 与 TCON-RUN-01。

## 既有 Spec

- [工作台会话、运行控制与热策略缓存](../docs/superpowers/specs/2026-08-31-workspace-session-and-run-controls-design.md)
- [AgentCore 上下文投影与服务端可观测性](../docs/superpowers/specs/2026-09-01-agent-context-projection-observability-design.md)

## 项目下一步

当前自动化回归已覆盖 M2 后稳定化主链路。下一步先补真实模型长任务、真实 Maycur 页面加载/锚定问题/弱网首启与移动端视觉 UAT，再为 M3 Adapter Spike 冻结最小验收范围和判定依据；不要把 mock、fixture 或 DemoPageAdapter 通过结论写成真实 Maycur 验收。
