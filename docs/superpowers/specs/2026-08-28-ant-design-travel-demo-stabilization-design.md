# Ant Design 差旅复杂页与 Runtime 稳定化设计

- 日期：2026-08-28
- 状态：已完成方案确认，待用户审阅文档
- 范围：Demo 开发启动链路、`/` 与 `/runtime` 场景切换、Ant Design 差旅复杂组件页、脚本与 Agent 验收

## 1. 背景与结论

本次改动解决三个同时暴露的问题：

1. Agent 模式执行中 WebSocket 以 `1008 / invalid runtime message` 关闭，协作浮层自动退出；
2. `/` 页面虽然显示“标准表单 / 复杂组件”链接，但入口没有读取 URL 参数，始终渲染 baseline；
3. 现有 adversarial 页面由手写控件与样式拼成，视觉粗糙，也没有形成真实差旅业务闭环。

最终方案是：baseline 保持原生表单不变；adversarial 改为真实 Ant Design 差旅报销页；开发脚本同时管理 Web、AgentCore 和 IIFE 构建进程，消除 SDK 与服务端的版本漂移。Demo/Adapter 可以包含差旅业务数据，SDK 和 Runtime 协议仍保持无业务侵入。

## 2. Runtime 断线根因与修复边界

### 2.1 已确认根因

当前 `npm run dev` 只启动 `dev:web` 和 `dev:server:demo`，存在两个版本漂移来源：

- 旧 5173/8000 监听进程不会在新一轮启动前被清理；父 npm 进程退出时，Vite 或 Node 子进程可能继续存活；
- `/runtime` 在开发环境加载 `/dist/ai-page-runtime.iife.js`，但开发脚本不会 watch 构建 IIFE。源代码和 AgentCore 已更新时，页面仍可能加载旧 SDK。

这会使浏览器 SDK 与服务端共享协议来自不同构建版本。截图中的 SDK 已发送 `tool.result`，随后服务端以 `invalid runtime message` 关闭连接，符合版本漂移造成协议校验不一致的表现。

### 2.2 启动链路设计

`npm run dev` 统一管理三个长期进程：

```text
dev:web         Vite 页面服务，127.0.0.1:5173
dev:server:demo AgentCore/Runtime，127.0.0.1:8000
dev:iife        vite build --mode iife --watch，持续刷新 dist/ai-page-runtime.iife.js
```

启动前检查 5173 和 8000：

- 如果监听进程的工作目录是当前项目，则终止其进程组并等待端口释放；
- 如果端口由其他项目占用，则不强杀，打印占用 PID、命令和端口后退出；
- 当前启动产生的所有子进程使用进程组管理，收到 `SIGINT/SIGTERM/SIGHUP` 时整组关闭，避免残留孙进程。

SDK 出站消息仍执行 `JSON.stringify → JSON.parse → sdkToCoreMessageSchema.safeParse`；服务端继续记录完整 Zod issues。启动链路修复不能替代协议边界校验。

## 3. 双入口场景切换

`ExpenseForm` 已经根据 `fixture` 渲染 baseline/adversarial，也已经生成切换链接。缺失的是 `/` 入口的参数读取。

两个入口统一采用以下规则：

```ts
fixture = searchParams.get('fixture') === 'adversarial' ? 'adversarial' : 'baseline'
adapter = searchParams.get('adapter') === 'demo' ? 'demo' : 'off'
```

- `/`：纯宿主页，用于无 SDK 注入验收；
- `/runtime`：同一宿主页加浮动协作 Runtime；
- 两个入口默认均为 `baseline&adapter=off`；
- 切换 fixture 时保留当前 adapter；baseline 和 adversarial 共享业务状态接口，但不共享视觉组件实现。

## 4. Ant Design 差旅复杂页

### 4.1 设计原则

adversarial 以真实差旅报销流程组织组件，而不是按组件名称陈列。每个组件必须至少满足一个条件：

1. 是差旅填单中的合理交互；
2. 能覆盖 SDK 的复合 DOM、Portal、滚动、层级或动态状态难点；
3. 能产生可自动验证的必填、联动、校验或计算结果。

不为了覆盖率加入与报销无关的控件。`Rate` 没有合理业务用途，本期不加入。文件选择受浏览器安全限制，`Upload` 作为人工附件入口存在，但 Agent 默认任务通过“从票夹关联”完成票据选择。

### 4.2 页面结构和组件映射

| 业务区域 | Ant Design 组件 | 主要交互难点 |
| --- | --- | --- |
| 页面分区 | `Tabs`、`Collapse`、`Alert` | 动态区域、展开状态、错误摘要 |
| 基本信息 | `Form`、`Input`、`Select`、`TreeSelect`、`Segmented` | Portal listbox、树节点、必填与状态回读 |
| 行程编辑 | `Table`、`Drawer`、`DatePicker.RangePicker`、`TimePicker`、`Cascader`、`AutoComplete` | 抽屉 active surface、城市级联、虚拟列表、多段动态行 |
| 同行人员 | `Transfer` | 双列表、滚动容器、动态选择状态 |
| 费用明细 | `Modal`、`Select`、`InputNumber`、`DatePicker`、`Input.TextArea` | Modal active surface、金额输入、动态校验 |
| 票据 | 可选择 `Table`、`Upload` | 表格选择；人工上传不纳入默认自动任务 |
| 收款与关联 | `Segmented`、`Switch`、搜索 `Select`、`Popover` | 本人/供应商条件显隐、账户联动、说明浮层 |
| 分摊 | `Slider`、`InputNumber` | 多分摊行联动、比例合计 100% |
| 行操作与备注 | `Dropdown`、`Mentions` | Portal menu、可选协作备注 |
| 金额汇总 | `Statistic`、`Descriptions` | 只读计算结果与状态观察 |

