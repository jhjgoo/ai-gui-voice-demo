# Jev 的路由、批量判断与上下文过滤：三仓库源码研究

研究日期：2026-09-21。目标是提炼能让填单 Agent 减少昂贵模型调用、缩短执行闭环的机制。本报告研究 `jev-review`、`jev-codex-router`、`winnow`，不代表已经接入或验证本系统收益。

## 结论

这三个项目展示了三种不同的节省方式：**把生成式工作拆成批量结构化判断；让廉价判断决定是否需要昂贵模型；让主模型只阅读必要上下文。** 对填单系统，第一种最接近主线：一次理解意图后，把明确的字段和值交给代码调度，Jev 在必要位置批量选择字段、选项和恢复动作，直接驱动现有执行器。路由和过滤是辅助优化，不能让每一步额外增加多个串行请求。

这是基于下列源码的设计推论。三个仓库都没有证明我们系统整单填单的速度、正确率或总成本改善。

## 版本与研究方法

| 仓库 | 固定提交 | 检查内容 |
| --- | --- | --- |
| [devagrawal09/jev-review](https://github.com/devagrawal09/jev-review/tree/31f89602797fb7bea007f8a480bf368bf564954e) | `31f89602797fb7bea007f8a480bf368bf564954e` | workflow、judgments、domain/config |
| [0xNatoshi/jev-codex-router](https://github.com/0xNatoshi/jev-codex-router/tree/76a1dc5c76fb9e9becf9fe7544a0077078218e1c) | `76a1dc5c76fb9e9becf9fe7544a0077078218e1c` | routing_policy、jev_server、BACKTEST |
| [GhalebDweikat/winnow](https://github.com/GhalebDweikat/winnow/tree/51d80b945c74c8384bc47fa817179f668289afd8) | `51d80b945c74c8384bc47fa817179f668289afd8` | hooks、judge、questions、policy、DESIGN |

先通过 Web 打开三个官方仓库，再只读克隆到系统临时目录。尝试图谱索引三个仓库，均返回 `index worker ended with exit_nonzero (exit=1)`，因此退回源码阅读。未安装依赖、运行项目、调用模型 API，未做外部写操作。

## 1. jev-review：代码调度一组便宜的判断

### 实际如何工作

`screenFile` 把某个文件的 patch 和测试上下文发给一次 `systemOne`，同时提问 correctness、security、reliability、compatibility、testGap 五个 Noul。不是针对五个维度分别走五次 LLM 往返。`profileFile` 同样把 Choice 分类和 Score 优先级合在一次请求。[judgments.ts](https://github.com/devagrawal09/jev-review/blob/31f89602797fb7bea007f8a480bf368bf564954e/src/review/judgments.ts)

工作流在代码里控制分支：先以并发 3 扫描文件，把概率达到 0.7 的信号排序，最多对 5 个文件做 profile、最多追查 8 个信号。每个追查先选证据片段；`noMatch` 或低于 0.55 就退出，随后选择机制、评估 severity，只有 severity 达到 1.5 才判断 reviewer。最高严重度决定 request_changes/comment。模型只填有限答案，代码负责预算、顺序和结束条件。[workflow.ts](https://github.com/devagrawal09/jev-review/blob/31f89602797fb7bea007f8a480bf368bf564954e/src/review/workflow.ts)、[config.ts](https://github.com/devagrawal09/jev-review/blob/31f89602797fb7bea007f8a480bf368bf564954e/src/domain/config.ts)

### 可迁移到填单

- 一个快照中多个相互独立字段的目标匹配，可以放在同一次 Jev 请求，减少 HTTP 往返；返回结果仍由代码分别校验。
- 代码直接处理确定性转换、前置条件、执行顺序、已填字段与依赖字段；不要让 Jev 反复判断代码已知的事情。
- 只有含糊或失败的字段才升级给主模型；不因一个字段不确定就重新规划整单。
- 固定最大调用数、恢复次数及截止时间，让一次局部问题不会耗尽收益。

**不能直接照搬之处：**该项目对单个信号的证据选择、机制分类、严重度、owner 路由仍是最多四个串行请求。用于填单时，彼此独立的判断应合并；只有确实依赖前一个答案的问题才拆开。阈值是这个审查任务的政策参数，不能复制成填单可信度阈值。报告范围内未找到填单相关、质量等价的速度/费用基准；源代码证明了机制，不证明收益。[judgments.ts](https://github.com/devagrawal09/jev-review/blob/31f89602797fb7bea007f8a480bf368bf564954e/src/review/judgments.ts)

## 2. jev-codex-router：一次廉价选择决定后续推理预算

### 源码比 README 更新

固定提交的真实策略为 `joint-v1-standard`：一个 Choice 从三个 model × 五个 effort 的 15 个组合中直接选一个，全部使用 standard speed。程序验证选择值及概率分布结构；`confidence` 仅记录，不作为成功率或降级闸门。不是 README 仍描述的“低置信度回到中档、Luna max + fast”策略。[routing_policy.py](https://github.com/0xNatoshi/jev-codex-router/blob/76a1dc5c76fb9e9becf9fe7544a0077078218e1c/server/routing_policy.py)

送给 Jev 的是局部状态：当前用户请求、最近助手意图的末尾 240 字符、最近工具输出尾部、工具名和少量 signals。完整请求仍交给被选中的模型，不需要 Jev 阅读整段对话。Jev 请求失败、缺 key 或没有可判定任务时走既有强模型；支持影子模式与关闭开关。[jev_server.py：状态构造](https://github.com/0xNatoshi/jev-codex-router/blob/76a1dc5c76fb9e9becf9fe7544a0077078218e1c/server/jev_server.py#L418-L547)、[调用与降级](https://github.com/0xNatoshi/jev-codex-router/blob/76a1dc5c76fb9e9becf9fe7544a0077078218e1c/server/jev_server.py#L1102-L1138)

### 对速度与成本的意义

这种路由本身多出一次网络请求。收益来自被路由的后续调用更便宜或更快；它不会凭空加快 DOM 执行。对我们更合适的迁移是：当一个字段子任务开始或遇到异常时，选择“直接代码完成／Jev 局部控制／主模型处理”。如果代码已经能确认是明确字段赋值，则直接执行；不要为了决定是否调用 Jev 又先调用 Jev。

主模型仍需生成内容或处理复杂歧义时，可以再研究 model/effort 路由，但这是第二条独立优化线。频繁换模型还可能损伤 prompt cache，因此必须同时记录缓存命中和实际 token 使用。

### −60% 的证据边界

作者发布的是 **237 个历史用户 turn、保持原 token 量不变、按价格重算**的模拟，旧策略费用从 $871 到 $349，约 −59.9%。`BACKTEST.md` 明确：对应 9 月 17 日旧策略，9 月 20 日新 joint 策略没有相同结果；原表未建模模型切换造成的缓存失效，也没有证明输出质量等价。当前脚本不能原样复现旧表，需要旧提交。因此不能在本系统方案里写“该模式已实测省 60%”。[BACKTEST.md](https://github.com/0xNatoshi/jev-codex-router/blob/76a1dc5c76fb9e9becf9fe7544a0077078218e1c/BACKTEST.md)

## 3. winnow：先筛选上下文，再交给昂贵模型

### 实际如何工作

大工具结果被分块，一个 `system_one(state, questions)` 对每个块回答一个 Noul，同时回答是否出现错误。代码将不确定块、模型未看见的块保留；如果存在错误或预计删减比例不足，就原样传递；API 错误也直通。被删内容保存在本地，可 recall 恢复。小结果直接绕过模型。[hooks.py](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/sidecar/src/winnow/hooks.py#L70-L178)、[questions.py](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/sidecar/src/winnow/questions.py#L93-L103)、[policy.py](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/sidecar/src/winnow/policy.py)

常驻 sidecar 保持 SDK 和 HTTP client 热启动。作者记录在其机器上小结果从每次启动 Python 的 381 ms 降为常驻服务 16 ms；源码 `TypeSafeJudge` 在构造时建立 client、调用时复用。可选摘要使用额外生成式模型，按隐藏分组串行调用，最多四组，因此摘要可能比过滤判断更费时费钱。[judge.py](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/sidecar/src/winnow/judge.py#L67-L83)、[摘要循环](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/sidecar/src/winnow/hooks.py#L211-L239)、[DESIGN：sidecar](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/docs/DESIGN.md#the-resident-sidecar)

### 性能数字不能混用

作者的 300-case 历史 replay 报告 Jev median 86 ms，总费用 $0.036（863k 输入 tokens）。同一设计文档把实际调用额外延迟描述为 150–500 ms，受连接及环境影响；这些都不是我们的服务端网络数据。[DESIGN：First numbers](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/docs/DESIGN.md#first-numbers-jev-vs-the-lexical-baseline)、[Known limits](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/docs/DESIGN.md#known-limits)

所谓 97 个 “hand labels” 实际由 Claude Fable 5.1 标注，不是人工真值。其 `structured` 提问在阈值 0.1 时估计隐藏 4.6% 文本；23 个低分已标注块没有被模型标注为 needed。后续 20 块人审与模型标签一致率仅 38%，作者归因于判定定义和任务上下文不足。因此“零 regret”与“约 5%”只可作为作者探索结果，不能作可靠线上收益承诺。[DESIGN：标签和问题集](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/docs/DESIGN.md#hand-labels-separating-label-noise-from-judge-error)、[Roadmap 记录](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/docs/DESIGN.md#roadmap)

### 可迁移到填单

优先迁移常驻 client、一次多问题、最低收益门槛、影子日志和证据可回看。页面上下文已经足够紧凑时不要再加 Jev 过滤。大候选表或冗长观察确实占据主模型输入时，才验证按目标字段筛选局部上下文；原始快照必须可恢复，字段候选是否完整必须显式标记。不要在每次动作后串接“Jev 筛选 → LLM 摘要 → 主 LLM 决策”。

## 4. 对真正接入的建议

以下是机制迁移建议，不声称当前项目已经具备这些接口，也不替代主报告对本地代码的核查。

1. **优化对象设为主模型调用轮数。** 让主模型输出一次结构化填单意图；确定性步骤由代码执行，局部选择交由 Jev，主模型只在不能继续时接管。
2. **按状态依赖批量判断。** 同一快照下独立字段可以一次请求多个 Choice；有级联依赖的字段必须在页面更新后重观测。批量判断不等于并发写 UI。
3. **最小化网络关键路径。** 不增加每步 router、完成判定、摘要三种独立调用。可共用证据的判断合并，代码可判定的结果直接判定。
4. **升级必须有预算。** 低质量或错误答案先回读事实，达到局部恢复限额才调用主模型；日志区分 Jev 故障、候选不完整、页面变化、业务歧义，避免把所有失败都记作模型准确率问题。
5. **同时比较三个版本。** 现有主模型循环；仅增加确定性批量执行；确定性执行 + Jev 局部决策。第二个对照可避免把代码优化的收益全部算给 Jev。

建议记录：完整任务耗时 p50/p95、主模型调用次数与实际费用、Jev 调用次数/延迟/输入量、DOM 执行与等待耗时、回退和返工费用、字段正确率、完整任务成功率。观察到的正确完成才计成功，停止或“完成”标签不算成功证据。

简单的设计预算公式为：

`节省时间 ≈ 被移除的主模型等待 − 新增 Jev 串行等待 − 新增回退/返工等待`。

`节省费用 ≈ 被移除主模型费用 − Jev 费用 − 额外规划/回退/摘要费用 ± 缓存变化`。

先用真实链路采样估计这些项，再决定具体性能目标。仅把现有循环的模型改成 Jev，或只给原有循环追加 Jev 校验，均不足以证明速度和成本改善。

## 交付边界

已完成三个固定版本的一手资料和源码研究，给出可迁移机制及证据限制。未完成系统接入、中文填单评测、线上成本测量和产品执行。下一步由主报告把这些机制落到现有填单执行链；当前产物不能标记为测试通过或发布就绪。
