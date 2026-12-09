# Proposal

## Why

在通用 ReAct + Skill 架构稳定落地后，真实每刻（Maycur）Web 差旅申请实测（[2026-12 实测报告](../../../../docs/validation/2026-12-pi-agent-skill-runtime/REPORT.md)）表明纯 Generic DOM 虽可 0 报错跑通，但单程差旅单仍需 27 次 LLM 调用、28 次 Tool 调用、耗时 49.2 秒；多城行程需跨 4 段 trace。主要摩擦集中在日期选择器、城市/远程搜索下拉、子表 Modal/Drawer 明细、异步 loading 与可见校验错误等每刻 Web 复杂交互。

按 [openspec/roadmap.md](../../../roadmap.md) 里程碑排期，现已进入 **M3（真实 Maycur Web 与 App/H5 Adapter Spike）**。为避免盲猜 DOM 结构或堆砌无数据支撑的组件库，本变更先聚焦 **M3-A：Maycur Web Adapter Spike**，采用“显式采集真实脱敏 DOM 基线 → 升级 Adapter 合同并构建独立 Maycur Web Adapter → 同条件真机 Generic vs Adapter 量化对照”的数据驱动闭环。

## What Changes

1. **Opt-in 脱敏 DOM 骨架采集与 Langfuse 同 Trace 关联（Phase 1）**
   - 在 SDK 与 AgentCore 之间新增显式开关控制（默认关闭）的脱敏结构化 DOM 快照旁路，仅在首帧、关键结构变化（Modal/Drawer/Portal 打开或切换）及动作失败帧采集受控体积的 DOM 骨架（保留 `tag`/`class`/`role`/`aria-*`/`data-*`/短 label 与对应 `PageObservation` 元素索引，剥离脚本、样式、SVG 路径及密码/敏感值）。
   - AgentCore 将快照作为独立 `dom.snapshot` 事件挂载到当前活跃 `traceId` 与 `pageRevision` 的 Langfuse trace 中，不进入 LLM 上下文、不写入普通 stdout/JSONL 诊断日志，用于与 AI 实际拿到的 `PageObservation` 逐帧对照分析。
2. **补齐 `PageAdapter` 合同与独立构建链路（Phase 2）**
   - 扩展 `PageAdapter` 合同：增加 `manifest`（`id`、`version`、`apiVersion`）校验、页面级观察 Hook（识别是否为目标每刻页面、补充页面 `state` loading 信号与表单可见校验错误 `validationErrors`），以及加载/命中/降级状态的安全诊断输出；保留现有 `supplement` 与 `plan` 语义及“未派发可回退、已派发/uncertain 不重放”的安全边界。
   - 在同一仓库新增独立构建产物 `dist/maycur-page-adapter.mjs`（与 `dist/ai-page-runtime.iife.js` 分离），通过宿主受信 `platformAdapter.load` 懒加载接入，确保每刻逻辑不污染 SDK Core。
3. **证据驱动的 Maycur Web Adapter 实现与真机 A/B 对照（Phase 2–3）**
   - 基于 Phase 1 真实每刻 Web 通用模式 trace 暴露出的 TOP 痛点，沉淀脱敏本地 DOM Fixture 与单测，定向实现 Maycur Web Adapter（覆盖动态主表语义补充、日期/日期范围选择器、城市/远程搜索下拉、顺序 Modal/Drawer 明细、loading 稳定信号与红字校验错误提取中的实测高频项）。
   - 在真实每刻 Web 典型单据（如差旅申请单、费用报销单）上执行同条件 Generic 基线 vs Maycur Web Adapter 对照，用 Langfuse 双轨对账记录 LLM 轮次、总耗时、token 用量、成功率及陌生页面安全降级结果。

### Non-Goals

- 本变更不覆盖 **App/H5 Adapter Spike（M3-B）**（待 Web Spike 结论收敛后再评估是否共享入口）。
- 不承诺 M4“草稿保存总人工时间下降 ≥30%”或全量每刻单据适配；不替代生产鉴权、CSP/CORS 生产发布或附件自动上传。
- 不建设插件市场、远程 Adapter Registry、多 Adapter 仲裁、热更新或第三方沙箱。
- Page Adapter 不持有 `FormSession`、不替用户做业务候选决策、不硬编码业务文案/风控词、不调用创单或业务接口。

## Capabilities

### New Capabilities

- `maycur-web-adapter`: 真实每刻 Web 平台的独立 Page Adapter 能力，涵盖页面匹配、主表与 Modal/Drawer 语义补充、loading/校验错误信号、实测高频复合组件原语计划、脱敏 Fixture 回归及陌生页面安全降级。

### Modified Capabilities

- `execution-observability`: 新增受显式开关控制的脱敏 DOM 骨架快照通道，将关键帧真实 DOM 骨架按 `traceId`/`pageRevision` 关联写入 Langfuse 同一 trace，且严格隔离于 LLM 输入与普通诊断日志。
- `page-observation-execution`: 扩展 `PageAdapter` 合同以支持 `manifest` 版本校验、页面级观察补充（页面识别、loading 信号、可见校验错误）及 Adapter 加载/降级可观测诊断。
- `sdk-bootstrap`: 新增独立构建的 Maycur Web Adapter 静态产物及本地开发/书签受信加载接入方式，保持通用 IIFE 不耦合平台代码。

## Impact

- **里程碑映射**：对应 [openspec/roadmap.md](../../../roadmap.md) 中的 **M3（Web 部分）**，受 [2026-08-19 Platform Adapter 轻量插件架构设计](../../../../docs/superpowers/specs/2026-08-19-platform-adapter-plugin-architecture-design.md) 约束；保留既有 `M3` / `TCON-DOM-01` / `TCON-ACT-01` / `TCON-OBS-01` 编号。
- **影响模块**：
  - 协议与观测：`src/shared/runtime-protocol.ts`、`src/server/server.ts`、`src/server/model-observer.ts`、`src/web/sdk-runtime/RuntimeClient.ts`、`src/web/sdk-runtime/DomObservation.ts`。
  - SDK Adapter 底座：`src/web/sdk-runtime/PageAdapter.ts`、`src/web/sdk-runtime/PageRuntime.ts`、`src/web/sdk-runtime/iife-entry.ts`。
  - 新增独立 Adapter 模块与构建：`src/web/maycur-adapter/`、`vite.config.ts`、`package.json`、`scripts/dev.mjs`。
  - 测试与验收：`tests/`（新增 DOM 快照脱敏与触发单测、Adapter 合同单测、Maycur 脱敏 Fixture 回归、构建产物隔离测试）及 `docs/validation/` 真机 A/B 验收报告。
