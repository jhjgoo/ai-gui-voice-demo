# Design

## Context

动机和证据见 [proposal](proposal.md) 与[调查记录](../../../../docs/validation/2026-11-23-active-calendar-projection/REPORT.md)。当前实现的三个约束决定作用点：

1. `projectAgentPageObservation` 在可操作目标超过 100 时，按 `PageActionIndex.nearestScope` 分组；周行优先成为日期格的 scope。`inspect_scope` 替换当前选择，新 observation 后选择失效。
2. 共享 `nearestScope` 同时参与 `objectIdentity`。直接改共享 scope 优先级会影响执行归属、journal、JEV/Gate，不能用它修展示。
3. `PageElement` 有 `parentHandle/relation/control/optionFor/state`，没有焦点或完整弹层成员字段；`relationFor` 仅保留一种关系，`labelled-by` 不能当作 DOM 包含关系。SDK 已能读取 composed DOM、活动 surface、布局和可见性，但这些事实未完整传给服务端。不能假设原协议已有 `focused` 或 `aria-controls` 列表。

W3C APG 的日期弹窗示例将日期网格和月份导航放在同一交互中；grid 也用于普通数据表和布局，不能把 grid 等同日期。依据为 W3C APG `Date Picker Dialog Example`、`Grid Pattern`，2026-11-23 核对；这些是设计参考，不是本工程实测。

## Goals / Non-Goals

**Goals**

- 大表单中，一个符合预算的活动单月或双月区域在首次决策输入就包含全部当前可观察日期、导航及必要上下文；无需逐周展开。
- 同一机制适用于普通复合选择区域，不要求网站、日期语言、库 class 或 `optionFor` 存在。
- 保持字段归属未知、真实能力和新旧观察边界；展示完整性与业务正确性分别验收。

**Non-Goals**

- 不在服务端或 SDK 写日期识别正则、日历月份推算器、业务字段白名单。
- 不改变用户页面布局，不把隐藏、虚拟化、跨域、closed shadow 或操作系统弹窗当成已观察内容。
- 不用重试、延长等待或解析模型 reason 掩盖错误选择；不承诺仅修投影就消除所有误选。

## Decisions

### D1：通用区域事实，展示分组与执行身份分离

选用“通用交互区域 → 普通 Agent 有界完整展示”。不是新增 Calendar Adapter。数据流：

```text
当前 DOM → DomObservation 区域事实 → PageRuntime 当前句柄
        → PageObservation → Agent 投影区域目录/完整区域
        → 原 ReAct 决策 → 原动作校验/SDK 执行 → 新观察和独立读回
```

`PageObservation` 增加可选 `interactionRegions`。每条区域记录包含 observation 内的 `id`、`members`、只读 `context`、`evidence`，以及可选的 `root` 和唯一 `owner`：

| 字段 | 来源与用途 | 缺失或冲突 |
|---|---|---|
| id / root / members | id 只标识当前展示区域；members 只引用原 elements 中的当前 ElementHandle，根已存在于 elements 时才附 root | 引用不在本次 observation、跨 document 或成员环路时该描述无效，不增加可执行目标 |
| context | 边界内当前可见的静态文本/标题/表头、禁用节点的 role/name/value/state；无 handle、无 actions | 只作只读上下文；未知信息不补造，必要上下文超预算时区域不得标完整 |
| evidence.boundary | `semantic`、`popover` 或 `positioned`，来自通用角色、原生 popover 状态或布局边界 | 没有边界证据只提供旧结构 scope，不声称完整弹层 |
| evidence.focusWithin | 当前深层 activeElement 位于区域内的布尔事实，含开放 shadow/同源 frame 的可读焦点 | 不可读记缺失，不能以最近点击等同当前焦点 |
| evidence.expandedOwner | 当前 `aria-expanded=true` 的控件通过唯一 controls/owns 指向区域 | 同名、邻接、最高 z-index、刚点击过均不能补成 owner |
| evidence.popoverOpen | 当前原生 `:popover-open` 状态 | 缺失不推断已关闭或不可达 |
| owner | 唯一显式 controls/owns 关系的当前控件句柄 | 多 owner 或不完整关系时省略；区域仍可展示，不能据此写入任何字段 |

