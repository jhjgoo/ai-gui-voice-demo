# M3-A 基线分析报告：真实每刻 Web（`ng` 旗舰版费控）通用模式 Trace 与 DOM 骨架对照

- **采集日期**：2026-12-08
- **关联变更**：[`maycur-web-adapter-spike`](../../../openspec/changes/archive/2026-12-09-maycur-web-adapter-spike/proposal.md)（Task 1.3）
- **采集配置**：
  - 模型：`deepseek-v4-flash`（普通 Agent ReAct 模式，非思考模式，无 Adapter）
  - 开关：`CAPTURE_DOM_SNAPSHOT=1` + 客户端 `diagnostics: { captureDomSnapshot: true }`
  - 目标业务页面：真实每刻 Web `ng` 旗舰版费控（`/formrender/#/home` → `/formrender/#/home/application/edit/null/...`）
  - 测试任务：*“我明天要去上海出差拜访星巴克，后天要去北京拜访字节跳动，周日回杭州，帮我预估差旅费用并填写差旅申请提交”*
  - 费用说明：provider 计费接口未接入，实际美元费用标记为未采集；token 口径以 Langfuse v4 远端观测为准。

## 1. 远端 Langfuse v4 与本地日志双轨汇总（R16）

| Trace 段 | 耗时 | LLM 调用 | 页面动作调用 | `dom.snapshot` 帧数 | 未命中输入 / 缓存命中 / 输出（tokens） | 单次最大输入 | 失败 / 拒绝 / stale |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `27c7fab2` | 15.0s | 9 | 9 | 5 | 56,996 / 26,624 / 740 | 11,872 | 1 次 `stale`（rev=3 骨架屏未加载完） |
| `0d94620a` | 61.4s | 31 | 30 | 3 | 185,569 / 162,944 / 2,918 | 14,867 | 2 次 `rejected`（遮罩/重叠拦截） |
| `82a8dcb4` | 18.1s | 14 | 13 | 6 | 92,621 / 52,096 / 864 | 12,488 | 1 次 `partial` + 3 次 `rejected`（末尾遮挡） |
| **合计** | **94.5s** | **54** | **52** | **14** | **335,186 / 241,664 / 4,522** | **14,867** | **6 次失败/拒绝/stale** |

本地 `npm run dev` 日志（`sessionId: 80eb26b3-...` 同链路日志模式）与 Langfuse 远端事件一一对应，且 `dom.snapshot` 仅通过 OTLP 上报 Langfuse、未写入普通日志与 LLM 上下文。

## 2. 每刻 `ng` 旗舰版前端架构与稳定宿主指纹（从 14 帧 DOM 骨架提取）

实测 DOM 骨架揭示了 `ng` 旗舰版费控的混合技术栈结构：
- **外层应用壳（AntD v5，定制前缀 `maycur-*`）**：`section.maycur-layout`、`ul.maycur-menu`、`button.maycur-btn`、`.maycur-skeleton.maycur-skeleton-active`、`.maycur-table`、`.maycur-spin-nested-loading`。
- **表单引擎与复合控件（FormChef + AntD v3，业务前缀 `mkbs-*` / `mk-*`）**：
  - 表单容器：`section.mk-form`、`.mkbs-form-item`（含 `.mkbs-form-item-label` + `.mkbs-form-item-body`）、`.formchef-field-wrapper`、`[data-test^="receipt-"]`。
  - 复合控件：`.mkbs-city-pair-field`（起止城市）、`.mkbs-date-field` + `.ant-calendar-picker` / `.ant-calendar`（日期）、`.ant-select` + `.ant-select-selection[role="combobox"]`（下拉）、`.ant-modal-wrap` / `.ant-modal`（顺序明细弹窗）。

**页面识别指纹裁决（不依赖域名，零误伤普通 AntD 网站）**：
- 命中 `section.maycur-layout` / `.maycur-menu` 或命中 `ng` 专属表单结构（`.mkbs-form-item` / `.formchef-field-wrapper` / `[data-test^="receipt-"]`）即判定为每刻 `ng` Web 页面；
- 绝不以泛用的 `.ant-form` / `.ant-modal` / `.ant-select` 单独判定，确保陌生站点 100% 安全降级回 Generic DOM。

