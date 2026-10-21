# JEV-S2～JEV-S6 实施与验证记录

日期：2026-09-22  
分支：`codex/agent-prompt-contract-hardening`  
冻结基线：`45e81e49f541c5ede9d9dece43adc36d1bb48516`

## 已落地能力

- `TaskMaterial` 将一次主模型规划拆成有版本的目标、值、缺口和依赖。缺值只阻塞关联目标；用户补充通过局部 patch 合并，已完成且无关的目标不重做。
- JEV controller 按当前页面事实推进动态动作。唯一、精确、可机械证明的输入和选择动作由确定性编译器直接执行；动态菜单、歧义候选、重复动作和完成判断交给 JEV。
- `JevActionGate` 处在 AgentCore 与机械执行之间。它消费完整动作、当前目标、派发/效果/读回及授权证据；SDK 不再依据“提交、删除、付款”等业务词判断风险。
- 重复动作不再由历史签名直接否决。未知副作用先重新观察；已有满足证据时不重发；仍需重复时由语义 gate 决定。
- 完成判断绑定当前对象、标签、精确值和 observation revision。控制器不会因另一个空输入框可写而把值写入错误字段。
- Langfuse 将一次 JEV 请求表示为一个 generation，将一次执行生命周期表示为一个 tool span；节点保留 input/output、goal/value/task revision、证据和投影摘要。

## 本轮发现并修复的真实错误

首轮真实模型配对中，确定性编译器曾把“候选当前 value”误当成“目标语义匹配”，将法人值写入金额输入框。该结果未计为成功。修复后，直接写入必须由目标标签/语义与当前候选唯一匹配，且新增了 `never compiles a prepared value into an unrelated empty writable field` 回归测试。

另两类主模型接管根因也已修复：

1. `page_evidence` 缺口以前会阻塞本可由当前观察解决的目标；现在它保持可执行。
2. 只有一个、且只是重述已有值的 `user_fact` 选项以前会触发无意义提问；现在不再阻塞。

双对象真实模型探查又暴露并修复了四类更关键的问题：

1. `JevActionGate` 最初直接调用原始 provider，绕过了 `ModelObserver`，导致动作判断实际使用了 JEV，但模型日志与 Langfuse 看不到。现在 controller 与 gate 共用同一个受观测 evaluator。
2. 重复动作身份曾包含 `pageRevision`。页面每次重观察都会改变 revision，于是相同语义动作被误当成新动作，曾在失败探查中连续创建 8 条记录。现在身份绑定材料版本、目标、动作、值、标签和角色；DOM revision 只用于句柄新鲜度。
3. JEV 在低置信度下返回 `already_satisfied` 曾让首次安全动作无限等待。现在 gate 会读取完整概率与 margin：首次未派发的低置信度安全动作继续执行，已经派发的动作先重观察；授权、重规划等保守结论不被放宽。
4. 规划器曾把“元”等上下文词误生成为页面值，并把整段用户原文放进 `source`，增加结构化输出转义失败。现在每个精确业务值必须进入 `values/valueRefs`，单位只在页面明确要求时成为值，`source` 仅允许短来源标签。

中途修改真实模型探查进一步补齐了对象绑定与执行闭环：

1. SDK 以前只给显式 `role=row`/`tr` 生成 `rowContext`，普通页面的重复 `<section>` 中两个同名“金额”输入因此不可区分。现在 SDK 从重复且同构的局部容器提取静态对象上下文，并直接附着到可操作控件；它不识别“费用、提交”等业务词。
2. controller 以前要求单一元素同时包含名称和值，无法接受“行上下文=工作餐、行内输入值=520”的组合证据。现在完成判断在唯一结构作用域内联合读取静态上下文和控件值；若该作用域仍含待执行点击，则不会提前完成。
3. 对象绑定以前只在目标完成后写 journal。用户恰好在写值回包后补充时，第二个对象尚未绑定，改值会退回 LLM。现在唯一输入/选择目标在派发时即记录 goal/objectRef、owner、上下文、值锚点和 observation 证据；页面重排后按锚点重绑定，不依赖行号。
4. Agent 已经算出的点击 `businessReadback=satisfied` 曾在传给 controller 时丢失。现在确认结果完整传递；无数据值的状态转换目标，或 valueRef 仅误指当前动作标签的目标，只能在动作派发且页面出现可观察变化后完成。
5. 页面中本来就可见的按钮文字不能作为数据值完成证据。即使 planner 把“确认金额”误建成 valueRef，controller 也会先执行该动作；planner prompt 同时明确 action-only goal 必须使用空 valueRefs。

