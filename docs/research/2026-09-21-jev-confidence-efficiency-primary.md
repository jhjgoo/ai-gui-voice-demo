# JEV 高效调用与低置信度：官方及开源源码核对

日期：2026-09-21。范围：外部一手资料，未调用真实模型、未操作业务页面，未修改运行实现。两条业务 trace 的根因与计时由主调查报告负责；本文不能单独证明本地 18% 慢的原因。

## 结论

高效项目的共同点是**让代码提供可执行的候选、让 Jev 回答局部问题、把多项判断放进一次请求、仅按当前动作消费有关答案**。它们不是把一个完整通用 Agent 的下一步推理原样替换成 Jev。若字段本来不在候选中、动作种类不受执行器支持，放宽概率阈值不会解决问题；高概率 `no_match` 反而是正确拒绝。

开源浏览器示例的门槛也明显不同：`jev-ultrafast` 验证分布合法后执行，没有通用 0.8 门槛；`jev-browser` 默认目标概率门槛是 0.3。不能把它们的速度直接外推为相同质量下的生产填单速度，也不建议照搬低门槛。

## 官方语义与限制

| 问题 | 当前官方说明 | 对本系统的意义 |
|---|---|---|
| Choice 的输入 | key 和 criteria 描述都会进入模型；question id 不可见。每项描述应区分选项。 | 业务目标必须写进 instructions；不能仅靠 `slot_法人` 一类 question id 传意。 |
| Choice 输出 | `choice` 为概率最高选项；probabilities 总和为 1；confidence 是分布集中程度的统计。 | top probability、margin、confidence 必须分开记录；不要把它们标成同一个“正确率”。 |
| 阈值 | 按业务风险与自有评估数据校准，没有所有动作固定 0.8 的官方规则。 | 本地 top probability ≥ 0.8、margin ≥ 0.2 是产品策略；先改善题目与候选，再做阈值消融。 |
| 多问题 | 同一 state 的问题并行且独立；批量问题通常比多次串行低延迟，但额外问题仍消耗 token。 | 同批提出 operation / target / value 相关判断，按实际操作读取答案，不能假定一道题知道另一道题答案。 |
| Noul | yes 的概率，无单独 confidence；与 Choice 的数值不能无条件互换。 | “是否完成”“是否匹配”可独立问，但须重新校准并由代码处理相互矛盾。 |
| 当前窗口 | `jev-1.13.0`：总 state+questions 64k tokens；state+最长 question 32k tokens；Choice ≤ 255 项。 | 128 KiB、180 候选、恢复 2 次等不是供应商上下文限制；bytes、tokens、次数、时间必须分别标注。 |
| 输入语言 | 文本/JSON；英语为主要训练语言，CJK 目前准确率较低。 | 中文报销控件需要中文真实样本校准，英文 demo 成绩不是中文表单证据。 |
| 模型别名 | latest/preview 当前指向 1.13.0，别名会移动。 | 评估记录响应里的实际版本；阈值校准最好固定版本。 |