## 3. 痛点排序（按真实 LLM 往返与失败影响）

### P0（首批纳入 Phase 2 `maycur-web` Adapter 实现）

1. **#1 日期选择器（`.mkbs-date-field` / `.ant-calendar-picker`）**：
   - **基线代价**：全单消耗 **14 次独立 LLM 往返**，单步交互耗时达 1.7s~2.1s，且 `0d94620a #8` 因日历面板切换导致 `rejected`。
   - **根因**：触发输入框为 `readonly` 的 `input.ant-calendar-picker-input`，Generic DOM 必须走“点击展开 → 重新观察 42 个 `td[role=gridcell]` → 再次点击目标日期”两轮。
   - **适配方案**：`supplement` 从 `.mkbs-form-item-label` / `.ant-form-item-label` 补齐准确字段名并声明 `select`；`plan` 对带日期值的动作串联“点击展开 → 定位匹配 `title="YYYY年M月D日"` 的 `gridcell` 点击”（未派发可回退，已派发不重放）。

2. **#2 起止城市双槽组件（`.mkbs-city-pair-field`）**：
   - **基线代价**：全单消耗 **10 次独立 LLM 往返**，`0d94620a` 出现多次重复点击（`#1/#2`、`#12/#13`、`#21/#22`）。
   - **根因**：`.mkbs-city-pair-field` 父容器与内部 `.mkbs-city-pair-field_departure` / `.mkbs-city-pair-field_destination` 的 `.mkbs-city-field-display-value` 语义重叠，导致 Agent 先点父容器再点子槽。
   - **适配方案**：`supplement` 为出发地/目的地显示槽补齐明确 `role: 'combobox'` 与 `accessibleName`（`起止城市 - 出发地` / `起止城市 - 目的地`）；`plan` 串联“点击槽位展开 → 点击匹配城市项”。

3. **#3 AntD v3 下拉框（`.ant-select` / `.ant-select-selection[role="combobox"]`）**：
   - **基线代价**：全单消耗 **6 次独立 LLM 往返**，单步耗时 1.6s~1.9s，且在 `0d94620a` 中 `accessibleName` 被错误识别为 `null往返`（未关联 `.mkbs-form-item-label` 的 `单程往返`）。
   - **适配方案**：`supplement` 关联 `.mkbs-form-item-label` / `.ant-form-item-label` 修复 `accessibleName` 并补充 `select` 能力；`plan` 串联“点击展开 → 匹配可见 `option` 点击”。

4. **#4 异步加载骨架屏与旋转指示器未识别（`.maycur-skeleton-active` / `.maycur-spin-spinning` / `.ant-spin-spinning`）**：
   - **基线代价**：`27c7fab2 #3` 路由跳转至编辑页时正展示 `.maycur-skeleton.maycur-skeleton-active`（`ctrls:0`），Generic DOM 误报 `ready` 导致立即点击旧按钮触发 `stale`。
   - **适配方案**：`observePage` 检测到可见 `.maycur-skeleton-active` / `.maycur-spin-spinning` / `.ant-spin-spinning` 时将页面 `state` 收紧为 `loading`。

5. **#5 表单可见校验错误与活动层上下文（`.ant-modal-wrap` / `.ant-form-explain` / `.mkbs-form-item-error`）**：
   - **基线代价**：`0d94620a #11` 与 `82a8dcb4 #11-#13` 共出现 4 次遮挡 `rejected`；表单校验错误未结构化透出。
   - **适配方案**：`observePage` 识别活跃 Modal/Drawer 并提取可见表单校验错误进入 `validationErrors`。

### P1（留待后续或第二轮评估）
- 可编辑明细表格（`.maycur-table` / `.editable-table-editable-table`）列头→单元格语义映射（本轮 `82a8dcb4` 中输入框仅显示 placeholder `请输入单行文本`；由于 `maxDepth` 在 28 层处截断了 `tbody` 内部结构，待首轮 Adapter 验收后如有需要再补充表格列头增强）。
