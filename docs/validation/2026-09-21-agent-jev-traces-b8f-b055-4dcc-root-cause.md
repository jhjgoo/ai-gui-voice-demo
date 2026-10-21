# Agent / JEV 三条真实浏览器 Trace 根因调查

日期：2026-09-21

调查对象：

- Agent：`b8f054ca9d9688481e520c3f78db211abd019f6cac2bcbb49aadbc4dc4f31a48`
- JEV（标准表单）：`b0557119b68231a91e406a7689005f4ad7629d94eeec44b5ea2ed20239e58a66`
- JEV（复杂表单）：`4dcc01a440da15f77d732f6992e2341febfa753faca415ca5f8cbecff87e6f40`

这里的“真实”指真实 Chrome、真实模型和真实 Runtime 调用链。Trace 页面仍是仓库内 `adversarial · adapter off` / 标准表单夹具，不是外部 Maycur 生产页面，不能把结果写成真实 Maycur 页面验收。

## 当前结论

这不是 JEV 置信度问题，也不是主模型不会选择“每刻科技”。三条 trace 暴露了两个独立的一等根因：

1. **共享 SDK 观察层没有正确读回复合 combobox 的显示值，也没有把虚拟列表的可见选项归属到 owner。** Agent 和 JEV 因而共同失去“已选择法人实体”的事实；Agent 重复点击，JEV 无法进入 option 阶段并转入 LLM 恢复。
2. **JEV 计划工具的 schema、提示和后置校验不是同一个契约。** 标准表单 trace 的两份计划都成功结构化输出，却分别因为一个无 `valueRef` 的 `choose_option` 和带 `valueRef` 的 `add_row` 被本地后置校验整份拒绝；JEV provider 一次也没有调用。

调整 `.8/.2` 阈值不能改善这组失败。复杂表单首轮 JEV 对法人实体、部门、项目和费用页签的选择概率分别为 `0.99 / 1.00 / 1.00 / 0.98`，语义选择本身正确；坏事实发生在 JEV 前后的观察与契约边界。

## Trace 对照

| Trace | 页面 / 模式 | 观察结果 | 关键证据 |
| --- | --- | --- | --- |
| `b8f...` | `adversarial · adapter off` / Agent | 20.724 秒后为 `waiting_user`；8 次 `llm.agent` 均围绕法人实体开关、点击候选和键盘尝试 | 点击“每刻科技”后，模型看到根页面文本已经出现该值，但 combobox `value` 仍为空，因此把已成功的业务动作判断为未完成 |
| `b055...` | 标准表单 / JEV | 24.695 秒后 `ready_for_submit`，但 `jevCalls=0`、`jevActions=0`、`llmPlanCalls=2`、`llmRecoverCalls=8` | 两次 `PLAN_INVALID` 均发生在 provider 调用前；之后进入 `PLAN_BUDGET_EXHAUSTED` / `SCOPE_AMBIGUOUS`，全程由 LLM recovery 完成 |
| `4dcc...` | `adversarial · adapter off` / JEV | 19.354 秒后 `waiting_user`；`jevCalls=4`、`llmRecoverCalls=4`，终态原因 `ACTION_NO_PROGRESS` | JEV 高置信选中正确控件，但可见“每刻科技/每刻中国”只有 `role=div`、没有 `optionFor`；controller 无法生成 option action，随后 LLM 点击虽改变业务 state，SDK 仍读回空值 |

## 根因一：业务选择成功，但 SDK 把值报告为空

对同一 `adversarial · adapter off` 页面进行了隔离浏览器探查，严格复用公开 `PageRuntime.observe()` / `execute()`：

1. 观察到法人实体 combobox，执行 click；
2. 从下一份 observation 找到可点击“每刻科技”；
3. 执行 click；
4. 同时读取 Runtime observation 与夹具独立业务 state。

实际结果：

```json
{
  "open": { "status": "succeeded", "dispatch": "sent" },
  "select": { "status": "succeeded", "dispatch": "sent" },
  "sdkObserved": {
    "value": "",
    "control": { "label": "法人实体", "value": "" },
    "expanded": false
  },
  "businessOracle": { "legalEntity": "每刻科技" }
}
```

选择动作确实成功，React 业务状态已变成“每刻科技”。选中后的 DOM 也提供了直接显示证据：combobox 的直接内容宿主为 `<div ... title="每刻科技">每刻科技<input role="combobox" ...></div>`。当前 [`DomObservation.valueFor`](../../src/web/sdk-runtime/DomObservation.ts) 在 input value 为空时只读取 `aria-valuetext`，因此丢掉了复合控件的直接显示值。

