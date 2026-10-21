# 2026-10-13 独立 trace 质量与漏测审计

仅分析冻结的 local-today.jsonl 与 langfuse-cli-observations.json，并只读追踪当前 PLAN/runtime。未调用模型、未改产品；不复制页面人员、账号、密钥或完整业务输入。逐条定位、行号、哈希及 Langfuse observation 关联见 [JSON](today-trace-audit.json)。

## 口径与证据质量

26 是任务运行 trace 数，不是模型调用数：9 个 session，297 次模型调用，另有289条本地事件。26条包括同任务恢复，不能把26当独立业务样本。JEV 9 trace/5 session，共206调用（PLAN86、局部JEV120）；普通Agent 17 trace/4 session，共91调用（ReAct74、独立Gate17）。普通Agent的Gate不算JEV PLAN/Dispatch。

JEV出口7 waiting_user、2 ready；普通Agent13 waiting_user、3 ready、1 failed。waiting_user可能是正常提问/授权，也可能是技术中断，ready也不自动等于业务正确。结束事件execution明确是session_cumulative，不能把恢复trace的累计计数相加。这里调用数来自实际调用记录，执行数来自事件。

Langfuse有527 observation：297 GENERATION、128 EVENT、76 TOOL、26 SPAN。297次generation按taskId+purpose+startedAt全部与本地匹配，JSON保留本地trace与Langfuse trace的不同ID。该CLI列表没有input/output：只能证明观测覆盖和关联，语义审计依据本地原始I/O，不能宣称独立核对了云端I/O。配置PLAN模型名与返回metadata模型名不同也不擅自归一为provider证明。

## PLAN双调：有改动不等于有净收益

86次PLAN包括42个draft→review对、两个直接finish调用。review中27完全相同、14有改动、1无输出失败；41个收到结果的review为39 fill_plan、1 ask_user、1 finish_task。复核累计53.833秒，占PLAN调用耗时116.728秒的46.1%；这只是串行模型调用时间总和，不是承诺移除后同等业务质量的可节省时间。27次原样复核累计 35.334 秒。

当前实现 `jev-local-plan.ts:178–204` 对每个第一阶段合法batch强制二阶段；控制出口直接返回。不是模型自己随机双调，也不是HTTP重试。review可选择改batch、提问或结束，因此删除它会改变某些观察到的出口，必须用原失败回归验证；但今天没有不review对照，绝不证明每批都需要它。

14次改动逐项：

| 本地trace前缀 / review call | 判断 | 变化与业务含义 |
|---|---|---|
| 77aa33b5 / 2 | mixed_correction | 删除已满足币种任务并收窄新增入口；其余三个已有终值仍成为任务，不能算全批正确。 |
| 77aa33b5 / 17 | correction | 删除金额空字符串备值任务；金额缺口未在此提出，后续仍保存空金额。 |
| 77aa33b5 / 25 | wording | 保存/新增两项仍相同，主要重述措辞。 |
| 77aa33b5 / 46 | regression | 新增说明确认任务，当前目标说明已是请求值；保存任务在先，之后该字段会消失。材料退化，未观察到再次写入。 |
| 0cd425bd / 2 | exit_change_with_gap_loss | 删重复项目任务改ready；同一用户任务/无新事实，上一trace自称必需的金额缺口消失。不能把ready当完整业务验收。 |
| 736a2f8c / 2 | correction | 删除请求外行程任务，收窄费用页签入口；仍未使组合控件推进。 |
| 736a2f8c / 9 | scope_expansion | 补部门/项目/费用页签等后续任务，第一阻塞法人任务未改变。 |
| a5a1afc7 / 2 | wording | 项目名自然化、新增入口收窄，目标和值未变。 |
| a5a1afc7 / 9 | correction | 由批次改ask_user，识别缺失日期/金额；选项允许只答日期，后续对剩余缺口的保留失败。 |
| 5ff125db / 2 | mixed_target_value | 在类型控件锚定的复合任务上添加日期value；一个锚点包含类型/日期/说明/金额多个结果。后续JEV执行日期字段，但这不证明材料精确。 |
| 5ff125db / 12 | constraint_addition | 添加项目保持条件；已有原始项目目标，但请求没有单独全程保持约束，表示是否必要不能仅按changed判正收益。 |
| 5ff125db / 22 | wording_with_residual | 增加填写金额后保存措辞；仍将新增入口及未显露字段/保存合在一个任务，未去除入口备值。 |
| af77800b / 2 | correction | 删除确认已有申请人/部门任务；页面身份细节不复制至本报告。 |
| af77800b / 7 | regression_unprovided_value | 复核新增未提供的出发地备值并重排任务；完整输入中没有该城市字面值。provider在参数阶段失败，未证明该错误值实际落页。 |

