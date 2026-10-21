# 2026-09-29 JEV 下一步题意、实际状态与 PLAN 契约验证

本轮继续 `jev-decision-input-experiments` 2.4，以及恢复包 PLAN 2.2/观测2.3取证。**参数包仍5/8、对象包4/7、恢复包0/10；菜单完整任务仍失败，不能推广或归档。** 保留原任务编号、阈值、A默认配置、普通Agent和独立Gate。

## 当前改动及业务价值

| 改动 | 原问题与价值 | 当前证据及边界 |
| --- | --- | --- |
| A的candidate_feasible明确判断当前对象的下一次交互 | 避免把展开入口当作必须一次完成整个对象；仍拒绝不同操作/对象 | 固定输入支持率提高，真实菜单第一步6/6；第二步仍失败，不算任务修复 |
| recentAction增加当前SDK实际observedState | 展开成功只说明expanded=true；避免笼统effect:satisfied被理解为任务满足 | 复用目标/对象身份及原版本guard；当前状态已知时用真实谓词替代satisfied，保留resultStatus。2条真实组件E2E验证实际wire与点击链 |
| PLAN评测增加独立范围、整数、长度约束 | schema合法不代表授权生成的值可用；可发现越界、范围表达式和再次索要已授权信息 | 评测checker而非产品金额规则；数值文本拒绝十六进制，允许十进制科学计数法。通过仍为pending |
| 新24开发+8留出契约输入 | 防止只优化已见名称case；检查只填终点、对象定位、精确值、途中修改、授权生成 | 用例预先编写；模型结果有失败，不能用结构通过包装语义通过 |

改动落点：`src/server/jev-fill-controller.ts`、既有评测脚本/测试；没有新依赖、模型路由器、业务词表或提示词例题。沿用前轮PLAN角色提示候选，本轮未改PLAN prompt、SDK、普通Agent、Gate或provider配置。`after/`保留当前文件，`before/`及三个`*-before`文件保留本轮前文件；manifest记录相邻轮身份。

## 真实完整任务

均由原自然语言入口调用真实PLAN、Typesafe JEV及Playwright/SDK执行，不注入完美material。独立oracle检查对象数量、内容和用户终点。

| 运行 | 结果 | 实际链与意义 |
| --- | --- | --- |
| `browser-menu.json`，A，2种菜单实现各3次 | **0/6** | 每次1 PLAN、2 JEV、1执行；第一步6/6采纳，第二步LOW_CONFIDENCE_STALLED。wire已有新问题及expanded事实，不是版本没加载 |
| `browser-objects.json`，A，双对象3次 | **3/3** | 每次1 PLAN、4 JEV、8执行/读回，无recover/verify；仅证明这批局部任务 |
| `browser-menu-b.json`，现有B，同样6次 | **0/6** | 全部首入口停滞，1 PLAN、1 JEV、0执行。不切换B |

前两批并行运行，不作延迟优劣比较。均为本地受控页面，不是Maycur真实业务验收。没有统一重启开发服务、部署或提交；benchmark自行启动受测源码不等于用户服务已升级。

## 受控输入实验及反证

所有原始请求、响应、失败和脚本都保留；`experiment-summary.json`仅统计原始分母。小实验用于证伪，不称统计显著或独立留出验收。

| 实验 | 规模/结果 | 决定 |
| --- | --- | --- |
| criterion对称描述、移出opaque IDs | 10已见输入×3臂×3；支持22/30、21/30、22/30 | 无稳定改善，不采用 |
| recentAction/effect消融、真实expanded证据、next-step题意 | 多批原始jsonl见manifest | 单项不足；合并题意和实际读回后固定菜单输入改善 |
| combined | 18输入×2臂×3，**108有效调用：39/54→51/54**，0错误动作采纳 | 仅本地候选接入；真实任务出口未过 |
| runtime不同PLAN表述、内部ID替换 | `paraphrase.jsonl`，21次 | outcome/objectRef改述影响大于ID；不能据此断言唯一根因 |
| 去掉单个surface字段 | 6份真实菜单输入×3臂×3；原输入2/18，去objectBinding为3/18，去goalFieldsOnActiveSurface为3/18 | 无足够改善，均不采用 |
| 原请求放state或goal、已有material.request/coverage | `user-requirement.jsonl`9次、`request-context.jsonl`12次 | goal下原请求/材料请求有改善；**不采用**：全局请求含别的对象，patch后可能过时，尚无当前子目标约束证明 |
| criteria直接重复动作事实，保持其余输入 | 24已见/本轮runtime输入×2臂×3，**53/72→56/72**，0错误动作采纳 | 大多数真实菜单输入仍失败；不采用，停止仅靠措辞堆叠 |

