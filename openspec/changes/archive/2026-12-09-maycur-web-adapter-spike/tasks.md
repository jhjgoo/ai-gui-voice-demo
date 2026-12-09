# Tasks

## 1. Phase 1 — Opt-in 脱敏 DOM 骨架快照与 Langfuse 同 Trace 关联

- [x] 1.1 实现脱敏结构化 DOM 骨架采集器（对应 `execution-observability` / `Opt in sanitized DOM skeleton trace correlation`、`TCON-OBS-01`）：新增 `src/web/sdk-runtime/DomSnapshotCollector.ts`，支持白名单属性保留、`obsIdx` 索引关联、脚本/样式/SVG 路径剥离、密码与输入值脱敏、48KB 硬截断（`truncated` 标记）及结构指纹去重；补充 `tests/dom-snapshot-collector.test.ts` 并通过 `npx vitest run tests/dom-snapshot-collector.test.ts`。
- [x] 1.2 接入客户端/服务端双端 Opt-in 旁路与 Langfuse 同 Trace 上报（依赖 1.1；对应 `execution-observability` / `Opt in sanitized DOM skeleton trace correlation`、`TCON-OBS-01`）：在 `src/shared/runtime-protocol.ts` 新增 `diagnostic.dom_snapshot` 消息 schema，在 `src/web/sdk-runtime/iife-entry.ts` / `RuntimeClient.ts` 增加默认关闭的 `diagnostics.captureDomSnapshot` 开关（仅首帧、结构变化、动作失败触发），在 `src/server/server.ts` 增加 `CAPTURE_DOM_SNAPSHOT=1` 开关并经 `ModelObserver.recordEvent({ event: 'dom.snapshot', ... })` 挂载到同一 `traceId` + `pageRevision`，验证不进入 LLM prompt 且不落普通日志；补充协议与观测单测并通过 `npx vitest run tests/model-observer.test.ts tests/runtime-client.test.ts`。
- [x] 1.3 [研究/基线采集] 真实每刻 Web 通用模式基线采集与痛点排序（依赖 1.2；对应 `maycur-web-adapter` / `Generic vs Adapter paired acceptance evidence`、`M3`）：在真实每刻 Web 打开 `CAPTURE_DOM_SNAPSHOT=1` + 客户端 `captureDomSnapshot: true`，用纯 Generic 模式运行 2~3 条代表性单据（差旅申请单、费用报销单），通过 Langfuse v4 `/api/public/v2/observations` 与本地日志双轨对账，将脱敏 DOM 骨架与 `PageObservation` 逐帧比对，产出基线痛点排序报告与首批脱敏 DOM Fixture（`docs/validation/2026-12-maycur-web-adapter-spike/baseline-analysis.md` 与 `tests/fixtures/maycur-web/`）。

## 2. Phase 2 — `PageAdapter` 合同扩展与独立构建产物

- [x] 2.1 扩展 `PageAdapter` 合同支持 `manifest` 校验、页面级观察 Hook 与状态诊断（对应 `page-observation-execution` / `Adapter manifest validation and page level observation`、`TCON-DOM-01`）：更新 `src/web/sdk-runtime/PageAdapter.ts`、`DomObservation.ts`、`PageRuntime.ts`、`iife-entry.ts`，校验 `manifest.apiVersion === 1`（兼容无 `manifest` 的既有 `DemoPageAdapter`）、接入可选 `observePage(document)`（收紧 `state`、去重合并 `validationErrors`、未匹配跳过元素补丁、抛错按 document 禁用）并记录脱敏诊断状态；补充回归测试并通过 `npx vitest run tests/page-runtime.test.ts tests/runtime-client.test.ts`。
- [x] 2.2 建立独立 Maycur Adapter 构建产物与物理隔离校验（依赖 2.1；对应 `sdk-bootstrap` / `Independent platform adapter artifact delivery`、`M3`）：在 `vite.config.ts` 新增 `--mode adapter-maycur` 输出 `dist/maycur-page-adapter.mjs`，更新 `package.json` 的 `build` 脚本与 `scripts/dev.mjs` 开发构建/预览，并在 `tests/build-output.test.ts` 增加断言验证 `dist/ai-page-runtime.iife.js` 不含每刻 Adapter 标识且独立产物可导出合法 `PageAdapter`；通过 `npm run build` 验证。

## 3. Phase 2 — 证据驱动的 Maycur Web Adapter 实现与脱敏 Fixture 回归

- [x] 3.1 实现 Maycur Web 页面识别与页面级观察补充（依赖 1.3、2.1、2.2；对应 `maycur-web-adapter` / `Maycur Web page detection and unknown page degradation`、`Maycur Web page level observation supplement`）：在 `src/web/maycur-adapter/` 实现带 `manifest: { id: 'maycur-web', version: '0.1.0', apiVersion: 1 }` 的 Adapter 入口，覆盖每刻页面特征识别、陌生页面零副作用退回 Generic、主表/Modal/Drawer 活动层识别、平台 loading/骨架屏态识别与可见表单红字校验错误提取；补充脱敏 Fixture 单测并通过 `npx vitest run tests/maycur-web-adapter.test.ts`。
- [x] 3.2 实现基线 TOP 高频复合组件语义补充与原语计划（依赖 1.3、3.1；对应 `maycur-web-adapter` / `Maycur Web complex component primitive plans`、`TCON-ACT-01`）：依据任务 1.3 的真实基线痛点排序，在 `src/web/maycur-adapter/` 定向实现 TOP 2~3 类每刻 Web 复合控件（候选：日期/日期范围选择器、城市/远程搜索下拉、顺序 Modal/Drawer 明细交互）的 `supplement` 与 `plan`；禁止硬编码业务文案/风控词，并验证正常邻例、未派发回退 Generic、部分派发/uncertain 不重放；通过 `npx vitest run tests/maycur-web-adapter.test.ts` 与 `npm run test:e2e` 验证。

## 4. Phase 3 — 真机 A/B 验收与全量门禁收口

- [x] 4.1 [真机验收] 真实每刻 Web 同条件 Generic vs Maycur Web Adapter A/B 对照（依赖 2.2、3.2；对应 `maycur-web-adapter` / `Generic vs Adapter paired acceptance evidence`、`M3`、`TCON-OBS-01`）：重启开发服务并核对健康检查与 `dist/ai-page-runtime.iife.js` / `dist/maycur-page-adapter.mjs` 实际产物身份（R11），在真实每刻 Web 相同单据与模型配置下分别运行纯 Generic 与开启 Maycur Adapter，完成 Langfuse v4 双轨对账（记录所有尝试、独立页面终态 oracle、LLM 轮次、Tool 步数、总耗时、token/缓存命中、失败重试与费用未知声明），并验证陌生页面安全降级；沉淀验收报告至 `docs/validation/2026-12-maycur-web-adapter-spike/REPORT.md`。
- [x] 4.2 全量确定性门禁与活文档同步（依赖 3.2、4.1）：运行 `npm run verify:contract`、`npm run spec:check`、`npm run docs:check` 与 `git diff --check` 全绿；同步核对 `openspec/README.md`、`openspec/roadmap.md`、`testing/TCO.md` 状态声明与实际验收证据一致。
