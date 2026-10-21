# JEV 局部执行优化 Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development for independent modules; root owns shared integration and final verification. Existing user authorization is to implement the approved design continuously.

**Goal:** 在复杂页面及局部回退后实际恢复 Jev，保留任务计划，并让执行归属可观测。

**Architecture:** 保留单一 AgentCore 循环和执行器。控制器持久状态、局部上下文和 typed diagnostics；主循环只临时让出一轮给原 LLM。已有活动协议兼容扩展绝对计数快照。

**Tech Stack:** TypeScript、Zod、LangChain、Vitest、Playwright，无新增依赖。

**Spec:** [已批准设计](../specs/2026-09-21-jev-local-recovery-design.md)

## Global Constraints

- 不覆盖现有未提交工作；只做增量修改，不提交密钥。
- 完整观察及现有授权、必填、批量边界、暂停／取消与防重始终生效。
- 局部上限 180 候选、序列化请求 128 KiB；不做盲目前 N 截断。
- 原模式不改变；原始任务值和当地时间语义保留。
- 真实测试只使用合成任务／本地页面，不操作用户正在填写的业务表单或提交业务单据。

## Review Focus

1. 大首页缩小后恢复而非整轮停用；无关 revision 不能制造新尝试。
2. 重复标签和多弹窗不能因裁剪假装唯一。
3. 暂停迟到结果、用户修正、重绘和文档切换不能复用旧句柄。
4. 部分未知字段不能导致猜值；已知独立字段可以继续。
5. 统计须区分推理、采用、执行及回读，跨恢复和协议重复不能双计。

## Task 1：控制器与局部观察

Files: `src/server/jev-context.ts`（新增）、`jev-fill-controller.ts`、`jev-client.ts`，对应测试。

Produces: `createJevControllerState()` / `JevControllerState`；构造参数增加 `state`、`onDiagnostic`；`next(observation)` 保持动作／wait／fallback，fallback 增加 `reasonCode`；`noteActionResult(status)` 可供主循环传递上次动作状态。

诊断为 `{event:string, reasonCode?:string, details?:Record<string,unknown>}`，details 仅安全计数、ID、结构信息；原始业务值不可进入默认诊断。任务文本变化由新控制器读取、持久状态做事实版本管理。

- [x] 写区分性失败测试：250 元素有局部表单、超限后变小恢复、相同语义不重试、部分未解决、恢复状态、provider 冷却；运行 `npm test -- tests/jev-fill-controller.test.ts tests/jev-client.test.ts tests/jev-context.test.ts`。
- [x] 实现纯局部投影、精简备值、计划状态复用、结构化原因与有界重新尝试；复用现有 SDK 动作。
- [x] 同一命令转绿并报告 API 与覆盖边界。

## Task 2：调用与路由观测

Files: `src/server/model-observer.ts`、`tests/model-observer.test.ts`。

Produces: purpose 增加 `llm_recover`、`llm_verify`；`recordEvent({event,episodeId?,decisionId?,reasonCode?,details?})` 记录非模型路由事件；调用记录支持 episodeId、decisionId、requestId、details。本地及远端均保存 session/task 关联；按 purpose 命名、真实 token 用量映射，capturePrompts 管理敏感内容。

- [x] 先添加本地 session 关联、路由非 generation、用途名称和真实用量属性的失败断言。
- [x] 实现兼容扩展；`npm test -- tests/model-observer.test.ts` 通过。

## Task 3：协议与界面绝对快照

Files: `src/shared/runtime-protocol.ts`、RuntimeClient、CollaborationOverlay、iife-entry 及相关测试。

Produces: `ExecutionSnapshot`：sequence，engine（jev/llm_plan/llm_recover/llm_verify），jevCalls，jevAccepted，jevActions，llmPlanCalls，llmRecoverCalls，llmVerifyCalls，可选 reasonCode/reason；activity 可选 execution。新 SDK 使用 `sdkVersion=m2a-jev-metrics-v1`，旧消息仍可解析。根任务在 server 按此版本仅给新 SDK 发送新字段。

- [x] 先写模式与执行引擎区分、绝对快照去重、无快照 unavailable、终态仍保留统计的失败测试。
- [x] 添加轻量摘要而非独立仪表盘；运行相关协议／UI 测试；增加真实浏览器受控帧覆盖。

## Task 4：AgentCore 集成（根任务）

Files: `agent.ts`、`server.ts`、`tests/jev-agent.test.ts`、`tests/server-routing.test.ts`。

- [x] RunContext 持久传递控制器状态和汇总；删除普通回退处 `jev=undefined`，每轮 next 决定是否调用原 LLM；原 lastActionStatus 传给 controller。
- [x] 将备值、Jev、恢复、核对的调用归入用途；把编译采用和实际执行结果按决策来源计数；路由原因进入 observer 和活动。
- [x] 为服务端注册版本建立关联，旧 SDK 发原活动形状；新 SDK 附 execution。
- [x] 受控集成：LLM 一轮恢复→Jev 连续执行、暂停恢复保留计划、错误／回读不误计数；先失败再修复并运行相关回归。

## Task 5：证据、收益试验与交付

- [x] 完整单元、构建、浏览器回归；独立源码审查只看此次基线之后变更。
- [x] 添加可重复的合成本地任务真实模型对照入口；记录每次原始结果、token 和调用来源。先小样本检验，不宣称代表真实 Maycur 收益；六类五对的目标及缺口如实记录。
- [x] 更新 README、测试分析和验证记录；真实业务提交和未确定费用不编造成实测结果。

## 执行记录

用户已批准设计并明确要求落地；本计划在当前任务直接执行。当前 checkout 包含此前工作的必要变更，原地增量实现并留存 `.superpowers/jev-local-recovery/baseline` 供独立审查；不切分丢失现有内容的 worktree，不自动打包提交其他改动。

接口检查：Task 1 状态／diagnostics → Task 4；Task 2 observer API → Task 4；Task 3 snapshot → Task 4 server；前三项各自拥有独立文件，根任务独占 agent/server。所有跨模块接口在本计划定义；测试先覆盖协议行为而非私有实现。


落地审查补充：修复取消中请求污染恢复尝试、立即恢复早于旧请求返回的竞态；对不可撤销的已完成执行使用回读证据计数，不因暂停抹掉；编译采用与实际尝试分开记录，授权动作另记关联事件。遥测不阻塞授权后的状态提交。最新最终运行与收益限制见 `docs/validation/2026-09-21-jev-local-recovery.md`。
