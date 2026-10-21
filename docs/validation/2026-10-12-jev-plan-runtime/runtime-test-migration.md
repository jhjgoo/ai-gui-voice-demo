# Daily runtime 测试迁移（TCON-JEV-01/02/03/05/06/08/09/10/12）

2026-10-12。范围仅 `tests/jev-agent.test.ts` 与本证据目录，产品实现由并行实施者负责。使用 writing-unit-tests 与 Ponytail；沿当前 SDD/OpenSpec local PLAN 合同，不新增 legacy runtime 开关。

原文件完整保留为 [jev-agent-before-migration.ts.txt](jev-agent-before-migration.ts.txt)，切入口后的原始 45 项失败保留在 [unit-runtime-initial.log](unit-runtime-initial.log)。这些失败主要是把旧 `slots` / 三表材料、`fill_plan_patch`、旧 Choice 题目喂给新入口，并不能直接解释成 45 个新产品缺陷。旧 controller 仍由 `tests/jev-fill-controller.test.ts` 的直接测试执行，不用测试专用入口伪造日常兼容。

## 行为映射与退出的旧前提

| 旧用例/前提（原文件中的名称或组） | 新入口的独立观察与对应测试 |
|---|---|
| freezes selected mode；pre-JEV prompt hash | 原测试原样保留；模式冻结、普通 Agent systemPrompt SHA-256 不变。 |
| scripted/common Gate switch | 原两参数测试保留；真正 daily Gate 开关、SDK/语义逐动作授权、拒绝与取消由 `jev-local-runtime.test.ts` 覆盖。 |
| batched slot mapping + 一次 llm_verify | 新 `fills exact requested values...`：显式 Name/Amount/City oracle，精确 `001.2300`，实际执行目标顺序、新鲜句柄版本、最终 PLAN 输入的真实字段值及 3 条执行记录。退出旧固定 2 次 JEV/1 次旧 verifier 假设。 |
| probabilistic fixture/order/wrong-high/close/missing/timeout helpers | 新 oracle 通过显式字段名称和任务字面值选择，不取第一候选；Choice .26 路由/.51 参数均合法执行。超时、缺 answer 保留独立负例。底层候选重排与协议拒绝仍见 local-dispatch/client/controller suites。 |
| unknown effect happened；lost acknowledgement | `reconciles a lost/unknown-applied receipt...`：只发一次目标操作、实际字段值、重新 observe、unknown 事件和保存的读回。 |
| unknown effect absent | `absent unknown effect...`：结果未知先回 PLAN，再以新 requestId、新页面版本重新派发；最终精确值。退出宿主旧一次重试策略。 |
| goal-scoped plan/generated_value gap repair | 当前不再要求三表 gap 或 patch；由同一 PLAN 返回当前任务/ask_user。多轮问答、无效结构 repair、用户修改失败后重试覆盖新日常行为。旧材料 gap 合并算法仍在直接 controller/task-material 测试。 |
| late pause/abort | `does not dispatch a late JEV route...`，检查 AbortSignal 和 0 次 SDK 派发；另加真实入口 stale argument 拒绝。 |
| failure without ReAct；malformed response | provider timeout/malformed 参数化测试：0 动作、waiting、0 llmRecoverCalls，保留原分层边界。 |
| Dispatch confidence veto/feasibility LOW_CONFIDENCE | 已被用户批准的无 Choice 概率否决替代；新测试 .26 路由与 .51 参数可执行。Noul 结果仍独立判定；无效果/错误值返回未知并交 PLAN，不能借 SDK satisfied 宣告完成。旧 feasibility 题型只保留在 legacy controller。 |
| missing object binding / scope recovery / dropdown missing owner / missing surface | 退出三表 objectRef 与 ReAct recovery 编排断言。local-dispatch 原测试持续直接覆盖 portal ownership、跨对象约束、未知 anchor、scope/候选和拒选；本入口新增无效 target repair、stale answer 拒绝、no-effect 转 PLAN。未将这些直接测试宣传成浏览器业务验收。 |
| missing configuration | 保留“任何观察/动作/PLAN 前停止”；新入口统一 parked waiting 而非旧 `task.failed`。明确绑定原生 provider，避免凭据或环境默认漂移。 |
| oversized page recovery | 新测试加入 513 个干扰字段，要求实际三字段仍正确且无 ReAct。退出旧必须先拒绝再 observe 的策略断言。 |
| actions vs dispatch/readback metrics | `reports separate provider calls...` 核对 9 调用、6 应用决策、3 action、3 dispatch、3 独立结果核对、3 PLAN 与无 ReAct；不再把旧 binding 聚合计数套入工具循环。`jevReadbacks` 是核对次数，不能单凭次数当正确完成。 |
| satisfied receipt but no effect/wrong readback | 两个负例保留实际错误/空字段、1 次派发及不完成；PLAN 输出 waiting 固定，证明宿主确实把独立结果交回。不能据此声称真实模型必然作出正确完成判断。 |
| SDK dispatch-only native readback | 实际三字段正确 + 独立结果检查 3 次 + 完成。 |
| delayed readback attribution | `delayed field readback...`：首个旧观察导致 RESULT_UNKNOWN，重新观察后的 PLAN 实收 Alice，无重复派发；不要求旧 operationId/binding 事件格式。 |
| pause/resume plan/counters/fresh handles | 保留执行历史、原始 factsVersion、新 AbortController、三个实际值、无重复目标，恢复必须新 PLAN。退出旧“只 PLAN 一次”断言。 |
| pause during in-flight execution | 实际第一字段已改变、只一条执行证据且保存 after=Alice，即便先 pause 后 promise continuation。 |
| Langfuse summary privacy/root/captured decision | 两种 capture 配置通过 fake HTTP 收集完整 wire span；一个根、每阶段 3 generation、共同 parent、终态、原始概率与 summary 不泄露 Alice。不声称完成远端 Langfuse 验收。 |
| ordinary Agent independence/required fields/unknown receipt | 原行为保留：无 JEV、原 required-field guard、unknown receipt 不能靠 finish 绕过。JEV 完成由任务终点 PLAN 语义判断，不强加页面上所有 required 字段。 |
| three user answers/estimate instructions | 三轮真实 resume 调用，PLAN 备值才写字段，估值指令本身不会写入 Amount，factsVersion=4，0 ReAct。退出 gap ID/patch version 格式。 |
| invalid PLAN reference/schema/persistent/continue | 改为当前 target/schema 校验；非法先修复再派发，连续非法等待，明确 continue 重试且 factsVersion 不增。 |
| cancel/expired/same answer another source | 取消/过期/非法 option 均不改变 facts、不再次 PLAN、0 动作；已回答问题跨来源重复也不可复活。 |
| host decision identity | provider state 不含 taskRevision/goalId；observer 保留 batch revision/host task ID 与专用阶段。退出旧 value revision/slot 字段格式。 |
| thinking config | 每次 PLAN bind 检查 auto/required，实际三字段完成；退出旧强制 fill_plan 单工具与只 bind 一次。 |
| conflicting field intents/empty patch | 退出三表互斥引用修补协议；legacy controller 直接测试继续负责。新局部 result/constraint/unknown 转 PLAN 在 local-dispatch 与 runtime suites 覆盖。不能声称已验证真实模型绑定纠错。 |
| amendment patch/failed amendment retry | 用户修改经 PLAN 才改变 Amount=25；非法 PLAN 无副作用、修改事实保留、continue 可重试；退出伪造 gap 与 patch 协议。异步进行中修改取消旧决策由 local-runtime suite 覆盖。 |
| scripted amendment / Aliyun-only config | 两个原测试原样保留，脚本不因修改文本生成操作、provider 凭据隔离。 |
| budget（新增入口保护） | `step exhaustion...`：2 个 SDK 请求额度（观察+动作）后只改变一个字段，等待且不能完成。无扩大预算。 |

