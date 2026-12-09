# M3-A 验收报告：Maycur Web Adapter Spike（`ng` 旗舰版费控）

- **验收日期**：2026-12-08 ~ 2026-12-09
- **关联变更**：[`maycur-web-adapter-spike`](../../../openspec/changes/archive/2026-12-09-maycur-web-adapter-spike/proposal.md)（分支 `feature/maycur-web-adapter-spike`）
- **交付产物与版本身份（R11）**：
  - 通用运行时：`dist/ai-page-runtime.iife.js`（零每刻 Adapter 代码污染，由 `tests/build-output.test.ts` 自动门禁校验）
  - 独立平台适配器：`dist/maycur-page-adapter.mjs`（`manifest: { id: 'maycur-ng-web', version: '0.1.0', apiVersion: 1 }`，支持跨源 ESM 动态挂载）
  - 测试模型与模式：`deepseek-v4-flash`（普通 Agent ReAct 模式，非思考模式）；远端观测为 Langfuse v4（`/api/public/v2/observations`），`CAPTURE_DOM_SNAPSHOT=1` + 客户端 `diagnostics.captureDomSnapshot: true` 仅用于排查/基线采集，默认关闭。
  - 费用口径声明：provider 美元计费接口未接入，实际费用标注为**未采集**；以下 token 与耗时均以 Langfuse v4 远端观测为准（R16）。

---

## 1. 通用基线 vs Maycur NG Web Adapter 实机对照（R10 / R16）

### 1.1 差旅申请单（3 段行程 + 预估费用）

| 对照组 | Trace IDs（Langfuse v4） | 场景说明 | 总耗时 | LLM 轮次 | Tool 调用 | 关键动作耗时 / 观测 | 终态与失败统计 |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| **Pure Generic 基线** | `27c7fab2` + `0d94620a` + `82a8dcb4` | 3 段国内热门城市（上海→北京→杭州） | **94.5s** | **54** | **52** | `select(单程往返)` 3.8–4.2s；`select(开始时间)` 3.6–4.4s；335,186 in / 241,664 cache / 4,522 out | 完成，过程含 **6 次** `stale`/`rejected`/`partial` |
| **Maycur Adapter（迭代后）** | `5fab497c` + `15b1efd3` | 3 段**非热门县级市**（婺源县→景德镇市→南昌市→婺源县） | **73.3s**（**-22.4%**，含更难县级市搜索） | **44**（**-18.5%**） | 44 | `select(单程往返)` 降至 **1.68–1.89s**；`select(开始时间)` 降至 **1.05–1.19s**；支持「继续添加行程」后主表已保存条数与预填出发地识别 | 完成（业务页面 3 段行程与金额均落盘） |
| **Maycur Adapter（国际单程/往返）** | `8f390898` + `9305b6c4` + `83d49a27` | 国际往返差旅（莫斯科，含用户确认） | **40.5s** | **26** | 26 | 日期/单程往返 1-shot 稳定命中；注：国际城市需点「国际」Tab，当前适配器仅对国内搜索做 1-shot | 完成（3 段交互后落盘） |

### 1.2 费用报销单（公司抬头 + 承担人 + 承担部门 + 关联申请单 + 费用明细）

该场景在纯 Generic / 未适配组件阶段因 `选择单据` 弹窗 420 元素裁切、行内复选框无 `role`/`checked` 语义与 `TooltipCopy` 误点复制循环而**完全无法完成**（`2bef3052`、`9a719b08`、`4a6bb2f6`、`c578aef5`、`97f02083`）。适配 3 组高频选择器后演进如下：

| 迭代轮次 | Trace ID | 场景 | 耗时 | LLM 轮次 | Tool 调用 | Tokens（in / cache / out） | 结果与关键表现 |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| 适配器初版 | `fa1ad8fa` | 4 项修改 + 关联最近申请单 | 42.2s | 33 | 33 | 153,645 / 153,472 / 2,419 | 端到端跑通；暴露 2 个问题：公司抬头缺 `value` 导致重复点选；关联弹窗 loading 未等完导致乱切 Tab |
| 补 `supplement.value` + loading 有界等待 | `79ea391c` | 同上 4 项 + 关联最近申请单 | **27.2s** | **21** | **21** | 101,791 / 68,992 / 1,446 | `ready_for_submit`，0 报错；公司抬头 0 重复，关联弹窗 0 乱切 Tab，自动发现带入覆盖部门并自纠回 `AI研发部` |
| 单独关联指定单据（在首屏） | `7a022026` | 关联 `MK26120020` 并带入 | **17.9s** | **14** | **14** | 85,956 / 33,792 / 836 | `ready_for_submit`，0 报错，自动带入 3 段行程 |
| 单独关联历史单据（需搜索） | `e8e26b32` | 关联 `MK26100009` 并带入 | **11.6s** | **9** | **9** | 53,127 / 20,480 / 938 | `ready_for_submit`，0 报错，搜索过滤后勾选确认并带入 |
| 强化 1-shot `select` 规则 | `18ec6309` | 4 项修改 + 关联最近申请单 | **22.1s** | **19** | **19** | 94,101 / 59,136 / 1,324 | `ready_for_submit`；公司抬头 **1 轮 736ms** 完成 |
| 优先 `Enter` 触发穿梭框搜索 | `035a3a34` / `e66e2a19` | 4 项修改 + 关联最近申请单 | **18.3s** / **26.6s** | **14** / **19** | **14** / **19** | 67,821 / 38,784 / 1,107（`035a3a34`） | 承担部门 **1 轮 746ms** 完成；发现员工搜索接口 ~1.1s 返回，随后将 `executePageAdapterPlan` 有界等待提升至 `3×500ms (1.5s)` |

