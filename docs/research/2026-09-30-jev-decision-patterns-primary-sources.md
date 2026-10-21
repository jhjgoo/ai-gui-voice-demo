# JEV 决策优化：对照真实失败的一手资料复核

研究日期：2026-09-30。基线为 [本轮验证报告](../validation/2026-09-30-jev-staged-requests/REPORT.md)：JEV 完整通过 20/45，普通 Agent 31/45；前八种常规任务分别为 14/24、24/24。本文只研究机制，未运行外部 Agent、未调用付费推理 API、未修改生产代码或 OpenSpec，也没有将本地任务和 trace 上传外部。

最有依据的下一步是：**先把终点与读回证据表达清楚，区分“缺证据”和“缺用户输入”，再优化候选范围及请求数。**外部源码支持这些机制；不能据此预告通过率提升。当前 A 已经把独立适用性和排序分开，不需要以“外部最佳实践”为名重做一次。PLAN 虚构缺口、错误终点以及非法 amendment 测试入口，也不能靠调整 JEV 阈值解决。

## 1. 证据身份

本轮以 `git ls-remote <public repo> HEAD` 核对默认分支，并下载固定提交的公开 raw 文件，与既有研究快照逐字节比较。表中核心文件均一致；surf-cli 的仓库 HEAD 比旧研究更新，但下列两个实际请求文件内容未变。先用既有 MCP 图定位函数，再读具体源码并核查索引覆盖。表内是读取时的 HEAD，不代表之后不会更新。

| 项目 | 本轮 HEAD | 实读、远端一致的核心文件 |
|---|---|---|
| browser-use/jev-ultrafast | `1231850a0bf1a0c0341fe408ef1668dbbfdfac46` | `model.py`、`agent.py`、`questions.py`、`snapshot.js`、`docs/performance.md` |
| Ying-Kai-Liao/jev-browser | `e35ab134f65033d29c528132d92bf06e8d6adcb5` | `src/session.mjs` |
| nicobailon/surf-cli | `701dd824046310680c36301beb488cbc876ef302` | `native/semantic-core.cjs`、`native/semantic-cli.cjs` |
| hqman/jev-browser-skill | `37b30fec7c50a646493f11a64edef8b01c6cdb59` | `src/jev-model.ts`、`src/jev-run.ts` |

证据分三层：**源码事实**说明请求和消费者怎样工作；**作者实测**只说明作者公布的任务与环境；**本项目建议**是待验证的迁移判断。README 中的速度或成功展示不作为本项目的效果证据。

## 2. 官方文档回答了什么

### State、题目和依赖

