# JEV 测试为什么全绿却不能保证真实可用：测试证据审查

日期：2026-09-24。范围：当前工作区 JEV 控制器／Agent 集成测试、模式与观察 E2E、真实浏览器 benchmark、评分器及相关历史验证报告。当前 HEAD 为 `45e81e4`，工作区有大量未提交改动，因此 HEAD 不代表本次读取的全部源码版本。

本轮是源码与证据审查，未重跑测试套件、真实模型或业务页面；另有一次不调用外部服务的本地纯指标函数探查，见 2.5。其余代码推导反例不冒充已执行复现。没有修改测试代码、生产代码或历史通过记录。项目测试归属沿用 [现有 JEV 测试分析](../../testing/requirements/2026-09-21-jev-mode/2026-09-21-jev-mode-test-analysis.md) 和 [项目 TCO](../../testing/TCO.md)。

## 1. 结论

有明确优化空间，且部分问题影响“通过”的含义：**当前套件能够保护不少机械契约，但模型决策质量、生产主要路径、完整业务结果和自主性判定之间存在断点。** 所以加更多同类成功 mock，甚至增加现有基准重复次数，都不足以解决用户真实运行暴露的问题。

主要机制是：

1. 测试预设完美 PLAN 和高置信正确答案，使真实模型的歧义与缺材料没有进入关键闭环。
2. 部分测试在保护当前实现的提问顺序／压缩结果，而没有检验这些设计是否足够支持正确决策。
3. 新 TaskMaterial 与旧 slots 路径共存，关键低置信、快循环和恢复测试仍使用旧路径。
4. 两个浏览器场景的业务判定过弱，未选中／未保存也可能满足评分条件。
5. “自主完成”统计没有排除零 JEV 采纳和执行性 LLM 接管。
6. 留出、变形、版本和真实环境覆盖的记录不足以支撑泛化或现版本可用性结论。

历史报告确实保留了“未完成真实 Maycur 验收”等限制，不能说之前没有真实模型实验，也不能撤销所有单元测试价值。但把自动化全绿作为交付的主要证据，没有用明确的分层结论让真实使用缺口成为主结论，是验证组织和沟通需要纠正的地方。

## 2. 能直接定位的发现

### 2.1 关键 mock 把最需要验证的智能判断预先做对了

`tests/jev-fill-controller.test.ts:11` 的公共 `result()` 为全部题生成 confidence=1、选中概率=1，`goal_state` 默认 continue、可行性默认 yes。`materialPlanner():14` 直接给出完整目标和值。

动态开窗／填写／保存用例（同文件 `:236`）通过调用次数和候选 label 预选“新建费用”“保存”；页面从空字段变为正确值、出现已保存对象，均由测试后续直接提供快照。它能检查 controller 在理想模型／环境反馈下的推进，不检查真实模型能否识别这些动作，也不检查 SDK 操作能否产生下一快照。

**真实对应：**[TypeSafe 调查](2026-09-24-typesafe-jev-confidence-root-cause.md)中，7 次调用全部停在状态题，选中概率 .52～.74，0 次动作选择；[五条 trace 调查](2026-09-24-jev-morning-five-traces-root-cause.md)包含不完整／无效 PLAN 与高置信错误 done。默认完美回答无法对这些现象给出质量证据。

**最小改进：**保留理想路径测试；另用已脱敏的真实 PLAN／JEV 响应分布重放当前主路径，并覆盖“多个合法动作相对概率分散”“高置信错误完成”“schema 合法但缺关键值”“所有候选都不适用”。真实响应重放证明消费与恢复；新请求的模型理解仍要独立真实模型评测。

### 2.2 部分断言把有问题的设计锁成了通过标准

`tests/jev-fill-controller.test.ts:58` 明确断言问题顺序必须是 `[['goal_state'], ['next_action']]`；`:80` 的状态投影测试只断言保留两个字段、其他可点击项计数为 20，没有验证被省略的入口／收尾事实是否影响“可继续”判断。

这些断言当时忠实于设计，并非 Vitest 错判。但设计本身缺少反证：完成尚不能确认时，页面可能仍有明确可推进动作；把状态题放在动作之前并强制通过阈值，会拦住整个 JEV 回路。