这是近期观察收紧产生的回归条件：当前工作树删除了原先宽泛的 ancestor title / sibling text 回退，目标是避免把无关祖先文本当作值；但替代实现没有保留“直接内容宿主的唯一 title”这一强证据。收紧方向合理，边界过度收缩导致真实复合控件读回失真。

### 传播机制

```text
点击可见选项
  → React state 已更新
  → SDK observation 仍报告 value=""
  → Agent/JEV completion 判定为未满足
  → 同一字段重复打开、点击、键盘恢复
  → 防重或恢复预算耗尽
  → waiting_user / LLM takeover
```

执行器的 `succeeded` 只证明事件完成派发，不证明字段业务值已改变；因此不能用 action status 反驳这个结论。独立业务 state 与下一份 SDK observation 的分歧才是本次 oracle。

## 根因二：虚拟列表可见选项缺少 owner 语义

打开 Ant Design Select 后，页面同时存在：

- 隐藏的 ARIA option：`<div role="option" ...>每刻科技</div>`；
- 真正可点击的可见 option proxy：`<div class="...option..." title="每刻科技">...`，没有 ARIA role。

Runtime 正确排除了不可见的 ARIA 节点并保留可点击节点，但输出的可点击节点是：

```json
[
  { "name": "每刻科技", "role": "div", "optionFor": null, "actions": ["click"] },
  { "name": "每刻中国", "role": "div", "optionFor": null, "actions": ["click"] }
]
```

[`DomObservation.optionOwnerFor`](../../src/web/sdk-runtime/DomObservation.ts) 只处理 DOM role 为 `option` 或 `gridcell` 的元素；[`JevFillController.candidates`](../../src/server/jev-fill-controller.ts) 又要求下拉选项具有正确 `optionFor`，且 role 为 `option` 或存在 selected state。两个约束组合后，可见虚拟选项永远不会成为 JEV 的合法 option candidate。

`4dcc...` 因此出现了以下顺序：

1. JEV 以 0.99 选择法人实体控件并打开；
2. 下一份 projection 有“每刻科技/每刻中国”，但二者没有 owner；`op_legal_entity` 没有 option candidate；
3. controller 使用首批已缓存的独立 binding，转去打开部门、项目和费用页签；
4. `op_legal_entity` 最终触发 `ACTION_NO_PROGRESS`，交给 LLM；
5. LLM 点击“每刻科技”后业务 state 已更新，但又被根因一的空值读回放大为重复恢复。

这说明“共享动作索引”只能共享 SDK 已正确表达的页面事实。完整候选仍然缺少 owner/value 语义时，Agent 和 JEV 会在同一个执行内核上共同失败。

## 根因三：计划契约不一致使 JEV 在 provider 前退出

`b055...` 的页面候选仅 11 个，计划 payload 约 3.3 KiB，不存在 scope 或字节压力。两次 `PLAN_INVALID` 的触发点可由 trace 输出和确定性后置校验逐项对应：

1. 第一份计划包含 `op_submit: kind=choose_option`，但没有 `valueRef`。后置校验规定所有 `choose_option` 必须引用 fact，整份计划被拒绝。
2. 第二份计划包含 `op7/op8: kind=add_row` 且带 `expense_1/expense_2 valueRef`。后置校验规定非 `fill_field/choose_option` 操作不能带 `valueRef`，整份计划再次被拒绝。

`operationSchema` 将 `valueRef` 定义为所有 kind 都可选，tool description 只用自然语言表达限制，真正的按 kind 约束位于 `prepare()` 的额外 `if`。模型产生了 schema 合法但运行时非法的计划。这违背了 typed plan 应由 schema 表达完整约束的目标。

第二次失败后，同一 facts version 的两次 planner 配额耗尽，后续所有轮次直接 `PLAN_BUDGET_EXHAUSTED`；已经打开的明细区域还触发 `SCOPE_AMBIGUOUS`。这些是首个计划契约失败的下游放大条件。

## 防护与可观测性缺口

