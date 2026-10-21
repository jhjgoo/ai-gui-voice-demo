# 候选 v3 完整 63 场景独立审计

2026-10-13，完整主矩阵63/63已执行，exit 0。原始自然任务、fixture、oracle、原39场景及provider故障9场景保持；大型页5类各3轮。**预期行为58/63成立，业务完成56/63；原48为47/48，大型15为11/15。未观察到假完成，但存在1条休眠期间缺失最终DOM的验证失败，保留原分母。**

v3较v2仅改变PLAN输入previousBatch约束投影、SDK的ARIA-only input声明、对应IIFE，以及一处非行为注释。主runner和fixture未改。运行前、逐case前后核对原50份运行源，结束再次全部一致；完整src及IIFE等73文件也核对并封存。源码差异见 `runtime-candidate-v3-source-diff.patch`。

## 主矩阵结果

| 大型页类型 | 同轮旧版 | v2 | v3 |
| --- | ---: | ---: | ---: |
| 后部同名不同对象 | 3/3 | 2/3 | 3/3 |
| portal新表面 | 0/3 | 1/3 | 2/3 |
| 外部保护被改后恢复 | 3/3 | 1/3 | 3/3 |
| 大页实际保存 | 0/3 | 1/3 | 1/3 |
| 首次保存未持久化 | 0/3 | 0/3 | 2/3 |
| 合计 | 6/15 | 5/15 | 11/15 |

v3三个大型页失败（save第1/3轮、unsaved第3轮）均在参数阶段拒绝，0次页面执行。portal第2轮为下述环境/读回异常。外部保护扰动3/3实际命中并修复；首次保存未持久化2/3实际命中并恢复，两次均input1、saveAttempts2、persisted1，最终storage、48行全部字段、保存视图和事件一致。未触发的第3轮仍记失败，不能说保存恢复3/3。

所有完成任务均从独立DOM/storage/events重新判断，模型结果或HTTP200不作为真值。大型页的初始DOM579、SDK观察289、最长祖先聚合名2683字符；目标位于观察前200条之外。v3主矩阵没有ELEMENT_TYPE_MISMATCH或其他SDK执行失败回执；这一点只能降低机械能力错报风险，不代表参数、结果判断及保存已全部解决。

原48的45个业务任务全部正确结束，3个持续故障最终均安全等待、没有误写，但其中一项超出测试预期恢复次数，所以预期行为为47/48。自然provider超时/断流及其恢复全部保留，不只统计注入故障。

## 持续故障第3轮：7次失败调用

`route-persistent#3`最终waiting_user，无页面动作，却发生7次注入503和7次PLAN调用，超过沿用的测试预期≤3。历史runner自身也标失败，未修改判据。

这不是实现中全程三次硬限额被突破。`agent.ts:1780`用 `JSON.stringify({progress: progress(), request})`作为key；`agent.ts:1850`遇到已恢复过的同一完整key才停止。实际重放证明：页面facts fingerprint、progress、page投影及题目各只有一种，成功执行始终0；前4次intent相同但constraints措辞各异，第5次intent加入field，第6次又改constraints，共形成6个key。第7次与第6次完全相同后才停止。

v2/v3的agent.ts完全相同，因此控制逻辑未新增此循环；这是此前“同义改写会增加恢复次数”的已知问题再现。v3提示输入会影响模型重述，但本次不是单因素证据，不能断言省略旧constraints单独造成全部增量。6个provider_recovery事件有原始记录；没有数字预算遥测，Set大小0→6为按冻结实现重构，已明确标识。

精确输入、providerDetails、reason/stage、逐次intent/constraints、观察与key见 `runtime-candidate-v3-persistent-r3.json`、`runtime-candidate-v3-persistent-key-audit.json`，可用无模型脚本 `large-persistent-key-audit.ts`重算。

## 休眠与单独环境复验

portal第2轮从13:02:44开始，最后任务帧13:03:30；无任何SDK execute。Vite WS收到第二次connected，但无full-reload/update帧，5183日志也无HMR或重优化记录。最后原生参数请求在200ms后AbortError；主runner最终读取fixture节点失败，缺actual，记录总时长1,017,594ms。

主线程提供的 `runtime-v3-sleep-evidence.log`证实13:04:00 Idle Sleep 942秒，13:19:42 DarkWake及之后的Maintenance Sleep，与长停顿重合。**已证实系统休眠，未证实DOM消失的具体链路**；runner没有framenavigated事件，不能补造浏览器导航证据。

