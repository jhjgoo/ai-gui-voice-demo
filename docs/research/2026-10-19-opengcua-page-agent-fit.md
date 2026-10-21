# OpenGCUA 对本项目 Page Agent 的适用性研判

- 研判日期：2026-10-19
- 来源：OpenGCUA 报告 `arXiv:2610.22200v1`（2026-10-15），本地文件 `/Users/jianghongjian/Downloads/2610.22200v1.pdf`；重点核对 §2、§3、§4、Table 2--5、Appendix C/D。
- 项目依据：`openspec/project-context.md`、`openspec/specs/agent-execution/spec.md`、`openspec/specs/page-observation-execution/spec.md`、`openspec/changes/agent-gate-primary-mode/proposal.md`、`openspec/changes/agent-gate-primary-mode/design.md`。
- 性质：外部设计研究。本轮没有运行模型、操作业务页面、修改产品代码或进行产品验收；不能把论文结果当成本项目实测收益。

## 结论先行

这篇论文对本项目**有帮助，但可迁移的不是“让模型写 Python 操作页面”**，而是它对以下三件事的系统验证：

1. **把重复执行、条件判断和局部校验下沉到执行层**，减少模型往返。论文相对“GUI + shell 的批量动作”仍提高 6.1 分、减少 14.8% 步数，说明收益来自执行编排，不只是多给一个 shell。
2. **把“记录什么”与“模型看到什么”分开**。模型决定是否需要新观察；环境仍完整记录轨迹。这与本项目“SDK 保留完整 observation，AgentCore 控制模型投影”的边界同构。
3. **用类型化任务账本区分“已尝试、已派发、已变化但未核验、已声称核验”**。其 `todo` 机制提高了任务分，但论文明确说状态只是模型自评，不能替代独立 oracle。这一点恰好与项目硬规则 R08 吻合。

因此，短期最值得研究的是：

- `progress ledger`（宿主生成的进度账本）；
- `on-demand projection`（有界、按需的页面事实投影）；
- `bounded composed execution`（声明式复合执行，不是模型任意代码）。

不能直接照搬的是：Python/JavaScript 代码执行、PyAutoGUI 坐标、shell、持久 host interpreter、桌面截图、跨设备控制。它们与本项目的同页 IIFE、宿主保有真实表单、密钥不进入浏览器、SDK 只做机械执行、AgentCore 负责决策的边界冲突。

## 1. 论文真正证明了什么

### 1.1 结果与实验边界

OpenGCUA 在 OSWorld-v2 的 82 个离线任务上比较“支持批量动作的 GUI-only CUA”和完整 GCUA（代码执行 + harness-to-model decision transfer）：

| 指标 | GUI-only batch | OpenGCUA |
| --- | ---: | ---: |
| 8 模型平均 partial score | 45.3 | 64.9 |
| 每任务平均步数 | - | 相对下降 53.0% |
| 每任务平均输出 tokens | - | 六模型下降，平均相对下降 27.2% |

所有被测模型都改善，包括 GPT-6 Astra（67.1 -> 75.7，102.1 -> 33.5 steps）和 GLM-5.3-Flash（29.6 -> 64.9）。但论文同时显示：

- GPT-6 Astra 步数大幅下降，输出 tokens 基本没有下降；
- Claude Opus 5 输出 tokens 从 378.3K 降到 89.3K，说明 token 收益强烈依赖模型行为；
- 论文没有给出与本项目同口径的端到端真实表单业务正确率。

这能证明“执行层编排可以减少模型交互”，不能证明嵌入式报销填单会自动获得同等收益。

### 1.2 代码执行的核心不是 Python，而是控制流

论文区分：

```text
batched actions：模型一次生成固定动作序列，后续执行不能依据第一项结果改变
code execution：程序内可以用循环、条件、断言处理中间结果
```

其代表模式包括：

- 跨界面组合：GUI 操作后用程序结果决定是否继续；
- 循环执行：对执行时发现的多个对象重复同一过程；
- 结果依赖执行：只有检查通过才继续执行后续动作；
- 可执行验证：既检查预期修改，也检查不应改变的内容；
- 观察准备：先批量采集/拼接证据，再请求一张新截图。

