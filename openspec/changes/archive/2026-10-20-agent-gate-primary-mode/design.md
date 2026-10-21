# Design

## Current architecture

本变更不移动现有执行边界。当前产品已具备目标链路：

```text
Agent ReAct
→ AgentCore.request(page.execute.request)
→ JevActionGate（gateEnabled=true）
→ ClientToolGateway / Runtime transport
→ RuntimeClient
→ PageRuntime.dispatch()
→ 真实页面执行与读回
→ Agent 继续观察和恢复
```

Gate 入口位于 `src/server/agent.ts::gateExecution()`；所有单动作执行先经过该边界。Gate 开启时 batch 只执行第一个动作，其余必须基于新观察重新提议。浏览器 SDK 不感知 JEV、不持有模型密钥、不读取用户目标。

## Decisions

### Execution budget update — 2026-10-17

按用户要求，现有共用默认 `MAX_AGENT_STEPS` 从 40 提高至 100。模型决策循环与页面工具请求仍分别使用该上限，显式 `maxSteps` 覆盖保持有效；本次不拆分预算、不改变耗尽后的处理或 Gate 阈值。该常量也用于实验 JEV 循环与近期事务窗口，随现有共用机制同步提高。

### 1. Product recommendation

`agent` 是通用填单主路径。`jev` 保留为实验路径，用于复现历史研究和模型对照，不再作为日常推荐路径或后续默认优化方向。

UI 可以保留三种模式，但文案和默认推荐不得宣称 JEV 自治更快或更稳定。Agent+Gate 是当前需要真实验证的组合。

### 2. Gate is the only immediate JEV product role

Gate 只判断一个已生成的完整动作：

- 是否重复或已满足；
- 是否存在外部影响、不可逆效果或需要用户授权；
- 证据不足或服务不可用时是否交人决策。

每个 JEV 请求只包含一个判断方向。首次提出的动作只问风险；同一逻辑动作疑似重复时先问重复，若仍需要执行再单独问风险。机械可判定的已满足状态（例如目标当前值等于 input/select 的拟写入值）不调用 JEV，直接返回已满足。Gate 输入必须包含目标标签、当前值、拟写入值和目标附近的关联证据；不得把整页无差别压缩成唯一证据，也不得把临时句柄当作语义。

风险政策由 AgentCore 的 Gate 请求携带，版本化且有界：`authorization_needed` 覆盖持久对象创建/修改/删除、最终提交/审批、付款、对外发送/通知、权限或凭据变更、批量变更、难以恢复的破坏；`ordinary` 覆盖未提交表单内填值/选择、打开菜单/下拉/临时弹窗、滚动/聚焦等可逆局部操作。政策是给 JEV 的分类边界，不在 SDK 或页面执行器中做关键词分支；SDK 只保留宿主/适配器显式 `requiresUserAuthorization` 技术事实和原生控件事实，不能降低该强制授权，也不能自行扩展业务风险清单。若政策与观察冲突或必要证据缺失，按现有 uncertain 规则刷新一次，仍不确定时交用户一次授权。

已满足的值动作返回既有工具结果 `succeeded + dispatch=not-sent + effect=satisfied`，Agent 据此继续观察剩余工作。UI 不应把该结果说成“动作已派发”或计为本轮新完成的页面操作；这与已经发出动作但结果未知的恢复路径分别处理。

首屏输入容量：`src/server/jev-action-gate.ts::currentGateEvidence` 先取目标、同父级邻居及显式宿主授权元素，再按页面顺序补充有界全局线索；每项文本和总证据长度都有上限。完整 action.value、goal、目标当前值与派发/读回不因文本裁剪而改变，以免错判重复或风险。若这些必需材料本身超过安全预算，Gate 在本地返回输入容量错误，保持一次授权出口，不能伪装成服务掉线或绕过 Gate。provider 413/422 `PROVIDER_INPUT_TOO_LARGE` 同样显示为输入问题且不重试；网络/5xx 才是服务不可用。此边界不改阈值、不引入业务词和 SDK 规则。冻结首屏超长文本、正常邻例、风险反例与超长必需值的红绿验证后，才进入完整任务对照。

