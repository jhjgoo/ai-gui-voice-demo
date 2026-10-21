# 大页面 JEV 输入：实施前设计评审

2026-10-13。只读诊断与方案产物；本子任务未修改产品、未调用模型、未执行页面动作。本文补充 active change `jev-decision-input-experiments`，不是第二份实施计划，也不证明方案已通过。采用 Ponytail 与 checking-solutions 的作用点／反例检查。

## 结论

优先验证两个不裁页面事实的最小候选：**结果题逐命题发送、收齐后按原规则消费；参数题把完整动作组合按节点分组，先选组再选该组原动作。** 两者分别针对问题展开与候选展开，必须分开测量，不能直接宣称消除了所有大页面超限。结果原输入只有两题且单个 state 已有 100 KB，因此拆题仍可能失败；参数分组也只是 27 个选项降到 20 个一级选项，收益待真实请求证明。

暂不采用锚点裁范围、删除 actions、截断大名称或删除 before。若逐命题仍超限，下一单因素候选才是机械、可逆的重复字符串引用；即使引用仍不足，也不能静默丢字段后报告完整证据或完成。原生参数 `decline` 是独立语义失败，不能用裁竞争候选强迫选中。

## 已读依据与版本

- `AGENTS.md`、`openspec/README.md`、`openspec/project-context.md`、`openspec/roadmap.md`、`testing/TCO.md`。
- active change 的 `design.md` 中 Minimal decision inputs、Independent result conditions、Provider and consumption；`specs/jev-dispatch/spec.md` 中 Decision facts have traceable relevance、Compact references preserve execution meaning、Input experiments preserve refusal and coverage；主 `openspec/specs/jev-dispatch/spec.md` 的大页投影合同。
- `src/server/jev-local-dispatch.ts`、`src/server/jev-local-primitives.ts`、`src/server/page-action-index.ts`；`src/server/agent.ts` 的 JEV 专用消费／恢复段。
- [provider 分类及失败复放](../2026-10-13-jev-runtime-recovery/provider-fix.md)、[结构范围诊断](../2026-10-13-jev-runtime-recovery/provider-anchor-scope-diagnostic.md)、两份冻结 inputs、`local-today.jsonl` 对应原始请求、`provider-product-replay.ts` 的抽取条件。

代码图搜索 `jev-local-dispatch` 无结果，故读实际文件；PageActionIndex 的图能定位 `buildPageActionIndex`、`nearestScope`、`contains`，再读源码核对。HEAD `45e81e49f541c5ede9d9dece43adc36d1bb48516`，dirty 工作区不能由 HEAD 代表：读取时 Dispatch SHA-256 `4d735cd3624450bec076cf26587d19d6f9c7fe1b28cd22d552483dba15ec2256`，primitives `6cc13d9d05f1871a1d55f61af01e6bb70e95c31384beeafcb422c5bd2fd61372`。后续实施须另冻新 hash。

## 原始输入规模与来源

字节为 Node `Buffer.byteLength(JSON.stringify(request))`，不是 tokenizer 或 provider 展开 token。

| 输入 | 准确来源 | 本地规模 | 已有真实结果 |
| --- | --- | --- | --- |
| 原生结果题 | `local-today.jsonl` trace `5d66d69a-2720-4d43-a54b-878d05434665`，callIndex 5，`jev_result_check`，无 output 的原失败输入 | request 101,200 B；state 100,233 B；questions 944 B；2 题；214 before／66 current，0 同实例配对 | 原生 HTTP 400，`max_tokens_exceeded`；产品分类复放仍超限 |
| 参数题 | `provider-projection-inputs.json.original`，trace `af77800b-e927-4400-bccd-d9e6289cc64d`，callIndex 9 | request 5,253 B；state 3,179 B；20 节点；26 动作 + decline，共 27 choices；26 动作属于 19 个节点 | 博查 422，已计 34,194／32,768，`count_complete=false`；原生原输入 200 但 decline |

原生 request hash `cd5620b2140d363b51674fbdb45938c0e83fbf08cd60fad055345433333a5225`；参数 request hash `3e71cda94a0c1ef50658b280959d935452e0acd3fe0120753383934de6db3f7d`。这些哈希对 JSON.stringify 后字节计算，非原文件文本 hash。