这些是拟新增字段，不冒充现有协议。DOM 层先使用本次节点索引，PageRuntime 将已有成员引用转换为当前句柄。成员引用去重；原 elements 中没有的根、标题或禁用单元格只补进区域 context，**不向原 elements 数组插节点，也不授予动作能力**。context 采集边界内不被既有动作成员文字覆盖的可见静态文本，以及必要结构和状态，按 DOM 来源去重；不按日期文案过滤。复用单次 composed 遍历，不为每个日期格重新全页扫描。

区域生成规则不判断“是不是日期”：

1. 从当前可观察的复合结构根（grid/listbox/menu/tree）、含已有可执行子节点的原生 table，以及可交互 popover/dialog 建立候选。原生 table 的依据是当前 DOM 表格结构与既有动作能力，不要求 role=grid，不把 table 判为日历，不新增任何动作节点。已安装组件的[浏览器红例](../../../../docs/validation/2026-11-23-active-calendar-projection/implementation/e2e-agent-region-red-02.log)证明 42 个 TD 已可点击，但无角色的 table 没有进入旧区域候选；仅扩大通用结构来源，仍沿相同独立边界与预算。
2. 网格位于弹层内时，选择包含该网格的最近独立弹层边界，将同边界内的网格、导航、输入、静态标题和确认入口归为一个区域。原生 popover/dialog 优先；无语义 Portal 可用最近 absolute/fixed 祖先作边界，但不得跨 body/html、另一独立 surface、document 或已有表单根。
3. 同一边界中的双网格合并；嵌套 popover 作为独立区域，不能沿 labelled-by 合并。没有弹层边界的内联 grid 保留自身为区域，不猜相邻按钮属于它。
4. `positioned` 只证明局部边界，不证明活动、字段归属、风险或可执行性。普通浮动表格也可形成区域，是否展开仍过 D2 的总预算。

仅向普通 Agent 投影传区域描述。`PageActionIndex` 继续只消费原 elements，target aliases、nearestScope、objectIdentity、Gate/JEV 输入保持原语义。区域 context 不进入共享索引，以同一 DOM 开关前后的索引结果相等作为回归；无需为展示新加执行节点或更改共享结构关系。

**备选**：只给 scope roles 增加 grid，最近 row 仍获选；累积 inspect_scope 不能解决新观察；整页直传放弃预算；站点选择器不能推广。均不作为主方案。

### D2：按完整区域分配展示预算，不按日期排序或切片

`model-projection.ts` 内增加普通 Agent 专属的区域目录；复用完整 action index 的 eID，不另建可执行别名。区域使用 observation 内有效的 `r1…` 展示 ID，与原 `s1…` scope 分开；现有 `inspect_scope.scopeIds` 可引用当前广告的两类 ID，Agent 校验和展开逻辑同步消费同一目录。

选择顺序：

1. 本次 `inspect_scope` 明确选择的区域。
2. 有当前 focusWithin、expandedOwner 或 popoverOpen 证据的区域；多区域均有证据时都作为候选，不以 DOM 顺序选“正确字段”。
3. 没有活动证据，但只有一个可观察的紧凑复合区域时可作为唯一候选完整展示，标记 `visible-only`，owner 仍未知。

自动区域预算初值为**累计 100 个可执行目标和 32 KiB UTF-8 区域序列化内容**，包括静态上下文、禁用状态和关联控件；两项均须满足。100 复用现有紧凑门槛，支持两组常见的 42 格及少量操作；32 KiB 是本 change 提出的容量护栏，不是实测最优值、token 数或 provider 上限。验收前冻结这两个值，不能为过例临时提高。

