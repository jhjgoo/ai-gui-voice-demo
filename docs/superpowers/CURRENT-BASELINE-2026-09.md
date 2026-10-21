# 当前实现基线（2026-09-15）

这份文档是里程碑设计文档与当前代码冲突时的事实索引。历史计划保留原始决策和执行证据，不再单独作为当前实现说明。

> 2026-09-22 设计更新：[共享页面执行与 JEV 自主推进](specs/2026-09-22-shared-page-execution-jev-autonomy-design.md)及[实施计划](plans/2026-09-22-shared-page-execution-jev-autonomy.md)是下一版目标，尚未实现/验证，不能用来解释为当前已具备能力。它取代旧 gate 方案的实施顺序；既有代码与历史测试证据保留。

## 当前可运行链路

| 能力 | 当前状态 | 证据 |
| --- | --- | --- |
| M1 Harness | 保留 `/harness` 回归入口，不是正式嵌入架构 | `src/web/m1-harness`、`tests/e2e/expense-flow.spec.ts` |
| M2a 同页 IIFE Runtime | 已实现 Shadow DOM、WebSocket、页面注册、task offer/accept、通用 observe/execute | `src/web/sdk-runtime`、Runtime E2E |
| M2b 协作交互 | 已实现活动流、候选、接管、暂停/继续/取消、workspace run 控制 | `CollaborationOverlay.ts`、`SessionCoordinator.ts` |
| M2D Generic DOM | 已实现 composed tree、affordance、surface、opaque handle、ExpectedEffect、稳定性检查 | `DomObservation.ts`、`DomActionExecutor.ts`、`PageRuntime.ts` |
| Structured Agent loop | 正式 Server 默认使用单一 `AgentDecision` wire schema；已实现格式修复一次、动作批次编译、反思/记忆/下一步目标、短 ID alias、通用授权事实投影、无进展停止和进展感知的单次受控重试；低层 legacy seam 仅供显式测试，脚本模式不绑定模型 | `agent-decision.ts`、`agent-decision-invoker.ts`、`context-bound-agent-loop.ts`、`action-batch-policy.ts`、`model-projection.ts`、`agent.ts` |
| 页面加载等待 | 已实现初始空内容 3 秒有界重扫，以及 Agent 显式 `wait_page` 后重观察；等待会扣除模型推理期间已流逝时间 | `PageRuntime.ts`、`agent.ts`、PageRuntime/Agent/E2E 测试 |
| Agent 必填终态保护 | Agent 消费当前可见控件的原生 `required` / `aria-required` 事实；必填值为空时不能进入 `ready_for_submit` 或发起高副作用授权。视觉星号不由 Generic Core 推断，留给未来 Maycur Adapter | `DomObservation.ts`、`agent.ts`、Agent/PageRuntime E2E 测试 |
| 锚定用户问题 | 已实现独立于协作工作台的页面锚定问题层，支持左右/下方/移动端 fallback、过期锚点回退、回答后恢复 Agent | `AnchoredUserQuestionPrompt.ts`、`QuestionAnchorLayout.ts`、anchored-user-question E2E |
| 高副作用授权确认 | 已实现业务化授权文案（如「是否点击『提交报销单』？」、「暂不提交／确认提交」）并锚定到目标按钮；协议仍由稳定 option id 驱动 | `agent.ts`、`AnchoredUserQuestionPrompt.ts`、Agent/E2E 测试 |
| 任务来源路由 | 已实现 `task.offered/accepted` 绑定发起 run 的 socket；同时/续起/取消/断线任务不串到其它 Runtime 页面 | `execution-channel.ts`、`server-routing.test.ts` |
| 启动超时与冷启动 | 已实现 Runtime 启动阶段超时提示、重试和冷启动启动耗时观测；仍有真实弱网/首启 UAT 待补证 | `RuntimeClient.ts`、`runtime-startup-timeout.spec.ts`、`server-cold-start.test.ts` |
| 一次 fallback | 已实现动作级一次性兼容路径，仍受 Safety Gateway 与结果协议约束 | `DomActionExecutor.ts`、PageRuntime E2E |
| 用户接管恢复 | 已实现句柄失效、handoff journal、resume 前重新 observe；Generic Runtime 不自动续写业务字段 | `HumanHandoffJournal.ts`、`RuntimeClient.ts` |
| Workspace/context | 已实现进程内 journal、checkpoint、投影、一次 compaction retry、模型用量记录；不是持久化上下文 | `workspace-journal.ts`、`context-projector.ts`、`context-compactor.ts` |
| 服务端可观测性 | 已实现脱敏 lifecycle logger、tool/run/socket 终态和 failure code | `server-logger.ts`、`server.ts` |
| Demo Ant Design fixture | 已实现 adversarial fixture、TravelExpenseForm、DemoPageAdapter；不是 Maycur 生产 adapter | `TravelExpenseForm.tsx`、`DemoPageAdapter.ts` |
| 协作工作台 | 已实现首次运行收缩、最新活动浮条、完整历史、图标控制、候选/终态保留 | `CollaborationOverlay.ts` |
| 浏览器 UUID 兼容 | 已实现 randomUUID 缺失时的 getRandomValues UUID v4 fallback | `Uuid.ts`、runtime-injection E2E |

