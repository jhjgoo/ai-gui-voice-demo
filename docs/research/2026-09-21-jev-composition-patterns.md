# Jev 的批量判断与执行组合：四个开源项目源码研究

日期：2026-09-21。目标：找出可以移除填单主模型回合、缩短等待并降低单据成本的实际机制。本文为父研究的证据附件；本次仅下载和阅读固定提交源码，没有安装、调用推理 API、操作数据库或执行交易。GitHub 页面已联网打开，源码通过 GitHub API tarball 按提交下载。四个临时源码目录的图谱索引均报 `exit_nonzero`，因此按规则退回源码读取。

## 结论

最有价值的组合是：**代码提供业务状态和合法动作，Jev 在一次调用中解决一批独立小决策，代码直接消费结果执行；只将不能解决的残余问题交给主模型。** Jev 的价值要体现在被删除的主模型调用上。如果仍由主模型逐个发起 Jev 工具、读结果、再发起填写工具，串行往返仍然存在，无法获得这些项目所展示的结构性收益。

四仓各有不同价值：`jev-mcp` 示范共享状态的一次多问；`neo4jev` 示范无需主模型逐跳规划的状态循环及元数据缓存；`typesafe-mcp` 示范直接消费类型化结果的最小契约；Prism 示范选择性调用、预算与失败回退，但其 Jev 主要是新增判断层，不是已有降本案例。以下实现事实与对填单的迁移建议分别列出。

## 1. jkudish/jev-mcp：共享状态的一次多问

