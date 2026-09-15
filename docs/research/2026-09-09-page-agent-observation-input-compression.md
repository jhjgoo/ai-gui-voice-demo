# Page Agent 页面输入压缩对比（2026-09-09）

## 结论

当前 Agent 输入的主要成本不是页面正文，而是为 Runtime 安全协议设计的完整句柄、父句柄、affordance evidence 和兼容字段被原样发送给模型。应保留现有 Runtime observation 作为权威事实，但增加独立的 model projection：模型只看到短元素 ID、必要语义、值/状态和可执行动作；AgentCore 在派发前把短 ID 还原为完整 ElementHandle。

这不会改变 SDK Runtime、脚本模式或 wire protocol，只改变 Agent 模式的模型输入。

## 样本测量

样本：用户提供的首次页面 observation，原始 JSON 23,376 bytes，投影估算 5,834 tokens。

| 项目 | 测量值 | 占总体近似比例 |
| --- | ---: | ---: |
| 完整输入 | 23,376 bytes | 100% |
| latestObservation | 23,117 bytes | 98.9% |
| 元素数量 | 36 | - |
| 可执行元素 | 34 | - |
| handle + parentHandle | 9,558 bytes | 40.9% |
| affordances + availableActions | 6,484 bytes | 27.7% |
| accessibleName | 980 bytes | 4.2% |
| page content | 329 bytes | 1.4% |
| 只保留短 ID/role/name/value/state/actions/parent 的可执行元素 | 4,105 bytes | 17.6% |

仅通过投影层去重，首次 observation 可以从约 5,834 estimated tokens 降至约 1,100–1,600 tokens。后续回合再配合事务摘要和 delta，可以继续降低重复输入。

## Page Agent 当前实现

对比基于 Alibaba Page Agent commit `9eb6b6646500264d9034dd466a4270cb9fc1ef1e`。

PageController 每次 `getBrowserState()` 调用 `updateTree()`，把 DOM 抽取为 flat tree，再生成 `simplifiedHTML`。模型看到的是 URL、页面尺寸/滚动提示和精简交互树，不是完整 DOM 对象。[PageController.ts](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/page-controller/src/PageController.ts)

其模型输入形式为：

```text
[33]<div>User form</div>
    *[35]<button aria-label='Submit form'>Submit</button>
```

主要压缩策略：

- 只给可交互元素分配数字 index；模型动作引用 index，实际 DOM 映射留在 PageController。
- 用缩进表达父子关系，不重复序列化完整父节点引用。
- 只保留 allowlist 属性；属性值最长 20 字符。
- role 与 tagName 相同时删除 role。
- `aria-label`、placeholder、title 与元素文本相同时删除重复属性。
- 同一属性值出现多次时删除重复值。
- 可交互父节点已经包含文本时，不再重复发送其子文本。
- 默认只发送当前 viewport/top layer 元素，并使用滚动提示表达页面剩余范围。
- 新出现的元素使用 `*[index]` 标记，使模型关注页面变化。

对应源码：[DOM flat tree serializer](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/page-controller/src/dom/index.ts)、[system prompt](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/core/src/prompts/system_prompt.md)。

## 当前输入中的冗余

### 1. 完整句柄在每个元素重复

每个 handle 都重复：

```json
{
  "documentId": "document-...",
  "observationId": "observation-1",
  "pageRevision": 1,
  "elementId": "handle-6"
}
```

parentHandle 又复制同样的三个页面级字段。页面级 revision 信息应该只出现一次，元素只需要短 ID 和可选 parent ID。

建议模型格式：

```json
{
  "revision": 1,
  "elements": [
    { "id": "e6", "role": "input", "name": "报销标题", "value": "", "actions": ["input"] }
  ]
}
```

AgentCore 保存：

```text
e6 → full ElementHandle
```

派发前恢复完整句柄并继续执行现有 stale/revision 校验。

### 2. 同一动作能力表达两次

当前每个元素同时包含：

```text
affordances: [{ action, source, evidence }]
availableActions: [action]
```

模型规划只需要动作名和少量置信信息。详细 evidence 应留在 Runtime、服务端日志和 action result 中。

建议：

```json
{ "actions": ["click", "input"], "source": "native" }
```

`native-element`、`aria-widget-role`、`aria-interaction-state`、`onclick-property` 等详细 evidence 不进入常规模型输入；仅在动作被拒绝或需要恢复时按目标元素补充。

### 3. 父容器复制全部后代文本

样本中根 div 的 accessibleName 包含几乎整个页面文本，随后每个子元素又重复发送自己的名称。Page Agent 会避免把可交互父节点已包含的文本和子文本重复输出。

建议：

- 对可执行叶节点保留 name。
- 对纯容器只保留简短 landmark，例如“差旅报销单”“费用明细弹窗”。
- 删除包含多个后代字段名的聚合 accessibleName。
- label 与输入同名时合并为输入的 name，不单独发送 label 元素。

