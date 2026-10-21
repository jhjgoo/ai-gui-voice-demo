# JEV 原子执行优化验证记录

日期：2026-09-21。状态：首批 A/B/C 实现、回归、真实模型对照与服务重新加载完成。

## 范围

实施依据为 [设计](../superpowers/specs/2026-09-21-jev-atomic-execution-design.md) 与 [计划](../superpowers/plans/2026-09-21-jev-atomic-execution.md)，首批覆盖观察身份、文本／只读下拉连续执行、局部恢复和观测确认。动态行、搜索下拉与完整日期扩展不在本次已实现声明中；自然语言任务缺少可信完整性契约，保留一次最终审核。

## 红灯与修复证据

- 名称／身份：真实 DOM 的 CSS 污染、空值省略、实例混淆与行位置变化，先红后绿。新增可选 instanceId 不改变动作句柄的新鲜度要求。
- 精确确认：`semantic-action-confirmation.test.ts` 初始5项失败（旧 SDK 空值为 unknown，尚无期望值确认）；修复后覆盖6项，含新观察句柄与稳定实例。
- Agent 计数：SDK 只报告 dispatch 的真实写入原计0，错误值却因 satisfied 原计2；两条集成回归先红后绿。延迟回读原少计1，补充关联原决策的去重读回。
- 恢复投影：先验证全页上下文包含无关字段、未保留局部边界，再按原全页 aliases 过滤 owner 与候选；避免局部重新编号造成目标错位。
- 恢复集成：首次局部 LLM 写入精确期望值后仍被旧失败锁住，测试失败；证据摘要补充期望值匹配，并允许共享候选变化产生一次有界重入，回归通过。
- 初次全量单元：641通过、5跳过、3失败，全部为旧 runtime-client 假 DOM 缺 childNodes，已补齐测试替身的 childNodes，未在生产引入 textContent 污染回退；后续全量已通过。保留本次初始失败记录。
- 真实浏览器预演：标准 sibling aria-controls 下拉暴露 owner 缺失与空 readonly 值误读祖先标题，同一真实结构先红后绿；仅在 Document／ShadowRoot 中唯一声明 owner 才建立关联，空 native value 保留。

## 证据边界

单元与受控模型验证不能证明真实 JEV 准确率或收益。真实浏览器脚本为隔离合成 HTML＋真实 SDK／真实模型，不能当作 Maycur UAT 验收。计费缺少缓存分类／单价时只报告 token，不换算费用。

## 实际落地

- typed facts＋operations 替代笼统槽位规划；兼容旧计划测试夹具。文本、原生选择、readonly 下拉打开与 owned option 选择可连续执行，不再每步问全局 next。
- 一次 JEV 请求同时判断独立字段，代码保存验证后的绑定。每次只执行当前可执行动作，按新观察获取新句柄；明确 owner 内唯一精确选项走代码。没有降低原有置信阈值或放宽重复目标校验。
- 局部恢复一次至多提出3动作，编译器仍按结构变化切断批次；每操作最多1次主模型局部恢复、任务最多2次。相关证据变化仅允许有界重入，不相关 revision 不重置预算。耗尽后退出快速通道，不承诺复杂任务全部免主模型。
- 恢复只展示候选、owner 和祖先闭包，保留原整页别名。单动作、批量及效果目标均检查边界，语义动作改写后再次检查；空工具响应和局部“完成”均重新观察，不能从局部视图结束整单。
- instanceId 区分 DOM 实例和短期句柄；rowContext 从行内静态业务文本提取并排除输入控件，包含普通文本与静态 ARIA gridcell。虚拟行内容改变后失效绑定。CSS 隐藏结构不算已打开区域。
- “changed”不再等于写入成功。目标精确值、document／instance／owner 与行上下文一致才确认写入；延迟回读关联原 decision/request，避免漏计、重复计和跨行误归因。

## 审查闭环

独立审查发现并修复：异 owner 投影误烧恢复预算、恢复目标指向已完成字段、局部动作猜全页句柄／别名、语义改写越界、空 tool 响应提前完成、隐藏区域提前完成、span/gridcell 虚拟行沿用绑定及延迟读回跨行误计。对应问题均建立先红后绿回归。最后复查在本轮范围未留下可操作问题；不是整个脏工作区的审查结论。

## 真实 Chrome＋真实模型对照

脚本：[benchmark-jev-browser.ts](../../scripts/benchmark-jev-browser.ts)。真实 SDK、DOM 事件和 AgentCore，中文5字段：标题、精确小数金额、3个声明 owner 的只读下拉。没有 DemoPageAdapter；最终 oracle 直接读 DOM 值。每对轮换 Agent/JEV 顺序；均为 deepseek-v4-flash、thinking=false；JEV 按已配置提供商调用。完整计入备值与最终审核，保留所有失败和未知用量。

主评估在 15:34–15:36 执行，3对共6次，全部正确、全部停在待提交状态、无超时，名称污染为0：

| 指标 | Agent | JEV 模式 |
| --- | ---: | ---: |
| 第1对耗时 | 16.325s | 6.194s |
| 第2对耗时 | 16.998s | 6.391s |
| 第3对耗时 | 14.479s | 6.506s |
| 耗时中位数 | 16.325s | 6.391s（下降60.9%） |
| 每轮主模型调用 | 8 | 2：规划1＋终审1（下降75%） |
| 每轮中途主模型恢复 | 不适用 | 0 |
| 每轮 JEV 请求 | 0 | 1（包含5个字段匹配问题） |
| 3轮总 reported token | 125,481 | 38,305（含全部 JEV token，下降69.5%） |
| 其中主模型 token | 125,481 | 26,909 |
| 其中 JEV token | 0 | 11,396 |