对项目的正确抽象是：**把可机械确定的局部控制流交给执行层，把需要语义判断的目标、值、对象归属和用户终点继续留给 AgentCore。** 这可以增强现有 `action-batch-policy` 和 Page Adapter 的“原语计划”思路，但不是开放模型生成任意 JavaScript。

### 1.3 Harness-to-model decision transfer

论文把三项 harness 规则交还模型：

1. 是否需要新截图；
2. 如何维护任务状态；
3. 每个程序执行前的简短 `intent`。

消融结果：

| 机制 | 主要作用 | 论文观察 |
| --- | --- | --- |
| 按需截图 | 降低视觉上下文、提高缓存命中 | Qwen3.8-Max 75.6% -> 86.1%；DeepSeek-V4.1-Flash 61.9% -> 76.3%，任务分未下降 |
| `todo` | 维护跨程序状态 | Qwen +1.6 分；DeepSeek +1.8 分 |
| `intent` | 让用户理解程序目的 | 不是为提升 benchmark，分数略降 |
| rolling buffer | 成批移除旧图片 | 两个模型缓存命中分别提高 16.0、13.4 个百分点 |
| micro-compaction | 替换旧工具输出 | 可能使缓存命中下降，但本实验任务分未下降 |

其原则适合本项目：**harness 提供可靠机制，模型决定如何使用；harness 仍负责身份、记录、授权和新鲜度。** 不能因此把“必须读取真实页面结果”的安全机制也交给模型自评。

## 2. 对本项目最有价值的映射

### 2.1 高价值：宿主生成的 Progress Ledger

论文 `todo` 的状态语义与项目当前问题高度相关：

| OpenGCUA 状态 | 本项目可对应状态 | 证据来源 |
| --- | --- | --- |
| `pending` | 用户请求尚未覆盖 | 用户请求/coverage 与当前任务事实 |
| `attempted` | 已提出动作 | Agent decision、journal |
| `changed_unverified` | `dispatch=sent`，但 semantic confirmation 仍在 `pendingReadbacks` | SDK receipt + readback reconciliation |
| `claimed_verified` | 仅可称为 `locally_satisfied` | 目标控件当前值、选择状态等 DOM 读回 |
| `blocked` | rejected / stale / unsupported / waiting_user | SDK 或 Gate 结果 |
| 无直接对应 | `persisted_verified` | 保存后的独立对象查询或页面真实对象读回 |

这比当前自由文本 `memory` 更有判别力。论文已证明任务状态可改善表现；项目当前反复出现的“点击成功当成保存成功”“already-satisfied 当成新完成动作”“部分成功后错误重放”也说明类型化状态可能比单纯 prompt 规则更有效。

关键限制：**账本必须由宿主生成，不能让模型把 `claimed_verified` 当业务完成。**

- `succeeded` 只证明执行结果状态；
- `dispatch=sent` 只证明派发；
- `effect=satisfied` 只证明局部可观察效果；
- `persisted_verified` 必须来自正确的对象和保存结果。

这是本论文对本项目最直接、风险最低的研究方向。

### 2.2 中价值：On-demand Projection，而不是 On-demand SDK Observation

论文“环境每步仍截图，模型选择是否接收新截图”与本项目的合理实现应为：

```text
SDK 仍记录完整权威 observation 和 revision
AgentCore 只向模型提供本轮决策所需投影
```

可按决策目的选择：

- 目标控件局部事实；
- active surface；
- 与上一 revision 相关的 changed fields；
- 指定 scope；
- 首次或恢复时才发送完整可执行动作空间。

项目已有 `diffObservation`、`projectAgentPageObservation`、`inspect_scope` 和 journal，但最新页面投影仍倾向完整进入模型输入。论文支持继续研究“投影层按需化/滚动压缩”，尤其是长表单、大候选集和 Gate 输入容量场景。

必须保留两条红线：

1. 执行派发前仍以当前 observation/alias 映射校验目标，不能把“模型没见过完整页面”变成“模型可猜句柄”；
2. 用户接管、异步联动和页面变化后，权威 revision 仍由 SDK/host 维护。

建议做同条件消融：

```text
A：当前 full latest projection
B：host-derived on-demand projection
```

比较 provider input tokens、cache hit、每正确任务耗时、模型调用数、stale/invalid target 数、完整任务正确率；不能只看 token。

### 2.3 有条件价值：Bounded Composed Execution