## 自动验证

`rtk npm run verify` 于 2026-09-22 完成，退出码为 0：

- Vitest 全量通过。
- TypeScript 与两个 Vite 构建通过；仅保留既有 bundle 大小提示。
- Playwright：145 passed，4 skipped，约 2.3 分钟。
- JEV controller、TaskMaterial 和指标定向组：112 passed。
- 授权、页面 Runtime、锚定确认框、跨页面隔离及 JEV observation 均包含在全量浏览器回归中。

## Langfuse 真实回读

隔离 session `jev-s5-validation` 已上传并通过 Langfuse API 回读。最新逻辑 trace `jev-s5-validation-1790071034603` 对应远端 trace ID `449688d42d48…`，包含：

- 1 个 `jev.decide` generation；
- 1 个 `execution` tool observation；
- 1 个 episode/root span；
- 可读的 JEV input/output，以及 task revision、goal ID、value revision、decision/evidence ID 和 projection 摘要。

费用或 usage 未由 provider 返回时保持 `unknown`，没有伪造成 0。

修复 action gate 绕过统一 observer 后，又以双对象场景运行隔离 session `jev-browser-3c296197-0643-4ee8-b54f-6418d0835356-1-jev`。Langfuse API 对远端 trace `8ea052f316d86f8f9e1884aebab0b498f63cf6054f011219eb6338ff80061a9f` 的回读结果为：

- 4 个 `jev.decide` generation，均为 `jev-1.13.0`，均包含 input/output；对应 4 次动态 click 的 `JevActionGate` 判断；
- 1 个 `jev.plan` generation，模型为 `deepseek-v4-flash`，与 JEV 节点分开归属；
- 8 个 `execution` tool observation，均包含 input/output；
- 15 个事件和 1 个根 span，用于材料进度、决策、派发、读回关联。

这次任务页面 oracle 正确、耗时 4,694 ms。API 回读原件只保存在 `/tmp`，避免把真实 input/output 固化进仓库；脱敏摘要见 `jev-s5-action-gate-langfuse-readback.json`。

## 真实模型合成页配对

报告 ID：`jev-browser-82a5ef19-371a-4bf0-a369-6e954e5bd0ff`  
模型：`deepseek-v4-flash`，thinking 关闭  
报告 SHA-256：`01abfebdaf534ef42b9ae53a08817dea1fbdbc634ae3943d62d0dc19136809bc`

| arm | 正确/总数 | 总耗时 | 主 LLM 调用 | JEV 请求 | JEV 动作 |
| --- | ---: | ---: | ---: | ---: | ---: |
| shared-agent | 3/3 | 47,850 ms | 25 | 0 | 0 |
| plan-jev | 3/3 | 15,779 ms | 3 | 3 | 24 |

双方均正确的 3 个配对覆盖率为 100%；`plan-jev` 端到端耗时下降 66.24%，主 LLM 调用下降 87.5%。每次 JEV run 都是 1 次 LLM plan、1 次 JEV 请求、8 个 JEV 归属动作，没有 LLM recovery 或 final verify 接管。

### 连续创建两个对象

报告 ID：`jev-browser-c317d440-2277-465c-a641-3c28cb639e2b`  
场景：连续创建“高铁票 553”和“工作餐 480”两条记录  
报告 SHA-256：`c248e139b4650cd953234bcb64f612eb09969cf913d4c64255e61450784f7656`

| arm | 正确/总数 | 总耗时 | 主 LLM 调用 | JEV 请求 | JEV 动作 |
| --- | ---: | ---: | ---: | ---: | ---: |
| shared-agent | 3/3 | 38,214 ms | 22 | 0 | 0 |
| plan-jev | 3/3 | 18,259 ms | 5 | 13 | 12 |