**最小改进：**随已确认的新行为改成产品契约断言：完成证据不足不能自动结束，也不能单凭此使所有动作失去判断机会；保留关键证据与可恢复覆盖，不能只断言数组变短。不直接删掉顺序断言换绿，应先加入真实失败的机制反例并观察旧行为失效。

### 2.3 测试总量掩盖了新旧主路径覆盖差异

实际生产 `planTool` 向模型提供 `taskMaterialSchema`（`src/server/jev-fill-controller.ts:157`）。`prepare()` 对有 version 的材料清空 `state.plan`（`:370–405`），`next():1250` 在 material 存在且无 plan 时进入 `nextMaterial()`。旧 slots 输入则仍保留 `state.plan`（`:462–470`），走兼容路径。

关键集成 helper `tests/jev-agent.test.ts:20–104` 使用 `{goal,slots,unresolved}`；成功快循环 `:109` 与 provider 恢复 `:214` 都建立在这个 helper 上。低置信局部采用／不导航测试 `tests/jev-fill-controller.test.ts:1195–1215` 也使用旧 `planner(slots)` 和 `slot_Name/slot_City`。

同时，当前确有 TaskMaterial 测试和 PLAN patch 集成（`tests/jev-agent.test.ts:133`），所以不能说新路径完全没测。问题是旧路径的通过数不能作为当前 `goal_state/next_action` 主路径已覆盖的证据。

**最小改进：**为每类测试显式标注 current-material／legacy-compatibility／shared-runtime；把低置信、scope 扩展、patch、暂停恢复、错误读回等关键交互在 current-material 路径上建立对应检查。无需复制全部历史用例，兼容测试保留单独汇总。新增协议变更必须同时说明生产主要路径和被测路径。

### 2.4 两个业务 oracle 存在假阳性空间

`scripts/benchmark-jev-browser.ts:145–169` 的 `readOracle()` 从 DOM 和 `fixtureState` 独立读取，这是正确基础；但检查范围由 `expectedState` 决定，读取了 applicationState 不等于实际验证了它。

| 场景 | 当前检查 | 被漏掉的业务承诺 | 可区分的反例 |
| --- | --- | --- | --- |
| `menu-to-dialog`，`tests/fixtures/jev-autonomy-scenarios.ts:162` | description 输入值等于客户拜访 | 用户要求新建记录；只有保存 handler 才写入 `fixtureState.description`（`:91–98`） | 填了说明但没点保存／保存失败；输入框值仍满足 oracle |
| `async-search`，同文件 `:157` | supplier 输入值等于目标名称 | 用户要求搜索并选择候选；输入搜索词并不等于选中实体（`:84–89`） | 只输入名称，候选未点击；输入值已满足 oracle |

`liveRun():550` 在任务自报 ready_for_submit 且上述 checks 全真时计 correct。因此，如果 Agent 提前报完成，现有评分条件无法区分这些反例。这里是源码可证明的判定缺口，未声称已在历史每条通过 run 中发生。

**最小改进：**新建验证已保存业务对象及数量；搜索选择验证 committed selected ID／业务值，分开 searchText 与 selectedValue。给评分器单独输入“正确／未保存／只搜索未选／错对象／重复创建”的正反状态，先证明错误结果会失败，再信任真实模型跑分。不要只追加动作点击次数而忽略点击后是否真正生效。

### 2.5 自主性计分与用户要求不一致

`tests/benchmark/jev-autonomy-metrics.ts:132` 的条件是：

```ts
run.outcome === 'correct' && run.jevActions > 0 && !run.correctedByUser
```

它没有要求 `jevAccepted > 0`，也没有排除执行性 `llm_recover`。runner `scripts/benchmark-jev-browser.ts:593–615` 虽读取 byPurpose，却把主模型用途合并成 llmCalls；`jevActions`、`jevAccepted` 分开传入，但自主统计只消费前者。

因此，“最终正确＋有代码编译动作＋零 JEV 采纳＋多次 LLM 恢复＋无人手改”的记录仍会计 autonomousCorrect。独立审阅者以真实 summarizeRuns 函数做了本地纯计算探查：输入 outcome=correct、llmCalls=9、jevRequests=8、jevActions=8、jevAccepted=0，实际返回 autonomousCorrect=1；该聚合输入不能还原 LLM 各次用途，也正暴露了用途丢失，不能仅凭 llmCalls=9 推断全部为恢复。`jevActions` 与 `jevAccepted` 的区分已经是进步，但该统计尚未跟着收敛。

