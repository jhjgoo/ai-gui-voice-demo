# Server slice validation

目标：在现有脏工作区修复 Q03、Q08 消费者、Q10、Q12 与 server production unused；不改变默认 baseline、模型预算或实验入口。共享入口、协议和 SDK/UI 由其他工作者负责。

## Integration notice

- `PageActionBatchResult.observation` 的 null 异常结果由 SDK 工作者提供；server 必须保留未知结果并要求新观察，不能替换为旧观察或重放。
- `stoppedAt` 为零基失败项或首个未执行项，完整成功省略。
- candidate 摘要分类改为事务序号引用；事务正文只在 digest 或 recent history 保留一份。历史自由文本不声明 active，taskInput 保留修改顺序。
- 正式 AgentCore 删除 `jevState` 和不可达旧 Controller 路径；独立 JevFillController、直接测试与 benchmark 入口保留。依赖旧内部属性的测试需证明不可达后退休，不能恢复死 API。
- 此切片只维护本报告；共享 tasks/TCO/LESSONS 由主协调者合成。当前工具未暴露跨 chat 通信，集成提醒已在 commentary 和本报告提前提供。

## Initial evidence

- `npx tsc -p tsconfig.source.json`，失败：server unused 为 agent reason、server FormSession、实验类 verifyMaterialCompletion/expectedValues；同时存在其他工作者正在迁移的旧 candidate UI 协议错误。
- 执行计划：先定向 RED，逐项修复后 GREEN，再跑所涉 server/agent/journal/projector/JEV 单元及 source 类型检查。禁止真实 provider、完整 E2E、build、提交和部署。
- Model the Domain 原则：stale 集合归属 socket，phase 分派之前消费；复用既有注册表，不增加恢复状态机。
- Type System Discipline 原则：消费者接受协议中的 nullable observation 并显式分支，不构造替代页面事实。

## Outcome

Q03、Q08 server 消费者、Q10、Q12 与 server unused 已实施并通过本地定向回归。正式模式保持 Agent ReAct、JEV local、scripted；candidate 默认仍为 baseline。最终 `tsc --noEmit` 与 `tsc -p tsconfig.source.json` 均无错误。未运行全套测试、完整 E2E、build、真实 provider 或真实业务验收，不宣称运行服务已加载本轮改动。

相关 10 文件回归为 623/623。随后补充两项停止位置文案测试并清除残余旧 disposition，受影响消费者分别补验 167/167 与 235/235。benchmark 调用方补验 33/33。这些轮次有重复测试，不能相加为独立覆盖数。

## Changes and ownership

| 问题 | 修改位置 | 独立检查 |
| --- | --- | --- |
| Q03 | `src/server/server.ts`，stale 注册表移入 socket closure，在 phase 分派前按 pageId/sessionId/requestId 消费 | 真实本机 WebSocket：A 在途请求取消超过 5 秒，B 处于 task、tools、ready 时收到 A 迟到结果，B 完成且连接不关闭；既有跨 socket、暂停恢复和连续问答回归同时通过 |
| Q08 | `src/server/agent.ts`，Gate 批首项失败 stoppedAt=0，成功后仍有后续项 stoppedAt=1，完整成功省略；保留 first.observation 的 null | Gate rejected、uncertain、单项成功及多项首项成功；第一项和第二项失败的用户文案分别为第1、第2项 |
| Q08 | `src/server/agent.ts`，null 批观察不进入 registerObservation、diff 或 journal observation | failed/partial 批含 uncertain 子结果时保留 journal 待定事实，清除当前可执行观察与别名，进入 waiting_user，继续时需新观察；无第二次模型调用、无重放、无伪造完成 |
| Q10 | `src/server/context-projector.ts`，digest transactions 存正文，completedTransactions/unknownDispatches 存 source sequence 引用 | recentTransactionLimit=0/1/3 时每个唯一动作值只序列化一次；unknown dispatch 在 recent 或 digest 中均可定位；baseline 与异常摘要回退保持一致 |
| Q10 | 同文件，`activeUserModifications` 改为 `userModificationHistory` | amount=25 → city=Paris → amount=10 全部按顺序保留，不推断字段取代关系，不标历史修改 active；taskInput 原样保留 |
| Q12 | `src/server/agent.ts`，删除旧 jevState 初始化、恢复、Controller 建立、旧决策循环及仅供其使用的遥测 helper/disposition | 正式模式只初始化相应状态；既有 JEV local、Agent、Gate、scripted 回归通过；Agent prompt hash 未变 |
| Q12/unused | `src/server/jev-fill-controller.ts`，仅删除 private verifyMaterialCompletion | 修改前 `rg -n 'verifyMaterialCompletion' src tests scripts` 仅命中该定义，无直接实验调用；实验 Controller 其余代码及 346 项直接测试保留并通过 |
| unused | `src/server/server.ts` 的 FormSession import、`src/server/agent.ts` 的未读 reason 参数及删除分支后产生的 import | source noUnusedLocals/noUnusedParameters 检查通过 |

