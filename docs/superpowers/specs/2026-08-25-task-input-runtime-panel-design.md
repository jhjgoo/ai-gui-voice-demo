# 任务输入与可验证执行浮框设计

- 日期：2026-08-25
- 状态：已实施（输入契约与基础浮框）；活动内容的进一步丰富另行规划
- 基于：[浮动书签 Runtime 与执行设置设计](2026-08-25-floating-bookmark-runtime-design.md)

## 目标

将 SDK 浮框收敛为一次清晰的用户协作：用户明确选择两种严格互斥的执行输入之一，点击「开始执行」建立 Runtime 通道；AgentCore 提供任务摘要、页面操作和结果。`task.offered` 保留为内部通道确认，SDK 自动接受，不再显示第二个用户按钮。

## 交互状态

```text
收起启动器
  → 展开：新任务
  → 开始执行：运行中
  → 已完成 / 已停止 / 已失败：结果
  → 开始一项新任务：新任务
```

### 新任务

- 默认 `scripted`：显示可编辑、预填 Demo 内容的完整 `FormSession JSON`；不显示任务描述、模型或思考。
- 选择 `agent`：显示可编辑、预填 Demo 内容的自然语言任务描述、模型和思考；不显示 `FormSession JSON`。
- 切换分支时，SDK 只保留内存中的控件值；最终协议不携带另一分支字段。
- 主按钮为「开始执行」。点击后锁定本次分支的输入和设置，发起 Runtime 注册及任务创建。
- `task.offered` 后由 SDK 在同一次「开始执行」授权中自动接受，用户不会看到第二个执行按钮。

### 运行中

- 顶部只读显示执行设置和任务摘要。
- 按时间显示可验证活动：`已理解任务`、`准备填写哪些字段/明细`、`正在操作某页面元素`、`操作成功/失败`、`等待用户选择`。
- 不显示模型原始思维链、内部提示词或隐藏推理；“已理解任务/计划”是 AgentCore 输出的可审计摘要。
- 收起浮框不停止任务，悬浮启动器保留绿色运行点；重新展开仍展示完整活动。

### 结果

- 成功明确展示“已准备好，请在页面中提交”。
- 任务完成后展示「开始一项新任务」；它会关闭当前 Runtime 通道、恢复预设输入，但不会刷新或撤销已填写的宿主页面。

## 任务输入的真实边界

`taskInput` 不能只用于改变前端提示文案。它仅在 `agent` 模式作为用户事实随 Runtime 注册发到 AgentCore：

- `scripted` 模式：用户显式提供完整 `FormSession JSON`，SDK 将其作为 `execution.formSession` 上送；服务端必须直接校验并使用它，不得静默回落到 Demo Fixture。
- `agent` 模式：AgentCore 将任务文本作为本次运行上下文，结合页面观察与已配置模型执行；真实理解能力只在已配置模型提供方时验收。
- 后续生产 Main Agent 仍负责从对话和上游数据生成 canonical `FormSession`；此 Demo 输入入口是独立的技术验证，不改变该职责边界。

## 协议

`page.register.execution` 是严格 discriminated union：

```ts
type RuntimeExecutionOptions =
  | { mode: 'scripted', formSession: FormSession }
  | {
      mode: 'agent',
      model: 'deepseek-v4-pro' | 'deepseek-v4-flash',
      thinking: boolean,
      taskInput: string,
    }

type PageRegister = {
  type: 'page.register'
  pageId: string
  execution: RuntimeExecutionOptions
}
```

当 `execution.mode === 'agent'` 时，`taskInput` 必填、去首尾空格后长度 1–2000；`formSession` 必须缺失。当 `execution.mode === 'scripted'` 时，`formSession` 必填，`taskInput`、模型和思考必须缺失。两分支对象均为 strict，未知字段直接拒绝。AgentCore 将 Agent 输入记录在 RuntimeTask 的只读请求上下文；SDK 只收集和上送输入，不调用 LLM。AgentCore 生成 `task.offered` 后，SDK 会在同次「开始执行」授权内自动接受并开始下发工具命令。

## 活动流

现有 `activity.append` 是唯一 UI 事件通道。AgentCore 应在以下边界追加结构化文字摘要：

1. 接收并理解任务输入；
2. 生成已确认的填写计划；
3. 每次页面 `observe`、`execute` 请求前；
4. 每次工具结果后；
5. 等待用户候选确认、完成或失败。

活动仅包含用户可验证的意图、目标和结果，禁止输出隐藏思维链。

## 验收

1. 初始浮框默认显示可编辑、预填的 `FormSession JSON`，切换 Agent 后仅显示预填任务描述、模型和思考。
2. Scripted 与 Agent 的 `page.register.execution` 严格互斥；Agent 任务描述限制为 1–2,000 字符。
3. 点击「开始执行」后输入与设置锁定；`task.offered` 由 SDK 自动接受，页面操作开始，且没有第二个执行按钮。
4. 脚本 E2E 通过 UI 输入一个带唯一 sessionId、标题和明细内容的合法 `FormSession`，并断言宿主 DOM 呈现精确自定义值，以证明没有 Fixture fallback。
5. 关闭再打开仍保留活动与绿色运行点；活动不泄露原始思维链。
6. `taskInput` 仅在 Agent 模式严格校验并进入 AgentCore；Agent 模式未配置模型时不伪降级，SDK 始终不调用 LLM。