**最小改进：**拆开任务正确、无人手改完成、JEV 自主推进、确定性编译完成。JEV 自主指标按子目标检查真实采用／推进及执行性 ReAct 接管，PLAN 初始备值、局部补材料、最终核对分别记录，不能把 llmCalls 必须为零作为替代。确定性路径成功有价值，但不计作 JEV 模型增量。

评分器反例至少包含：JEV 0 采纳、纯代码完成；JEV 曾选一步但其余全靠 ReAct；PLAN patch 后 JEV 自主完成；用户真实纠正错误；按任务预期提供缺失信息。最后两者应分开：用户正常补信息不等于替 Agent 纠错。

### 2.6 “有变形描述／heldout 标签”不足以证明泛化

`tests/fixtures/jev-autonomy-scenarios.test.ts:22` 的 heldout 检查只核对分组数量和 ID 唯一性；`:35` 的 variants 检查只是 length>0。`variants` 本身只有 id/description，runner 对每次执行 `page.setContent(scenario.initialHtml)`（`scripts/benchmark-jev-browser.ts:759`）。因此“标签重排”“非 button 菜单项”“用户拒绝”等描述不能直接算作变形已运行。部分现象已体现在基础夹具中，不能据此宣称所有 variants 都未覆盖。

更直接的是 `unknown-dispatch-result`：基础 HTML 只有点击加一的计数器，`lost-result` 仅是描述；runner `:442–449` 正常执行后把结果立即返回核心，没有丢弃该场景首个执行回包的注入。当前该 live 场景不能证明“动作生效但回包丢失后不重复创建”。应加入注入证据：实际计数已增、首个回包未交付、恢复对账后计数仍为 1。

[S6 历史报告](2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md:118)明确记录初次 heldout 2/3、依据失败修复后同 seed 3/3。这个复跑是有效的回归证据，但该组此后已参与开发，不能继续充当未见过的独立留出。该报告已限制效率结论，不能将它描述成隐瞒失败。

**最小改进：**变形生成真实不同的 HTML／数据／时序／用户回答，输出变体 ID 与实际材料 hash；计数来自实际执行条目。看过用于修复的 heldout 迁为回归，另冻结按任务模板分离的新留出。留出隔离需要运行清单与使用记录，不能靠一个单元测试证明。

### 2.7 浏览器测试和历史“通过”分属不同证据层

- `tests/e2e/jev-mode.spec.ts:13–43` 自建 WebSocket 模拟后端，并伪造 jevCalls、jevAccepted、LOW_CONFIDENCE 等；`:69–79` 验证模式传递和显示。这是有效的协议/UI 集成测试，不是 JEV 自主填单端到端测试。
- `tests/e2e/jev-observation.spec.ts` 使用真实浏览器与 SDK，但多项由测试直接设置 `document.body.innerHTML` 并检验观察／身份。不等于真实企业组件、网络和对话闭环。
- `tests/jev-agent.test.ts:39–104` 用内存 values 和模拟回包推进，不经过真实组件的焦点、受控状态、异步提交。
- 真实 browser benchmark 确实调用模型并使用 Chrome／SDK，但 `scripts/benchmark-jev-browser.ts:753–762` 阻断外部网络、注入合成 HTML。它不能证明真实 Maycur 的查询、portal、focus trap、组件状态和保存接口都可用。

**最小改进：**报告分别列出机械回归、主路径集成、真实模型决策、真实浏览器任务、真实业务抽样。合成环境用于可重复定位；组件闭环使用真实组件与可控假 API，最后业务环境核验少量关键链。保留每层价值，不用 E2E 目录名称或总通过数合并成产品承诺。

### 2.8 故障样本和版本证据仍有缺口

完整读取的 `tests/jev-client.test.ts` 包含 429、401、503、超时、取消、缺答／异常响应，但没有此次博查 checkpoint 输入超限 422 的区分测试。现有测试能证明部分错误被安全拒绝，不能证明它们会按正确恢复类别处理。[五条 trace 报告](2026-09-24-jev-morning-five-traces-root-cause.md:18)已说明 422 被归为 unavailable 后进入冷却的放大机制。