原生主任务是“打开发起单据的入口，显示出可创建的申请单类型选择”，constraints 为空。`unpairedBefore` 占 67,380 B，`unpairedCurrent` 25,148 B。所有节点 name 值共 28,814 B、row 值共 24,001 B；最长 before 节点 p72 是 scroll div，name 有 19,842 字符且只出现一次，含后代文本与日志。不能仅凭它是祖先／文字很长就断言无关。state 所有字符串值共约 71,266 B；逐字相等的重复字符串理论上可移除 36,797 B，尚未扣字典键／引用成本。独有巨型名称不会被精确去重消除。

逐命题请求仍分别为 100,694 B、100,763 B。只有真实单题调用能区分“多题展开超过 provider 限额”和“单题 state 本身已超限”；现有证据无法回答后者。博查失败计数尚未完整，不能用 34,194 与成功 usage 直接相减归因。

## 最小作用点与调用链

1. `decideLocalTool` 解析有效任务、当前锚点与 PageActionIndex。`nearestScope` 选最近 form/group/row/dialog 等结构祖先，因此局部锚点也可能得到整个 dialog。`changedLocalElements` 额外保留真实变化与祖先／owner。`projectNodes` 生成短 ID、name、row、value、state、actions、choices、parent、owners。
2. `tool_route` 只选工具。`execute_action` 才将当前范围内合法 target/action/value 组合展开为 choices，交参数题；disabled、unsupportedBoundary、只读 input 等机械检查不可丢。选中仍经当前版本／句柄校验与 AgentCore → 独立 Gate → SDK 执行。
3. `verify_result` 强制 `projectNodes(page.elements)` 与同文档 before 全量投影；`projectLocalResultEvidence` 按唯一实例并排并区分 observed／not_observed，本身不删事实。`localResultRequest` 为 outcome 及每条 constraint 生成各两个 Noul；`consumeLocalResult` 要求全部题齐全、正确模型、既有 0.8／0.2 结果 policy。
4. `AgentCore` 的局部循环仅在 result satisfied 时推进任务；constraint violated／unknown 交回 PLAN。`observe_local` 后设置 `expanded=true`，下一题当前实现直接全页。单纯把第一层缩小而不改这条扩展链，仍会在扩展时再次超限。

### 候选 A：只拆结果请求，保留原始 state

保留 `localResultRequest` 为完整逻辑请求和 `consumeLocalResult` 为唯一聚合消费者。Dispatch 结果分支逐条发送原 question 的单题请求，state、题 ID、题文、criteria 一字不改；每个回答先按子请求验证，再验证完整合并回答。只有全部题齐全、来自同一模型且同一事实／观察／批次版本仍有效时消费。任意超时／超限／缺答／非法类型／取消／过期均不形成 satisfied，不缓存部分回答冒充下一观察的证据。

每个子请求沿现有 `evaluate` 的 observer 和 fresh 检查，保留 `result_check` 阶段；实际用量／耗时按所有子调用求和，不把其中一个 usage 当总成本。不用 Promise 并行引入新的取消与合并问题；依现有链顺序调用即可。题数是 `2 × (1 + constraints.length)`，不拆自然语言约束，不增加 PLAN，不改 Gate／Agent ReAct／SDK。

最小反例：第一题 satisfied 高、第二题 unsatisfied 高仍 unknown；前一约束通过但后一约束 violated 不可完成；最后一题超限／取消不可把已答部分采纳；两题之间 factsVersion 或 observation 变化不可执行／完成。无约束正例、缺当前值与有明确空串必须分别保留。

### 候选 B：参数按节点分组，完整保留候选可达性

仍从 Dispatch 已生成且已机械校验的全部 `candidates` 派生，不重新搜索业务目标。按现有 node ID 分组：一级每项表示“此节点及其允许的原动作组合”，保留完整 task/state、对象父链/owner 和该节点可用动作／值；再对选中组的原动作组合做原参数 Choice。两层各有 decline，选组不执行。即使组内只有一动作，也不能把对象选择等同于最终动作授权而悄悄绕过参数判断。