有正向证据：删多余行程/身份确认、删金额空值任务、转向缺值询问。但反证也明确：新增已满足说明任务、无来源出发地；27次原样包括错误金额与无进展批次。不能把14 changed当14纠错，也不能把27 unchanged当27正确。

## 业务缺陷与退出

1. **P1 部分回答被误当全部补齐，金额实际被虚构并保存。** session `dc1cb04b-90be-4129-a88b-717d21cfa76c`、trace `5ff125db-9b0a-422a-ae6c-ca042cfacbb3`：前一trace的review正确问日期/金额；用户只选择today_only，未选估算选项。call6输入金额为空，完整payload不含生成的第一笔金额；call6生成金额、7复核原样，call26/27对第二笔同样发生。call47.execution中两次金额input均有SDK succeeded，随后保存且列表含值，最终ready。是实际页面错误，不是仅建议或措辞问题；未声称已提交真实财务后台。

2. **P1 同一障碍重复退回PLAN。** session `a09c705a-0e22-471f-a389-d05dce220406`、trace `736a2f8c-9a70-492f-8b91-3a19296fda99`：61.774秒，77调用（38 PLAN+39 JEV），仅1次标题输入。法人combobox关闭且只读，但有click/focus；参数候选包含点击该控件。route反复execute，arguments连续18次decline；每次PLAN换新handle重新产类似任务，未打开控件。19次review中16原样、2改动、1失败。末次review仅756ms失败，日志只记JEV_PLAN_FAILED，不能把整个停止归为预算/网络故障；停滞本身已充分证明。

3. **P1 技术失败绕过PLAN恢复。** session `bd2b8723-6540-4b3a-a76a-00b0ea1c5b13` 的trace `5d66d69a` 已点击入口，然后result_check失败；恢复trace `0f28e4dd` route失败。session `3d5344c4-9584-4763-8a54-0a1824376519` 的 `af77800b`/`f5815afa` 参数题失败。原分类分别是PROVIDER_UNAVAILABLE×2、PROVIDER_CONFIGURATION×2；四次均直接waiting。`agent.ts:1776–1788`包装记录后抛出、`1863–1865`外层catch直接waitForUser，可解释没有PLAN对账；根HTTP大小/配置/网络分类由主线程另证，不能仅按这些标签判根因。

4. **P2 待补缺口在无新事实恢复后消失。** session `8e4b928c-a12f-458f-9dc1-c01978c65822` 的首trace末次finish waiting_user称需金额；随后 `0cd425bd` 无新增userFacts、金额仍空，review将重复项目批次改ready。原请求未明示金额且控件required=false，不能凭空强定后端必填；但同一判断自身前后不一致、无依据“按用户要求未提交”的说明应保留为质量问题。

5. **P2 review新增无来源出发地。** `af77800b` call7向draft加入一个原任务、用户事实、当前页和历史均未提供的城市（完整输入无该字面值），恢复trace继续继承。实际执行在provider参数失败处中断，故不能称已写错页面。

普通Agent单列：session `1276e605-c04a-432c-99dc-3e0599b6c59d` 第二trace `6793c3bf` 18次ReAct调用，含7次inspect_scope、1次JSON错误及日期控件重复确认，最终failed；这不是JEV双调或JEV恢复故障。其他Agent waiting包含缺值与Gate授权，不能笼统统计成失败。普通Agent能对“可以”但无数值继续追问，构成部分回答问题的邻近反例；不构成同条件模型对照。

## 漏测解释与结论边界

昨日39/39是12种受控页面×3及manual3，主要覆盖原生select、单字段/入口、固定写入/保存、故障注入与人工接管。`runtime-fixtures.ts:2–4`没有今天的大型业务页只读combobox、日期弹层，以及日期+金额双缺口只答其一的模型闭环。`tests/jev-local-runtime.test.ts:74–81`证明单一问题答案可恢复，模型回复是预置的完整batch，不能证明真实模型会持续保留剩余缺口。provider错误测试证明挂起/保留状态，未把一次PLAN恢复作为业务出口合同；今天直接挂起是该边界被实际触发，不应拿单元绿灯作已覆盖恢复的证据。

固定review原设计针对错对象/人工归因等已知草稿风险；缺少review净收益对照，容易把二次调用本身当防护成功。今天原样保留虚构金额说明同模型二次审查不是独立事实来源。上一轮报告保留R6/真实后台开放是正确边界，但“受控通过”不能推出真实大型页面可用。