双方均正确的 3 个配对覆盖率为 100%；按配对中位数计算，`plan-jev` 端到端耗时下降 55.26%，主 LLM 调用下降 85.71%。每次均由独立应用状态 oracle 核对两条记录及对应金额，零人工修正，全部 8 次页面派发都有 decision→request→result→readback 关联。

其中一次 `plan-jev` 配对发生了结构化 plan 的引号转义失败，触发 1 次格式恢复和 1 次补充调用，所以三次合计为 5 次主模型调用。该失败被保留在正式报告中；随后收紧 `source` 和精确值契约后，独立重跑的 JEV 三次均为 1 次 plan、零 recovery，报告 SHA-256 为 `9ce99ad1678c6200ecb90d9a5daee9658cbf50cee83c0d6b0c6dcb2b1878396d`。这组后置验证不替换正式配对数据。

### 中途修改第二个同名对象

报告 ID：`jev-browser-7e64b672-06b1-4bab-aa64-9033bd400c2a`  
场景：先填写“高铁票 553”和“工作餐 520”；两个对象自动重排后，用户将工作餐改为 480，并要求继续确认  
报告 SHA-256：`898db30d8d5b83fc5fa2245af28b69613b958cd9da3856ea6f0c55a7cde292aa`

| 结果 | 正确/总数 | 总耗时 | 主 LLM 调用 | JEV 请求 | JEV 动作 | LLM recovery/verify | JEV fallback |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| plan-jev | 3/3 | 15,890 ms | 6 | 6 | 9 | 0 | 0 |

每次执行都包含一次初始 plan 和一次用户补充后的局部 re-plan。除此之外没有主模型接管：第一条记录保持 553，第二条在页面重排后被准确改为 480，确认动作恰好执行一次，最终均为 `ready_for_submit`。独立页面状态 oracle 和 journal object binding 同时核对结果；脱敏摘要见 `jev-s3-mid-run-modification-summary.json`。

### S6 可复现配对与保留集

基准 runner 已从“单场景、按奇偶固定顺序”扩展为可记录 seed 的交叉配对：seed 决定每个 case 的首个 arm，同一 case 的下一次 repeat 自动反转，避免 shared-agent 或 plan-JEV 永远先运行。报告保存 benchmark seed、每个 run 的派生 seed、材料 hash、cohort 和完整失败项。

场景目录现有 12 类：原有 9 类为 `debug`，新增 3 类 `heldout`，分别覆盖原生日期、途中补值，以及“法人实体/报销主体”同义表达加两个同名金额字段的 input/select 混合组件。runner 支持 `--case all --cohort debug|heldout|all --seed TEXT`；独立 oracle 继续直接读取 DOM/应用状态和副作用计数，不使用模型完成结论。

离线 smoke 使用 seed `offline-proof` 在真实 Chrome/真实 SDK bridge 上完成 1/1，独立 oracle 五项全部匹配；原始报告 SHA-256 为 `fdea04cdd812b062f26ed47d03124368788b62a7958523bfdf9264f22ce89e09`，脱敏摘要见 `jev-s6-runner-smoke-summary.json`。定向验证为 14/14：场景目录、cohort 隔离、交叉顺序与指标计算均通过。该结果只验证 runner 和基础 SDK 链路，没有调用模型，也没有把 heldout 结果用于调参。

冻结后首次运行 3 个 heldout 场景各 1 次 plan-JEV，结果为 2/3。失败场景的 plan 完整包含法人、高铁票和工作餐三个目标，但 controller 把原生 `<select>` 中尚未选中的候选文案当成页面完成证据，只填写高铁票金额便错误结束；独立 oracle 检出法人和工作餐仍为空。修复后，同 seed 重跑为 3/3：原生日期、途中补值、同义标签＋同名混合组件均正确，执行关联完整。