现有 batch 已是“程序控制流的弱版本”：同一 observation 上的稳定 native input/select 可批量，遇到 click、动态控件或状态边界就 defer。项目已有：

- `src/server/action-batch-policy.ts` 的稳定前缀编译；
- `src/shared/page-protocol.ts` 的 `expectedEffect`；
- `src/web/sdk-runtime/PageRuntime.ts` 的 post-action settle、effect 读回和逐原语结果；
- Page Adapter 可以生成原语计划，但仍经过同一机械执行边界。

论文提示下一步可研究的不是一个 JS 字符串，而是一个**受限、可校验、可审计的声明式 transaction plan**，例如：

```json
{
  "steps": [
    {"action": "input", "target": "e12", "value": "客户拜访", "verify": "value"},
    {"action": "click", "target": "e20", "verify": "surface_open"},
    {"action": "input", "target": "e24", "value": "553", "verify": "value"},
    {"action": "click", "target": "e31", "verify": "saved_object"}
  ],
  "stopOnFirstFailure": true
}
```

这里的 `target` 仍必须来自当前 observation；`verify` 只能引用封闭的机械可读回谓词，不能携带业务推断。若需要动态对象遍历，候选集合必须由宿主从当前结构事实生成，而不是让模型写 selector/XPath/JS。

这与论文收益最接近，但与现有合同冲突也最大：

- Gate 开启时当前规定逐动作判断，batch 只执行首项；
- 一个复合 plan 可能同时包含 ordinary 和 authorization-needed 动作；
- 首项 stale/rejected 后剩余项必须停止并保留逐项回执；
- SDK 不能因业务字段名决定分组或重复。

所以这项只能走 R01：先在同一 OpenSpec change 中重写合同、任务分解、Gate 语义和失败出口，再做实现。不能把它作为论文结论直接塞入当前 `agent-gate-primary-mode` 验收。

### 2.4 可直接用于验收设计：同时验证“应改变”和“不应改变”

论文的成功轨迹会断言：

- 目标变化确实发生；
- 其他应保留内容没有被误改。

这对项目尤其重要。当前已有 `mid-run-modification`、`two-object-create`、`menu-to-dialog` 等 fixture，但真实业务验收还需把独立 oracle 扩展为：

```text
正确对象存在
+ 正确字段/金额/日期逐项相等
+ 用户要求保留的对象未被覆盖
+ 没有额外对象或重复保存
+ 达到用户要求的草稿/待提交终点
```

不能只用“计数增加一个”“页面出现成功文案”或 SDK action succeeded 作为完成证明。

### 2.5 Intent 可改善用户协作，但不能成为证据

论文要求每段程序前给一个 `<intent>`，真实设备 UI 可以把该意图展示给用户。项目可把它对应到活动流/协作面板中的本轮动作解释，例如“打开费用明细弹层”“保存第二行金额”。

但论文同时强调 intent 是“选择代码后的简短说明”，不是推理、证据或完成声明。因此它：

- 可用于用户理解和接管；
- 不应进入 Gate 作为业务正确依据；
- 不得把模型推断升级为用户目标或完成事实（项目规则 R03/R08）。

## 3. 论文中不能迁移的部分

| OpenGCUA 能力 | 为什么不适用于本项目 |
| --- | --- |
| 模型写 Python/PyAutoGUI | 本项目 SDK 协议拒绝 selector、XPath、任意 JavaScript；模型生成代码会绕过 affordance、句柄、授权和读回边界 |
| `bash()` / host shell | 浏览器同页 Runtime 没有合法 shell，也不应取得用户文件系统权限 |
| 持久 interpreter | 可能把模型临时状态变成第二套任务事实；项目权威状态应由 AgentCore journal 和 SDK observation 管理 |
| 桌面坐标和截图 | 本项目主路径是 DOM/ARIA 页面事实；截图只可能成为受控 fallback，不能替代可执行句柄和机械校验 |
| 跨设备 SDK | 对 M3 App/H5 或未来测试 harness 有参考价值，但不是当前浏览器嵌入式 Runtime 已交付能力 |
| OSWorld 结果外推 | 82 个离线桌面任务、无真实企业保存链路、无人工接管和高副作用授权；不能直接预测报销单收益 |
| 真实设备结论 | 仅四个 macOS 任务、每模型选定一次运行；论文自己明确称其为初步结果，不是模型排名或生产可用性证明 |