每轮JEV模式确认8个SDK动作：2次输入、3次打开、3次选择。不能将8动作解释为8次JEV API调用：Langfuse中分别为首次JEV决定1、复用绑定4、代码唯一匹配3；3个打开动作的确认是菜单展开，不是字段填写完成，5个字段另由独立oracle验证。

数据：[配对结果](./2026-09-21-jev-atomic-browser-results.json)。原始完整运行、模型日志及远端回读归档到 `.superpowers/jev-atomic-execution/evidence/`，不含环境配置。主评估后的附加边界修复不影响该夹具的成功路径；最终代码另做真实模型抽查，结果在末尾登记。

这是一个夹具上的3对重复，不能估计跨任务成功率、尾延迟或 Maycur 真实业务收益。reported token 跨提供商直接相加仅作资源量描述；没有缓存计费分类和单价，不能据此宣称费用下降69.5%或达成费用门槛。日期、多行明细、异步搜索下拉尚未完成推广验收。

## Langfuse 远端核验

合成数据显式启用内容采集，通过 CLI 从远端重新读取 session `jev-browser-0538132e-520d-4953-a8b9-da1d2ebfe5a4-1-jev`，取得42条 observation：

- `jev.decide` 为 GENERATION，input 包含真实 state、5个 questions 及完整 criteria；output 包含5个实际 answers 与可读 selections。
- `jev.selection` 为 EVENT，逐操作记录 adopted/bound/deferred、origin、target、期望值和采用原因；API返回与执行采用分开。
- 8条 `execution.result` 包含 requestId、decisionOrigin、executor=sdk、readbackId、attempted/sent/confirmed；代码和绑定命中没有伪装成额外模型调用。
- 原始“JEV confirmed=0”空值读回问题已由单元和真实表单同时覆盖。内容采集关闭时继续按现有策略保留摘要，不强制上传页面明文。

远端证据：[Langfuse IO 与执行读回](./2026-09-21-jev-atomic-langfuse-readback.json)。

## 验证与服务加载

- 最终 `npm test`：655通过、5跳过，46文件通过、1文件跳过；没有把跳过计入覆盖。
- 最终 `npm run build`：TypeScript、Vite、IIFE以及2项产物测试通过；保留既有 chunk size warning。
- 定向真实 DOM 新回归：9/9，通过名称清理、合法隐藏标签、空值、实例、row/gridcell与隐藏结构等。
- 最终完整 E2E：136通过、4跳过，耗时2.3分钟；先前失败与修复保留于文末。
- 本地 server watch 已于15:42:25重新启动子进程 PID49778，晚于最后服务器代码修改；8000 `/health` 返回200且 agentAvailable/jevAvailable均true。5173 `/runtime` 返回200；最终 IIFE 构建时间15:43:19。没有把健康检查单独当成版本证据。
- 已打开页面仍持有内存中的旧SDK时，需要刷新页面或重新加载SDK；不在用户未知任务中强制刷新。

## 后续推广门槛

先在真实Maycur目标页复测本次两类失败结构与连续3个下拉，并核对页面实际提交前值、JEV/LLM用途、错误接管、完整耗时和账单。再按设计覆盖日期、多行、重绘/暂停/用户修正各场景。当前保留最后一次主模型完整任务核对；只有引入独立可信任务覆盖契约后才考虑省略。


### 最终代码抽查与首次完整浏览器失败处理

- 最终代码另跑1对真实模型：Agent与JEV均正确、待提交，分别16.067s/6.736s，JEV仍为规划1＋JEV1＋终审1、恢复0。该抽查与回归同时运行，不合并进性能统计。[抽查数据](./2026-09-21-jev-atomic-final-spotcheck.json)。
- 首次完整E2E为135通过、4跳过、1失败。ShadowRoot IDREF关系用例构造了无内容且高度为0的listbox；新增结构可见性规则正确将其排除，无法再用它断言“可见弹层的关系”。仅给该测试的两块弹层添加20px高度，以显式建立原用例所需可见前提；生产逻辑未放宽。随后重跑完整E2E。


### 最终加载核验（15:51）

完整浏览器重跑136通过、4跳过。额外HTTP检查发现原Vite对dist路径保留旧转换缓存，因此“磁盘构建完成＋健康检查”不足以证明浏览器拿到新SDK。已停止本项目旧dev进程并重新启动 `npm run dev`（包括后端、IIFE watch、Vite）：后端PID58181、Vite PID58280，均于15:51:09启动。8000健康接口和5173/runtime均200，JEV可用。

15:51:35再请求 `/dist/ai-page-runtime.iife.js`：返回包含本轮rowContext；去掉Vite附加sourceMap后，HTTP实际代码与当前磁盘IIFE完全相等。产物SHA256为 `0667ae09a88ec528a331afd86f7bf4b2ba8a442c5e626b1c9087b2ba55341be4`。加载证据已归档。用户刷新现有页面／重新加载SDK后可测试本次版本。

最终状态：本次首批范围完成。日期、多行明细扩展、真实Maycur业务成功率与费用推广结论未完成，仍按前述边界保留。
