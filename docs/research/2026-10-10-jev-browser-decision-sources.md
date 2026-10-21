# JEV 浏览器决策：源码证据与迁移边界

研究日期：2026-10-10。通过 agent-reach 的 GitHub/gh CLI 后端读取公开仓库，临时克隆位于 `/tmp/jev-browser-research/`；源码发现优先使用 codebase-memory 图工具，并核对引用文件覆盖情况。本次没有运行外部仓库代码、测试、模型或付费 API。代码能证明分支存在；作者报告只代表其公开实验，不能作为本项目验收。

## 范围与版本

当前 awesome 列表以 [`39ac1159932847a116fcb4ff9bfdab863fc16466`](https://github.com/yibie/awesome-jev/blob/39ac1159932847a116fcb4ff9bfdab863fc16466/README.md#L307-L370) 为准。它自己说明收录不等于代码质量或运行可靠性背书。Ying-Kai-Liao 的项目是历史比较对象，**不是这次列表中的同名 jkudish/jev-browser**。

| 仓库 | 核对 SHA | 定位 |
| --- | --- | --- |
| browser-use/jev-ultrafast | `1231850a0bf1a0c0341fe408ef1668dbbfdfac46` | 动态 DOM 候选，operation/target 并行选择 |
| Ying-Kai-Liao/jev-browser | `84745e9059916ddf177e6abbe624d1659071e717` | 调用方给单步目标和值；完成/动作冲突仲裁 |
| chy4pro/jev-for-chrome | `d5c24de556ade0f0a9c7a4c6ebb9dab305e4209e` | ultrafast 扩展，加入 goal_done/stuck 交叉询问 |
| ZihuaEvan/GUI_JEV | `f27dde3e4d7eeca2fdc3e6e100f9a664abbfb884` | 图像区域候选选择与拒选；不执行 GUI 动作 |

## 1. ultrafast：选动作与选目标分头，仍不解决“完成后还行动”

**实际接口。** `state` 是 URL/title/text、当前元素表、最近十次动作及 `page_changed`；`operation` 从当前支持的 CLICK/TYPE_TEXT/SELECT、控制动作及 DONE/BLOCKED 中选择。每类动作另有一个目标 Choice，只提供兼容目标。它们在同一次请求中推测式并行，执行时只消费被选 operation 对应的 target。不是先由 JEV 生成任意 tool JSON，也不是多个头各自执行。[model.py:48–148](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L48-L148)

**文字生成单独负责。** TYPE_TEXT 被选中后，小语言模型根据 goal、field、page、history 生成严格 `{text}`；空值、异常格式不输入。执行器不猜字段值。这支持“JEV 选择 / PLAN 或文字模型生成”的边界，不支持让 JEV 自由补内容。[model.py:151–193](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L151-L193)

**完成、置信度与重复。** 已读 `choose`/`command` 中，概率会校验候选集合、数值、归一和 argmax；没有基于低 confidence 的拒绝执行门槛。DONE 只在页面仍新鲜时直接把运行置为 done，控制器没有独立的 goal verifier；README 明说 DONE 仍需独立结果验证。动作在变更前消耗一次，先记执行再观察，避免 stale retry 双击；连续三次非 WAIT 动作均无页面变化才 blocked。这些是机械一致性保护，不证明任务语义正确。[model.py:30–45](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L30-L45)、[agent.py:85–158](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/agent.py#L85-L158)、[README:118–126](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/README.md#L118-L126)

**证据边界。** 作者公开三个重复的单一航班任务、维基百科与本地酒店样例，并明确不是通用可靠性 benchmark。不能因为它速度快，就把五选一路由中混入完成状态的形态视为已证明正确。[README:118–126](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/README.md#L118-L126)

## 2. Ying：最直接处理 done 与 action 相互矛盾，但含不可迁移捷径

**实际接口。** 调用方给一个 goal 和 `values` 候选；state 包含 page、task、history、last_change。每轮同时问 `done`、`done_change`、blocked、error、login、irreversible、tool，必要时问 value、target。前两个完成判断分别看当前页和当前页加变化，宿主取最大值。JEV 从调用方提供的 values 选择，不能生成新值。大页面先选择连续元素组，再选择组内目标。[session.mjs:276–315](https://github.com/Ying-Kai-Liao/jev-browser/blob/84745e9059916ddf177e6abbe624d1659071e717/src/session.mjs#L276-L315)

**冲突处再问窄问题。** 执行过动作后，完成概率处于 `[doneAt,0.85)` 而 tool 还建议行动时，单独询问“goal 是否全部完成，不再需要任何后续动作”。确认值 ≥0.65 才 done；0.45–0.65 返回 `likely_done`，让上层 check/snapshot。无动作但软完成时也返回 likely_done。目标概率不足默认 0.3 返回 ambiguous；同页同动作第三次、重复动作块会返回 stuck，携带候选和 page_text，而不是盲目重试。[session.mjs:454–518](https://github.com/Ying-Kai-Liao/jev-browser/blob/84745e9059916ddf177e6abbe624d1659071e717/src/session.mjs#L454-L518)

**与当前问题相关的作者记录。** NOTES 报告：错误的 last_change 把已录入值表示为 removed，丢失重复词，导致又输入相同 todo；修正成 changed、保留短语和邻接行上下文后，该例 5/5 不再重复输入。作者也报告正确与错误完成样本的确认概率重叠，不能靠单阈值分开；多个有序子目标证据消失时，单长目标会失败。这是定位“观测/变化描述失真”的线索，不是本项目已得到相同根因的证明。[NOTES 设计与迭代记录](https://github.com/Ying-Kai-Liao/jev-browser/blob/84745e9059916ddf177e6abbe624d1659071e717/NOTES.md#L138-L178)

**不要照搬。** 代码存在“done 中等、复核仍否、下一动作 irreversible”便返回 `done` 的分支；这是把“停止以免越界”混成“目标完成”。本项目应保留未决/待授权状态，不能因 Gate 阻止动作就写成完成。它把两种完成问法取 max 也只是提高召回的策略，不能视为独立证据或通用最佳法。[session.mjs:467–493](https://github.com/Ying-Kai-Liao/jev-browser/blob/84745e9059916ddf177e6abbe624d1659071e717/src/session.mjs#L467-L493)

**结果口径。** 作者 r10 报告 40/42 correct、0 false done，但“correct”包括预期失败状态，且两个未过项之一是加到 2/3 就返回 likely_done；因此不是 40 个完整业务任务全部自主完成。结果已明确区分 done 与 likely_done，值得沿用这种诚实状态。[RESULTS:3–15](https://github.com/Ying-Kai-Liao/jev-browser/blob/84745e9059916ddf177e6abbe624d1659071e717/RESULTS.md#L3-L15)

## 3. Chrome：多问一个完成头有价值，但既不独立于模型，也不等于验收

**实际接口。** ultrafast 的 operation/target 外，同次请求增加 `goal_done:Noul` 和 `stuck:Noul`。state 增加动作 outcome、访问 URL、运行步数。两道 Noul 不消费 action Choice 的输出，但仍用同一个模型、同一份观测，不能叫独立 oracle。[action-space.ts:119–188](https://github.com/chy4pro/jev-for-chrome/blob/d5c24de556ade0f0a9c7a4c6ebb9dab305e4209e/src/shared/action-space.ts#L119-L188)

**控制器处理。** DONE 被选中但 goal_done <0.5，下一次暂时移除 DONE 并加反馈；BLOCKED 与 stuck 冲突也可复核。终止选项 confidence <0.5 时等一轮再看，重复相同终止选择可结束。这个分支是“不充分完成证据时阻止早停”，不是“goal_done 很高时自动禁止继续输入”；因此不能直接解决我们完成后仍选 execute 的逆向冲突。普通动作/target 在已读执行分支只校验格式并记录 confidence，没有同等低置信阻止动作门槛。[agent.ts:446–525](https://github.com/chy4pro/jev-for-chrome/blob/d5c24de556ade0f0a9c7a4c6ebb9dab305e4209e/src/background/agent.ts#L446-L525)

**重复处理。** 既检测连续无变化，也记录同名动作在短窗内的重复，因菜单开关即使每次改变 DOM 也可能循环。失败两次的目标会在有替代目标时从候选中隐藏，先发 warning，达到预算则 blocked。这个策略可作实验，但不能把同 label 等同同业务对象；列表多行、滚动、重复输入的合法情况必须区分。[agent.ts:359–427](https://github.com/chy4pro/jev-for-chrome/blob/d5c24de556ade0f0a9c7a4c6ebb9dab305e4209e/src/background/agent.ts#L359-L427)、[action-space.ts:100–111](https://github.com/chy4pro/jev-for-chrome/blob/d5c24de556ade0f0a9c7a4c6ebb9dab305e4209e/src/shared/action-space.ts#L100-L111)

**公开轨迹中的反例，比宣传数字更有用。** 报告名为 13/17 passed，但：

- 航班任务达到步数预算而 blocked，仍标 verified=yes；这不能满足本项目“正确结果且正常结束”的合同。[报告:5](https://github.com/chy4pro/jev-for-chrome/blob/d5c24de556ade0f0a9c7a4c6ebb9dab305e4209e/docs/e2e-suite-2026-09-19.md#L5)
- Wikiracing 明确要求只使用页面链接，轨迹却先 TYPE_TEXT 搜索，仍标通过。由此可直接看出该 oracle 未覆盖全部路径约束。[报告:74–81](https://github.com/chy4pro/jev-for-chrome/blob/d5c24de556ade0f0a9c7a4c6ebb9dab305e4209e/docs/e2e-suite-2026-09-19.md#L74-L81)
- 搜索 Attention Is All You Need 最终打开另一篇论文，DONE confidence 87%、goal_done 51%，报告如实记为失败。多头和门槛没有消除语义错误。[报告:141–152](https://github.com/chy4pro/jev-for-chrome/blob/d5c24de556ade0f0a9c7a4c6ebb9dab305e4209e/docs/e2e-suite-2026-09-19.md#L141-L152)

## 4. GUI_JEV：有拒选的封闭选择，不能当浏览器任务成功证据

**实际接口。** TypeSafe 路径先由与 goal 隔离的视觉模型描述栅格，再把 goal、crop、tile descriptions 交给 JEV；Choice 只有 tile IDs 与 `NO_MATCH`。问题要求缺证据、冲突或均分时拒选，完全没有自由坐标生成。[jev.py:57–100](https://github.com/ZihuaEvan/GUI_JEV/blob/f27dde3e4d7eeca2fdc3e6e100f9a664abbfb884/src/jev_gui/jev.py#L57-L100)

**本地门槛。** 校验候选全集、有限数值、概率和、argmax；再看 NO_MATCH、top probability、top-two margin、derived confidence，任一不够便拒绝。它展示了“类型合法”和“可执行信心”是两层，但默认阈值未经校准，不能抄数字当保证。[models.py:117–137](https://github.com/ZihuaEvan/GUI_JEV/blob/f27dde3e4d7eeca2fdc3e6e100f9a664abbfb884/src/jev_gui/models.py#L117-L137)、[harness.py:426–435](https://github.com/ZihuaEvan/GUI_JEV/blob/f27dde3e4d7eeca2fdc3e6e100f9a664abbfb884/src/jev_gui/harness.py#L426-L435)

**范围限制。** 该项目只输出定位点和框，不截图、不点击。公开 9/12 是本地 OpenJev 0.8B 的 ScreenSpot smoke，OpenJev 不是 TypeSafe JEV；TypeSafe 网关 live smoke 未执行。不能用它支持“JEV 浏览器执行成功率”。[README](https://github.com/ZihuaEvan/GUI_JEV/blob/f27dde3e4d7eeca2fdc3e6e100f9a664abbfb884/README.md#L93-L120)

## 对本项目的建议：待验证假设，不是新产品合同

1. **先解决完成/动作语义混淆，再扩工具。** 保持当前先选工具、再组参数的职责，但在 AgentCore 中显式表达“所需结果当前是否已成立”“还缺哪个证据”；执行建议与完成证据冲突时进入窄复核/PLAN，不能靠五个互相有交叉含义的标签强制投票。Ying 的冲突复核可作为消融候选，Chrome 的仅阻止早停不能单独修复完成后仍输入。
2. **把正确 readback 变成下一轮能读懂的完成证据。** 传递对象身份、字段当前值、上次动作结果、变化前后、目标约束；区分节点消失/列表重绘与值被删除。SDK 只观察和机械读回；是否满足业务目标由 AgentCore/JEV 判断。先用已失败样本检查 state 是否丢失语义，再改题目/阈值。
3. **重复不是只数相同工具。** 分开记录同观察无效果、状态来回、相同提案未执行、已确认值又被建议输入。通用 SDK 可保障一次消费/新鲜度/动作账本，业务级“此目标已满足不应重做”属于 AgentCore。Chrome 按 label 压制候选不适合直接下放 SDK。
4. **保留拒选与有信息的回退。** target 无合适候选、证据不足、生成值缺失分别回报告原因；可以重观察一次、请求 PLAN 缩小/补充目标，必要时让用户决定。低置信不能靠 lowering threshold、把 no_match 映成第一个动作或强行将候选补满来掩盖。GUI_JEV 的 margin/NO_MATCH 适合被测试，不是自动可靠性保证。
5. **试验用完整结果作 oracle。** 至少保留：入口低置信但页面可操作；字段已正确仍建议输入；已完成仍有可点按钮；同标签不同对象；合法连续滚动；先输入未提交；局部完成但全局未完成；约束不满足却结果 URL 正确。同时记录额外动作、自然结束、错误终止、全部模型调用/耗时；不能仅比较“Choice 选对”或“字段最终正确”。

不建议：把 DONE 和提交动作并成“成功”；把 Gate 拦截记为 done；把同模型不同问法称独立验收；把 max(done,done_change) 或某仓库门槛直接固化；将 JEV 用作字段内容生成；把业务词、风险词或目标完成判定塞进 SDK。以上均是基于源码与本项目职责约束的迁移判断，尚未取得本项目实验支持。

## 本次检查记录

- 引用代码均固定到上述 SHA；图索引对所引代码文件未记录解析缺口，仍以直接源码为准。Chrome 的 `docs/` 被索引排除，已直接读取报告。
- 外部仓库未执行、未安装依赖、未调用模型；README/RESULTS 中的实验数字均为作者报告。
- `agent-reach check-update`：本机 v1.5.0，工具报告已为最新；未更改安装。