修复同时区分“用户给出的业务值”和“原生 option 的派发 value”：前者用于目标/提示语义匹配，后者只用于 `select` 动作和读回。新增回归明确禁止未选 option 触发完成。复跑合计 4 次主 LLM 调用、1 次 JEV 请求、7 个 JEV 动作；其中日期场景的 JEV 终态判断在默认 2 秒超时后发生 1 次 LLM recovery，因此这组只能证明正确性，不能宣称零接管或效率达标。修复后全量单元测试 760 passed / 5 skipped，构建通过，JEV mode/observation 浏览器集成 13/13 通过。前后原始报告 SHA-256 分别为 `e8559112b36225d4cb78c4c91d3ddfe018e7d6ff204a0cb17fe626e6f9c1811f`、`7aa686557c41afc98fa028d3efccc884d29fb06a15d9659dbf91c70c0065ced6`；脱敏摘要见 `jev-s6-heldout-v1-summary.json`。

### S6 首轮 12 类 × 3 次 B/D 配对矩阵

使用 seed `jev-s6-paired-v1` 完成 12 类场景、每类 3 次、shared-agent 与 plan-JEV 交叉顺序配对，共 72 个 run。原始报告 SHA-256 为 `4404b5d4ad9a5ed14d72a5ba74a3f1e8a741ff95ba97436cc7e46e22c8ec4f31`，脱敏摘要见 `jev-s6-paired-v1-summary.json`。

固定分母下，shared-agent 为 28/36 正确，plan-JEV 为 34/36 正确；双方均正确的配对为 27/36，覆盖率 75%。在这些双方均正确的配对中，plan-JEV 中位耗时下降 54.95%，主模型调用中位数下降 66.67%。费用仍全部为 unknown，因此 `qualifies=false`，不能用时延和调用量替代成本门槛。

矩阵保留了两个 JEV 失败而未自动重试。双对象失败由“多值目标过早绑定到第一个标量字段”与 Action Gate 在相同证据上无限 `reobserve` 共同造成；授权失败由单目标计划中的空 coverage 行触发 `PLAN_INVALID`。修复后增加三条通用回归：多值目标不能绑定到单一可写控件、相同 Action Gate 证据只允许一次重观察、单目标空 coverage 行可唯一归并。两个失败类各自独立重跑 3 次，结果均为 3/3；原始报告 SHA-256 分别为 `dd5ca2ad2d5411304104f174c312c562ab3619eabdfe5e117d3be2cb85b2fb76` 和 `0acd90df7339b027c8b5bb1a5e5baa0f72fb4efebeeed08d5d476b5d8585f828`。首轮矩阵仍作为原始证据保留，不以后测覆盖失败样本。

### S6 同材料 C/D 动态能力消融

使用 seed `jev-s6-cd-v2` 完成 12 类场景、每类 3 次、plan-deterministic 与 plan-JEV 交叉顺序配对，共 72 个执行 run。每个 pair 在独立初始页面只生成一次 TaskMaterial，再把同一份材料注入 C/D；36 对的 material hash 全部一致。公共规划共 37 次调用，其中 1 次为有界格式修复，零规划失败。原始报告 SHA-256 为 `08e0e0232b1432041da9526e60d4846dd74ead25f0de9fc4095d25bcc8b3ba2f`，脱敏摘要见 `jev-s6-cd-v2-summary.json`。

固定分母下，plan-deterministic 为 13/36 正确、23/36 `unsupported`，plan-JEV 为 36/36 正确。C 一旦需要语义候选、授权、动态菜单或任务补充就停止，不调用 JEV 或主模型代跑；D 在共享初始材料后，仅在中途修改和缺值补充场景调用局部 re-plan。D 合计 73 次 JEV 请求、100 个 JEV 归属动作；包含共享规划后，C/D 主模型调用分别为 37/58。

双方均正确的 13 对覆盖率为 36.11%。这些都是可精确编译的路径；把同一份公共规划成本计入两组后，两者中位耗时仅相差 0.06%，主模型调用差异为 0。该消融支持的结论是：JEV 的增量价值来自动态分支覆盖，而非让已经可确定编译的动作更快。费用仍为 unknown，因此 `qualifies=false`。

### S6 shared-agent 执行关联补齐

此前 `execution.result/readback` 观察器误放在 `jevEvaluate` 条件分支内，导致 Agent 动作虽已真实派发并读回，模型决策、Runtime 请求和执行结果却无法在同一条观测链关联。修复只把既有执行观察器提升为 Agent/JEV 共用；JEV 指标累计和 controller feedback 仍受 JEV 条件约束，不改变 Agent 决策与执行行为。