Typesafe 原生 JEV 的服务端 HTTP 请求在 `HTTPS_PROXY` 已配置时显式绑定代理 dispatcher。代理 URL 来自服务端环境，不能进入 SDK、浏览器配置或模型输入；同一 client 的 Gate、PLAN、Dispatch 请求统一经过该传输层。Bocha/阿里沿原有传输路径；不在 451 时切换 provider、绕过 Gate 或改阈值。缺少代理时保留直连，已配置代理不可用时按已有 provider 失败路径处理。以不带凭据的直连/代理对照和真实 native JEV 最小请求核对出口与响应。

Gate 不做：

- 用户意图理解；
- PLAN 或任务拆分；
- 内容生成；
- 控件选择；
- 页面探索；
- 完整任务完成判定。

### 3. Agent remains unchanged

普通 Agent 继续使用原 ReAct 控制流和提示词。Agent 不显式调用 Gate；Gate 拦截或授权结果作为页面工具结果交回 Agent。这样可以对比 Gate 对同一 Agent 策略的影响，避免为了 Gate 改写 Agent。

### 4. SDK stays mechanical

不得把 JEV 调用移入 `PageRuntime`、`RuntimeClient` 或浏览器 SDK。SDK 继续只做观察、句柄校验、机械执行、效果读回和宿主授权能力声明。这样保持密钥安全、可测试性、Provider 故障隔离和跨模式一致性。

### 5. Agent and Gate share one action lifecycle protocol

Agent、Gate、宿主授权恢复不得各自拼装“上一次动作”状态。AgentCore 维护一份同源的动作生命周期事实，普通 Agent 路径和 Gate 授权旁路都通过同一记录/恢复逻辑：

1. **规范动作签名（`ActionSignature`）**：在 AgentCore 按当前 document、动作类型、动作值/参数和语义目标身份生成；不得包含 observation/page revision 或临时 handle。目标语义身份必须来自当前观察中的目标/owner 关系；不能唯一确定目标时不得复用旧授权或旧派发记录。相同语义但新页面/新 document 不自动视为相同授权。
2. **派发记录（`ActionDispatchRecord`）**：以动作签名关联真实 Runtime requestId、实际 `dispatch`（`sent` / `not-sent` / `unknown`）、动作结果与读回引用。只在 SDK 实际回执后写入；派发未知时保留 `unknown`，不能推测为未执行。读回引用记录实际 observation 的 document、observationId、pageRevision；没有 observation 时为空。Gate 只收到签名相同的最近记录，不能把另一动作的回执与签名交叉拼接。
3. **恢复问题（`RecoveryQuestion`）**：用户问题统一有 `questionId`、用途（`input` / `action_authorization`）、待恢复任务身份和可选动作签名。授权问题还绑定 document、提出授权时的页面证据指纹和单次动作范围。仅当前活动问题的匹配回答可恢复；过期、拒绝、取消、目标重绑定歧义或 document/证据不匹配不得派发。成功恢复后授权只消费一次。
4. **独立读回（`ActionReadback`）**：SDK 返回的 observation 是动作后的页面事实，不是完整任务成功。AgentCore 把它注册为新观察并检查拟定动作的效果；缺 observation 或结果 `unknown` 时先重新观察，读回仅确认局部效果。保存/提交等业务终点仍需对照正确对象的持久状态或独立 benchmark oracle，不能用点击成功、`dispatch=sent` 或工具自报完成替代。

动作签名、派发记录、恢复问题、读回结果必须在 Agent 普通执行、Gate-only 授权恢复、SDK 显式授权恢复及 JEV 历史回归入口中使用相同定义。SDK 仍只产生机械执行结果和观察，不持有该协议的业务判断；Gate 不得把记录解释成整个任务完成。此合同不改变 Agent prompt、JEV 阈值、风险分类、重试次数或用户授权策略。

### 5. Historical JEV changes remain evidence

以下 active change 保留，不关闭、不改写历史任务：

- `jev-recovery-acceptance`
- `jev-decision-input-experiments`
- `jev-object-progress-evidence`

它们继续记录 JEV 自治填单的未完成问题和历史证据。后续除非有新的用户决策，不再为这些 change 追加新的自治填单优化任务。

## Validation design

### Required comparison

同一任务集、同一页面、同一 Agent 模型和配置，分别运行：

1. `mode=agent, gateEnabled=false`
2. `mode=agent, gateEnabled=true`

