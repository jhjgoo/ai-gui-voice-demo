# JEV 开源生态：候选裁剪、决策输入与误剪恢复的源码笔记

调查日期：2026-09-24。范围：awesome-jev 中有不同机制的六个项目。主调查另读 browser-use/jev-ultrafast；本篇不重复。这里不是对目录所有项目的审计，也不是运行表现排名。

方法：读取上游默认分支快照、索引代码图、直接核对关键源码；所有引用固定 commit。没有执行外部仓库代码，没有调用模型 API，没有修改本项目运行代码。源码证明“如何实现”，上游报告证明“作者曾报告什么”，均不等于本项目真实页面测试通过。

## 1. 来源与版本

awesome-jev 本次快照 `4c2c90ccd70f0b3cf14cc08db4336bb56a4f6ce4` 自称独立目录，README 是 834 个仓库的日期快照；目录不是 TypeSafe 官方背书。六个项目均能在该快照找到。[目录说明](https://github.com/heyjunpenn/awesome-jev/blob/4c2c90ccd70f0b3cf14cc08db4336bb56a4f6ce4/README.md)

| 项目 | 固定 commit | 深读部分 |
|---|---|---|
| Ying-Kai-Liao/jev-browser | e35ab134f65033d29c528132d92bf06e8d6adcb5 | DOM 枚举、两阶段候选、状态/动作、执行恢复、作者结果 |
| jkudish/jev-mcp | eb926594da6252a7b4eefd7f50dde566913c541e | find / rerank 的输入、问法和无效响应 |
| devagrawal09/jev-review | 31f89602797fb7bea007f8a480bf368bf564954e | screening → location → classification → severity |
| GhalebDweikat/winnow | 51d80b945c74c8384bc47fa817179f668289afd8 | 工具输出分块、Noul 相关性、保留/召回、shadow 与评估 |
| 0xNatoshi/jev-codex-router | 8701ef788aa8cb0948f299538747fb01029d32b8 | 决策材料投影、四个独立问题、技术恢复 |
| ellipsis-dev/blink | a621ede75649303a933828c18c27ad800bb43ef0 | 目录树局部决策与多分支 walker 分配 |

## 2. jev-browser：先压结构，大页面再分组；并非每一步都精确剪枝

**候选从 DOM 能力开始，不是按任务关键词删元素。**枚举原生控件、ARIA role、事件属性、contenteditable 等；补 cursor:pointer 的自定义可点击元素；过滤 aria-hidden/inert/不可见元素，但为 styled checkbox/radio 和文件输入保留可执行代理。按实际 hit 节点去重，保存 label、placeholder、value、options、disabled、busy、expanded 等。页面正文只保留视口文本至 2500 字符；元素不是同样的“只保留视口内”过滤。[DOM 提取](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/page-script.mjs#L4-L168)

**大页面采用分层选择。**若元素 ≤240 且序列化 page ≤70000 字符，直接问 target；否则按 DOM 顺序每 30 元素成组，每元素标签摘要最多24字符、组摘要最多700字符。第一轮 JEV 判断 group 概率；按概率排序保留累积概率达到0.9或最多4组，再用保留元素问 target。第二轮正文减至1200字符。这里的0.9是同一 Choice 分布中的累计质量，不是经独立验证的候选召回率保证。[常量](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L41-L43)、[decide](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L184-L223)

**不是“一个 JEV 问题生成完整动作”。**一次请求并行问 done、done_change、blocked、error、login、irreversible 的 Noul，加 tool、target、value 的 Choice；共享 page + goal + values + history/last_change。第二阶段只重问 target，其他结论来自第一阶段。resolve 再按工具能力调整 target/type/select，独立答案可能不一致，靠代码拼接。[问题与组合](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L184-L245)

**误剪恢复边界。**runGoal 每轮重新 snapshot；延迟出现的内容遇首轮 none 时可等待重试；低 target 选中概率（默认<0.3）返回 ambiguous，把前三候选交给调用者。读过的 decide/runGoal 路径没有在“两阶段选错组”后自动扩展未选组的分支。完成判断与下一步矛盾时补一次更严格 Noul；select/key/drag 参数按所选动作再问。不能把这些分支说成完整的误剪恢复算法。[runGoal](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L362-L475)

**证据边界。**作者报告 r10 为40/42任务正确、0 false done；此前 r6 有2273元素页面，但只有7轮需要两阶段。作者还明确区分 token 转移：LLM 读取约8.3k vs Playwright-MCP风格估计557k；JEV自身读取约602k。这个项目确实减少主 LLM 反复读页面，不能据此声称整体 state/token 被最小化。结果来自作者环境，我们未复测。[RESULTS](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/RESULTS.md#L1-L80)

可借鉴：结构化页面事实、分组粗选→局部精选、读回变化；不能照抄：固定30元素分组、宽 state、多问题混批、能力不一致后强改操作、低阈值、把 Gate 混进 Dispatch。

## 3. jev-mcp：区分“选谁”与“有没有”，多个合理候选独立打分

`jev_find` 由调用者提供候选，state 仅 query+candidates；同请求用 Choice 排名，用独立 Noul 判断是否至少一个候选回答问题。Choice 的高相对概率不会直接冒充绝对匹配。缺失/格式错误答案返回 invalid_response，不当成 no match。[find](https://github.com/jkudish/jev-mcp/blob/eb926594da6252a7b4eefd7f50dde566913c541e/src/index.ts#L333-L399)

`jev_rerank` 使用共享 state={query}，每个候选独立一个 Noul，候选文本放对应问题，最后按肯定概率排序；没有强迫所有候选概率和为1。默认返回全部排名，top_k只裁返回结果，**不会减少本次送给JEV的候选量**。超总字符预算拒绝并要求分批；任何一个 Noul 缺失则整个排名 invalid_response，不把未评分候选静默赋0。[rerank](https://github.com/jkudish/jev-mcp/blob/eb926594da6252a7b4eefd7f50dde566913c541e/src/index.ts#L689-L790)

适用经验：我们的“金额与说明均可合法先填”更接近多项独立适用性，不宜把分散的 Choice 概率一律读成不安全。也要区分“进入请求前裁剪”和“结果只展示TopK”。局限：该工具不生成候选，也没有自动找回调用者未提交候选的能力；find/rerank 是读后排序工具，不能直接代表页面动作安全性。仓库提供无密钥单测和 live API 测试入口，本轮未运行。[测试入口](https://github.com/jkudish/jev-mcp/blob/eb926594da6252a7b4eefd7f50dde566913c541e/README.md#L670-L677)

## 4. jev-review：阶段职责决定下一次 state，而非一份大上下文跑到底

先逐文件用多维 Noul 筛 correctness/security 等，state=file+changedTests；概率≥0.7的signal排序，最多8个进入后续定位。定位只给 path、suspectedConcern、candidateHunks；证据 Choice 可选noMatch且 confidence<0.55返回null。接着机制分类、严重度问题只给 selectedEvidence；达到严重度才问owner。每阶段结构不同，代码流程路由，不是让模型反复推导当前阶段。[工作流](https://github.com/devagrawal09/jev-review/blob/31f89602797fb7bea007f8a480bf368bf564954e/src/review/workflow.ts#L37-L112)、[问题](https://github.com/devagrawal09/jev-review/blob/31f89602797fb7bea007f8a480bf368bf564954e/src/review/judgments.ts#L163-L256)、[阈值](https://github.com/devagrawal09/jev-review/blob/31f89602797fb7bea007f8a480bf368bf564954e/src/domain/config.ts#L1-L15)

可借鉴：被选证据成为下一阶段最小输入，结果与证据绑定。局限：筛掉或排名8名之后的signal，在这条工作流中没有自动补查；这对“给人审查线索”可接受程度与“必须完成表单”不同。作者明确称实验，findings是审查提示，不是缺陷证明。[作者边界](https://github.com/devagrawal09/jev-review/blob/31f89602797fb7bea007f8a480bf368bf564954e/README.md#L80-L85)

## 5. winnow：最值得学的是可撤销剪枝与误剪评估

大工具结果按块拆，state只包含任务、工具名/裁剪后的参数、当次预算内blocks；每块独立Noul问“正确完成任务是否需要读这个块”。超预算只判断前缀，但未判断部分保留。判定服务异常时原样透传。[请求构造与失败分支](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/sidecar/src/winnow/hooks.py#L70-L158)、[问法](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/sidecar/src/winnow/questions.py#L27-L83)

裁剪只删除低于drop的块，不确定区间、未评分块全部保留；判断有错误信息则保留全文；节省比例过小也不改结果。这是“把握不足就保留证据”，不是对页面动作的风险授权政策，不能直接挪用为Gate故障放行。[保留策略](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/sidecar/src/winnow/policy.py#L23-L59)

被隐藏全文仍在本地缓存，替换stub注明行范围、内容摘要/形状和`winnow_recall`恢复入口。shadow执行判断、缓存和日志但不实际裁剪。它因此能记录被剪部分和后续召回，而不是把“未看见”误当“不存在”。[缓存/shadow](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/sidecar/src/winnow/hooks.py#L160-L209)、[stub](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/sidecar/src/winnow/stub.py#L47-L88)

作者提供300案例回放、97个模型盲标block比较：同为P<0.1，structured问法隐藏23块且模型标注needed占0%；strict “directly about task”隐藏35块但23%其实needed。激进的“直接相关”标准会丢失间接依赖。**这不是人工证明零误剪**：文档后段明示这97块由模型标注；20块首次人工复核仅38%一致，受oracle定义和过薄任务上下文影响；live人工只复核少量stub。不能只引用前段0%就宣称可靠。[问法对照](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/docs/DESIGN.md#L109-L138)、[人工审计局限](https://github.com/GhalebDweikat/winnow/blob/51d80b945c74c8384bc47fa817179f668289afd8/docs/DESIGN.md#L264-L270)

迁移到页面时只能学“可恢复索引”：缓存的静态文本可原样召回，DOM会变，旧target不能原样执行。被排除scope需要重新观察、校验snapshot版本和重新绑定元素，再进入候选。该建议是本次架构推论，不是winnow已实现浏览器能力。

## 6. jev-codex-router：决策材料与执行上下文分离

`jev_state` 明确是有限的决策材料，不复用为执行上下文：当前task、step；必要时增加active_task/image；工具续行才增加意图尾部、工具结果摘要和错误标记；短追问才加previous_proposal。任务上限400字符采用首尾保留，剥离环境/catalog包裹；工具结果摘要280字符、意图160字符。live/replay共用`decision_dossier`。[材料投影](https://github.com/0xNatoshi/jev-codex-router/blob/8701ef788aa8cb0948f299538747fb01029d32b8/server/jev_server.py#L630-L683)、[字段选择](https://github.com/0xNatoshi/jev-codex-router/blob/8701ef788aa8cb0948f299538747fb01029d32b8/server/jev_server.py#L822-L850)

四个Choice独立问强模型策略、模型、推理深度、复用期限，避免模型×深度×期限的组合候选。分布验证后应用答案，confidence与最小选中概率用于诊断，不是固定低于0.8就换模型；API/协议异常才用技术fallback。[问题及采用](https://github.com/0xNatoshi/jev-codex-router/blob/8701ef788aa8cb0948f299538747fb01029d32b8/server/routing_policy.py#L67-L212)、[运行恢复](https://github.com/0xNatoshi/jev-codex-router/blob/8701ef788aa8cb0948f299538747fb01029d32b8/server/jev_server.py#L1880-L1915)

经验：轻决策器只拿判断能力需求的摘要，执行器保留完整上下文；与我们SDK事实仓/Dispatch局部材料分离方向一致。局限：400字符首尾截断仍会丢中间约束；该模型路由不等于页面控件选择，不能照搬阈值、模型画像或缓存租约。作者明确模型描述是先验，仍需真实使用的结果校准，回放也不是端到端节省成本实验。[作者范围](https://github.com/0xNatoshi/jev-codex-router/blob/8701ef788aa8cb0948f299538747fb01029d32b8/README.md#L90-L128)

## 7. blink：用层级和概率分配预算，但名字不足会走错路

每次只列当前目录的直接子项；state=query+相对目录+candidates，候选只给名字与类型，问哪一项最可能是目标文件或包含目标。不是把全仓源码送JEV。[step](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/src/search.ts#L10-L50)

按Choice概率将有限walker数量分给多个分支，使用floor+最大余数保持总预算；多个分支可继续，非强制Top1。得到0个walker的分支本轮跳过；在读过的walk中没有重新开启这些分支的逻辑；无候选的目录记unresolved并记录所有决策、概率、用量。[分配与遍历](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/src/walkers.ts#L6-L99)

经验：scope层级检索可避免一次问全页；保留多分支比Top1更适合模糊定位。局限：名字与路径不足以判断实际内容，有限预算导致不可逆丢分支；文件posterior=walker占比不是运行验证过的正确率。仓库测试用fake API，本轮未执行或复测。[测试声明](https://github.com/ellipsis-dev/blink/blob/a621ede75649303a933828c18c27ad800bb43ef0/README.md#L95-L97)

## 8. 对本项目的直接启示（建议，尚未实施验证）

1. 不存在源码证据支持“这些项目已找到最佳剪枝、保证每步精确”。需要借鉴机制与失效边界，不能将案例成功率当架构证明。
2. 硬过滤只处理客观不能执行、重复表示与协议限制；语义不相关应先降优先级/暂存，不永久删除。隐藏与空值、缺失、未观察必须区分。
3. 先从当前目标、对象绑定与SDK关系构造局部证据，保留入口、必需字段、收尾证据；字段/完成/动作问题各拿其需要的材料。字段支持关系比关键词交集更可靠。
4. 大scope可做粗选→精选，但需留未选scope索引和coverage。缺少可行候选、结果矛盾或低把握时按需补scope事实；DOM变化则重观察。只有缺值/目标材料才回PLAN，观察预算问题不自动交ReAct。
5. 对“很多动作均合理”独立问适用性或仅用于排序，不将相对Choice分散机械等同不安全；排序与完成确认是不同判断。
6. 剪枝评估首先量正确候选召回与关键证据丢失，再看tokens、时延、采用率。保留困难反例：入口不含目标词、收尾控件、多个同名对象、portal下拉、值相同但对象不同、关键约束在被截中间、旧DOM索引、多个合理下一步。
7. 先shadow比较“拟剪什么”，再小流量有恢复的裁剪。低调用次数或高confidence并不证明完成准确，模型标签也不能替代可核对页面终态。

本篇交付为源码研究，不构成上线或产品测试结论。需要由本项目的真实trace回放与独立页面终态验证来选预算和采用政策。