预算约束的是**新增区域展示总量**，不是现有整段 prompt 的全局硬上限。背景沿既有投影处理，不因纳入一个区域而展开整张表；不删除现有可达无 scope 目标。记录背景 bytes、区域 bytes、最终 page bytes，最终页面不得大于同观察的完整投影（含同等区域上下文）的 bytes；否则走既有完整回退，并记录原因。现有平坦大页可能直接完整输出，不能把它报为满足全局 32 KiB。

同一优先级的多个区域合计超预算时不任意挑前几个，也不显示半个区域；保留各区域目录并标记 `deferred: budget`，让模型明确 inspect。目录有 role/name、已知 owner、成员数、当前子结构目录和省略原因，不计算不存在的日期范围。用户明确 inspect 时可完整展开一个区域，仍受上述单区域预算；单区域超限则退到原子结构子 scope 检查，标记 `completeness: partial`，**不承诺一轮完整可见**。无法再细分且上下文放不下，沿既有长度错误/人工协作退出，不循环宣称已完整。

完整区域中的动作仍在 `elements`；只读标题、禁用日期、结构及 owner 事实置于区域 context，不为它们创建执行 eID。保留月份/年份/单元格已有名称及值，不补推不存在的信息；上下文含长文本超限时将整个区域判超限，不能截掉日期消歧所需文字后仍标 complete。当前 160 字符名称截断造成语义损失时用同一预算内的区域 context 保留原文。

### D3：新观察重算，不能缓存一份展开的日历

区域成员、owner、活动证据、rID、sID、eID 全部基于当前 observation 生成。原 `selectedScopeIds` 的 observationId/pageRevision 校验继续有效。开始日期点击后，重新从新观察选择完整区域，所以结束日期仍可见；不是让旧选中 scope 跨观察存活。

区域关闭即移除，重开/切月/用户接管后的旧引用不得派发。相同 instanceId 只用于诊断关联，不充当可执行句柄。投影后目标校验仍只允许当前已展示 eID，隐藏目标 repair 规则不放宽。

### D4：日期选对由完整任务验证，不由 SDK 代替模型判断

此次不修改日期目标推理算法，不用 23/25、字段文案或模型 reason 编分支。当前日期、跨月同号、disabled 状态与正确对象读回都进入验证。SDK 执行模型指向的错误日期即使返回 succeeded，独立 oracle 仍失败；模型纠正后也须记录首次误选及返工。

若候选全部可见后真实模型仍选错，本 change 的“原案例优化已验收”任务保持开放；先从失败输入分析再在本 change 更新合同，不能靠投影单测关闭。

### D5：验证从缺陷入口向完整任务递进

| 组 | 场景与独立 oracle | TCON |
|---|---|---|
| C1 | >100 背景目标、六周日历：DOM 枚举全部当前日期/导航，SDK→投影成员集逐项相等；旧投影省略目标，新投影首次输入即完整 | DOM-01、PROMPT-01 |
| C2 | 开始→结束、切月、关闭重开、接管：新观察目标集匹配当前 DOM，旧引用零派发 | ACT-01、PROMPT-01 |
| C3 | 原生 dialog+语义 grid、无 modal 的 Portal 双面板、内联 grid 三种独立 DOM；随机更换域名/class/语言/字段名后集合关系不变 | DOM-01 |
| C4 | 今天≠目标、跨月同号、禁用日、两个同名 owner、同时多个区域；读正确字段与应用状态，不能从执行回执导出 expected | DOM-01、ACT-01 |
| C5 | 100/101 目标、32 KiB 等于/超过一字节、长标签、巨型业务 grid、关系环/缺失/多 owner、未知边界；完整性声明诚实，无静默切片 | PROJ-01、DOM-01 |
| C6 | 缺少新字段的旧观察、普通输入/列表、baseline/candidate、完整回退及 Gate 开关、JEV/scripted；原模式输入和执行身份无意外变化 | PROMPT-01、PROJ-01、ACT-01 |
| C7 | 冻结脱敏失败输入做真实模型旧/新对照，再自然请求经正式 Runtime 完成受控任务及原业务任务 | PROMPT-01、PROJ-01、ACT-01 |

