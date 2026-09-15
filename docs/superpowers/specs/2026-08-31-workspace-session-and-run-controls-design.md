# 工作台会话、运行控制与热策略缓存设计

> 当前实现索引见 [`../CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md)。workspace/run 控制目前是进程内能力，不包含持久化 workspace。

- 日期：2026-08-31
- 状态：已确认，待用户审阅后进入实施计划
- 适用范围：页内 IIFE Runtime、Runtime 协作面板与 AgentCore；不涉及账号体系、跨设备同步或平台 Adapter。

## 1. 背景与目标

当前协议中的 `sessionId` 实际表示一次 AgentCore 运行：每次点击“开始执行”都会新建它。这满足工具网关的隔离，却不能表达用户在同一页面内连续提出关联任务的“AI 工作台会话”。

本设计新增稳定的 `workspaceId` 作为工作台上下文边界，并把每次任务执行建模为独立 run。目标是：

1. 同一工作台内的新任务可理解近期已完成操作，并复用已验证的通用 DOM 执行策略；
2. 每个 run 仍可独立暂停、恢复或取消，且不与其他 run 的工具请求混淆；
3. 当前页面已满足目标时，Agent 与脚本都不再重复派发 DOM 操作；
4. 面板默认只有一个随状态变化的主按钮，取消作为低频溢出操作；
5. SDK 不引入任何业务字段、平台 class、用户身份、selector 或旧 DOM handle。

## 2. 术语与生命周期

| 概念 | 标识 | 创建时机 | 结束时机 | 用途 |
| --- | --- | --- | --- | --- |
| 工作台会话 | `workspaceId` | IIFE/Runtime 首次启动 | 整页刷新或 IIFE 销毁 | 上下文和前端热缓存隔离边界 |
| 执行运行 | 既有 `taskId`（产品语义为 run） | 每次点击“开始执行” | ready、cancelled 或失败 | 用户可理解的一次任务执行 |
| 工具会话 | 既有 `sessionId` | 每个 run 由 AgentCore 创建 | run 结束或连接释放 | gateway、在途请求和消息关联 |
| 页面快照 | `observationId` | 每次 observe | 页面变更后失效 | 当前 DOM 的临时事实与 handle 来源 |

`workspaceId` 只存于当前 IIFE 的内存。刷新、关闭或销毁书签后创建新的工作台会话；不使用 `sessionStorage`、`localStorage`、IndexedDB 或账号标识。SPA 路由变化不结束工作台会话，但缓存必须通过新的页面指纹校验。

```text
打开 AI 工作台 → workspaceId
  ├─ 开始任务 A → taskId A / sessionId A → 完成，沉淀摘要与已验证策略
  ├─ 开始任务 B → taskId B / sessionId B → 重新观察后复用上下文与策略
  └─ 整页刷新或销毁 Runtime → 清除 workspaceId、摘要与策略
```

同一 `workspaceId` 同一时刻只允许一个活跃 run；试图在执行、暂停或恢复中再次开始任务必须被拒绝或聚焦现有任务，不能并行占用同一页面。

## 3. 上下文、缓存与信任边界

### 3.1 工作台上下文

`workspaceId` 目前仅用于标识同一 IIFE 生命周期内的工作台，不向 AgentCore 回灌历史任务、页面摘要、DOM handle 或模型消息。每次 run 都必须从一次新的 `observe_page` 开始，并以该 observation 作为唯一可执行事实。

跨 run 的模型上下文压缩方案已撤回，待完成真实 payload 与模型限制的测量后另行设计；不额外增加 `workspace.close` 协议消息。

### 3.2 前端热策略缓存

SDK 在当前 Runtime 实例内维护一个 `StrategyCache`（最多 100 条），该实例天然只属于一个 `workspaceId`。它只记录一次原子动作已经 `succeeded`、`dispatch: 'sent'` 且由当前 observation 验证过的技术策略，例如 primary/fallback、选择控件的“展开后点击 option”路径或已确认的滚动容器。

缓存键由下列通用事实组成：

- 页面指纹：origin、规范化路由和当前可操作控件的结构指纹；
- 控件指纹：tag、role、可访问名称、声明动作和必要的 DOM 关系；
- 动作类别：`click | input | select | scroll | focus`。

缓存值不能包含旧 handle、CSS/XPath selector、页面业务值、任务文本或平台专用规则。每次命中前必须用当前 observation 重定位目标、校验可用动作和页面指纹；任意执行失败、页面不匹配或验证失败都立即丢弃该条目并走常规策略。缓存只减少技术探测/兜底路径，不替模型作业务决定，也不跳过 observe 与结果回读。

取消 run 时删除其在途、未验证条目；此前已验证的工作台策略可保留到工作台结束。

### 3.3 通用幂等前置检查

在 SDK/通用执行路径中加入当前 observation 驱动的满足检查：

- `input`：目标 `value` 已等于请求值；
- 原生 `select`：当前 `value` 或已选 option 已等于请求值；
- 声明了 `ExpectedEffect` 的 click/focus/scroll：当前 DOM 已满足该 effect；
- `activate` 语义：当前节点已 `selected` 或 `expanded`。

满足时返回 `succeeded`、`dispatch: 'not-sent'`、`effect: 'satisfied'` 与当前 observation，并携带通用 `already-satisfied` 证据。不得把它当作失败、重复保护或业务完成结论。AgentCore 在协作面板显示“已满足，无需操作”，不增加“已执行页面操作”计数，也不写入策略缓存；脚本执行器将其视为完成当前 intent。

## 4. 运行控制协议

运行状态为：`idle → running → pausing → paused → resuming → running`，并允许从 `running`、`pausing`、`paused`、`resuming` 进入 `cancelling → cancelled`。`ready_for_submit`、`failed` 和 `cancelled` 都是 run 的终态。

| 命令 | 生效时机 | 必须行为 |
| --- | --- | --- |
| pause | 当前原子工具结果回读后 | 阻止后续工具派发，保留最新 observation、日志和工作台上下文 |
| resume | paused 后 | 先 observe；把人工接管摘要和最新 observation 交给新的 Agent 回合；不得沿用旧 handle |
| cancel | 任意活跃状态 | 先进入 `cancelling`，停止后续派发；等待当前在途工具结果或超时后再 abort gateway 并结束；不撤销已完成页面动作；保留只读日志 |

`cancelling` 期间到达的在途结果只记录为过期结果，不能继续或唤醒该 run。取消不等同于工作台结束：终止的是当前 run，后续“开始新任务”仍复用同一 `workspaceId` 的历史摘要和已验证策略。

## 5. 面板交互

面板只保留一个常驻主按钮；文案和行为由 run 状态决定：

| 状态 | 主按钮 | 点击结果 |
| --- | --- | --- |
| idle、ready、failed、cancelled | 开始执行 / 开始新任务 | 创建新 run |
| running | 暂停协作 | 进入 `pausing` |
| pausing | 正在暂停…（禁用） | 等待当前原子操作回读 |
| paused、waiting_user | 继续协作 | 进入 `resuming` |
| resuming | 正在继续…（禁用） | 先同步当前页面 |

取消仅在标题旁的 `…` 菜单中出现，且只在活跃或暂停状态可用。选择“结束本次协作”后显示一次确认：已完成页面操作不会被撤销，确认后停止 AI 继续执行。确认后主按钮变为“开始新任务”。状态文本使用 `aria-live` 公告，禁用期间不可重复触发。

本期不增加“新会话 / 清空上下文”入口。

## 6. 协议与模块边界

1. `runtime-protocol` 增加 `workspaceId`、pause/cancel 命令和状态消息；既有 `taskId` 作为 run 标识，`sessionId` 继续仅作工具通道关联。
2. `RuntimeClient` 拥有 IIFE 生命周期内的 `workspaceId`、`StrategyCache` 和 run 控制请求；销毁时关闭既有 WebSocket 并清空本地内存。
3. `workspaceId` 由 Runtime 持有；gateway 与任务执行仍按当前 run 的 `sessionId` 隔离。服务端不保存或回灌跨 run 的模型上下文。
4. `DomActionExecutor`/`PageRuntime` 是幂等判断和技术策略命中的唯一位置。AgentCore 不读取 DOM class，也不存旧 selector。
5. Server WebSocket 状态机在终态从 `ready`、`failed`、`cancelled` 回到 `run`，允许同一已注册页面发送下一次 `run.start`；`RuntimeClient` 不再把 `startRun()` 限制为仅在 `page.registered` 后触发。
6. 协作面板只显示服务端状态与可验证活动摘要；它不管理第二套状态机，也不展示原始模型隐藏推理。

## 7. 验收标准

1. 连续启动两个关联任务时，二者具有不同 task/session 标识、相同 `workspaceId`；Server 状态机从前一 run 的终态回到 `run`，第二个任务仍先获得当前页面 observation。
2. 同一工作台中的重复技术操作可命中策略缓存；页面指纹变化、执行失败或 Runtime 销毁后不得命中。
3. 当前表单值/选择状态已满足时，Agent 与脚本都不派发 DOM 事件，并以 `already-satisfied` 继续。
4. 暂停只在在途原子动作结束后生效；恢复必先 observe；取消后旧工具结果不会唤醒或继续当前 run。
5. 面板在任何时刻只有一个主操作按钮；取消位于溢出菜单并有明确确认；无运行控制的重复点击不会产生并发 run。
6. SDK 构建产物不包含业务字段、费用类型、平台 class、selector 或用户标识推断逻辑。

## 8. 非目标

- 账号级、跨浏览器、跨设备、跨租户或长期缓存；
- 本地持久化存储、服务端数据库、历史 LLM 全量对话恢复；
- 页面刷新后继续旧工作台会话；
- 自动提交、撤销宿主页面操作、跨域 iframe 或平台专用脚本策略。