官方建议把支持判断的事实放在 `state`，把判断条件放在 `instructions/criteria`；对象结构用于保留字段含义和关系。它接受文本，不接受图像。官方同时注明主要训练语言为英语，CJK 当前准确度较低；这支持增加语言对照，不能证明本轮失败主要由中文引起。[State](https://docs.typesafe.ai/concepts/state)

每题只处理一个明确判断；问题 ID 不参与推理，所以不能指望 `readback_matches_goal` 这个 key 本身解释读回目的。同一请求的题目彼此独立。**条件式预问可以合批**：若事先已能构造“假设操作为 CLICK，应选哪个 target”，它不需要先拿到 operation 答案；消费者只采纳对应头。若要据前答获取新证据或生成下一组候选，才是真依赖，应另发请求。[Primitives](https://docs.typesafe.ai/primitives)

对本项目的含义：B 的串行方案可以保留；但不能将 ultrafast 的 operation + 条件 target 合批一概判成错误。未来若比较串行和条件 fan-out，应作为独立实验，并保留当前项目对请求用途、冻结材料和新鲜度的约束。

### 适用性、相对排序和 confidence

Choice 的概率在给定选项间竞争；每候选单独判断适用性允许多个同时成立，也允许全部不成立。官方明确 Noul 和 yes/no Choice 的数值不能假定相同，阈值也不能直接迁移；正问与反问不保证互补。精确数值计算应留给代码。[JEV 1.13 已知边界](https://docs.typesafe.ai/model-jaggedness/jev-1.13)

本项目当前的每候选 yes/no Choice 并不违反这个原则：独立的是不同候选的题目，并没有让全部动作在同一个分布里争夺概率。官方推荐 Noul 表达干净的二元判断，但这不证明把现有 Choice 换为 Noul 就会更准；若研究，应另开保持同向语义的单因素实验，并重新评估采纳合同。

`confidence` 是从完整分布计算的统计量，既不是最高选项概率，也不是业务正确率。官方给出低置信停止、补信息/转交等路线，但要求按自身数据和后果选择阈值；例子中的数值不是通用认证标准。[Confidence](https://docs.typesafe.ai/confidence)

官方技能选择 cookbook 同时采用粗排和补充证据后的适用性复核，允许全部拒绝。它公布的 488 条结果使用 `jev-1.12`、特定技能目录和生成任务；目标是建议加载哪个技能，并非页面动作安全或业务完成。其 0.30 门槛不能搬给我们的保存/完成题。[Skill suggestion](https://docs.typesafe.ai/cookbooks/skill_suggestion)

## 3. 四个浏览器项目真正怎么做

### 3.1 jev-ultrafast：当前值、历史和条件目标头

**源码事实。**`choose` 的真实请求是：

```text
state = {
  page: {url, title, text},
  elements: [短索引、标签、操作能力、当前值/选中状态、原生选项],
  recent_actions: 最近10项 {action, kind, text, page_changed}
}
questions.operation = Choice(完整用户 goal + NEXT_ACTION, 当前操作 + DONE/BLOCKED)
questions.<operation>_target = Choice(同一 goal + 明确固定 operation, 该操作兼容的目标)
```

消费者只验证和使用 operation 所选的 target 头。TYPE_TEXT 选中后，另一个生成模型才接收选定字段、页面与历史，产生输入文本。它没有先自动拆出语义子任务树，也没有预先生成我们的 PLAN 备值合同。[请求构造与消费](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L81-L157)

指令明确区分输入搜索词、选中建议项、实际应用搜索以及最终结果；当前已满足字段不重复操作。说明它也使用交互语义规则，并非只靠“简短 prompt”。[questions.py](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/questions.py#L3-L25)

**边界。**`agent.command` 读取并记录概率，但执行路径没有我们的 `.8/.2` 低置信采纳门槛；DONE 可直接将循环状态变为 done，外部 checker 再做结果核验。运行中先消费 decision，再执行；动作记录在后置观察之前写入，避免观察失败抹掉已执行事实。这是防重复/恢复记录经验，不是完整 exactly-once 保证。[agent.py](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/agent.py#L84-L165)

DOM 快照把动作截至前 250 项，另记 omitted_actions；正文截至 6000 字符。这不是语义召回保证，也不能迁入我们已经验证的第 257 项路径。[snapshot.js](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js#L91-L106)

**作者实测。**其 25% 中位耗时下降来自同一航班搜索的三对交错运行，双方各 3/3；主要变化包括减少浏览器往返、改快照和等待，不能归因为问法。计时排除初始导航及事后独立核验；不代表本项目总成本或通用可靠性。[性能记录](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/docs/performance.md#L7-L30)

### 3.2 jev-browser：页面差异和专门完成问题，但门槛宽松

**源码事实。**`decide` 发送 `{page, task:{goal, values?, history, last_change?}}`。同批问 done、done_change、blocked、error、login、irreversible，另问 tool/target/value；后面按已选操作再问下拉选项等。完成题分别引用页面事实、以及页面事实加上一次变化。`runGoal` 采用两道完成题的最大值，并在中间概率且仍有下一动作时补问更严格完成题。[decide](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L184-L223) · [runGoal](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L362-L445)

**可借鉴部分。**完成题使用“要求是否已经达到”的证据，并把上次动作变化带进来；低置信目标返回 ambiguous，完成不确定可返回 likely_done 并明确让调用方核验。延迟内容在首轮没有动作时有一次等待再观察。这些都比把所有状态压成“再问同一道题”更可解释。

**不能直接搬的部分。**默认 `doneAt=.5`、`minTarget=.3`；部分完成确认 `.45` 就返回 likely_done。调用方需要准备 values，没有解决我们的 PLAN 凭空补字段问题。独立 tool/target 不兼容时会改选目标或将 type/select 改成 click。这里含风险判断和多种状态合批，也不符合本项目 Gate 独立的既有约定。[解析与默认阈值](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L226-L245) · [状态消费](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L362-L424)

超过 240 元素或 70000 字符时，先按 DOM 顺序每 30 元素做组摘要，选择累计概率达 .9 或最多四组，再问局部 target。这是基于数量的分层，不是业务 scope 识别；.9 不是候选召回率。上述 `decide/runGoal` 路径未提供“选错组后自动把所有遗漏组重新展开”的保证。[分组源码](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/src/session.mjs#L201-L223)

作者公布 r10 为 40/42 正确、零 false done，但任务集、阈值、人工准备及 oracle 与我们不同；没有本轮复测，不作横向排名。[作者结果](https://github.com/Ying-Kai-Liao/jev-browser/blob/e35ab134f65033d29c528132d92bf06e8d6adcb5/RESULTS.md)

### 3.3 surf-cli：动作与结果分别询问，证据有引用

实际 `providerState` 包含 origin、title、readyState、modals、candidates 和正文 chunks；`chunks.refs` 把正文与控件关联。候选 state 只投影 checked/selected，普通输入 value 没进这一投影，所以它不是一份完整表单读回模板。[state 构造](https://github.com/nicobailon/surf-cli/blob/701dd824046310680c36301beb488cbc876ef302/native/semantic-cli.cjs#L115-L137)

`chooseAction` 从允许的完整动作选择下一步；写操作另问 prerequisite 和相关 evidence。`verify` 则单独问给定 outcome 是否由当前页面证明，并可返回证据 ID；正/负结果分别采纳，剩余返回 uncertain。可借鉴的是 outcome 与 evidence 分离、证据关联和三态消费。它把“完成或无法推进”合成 stop、在动作题混先决条件，这些不应照搬到我们的阶段合同。[chooseAction](https://github.com/nicobailon/surf-cli/blob/701dd824046310680c36301beb488cbc876ef302/native/semantic-core.cjs#L279-L367) · [verify](https://github.com/nicobailon/surf-cli/blob/701dd824046310680c36301beb488cbc876ef302/native/semantic-core.cjs#L203-L228)

本轮只核对实现，没有取得与我们场景、模型配置、验收标准匹配的实测对照；因此这里只引用机制，不引用“效果提升”。

### 3.4 jev-browser-skill：把模型 DONE 与已验证成功分开

`buildQuestions` 用一个 Choice 选择完整 operation:target，并混入 WAIT/BLOCKED/REVIEW/DONE；有正文才提供 DONE，题干要求可见内容证明要求。消费者将其返回为 `done_unverified`。需要文字时返回 `needs_text` 给宿主，并在回复输入前重新校验 document、target、label、role、当前值；它没有自动替宿主完成备值。[问题构造](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-model.ts#L31-L84) · [完成与补值状态](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L280-L317) · [回复新鲜度](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L105-L140)

可借鉴的是状态诚实和补值后重新绑定；不能将 needs_text 当作自动任务已闭环。源码中的搜索、颜色等交互规则也不应进入我们的通用 SDK。本轮没有复测其任务成功率。

## 4. 映射到我们的 20/45：建议与证据界限

下表是基于上述来源的迁移建议，不是已经验证有效的修复。完整通过仍要求独立页面 oracle 与 AgentCore 正常终态同时成立。

| 本轮失败 | 外部机制提供的依据 | 最小可验证方向 | 不应采用的捷径 |
|---|---|---|---|
| 五字段页面已填好，PLAN 却输出 object_state，最后无候选 | 官方要求 literal 条件；surf verify 接收明确 outcome | 在 PLAN 对照中单独验证“只填写”“保存对象”“搜索并选中”终点能否落到正确证据要求；保存用户明确不提交的反例 | 新增含“填写/保存”等业务词的 SDK 规则；靠低阈值兜错终点 |
| 两对象实际均保存，但完成题低置信 | jev-browser 的 last_change；surf 的 evidence refs | 将既有 completion、对象归属、实际读回与最近动作结果组织到完成材料；先测证据补全，不改变阈值 | 点击记录或 toast 直接等于对象正确；取多次完成概率最大值当证明 |
| 搜索已选中仍停滞 | ultrafast 区分文本输入、建议项选中、搜索应用，并提供当前值/历史 | 显式带选中实体读回和观察目的，区分 query 文本与 selected entity；比较相同页面状态下是否减少假未完成 | 仅字符串相等就宣布已选实体；重复输入同一搜索词 |
| 菜单项保存前低置信 | 操作兼容目标头；页面 chunks/模态和近邻事实 | 对冻结失败帧核对候选是否存在、是否缺 owner/模态语境，再单因素补证据；存在性与适用性分开记 | 猜测“非 button 都不能用”；把相对分散等同危险 |
| 创建/丢回执六次未触发创建，PLAN 先虚构缺值 | 外部项目分别依赖调用方 values 或选中字段后生成文字 | 缺口必须能指向用户目标或实际观察到的所需字段；先验证真创建触发，再谈丢回执恢复 | 拿外部预备输入的 demo 当通用 PLAN 已解决；把未触发标成恢复失败 |
| 中途修改六次走虚构 questionId 被拒 | browser-skill 补值走明确 pending 请求并重验页面 | 先通过合法 amendment 入口测试版本切换；明确修改事件与对既有问题的回答不是一个通道 | 删除陈旧回答保护来抬高通过率 |
| 大原生下拉第257项已通过 | ultrafast 前250截断、browser 数量分组均有边界 | 暂不优先做硬剪枝；若测 scope，记录被排除集合、正确候选召回、低置信时扩范围并重观察 | 直接截前N，或将概率累计 .9 称作90%召回 |

确定性的精确值比较、计数可以由代码完成；**对象归属、目标终点、是否需要保存仍属于 AgentCore 的语义决策**。SDK 继续提供通用观察、执行和读回，不添加业务词策略。上表不要求把每道完成题都替换为硬编码规则。

## 5. 建议实验顺序

1. **先修验收入口和终点语义。**保留 45 次历史分母，另开有版本身份的新批次；把“未触发创建/合法修改”与“触发后失败”分开统计。既有 A、模型、阈值保持固定。
2. **证据补全单因素对照。**完成题和动作题分别比较：当前材料 → 加正确 completion/对象读回/最近动作变化。先回放固定帧定位信号，再用真实页面整链验收；冻结留出中的同名多对象、查询未选中、只填不保存、重复提交反例不能参与调参。
3. **语言单因素对照，先确认确有可比较输入。**当前不少题干/条件已经是英文，不能把改写英文当成语言对照。仅在实际 wire 存在可比较的语义说明时测试等义的中文/英文表达；保留页面原文、实体和值，不翻译或重写用户数据。若没有可比较项，此项不优先。官方语言限制是测试动机，实际效果仍需本项目测量。
4. **最后才比 scope 和请求结构。**对已经有充分证据的任务比较串行 B 与条件 fan-out，或可恢复的 scope 收窄。同时统计完整通过、错误完成、错误/重复动作、弃权、真缺值误报、候选召回，再统计调用数、tokens 和完整任务耗时。更高 confidence 与更少请求均不是单独采纳理由。

未发现可直接迁入、已被这些来源证明能解决我们全部 25 次未通过的通用方案。外部最强证据是如何组织判断与保留不确定性；效果结论必须回到本项目同任务、同初态和独立终态证据。