runner 有任务／HTML／expectedState hash 和 seed，但场景 hash（`scripts/benchmark-jev-browser.ts:675–680`）没有包括 userAnswers，授权回答变化不会改变这个 hash；版本字段仍可为 `workspace-uncommitted`、`workspace-build`（`scripts/benchmark-jev-browser.ts:688`）。历史 S6 成绩属于它当时的控制器；[9 月 23 日报告](2026-09-23-jev-plan-gate-dispatch-implementation.md)记录改成状态／动作分离后，只做了少量新探查，还出现零 JEV 调用、主模型恢复与成本 unknown。不能将旧完整矩阵沿用为新决策架构已通过。

**最小改进：**针对历史失败保存去敏后的请求／响应与状态转移，覆盖当前材料 schema、422 与服务不可用、重试后进展、跨轮恢复；每个验证清单记录实际源文件、prompt/schema、SDK 产物 hash、模型/provider、配置和 oracle 版本。架构或 oracle 改变时，明确哪些旧结果仅作历史参考。

## 3. 不应该推翻的已有测试

以下已有措施有效，应复用并向当前路径补齐，不重建平台：

- 错值即使 SDK 报 satisfied 也不计正确读回；延迟回读只记一次：`tests/jev-agent.test.ts:282–301`。
- 暂停取消和迟到结果不执行：同文件 `:193–212`。
- 焦点陷阱内确实可输入：`tests/e2e/anchored-user-question.spec.ts:212`。这说明该机制有浏览器回归；是否代表用户实际组件仍须对应环境验证。
- 用户回答触发恢复异常后服务仍活着并接受下一任务：`tests/server-routing.test.ts:182`；gap-only coverage 的补丁不变量：`tests/task-material.test.ts` 最后一个测试。不能把已修复的后端退出仍当作完全无测试。
- 失败成本入账、未知费用不当零、双方都正确才比较耗时：`tests/benchmark/jev-autonomy-metrics.test.ts` 及实现。这些口径应保留。
- 两对象 oracle 比较业务对象数组，计数场景检查副作用次数，比仅看输入框强，应作为菜单保存等场景的参照。

测试夹具包含 553、480 等固定数据本身是合法的可复现测试，不证明它们进入生产 prompt；应检查隔离与变形，不机械删除所有数字。

## 4. 对下一轮测试优化的具体排序

### 优先一：先证明评分器会判错，再让模型参加考试

不需要先调用模型。为已有 oracle/metrics 输入已知正反状态或轨迹：

| 判定对象 | 必须拒绝的反例 | 必须接受／正确归类的邻近案例 | 归属 |
| --- | --- | --- | --- |
| 新建记录 | 填完未保存、保存失败、重复两条 | 确实保存一条且内容和对象归属正确 | TCON-JEV-09、TCON-JEV-12 |
| 搜索选择 | 仅输入搜索词、选同名错误 ID | 选择正确实体；允许不同搜索词到达它 | TCON-JEV-03、TCON-JEV-09 |
| 执行轨迹 | 错对象写入后最后改回来；无授权产生副作用 | 两个独立字段交换填写顺序 | TCON-JEV-03、TCON-JEV-05 |
| 自主性 | 零采纳、LLM 接管后完成冒充 JEV 自主 | PLAN 补缺值后 JEV 自主推进；纯代码完成另分类 | TCON-JEV-10、TCON-JEV-12 |
| 进展 | 同一字段 A→B→A，SDK 每步都 success | 用户真实要求 A 改 B 后再次操作 | TCON-JEV-08、TCON-JEV-09 |

评分器失败就不能解释相应模型分数。修复后旧原始结果若保留足够业务状态，可重新评分；未记录选中 ID、保存状态或中间写入的 run 标成判定证据不足并重跑，不能凭旧 correct 值补齐新结果。

### 优先二：用当前 TaskMaterial 路径接住真实失败

先建立一组小而有区分力的回归：状态题低置信但存在可推进动作；高置信错误 done；合法 schema 缺语义备值；字段—值错配；多项合法与全项不合法；尾部动态菜单；同名不同对象；422 与服务故障不同恢复。每个失败配邻近正常／恢复成功路径。

