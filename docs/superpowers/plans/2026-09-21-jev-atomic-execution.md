# JEV 原子填单执行实施计划

> 使用 Superpowers 的测试先行与独立任务并行工作流实施，最后统一审查；用户已于方案交付后明确要求开始优化，直接执行。

**Goal:** 让明确字段和下拉操作连续免主模型执行，修复本次 trace 中的污染、身份、候选、恢复与计数问题。
**Architecture:** 复用当前 AgentCore、JevFillController、DOM owner 和动作编译器。控制器提供局部操作与明确退出原因，执行与完成检查保持单一入口。
**Tech Stack:** TypeScript、Zod、Vitest、Playwright、现有 TypeSafe HTTP client。
**Spec:** [优化方案](../specs/2026-09-21-jev-atomic-execution-design.md)。

## 全局约束与复核重点

- 保留已有工作区变更；任务前源文件副本在 `.superpowers/jev-atomic-execution/baseline`；不复制环境密钥、不提交整个脏工作区。
- shell 使用 rtk；代码发现优先知识图谱；无图覆盖时读取真实源码。
- 复用句柄、owner、授权、防重、暂停机制；业务名称不进入硬编码；用户值不截断。
- 隐藏 aria 标签合法，style/script 内容不合法；重排行不能沿用错误绑定；错误值不能算确认；计划完成不能冒充用户任务完整；无关 DOM 更新不能刷新恢复预算。
- 本轮先落实 A/B/C 及对应验证；日期与多行沿用已有能力，未实现扩展须明确记录，不能宣称方案所有推广目标达成。

## Task 1：观察与身份（独立子任务）

Files: `src/web/sdk-runtime/DomObservation.ts`、`src/server/jev-context.ts`、`tests/jev-context.test.ts`、新增实际浏览器 DOM 回归文件。
Interfaces: 保持 PageObservation schema、buildJevContext、jevIdentity 导出兼容。

- [x] 先增加真实 DOM 名称污染／合法隐藏标签／空值检查以及身份变形测试，运行并记录预期失败。
- [x] 名称读取过滤非业务子树；保留显式标签语义；空值属性不省略；身份不含动态祖先 label，保留文档／节点／行隔离。
- [x] 运行定向回归，报告重挂载／重复行边界，不将稳定 label 当实例键。

## Task 2：原子控制器（独立子任务）

Files: `src/server/jev-fill-controller.ts`、`tests/jev-fill-controller.test.ts`。
Interfaces: `next(observation)` 保持 actions/wait_page/fallback，新增安全完成结果如需必须先通知集成人；`noteActionResult` 保持现有调用兼容；新增 `noteObservation` 若需要也通知集成人。

- [x] 先写文本与 readonly combobox 连续执行、owned option 选择、导航依赖、同障碍有限恢复测试，观察预期失败。
- [x] 计划显式区分字段／导航操作，移除全局 next；兼容已有字段计划用于受控回归。候选按动作能力供给，当前 owner 才能选择选项；批量独立判断，执行前检查冲突。
- [x] 稳定绑定复用；正确值读回才完成；局部失败按操作和相关证据有界重入，普通 LLM 进展可解除障碍。
- [x] 输出可读 criteria、逐项采用与退出诊断；保留阈值、安全预算和 no_match。
- [x] 运行控制器回归并记录接口变化与限制。

## Task 3：AgentCore 集成与计数（主任务）

Files: `src/server/agent.ts`、`src/server/semantic-action-progress.ts`、`tests/jev-agent.test.ts`、必要的既有观测测试。

- [x] 回归空值→期望值、空值→错误值、已有值与延迟回读；确认动作源能从实际读回追溯。
- [x] 接入控制器新的恢复／完成契约；恢复上下文只传当前障碍必要信息，任务安全守卫保留。
- [x] 单独保护不完整任务审核；只有可靠任务契约才省主模型终审。若当前外部输入缺可信完整性标记，保留终审并准确记录这一限制，禁止信任模型自报完整。
- [x] 文本＋下拉集成观察调用数、采用、派发、读回、主模型恢复和完成状态。

## Task 4：真实验证、审查与交付

Files: `scripts/benchmark-jev.ts` 或有界浏览器真实模型探查脚本、`docs/validation/2026-09-21-jev-atomic-execution.md`、JEV 测试分析与 TCO。

- [x] 运行 `rtk npm test`，随后 `rtk npm run build`，构建完成后再运行 `rtk npm run test:e2e`，不得并发构建与 E2E。
- [x] 使用真实 DOM 隔离草稿和真实模型做小样本对照，原始结果脱敏落盘；记录全部调用和失败，不能把模拟浏览器计时当真实业务收益。
- [x] 对本轮差异做独立审查并修复实质问题；核对 Langfuse IO／采用／读回，内容开关保持原行为。
- [x] 核对本地运行服务确实加载最新版本，报告健康状态和需要刷新 SDK 的情况。
- [x] 更新实现状态、测试证据、未覆盖范围及下一轮推广门槛；不把小样本结果当稳定提速承诺。


## 实施证据

当前已完成观察、控制器、Agent集成、真实Chrome/API配对与独立审查修复；具体红绿、远端Langfuse IO、服务加载证据见[验证记录](../../validation/2026-09-21-jev-atomic-execution.md)。最终单元655通过/5跳过、完整浏览器136通过/4跳过，构建通过。已完整重启开发服务并验证HTTP实际SDK与磁盘产物代码一致。
