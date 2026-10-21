# Agent / JEV 复合控件与原子决策契约验证

日期：2026-09-21。结论：复合控件事实、原子计划、分阶段执行和可观测性已经具备确定性回归证据；`.8 / .2` 置信门槛保持不变。现有数据仍不足以完成 A/B/C/D 推广判定。

## 本轮已经证明的行为

- SDK 能把虚拟列表中的唯一可见点击代理报告为当前 combobox 的 owned option，并在选择后从 React 页面与 SDK `control.value` 得到同一业务值。改名、重排、portal、祖先标题、相邻文字和同名干扰均有正反例。
- JEV plan 只接受 `fill_field`、`choose_option`、`open_section` 三类当前可执行操作；缺少 `valueRef`、不兼容字段和暂不支持的动态行操作在 schema 边界被拒绝或进入局部恢复。
- 同一 observation 的独立字段可进入一个 JEV request；`open → observe → option → readback` 按 observation 分阶段推进。打开 owner 后没有 owned option 时只恢复当前 operation，不会继续派发已缓存的兄弟操作。
- 运行指标已拆成 `jevAccepted`、`jevDispatched`、`jevReadbacks` 和 `jevFallbacks`。旧 `jevActions` 保留为已确认业务回读的兼容字段。`jev_binding` 计入 JEV 派发，但不会伪装成新的 provider 判断。
- 默认 Langfuse input 记录问题类型、operation、目标、候选数量及候选本地别名/role/action/owner，不记录 task 与 desired value；显式 `LANGFUSE_CAPTURE_PROMPTS=1` 才记录完整 payload。输出保留完整概率分布、top、second、margin、阈值和 controller 的 adopted/deferred 结果。
- `execution.result` 与延迟 `execution.readback` 通过 decision、operation、request、target alias 和 observation readback 关联。失败派发、错误值及延迟回读不会重复计为完成。

最终自动回归：完整 Vitest 为 48 个文件、686 项通过、5 项既有跳过；生产构建、TypeScript 和构建产物校验通过；完整 Playwright Chrome 为 142 项通过、4 项由旧手写明细组件替换后的既有跳过。

完整浏览器回归曾暴露一项旁路回归：为 Cascader 分支点击保留 owner 时，异步重挂载的日历会错误沿用旧 owner。最终规则收紧为：直接触发控件可在打开弹层的 settle 窗口保留 owner；点击 choice 后，只有该 choice 节点仍连接时才续接原 owner；节点卸载后必须从当前焦点重新推导，无法唯一推导则清空。日历换段、无匹配触发器、TreeSelect/Cascader 三个互斥场景均已进入回归，随后全量浏览器套件通过。

最终独立审查又复现并修复四项通用边界：虚拟代理若位于另一控件显式 `aria-controls` 的 surface，不得归属当前 owner；动作未确认时先局部恢复当前 operation，不派发旧批次兄弟 binding；默认 JEV 输入只保留候选别名、role、action 与 owner ID，不记录候选或 owner 原文；默认 Langfuse `jev.selection` 保留逐题关联 ID、状态、reasonCode、决策类别、阶段、概率和阈值，同时过滤 reason、target、期望值等业务文本。对应单元和真实 Chrome 负例均先失败后通过。

## A/B/C/D 证据账本

四组必须使用同一可复位初始状态和业务 oracle。当前仓库没有为历史 Agent、共享索引 Agent、Agent staged continuation 分别保留运行时开关，因此不能把现代码重复命名为四组，也不能用不同日期的非配对数据补齐表格。

| 组 | 可执行状态 | 当前证据 | 能回答的问题 | 不能回答的问题 |
| --- | --- | --- | --- | --- |
| A：当前 Agent | 当前代码已有 1 对 live，另有历史配对归档 | 当前 live 正确，15.570s，主模型8次，42,866 tokens；历史3次均正确，P50 16.325s | 当前单次功能基线与历史稳定方向 | 当前 P50/P95 |
| B：共享索引 Agent | 已成为当前 Agent 默认基础，无独立开关 | 120 个目标首轮投影从 9,633B 降到 493B；索引 120/1,000/3,000 目标约 0.222/1.254/3.748ms | 本地投影大小与复杂度 | provider token、调用数、任务耗时 |
| C：共享索引＋Agent staged continuation | 尚无独立 Agent 策略实现 | JEV 控制器已有同状态批判断和阶段推进回归 | 编排不变量可行 | Agent 模式是否因 continuation 提速 |
| D：同循环 JEV | 当前代码已有 1 对 live，另有历史配对归档 | 当前 live 正确，5.686s，规划1＋JEV1＋终审1，恢复0，13,614 tokens；历史3次均正确，P50 6.391s | 本轮功能链路、计数对账和对 A 的描述性优势 | 当前 P50/P95、相对 C 的增量 |

既有 A/D 数据来自 [`JEV 原子执行优化验证`](./2026-09-21-jev-atomic-execution.md) 和 [`配对原始结果`](./2026-09-21-jev-atomic-browser-results.json)。本轮当前代码配对摘要见 [`复合控件修复后配对结果`](./2026-09-21-agent-jev-composite-control-paired.json)。另运行 SDK-only 隔离 Chrome smoke：五个字段及三个 owned combobox 全部通过，约 1.155s；它没有调用 AgentCore、主模型或 JEV，不进入性能比较。