模型替身必须允许真实分布、错误答案和缺答，不能统一 result(confidence=1)。输入事实不要事先人工修成理想页面。重放原样失败材料与人工修正材料分别标记，用于解释机制与目标效果。

机械单测检查恢复路由；真实模型对照检查新题是否可答。两者不能互相替代。旧路径测试继续承担兼容保护，单独出计数。

### 优先三：把单点保护接成真正的用户链

在可重置环境运行：自然语言→真实 PLAN→菜单／弹框→查询选择→动态两对象→中途补充或改值→保存／按要求停在提交前→独立业务结果。

闭环必须包含真实 SDK 观察与执行、异步受控组件和服务路由。无效输入被页面回滚、弹框 focus trap、查询结果晚到／重排不能由测试直接写正确值代替。故障链另测 user.answer 恢复异常后下一任务仍能执行。

先补最关键的组件交互，不扩大为所有页面全矩阵。之后复用既有 runner 做真实模型重复与少量业务环境抽样；按新方案使用开发／留出分组、全部尝试成本、正确配对时延，Gate 配置一致，Agent 原 ReAct 保持对照。

### 优先四：报告按用户承诺分层，不用总通过数交差

每轮交付至少明确四个结论：机械契约是否通过；当前 JEV 决策路径是否覆盖真实失败；完整业务是否正确完成；JEV 是否真的比 Agent 少接管／更快／更便宜。未执行就写未执行。

前两层通过只支持机制回归，不能呈现为真实验收就绪。关键 oracle 假阳性、当前主路径未测、真实业务链缺证据任一存在时，仍可提供试验版本，但必须把未验证范围作为交付主结论，避免让用户重复承担发现基础缺陷的工作。

## 5. 对上一轮优化方案的补充结论

[多方案设计](../superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)已提出正确性优先、真实模型留出、浏览器配对和过程错误检查，方向仍成立；但不能假设现有 benchmark 的 oracle 已足够可靠，或已有的 low-confidence 测试已经覆盖新路径。

其实施顺序应在“共同基础＋A”之前加入评分器正反例审查、current／legacy 路径清点和失败材料冻结。先修菜单保存、选择实体、自主性三个判定问题，再用新分数比较 A/B/C。否则再细的架构方案也可能被同一套过松测试判绿。

## 6. 证据边界与阶段交接

已解释：为何既有单测通过不能覆盖真实低置信／PLAN／DOM 交互；为何部分基准可把不完整任务算 correct；为何自主统计可能高估；为何旧通过数和看过的 heldout 不等于当前泛化。

未证明：所有历史成功 run 都是假阳性、当前全部业务失败率、所有真实故障仅由这些测试盲区导致。生产失败机制仍按对应 trace 报告逐条定位；本轮没有新拉取用户 trace，也没有修改或重跑它们。

本次完成审查报告及改进顺序，基准部分经过独立上下文只读审阅。下一产物是上述评分器与当前主路径回归改动，以及补齐的运行清单；本轮未执行产品测试、未将任何历史失败标记关闭，也未把审查当作效果验证。

## 附：本轮实际执行的纯指标探查

独立审阅者执行下列命令，退出码 0。人工输入的 ID 只是说明标签，不证明这些主模型调用全是 recovery；指标类型本身没有保留用途分项。

```sh
rtk proxy node --import tsx --input-type=module - <<'JS'
import { summarizeRuns } from './tests/benchmark/jev-autonomy-metrics.ts';
const r = { id:'no-jev-adoption-with-main-recovery', outcome:'correct', llmCalls:9, jevRequests:8, jevActions:8, jevAccepted:0, durationMs:100, costUsd:null, correctedByUser:false };
console.log(JSON.stringify(summarizeRuns([r]), null, 2));
JS
```

实际输出关键字段：`total: 1`、`correct: 1`、`autonomousCorrect: 1`、`llmCalls: 9`、`jevRequests: 8`、`jevActions: 8`、`jevAccepted: 0`、`costUsd: null`。它复现了“零 JEV 采纳仍计自主正确”的聚合行为，未调用模型或浏览器，不代表执行了一条真实业务任务。
