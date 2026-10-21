# Browser & computer use：六个 JEV 项目的源码核查（B 组）

日期：2026-09-24。范围：Jev-cu、arc-cua、jev-desktop、ghosthands、computer-use-cache、system1-agents。只读 GitHub 固定提交的源码与作者文档；没有安装、执行外部项目，没有调用模型或复跑性能测试。以下“源码实现”只覆盖列出的主链路，不表示全仓库穷尽审计。

## 版本与取证

- [Sac-Y/Jev-cu](https://github.com/Sac-Y/Jev-cu/tree/52d32ac24e2cea29c63d9d7c4bd6d4c401111f56)：`52d32ac24e2cea29c63d9d7c4bd6d4c401111f56`，提交时间 `2026-09-22T03:08:14Z`。
- [affirmitv/ghosthands](https://github.com/affirmitv/ghosthands/tree/29188609b29a9ffe6f60e981687e51eaa970b9bd)：`29188609b29a9ffe6f60e981687e51eaa970b9bd`，提交时间 `2026-09-18T15:49:04Z`。
- [ThinkFlowLab/system1-agents](https://github.com/ThinkFlowLab/system1-agents/tree/0f0b4c9eca03127875cfdf0d941fbd22c16478a4)：`0f0b4c9eca03127875cfdf0d941fbd22c16478a4`，提交时间 `2026-09-23T06:39:54Z`。
- [rohanarun/computer-use-cache](https://github.com/rohanarun/computer-use-cache/tree/8fcad8aa6c2c27ee24aeb6603677f6203261e5dd)：`8fcad8aa6c2c27ee24aeb6603677f6203261e5dd`，提交时间 `2026-09-20T01:31:16Z`。
- [shhivv/arc-cua](https://github.com/shhivv/arc-cua/tree/6d47ce6c906d7d8586d3553e277c1c3611c4f6af)：`6d47ce6c906d7d8586d3553e277c1c3611c4f6af`，提交时间 `2026-09-22T04:32:04Z`。
- [yikangy873-gif/jev-desktop](https://github.com/yikangy873-gif/jev-desktop/tree/9b02783ed96a81f2529827492de708ca1956c265)：`9b02783ed96a81f2529827492de708ca1956c265`，提交时间 `2026-09-19T08:24:19Z`。

下载证据：`.logs/research/browser19-b/`。先查询知识图谱项目清单，再索引源码快照为 `jev-browser19-b`，用符号检索和 snippet 定位核心实现。覆盖检查显示 `Jev-cu/scripts` 与 `jev-desktop/plugins/jev-desktop/scripts` 被索引器排除，因而直接读源；其余核心 Python/JS 路径无已记录解析缺口。docs 和 README 使用直接读取。这个索引只覆盖本轮下载的源码/文档，不含所有二进制、图片与锁文件。

## 一、Jev-cu：AX 候选选择器，夹带较多场景规则

**实际链路。** Codex CUA 读取完整 AX 文本；`parseAX` 提取角色、label、index；`selectCandidates` 排序取前 40；JEV 同批回答 target、action、done Noul、risk Noul；本地 policy 决定执行、升级或人工确认；CUA 执行后再读完整 AX。JEV 只读文字，不看截图。[候选与上下文][cu-loop] [请求构造][cu-decide]

**剪枝。** 先按 CLICKABLE_ROLES 筛选，再给按钮类 +3、输入框 +2、目标词命中 +4；还给 previous/next month、today、search、toolbar 特定组合加分。label 移除 URL 并截至 120 字符，上下文取窗口头两行、前 6 条静态 text 和焦点行，最多 1500 字符；历史保留 6 项。这不是无业务假设的泛化语义检索，日期、搜索定向加分不能作为我们 SDK 的通用能力。[角色/排序/上下文][cu-loop] [state][cu-decide]

**置信度与恢复。** 默认 target confidence 低于 .3 停止，低于 .5 升级，特定“低风险 app”门槛为 .4；done≥.9 结束，risk≥.2 确认，还叠加敏感词正则与 app 白名单。候选不足 2 个时只重读一次完整 AX；正常 top40 截断只是记录，不会自动逐层补回低分候选。低置信度直接交回，核心循环没有靠扩大候选自行恢复。[policy][cu-policy] [循环][cu-run]

**生成与校验。** `resources` 静态对象或 caller 回调提供文本、按键、坐标，PLAN 也由 caller 注入。target 与 action 同批独立选择，未按 action 能力隔离目标头。可提供独立 verify；未提供时 done Noul 可以直接结束。[执行和回读][cu-run]

**验证证据。** `p0-eval` 是保存 AX 快照上的选元素测试，运行时会调用真 API；它不是完整业务成功率测试。本轮只读该脚本，没有执行，也不把注释中的“P0 实测”当作本轮复现。[评测脚本][cu-eval]

**适配判断。** 值得借鉴“保留显示值和焦点反馈”与 caller 备值；不照搬词面 top40、app 风险名单、目标/action 独立组合、低置信度立即退出。

## 二、arc-cua：最接近 PLAN 下发有界任务、JEV 自主推进

**实际链路。** 外部 Planner 传入 goal、inputs、verification、constraints、max_actions；本地 AX 与 Apple Vision OCR 合并为 DesktopElement；JEV 选择 operation 和相应参数；runtime 检查新鲜度、执行、等待稳定后继续。OCR 在本地识别截图，JEV 接收结构化文字元素，绝非 JEV 直接看图。[OCR provider][arc-ocr] [混合观察][arc-hybrid] [决策][arc-policy]

**剪枝。** modal 激活时 AX 只保留 modal 元素、OCR 只保留中心落在 modal bounds 内的识别项；OCR 重叠候选按置信度去重。动作空间只纳入可见、enabled 元素声明的能力，按动作类型各截前 240 个；输入备值也取前 240 项。但 state 的 elements 仍包含所有可见元素，并携带 candidate_truncation，因此“候选数量下降”不等于“state 按决策精准缩小”。[混合观察][arc-hybrid] [去重][arc-dedupe] [问题构造][arc-questions]

**请求与生成。** 单次请求并行预测 operation、各动作 target、输入 key、拖拽终点、按键等，只读取最终采用操作需要的结果。TYPE_TEXT 的 target 与 input_key 仍在同一批独立预测；这是耦合选择，源码并未证明它们始终一致。文本由外部 Planner 的 inputs 提供，JEV 不生成内容。[问题构造][arc-questions] [响应解释][arc-policy]

**置信度与恢复。** 校验分布有限值、总和、候选集合和 argmax，但所读 policy/runtime 主链没有以 confidence 门槛直接否决下一动作；confidence 主要随 Decision 返回。stale 重新观察，连续不变化默认 3 次 BLOCKED；执行异常、预算/超时/频繁 stale 转 NEEDS_AGENT。TYPE_TEXT 等操作由 runtime 多次观察等待稳定，避免每次轮询都询问 JEV。[分布校验][arc-validate] [runtime][arc-runtime]

**完成校验的边界。** verification 文本是 JEV 的判断依据；独立 verify callback 是可选项，未提供时 `_verify_completion` 返回 True。因此不能把其 SUBTASK_COMPLETE 全部理解为独立验证通过。[runtime][arc-runtime]

**验证证据。** 所读动态问题测试使用合成 DesktopSnapshot，只断言输入和目标头构造。README 的 Spotify/Settings 命令是可运行示例，不是可推广的准确率数据。[测试][arc-test]

**适配判断。** 可借鉴外部计划材料契约、能力驱动候选、结构稳定后再决策；不直接采用前240裁剪或输入值/字段独立预测。我们应保持语义匹配与恢复在 agent-core，SDK 暴露事实，而不是把整个 arc-cua runtime 一并搬进 SDK。

## 三、jev-desktop：受限委托和绑定备值，非任意表单自动发现

**实际链路。** Caller 提供 allowed labels、textSlots、keys、可选 fillGroups、局部 observations 和必需 verify；CUA 完整 AX 在本地解析，只有允许动作对应的元素进入 JEV state，实际 value 留在本地。目标候选已经是 `fill_<node>_<slot>`，字段—备值绑定由 caller 的 fieldLabel 规则完成，避免所有文本槽位无差别与所有字段组合。[动作构造][desktop-actions] [主循环][desktop-run]

**剪枝。** disabled、duplicate、空 label、敏感标识过滤；click 必须匹配 clickLabels，fill 必须匹配 slot.fieldLabel；相等的值不生成填入动作。超过 240 候选抛出 narrow scope 错误，没有自动分层召回。state 只传目标相关元素、checked/selected、filledSlots、布尔观察和最近 8 项历史。这种小 state 成立的前提是 caller 已完成相当多作用域和字段绑定工作。[动作构造][desktop-actions] [主循环][desktop-run]

**采用和恢复。** operation + 对应 target 同批，只验证被选 target；默认 confidence≥.65 且所选 probability≥.70，两者不足都返回 low_confidence。每次 mutation 前重新观察，变化则重新决策，累计 3 次 stale 交回 Codex；连续两次无进展交回；动作失败/超时/回读失败可能导致 poisoned session，要求 inspection 而非自动重放。DONE 仅建议，必须独立 verify；group fill 每次 mutation 都回读，部分失败保留 inspection。[配置][desktop-config] [主循环][desktop-run]

**不应照搬的限制。** runner 使用发送/支付/删除/提交等 consequential 正则将候选推回 Codex；这与我们独立 Gate、SDK 不承载业务判断的边界不同。我们可学习 pair 候选与读回，不复制这套业务过滤。[动作构造][desktop-actions]

**作者测量。** 作者记录一个预备字段组+checkbox+preview 任务：3 次 JEV、6 次变更、10 次 AX 观察，3.949 秒，其中观察 2.157 秒、决策 1.699 秒、动作 .083 秒；明确排除规划/启动，也明确不是受控加速对照。还保留 TextEdit timeout 和 Baidu click timeout 反例。这支持“CUA 观察可能比决策更慢”，不证明通用应用稳定性。[作者验证记录][desktop-evidence]

## 四、ghosthands：JEV 读 DOM、硬件执行，视觉是另外一条路线

**角色划分。** JEV fast lane 由 Safari JavaScript 读取 DOM 元素表，`needs_frame=False`，agent 跳过截图；视觉 planner/grounding 模型另一路提供截图判断或坐标。两条路线不能合并表述成 JEV 视觉能力。[JEV planner][ghost-plan] [agent][ghost-agent]

**剪枝。** 元素中心必须在视口；尺寸、visibility、disabled、elementFromPoint 遮挡检查；名称按 ARIA/label/placeholder 等回退，截 80 字符；同位置去重；除语义控件外尝试捕捉 pointer cursor 的短文本行；最后按 y/x 排序只留前 80 个。原生 select 的 options 最多 40 个，页面 text 最多 1500 字符。这些裁剪可能丢失视口外或靠下的正确目标，所读主链未提供按遗漏数量展开候选的机制。[DOM snapshot][ghost-dom]

**请求与生成。** operation 和 CLICK/TYPE_TEXT/SELECT 目标同批，只有支持目标的操作可出现。输入值先从 goal/playbook 抽取少量字面量，再额外问 JEV 选值或 __WRITE__；无适合值/低概率时小 LLM 写该字段。原生 select 目标确认后，再问 JEV 具体 option；因此并非所有一步操作都只需一次请求。[问题构造][ghost-questions] [字段/选项决策][ghost-value]

**置信度和恢复。** 默认 operation .35、target .15；注释明确多个目标同样合理时概率会分散。这个项目通过额外 commit-label 人工检查控制部分后果，不能孤立借用低阈值。低分与 VERIFY_STOP 进入人工 checkpoint；没有我们期待的自动补观察—补候选闭环。planner 异常会执行一次 Safari 特定恢复（toolbar click/Escape）再重试；并非一般性 PLAN replan。[默认门槛][ghost-config] [planner][ghost-plan] [恢复][ghost-agent]

**重要局限。** `_settled_snapshot` 等待 DOM 表变化和位置稳定，但作者源码注释承认决策请求期间页面仍可能移动，最终点击使用之前坐标。所读 `DONE` 路径直接终止，没有独立 outcome oracle。tests 中有 FakeReader/FakeDecider，不能据此宣称真实跨应用成功率。[稳定等待][ghost-value] [agent][ghost-agent]

**适配判断。** 可吸收“多个正确目标会分摊概率”这个诊断视角及从已选字段定向取备值；不吸收 80 元素硬裁剪、业务 commit 正则、Safari 特定恢复和旧坐标执行。

## 五、computer-use-cache：JEV 判断响应能否复用，不是 GUI Dispatch

**真实作用。** OpenAI-compatible proxy 先精确 cache 命中；未命中、非 streaming 且配置 JEV 时，挑近期缓存响应问“能否原样返回”。JEV 不生成动作或内容，候选响应是先前上游生成的结果；拒绝、低 confidence、超时、格式错、服务错误全部回正常上游生成。[JEV selector][cache-jev] [proxy 主链][cache-server]

**剪枝和 state。** 候选按 mode/model/credential_scope、TTL 过滤，取最近 updated_at 的默认 8 项；整个比较 state 超默认 24000 字符就跳过 JEV。state 包含当前 request 和候选 request+response，不是按 GUI 对象抽取。判定门槛默认 .95 只是 operating default；selected response 原样返回。question 明确要求拒绝实体/值/权限/浏览器状态变化或需要执行、观察的请求。[候选][cache-candidates] [selector][cache-jev] [问题][cache-question]

**适配判断。** 可研究复用稳定 PLAN 材料等独立问题；不能缓存页面动作结论当作该动作已执行，也不能用它解释 JEV 如何剪浏览器候选。其 README 明确 live observation、不可逆工具动作、freshness 敏感工作应 cache:false。本轮不建议把语义缓存放进我们的实时页面执行环。[README][cache-readme]

## 六、system1-agents：多决策模型槽位，浏览器与桌面策略不同

**Browser observation/剪枝。** DOM probe 读取顶层 light DOM，过滤 disabled/不渲染/中心不在视口，最多 250 元素；保留 ARIA 状态、值、dialog/listbox region，命中遮挡时记录 blocked_by。action_space 保留被遮挡元素作为观察行，但不给可执行动作；这直接佐证“观察证据与执行候选应分离”。原生 select option 与 field 合成目标候选；支持 operation、各动作 target 同批。[probe][s1-probe] [action space][s1-space]

**仍有可能误剪的机制。** 两次同 label 点击无 page change 后会隐藏该 label 的 CLICK 候选；判定按 label 历史，不按当前对象完整身份，未在该函数按重新渲染或前置条件改变自动清除；源码注释称等待该 label 的点击产生变化才恢复，而候选已被移除，需格外核对可恢复性。同名对象、重新渲染、先决变化后可能合法重复，不能作为我们跨明细操作的正确通用模板。前250截断也无语义召回保障；probe 的 omitted 元数据没有进入 `build_observation` 的 page/elements/history 三部分。[重复过滤][s1-dead] [观察构造][s1-questions]

**生成与采用。** 可选一次 LLM 从 goal 抽出最多 24 字面值，同批让 JEV 预测 text_value（与 type target 分开）；不匹配则按选定字段调用 LLM，可选提前为最多 8 个字段并行预取。浏览器主循环记录 confidence，但所读链路并未因为低 confidence 自动回退 ReAct；格式坏可重问一次，调用失败 BLOCKED，缺值 BLOCKED，DONE 后 LLM 根据页面生成答案。[decide loop][s1-loop] [值生成][s1-values]

**加速来源。** WAIT 进入页内等待观察，避免无变化重复请求 JEV；可选将执行与下一轮 probe 放在同次 MCP 往返。作者说明 batch 路径跳过 runtime target validation，以 role+label 重找失去 stamp 的节点，因此性能与同一性校验存在取舍，不能只复制更快配置。[主循环][s1-loop] [作者驱动对照][s1-bench-driver]

**Desktop 是另一个更窄策略。** Cua Driver 读 accessibility tree、include_screenshot=False，WindowEnv 只提供 clickable 元素 + done/abstain，所有元素/显示值供 state；具体例子是 Calculator，调用方提供 expect，非 clickable 显示值精确匹配形成独立 score。它不是完整的桌面填单能力，更不能归纳为 JEV 看图操作。[driver][s1-driver] [desktop env][s1-env]

**作者验证。** README 的最高倍数跨多个不同任务；desktop 是单 episode Calculator。Allrecipes 有 3 次 JEV/LLM 对照，端到端含导航和最终答案，但任务只有一个，ratings 被接受为 reviews 的判断口径也写在文档。决策费用仅约千分之一美元，余下主要来自 LLM 备值与答案；缓存命中还显著影响成本。其他系列里 ALFWorld JEV 9/12、LLM 11/12，不能把“更快更便宜”宣称为普遍同等准确。[作者 benchmark][s1-bench]

## 对我们最有价值的横向结论

| 维度 | 从这六项得到的源码事实 | 对我们建议（待验证） |
| --- | --- | --- |
| 感知 | AX、DOM、Apple Vision OCR 提供文字事实；JEV 不承担截图感知 | 先修事实与对象关系，再调 confidence |
| 候选组织 | 多个项目按 operation 拆目标；jev-desktop 提前绑定字段与槽位 | 泛化能力分组可以复用，字段—备值要保持关联 |
| 剪枝 | top40/80/240/250 很常见，但都不是正确候选保留证明 | 不把上限直接当“最佳”；区分不可执行和暂不优先 |
| 输入 | 大量项目仍共享同一大 state；小 state 常依赖 caller 精确限定 | 我们需要按当前问题供证据，不能假定照搬即少 token |
| confidence | 无统一门槛；有无阈值、.15/.35、.65/.70、.95 等不同策略 | 测候选召回、多个合法答案和执行后结果，不对齐某一数字 |
| 内容 | caller inputs/textSlots、按字段 LLM、预取缓存三种来源 | 维持 PLAN 备值，缺内容回 PLAN patch；无需每次点击 LLM |
| 提速 | 减 CUA/MCP 往返、等待稳定、预先备值、组填都影响大 | 分别记 observe/decide/execute/settle/recover 的耗时与成本 |
| 校验 | 独立 verify 有必需、有可选、有仅 policy DONE | Dispatch 子目标读回可自主推进，最终实际结果仍需可验证 |

本轮最值得进一步对照的是 arc-cua 的有界任务接口、jev-desktop 的关联备值候选、system1 的事实/动作分离与逐段耗时；没有哪一个已经证明“极端裁剪+单个 confidence 就能保证准确”。我们不应复制它们的 app/提交/付款词表到 SDK，也不应让 Gate 与 Dispatch 重新混合。

建议后续实验只围绕三条可证伪假设：①保留被遮挡/禁用控件作为证据、仅剔除其动作，能否减少无效重复；②候选显式绑定对象/字段/备值，能否减少低分和串值；③等待目标相关变化并合并安全的观察往返，能否降低 end-to-end 延迟。需要用同名多对象、动态 modal/portal、视口外目标、多个合法下一步和没有合法候选的反例测试。这里仅提出实验方向，未执行。

[cu-loop]: https://github.com/Sac-Y/Jev-cu/blob/52d32ac24e2cea29c63d9d7c4bd6d4c401111f56/scripts/loop.mjs#L15-L153
[cu-decide]: https://github.com/Sac-Y/Jev-cu/blob/52d32ac24e2cea29c63d9d7c4bd6d4c401111f56/scripts/jev-decide.mjs#L54-L213
[cu-policy]: https://github.com/Sac-Y/Jev-cu/blob/52d32ac24e2cea29c63d9d7c4bd6d4c401111f56/scripts/policy.mjs#L6-L103
[cu-run]: https://github.com/Sac-Y/Jev-cu/blob/52d32ac24e2cea29c63d9d7c4bd6d4c401111f56/scripts/loop.mjs#L193-L365
[cu-eval]: https://github.com/Sac-Y/Jev-cu/blob/52d32ac24e2cea29c63d9d7c4bd6d4c401111f56/scripts/p0-eval.mjs#L30-L88
[arc-ocr]: https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/backends/macos_ocr.py#L35-L80
[arc-hybrid]: https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/backends/macos_hybrid.py#L73-L178
[arc-dedupe]: https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/backends/macos_hybrid.py#L530-L563
[arc-policy]: https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/policies/typesafe.py#L74-L179
[arc-questions]: https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/policies/typesafe.py#L181-L319
[arc-validate]: https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/policies/typesafe.py#L343-L359
[arc-runtime]: https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/src/arc_cua/runtime.py#L63-L307
[arc-test]: https://github.com/shhivv/arc-cua/blob/6d47ce6c906d7d8586d3553e277c1c3611c4f6af/tests/test_typesafe_policy.py#L7-L38
[desktop-actions]: https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L63-L160
[desktop-config]: https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L244-L278
[desktop-run]: https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/scripts/runner.mjs#L320-L455
[desktop-evidence]: https://github.com/yikangy873-gif/jev-desktop/blob/9b02783ed96a81f2529827492de708ca1956c265/plugins/jev-desktop/README.md#L65-L88
[ghost-plan]: https://github.com/affirmitv/ghosthands/blob/29188609b29a9ffe6f60e981687e51eaa970b9bd/ghosthands/jev.py#L249-L358
[ghost-agent]: https://github.com/affirmitv/ghosthands/blob/29188609b29a9ffe6f60e981687e51eaa970b9bd/ghosthands/agent.py#L33-L68
[ghost-dom]: https://github.com/affirmitv/ghosthands/blob/29188609b29a9ffe6f60e981687e51eaa970b9bd/ghosthands/dom_reader.py#L15-L131
[ghost-questions]: https://github.com/affirmitv/ghosthands/blob/29188609b29a9ffe6f60e981687e51eaa970b9bd/ghosthands/jev.py#L102-L146
[ghost-value]: https://github.com/affirmitv/ghosthands/blob/29188609b29a9ffe6f60e981687e51eaa970b9bd/ghosthands/jev.py#L372-L437
[ghost-config]: https://github.com/affirmitv/ghosthands/blob/29188609b29a9ffe6f60e981687e51eaa970b9bd/ghosthands/config.py#L28-L38
[cache-jev]: https://github.com/rohanarun/computer-use-cache/blob/8fcad8aa6c2c27ee24aeb6603677f6203261e5dd/src/jev.mjs#L4-L28
[cache-server]: https://github.com/rohanarun/computer-use-cache/blob/8fcad8aa6c2c27ee24aeb6603677f6203261e5dd/src/server.mjs#L418-L455
[cache-candidates]: https://github.com/rohanarun/computer-use-cache/blob/8fcad8aa6c2c27ee24aeb6603677f6203261e5dd/src/server.mjs#L276-L289
[cache-question]: https://github.com/rohanarun/computer-use-cache/blob/8fcad8aa6c2c27ee24aeb6603677f6203261e5dd/src/jev-question.json#L1-L7
[cache-readme]: https://github.com/rohanarun/computer-use-cache/blob/8fcad8aa6c2c27ee24aeb6603677f6203261e5dd/README.md
[s1-probe]: https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/browser/probe_js.py#L130-L246
[s1-space]: https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/browser/action_space.py#L99-L152
[s1-dead]: https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/browser/action_space.py#L74-L107
[s1-questions]: https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/browser/action_space.py#L155-L245
[s1-loop]: https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/browser/decision_model.py#L213-L310
[s1-values]: https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/browser/decision_model.py#L625-L705
[s1-driver]: https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/desktop/driver.py#L192-L215
[s1-env]: https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/s1a/desktop/env.py#L70-L120
[s1-bench]: https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/docs/benchmarks.md#L6-L99
[s1-bench-driver]: https://github.com/ThinkFlowLab/system1-agents/blob/0f0b4c9eca03127875cfdf0d941fbd22c16478a4/docs/benchmarks.md#L101-L113