## 执行证据和失败解释

- 首轮新夹具：[runtime-test-migration-initial.log](runtime-test-migration-initial.log)，38/40，通过以外两项都是夹具错误：把仅两候选的参数 choice 设成 .26 时另一候选 .74 导致协议不合法；maxSteps=1 已被首次 observe 消耗，不可能再执行 1 次。修正为合法 .26 五候选路由/.51 双候选参数、2 个 SDK 请求额度；没有改产品或放宽其协议/预算。
- v2：[runtime-test-migration-v2.log](runtime-test-migration-v2.log)，40/40。
- v3：[runtime-test-migration-v3.log](runtime-test-migration-v3.log)，43/43，增加完整 metrics 与两种 capture wire 检查。
- 最终增加延迟读回、stale argument 集成，并执行 `npx vitest run tests/jev-agent.test.ts tests/jev-local-runtime.test.ts tests/jev-local-plan.test.ts tests/jev-local-dispatch.test.ts tests/jev-fill-controller.test.ts tests/model-observer.test.ts`，**6 文件、552/552 通过，其中迁移后的 jev-agent 45/45，legacy controller 346/346**，见 [runtime-test-migration-final.log](runtime-test-migration-final.log)。
- 随后仅细化单字段/修改/补值测试的 taskInput，使固定 PLAN 终点与测试用户请求一致；[runtime-test-migration-fixture-scope-final.log](runtime-test-migration-fixture-scope-final.log) 再验 45/45。
- `npx tsc --noEmit`：见 [runtime-test-types.log](runtime-test-types.log) 及最终 [runtime-test-types-final.log](runtime-test-types-final.log)。

所有结果均是受控模型/SDK替身机制证据。没有调用真实 provider、浏览器或业务后台，没有重启服务、修改环境或提交。没有新增 skip；没有用总体单测数量替代原验收矩阵。