## 里程碑位置

2026-09-22 的 JEV-S0～JEV-S6 是新增专项的内部步骤，主要贡献于通用 Runtime 稳定化与真实页面取证；它们不代表下列项目里程碑重新开始或已经完成。编号与验收映射见[新设计第 0 节](specs/2026-09-22-shared-page-execution-jev-autonomy-design.md)。JEV 性能推广不作为 M3 的新增全局前置条件。

当前路线仍在 M2 后的通用 Runtime 稳定化段，尚未进入 M3：

1. M1、M2a、M2b 的既定自动验收已完成。
2. M2 后新增的 M2D、fallback/handoff、workspace/context、observability、compact workbench、structured Agent loop、任务来源路由、启动超时、锚定问题、高副作用授权确认和页面加载等待均已进入当前代码并纳入自动回归；这段是进入真实 Adapter 前的稳定化增量，不改变 Roadmap 的 M3 门槛。
3. M3 尚未开始交付：还没有真实 Maycur Web/H5 Adapter、真实页面字段语义映射或 App/H5 代表性 Spike。

## 仍未完成或未证明

- M3 真实 Maycur Web/H5 Adapter Spike 尚未完成；当前只有通用 Runtime 和 DemoPageAdapter。
- M4 费用报销生产可用化、草稿保存效率目标未实现/未测量。
- I1/I2 Managed Form Connector/标准表单路线未实现；M5 语音输入未实现。
- Agent 真实模型长任务、真实 Maycur 页面、弱网首启和移动端视觉验收仍有缺口；自动 E2E 主要使用 scripted、deterministic stub 或 mock Agent。
- Context projection 仍以 JSON 估算为主，尚未接入模型 tokenizer；withinBudget 强制门禁仍需收敛。
- workspace/journal 为进程内存，重启后不保留。

## 当前边界

SDK Core 保持业务无关；Maycur-specific 逻辑只能出现在 DemoPageAdapter、未来独立 Adapter 或 Demo Task Compiler。最终提交、审批、付款、发送、删除仍由用户完成。

当前 Runtime 协议没有把 `session.patch` 或完整 `FormSession` 下发到 SDK；候选确认和页面事实通过现行 Runtime 消息与 WorkspaceJournal 表达。旧 M2b 文档中的 `session.patch/FormSession SessionCoordinator` 段落是历史方案，不能作为当前接口契约。

## 文档维护规则

- 里程碑计划是历史执行记录；新增实现以本基线、代码和测试为准。
- Roadmap 只描述阶段状态和下一步，不复制旧计划的逐步任务。
- README 只描述可运行入口、边界和当前验证命令，不保留过时测试数字。
- 未验证的真实模型/真实 Maycur 结论标为未证明，不用 fixture 通过替代。