当前 live 单对中，JEV 相对 Agent 墙钟时间低63.5%，主模型调用从8次降到2次，全部 reported token 低68.2%。这只是一个隔离夹具的一对描述性结果，不能估计 P50/P95 或费用。推广判定仍为 **No-Go**：D 尚未与可单独运行的 C 做同状态配对；当前样本可以证明功能链路和方向，不能替代推广样本。

## 当前代码真实 provider 配对

第一次当前代码配对中，两种模式均正确，但 JEV 在8个动作全部读回后因 planner 把“下拉候选暂不可见”和“停在待提交”误写进 `unresolved`，产生一次 `PLAN_UNRESOLVED` 主模型恢复。这说明动作链本身成功，但 plan coverage contract 仍会制造无效接管。

修复方式只加强通用 planner 契约：`choose_option` 的候选暂不可见属于 controller 的 `open → observe → choose → readback`；最终核对和 stop-before-submit 属于 controller，不得写成 unresolved。没有按页面词、组件类或该夹具字段过滤 planner 输出。

修复后重新从同一初始 HTML 跑一对：

| 指标 | Agent | JEV |
| --- | ---: | ---: |
| 业务 oracle | 5/5 | 5/5 |
| outcome | ready_for_submit | ready_for_submit |
| 墙钟时间 | 15.570s | 5.686s |
| 主模型调用 | 8 | 2（plan 1、verify 1） |
| JEV provider | 0 | 1 |
| 主模型恢复 | 0 | 0 |
| reported tokens | 42,866 | 13,614 |
| JEV 判断采用 | - | 5 |
| SDK 动作发送 / 业务回读 | 8 / 8 | 8 / 8 |
| fallback | - | 0（最终核对不计恢复） |

这里5次判断采用对应五个语义字段；8个动作包含三个下拉的 open 与 option 两阶段，因此动作数大于判断数是正确对账，不是重复计数。

## 置信度校准表

当前只形成了确定性 fixture 与历史 trace 的影子证据。表中“正确”来自 DOM/计划 oracle，“延迟”表示 controller 没有派发；它不是生产分布估计。

| decisionClass | 已覆盖的概率形状 | controller 结果 | 最终证据 | 判定 |
| --- | --- | --- | --- | --- |
| `field_target` | top=1.0、second=0、margin=1.0 | adopted/bound | 精确 input/select readback 正确 | 保持采用 |
| `field_target` | top=0.60、second=0.40、margin=0.20 | deferred：top 未达 .8 | 无动作派发 | 保持拒绝 |
| `field_target` | top=0.55、second=0.45、margin=0.10 | deferred：top 与 margin 均不足 | 无动作派发 | 保持拒绝 |
| `option_target` | provider top=1.0 或已验证 binding；owner 内唯一精确 option 由代码确认 | adopted，随后重新观察 | owned option 与 control value 精确读回 | 保持采用；代码唯一匹配不计 provider 置信度样本 |
| `navigation_target` | 当前确定性测试为 top=1.0、margin=1.0 | adopted | 明确 section-visible 后置条件 | 样本不足，不放宽 |

错误动作、高副作用、授权动作、不可回读动作和代码唯一匹配不进入阈值放宽样本。至少收集按动作族分桶、具有最终业务 oracle 的真实 top/margin 对后，才另起变更评估阈值；本轮不采用教程或其他项目的 0.5/0.8 默认值。

## 预算与失败层次

| 层次 | 当前字段 / reason | Langfuse 定位方式 | 当前边界 |
| --- | --- | --- | --- |
| 完整索引过大 | `stage=projection`、`limitKind=candidates`、`originalCount/localCount/actual/limit` | `jev.projection` / `jev.budget` | 可安全分区时进入 scope；不能分区才回退 |
| 局部投影过大 | `stage=projection`，scopeId 与局部计数 | 同上 | 已选 scope 仍超限时不递归切碎 |
| plan 序列化过大 | `stage=plan`、`limitKind=bytes`、field/node byte breakdown | `jev.budget` | 与候选数量分开 |
| request 序列化过大 | `stage=request`、`inputBytes`、byte breakdown | `jev.decide.started` / `jev.budget` | 与 provider token 分开 |
| provider token / latency | `inputTokens/outputTokens/providerDurationMs` | `jev.decide.completed` 与 generation span | provider 返回后记录；当前没有本地 token 预测上限 |
| controller 尝试耗尽 | `controllerAttempts`、`plannerCalls`、`PLAN_BUDGET_EXHAUSTED` / `ACTION_NO_PROGRESS` | 所有 controller diagnostic | 不再归为 `SCOPE_TOO_LARGE` |
| session elapsed / deadline | `sessionElapsedMs` 已记录 | controller diagnostic | 当前只有 max turns、tool/provider timeout，没有统一 session deadline reason；不得伪报为 scope 超限 |

Runtime 面板显示最近 reasonCode，并分别显示判断采用、动作发送、回读完成和转交恢复；详细 stage/limit/token/attempt 继续在 Langfuse 中查看。

## 推广门槛与下一轮采样

下一轮必须对同一可复位真实任务交替运行当前 Agent 与 JEV，并在有独立开关后补 B/C。每轮保留失败、超时和未知 usage，记录业务 oracle、JEV/主模型用途、重复 state bytes、provider tokens、planner/recovery/verify、派发、回读、总耗时和成功任务成本。

只有同时满足以下条件才进入推广：成功率相对 Agent 非劣；高副作用误操作为零；主模型调用下降至少30%；成功任务 P50 总耗时下降至少20%；P95 不恶化超过5%；D 的总耗时和成功任务成本均优于 C。当前证据没有满足最后一项，故不调整阈值，也不宣称已完成真实业务推广。
