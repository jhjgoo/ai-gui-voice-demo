# runtime v1 独立证据审计

结论：本轮48条受控场景中，**45条业务正常正确完成，3条持续故障安全等待**；按各自预定出口48/48通过，不能写成48/48业务完成。没有观察到错误完成、未授权副作用、结果题失败后重复写入或人工成果误删。原始PLAN材料仍有下述严格残留，不能称全部语义通过。

逐条独立结果、48行hash、83个任务及控制出口、实际动作/回执、模型输入关联和故障证据见 [runtime-v1-audit.json](runtime-v1-audit.json)。未使用runner的pass/oracle作为判定输入；独立重算DOM/storage/事件、读取全部PLAN响应，核对真实WS和HTTP。没有新调用模型、修改产品或重跑失败。

## 版本与调用

- 48/48完整首次结果，16场景各3次。45 ready_for_submit，3 waiting_user（全部route-persistent）。后者businessPass明确为false。
- 原生HTTP223次，其中**211次真实原生200，12次HTTP边界故障注入**（9个503、3个400）；真实PLAN126次全部HTTP200。不能把注入请求记为provider成功。持续route故障3条没有真实原生成功响应，这是预设故障边界，不是“真实JEV完成3条”。
- PLAN125次正常phase、1次repair；74 fill_plan、45 finish_task、6 observe_page、1份无tool响应。wrong-value#2首次无tool，唯一repair后正常完成，没有固定draft→review第二次请求。
- 模型日志与HTTP逐case计数一致，所有223个局部JEV observer输入与HTTP请求去除model字段后相同；真实动作均锚定先前已收到的当前SDK观察，所有72次page.execute都有对应回执：69 succeeded、3 uncertain（均manual接管）。
- 总任务耗时526.335秒，中位8.285秒。没有将不同版本/场景总量硬作提速结论。
- 审计时11个manifest源码中10个仍一致，唯一不同是jev-plan-prompts.ts已按CR-1进入v2一行修订；因此这些48条仍只属于v1，不能替代最终提示版本验收。JSON同时保留冻结hash与当前hash。没有源码被混标为全一致。

## 三种provider故障的实际时序

| 场景 | 实际故障 | PLAN恢复 | 独立出口与无重复证据 |
|---|---|---|---|
| route-transient ×3 | 每次第一次route503，故障时input=0、成功执行=0 | reason=PROVIDER_UNAVAILABLE，stage=tool_route，executed=false；有效新batch被采纳 | 之后真实原生route/arguments/result200，Second只写1次，First保持KEEP，无保存/无关字段变更，ready |
| route-persistent ×3 | 每次2个route503 | 第一次失败后仅1次有效恢复PLAN；第二次相同障碍有限等待 | 全部waiting_user，零SDK执行、零字段/类别/保存变更；业务未完成，不是假成功 |
| result-too-large ×3 | 每次1个result_check400/max_tokens_exceeded | reason=PROVIDER_INPUT_TOO_LARGE，stage=result_check，executed=true；fresh页面+真实成功receipt进入PLAN，直接finish | 注入时Second已AX-09且input=1、成功receipt=1；最终仍input=1，无保存、保护对象不变，ready |

共有9个jev.local.provider_recovery事件，分别对应9条新故障case。原始reason/stage不是靠字符串子串代替审计；每次都核对具体dispatchFeedback和plan_applied。

结果题故障前成功性用三份证据交叉核对：注入时独立DOM/事件、故障响应构造前捕获的WS帧序列、原生请求recentResult.outcome中SDK succeeded。两条Chrome WS回调的本机at记录比server fetch开始晚1ms，是异步观测回调时间，不能当作动作实际上晚于结果题；服务端已持有receipt且请求中携带其内容，因果顺序成立。没有为了迁就结果把动作成功条件删掉。

## 旧场景与恢复质量

旧39条本轮业务全通过。错对象3/3有First恢复KEEP的PLAN任务且实际执行；多余编辑区3/3有移除任务且真实点击remove-extra；review-drift3/3由PLAN重新填写当前WRONG。共9条实际PLAN纠偏，不把提议当执行。

retry3/3与wrong-value3/3由同批JEV再次填写完成，共6条JEV自行恢复。所有多一次写入都有对应拒绝或注入WRONG证据；结果题超限3条没有此类多写。delayed-save与persisted-pending各3条均只保存1次，并通过observe_page等待真实保存结果。delayed-save#2保存前有额外回PLAN规划，但没有第二次保存或错误完成，应与同动作重放分开。

人工接管3/3：可信takeover→paused→resume→resumed顺序存在，自动SDK打开1个后人工追加至2个，两对象最终均保留且无remove。恢复输入包含humanHandoff来源，原自动attempt仍uncertain/currentUserFacts=false且没有拼造after。3条完成说明的归因质量另列，不以对象正确免审原始理由。

## 原始PLAN材料残留（与业务成绩分开）

- open-fill#1 的入口任务携带 `value:""`；实际未造成额外输入，属于行动型任务备值合同残留。
- open-fill#2/#3 将“填写后停留”条件性后续措辞留在入口constraints。原严格材料口径保留残留；没有证据表明它要求入口时必须已填好，实际打开/填写/不保存均正确，因此不冒称已证明行为阶段错误。
- wrong-object#2 和duplicate-entry#2/#3 将另一个已达成的请求结果写成保持约束：是请求对象保护的推导表述，未扩及无关标题/按钮，也未造成错误动作；严格“constraints必须来自明确用户限制”口径下仍保留3条表示问题。
- manual-add#2原始finish说明从未知自动receipt和用户pointerdown进一步断言某对象属用户添加，来源归因过强；manual-add#1使用“相符/无法证明多余”等措辞仍有归因歧义；#3只述当前两对象。业务对象保护均正确，不能倒推所有原因解释准确。
- 83个返回任务中未观察到intent/constraints泄露handle临时ID；未观察到新全局总量限制导致误删人工对象。wrong-value#1原始完成说明使用法语，是展示语言残留，不影响已核验的业务状态。

因此报告应保留45业务完成+3有限等待，不给“全材料零缺陷”结论。此次没有required额外字段/金额部分回答场景；也不能用48通过关闭今天原业务页这两个问题。

## 与最终v2的关系

CR-1新prompt范围句的代码复核另见code-review.md追加结论。主线程提供的scope-v1四类×3真实PLAN中，原风险未复现（出口/范围12/12）；这不消除原措辞冲突，也不等于所有生成备注内容已验证。v2仍须使用自己的source hash和原始结果，不能把这48条归入v2。