### 4. focus-only 和装饰节点占据模型上下文

模型通常不需要单独操作 label、down icon、容器 div、table/th/td 或仅支持 focus 的 tabpanel。当前这些节点拥有 inferred click/focus，既消耗 token，也增加误选目标的概率。

建议首轮投影只保留：

- input/select/combobox/button/tab/option/menuitem/treeitem/gridcell；
- 有明确 click/input/select/scroll/pressKey 的元素；
- active surface 和必要语义 landmark；
- 当前 expanded 控件的候选项。

详细 DOM evidence 仍保留在 Runtime 内部，不删除。

### 5. content 与元素名称重复

当前 `content` 只有 329 bytes，绝对成本不高，但其内容大部分已在 accessibleName 中再次出现。Page Agent 使用一份 simplified HTML 同时承载文本与交互元素。

建议保留短页面摘要：

```json
{
  "title": "书签 Runtime 验收",
  "surface": "差旅报销单",
  "text": ["企业应付 ¥0.00", "费用明细 No data"]
}
```

不要再发送整页拼接文本。

## 推荐投影格式

```json
{
  "task": "填写上海客户交流差旅报销……",
  "page": {
    "url": "/runtime",
    "title": "书签 Runtime 验收",
    "revision": 1,
    "date": "2026-09-09",
    "surface": "差旅报销单"
  },
  "progress": {
    "completed": [],
    "pending": []
  },
  "elements": [
    { "id": "e1", "role": "input", "name": "报销标题", "value": "", "actions": ["input"] },
    { "id": "e2", "role": "combobox", "name": "法人实体", "value": "", "expanded": false, "actions": ["click"] },
    { "id": "e3", "role": "combobox", "name": "费用承担部门", "value": "", "expanded": false, "actions": ["click"] },
    { "id": "e4", "role": "combobox", "name": "项目", "value": "经营 /", "expanded": false, "actions": ["click"] },
    { "id": "e5", "role": "tab", "name": "费用明细", "selected": false, "actions": ["click"] }
  ]
}
```

模型输出仍使用短 ID；AgentCore 编译阶段替换为完整 handle。模型永远不能自行构造 documentId、observationId 或 pageRevision。

## 分阶段优化

### P0：只改 Agent model projection

- 在 `context-projector.ts` 增加 `projectPageObservation()`。
- Runtime protocol 和 PageObservation 保持不变。
- 建立短 ID → ElementHandle 映射。
- 去掉完整 handle、parentHandle、evidence、重复 availableActions、装饰节点和重复文本。
- Langfuse 同时记录 raw observation bytes 与 projected observation bytes。

预期：首次 observation 降低约 70%–85%，且脚本模式无影响。

### P1：按 surface/viewport 聚焦

- 有 modal/dialog/listbox/menu 时只发送 active surface、所属 trigger 和必要上下文。
- 普通页面默认发送 viewport/top-layer 元素。
- 页面剩余内容使用 scroll metadata 表达。

预期：复杂弹窗场景减少背景表单干扰，提升动作准确率。

### P2：事务历史压缩

- 保留最近 3–5 个完整 action/result 事务。
- 更早历史进入 checkpoint：已完成事实、失败策略、待办和下一目标。
- 不在每个事务里重复 observation 摘要；latestObservation 是当前页面唯一执行依据。

### P3：增量页面变化

- 首次回合发送完整 projected observation。
- 后续回合发送新增/变化/移除的短 ID，以及当前 active surface。
- 页面 revision 变化后仍由 AgentCore 维护完整最新元素表，不能只靠模型 delta 恢复执行句柄。

## 风险与保护

- 不得为了压缩删除 stale/revision 校验；完整 handle 仍保留在 AgentCore/Runtime 边界。
- label 合并需要保留 accessible name 的真实来源，避免同名字段误配。
- active surface 识别错误时必须允许回退到较完整投影。
- choices 只在控件展开或原生 select 时发送，避免遗漏有效候选。
- 投影前后应验证所有模型可引用 ID 都能解析回唯一、当前 revision 的 ElementHandle。
- 压缩率不能代替任务成功率；必须同时比较动作成功率、模型调用数、总耗时和 ask_user 率。

## 建议验收指标

| 指标 | 当前样本 | P0 目标 |
| --- | ---: | ---: |
| 首次 projection estimated tokens | 5,834 | ≤ 1,800 |
| 完整 handle 字段发送给模型 | 36 + parent copies | 0 |
| affordance evidence 常规发送 | 全量 | 0；失败恢复时按需补充 |
| 可引用模型 ID | 完整 JSON handle | 短 ID |
| 脚本模式变化 | - | 0 |
| Runtime wire schema 变化 | - | 0 |