来源：[Choice](https://docs.typesafe.ai/primitives/choice)、[Confidence](https://docs.typesafe.ai/confidence)、[Noul](https://docs.typesafe.ai/primitives/noul)、[Models](https://docs.typesafe.ai/models)、[Speculative fan-out](https://docs.typesafe.ai/patterns/fan-out)、[State](https://docs.typesafe.ai/concepts/state)。这些是文档契约和指导，不是对本系统的实测保证。

官方 2026-09-17 更新的 [Jev 1.13 jaggedness](https://docs.typesafe.ai/model-jaggedness/jev-1.13) 列明：间接引用、多跳判断、大量无关 state 会降准确率；数学运算应在代码完成；不擅长生成自由文本。因而 `c0 → e5 → parent n0 → 巨型父节点文本` 是值得单独消融的结构，但仅凭此不能断言它造成了本次低置信度。应先排除候选缺失、错误控件类型、未满足依赖等更直接问题。

官方 [pre-parsed value extraction](https://docs.typesafe.ai/cookbooks/pre_parsed_value_extraction_cookbook) 的路线是代码先找原文候选，Jev 选语义角色，代码取回原文并规范化；[function calling](https://docs.typesafe.ai/cookbooks/function_calling) 也是把有限枚举参数做成问题，自由文本和算术不强塞给 Jev。对已明确提供的金额、日期、标题、人员名称，可先形成原文值池；确实需要推断的内容再交给生成模型。

## 固定版本源码核对

源码快照下载到 `/tmp/jev-primary-v2`。已尝试图索引，五个索引均因 daemon coordination 无法验证而失败，故用具体文件读取及字面搜索。以下均是固定 commit 链接，不依赖后续主分支变动。

### browser-use/jev-ultrafast

版本 `1231850a0bf1a0c0341fe408ef1668dbbfdfac46`。

- [model.py](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py)：`action_space` 先按 click/fill/select 限定兼容候选；`choose` 在一个请求里问 operation 和每种操作的 target。criteria 直接带元素标签、当前值、role/checked 等字段。只校验选中 operation 对应的 target，其余 speculative heads 不阻断执行。`validate_choice` 检查概率范围、和及 winner 一致性，未设置统一置信阈值。
- [agent.py](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/agent.py)：只有 fill 才调用小生成模型写字符串；相同文本上下文缓存可复用；没有内部“低置信就启动通用大模型恢复”的分支。保留执行前 freshness 检查、一次性消费动作、无进展停止。
- [browser.py](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/browser.py) 和 [snapshot.js](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js)：原子读取可见控件；页面正文 TextWalker 显式排除 script/style/noscript/template，并筛选可见文本，限 6000 字符；普通操作等待最多 50ms，autocomplete 最多 200ms。DOM 身份使用 WeakMap 的节点 id，邻近文本属于执行前 guard 而非持久节点 id。这种身份/新鲜度分离有助于避免修改兄弟字段就把目标当成新字段。注意其 name 提取是另一套递归逻辑，并非完整可访问名称规范，不能宣称该项目所有名称路径都免疫 style 污染。
- [performance.md](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/docs/performance.md)：作者报告同一航班搜索前后各 3 次，中位 9.450s → 7.092s，浏览器协议调用 1092 → 101。改进包含减少重复 DOM/AX 读取和避免动画造成无效预测，并非全部来自模型推理。

可借鉴：兼容控件候选、动作条件下的 target、小模型按需写值、批量问题、只刷新有效状态。不可照搬：没有置信门槛的自动动作、demo 的截断策略及 7.1 秒承诺。上述性能是作者记录，本轮未复现。

### Ying-Kai-Liao/jev-browser

版本 `578cff6e701a131733d03256078bb559a45ad188`。

- [session.mjs:184](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L184)：一轮同时问 done、blocked、error、login、irreversible、tool、target、value。values 由调用者提供，Jev 只选 value key。这里 target criteria 也会仅用 index/null，所以“opaque id 必然失败”不成立。
- [session.mjs:199](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L199)：≤240 元素且 ≤70,000 字符时单阶段；否则每 30 个元素成组，先按概率累计到 0.9、最多 4 组，再细选目标。分组摘要有截断，不能直接作为生产数据完整性保证。
- [session.mjs:362](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L362)：minTarget 默认 0.3；低于它返回 ambiguous，让调用者细化目标或指定候选。不是内部不停切回通用主模型。`likely_done` 明确要求调用者验证。
- [flow.mjs](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/flow.mjs)：调用者可提供小步骤、values、最多动作数及 ground truth assert。
- [RESULTS.md](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/RESULTS.md)：作者报告 40/42 task correct、202 次 Jev、平均 286ms；也明确复杂有序子目标合在一步会 stuck，拆 5 步可过。LLM 上下文节省是字符/4估算，未比较真实 LLM 自主动作数。

可借鉴：主模型给局部目标后，让 Jev 多步完成；给出合法 value pool；歧义时返回可读候选；层级检索与任务拆分。不可把 0.3 阈值或按序截断候选直接复制到填单执行。

### ellipsis-dev/blink

版本 `a621ede75649303a933828c18c27ad800bb43ef0`。

[search.ts](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/src/search.ts) 每次仅判断当前目录的直属项，用文件/目录名作候选；[walkers.ts](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/src/walkers.ts) 把有限 walkers 按整张概率分布分配，允许探索多个路径。100 walkers 不是 100 次独立模型采样，同一节点共享判断；当前队列逐节点 await，并非全树并行。

它证明一种设计方向：相近候选的概率分散可以代表要保留多条检索路径，不必立刻恢复主模型。可用于只读 scope/candidate discovery；不能将这种探索策略直接用于多处写表单。未测量其速度或查找准确率。该项目这两处实现不调用生成 LLM，也没有“低置信则交给主模型”的分支；它是层级搜索和按概率分配探索，不是浏览器动作 speculative execution。

### 0xNatoshi/jev-codex-router

版本 `76a1dc5c76fb9e9becf9fe7544a0077078218e1c`。

[routing_policy.py](https://github.com/0xNatoshi/jev-codex-router/blob/76a1dc5c76fb9e9becf9fe7544a0077078218e1c/server/routing_policy.py) 用一个 Choice 联合选择 3 model × 5 effort 的组合；confidence 仅观测，不以它拒绝路由。其说明明确不是模型成功率。[jev_server.py:1100](https://github.com/0xNatoshi/jev-codex-router/blob/76a1dc5c76fb9e9becf9fe7544a0077078218e1c/server/jev_server.py#L1100) 在 Jev 异常时退回主模型，另有 shadow 路由及真实执行来源记录。

这是“给本来就要调用的 LLM 选成本档位”，不是以 Jev 替代 LLM 执行 UI。可借鉴分开记录 would-route / actual-route、支持影子评估；不能把它的 model/effort 切换和本系统反复恢复当成同一种收益机制。

### jkudish/jev-mcp

版本 `42aa7ff79cc2b269f1f1a6893fe6e027a166fed7`。

- [index.ts:374](https://github.com/jkudish/jev-mcp/blob/42aa7ff79cc2b269f1f1a6893fe6e027a166fed7/src/index.ts#L374)：classify 一次多 item，共享 catalog 放 state，criteria 用 opaque keys，避免 items×catalog 重复文本；top probability 默认 0.85、margin 0.5，结果逐 item 输出 auto/review。
- [index.ts:970](https://github.com/jkudish/jev-mcp/blob/42aa7ff79cc2b269f1f1a6893fe6e027a166fed7/src/index.ts#L970)：extract 先 regex 收集原文候选，只有有候选的字段进入模型，一字段一题、一个请求。明确有 none_of_them；候选截断/过长会强制 review，不能因高概率就放行。零匹配可在代码直接返回。
- [lib.ts](https://github.com/jkudish/jev-mcp/blob/42aa7ff79cc2b269f1f1a6893fe6e027a166fed7/src/lib.ts)：区分 confidence、topProbability、margin 和场景专属上限。[provider.ts](https://github.com/jkudish/jev-mcp/blob/42aa7ff79cc2b269f1f1a6893fe6e027a166fed7/src/provider.ts) 复用 TypeSafeClient，推荐直连以减少代理跳数。

因此不能说高效项目都降低阈值；此项目反而更保守。其收益主要来自明确的判断边界、批量及代码预处理，并非强迫所有问题自动采用。

## 计时口径不能混用

`jev-ultrafast/model.py` 的 latency_ms 包住 HTTP 请求及返回解析，包含网络、服务端排队/计算、其 HTTP 重试，不是纯模型推理时长。作者 7.073 秒从初始观察之后第一轮 prediction 到接受 DONE，包含模型、文本生成、浏览器动作及加载；不包含浏览器 setup、初次导航和独立事后校验。`jev-browser/src/jev.mjs` 的 ms 从每次 HTTP 尝试内开始，成功返回的 ms 不覆盖之前失败尝试和 backoff；`runGoal` 的 ms 才覆盖整段流程。Blink 的 duration_ms 是 SDK systemOne 的客户端总耗时，可能包含 SDK 网络与重试；整个 walk 的耗时另计。故 178ms、286ms 与本系统 spans 的数值只有在起止边界相同后才可比较，更不能当作纯供应商 GPU 推理差距。

来源：[ultrafast model.py](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py)、[性能计时边界](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/docs/performance.md)、[jev-browser transport](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/jev.mjs)、[Blink timing](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/src/search.ts)。

## 对本次排查的可证伪建议

1. **先修状态与候选供给。** 对每个 slot 记录候选数量、控件类别、可执行动作、是否包含正确目标。仅报销标题在候选里时，法人/部门/项目回答 no_match 不是模型弱。让页签/下拉打开与真正字段填值成为不同任务。
2. **把 next 从复杂全局推理改为局部路由。** 已有 ready 且合法的字段写入由代码编排；需要导航时，一次问 operation + 对应 target。低置信全局 next 不应反复否决独立已确定值。仍须对依赖/重复目标/提交授权作代码校验。
3. **恢复预算要随有效进展解释。** 区分供应商 timeout、上下文超限、本地计划/恢复次数、当前失败指纹；原始失败一经修复或 scope/有效可执行状态改变，应能触发有界再尝试。不能简单无限重置，也不能把成功 LLM 进展后的旧失败预算当永久禁用。
4. **独立测试 criteria 展示方式。** 保持 candidate universe 与阈值相同，比较 opaque reference / 直接标签+role / 消除无关 parent 文本。若错误候选未修复，这种消融没有解释力。
5. **先减少昂贵路径，再调门槛。** 复用已确认原文值、低成本确定性定位、局部 Jev 循环、一次性具体障碍恢复。评估成功率、误写、confirmed JEV actions、LLM recover 次数/时间、JEV 请求时间、观察/执行时间，而非仅看 JEV 接口平均毫秒。
6. **阈值校准保留 no_match。** 对可逆输入、导航、提交分层；用真实中文表单和独立 oracle 比较 precision/coverage。对于供应商文档描述的 CJK 差异，先验证中文标签清晰化/双语动作指令，再考虑更重翻译，不应默认再加一次 LLM。

以上为从外部证据推导的适配方向，尚不是实现或新性能结果。不能从“频繁接管与慢同时存在”直接宣称 18% 全由切换造成；应对既有 benchmark 和新 traces 按阶段耗时拆账，必要时做相同输入的消融复跑。