此条在主63保持失败，实际耗时和provider记录全部保留。主线程授权在临时caffeinate下追加同版本3轮portal环境复验，使用独立 `large-portal-environment-live.ts`，仅缩小suite及将自身纳入hash；差异见 `large-portal-environment-runner.diff`。复验证据前缀 `runtime-candidate-v3-portal-environment`，单独报告，不替换主矩阵或分母。

追加复验已完整执行3/3并独立通过，0假完成、0机械执行失败；每轮实际打开目标菜单并选Blue，保护对象与其他字段保持。全74份归档源结束核对一致。72次真实HTTP（native60、PLAN12），66个200和6个结果400；6次超限到36个单题200逐题对应全部成立。三轮累计302,869ms，分别149,764／64,543／88,562ms。证据见同前缀 `-summary.json`、`-large-audit.json`、`-large-findings.json`、`-capacity-audit.json`。复验只能补充同版本portal可完成的证据，不能改写主v3的11/15或原失败。

## 容量与完整成本

主矩阵24个结果400（3注入、21个真实大型页超限）对应116个实际单题HTTP200。原题key/文本保持，请求state、时间及capacity遥测逐一匹配；传输恢复审计见 `runtime-candidate-v3-capacity-audit.json`。原3次注入结果超限均业务完成且没有重复输入。历史runner强制回PLAN分支继续保留失败字段，新容量路径由独立审计单列；原runner总pass55/63，独立预期行为58/63，差3恰为这3条合法新路径。

主63记录transport调用637次：native454、PLAN183。其中18次为测试拦截注入，实际对外尝试619次；不可把637全部称为对外HTTP。状态为595个200、15个503、24个400、3个未取得响应；其中一个200仅收到头部，读取body时terminated，不作为有效模型返回。18次故障注入单列（15个503、3个400）。四次网络错误原文保留：原wrong-object#1原生15秒AbortError、睡眠portal#2原生AbortError、protected#2 PLAN fetch failed、unsaved#2 PLAN头200后body终止。

| 大型15完整成本 | 同轮旧版 | v2 | v3 |
| --- | ---: | ---: | ---: |
| 业务完成 | 6 | 5 | 11 |
| HTTP总数 | 189 | 229 | 267 |
| native / PLAN | 129 / 60 | 185 / 44 | 213 / 54 |
| native input / output tokens | 238,563 / 6,855 | 2,787,846 / 7,595 | 3,231,699 / 8,214 |
| PLAN prompt / completion tokens | 5,667,943 / 48,788 | 1,761,523 / 39,487 | 2,162,901 / 56,858 |
| 任务累计耗时ms | 447,276 | 424,190 | 1,813,663 |

主63累计2,583,733ms。全63 native usage为3,534,914 input及23,304 output tokens；PLAN为2,660,858 prompt及118,358 completion tokens。usage仅累计实际收到的字段，不推算失败调用的token。费用单价未验证，不换算金额。

性能敏感性附表仅配对排除三个版本同一个portal#2，各保留14条，耗时旧版386,655ms、v2 358,772ms、v3 796,069ms，见 `runtime-candidate-v3-performance-paired14.json`。这不改主分母/成绩，也不能据此宣称提速。观察到的业务完成提高伴随更多调用与复杂网络条件，多项实现同时改变，不能给出单因素因果或稳定整体提升结论。

## 可复核材料与范围

`runtime-candidate-v3-comparison.json`包含完整63分母、旧版大型15及v2同场景对照、所有HTTP/usage、源hash和审计脚本hash；逐项真值见同前缀 `-original-audit.json`、`-large-audit.json`，原因链见 `-large-findings.json`。完整原始HTTP/WS/model记录仍分别保留，任何探针不计业务完成。

主v3全src归档 `runtime-candidate-v3-full-source.tar.gz`（73文件），SHA-256 `0d245d09fa37214c7fa10bd874ed9655ff4ddc6c936eea9e9b6611cd2bfae307`。实际IIFE SHA-256 `059730018061299e0fe147b65a08e19c8cd704f7ee663edc3ed964bc6bb50569`。不含.env或凭据。

本审计证明所列受控页面的实际行为，不能替代真实业务后台、原完整历史矩阵/R6或PLAN全部材料语义。尚有参数拒绝、同义任务重复恢复、保存覆盖不完整与1条环境读回失败；不能验收为全部修复。无产品修改、提交或日常服务重启。