Gate-on 使用用户指定的原生 JEV provider；若临时不可用，须记录 provider 故障，不得换成 Bocha/Aliyun 后混算结论。

### Metrics

| 指标 | 判定 |
| --- | --- |
| 完整任务正确率 | 独立页面 oracle 判定最终对象、值、保存状态和用户终点 |
| 首次通过率 | 不靠重试或人工接管 |
| 总耗时 | 从 run start 到任务完成；含 Gate 延迟和授权等待 |
| 主模型调用 | Agent 决策调用次数与 token |
| JEV 调用 | Gate 调用次数、token、耗时 |
| Gate 拦截质量 | 正确拦截、误拦截、漏拦截分别标注 |
| 授权质量 | 必要授权、过度授权、拒绝后是否恢复 |
| 失败保留 | 所有尝试、超时、取消和补验单独记录 |

本轮验收前的已知缺陷来自 2026-10-14 用户真实运行：低置信刷新后反复请求授权。修复必须用同一失败形态验证：首次动作不再因重复题不确定而授权；疑似重复动作先得到重复结论，仍需要时才得到风险结论；当前值已等于拟写入值的 input/select 不调用 JEV 并返回已满足。

### Stop rule

若 Gate-on 相比 Gate-off：

- 完整任务正确率没有改善，或
- 总耗时/成本不可接受，或
- 误拦或过度授权导致任务无法通畅完成；

则停止把 Gate 作为默认推荐，仅保留显式开关，并把后续 JEV 投入限制为 `rank_candidates` / `verify_observation` 的独立小实验。

## Rollback

若真实验证失败，关闭 `gateEnabled` 即回到普通 Agent；不需要回滚 SDK 或 Agent 提示词。历史 JEV 模式和证据仍可访问。

### 2026-10-19 授权链与当前预算对照补验

先核对 10/17 提高上限后的真实 session，使用 Langfuse 与本地同一 session 的调用时间、输入输出和执行结果；没有超过 40 轮或没有启用 Gate 的会话，不能证明长任务或 Gate 验收通过。

授权链验收必须从等待授权进入 `resumeRuntimeTask`，完成新观察、动作重绑定、单次派发，再实际提出同语义动作并检查重复题/实际派发次数；不能只断言签名字段存在。覆盖 Gate-only 与宿主显式授权两个恢复入口，保留拒绝、过期、页面变化、服务失败不自动放行的反例。成功派发记录签名和真实结果，不将未发送当成功派发。只修复经行为反例证实的共同原因。

受控完整任务对照使用日常默认预算 100（去掉脚本旧 `maxSteps:35` 覆盖），原生 `jev-1.13.0` 经现有代理、DeepSeek-v4-flash、thinking=false、固定 seed，每种模式各一次完整固定集，全部尝试保留。先跑授权边界定向试验再冻结正式完整对照。正常五字段及顺序变体、菜单弹框及非按钮变体、中途修改及顺序变体、宿主授权、缺值补充共八项；额外授权等待按实际报告，不自动无限确认。预置回答只作用于受控页面的明确授权问题，不能推广到真实业务页面。授权等待、模型失败、DOM oracle 不符分别统计。

每轮记录源码哈希、预算、实际命令、所有失败、独立 DOM oracle、调用数量及完整耗时；打开 Langfuse 上报并核对远端实际 input/output。历史 35 次预算结果不与本轮混算。受控 fixture 结论不能关闭真实 Maycur 配对验收；费用未知时保持未知，不以 token 估算充当账单。

### 2026-10-19 恢复/读回与低置信修复

授权后恢复链按实际回执闭合：Gate-only 与宿主授权路径都记录 sent/readback；menu 与 mid-run 场景必须为持久保存/确认动作配置受控授权回答，报告区分“等待授权”与“执行失败”。授权后同一语义提议携带前次 `dispatch=sent/effect` 证据，重复题依据新页面事实判断；若 provider 返回 HTTP 200 但响应契约不合法，传输层执行一次有界重发，仍失败按 provider malformed 处理，不伪装服务不可用。低置信兜底不改变 .65/.65/.15 阈值，也不能把授权确认变成跨动作通行证。预置回答只匹配 `question.purpose`；授权题 purpose 是 `action_authorization`，业务输入是 `input`，没有配置时保持等待并计入输入缺口。SDK 只执行和读回，不改变授权事实。

