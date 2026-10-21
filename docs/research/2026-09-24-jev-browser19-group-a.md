# Browser & computer use 19 项研究：A 组 6 项源码证据

日期：2026-09-24。范围：只读核查下列 6 个仓库当前 HEAD 的核心 JEV 调用链；不是全面安全审计，不执行下载代码，不调用模型、不验证作者性能。源码按 commit 固定，原始文件留在 `.logs/research/browser19-a/`。先索引 `research-browser19-a` 再图查询并读源码，所引核心代码 coverage 为 metadata_match/no_recorded_issue；文档直接读取。图覆盖是尽力而为信号，不证明没有遗漏。

## 版本和适用对象

| 项目 | 固定版本 | 实际角色 |
|---|---|---|
| surf-cli | `f7792899abfac4eaa83929a443cf49d011d4a471` (2026-09-23T06:28:07Z) | Chrome CLI 的可选有界语义控制器 |
| webctl | `6ded9629943d3a7e7376e29e67eae0967e2878c3` (2026-09-23T19:05:17Z) | 搜索结果/正文筛选，不是页面动作 Agent |
| fast-browser-use | `59f28463f29020925e006a99f67e40949fc02218` (2026-09-21T02:48:06Z) | 借鉴 JEV 范式的本地 Qwen 决策器，不调用 TypeSafe |
| jev-use | `b22e568adf110eeb64f89bf4d731a69d23c461dc` (2026-09-21T23:08:58Z) | macOS AX 桌面控制器，默认 JEV 循环，可选 LLM 规划 |
| playwright-recast | `398fe1b620ffcadcb5e444cb898eec65251517e1` (2026-09-18T07:30:27Z) | 视频导演/渲染库，另含可配置浏览器演示 PoC |
| jev-browser-skill | `37b30fec7c50a646493f11a64edef8b01c6cdb59` (2026-09-22T13:28:28Z) | 宿主 Agent 可调用的浏览器自治 CLI |

## surf-cli：逻辑候选合并值得借鉴，默认仍有截断与高门槛