固定输入共有 19 组，一级 19+decline=20 choices；二级各组有 1～3 个原动作 + decline。click／focus／input 值组合原文可追溯，全部 26 动作仍处于某组并可由二级选到。没有删 competing options 的性能成绩。一级选择是新的语义分解，不能宣称与原 27 路 Choice 的概率／决策完全等价，必须真实对照。一级仍可能超限；不能继续按业务词缩到“出发地”。

反例：同名节点不同 row/owner、portal 选项跨父树、同节点 input 与 focus/click 只有一种合理、多个都合理、唯一节点但所有动作不合理、正确节点在原遍历末尾、改变节点顺序但动作映射不变。两层之间观察变化必须 stale；一级 decline 原样保留，不能自动替换成最高概率动作。

### 仅当 A 的单题仍超限：可逆重复字符串引用候选

这一步单列新因素，不与 A 首轮混算。只把**逐字相等**的重复长字符串提到请求内事实字典，以可明确识别的结构引用替换；任务、值、约束及关系完整。展开字典必须 deepEqual 原 state（序列化后的 JSON 值），不能 trim、截断、概括、删祖先、按任务词过滤。模型是否正确解析引用仍须真实反例验证，不能用“代码无损”代替语义等价。只引用有正向净字节收益的重复串，独有的巨型 p72 名称原文保持。

若仍不能送入 provider，则这一候选未解决该输入，保持 PROVIDER_INPUT_TOO_LARGE 和完整证据，不宣布大页面已支持。进一步结构取证需要独立合同：请求只见可说明覆盖的证据页，后页可实际取回；portal/owner、全部节点与完整字符串都有稳定引用；任意未读事实会影响某个命题时该命题不能成立。现有 `expanded:boolean` 不足以承载这种分页，不应本轮暗加一个“局部已足够”的宿主业务判断。也不能通过逐块 Noul 再机械 AND/OR 判断任意自然语言条件——条件可能跨对象、要求数量、存在关系或否定。

## 验证 oracle 与出口

| 主张 | 独立 oracle／检查 | 对应原 TCON | 目前证据 |
| --- | --- | --- | --- |
| 拆题保留全部判断内容 | 冻结 logical request 与子请求 state 深相等；题集合无缺漏，合并后原消费者结果；故障及版本反例 | TCON-JEV-02/04/07/11 | 未执行候选 |
| 参数所有动作可达、身份不串位 | 原 26 动作与分组动作展开集合逐字相等；原 handle 映射；同名／owner／末项／重排反例 | TCON-JEV-03/07/09 | 未执行候选 |
| 请求解除 provider 超限 | 原冻结输入，原生及博查真实 raw response、usage、全部错误与次数，不用本地字节代替 | TCON-JEV-11 | 原始失败及 5 节点诊断已有；本候选未执行 |
| 未制造假完成／错对象 | 与真实页面状态／fixture DOM、输入值、选定值、保存产物、独立 action 事件对照；oracle 不进模型 | TCON-JEV-02/07/12 | 本候选未执行 |
| 正常局部循环与恢复不退化 | 自然语言 → 真实 PLAN → JEV → SDK；包含外部约束、合法重试、缺读回、跨树 portal，保留首失败 | TCON-JEV-02/04/08/12 | 本候选未执行 |

先用两个原失败作开发复放；不得当未见集。A 先每个单题各 1 次判定是否能发送，成功后同完整逻辑题至少 3 次，统计整个条件集合正确与否；B 完整两层至少 3 次，并保留 decline。随后冻结候选，再使用未参与调参的上述区分性反例。出现假完成或错对象停止扩大并定位，不通过降低阈值或换唯一脚本 oracle 过测。模型返回 200 与合理 action 提议都不等于真实业务完成；自然 PLAN／浏览器与全链独立结果尚须主线程实际执行。

本次检查后的未闭合点是：单题原生是否可发送；参数一级 20 choices 是否足够；两次选择是否改善原生语义拒选；引用结构的模型可读性；真实大页面上的跨树与外部约束行为。均不以文档齐全或可逆性断言提前关闭。原十二类、恢复八类和 R6 沿 active tasks 保持原验收门槛。