回归先稳定复现 Agent 动作成功但缺少 `execution.result`，修复后定向用例与 `tests/agent.test.ts` 全量通过。随后用 seed `jev-s6-agent-correlation` 运行真实 shared-agent 的 `five-field-owned-combobox`：独立 oracle 正确、终态 `ready_for_submit`，7 个执行请求全部同时具备 requestId、decisionId、result 和 readback，`incompleteCount=0`。原始报告 SHA-256 为 `979380316c98955a448c25f2a19f17c6c6b970aa2c75b6a40f75d8c0a448a08c`，脱敏摘要见 `jev-s6-agent-correlation-summary.json`。

### S6 可计费 usage 与已知成本

TypeSafe 官方于 2026-09-15 公布 JEV 输入价为 `$0.042 / MTok`，输出免费。基准现把该价格来源和生效日期冻结进报告，按每个 `purpose=jev` observation 的真实 input usage 计算成本；主模型单价可通过 `BENCHMARK_MAIN_INPUT_USD_PER_MTOK` 和 `BENCHMARK_MAIN_OUTPUT_USD_PER_MTOK` 显式提供。任何缺失 usage 或单价继续记为 unknown，已知 JEV 小计单独保留，不能当作完整总费用。

真实 plan-JEV 样本使用 seed `jev-s6-cost-evidence`，独立 oracle 为正确：9 次 JEV 请求共 16,484 输入 token，JEV 已知成本 `$0.000692328`；两次主模型调用 usage 完整但内部单价未配置，因此总费用仍为 `null`，费用门槛不通过。原始报告 SHA-256 为 `a0e6f2d84533be25d0aa8be8131e9a9e64d9f456750968455c4ce0d724593159`，脱敏摘要见 `jev-s6-cost-evidence-summary.json`。

对保留的 12 类×3 原始报告做同价重算，不重新执行模型：B/D 的 96 次 JEV 调用 usage 全部完整，共 127,929 输入 token，已知 JEV 小计 `$0.005373018`，按 34 个正确完成计约 `$0.00015803` 已知 JEV 小计/正确完成；C/D 的 73 次 JEV 调用中 70 次有 usage，共 94,886 输入 token，已知小计 `$0.003985212`。C/D 尚有 3 次失败调用无 usage，且两组的主模型/共享规划价格仍未知，因此这些数字是可核验下限，不是完整成本或降本率。汇总见 `jev-s6-repriced-known-cost-summary.json`。

最终回归结果：单元测试 772 passed / 5 skipped；TypeScript、生产 Vite 和 IIFE 构建通过；Playwright 145 passed / 4 skipped。

## 当前结论与限制

结论仍为 **No-Go / 继续试验**。原因不是这 3 组失败，而是推广证据尚不完整：

- synthetic 场景目录已完成 12 类 × 3 次 B/D 与 C/D 交叉配对；C/D 证明 JEV 将同一初始材料的完成率从 36.11% 提高到 100%，增量集中在动态分支覆盖。
- JEV 公开单价和 usage 已进入成本小计；当前内部主模型单价仍未配置，因此完整的每次正确完成费用与降幅仍不可计算。
- 未完成真实 Maycur 法人、新建菜单、连续两个同名对象、异步/级联、日期和缺值补充 UAT；中途修改已在 synthetic Chrome 场景完成 3/3，尚待真实 Maycur 页面复验。
- 未完成 App/H5 主表与顺序 Modal 证据，也未测量 M4 所需的人工保存草稿时间。
- shared-agent 的执行关联缺项已补齐并由真实模型场景验证；正式推广仍受费用与真实业务/平台验收缺口约束。

因此，本记录证明 JEV 的“LLM 规划/局部重规划、确定性动作直跑、JEV 推进动态分支”在 12 类 synthetic Chrome 场景中取得更高正确完成率：B/D 的双方正确配对中显著减少主模型调用与耗时，C/D 则把同材料动态任务覆盖从 36.11% 提升到 100%。它不等同于 JEV-S6 的真实业务推广验收完成。