- **观测/候选**：来自浏览器 DOM 与可访问角色；去除失效/不可见及重复节点，再取前 64 个候选。状态优先放交互状态、关联上下文，再放正文块；48 块/约 24 KiB 上限超出时先弹出块、再弹出候选，同时记录 omitted。不是语义召回保证。[源码](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/src/content/accessibility-tree.ts#L168-L239)
- **逻辑身份**：`buildLogicalCandidates` 按同源目的地与语义上下文合并导航表示（例如同一卡片图片/文字）；仍保留 concreteCandidates，选择后落到真实 ref。不能把所有同名按钮合并。[源码](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-cli.cjs#L180-L226)
- **候选生成/内容**：`semantic.act` 由代码构造滚动/等待、导航、点击、输入槽×可编辑字段；不同动作类别轮转分配总量预算。值来自调用方 input slots，JEV 只选 slot，不生成文本；这个实现仍有字段×值组合，不应照搬到我们多明细填单。[源码](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-cli.cjs#L377-L483) [源码](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-cli.cjs#L489-L499)
- **请求/采用**：`find` 是 candidate+none；`chooseAction` 是 action+stop，写动作另问 prerequisites 和 evidence；`verify` 单独判断结果。阈值按用途不同（find .7、普通写 .95、显式单 ref 写 .65），是作者策略，不是准确率保证。state 是 origin/title/readyState/modals/candidates/chunks，保留状态信息但不含输入值。[源码](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-core.cjs#L3-L27) [源码](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-core.cjs#L179-L227) [源码](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-core.cjs#L279-L367) [源码](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-cli.cjs#L123-L137)
- **技术失败≠低置信恢复**：`runBrowserSemantic` 仅对 `provider_invalid_response` 至多再试一次；若动作数>18，先对区域做筛选，保留最多 2 个相关区域中的动作。低概率/前置条件不成立走 stopped，而不是自动扩大观察；先前执行的写动作也会从后续候选排除。这些强限制与我们当前诉求有冲突。[源码](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-cli.cjs#L588-L628) [源码](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/native/semantic-cli.cjs#L331-L364)
- **证据强度**：所读 `test/eval/real-jev.mjs` 只是 3 个静态例子的真实 API 评估入口，检查 find/filter/verify；存在脚本不等于已经有公开的端到端成功率。[源码](https://github.com/nicobailon/surf-cli/blob/f7792899abfac4eaa83929a443cf49d011d4a471/test/eval/real-jev.mjs#L18-L47)
- **适配判断（本研究推论）**：复用逻辑对象去重、候选类型配额、显式 omitted 可观测；不要照搬前 64、固定 .95、重复写永久剔除或把前置业务策略塞进 SDK。

## webctl：最有价值的是请求预算与失败分块，不是浏览器操作

- **JEV 角色/观察**：搜索提供者生成结果，JEV 对 query+goal+单个 result 做相关性 Score 或 Noul；默认每结果请求，并发可控，亦支持 batch。JEV 不操作 DOM。后续可抓取页面并筛选文本；摘要重写由另一个一般生成模型承担。[源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/qualify.go#L28-L85) [源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/qualify.go#L305-L363) [源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/summarize/summarize.go#L1-L12)
- **切片**：每正文块带前块尾部作为 orientation，输出只保留本块。请求按预计 token 和题数切批（24k token、最多 24 块，批并发 4）。成本估计明确考虑 state 与问题中重复出现的文本。这不是把整页任意删短。[源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/chunks.go#L16-L49) [源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/chunks.go#L107-L127) [源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/cmd/webctl/cli/search.go#L715-L722)
- **技术失败恢复**：只有明确 size 类 HTTP 错误才递归二分重试，其他失败不盲目重复；失败批登记 unjudged，调用者保留这些内容，全失败保留全文。[源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/chunks.go#L90-L102) [源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/chunks.go#L209-L247) [源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/cmd/webctl/cli/search.go#L677-L712)
- **不能过度美化的缺口**：上述保留只覆盖登记的批失败。所读 `filterChunkRange` 在 HTTP 成功却缺题/答案类型解析失败时留下 nil，并返回成功；调用方只保留 `unjudged` 或非 nil 且 Yes 的块，因此该路径会丢掉没有有效判断的块。是静态源码推导，未运行复现。普通 Noul Yes 使用 .5 切分，也没有“不确定一律保留”。[源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/chunks.go#L250-L257) [源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/cmd/webctl/cli/search.go#L700-L709) [源码](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/internal/jev/types.go#L151-L160)
- **作者效果证据**：EVAL_REPORT 提供 29 个搜索案例及手工垃圾域名标注，另由 JEV 审查主题覆盖；说明阈值曾由这些结果调优，且搜索结果会漂移。不能将这个数据当页面动作精度或独立模型评估。[作者评估](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/docs/EVAL_REPORT.md#L5-L46) [局限](https://github.com/dorkitude/webctl/blob/6ded9629943d3a7e7376e29e67eae0967e2878c3/docs/EVAL_REPORT.md#L157-L162)
- **适配判断**：对我们的 SCOPE_TOO_LARGE，优先借鉴“预算构造→仅大小失败切分→记录没问到的内容”。要补齐逐题缺答状态，且不能把并行评估不同静态文本的方式直接当动态 DOM 分区执行器。

## fast-browser-use：本地离散动作实验，不是 TypeSafe 接入效果

- **能力边界**：官方仓库设计文档明确不调用 Jev/TypeSafe。它用 Qwen 本地下一 token logits 给合法动作编码打分；所谓 reverse engineering 是作者对范式的复刻，不能证实 JEV 内部实现，也不能把其性能归给 JEV。[设计](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/docs/design.md#L3-L6) [动作编码](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/docs/design.md#L61-L74)
- **观察/候选**：HTML/ARIA DOM 读取；候选是完整 `(operation, element, observed option)` 元组，避免独立字段答案拼成不成立的动作。选择题中不得生成 selector；填入文本另用同一个本地模型生成。[源码](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/docs/design.md#L61-L74) [源码](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/fast_browser_use/agent.py#L138-L155)
- **state/规划**：默认完整目标，不生成 plan；可选 checklist。`choose` 保留正文前 2400 字、最近 6 次动作、当前字段值与候选表。可选子目标完成检查只看当前子目标及已触及字段；默认把 DONE 放进同一个动作选择。候选超过单 token labels 就报错，没有在此路径自动做语义分层。[源码](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/fast_browser_use/model.py#L392-L499) [源码](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/fast_browser_use/agent.py#L99-L109)
- **采用/恢复**：得分是候选集合内相对偏好，作者明确不是校准成功概率。执行前检查 freshness；失效后重新观察；执行记录先于读回，防止读回失败抹去已执行事实。填写前可以复用相同 context 的 pending text。[源码](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/docs/design.md#L94-L112) [源码](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/fast_browser_use/agent.py#L65-L80) [源码](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/fast_browser_use/agent.py#L142-L180)
- **效果证据**：公开 generality.json 为作者本地 Qwen 演示，明确每项一次、不是成功率估计；不代表 JEV 云 API。[作者原始报告](https://github.com/APUS-AI-Lab/fast-browser-use/blob/59f28463f29020925e006a99f67e40949fc02218/docs/generality.json#L1-L14)
- **适配判断**：值得借鉴完整动作元组、不同问题定向证据、执行/读回失败分账。对当前项目无需为了借鉴再引入本地模型栈，也不应复制默认 DONE 混选来替代我们已分离的状态判定。

## jev-use：AX + JEV 自主循环，但代码里已有词表和样例修补

- **观察/角色**：macOS Accessibility 树提供控件、label/value/位置/能力，不给 JEV 截图。主入口默认 runCycles；只有配置 OpenRouter 且启用 Planner 才先做一次有序动作计划，规划与首次采样并发。两条实现路径都存在，不能只用 README 一句“JEV only”描述全部。[源码](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/README.md#L44-L59) [源码](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevDesktop/JevDesktopApp.swift#L427-L468)
- **内容来源**：纯 JEV 循环为输入字段选择 type_target，并用 type_from/type_to 选择用户原句的首尾词位置，再由代码提取连续片段；不支持任意新内容创作。可选 Planner 返回 text 字符串与动作步骤，system prompt 包含明确操作词汇和 few-shot。[源码](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevDesktop/JevDesktopApp.swift#L730-L743) [源码](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevCore/Decision.swift#L240-L258) [源码](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevCore/Planner.swift#L50-L76)
- **state/剪枝**：循环请求包括 goal、当前 app/window、elements、available apps/folders/sites/menus、最近 10 个动作及结果。按 operation 分 target heads、一次请求做 speculative 判断。toolbar 是否加入候选由英文词表控制；数量超限时把包含目标词的 labels 放前面再截断；menu 也有关键词筛选。这能压缩，但可能误剪，不符合我们避免业务/坏例定向规则的原则。[源码](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevDesktop/JevDesktopApp.swift#L699-L777) [源码](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevCore/Decision.swift#L240-L287)
- **采用/恢复**：输入目标为 none 或 create_first 时，代码把 TYPE_TEXT 换成 MENU/CLICK 中更高分动作；屏幕读不到时，DONE/BLOCKED 会先重读两次；普通 target.confidence 门槛 .2、所谓破坏操作 .6（按 quit/delete 等词表识别），低置信请求用户澄清。Return .5 门槛直接引用约 13 次日志经验。这些是作者特定启发式，不是普遍最优。[源码](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevDesktop/JevDesktopApp.swift#L785-L864)
- **另一路大集合处理**：`JevClient.decide` 把候选拆成不超过 251 的组，每组选一个，再让赢家比较；孤立赢家不重复询问。主 runCycles 使用另一份截断逻辑，不能说主循环天然使用这个锦标赛。[源码](https://github.com/savka777/jev-use/blob/b22e568adf110eeb64f89bf4d731a69d23c461dc/Sources/JevCore/Decision.swift#L80-L174)
- **效果证据/适配判断**：README 的 0.3–1.5s 是作者陈述，本轮没有独立跑分。借鉴 AX 事实、动作后结果进入 history、读取失败不等于完成；不要复用英文词表与代码强行换动作，也不要把连续原句提取当填单自由内容生成方案。

## playwright-recast：独立完成断言清晰，但 PoC 强依赖调用方备值和范围

- **先分用途**：生产库的 JEV provider 面向视觉导演决策；浏览器自治是 `demo/jev` PoC。后者由 scenario 给出 goal、允许输入值、root selector、精确完成断言、step/置信预算。JEV 不看图像，只选 JSON 菜单。[源码](https://github.com/ThePatriczek/playwright-recast/blob/398fe1b620ffcadcb5e444cb898eec65251517e1/src/director/providers/jev.ts#L30-L54) [源码](https://github.com/ThePatriczek/playwright-recast/blob/398fe1b620ffcadcb5e444cb898eec65251517e1/demo/jev/README.md#L43-L65)
- **候选/内容**：DOM 观察生成具体 click/hover/toggle/select/fill；fill 只在 scenario input label 与控件 label 精确相等、值不同才加入。超过 255 个动作直接报错要求缩 root，不是自适应剪枝；材料由场景配置给出，没有通用 LLM 内容生成链。[源码](https://github.com/ThePatriczek/playwright-recast/blob/398fe1b620ffcadcb5e444cb898eec65251517e1/demo/jev/model.ts#L83-L107)
- **判断/采用**：先选动作，再把已选动作交给第二个请求选择 framing/highlight/hold；这清楚地区分依赖问题必须分轮、独立问题才并行。低动作 confidence 终止，低相机 confidence 用保守默认。实际完成通过指定元素的精确文本断言，模型说成功不算。[源码](https://github.com/ThePatriczek/playwright-recast/blob/398fe1b620ffcadcb5e444cb898eec65251517e1/demo/jev/README.md#L45-L51) [源码](https://github.com/ThePatriczek/playwright-recast/blob/398fe1b620ffcadcb5e444cb898eec65251517e1/demo/jev/model.ts#L57-L81)
- **效果证据**：README 明确 `--mock` 是脚本模拟，不评价 JEV 能力；所读文档和测试入口不能被当成真实运行结果。[源码](https://github.com/ThePatriczek/playwright-recast/blob/398fe1b620ffcadcb5e444cb898eec65251517e1/demo/jev/README.md#L35-L41) [源码](https://github.com/ThePatriczek/playwright-recast/blob/398fe1b620ffcadcb5e444cb898eec65251517e1/demo/jev/README.md#L67-L75)
- **适配判断**：适合作为“输入准备充分时局部快速执行”的实验范例和独立验收范例；不能把 exact label/root 配置当普通员工自然语言场景已经解决，也不能把摄像机策略迁入 Gate。

## jev-browser-skill：needs_text 边界最贴近 PLAN 补值，但裁剪很强

- **观察/state**：Playwright DOM 采样，保留 targets 和正文，TypeSafe state 是 page+最近 10 个动作。选择题是具体 operation:target 元组，加 WAIT/BLOCKED/REVIEW/DONE 与可用滚动/Enter；仍混合状态与动作，不是我们已讨论的最终 Dispatch 状态拆分。[源码](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-model.ts#L31-L84) [源码](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-model.ts#L142-L187)
- **剪枝**：可见且命中指针、启用节点；200 targets 上限；记录上下屏部分字段提示。但代码排除媒体、按 URL 模式识别列表导航、排除访问过的 href，另对已选 radio 不再出题。因此不是纯中立页面能力过滤，返回同页/回访等合法任务可能受影响。[源码](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-browser.ts#L120-L234) [源码](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L58-L81) [源码](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L243-L253) [源码](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-model.ts#L49-L50)
- **内容生成契约**：选择 TYPE_TEXT 后返回 `needs_text`，提供 label/role/currentValue/url/targetId/documentId；宿主回复后重新观察，检查文档、目标和值未变，再输入并续跑。JEV 不生成文本，CLI 不在内部调用 LLM。与我们的 PLAN patch 很接近，但每次填值都返回宿主会增加切换；我们应优先复用已备值，只在缺材料时补。[源码](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L95-L128) [源码](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L201-L223) [源码](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L301-L317)
- **采用/恢复**：minProbability 可选，未提供时这段逻辑不按概率自动拒绝；providerConfidence 只是记录。DONE 返回 done_unverified 由 host 核验；stale 时重新观察；3 次无变化终止；其他错误返回 interrupted，说明动作可能已生效而不自动重试。[源码](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L261-L299) [源码](https://github.com/hqman/jev-browser-skill/blob/37b30fec7c50a646493f11a64edef8b01c6cdb59/src/jev-run.ts#L358-L424)
- **效果证据/适配判断**：本轮确认实现契约，未发现本次所读 README/核心路径里可支持一般成功率的结果；不是全仓无 benchmark 断言。借鉴结构化补值请求、重绑校验、done_unverified 的诚实状态；不要复制媒体/列表规则、固定等待、回访剪枝与三次无变化等策略为通用业务限制。

## 横向结论与验证重点（研究推论）

| 目的 | 最值得看的实现 | 我们需要加的验证 |
|---|---|---|
| 减少同一对象的重复候选 | surf-cli logicalCandidates | 同名不同明细不能合并；同目的地不同上下文仍分开 |
| 减少不成立的字段组合 | fast-browser-use 完整动作元组、recast 调用方备值 | 合法 field/value 组合必须保留；不要用字符串相等替代语义绑定 |
| 内容缺失恢复 | jev-browser-skill needs_text/reply | 备值存在不往返 PLAN；补值后页面变化需重新绑定 |
| 处理大请求 | webctl token budget + size-only 二分 | 技术拒绝、逐题缺答、低置信、无匹配必须分账 |
| 局部完成证据 | fast-browser-use 当前子目标上下文；recast 外部断言 | 状态题保留当前值和实际结果，不能仅凭执行过就完成 |
| 降低等待与无效决策 | fast-browser-use 采样稳定、jev-use 不可读重观察 | Loading 与真正无候选区分，读回失败不能抹去已经执行 |

没有一项足以证明“当前我们把 state 变短后就会稳定”。尤其数量硬截断、词面筛选、概率阈值、错误重试，回答的是四个不同问题。建议先用真实 trace 做离线候选/证据对照，保留正确下一步召回与跨对象区分，然后再测 live 端到端成功、总模型耗时/成本与 PLAN 补值次数。Gate 仍独立；上述语义候选组织与恢复置于 agent-core，SDK 只给通用事实与执行，Agent ReAct 基线不受改动。

本轮只读研究完成，未修改业务代码、未重启服务、未执行外部仓库或模型测试。