其中“环境每步截图，模型选择接收哪些截图”与项目“SDK 每步记录完整 observation，模型只收有界投影”虽然同构，但桌面截图与 DOM revision 的失效机制不同，必须另行验证。

## 4. 与当前 Agent + Gate 方向的关系

论文不推翻 2026-10-14 的产品裁决，也不恢复 JEV 自治填单主路径。普通 Agent ReAct 仍是主路径，独立 Gate 仍在动作提议之后。

但它对 `agent-gate-primary-mode` 的验收有启发：

1. **不要只比较 Gate off/on 的安全拦截数。** 应增加每正确任务步数、模型往返、provider latency、input/output tokens、cache hit、授权等待和端到端时间。
2. **步骤减少不自动等于成本减少。** GPT-6 Astra 在该论文中步数减少 67.2%，但输出 tokens 未同比下降；项目应把“模型调用次数”和“生成成本”分开报告。
3. **Gate 的收益必须完整任务配对。** 单题准确、HTTP 200、动作派发成功均不能代表业务完成。论文用独立 saved-file evaluator，项目对应的是独立 DOM/业务对象 oracle，而非 executor 自报。
4. **模型能力差异是真实变量。** 论文观察到同一 harness 下不同模型的 reasoning tokens 可差约 19.4 倍；项目换模型时不能沿用固定 Gate 阈值或成本外推。
5. **低风险、可重复的编排可能改善 Gate-on 通畅性。** 但这会改变 Gate 逐动作判断合同，必须单独立项，不能拿论文数字直接改项目。

## 5. 建议研究顺序

### P0：先完成当前基线

当前 `agent-gate-primary-mode` 的 Gate-off/on 配对验收仍未闭合。不要在验收中混入代码执行、新 batch 或新状态账本，否则无法区分收益来源。

### P1：Progress Ledger 小实验

候选边界：

- 宿主从现有 journal、dispatch/effect 和 semantic confirmation 生成有界 ledger；
- 模型只消费 ledger，不自行写 verified；
- 用户修改、接管和保存分别更新；
- 与当前 `evaluationPreviousGoal/memory/nextGoal` 做同输入对照。

预期问题：

- 是否减少重复派发和错误完成；
- 是否减少无进展恢复；
- 是否增加 input tokens 或造成过度信任旧账本。

回归至少覆盖：

```text
five-field-owned-combobox
two-object-create
mid-run-modification
menu-to-dialog
authorization-boundary
保存后用户接管/额外结果清理
```

### P2：On-demand Projection 消融

只改模型输入层，不改 SDK 记录、句柄失效或 Gate 语义。重点验证长页面和 Gate 输入容量，同时报告 stale target、invalid target、动态候选漏选和完整任务正确率。

### P3：有界复合执行

只在 P0/P1/P2 的真实 trace 证明“往返成本”而非“语义判断错误”是主要瓶颈时启动。必须先建立独立 OpenSpec change，重新定义：

- plan schema 和封闭 verify 原语；
- observation/revision 绑定；
- 每步 receipt、stoppedAt、deferredCount；
- Gate-on 的逐动作或组合交易判断；
- 宿主强制授权和一次性授权的消费边界；
- 用户中途修改、接管、异步读回和重复对象保护。

### 不建议启动

“让 Agent 生成 JS 操作真实 Maycur 表单”不进入产品路线。它可以作为本地 Playwright/Harness 研究实验，但不能替代现有 PageRuntime，也不能作为 M3/M4 产品证据。

## 6. 最终判断

OpenGCUA 对本项目的主要价值不是把桌面 CUA 的方法搬进浏览器，而是提供了三项可验证的设计证据：

1. **执行层拥有局部控制流，模型负责语义目标**；
2. **完整记录不等于完整发送，有界投影能改善成本与缓存**；
3. **任务状态必须区分 attempted、dispatched、unverified 和 claimed verified**。

这三项与当前“AgentCore 决策、SDK 机械执行、独立 Gate、保存结果独立核验”的架构并不冲突。最稳妥的落地入口是 **Progress Ledger + On-demand Projection**；复合执行可作为后续、合同先行的效率实验。论文数字只能证明外部桌面基准方向，不能证明本项目报销任务会获得同等收益。