---

## 2. 已落地的 Maycur NG Web 适配清单与通用修复

### 2.1 `src/web/maycur-adapter/MaycurWebPageAdapter.ts`（零业务文案硬编码）
1. **宿主与页面状态识别（`observePage`）**：基于 `.maycur-layout` / `.maycur-menu` / `.maycur-btn` / `.mkbs-form-item` / `.formchef-field-wrapper` / `[data-test^="receipt-"]` 判定（不依赖域名，不误伤普通 AntD 页面）；识别加载/骨架屏态、活跃 Modal/Drawer（含主表已保存行程条数）与可见表单校验错误。
2. **日期选择器**（`input.ant-calendar-picker-input`）：2 步 1-shot `select`，若日历已展开直接点可见 `gridcell`。
3. **起止城市双槽**（`.mkbs-city-pair-field` / `.mkbs-city-field-display-value`）：支持单次 `"出发地->目的地"` 及单槽位 `select`，支持非热门城市/县级市搜索回退（自动去除 `市/县/区/旗/自治县` 后缀并匹配路径结果）与预填值 `value` 透出。
4. **AntD v3 下拉框**（`.ant-select-selection[role="combobox"]`）：关联表单项 label 并支持 1-shot `select`。
5. **员工 & 部门穿梭弹窗**（`.mkbs-staff-field-select` / `.department-field-select` + `.mkbs-department-picker-transfer`）：暴露结构化 `value`、为搜索框补 `pressKey` 能力，1-shot `select` 自动完成打开→按需清空→直接点选或 `Enter` 搜索→有界等待（≤ `3×500ms`）→勾选→点「确定」。
6. **业务抬头 & 费用类型复合下拉**（`.mkbs-select` / `.fee-type-picker`）：暴露字段 label 与结构化 `value`，1-shot `select` 自动匹配最短叶节点选项（避免误点外层分组容器）并支持下拉内搜索过滤。
7. **关联申请单弹窗**（`关联申请单` + `.receipt-table-receipt-table`）：为行内勾选列补充 `role="checkbox"`、行摘要与 `（已勾选）/（未勾选）` 态，支持 `select(value="单据号/事由")` 1-shot 完成打开→等待加载→搜索→勾选内部 checkbox→点「确定」。
8. **单据号复制按钮防误点**（`.copy-popover-TooltipCopy`）：明确标注为仅复制文本，避免 Agent 误以为打开详情陷入复制循环。

### 2.2 通用 SDK / AgentCore 同步增强（对非每刻页面零回归）
- **Opt-in 脱敏 DOM 骨架旁路**（`DomSnapshotCollector.ts` + `ModelObserver.recordDomSnapshot`）：默认关闭，仅在 `CAPTURE_DOM_SNAPSHOT=1` + 客户端 opt-in 时上报同一 Langfuse trace，脱敏密码与输入值，不进 LLM prompt，不落普通日志。
- **`PageAdapter` v1 合同扩展**（`PageAdapter.ts` / `DomObservation.ts` / `PageRuntime.ts`）：支持 `manifest.apiVersion === 1`、`observePage`、`supplement.value`（仅补非原生容器，永不覆盖原生控件）、`'skip'` 原语、`{ waitMs }` 有界轮询与动作后 `state === 'loading'` 有界等待（≤ `3×300ms`），以及 `getComputedStyle`/`getBoundingClientRect` 单帧 `WeakMap` 缓存与 `isOverlayPortal` 快路径优化。
- **中断续跑与死循环保护**（`agent.ts` / `semantic-action-progress.ts` / `pi-agent-runner.ts`）：人工协助恢复后注入 `WorkspaceJournal` 近期步骤摘要，从断点继续不再重头开始；同 URL 连续 3 次同目标 `click` 强停防 Toast 闪烁死循环；规则 3 明确优先 1-shot `select`。

---

## 3. 物理隔离、陌生页面降级与确定性门禁

- **物理隔离**：`tests/build-output.test.ts` 验证 `dist/ai-page-runtime.iife.js` 不含每刻 Adapter 代码，且 `dist/maycur-page-adapter.mjs` 独立导出合法 `maycurWebPageAdapter`（`apiVersion: 1`）。
- **陌生页面安全降级**：`tests/maycur-web-adapter.test.ts` 验证纯 AntD 陌生页面 `observePage(doc)` 返回 `{ matched: false }`，跳过元素 `supplement` 与 `plan`，零副作用退回 Generic DOM。
- **全量确定性门禁**：本报告交付前执行 `npm run verify:contract`、`npm run spec:check`、`npm run docs:check`、`openspec validate --all --strict --no-interactive` 与 `git diff --check`，结果见提交记录与任务收口核验。

---

## 4. 显式开放边界（不以确定性门禁替代）

1. **多产品线与移动端（M3-B）**：本变更仅覆盖每刻 Web `ng` 旗舰版费控；`pms` 发票、`aiaudit` 审单及 App/H5 形态留待独立后续 change（按产品线拆分 Adapter）。
2. **国际城市 Tab 与附件上传**：国际城市需切换「国际」Tab 的 1-shot 编排与报销附件上传能力不在本变更范围内，留待后续迭代。
3. **费用估算拆单规则**：按用户明确决策，本轮不修改 `SKILL.md` 费用金额拆单规则。
4. **M4 指标与成本口径**：人类手工基线耗时对比（M4）与 provider 美元费用账单未在本轮采集。