1. `jevAccepted=6` 包含 target binding 和缓存复用，不等于 6 个业务值完成；`jevActions=3` 又没有计入全部 `jev_binding` 派发。当前 session 汇总会高估语义采用、低估 JEV controller 实际动作。
2. Agent trace 只有 `execution.adopted` 计数，没有对应的 action target/type 与统一 `execution.result`，无法直接把每次 Agent 选择与业务读回关联。
3. 语义型 `PLAN_INVALID` 直接抛错，没有记录 `operationId / violatedRule`；只有 Zod parse 失败才记录 `issueCount`。本次必须靠计划内容和源码反推。
4. 现有 E2E 只断言未选择时 Ant Design combobox 初始值为空；没有覆盖“PageRuntime 点击后，业务 state 与下一份 observation 必须同时为目标值”。scripted runner 成功也不能证明 Agent/JEV 观察链正确。

## 最小修复顺序

### P0：修复共享 SDK 的复合控件事实

1. 恢复**窄证据**的复合 combobox value：优先原生 value、`aria-valuetext`；为空时只接受直接内容宿主上唯一且与其静态显示文本一致的 `title`。不要恢复“向上三层寻找任意 title / sibling text”的宽泛推断。
2. 对虚拟列表建立通用 ARIA proxy 关系：活动 combobox 通过 `aria-controls` 指向隐藏 listbox；若其中的隐藏 option 与同一活动 overlay 中一个可见可点击节点按文本唯一对应，则 SDK 将该可见节点投影为 `role=option`、`optionFor=<active control>`，并继承 selected 状态。
3. 上述规则只使用 DOM/ARIA、可见性、唯一性和活动控件证据，不读取“法人实体”“每刻科技”、URL 或 Ant Design class，不放入 AgentCore 业务判断。

### P0：让 JEV plan schema 成为唯一契约

将 operation 改成 discriminated union：

- `fill_field / choose_option`：必须有 `valueRef`，不得有 `expected`；
- `open_section`：必须有 `expected`，不得有 `valueRef`；
- 当前 JEV 不执行 `add_row / commit_row`，先不要让 plan tool 生成它们；动态行记录为 unresolved 并进入局部 LLM recovery。

如果仍保留未来操作，则也必须用独立 schema 明确允许的 fact 关系，不能由一个隐藏的后置 `if` 决定整份计划是否合法。遥测同时记录 `operationId` 与稳定的 `violatedRule`。

### P1：避免观察异常放大

- 当刚打开的已绑定 owner 没有任何 owned option 时，立即进入该 operation 的局部恢复；不要消费首轮缓存去打开兄弟控件或跨页签。
- session 汇总拆成 `semanticChoiceAccepted / actionDispatched / businessReadbackSatisfied / fallbackStarted / taskCompleted`；`jev_binding` 也计入 controller dispatch。
- Agent 与 JEV 统一产出可关联的 `execution.result`，至少记录 action type、脱敏 target identity、origin、effect 与 readback satisfaction。

## 修复回归的判定依据

关联既有 `TCON-DOM-01`、`TCON-RAK-04/05/07/08` 和 `TCON-JEV-07/08/09/12`：

1. 在 `adversarial · adapter off` 中通过公开 PageRuntime 打开并点击每刻科技；独立业务 state 与下一份 SDK observation 都必须精确等于“每刻科技”。
2. 同一 observation 中可见选项必须有唯一 owner；加入同名无关选项、改变标签文字、改变 DOM 顺序后仍按 ARIA/活动 surface 关系绑定，歧义时拒绝绑定。
3. Agent 不再对已选择的法人实体重复动作，且继续处理下一字段。
4. JEV 的 baseline 计划必须到达 provider；复杂表单必须完成 `open owner → select owned option → readback satisfied`，不以 LLM recovery 代替通过。
5. 失败 trace 中 `PLAN_INVALID` 能直接看到规则和 operation；JEV 汇总能与 observation/action/readback 逐项对账。

## 调查边界

本轮已解释：Agent 卡在法人实体、复杂表单 JEV 转 LLM、标准表单 JEV 零调用，以及 trace 计数为何看起来比实际业务进展更好。

本轮没有验证外部 Maycur 页面，也没有修改产品实现。项目下一步应先写上述最小浏览器回归，再分别修 observation 与 plan contract；这两个根因应独立提交和验证，避免无法判断哪个变化解决了哪一类失败。结合 JEV 教程一手来源核查后的具体实施顺序、批处理边界、概率校准与推广门槛见 [`Agent/JEV 复合控件事实与原子决策契约优化计划`](../superpowers/plans/2026-09-21-agent-jev-composite-control-decision-contract.md)。