本切片未修改 `workspace-journal.ts`。其现有记录、事务边界和按 task 清空行为已足够，复用并回归即可。此文件在工作区的已有 diff 属于此前工作。未移动历史目录、未修改模型预算或阈值、未编辑 SDK/UI 或共享协议。

测试修改限于 `tests/server-routing.test.ts`、`tests/agent.test.ts`、`tests/context-projector.test.ts`、`tests/context-projector-variants.test.ts`、`tests/jev-agent.test.ts` 和 `tests/jev-common-gate.test.ts`。保留已有脏改动。旧 projection 断言迁移到新的引用/历史名称，不删除行为覆盖；本轮没有发现需要退休的旧 JEV 测试，也未恢复死 API 迁就测试。

### Subsequent script ownership grant

主协调者依据本轮完整整改授权，将 `scripts/benchmark-jev-browser.ts` 的旧注入分支纳入该切片。检查结果：

- 当前 `AgentCore.createRun` 只建立 localJevState，从不初始化 jevState。原文件确实曾创建 jevState，但 `runLangChain` 在 mode=jev 时立即转入 `runLocalJev`，不消费旧 material。不能把“从不消费”误写为旧代码“从未创建”。
- `liveRun` 唯一调用在 main；presetMaterial 仅用于第633–638行旧注入，删除参数、注入分支和对应实参。
- `prepareSharedMaterial` 和 `deterministicRun` 直接创建 JevFillController；后者仍写入 state.material/taskInput/planVersion/planFactsVersion。它们以及 main 到 deterministicRun 的 material 实参全部保留。
- 没有更改 benchmark 比较、成本或报告公式。历史 sharedPlanning/dispatch-shape 标签是否能代表当前 formal local 路径的配对收益不在这次死分支清理中认证，不能用本轮 import/CLI 测试声称真实实验有效。

## Commands and all attempts

以下命令均在仓库根目录执行。完整原始输出位于 [server-evidence](server-evidence/)；文件名与 `/tmp/` 执行输出同名。定向 `-t` 产生的 skipped 为未选择的测试，不计为通过。

| 命令 | 结果 | 原始记录 |
| --- | --- | --- |
| `npx tsc -p tsconfig.source.json` | 首轮失败，server unused 及并行迁移中的 candidate UI 类型错误 | [初始类型检查](server-evidence/server-unused-before.log) |
| `npx vitest run tests/server-routing.test.ts tests/context-projector-variants.test.ts tests/jev-agent.test.ts -t 'cancellation-timeout\|serializes each\|initializes only'` | RED：5 failed、2 passed、66 未选择；另有1个连接已关闭的 uncaught exception，来自旧错误路径，未隐去 | [首轮 RED](server-evidence/server-red.log) |
| `npx vitest run tests/agent.test.ts tests/jev-common-gate.test.ts -t 'parks a .* batch with null\|reports the first Gate batch result'` | 首版5失败，其中 fixture 使用非法单动作 failed/带额外字段 uncertain、空批结果；Gate 两项超时，不能算产品 RED | [无效 fixture 尝试](server-evidence/server-batch-red.log) |
| 同上 | 修正为 SDK 当前合法批 failed/partial、uncertain 子结果和 rejected 单动作后，5项断言失败，175未选择。捕获 null 读回崩溃、虚构旧观察与 stoppedAt 错误 | [合法 fixture RED](server-evidence/server-batch-red-valid.log) |
| `npx tsc -p tsconfig.source.json` | 两次处理中检查失败，包含删除未结束的旧符号、nullable 消费者和并行 SDK/UI 类型错误；仅为诊断，不充当 RED 证据 | [处理中1](server-evidence/server-unused-mid.log)、[处理中2](server-evidence/server-unused-mid2.log) |
| `npx vitest run tests/server-routing.test.ts tests/context-projector-variants.test.ts tests/jev-agent.test.ts tests/agent.test.ts tests/jev-common-gate.test.ts -t 'cancellation-timeout\|serializes each\|initializes only\|parks a .* batch with null\|reports the first Gate batch result'` | GREEN：12 passed，241未选择，无 unhandled error | [定向 GREEN](server-evidence/server-green-targeted.log) |
| `npx tsc -p tsconfig.source.json` | 通过，范围外 source unused/type 阻塞已消失 | [source 检查](server-evidence/server-unused-after.log) |
| `npx vitest run tests/server-routing.test.ts tests/agent.test.ts tests/context-projector.test.ts tests/context-projector-variants.test.ts tests/context-projection-recovery.test.ts tests/workspace-journal.test.ts tests/jev-agent.test.ts tests/jev-common-gate.test.ts tests/jev-fill-controller.test.ts tests/agent-page-projection-variant.test.ts` | 10文件，623/623通过，无 skip | [模块回归](server-evidence/server-regression.log) |
| `npx vitest run tests/agent.test.ts tests/context-projector.test.ts tests/context-projector-variants.test.ts` | 补充停止位置文案和历史命名断言后，167/167通过 | [消费者补验](server-evidence/server-final-consumers.log) |
| `npx tsc --noEmit` | 失败：benchmark 旧 jevState 7处引用；另一工作者 tests/dev-launcher.test.ts 的 child stdout/stderr 4处 nullable | [集成类型检查](server-evidence/server-typecheck-integration.log) |
| `npx vitest run tests/agent.test.ts tests/jev-agent.test.ts tests/jev-common-gate.test.ts tests/agent-page-projection-variant.test.ts` | 清除最后的旧 disposition 和常量模式分支后，235/235通过 | [最终 Agent 补验](server-evidence/server-final-agent.log) |
| `npx tsc -p tsconfig.source.json` | 最终通过 | [最终 source 检查](server-evidence/server-source-final.log) |
| `npx vitest run tests/benchmark/jev-browser-cli.test.ts tests/benchmark/jev-autonomy-metrics.test.ts` | 删除获授权的 benchmark 死注入后，33/33通过；2000ms telemetry 警告来自 fake timer + mock 挂起测试，并非真实 provider/远端调用 | [benchmark 消费者](server-evidence/server-benchmark-consumers.log) |
| `npx tsc --noEmit` | 最终通过；dev-launcher 类型错误由另一工作者修复 | [最终集成类型检查](server-evidence/server-typecheck-final.log) |

