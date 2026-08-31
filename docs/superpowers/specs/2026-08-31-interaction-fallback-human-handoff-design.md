# M2D 后续：通用交互兜底与人工接管恢复设计

- 日期：2026-08-31
- 状态：已确认，待实施计划
- 前置：[M2D PageController 对齐设计](2026-08-26-m2d-page-controller-parity-design.md)、[页面内 IIFE DOM Agent 调研](../../research/2026-08-31-in-page-dom-agent-fallback-landscape.md)

## 1. 目标与边界

本设计提高页面内 IIFE Runtime 在复杂、非原生组件上的**一次原子操作成功率**，并使人工接管后的 Agent 恢复以人工操作后的页面为准。

SDK 仍只基于 DOM、ARIA、布局、命中测试和当前观察工作；不得添加 Ant Design、Maycur、费用类型或任何业务字段/class 的匹配规则。它不持有 LLM、业务 Session 或平台 Adapter 语义。

本期只覆盖 `click`、`input`、`scroll` 三个底层动作。Select、日期、Tab、折叠面板等由这些原子动作组合，不新增组件专用 driver。

不做：直接引入完整 Page-Agent/Stagehand/browser-use、浏览器/CDP/WebDriver 权限、trusted input 绕过、视觉模型、跨域 iframe、自动提交/删除/支付的二次派发。

## 2. 基本术语

| 术语 | 含义 |
| --- | --- |
| 常规策略 | Runtime 当前的原生/ARIA/命中测试执行路径。 |
| 兜底策略 | 对同一目标、同一原子动作的第二种通用派发方式；最多一次。 |
| 已派发 | Runtime 已对宿主 DOM 发送事件或完成写入，不能据此断言业务效果。 |
| 已确认 | 当前页面中出现了该动作定义的可观察后置条件。 |
| 未观察到 | 已派发，但在相关 settle 上限内没有找到确认后置条件；不是失败结论。 |
| 人工 handoff | 人工接管期间的有界操作摘要，以及恢复时取得的最新页面观察。 |

## 3. 执行状态机

每个原子操作在同一 Runtime 内遵循下列状态机：

```text
Candidate → Preflight → 常规 Dispatch → Settle → Verify
                       │
                       ├─ 明确未派发 / 明确失败
                       │     → 兜底 Dispatch（最多一次）→ Settle → Verify
                       │                                      │
                       │                                      └─ 仍失败 → rejected + 最新 observation
                       │
                       ├─ 已派发 + confirmed → succeeded
                       └─ 已派发 + not-observed → succeeded（未确认）+ 最新 observation
```

### 3.1 兜底触发条件

SDK 仅在**常规策略可证明没有完成操作**时自动兜底：

- preflight 发现初始命中策略无法执行，例如候选 hit target 已失效，但存在另一个具有独立命中证据的同目标节点；
- 事件尚未派发即出现可恢复执行错误；
- 输入写入后，读取目标实际值仍与期望不一致。

下列情况不得触发自动二次派发：

- 已派发但只得到 `not-observed`；
- 页面 revision、document、活动 surface 或目标身份已变化；
- 目标是提交、保存、删除、支付、上传或其他标为高副作用的动作，且首次事件已经派发；
- 人工接管已经发生。

`Expected DOM effect was not observed` 必须被重新建模为“已派发、尚未确认”，不能再降级为 `rejected` 或驱动 `task.failed`。

### 3.2 策略定义

| 动作 | 常规策略 | 一次兜底策略 | 确认方式 |
| --- | --- | --- | --- |
| `click` | 当前命中节点派发 click | 滚入可视区后重新命中；在命中的最深兼容节点按 `pointerover → pointerenter → pointerdown → mousedown → pointerup → mouseup → click` 派发 | `aria-expanded/selected/checked`、active surface、焦点、显示值、节点/URL 变化等动作专属事实 |
| `input` | 当前受控输入写入 | 原生 value setter + `input/change/blur`，再读回目标值 | value/checked/可见显示值回读 |
| `scroll` | 当前可滚动目标滚动 | 在目标祖先链中选择最近、真实存在滚动余量的容器 | 同一容器 offset 或虚拟窗口内容变化 |

所有策略均是合成事件；不得承诺绕过 `isTrusted` 检查。Page-Agent 的页内 pointer 事件顺序和 React 输入 setter 可作为实现参考，但不得同时引入它的 PageController/Agent loop。

### 3.3 Settle 与验证

`Settle` 只等待与当前目标或活动 surface 有关的变化：`MutationObserver`、相关 aria/value 状态或连续两帧稳定布局。默认上限为 **400ms**；不使用固定长延迟或 `networkidle`。

验证使用动作专属证据，而不是整个 DOM 指纹：