### 2026-10-19 用户回答恢复入口补强

恢复入口覆盖两种宿主行为：模型显式调用 `ask_user`，以及模型直接调用
`finish_task(waiting_user)`。后者仍代表需要用户提供信息，AgentCore 必须把原等待说明
转换为 `purpose=input`、允许自由输入的运行时问题，并保留当前任务、页面观察和未完成
进度，随后由 `resumeRuntimeTask` 接收同一 `questionId` 的回答。测试夹具只按问题用途
匹配预置答案；对于历史模型未输出 `purpose` 的授权题，夹具可依据成对的确认/拒绝选项
做兼容匹配，但不改变产品运行时的授权语义。授权恢复后的派发必须写入真实
`dispatch=sent` 和读回结果，下一次同语义提议才进入重复判断。

### 2026-10-20 Agent/Gate 共享动作生命周期协议

本轮把 JEV 历史错题（授权刷新后重复确认、派发签名与回执分散、用户回答未进入恢复、unknown 被当成可重试、点击/保存被当成完成）提升为 Agent 与 Gate 共用的协议及回归。覆盖至少包括：普通 Agent Gate-off 动作、Agent Gate-on 动作、Gate-only 授权、SDK 显式授权、拒绝/过期/错误 questionId、页面刷新重绑定、丢失回执/`unknown`、保存前成功但持久结果不存在的反例。完整开关对照使用相同固定任务和独立 oracle；自动回归通过不关闭真实 Maycur 持久化验收。

### 2026-10-20 Gate 恢复与授权闭环修复

Gate 的一次性授权 SHALL 绑定 `canonicalActionSignature`，不得绑定序列化后的瞬态
handle。低置信度刷新后必须用刷新后的 observation 重新计算目标身份和签名；否则同一
动作在新 handle 上会被当作不同动作，授权恢复会再次进入 Gate。授权恢复写入
`gateApproval` 后，下一次同签名动作在同一 document/刷新后的 page revision 直接消费
一次授权，再回到正常读回与 Agent 推理。动作类型、值、语义目标或 document 改变时，
该授权不适用。该修复不改变置信度阈值、风险政策或普通 Agent prompt。

### 2026-10-20 Gate 风险题可判定性修正

历史 JEV Dispatch 的核心错误在 Gate 风险题中复发：题目要求判断动作副作用，但输入主要提供按钮文案、局部 DOM、完整用户目标和授权状态；`ordinary / authorization_needed` 又混合了“动作效果分类”和“是否询问用户”两个决策方向。JEV 只能猜“保存”“创建一次”是否持久化，刷新后核心证据不变时重复同一问题，低置信被误当成风控质量不足。

后续实现必须先修正问题合同，不调阈值、不换 provider、不改普通 Agent prompt：

1. **风险题只分类当前动作的即时效果。** 选项改为 `reversible_local_effect`、`persistent_or_external_effect`、`insufficient_effect_evidence`。JEV 不输出“是否询问用户”；控制器根据效果分类、宿主强制授权和一次性授权记录决定派发、补证或询问。
2. **授权状态独立。** 用户已批准、已拒绝、宿主 `requiresUserAuthorization` 均不进入风险分类依据。批准只消费一次并作用于同一 canonical action；风险分类保持稳定。
3. **输入按可判定性组织。** 完整 action、目标当前值/拟写入值、局部 owner/dialog/表单证据、可信动作效果元数据（仅当宿主或验证过的运行时事实存在）是风险判断材料。完整业务目标只作为 trace 背景或局部目标，不作为按钮副作用证据。缺 `action effect` 事实时必须显式 `insufficient_effect_evidence`。
4. **重试必须有证据增量。** 记录决策相关 evidence fingerprint；只有 pageRevision、observationId、元素顺序或无关页面变化不得重复同一风险请求。补证失败或仍缺证据时进入一次性人工决策，不再第二次调用同题。
5. **先冻结可判定性验证。** 用 r2 的“保存”“创建一次”“执行受控动作”低置信样本和历史参数复合题反例做红绿对照，再跑正常填值、明确持久化、用户已批准、无证据增量四类邻例。任何候选不得以 lowering threshold、错误放行率上升或无关 token 减少作为采用证据。