## Version and gates

环境为 macOS、本地 Node `v26.10.0`、npm `11.19.1`、Vitest `3.2.7`。HEAD 为 `247a6e50e529cc14a64db43ba8bf6a695a615e21`，工作树带既有修改，无提交。最终相关源码、协议、配置和测试身份见 [source.sha256](server-evidence/source.sha256)，已运行 `shasum -a 256 -c docs/validation/2026-11-17-quality-remediation/server-evidence/source.sha256` 并全部通过；限定本切片代码与测试的 `git diff --check` 通过。初始治理工作区身份由主协调者持有；本报告不以 HEAD 假装整个脏树身份。

| 门禁组 | 本切片检查与限制 |
| --- | --- |
| R01/R02/R12 合同与共同原因 | 依据已有 change design 3/5/6 和 tasks 2.2、3.1–3.3；主协调者补充分配同一已授权整改中的 benchmark 调用方。共同消费者与三模式已核对，共享 LESSONS/TCO/tasks 的写入交主协调者 |
| R03/R04/R07/R15 模型输入 | 保留有序原始 taskInput、历史 provenance、baseline 默认及 prompt hash；候选机制测试通过，真实模型采纳门槛仍开放 |
| R05/R08/R13/R14 运行与派发 | 真实 WebSocket 生命周期、null 结果不伪造观察、不重放、Gate 停止位置和既有授权恢复回归通过；未改变 provider 重试 |
| R06/R09/R10/R11/R16 证据 | 保留失败、无效 fixture、超时和未选择项，按最终文件 hash 绑定；无真实 provider 或 Langfuse 调用，因此未做双轨远端验收，也不声明遥测恢复或性能收益 |

使用 Test Behavior, Not Implementation 原则，以 socket 存活、新任务完成、模型实际输入和 SDK 派发数量作 oracle；Prove It Works 原则使结果限制在实际执行的本地层级。最终为作者自审，当前宿主无可用子代理工具，未伪称独立审查。

## Handoff and remaining limits

主协调者可将本报告关联 tasks 3.1、3.2、3.3 和 2.2 的 server 消费者。SDK 协议端、UI 和最终整套门禁由对应工作者及集成阶段负责。建议共享资产登记可执行规则：迟到回执的归属检查应先于 phase 分派；摘要分类只引用事务身份；正式入口清除旧状态时同步检查测试与脚本的全部消费者；缺少读回不能填入旧观察。

没有真实模型、浏览器 E2E、业务 UAT、运行服务重启、Langfuse 双轨数据或候选输入收益证据。完整 build、verify:contract、完整测试套件及 OpenSpec 全局校验未在本切片运行。未改或放宽预算、阈值和默认模式；未提交、部署或归档。