固定提交：[`11f519cf754a3a6823b5447bb785ce490f2ab540`](https://github.com/jkudish/jev-mcp/tree/11f519cf754a3a6823b5447bb785ce490f2ab540)。

`jev_classify` 先把类别目录放入共享 `state.classes`，每个 item 生成一个独立 Choice question；question 的 criteria 只有短键，文本和目录不交叉重复，最后只执行一次 `askJev(state, questions)`。输入预算为 item 数×class 数不超过 8,000；源码同时验证回答的键、概率范围、概率和。自动接受看最高概率和第一、第二名差值，默认分别为 0.85 和 0.50，而不是只看返回的 `confidence`。[实现](https://github.com/jkudish/jev-mcp/blob/11f519cf754a3a6823b5447bb785ce490f2ab540/src/index.ts#L340-L485)

`jev_extract` 先在隔离 worker 中用正则产生原文候选；没有候选的字段不发模型请求；有候选的各字段各组成一个 Choice，另加 `none_of_them`，文档作为 shared state 仅放一次。所有字段一次 `askJev`。输出值直接取原文候选，而非自由生成。候选截断会阻止自动接受，因为真正的值可能没有进入本次问题。[实现](https://github.com/jkudish/jev-mcp/blob/11f519cf754a3a6823b5447bb785ce490f2ab540/src/index.ts#L975-L1088)

传输层接受 `{state, questions, model}`，支持 TypeSafe、OpenRouter、兼容端点等；工具输出包含 usage。直接 TypeSafe 客户端被复用，但在已检查的 `askJev` 路径没有判断结果缓存；不能把客户端复用当作语义结果缓存。OpenRouter 路径允许 usage 缺失并回填 0，因此成本统计不能把这些 0 当成免费。[provider 实现](https://github.com/jkudish/jev-mcp/blob/11f519cf754a3a6823b5447bb785ce490f2ab540/src/provider.ts#L112-L166)

**对填单的迁移建议：**

- 主模型一次提取用户的结构化填单意图；随后把当前页面字段作为共享目录，每个待填值各发一问，整页批量得到 `valueRef → fieldRef`。已确定 exact key/label 的映射直接用代码，只有语义映射才调用 Jev。
- 同一次请求还可问独立的 `是否存在阻塞弹窗`、`是否已经满足子目标`，但不能问依赖同批其他答案的问题。
- 批量判断后由本地代码检查重复字段占用、值类型、依赖关系和快照一致性；通过的映射直接进入既有动作执行器，剩余歧义汇总交给主模型。
- 正则+候选适合邮箱、编号、金额文本等已在输入出现的值；不能替代需创作说明或理解复杂报销事实的内容生成。

收益来源不是加一个 MCP，而是把 N 次独立模型往返变为一批，复用目录/页面状态，并跳过确定性问题。README 的“150–500ms”和“四项分类 669 input tokens”属于作者展示，不是本次复测，也不是整页 UI 速度承诺。[作者展示](https://github.com/jkudish/jev-mcp/blob/11f519cf754a3a6823b5447bb785ce490f2ab540/README.md#L21)

## 2. jexp/neo4jev：代码循环 + Jev 局部路由

固定提交：[`d157bbe496eb91813475156942bef1c6badfb342`](https://github.com/jexp/neo4jev/tree/d157bbe496eb91813475156942bef1c6badfb342)。

每跳 `_execute_hop` 从当前可走的关系构造 Choice，并把“当前节点是否已经满足目标”的 Noul 放在同一 `system_one` 请求。代码读取 Noul 后决定停止，或从概率中选下一跳，无需另一次主模型生成分析与动作文本。这两问判断同一个已观察状态，互不依赖。明确目标节点模式还能用 node ID 精确比对，不需要模型判断是否到达。[单跳实现](https://github.com/jexp/neo4jev/blob/d157bbe496eb91813475156942bef1c6badfb342/src/neo4jev/navigator.py#L387-L439)、[终止与分支](https://github.com/jexp/neo4jev/blob/d157bbe496eb91813475156942bef1c6badfb342/src/neo4jev/navigator.py#L478-L535)

搜索的独立 frontier 分支通过 `asyncio.gather` 并发扩展；有 max_calls、max_depth、beam_width 预算和 visited 去环。默认深度 4、调用数 24、beam width 4。这是多分支只读图搜索，不代表可以同时在同一可变网页执行多个点击。候选读取还是同步，完整链路不会因 `gather` 自动全部并行。[配置](https://github.com/jexp/neo4jev/blob/d157bbe496eb91813475156942bef1c6badfb342/src/neo4jev/navigator.py#L52-L74)、[导航循环](https://github.com/jexp/neo4jev/blob/d157bbe496eb91813475156942bef1c6badfb342/src/neo4jev/navigator.py#L560-L647)

请求状态包含当前节点、走过的路径、当前阶段、目标和可选图 schema。向量/list 属性不进入模型，长字符串截断到 200 字符；识别节点的名称字段放在属性前面。另有一次性的 schema 识别：`display_properties` 按 `(database,label)` 缓存可读身份字段；首次先用代码缩小 string 属性，再用一问 Choice 排序，失败退回本地排序。这意味着“单跳导航一请求”不等于冷启动全流程只有这一个请求，首次 schema 解析可能增加请求数。[状态投影](https://github.com/jexp/neo4jev/blob/d157bbe496eb91813475156942bef1c6badfb342/src/neo4jev/navigator.py#L136-L190)、[身份缓存](https://github.com/jexp/neo4jev/blob/d157bbe496eb91813475156942bef1c6badfb342/src/neo4jev/neo4j_access.py#L663-L743)

**对填单的迁移建议：**

- 将填写子任务看作状态转换：未定位字段→字段可见→候选已打开→值已选中→回读正确。每次使用当前合法动作目录，Jev 选一步，代码执行并观察，直到完成、预算耗尽或出现不能解决的分歧才回主模型。
- 同批同时问“这个子目标当前是否完成”和“若未完成，哪一个完整合法动作最有帮助”，无需额外 verifier 大模型回合。若字段回读是 exact equality，就由代码完成，不再问 Jev。
- 缓存页面模板/控件类别的语义解释或动作模板，键包含模板版本、租户/权限范围和模型/问题版本；不要缓存跨快照 DOM 短 ID，也不要缓存用户金额等动态决定。这是迁移设计，项目缓存本身只涉及显示身份元数据。
- 可以并发做只读、独立字段判断；同页 mutation 仍依赖观察顺序。不要把 beam search 多路径试错移植成真实表单的多分支执行。

这是本组最明确的“把逐步决策交给 Jev，代码自己跑闭环”的例子。已读源码支持减少主模型回合的机制，但本次未取得可用的表单端到端速度或成本对照。

## 3. itsmostafa/typesafe-mcp：一份状态、多个独立问题的最小契约

固定提交：[`d4c110c7edd82127a4ca962c9d60fb96f748eb6e`](https://github.com/itsmostafa/typesafe-mcp/tree/d4c110c7edd82127a4ca962c9d60fb96f748eb6e)。

服务只暴露 `evaluate(state, questions, model)`，服务端检验 question shape 后发 HTTP，原样返回 typed JSON。state 用 `UseNumber` 解码，避免大于 2^53 的整数 ID 在 Go `any`/float64 间失真。[工具实现](https://github.com/itsmostafa/typesafe-mcp/blob/d4c110c7edd82127a4ca962c9d60fb96f748eb6e/cmd/evaluate/tools.go#L13-L110)

随服务发布的使用契约明确：question ID 不发送给模型，因此问题含义必须写入 instructions；共享 state 是观察事实；批量 questions 独立并行，**不能看到彼此答案**；候选需提供 no-match；confidence 表示分布集中程度而非正确率。这直接影响动作编排设计。[服务指令](https://github.com/itsmostafa/typesafe-mcp/blob/d4c110c7edd82127a4ca962c9d60fb96f748eb6e/cmd/evaluate/main.go#L28-L39)

HTTP client 对 429/529 最多重试三次（总计四次尝试），退避倍增，其他错误交回调用者；读取上限 16MiB；这是可靠传输，并不自动实现控制循环或减少上层 Agent 回合。[客户端](https://github.com/itsmostafa/typesafe-mcp/blob/d4c110c7edd82127a4ca962c9d60fb96f748eb6e/cmd/evaluate/client.go#L24-L75)

**对填单的迁移建议：** 把 `evaluate` 作为服务端内部函数/HTTP adapter，而非新增一个必须由主模型逐次调度的 MCP 工具。对于动作、元素、值之间有依赖的判断，优先枚举完整合法动作，如 `fill(field_2,value_amount)`、`open(field_project)`、`choose(option_A)`，Jev 一次选择完整对象键，代码取映射执行。不要在同一批中让第二问“根据第一问选出的控件”再选值。复杂依赖必须分层，而不能靠并行问题模拟串行推理。

这仓的工具描述含 70–500ms，但没有由本次研究复现的端到端 benchmark；其默认通用重试策略也不应直接成为交互填单的等待预算。

## 4. irfndi/prism-liquidity-agent：合并判断、选择性调用与快速失败

固定提交：[`22c67bdbe30bab608226832256a5013ad826b707`](https://github.com/irfndi/prism-liquidity-agent/tree/22c67bdbe30bab608226832256a5013ad826b707)。

`buildJevBody` 把代码计算的 pool、heuristic、chain 状态及 `measured` 标记放进一次请求，同问四个问题：deposit_pick Choice 与 toxic_flow / recovery_hold / regime_stress 三个 Noul。数值和来源由程序提供，Jev 做基于这些事实的判断。[请求构造](https://github.com/irfndi/prism-liquidity-agent/blob/22c67bdbe30bab608226832256a5013ad826b707/engine/jev-service.ts#L156-L208)

入口只对符合条件且未执行紧急退出的候选调用 Jev；结果主要用于影子差异记录，另有 paper-only stress soft gate。没有 key 或开关关闭跳过，传输失败保留原确定性判断，429/529 不在判断层重试。它是“必要时调用”的例子，但主流程本来就是规则计算，Jev 不是替换原大模型，不能据此宣称实际节省 LLM 成本。[选择性调用](https://github.com/irfndi/prism-liquidity-agent/blob/22c67bdbe30bab608226832256a5013ad826b707/engine/program.ts#L11015-L11061)、[失败回退](https://github.com/irfndi/prism-liquidity-agent/blob/22c67bdbe30bab608226832256a5013ad826b707/engine/jev-service.ts#L259-L295)

进程级 `jevFetch` 将请求间隔固定为 2 秒；429 会打开 1、2、4 分钟直到 60 分钟的递增熔断，熔断期间合成 429，不再访问网络。咨询默认超时为 10 秒，且主流程等待它。源码注释估计其 advisory latency 为 0.5–2.5 秒加 pacing，这不是测试数据；可确定的是该节流参数不能照搬到快速填单热路径。[节流与熔断](https://github.com/irfndi/prism-liquidity-agent/blob/22c67bdbe30bab608226832256a5013ad826b707/engine/jev-gate.ts#L1-L16)、[等待咨询的位置](https://github.com/irfndi/prism-liquidity-agent/blob/22c67bdbe30bab608226832256a5013ad826b707/engine/program.ts#L11124-L11130)

**对填单的迁移建议：** 只在语义决策必要时调用，算数、类型、合法性和 exact match 由代码先做；建立交互级剩余时间预算和熔断，Jev 超时后直接回主模型/现有流程。熔断保护的是完成时间，不能把等待限流队列无限延长。影子评估阶段额外成本是实验投入，不等于正式提速收益。

## 统一落地：把“Jev 更快”变成填单链路更快

建议的热路径由代码直接调度：

```text
用户意图 → 一次主模型结构化任务/值（已结构化则跳过）
→ 当前页面状态 + 合法动作/字段目录
→ 代码确定性映射，剩余独立决策合成一次 Jev 请求
→ 代码检查批量答案的一致性与依赖
→ 既有 SDK 执行动作并回读
→ 局部目标未完成：Jev + 代码继续；完成：结束
→ 仅将剩余歧义、超时或未知控件汇总交还主模型
```

这个建议不需要引入 Neo4j、Go MCP 服务或金融策略引擎；应复用我们的页面观察/动作执行接口。把 Jev 放在实际决策热路径，并让程序消费 typed answer，是这些源码对用户“提速降本”目标的共同启发。

可归因的收益必须同时比较以下四组，而非只比较模型单次响应：

| 组别 | 目的 |
| --- | --- |
| 当前系统 | 整单耗时、主模型回合、成本基线 |
| 仅优化批处理/代码执行 | 分离去掉无谓观察、日志和等待的收益 |
| 批处理/代码执行 + Jev 控制循环 | 测 Jev 替换主模型决策的净收益 |
| 同上但包含低置信/超时回退 | 测真实长尾与成本放大 |

总收益受实际网络延迟、问题规模、UI settle 和回退影响。成本应包含 Jev 所有问题、重试、主模型初始/恢复调用，并按正确完成单据数归一；冷启动的 schema 识别与缓存命中分开记录。单次速度宣传、作者 README 示例、源码复杂度都不是我们系统的实测结论。

本附件已完成四仓固定提交的核心路径阅读、机制归纳和迁移建议；没有执行产品测试，没有对这些项目作完整安全审计，亦未验证中国网络、中文控件或本系统真实费用。