- 打开器：expanded、候选层出现、焦点移动；
- 候选项/Tab/日期：selected/checked/active descendant、可见显示值、原 surface 关闭；
- 输入：写后回读；
- 滚动：同一容器 offset 或窗口内容；
- 保存/提交：目标消失、成功提示、按钮状态、URL 等；若未确认，暂停而非重派。

## 4. AgentCore 恢复边界

SDK 负责在一次原子操作内变换执行策略；AgentCore 负责基于新 observation 改变目标或路径。

1. SDK 的兜底只对同一目标、同一动作尝试一次。
2. AgentCore 用现有逻辑目标标识与规范化参数管理恢复额度；同一逻辑目标在重新观察后不得重新获得同类兜底额度。
3. 目标不唯一时不得猜测身份或授予第二次额度，必须重新观察并重新规划。
4. 点击控件与点击该控件打开后出现的候选项是两个不同原子动作，各自可有一次兜底。
5. 人工 handoff 会失效所有旧 handle、旧恢复签名及旧兜底额度。
6. 两条不同路径均失败后，AgentCore 进入 `waiting_user`，不让模型随机继续探索。

AgentCore 应收到兜底摘要，例如“常规命中失败，兼容 pointer 策略已确认展开”。它不接收模型隐藏推理；详细机械 trace 仅供 Console Debug。

## 5. 人工接管与继续协作

### 5.1 接管期间

首次可信人工 `pointerdown`、`input` 或 `change`：

1. SDK 立即使旧 observation/handle 失效并通知 AgentCore 暂停；
2. Runtime 在暂停期间继续记录最多 20 条**通用、去重**的人工操作摘要；
3. 摘要只记录动作种类、目标可访问名称/role 与最终可读状态。不得记录逐键输入；密码始终脱敏；
4. 协作面板显示合并摘要，Console Debug 可显示每条原始 DOM 事实。

摘要不是页面真相：异步回滚、动画或取消操作均可能使它过期。

### 5.2 恢复协议

`task.resume` 扩展为一次携带冻结后的 handoff 摘要，避免独立 `user.handoff` 消息与恢复请求产生排序竞态：

```ts
type HumanHandoffEntry = {
  eventType: 'pointerdown' | 'input' | 'change'
  target: { name?: string; role?: string }
  finalState?: string
}

type TaskResume = {
  type: 'task.resume'
  sessionId: string
  handoff?: { entries: HumanHandoffEntry[] }
}
```

Server 收到 `task.resume` 后依次：

```text
冻结 handoff → 记录恢复上下文 → 发送 task.resumed → 请求 page.observe
  → 以「原任务 + humanHandoff + 新 PageObservation」启动新的 Agent 回合
```

`humanHandoff` 告知 Agent：人工为何接管、已尝试哪些通用操作、必须从当前页面重新规划。它不得携带旧 element handle；恢复后的 `PageObservation` 永远优先于 handoff 文字。两者冲突时，Agent 以 observation 为准。

## 6. 可观测性

协作面板每个原子操作只显示一个摘要节点：

```text
已点击：类型（兼容策略）
常规命中失败；完整指针策略已派发并确认候选列表展开。
```

浏览器 Console 的 Debug trace 必须区分：

- `strategy.primary` / `strategy.fallback`；
- preflight、目标重定向、派发与 settle 耗时；
- `dispatch: not-dispatched | dispatched`；
- `verification: confirmed | not-observed | blocked` 与具体证据；
- `user.takeover`、冻结 handoff、恢复 observation revision。

这使“真实失败”“已派发但验证不足”“人工改变页面”可被单独诊断，而不再被压扁成同一个错误信息。

## 7. 验收与回归测试

### Runtime

1. 普通 click 的常规命中失败后，自动走一次 pointer fallback 并确认效果；同一动作不得派发第三次。
2. 已派发但 `not-observed` 时不得 fallback；返回最新 observation，且 AgentCore 不报告 task failed。
3. 高副作用 click 一旦派发，不得自动二次派发。
4. input fallback 在受控输入上以读回值确认；scroll fallback 只滚动有真实余量的最近容器。
5. 任何 fallback 不依赖组件 class、平台名或业务文本。

### 人工恢复

1. 人工在暂停期间选择一个候选项后，点击继续协作；Agent 观察到选中结果并继续下一步，不重开原控件。
2. handoff 中记录的动作与恢复 observation 冲突时，Agent 以 observation 为准。
3. 继续协作前的旧 handle、旧执行请求和旧兜底额度均无效。
4. journal 超过 20 条时按组件合并，且输入不按单个字符记录。
5. 面板显示 handoff 摘要；Console 具备完整 trace。

## 8. 完成标准

完成的标志不是“复杂 Select 永远可操作”，而是每次失败都可以落入可解释状态：已确认、明确未派发、已派发未确认、人工 handoff 或不支持。SDK 保持通用；AgentCore 保持唯一的路径重规划者；人工接管成为有上下文、可恢复的协作路径。