浏览器回归必须经过真实 DomObservation→PageRuntime→服务端投影→Agent 决策→SDK→新观察；确定性替身仅放在模型边界并检查收到的候选，不用测试直接调用点击或伪造理想 observation 替代整链。C3 至少一组用仓库已安装组件，另一组独立语义 DOM；三组不能只是同一个夹具换标签。

真实模型对照冻结 provider/model/thinking、Prompt、schema、任务、起始状态与源码/SDK hash，交错执行每个条件至少 5 次，纳入全部失败/超时/跳过。统计 inspect_scope、首次误选、纠正次数、完整正确率、完整任务耗时和实际 tokens；查找减少必须来自未省略目标，不能来自跳过日期步骤。Langfuse 与本地按调用身份双轨对账；原业务终点与只填日期的受控终点分别统计。

不降低 `agent-long-task-efficiency` / TCO 的 15% tokens、10% 正确任务中位耗时及无正确性退化门槛。该综合性能门槛未达到时不宣称性能采纳通过，也不启用原长历史 candidate；本机制可单列正确性证据，默认推广仍需完成 C7。

## Risks / Trade-offs

- [现有 trace 只有模型投影，不能证明完整原始 DOM 边界] → C1 首先保留脱敏失败投影，并在真实 SDK 夹具采集完整观察；原业务复验仍必需。不得从投影倒造并声称恢复了原始 DOM。
- [通用浮层边界可能包含额外成员] → 最邻近独立边界、显式证据、累计预算；无 owner 不推断归属。误包含也用集合 oracle 检查。
- [大表格或多个活动面板带来输入膨胀] → 按区域原子纳入、累计预算、明确降级；不以 grid 角色判日期。
- [单 parent 关系不能同时表达包含与 labelled-by] → 区域成员来自 SDK 当前 composed DOM 事实，服务端不沿所有 relation 无差别遍历。
- [旧服务端严格 schema 拒绝新观察字段] → 服务端先升级，再加载新版 IIFE；不宣称新 SDK 向旧服务器兼容，回滚按 D6 配套进行。
- [全可见仍误选] → 保留模型错误与字段读回反例；这不是投影机制可单独保证的正确性。

## Migration Plan

### D6：独立启用、逐层验收、配套撤回

1. 先冻结 C1 红例和原 trace 脱敏输入，再实现可选区域事实与单独投影开关。拟用 `AGENT_ACTIVE_REGION_PROJECTION=enabled`，默认/未知值关闭，与 `AGENT_CONTEXT_PROJECTION_VARIANT` 正交；只供研发对照及受控启用。
2. 服务端先接受旧/新观察；新版 SDK 随后提供区域事实。正式开关关闭时普通 Agent 保留原投影，JEV/Gate/scripted 不消费新描述。区域 context 不进入共享索引，仍须通过 C6 身份回归。
3. 定向机制、浏览器整链、完整确定性门禁通过后才进入获授权的真实模型/业务验证；证据写同一验证目录，绑定每轮版本。
4. C7 未通过保持默认关闭和任务开放；不因结构校验通过重启日常服务。获授权启用时核对实际服务与 IIFE 身份，再从日常入口冒烟。
5. 回退先关闭区域投影，保留旧服务端兼容解析；若回滚服务端版本，先停发新 SDK 字段或同步回滚 IIFE，防止 schema 不兼容。保留全部失败证据，不回滚用户页面数据。

## Open Questions

- 真实页面是否存在 Portal 导航位于最近独立边界之外、或日期语义仅在未观察标题中的变体：需要 C1/C7 采样；不据此新增站点规则或预先认定已覆盖。
- 原生系统日期/时间面板与时分秒组件不在现有 trace 证据中；本 change 不声称覆盖，后续有独立失败证据再定范围。