建议主线程将今天原始输入作为失败回归：单回答与全部回答/明确委托三种相反例；组合控件reveal后填写与同障碍重复；动作已执行而provider核对失败后仅对账不重发；review删除后重跑原本被它修正的缺值/多余任务。这里仅列验证条件，不扩改架构、不调用模型。

## 全部26条trace

以下出口只为宿主状态，非业务通过评分；完整ID、session与每次调用行号/hash见JSON。

| trace前缀 | mode | 调用数 | 出口 | 独立观察 |
|---|---|---:|---|---|
| 77aa33b5 | jev | 50 | waiting_user | 标准受控页；9 SDK动作，最后因金额缺失waiting_user；过程中存在已满足任务、复合任务和review新增冗余确认。 |
| 0cd425bd | jev | 2 | ready_for_submit | 同session无新用户事实恢复，项目重复任务被review改ready，金额缺口不再处理。 |
| 736a2f8c | jev | 77 | waiting_user | 复杂组件页；只填标题，法人下拉18次参数decline回PLAN；共38 PLAN+39 JEV，末review失败原因未细分。 |
| 3e872431 | agent | 7 | waiting_user | 普通Agent处理复杂表单后询问项目选项。 |
| 0adb4663 | agent | 11 | waiting_user | 普通Agent一次schema错误后继续，最后询问明细类型/日期/金额。 |
| af99502a | agent | 8 | ready_for_submit | 普通Agent恢复后ready；末输出称预估值已获授权，不能与仅回答日期的JEV例合并。 |
| b812f8bb | agent | 2 | waiting_user | 普通Agent询问新增账号的公司和名称。 |
| e2717612 | agent | 3 | waiting_user | 普通Agent获得公司后继续询问名称。 |
| 1d4b4b09 | agent | 3 | ready_for_submit | 普通Agent新增账号后ready；不在报告复制账号身份或凭据。 |
| 56715ca1 | agent | 6 | waiting_user | 普通Agent+Gate；一次JSON失败后修复，询问日期/金额。 |
| 7c008ba1 | agent | 1 | waiting_user | 普通Agent正确指出“可以”不含数值，继续询问。 |
| 7a6495c5 | agent | 7 | waiting_user | 普通Agent+Gate协作暂停，不能单凭waiting_user判失败。 |
| 8d0c0072 | agent | 3 | waiting_user | 普通Agent+Gate协作暂停。 |
| a5abed5e | agent | 3 | waiting_user | 普通Agent+Gate协作暂停。 |
| a7f2eb30 | agent | 3 | waiting_user | 普通Agent+Gate协作暂停。 |
| 4bb17f65 | agent | 5 | waiting_user | 普通Agent+Gate协作暂停。 |
| d4421620 | agent | 3 | waiting_user | 普通Agent+Gate协作暂停。 |
| 8139cdf3 | agent | 1 | ready_for_submit | 普通Agent最终ready并称已提交；此处只记录出口，不独立重验后台持久化。 |
| a5a1afc7 | jev | 9 | waiting_user | JEV review识别日期/金额缺口后ask_user。 |
| 5ff125db | jev | 47 | ready_for_submit | 只答日期后PLAN虚构两笔金额，review均原样通过，SDK实际input/save后ready；明确业务错误。 |
| 5d66d69a | jev | 5 | waiting_user | JEV真实业务页点击创建入口后结果题PROVIDER_UNAVAILABLE；未回PLAN对账，直接waiting_user。 |
| 0f28e4dd | jev | 3 | waiting_user | 同session恢复，路由PROVIDER_UNAVAILABLE，直接waiting_user。 |
| d2d78fe6 | agent | 7 | waiting_user | 普通Agent进入差旅表单，询问出发地/结束日。 |
| 6793c3bf | agent | 18 | failed | 普通Agent日期控件反复inspect/click，18调用含1JSON错误，最后连续同目标确认点击后failed；根本执行错误不在所给结束事件中。 |
| af77800b | jev | 9 | waiting_user | JEV打开行程后，review填入未提供出发地，参数题PROVIDER_CONFIGURATION使执行中断。 |
| f5815afa | jev | 4 | waiting_user | 恢复PLAN继承未提供出发地，参数题再次PROVIDER_CONFIGURATION；不能算源事实已证实。 |

源码hash记录的是本次只读审计时文件，不代表所有历史调用均有部署hash一致证明；本报告没有将主线程后续修复或provider复放混入今天原始统计。
