# OpenSpec 变更归档索引

本目录存放已停止作为当前开发入口的 OpenSpec change。归档表示该工作包不再 active，不代表功能完成、产品验收通过或未完成任务被取消。归档时保留原有复选框、未完成项和证据；未采纳的 delta spec 不自动合并到主规格。

## 2026-10-20 暂停的 JEV / Gate 工作

以下四个 change 按用户决定归档，所有 delta spec 均未同步到现行主规格。未完成任务保持未勾选：

| Change | 归档时进度 | 未完成 | 归档内容 |
|---|---:|---:|---|
| [agent-gate-primary-mode](./2026-10-20-agent-gate-primary-mode/proposal.md) | 3/16 | 13 | Agent + Gate 对照；Gate 后续暂缓，先改善普通 Agent |
| [jev-decision-input-experiments](./2026-10-20-jev-decision-input-experiments/proposal.md) | 43/61 | 18 | JEV 决策输入、剪枝与局部工具实验 |
| [jev-object-progress-evidence](./2026-10-20-jev-object-progress-evidence/proposal.md) | 5/10 | 5 | JEV 对象进度、归属及独立读回实验 |
| [jev-recovery-acceptance](./2026-10-20-jev-recovery-acceptance/proposal.md) | 52/81 | 29 | JEV PLAN、恢复和完整任务验收 |

上述 change 共保留 65 项未完成任务。归档时没有勾选未完成任务、改写验证结论或合并 delta spec。目录移动后，仅修正了归档文档中因层级变化而失效的本地相对链接；历史任务与验证内容仍按原样保留。

## 2026-10-21 模型接入工作

以下三个 change 按用户决定归档，其 delta spec 已合并到现行 `runtime-mode-isolation` 主规格。归档不扩大各验证报告的证据层级：

| Change | 归档时进度 | 未完成 | 归档内容 |
|---|---:|---:|---|
| [add-glm-5-3-flashx-agent-model](./2026-10-21-add-glm-5-3-flashx-agent-model/proposal.md) | 13/13 | 0 | 智谱 GLM-5.3-FlashX provider、thinking 与工具绑定兼容 |
| [add-mimo-v2-6-pro-ultraspeed-agent-model](./2026-10-21-add-mimo-v2-6-pro-ultraspeed-agent-model/proposal.md) | 8/12 | 4 | 小米 MiMo provider；真实 Runtime 业务结果和远端 trace 仍未通过 |
| [add-qwen3-8-flash-agent-model](./2026-10-21-add-qwen3-8-flash-agent-model/proposal.md) | 8/8 | 0 | 百炼 Qwen3.8-Flash provider 与受控单字段 Runtime 验证 |

MiMo 的 4 项未完成任务继续保留在归档任务清单中，不因归档视为完成或取消。

## 2026-10-21 隐藏目标恢复

| Change | 归档时进度 | 未完成 | 归档内容 |
|---|---:|---:|---|
| [recover-agent-hidden-target](./2026-10-21-recover-agent-hidden-target/proposal.md) | 5/6 | 1 | 结构化 Agent 引用当前投影未展示的旧目标时允许一次决策修复 |

该 change 的 delta spec 已合并到现行 `agent-execution` 主规格。日常服务重启核对和用户真实大表单复验保持未完成，归档不表示真实业务复验通过。

## 2026-12-07 质量与前端审计整改

| Change | 归档时进度 | 未完成 | 归档内容 |
|---|---:|---:|---|
| [audit-quality-remediation](./2026-12-07-audit-quality-remediation/proposal.md) | 19/19 | 0 | 22 项项目与前端质量审计整改、质量门禁、SDK/服务端/UI 修复及受控入口冒烟 |
| [agent-long-task-efficiency](./2026-12-07-agent-long-task-efficiency/proposal.md) | 13/16 | 3 | 普通 Agent 长任务有界历史摘要、按需页面投影与 Prompt Cache 稳定前缀（默认仍为 baseline） |
| [preserve-active-calendar-projection](./2026-12-07-preserve-active-calendar-projection/proposal.md) | 7/10 | 3 | 大页面通用交互区域观察与有界完整投影、活动/弹窗优先级与 `inspect_scope` 死循环保护（默认仍关闭） |

上述三个 change 的 delta spec 已合并到现行主规格（`acceptance-evidence`、`agent-execution`、`page-observation-execution`、`sdk-bootstrap`）；未勾选的固定条件真实模型对照、默认开关采纳与原业务页面 UAT 仍保留在归档任务清单中，不因归档关闭。

## 2026-12-08 `pi-agent-core` 引擎迁移与 Skill 按需加载

| Change | 归档时进度 | 未完成 | 归档内容 |
|---|---:|---:|---|
| [pi-agent-skill-runtime](./2026-12-08-pi-agent-skill-runtime/proposal.md) | 10/10 | 0 | 普通 Agent 真实模型路径迁移至 `pi-agent-core` + `pi-ai`、原生多工具调用、服务端受信 `skills/` 按需加载、Langfuse `tool.*` 观测与真实每刻 Web 差旅验收（[`REPORT.md`](../../../docs/validation/2026-12-pi-agent-skill-runtime/REPORT.md)） |

该 change 的 delta spec 已合并到现行 `agent-execution` 与 `skill-runtime` 主规格；`@langchain/*` 保留供 `options.model` 确定性测试兼容路径使用，不替代 M3/M4 业务适配与效率基线验收。

## 2026-12-09 M3-A Maycur Web（`ng` 旗舰版）Adapter Spike

| Change | 归档时进度 | 未完成 | 归档内容 |
|---|---:|---:|---|
| [maycur-web-adapter-spike](./2026-12-09-maycur-web-adapter-spike/proposal.md) | 9/9 | 0 | Opt-in 脱敏 DOM 骨架入 Langfuse 同 trace、`PageAdapter` v1 合同与 `dist/maycur-page-adapter.mjs` 物理隔离构建、Maycur `ng` 旗舰版 Web 复合组件适配及真机 A/B 验收（[`REPORT.md`](../../../docs/validation/2026-12-maycur-web-adapter-spike/REPORT.md)） |

该 change 的 delta spec 已合并到现行 `maycur-web-adapter`、`execution-observability`、`page-observation-execution` 与 `sdk-bootstrap` 主规格；M3-B App/H5、其他产品线（`pms`/`aiaudit`）与 M4 效率门槛仍保持显式开放边界。

## 仍按原路径保留的历史材料

`docs/superpowers/plans/`、`docs/superpowers/specs/`、`docs/research/`、`docs/validation/`、`testing/requirements/` 和 `openspec/migration/` 下的历史 JEV 研究、计划、评审、测试条件及失败报告均保留原路径，作为来源和证据，不代表当前待实施项。文档来源与迁移去向见[迁移总表](../../migration/README.md)、[JEV 逐文审阅](../../migration/jev-review.md)、[未闭合历史项](../../migration/open-items.md)。

JEV 自治填单、独立 Gate 与 JEV 参数实验目前不作为开发主线。普通 Agent ReAct 的速率与稳定性优化由新的 active change 跟踪；待有完整任务证据后，再决定是否恢复 JEV/Gate。