组件使用 Ant Design 官方实现和主题能力，不复制组件 DOM，不为测试注入虚假的 ARIA role。主题只设置品牌色、圆角和间距，保持企业后台风格。

## 5. 差旅业务状态与规则

### 5.1 Demo 状态

adversarial 在现有基础字段之外增加 Demo 专用状态：

```ts
type TravelExpenseState = {
  title: string
  legalEntity: string
  department: string
  project: string
  costCenter: string
  tripScope: 'domestic' | 'international'
  itineraries: Array<{
    startAt: string
    endAt: string
    origin: string[]
    destination: string[]
    transport: 'train' | 'flight' | 'car'
    transportNo: string
    companions: string[]
    hotelNights: number
  }>
  expenses: Array<{
    type: string
    occurredOn: string
    itineraryIndex: number
    originalAmount: number
    currency: string
    exchangeRate: number
    localAmount: number
    invoiceAmount: number
    description: string
  }>
  payeeType: 'self' | 'supplier'
  paymentAccount: string
  relatedApplication?: string
  relatedLoan?: string
  loanOffset: number
  allocations: Array<{ target: string; ratio: number }>
  collaborationNote: string
}
```

该类型只属于 Demo/Adapter。共享 `PageObservation`、`PageAction`、Runtime V3 消息和 SDK IIFE 不新增任何差旅字段。

### 5.2 必填、条件显隐和自动计算

- 标题、法人、部门、成本中心、至少一段行程、至少一条费用、收款对象和收款账户必填；
- 行程结束时间不得早于开始时间，目的地不得等于出发地；
- 交通方式为飞机时显示航班号，为高铁时显示车次，为自驾时显示里程；
- 国际差旅显示国家/地区、币种和汇率；
- 费用发生日期必须落在关联行程区间；
- `localAmount = round(originalAmount × exchangeRate, 2)`；
- 票据金额不得高于本币金额，缺票时必须填写无票原因；
- 收款对象切到供应商时，账户候选切换为供应商账户；
- 借款冲销不得高于借款余额或费用合计；
- 多分摊行比例必须合计 100%；
- `enterprisePayable = max(expenseTotal - loanOffset - personalShare, 0)`。

校验失败使用 Ant Design `Form.Item` 状态和页首 `Alert` 展示。AgentCore 只能通过新的 observation 读取错误并重规划，SDK 不理解这些规则。

## 6. Scripted 与 Agent 数据流

两种执行模式共享页面和最终验收状态，但业务解释层不同：

```text
Scripted:
Demo FormSession/TravelExpenseSession
  → Maycur Demo Script/Adapter
  → 通用 PageAction
  → SDK

Agent:
自然语言任务
  → AgentCore ReAct
  → PageObservation + 通用 PageAction
  → SDK
```

默认验收任务完成：

1. 五个基础字段；
2. 上海到杭州、杭州到上海两段高铁行程；
3. 一名同行人；
4. 交通费和餐饮费两条费用；
5. 本人收款账户；
6. 一张差旅申请和一张借款单；
7. 验证费用合计、借款冲销和企业应付自动计算；
8. 停在可提交状态，不自动提交。

Upload、Mentions、费用分摊和国际差旅作为独立回归场景，不延长默认演示主路径。

## 7. 测试与验收

### 7.1 TDD 回归

1. 开发启动器测试：三个子进程均被启动；当前项目旧监听被清理；外部端口占用不会被强杀；退出时关闭整个进程组。
2. IIFE watch 测试：`dev` 必须包含 `dev:iife`，修改 Runtime 源码后构建产物更新时间发生变化。
3. 路由测试：`/` 和 `/runtime` 均默认 baseline，并能在 baseline/adversarial 间切换且保留 adapter。
4. 协议测试：序列化后的 `focus` 执行结果可被 SDK 与 Server 同一 schema 接受，WebSocket 不因 `tool.result` 关闭。
5. 组件测试：Ant Design Portal、TreeSelect、Cascader、Drawer、Modal、Transfer、虚拟 Select、可选择 Table、Slider 均能被观察并执行预期原子动作。
6. 规则测试：必填、日期、交通字段显隐、币种换算、票据金额、账户切换、借款冲销、分摊比例和企业应付计算。

### 7.2 端到端矩阵

```text
baseline + adapter off + Scripted
baseline + adapter off + Agent
adversarial Ant Design + adapter off + Scripted
adversarial Ant Design + adapter off + Agent
adversarial Ant Design + adapter demo + Scripted
adversarial Ant Design + adapter demo + Agent
```

所有矩阵必须满足：`technicalFailures === 0`、`socketClosed === false`、最终状态 `ready_for_submit`。Agent CI 使用 deterministic model stub；真实 LLM 仍是显式 opt-in 的人工验收。

## 8. 完成标准

- `npm run dev` 可重复运行，不需要人工查杀本项目旧进程，也不需要手动执行 `npm run build` 才能刷新 IIFE；
- Agent 主路径不会因协议版本漂移自动跳出；若协议仍非法，浏览器和服务端日志能给出具体 issues；
- `/` 与 `/runtime` 都可切换标准/复杂场景；
- baseline 的原生表单视觉与 DOM 保持不变；
- adversarial 使用真实 Ant Design 组件形成完整差旅报销业务闭环；
- Scripted 和 Agent 均可完成默认复杂任务，业务模型不进入 SDK；
- 单元测试、构建、Playwright E2E 和 P0 benchmark 全部通过。