combined第一版的第18例增加c1事实但漏了c1选项，产生**6条harness-invalid**调用。全部保留在combined.jsonl及combined-cases-v1.json，不能算模型拒绝或丢弃不计。修正后只重跑6条替换调用，位于combined-continuation.jsonl；其余102条不挑结果。原进程在尝试终止前已完成，ledger后续明确纠正“已中断”的初始记录。总收费尝试114，不是108。

effect探针里曾使用合成surface_changed描述；实际SDK动作是state/expanded，前者不作为真实因果证据。后续真实state探针和浏览器读回单列。所有`dispatch-holdout-*`本轮被探查后均为已见开发数据，不能再次当盲测。

当前判断：下一步题意与实际状态是可解释的改进候选，**尚不能消除对PLAN表述的敏感性**。材料中原用户入口约束可能在投影/改述中失去作用是待验证假设，不等于应把整段请求塞回JEV。下一轮应检查当前子目标的约束来源与patch有效性，先冻结反例和邻例，再考虑修改；不能用历史请求覆盖新值，不能降阈值或直接执行唯一候选。

## PLAN评测

- 开发集：`2026-09-29-jev-plan-contract-regression.json`，24×3=72；71结构有效，另1结构有效但仍留下已获授权生成标题的gap；**最多70条自动检查未报错，尚未完成全量人工语义验收**。
- 留出：`2026-09-29-jev-plan-contract-holdout.json`，8×3=24；20结构有效，4次把禁止保存/禁止改名写成无goal/gap引用的coverage而触发UNCOVERED_REQUIREMENT。20条自动检查无失败仍是pending。本轮已见，后续改prompt需新留出。
- 开发失败：PLAN-EVAL-19/r0 unresolvedGap:gap_title；PLAN-EVAL-24/r1 UNKNOWN_GOAL_REF g_title。
- 留出失败：03/r0、05/r0、01/r1、05/r2，原始issue及output均保留。
- 原用例missing_amount与estimate_still_gapped的只填请求却声明object_state，已在**新数据集**改成field_state；旧文件不改，不拿原矛盾oracle判产品错。
- bounds规则只用于有明确用户范围/长度的评测，不加入生产备值硬编码。修复十六进制oracle后未重跑付费模型；旧raw输出保留，需重评时使用当前checker。

## 测试与真实观测

- `unit-final.log`：1005 passed、5 skipped。此后只改评测数值文本规则并加2案例，定向18/18通过；不宣称重新跑过全量1007。
- `browser-regression-final.log`：22 passed；`build-final.log`构建与2产物检查通过。
- `state-red.log`→`state-green-2.log`：2条菜单组件链，从初次观察、展开、结果记账到下一候选，实际expanded进入请求；首次green只因把undefined属性当完全不存在而失败，修正为wire相容断言后通过。
- 三个负例证明矛盾/缺失/重挂载时既有读回guard先阻止继续；**不是**新projection负分支的直接覆盖。
- `numeric-oracle-red.log`→`numeric-oracle-green.log`：真实审查发现0xB4误过，1失败17通过→18通过。
- 独立review见`review.md`；没有把测试成功当完整模型任务成功。

Langfuse通过CLI真实回读两个session（`langfuse-menu.json`、`langfuse-objects.json`、`langfuse-check.json`）：

| 会话 | 本地HTTP调用/远端generation | 输入一致 | 输出和endTime | 实际execution |
| --- | --- | --- | --- | --- |
| menu-to-dialog-1 | 2 / 2 | 是 | 均有 | 1 |
| two-object-create-1 | 4 / 4 | 是 | 均有 | 8 |

各有1个PLAN generation，远端分页未截断。失败调用有generation但没有第二次execution，不能把HTTP完成算作页面执行。只核对当前A/Gate Off两个分支；patch、B、Gate On、技术失败/no-call的远端矩阵仍不齐，恢复包2.3不结题。

## 可复现性与未完成项

`manifest.json`记录HEAD、dirty工作区源文件hash、相邻轮未变文件和每份artifact hash；各browser结果自带sourceManifest和实际模型配置。相同HEAD不能代替这些文件身份。试验脚本保留原`.logs/jev-criteria-20260929/`相对导入，复跑应在原目录复制恢复，使用新的输出路径，避免覆盖历史响应。密钥不在证据中。OpenSpec严格校验16/16、迁移检查通过（77份plans/specs、4背景、588本地链接）；这些只证明文档一致性。

未完成：菜单正常任务、PLAN语义及新盲测、恢复分支/三轮真实补充、十二类与原八类对应矩阵、Gate及Agent对照、真实业务R6和成本效率证明。保留全部开放任务，不以本轮小样本关闭。依据说明参考Typesafe [choice](https://docs.typesafe.ai/primitives/choice)和[patterns](https://docs.typesafe.ai/patterns)；官方能力描述仅用于提出实验，不为本项目效果背书。
