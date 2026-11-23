# JEV/Gate 六项 E2E 失败根因调查

## 结论与边界

2026-11-17 调查确认六个失败由测试替身与当前请求协议不一致触发，分为三种直接原因。四个 Gate 用例的 `calls=0` 不能解释为同一故障，更不能解释为实际模型请求为零：该变量只统计替身内部进入旧 Gate 分支的次数。同日按本报告结论完成测试夹具修复，原失败、邻例和完整浏览器回归均通过。

本轮未修改产品代码、模型配置或依赖；修复仅同步两个 E2E evaluator 到现行协议。没有放宽响应校验、删除断言、跳过用例或重跑到通过。

| 现象 | 本轮直接证据 | 原因与发生位置 |
| --- | --- | --- |
| Dispatch input/select，共 2 项，`Invalid Jev answer type` | 真实请求是 `arguments.type=noul`，替身返回 `arguments.type=choice, choice=action`；两个无值 entry 邻例仍使用 Choice 并通过 | `tests/e2e/jev-local-dispatch.spec.ts:73–85` 把所有非结果题一律当 Choice；`src/server/jev-local-dispatch.ts:285–296` 已将带值任务参数转为 Noul，`src/server/jev-client.ts:114` 正确拒绝错型响应，SDK 尚未执行 |
| Gate agent，authorization=false/true，共 2 项，`calls=0` | 调试器捕获实际 `risk_judgment` 请求及替身 `state.page.nodes.find` 的 TypeError；两项退出前均 `pendingAuthorization=true`、SDK 结果数 0、观察数组长度 1 | `tests/e2e/jev-observation.spec.ts:38` 仅把含 `repeat_judgment` 的请求识别为 Gate；首次动作实际只问 risk，误入 Dispatch 分支，在第 50 行读取 Gate 根本没有的 `page.nodes` |
| Gate jev，authorization=false/true，共 2 项，`calls=0` | 实际抛错请求为 `arguments.type=noul`，state 只有 task/page；替身对 `undefined` 执行 `toMatchObject({status:'observed',value:'ABC'})`；两项 SDK 结果数 0、无 pendingAuthorization | `tests/e2e/jev-observation.spec.ts:42–48` 把全部 Noul 题当作动作后结果题，提前要求 ABC 的结果读回；此时尚处于动作前参数判断，未进入 Gate |

代码路径均相对项目根目录。原请求/响应见 [定向复现](raw/reproduction.json) 中的 `local-dispatch-wire` 附件；隐藏异常和运行时局部变量见 [调试器记录](raw/exceptions.jsonl)。

## 产生、传播与外层断言

1. **Dispatch 两项：** 页面观察和冻结 PLAN 正常 → 选工具成功 → 发出带值参数 Noul → 替身错误返回 Choice → 协议校验拒绝。不能通过放宽校验器修复；错误响应来自本地替身。
2. **Agent 两项：** 用例虽标记 `mode=agent`，实际调用的是 `core.runScripted()` 来直接驱动共用 Gate 边界，并非普通 Agent 的完整 ReAct 流程。`agent.ts::gateExecution` 对未派发动作传 `dispatch=not-sent` → `JevActionGate.decide` 只发风险题 → 替身误分流并抛 TypeError → Gate catch 将异常归为 `JEV_UNAVAILABLE` 并要求人工授权 → 外层断言仍等待旧分支计数 2，得到 0。低置信注入根本没有执行。
3. **JEV 两项：** FakeToolCallingModel 生成本地任务 → Dispatch 选工具 → 参数 Noul → 替身提前检查动作后结果并抛断言 → `runLocalJev` 外层 catch 进入保留进度/等待出口 → 最后才表现为计数不符。Gate 的风险题分流错误在这个模式也潜伏，但当前执行先被 Noul 错分流截断。

因此 `authorization=true` 在本组用例名里只是 `lowAgain` 的插值，并不证明执行已经抵达用户授权恢复；六项均未完成原定的动作及后续断言。

## 复现与对照

| 尝试 | 结果 | 证据边界 |
| --- | --- | --- |
| 前一轮默认 `npm run test:e2e` | 186 项：176 通过、6 失败、4 跳过；退出码 1 | 完整控制台在本次聊天的前一轮工具记录；原六项 error-context 另保存在 `raw/original-contexts/` |
| 本轮单次定向复现 | 9 项：3 通过、6 失败、0 跳过、0 flaky；退出码 1 | 仅六项失败与 input/select 的 entry、entry-form、combobox 读回邻例；原结果未覆盖，没有重复到通过 |

执行命令：

```sh
RUN_REAL_LLM=0 JEV_LOCAL_LIVE=0 \
NODE_OPTIONS="${NODE_OPTIONS:-} --import=/tmp/jev-e2e-investigation.Q7eSsz/observe-exceptions.mjs" \
npm run test:e2e -- \
  tests/e2e/jev-local-dispatch.spec.ts tests/e2e/jev-observation.spec.ts \
  --grep 'local Dispatch reaches real SDK|Gate uses real SDK fresh handles|combobox button submission' \
  --output=/tmp/jev-e2e-investigation.Q7eSsz/results --reporter=json \
  > /tmp/jev-e2e-investigation.Q7eSsz/reproduction.json \
  2> /tmp/jev-e2e-investigation.Q7eSsz/stderr.log
```

调试器预加载器位于系统临时目录，使用 Node Inspector 在异常抛出时读取请求题键、题型及局部计数，不改写加载源码、不覆盖返回值、不执行用户授权。此轮时间包含调试器开销，不用于性能比较。重现时原临时预加载器需仍存在；长期证据是已保存的原始结果，不声称该临时诊断入口已成为项目 Harness。

Chrome 使用项目原 Playwright 配置及单 worker。两个 live 开关显式关闭，模型来自用例内 controlled evaluator / FakeToolCallingModel；默认配置的模型名仅是上下文标签，不能当作真实 provider 执行。

## 溯源及为什么单测通过

- 调查时 HEAD 为 `247a6e50e529cc14a64db43ba8bf6a695a615e21`，提交时间 2026-10-21 17:20:42 +08:00，标题为“保存 Agent 与 SDK 未验收检查点”。
- 修复前，两个 E2E 文件、`jev-local-dispatch.ts`、`jev-action-gate.ts`、`jev-client.ts`、相关单测及构建/Playwright 配置均与该 HEAD 一致。`agent.ts` 有原本存在的未提交改动，但 AST 提取的 `gateExecution`、`runScripted`、`runLocalJev` 三个完整方法与 HEAD 完全一致。红灯源码哈希见 [修复前源码身份](raw/source-manifest.json)。
- 因而这些具体协议冲突已存在于该已提交检查点，不由本轮 Test Privateer/AGENTS Markdown 配置新增。没有运行“撤回配置”的对照，不把这一结论扩大为配置治理已完整或所有工程行为均无影响。
- [历史浏览器日志](../2026-10-13-jev-semantic-recovery/browser.log) 的 183–208 行记录这六项在 2026-10-13 曾通过，总结为 182 passed。它证明当时记录过成功，不能证明当前源码仍受保护。本轮没有重跑旧版本，也无法从一次批量 checkpoint 提交重建每个细粒度修改的准确发生时刻。
- Gate 的方向变化有明确来源：[归档设计](../../../openspec/changes/archive/2026-10-20-agent-gate-primary-mode/design.md) 第 40 行要求“首次提出的动作只问风险”；同 change 的 tasks 1.3 仍未关闭，不因本次定位变为完成。
- `tests/jev-action-gate.test.ts:45–105` 已分别覆盖首次只问 risk、重复先问 repeat 再问 risk；`tests/jev-local-dispatch.test.ts:19–25` 的单测替身已经按题型返回 Noul。这解释了当前单测通过而 E2E 替身失效的差异：不同层的替身协议没有同步。
- 带值参数 Noul 的准确引入时间及完整采纳依据，本轮未从所读规划和 Git 历史唯一定位。当前代码、单测及真实执行一致使用该协议，足以定位错型来源，但不据此替代对题型与阈值的产品合同审查。

## 观测对账范围

本轮是受控本地测试，没有真实 provider 请求、实际 provider token 或远端模型观测验收目标。记录的是本地替身请求/响应与调试器异常，不能作为服务不可用或 Langfuse 实收结论。

- 本地 Dispatch 的两个失败用例各有 2 个 wire 请求：工具 Choice 一次、参数 Noul 一次；第二次响应错型。
- 本地 Gate-agent 的两个失败用例各捕获一条风险请求的替身 TypeError；`calls=0` 仅是旧分支计数，不能等同于 evaluator 没执行。
- Gate-jev 的两个失败用例均捕获动作前参数 Noul 的替身断言；未抵达 Gate。重复出现的 exception/promiseRejection 是异常传播，不另计模型调用。
- 真实 provider 调用/用量不适用；远端 Langfuse 未查询，远端节点数量、用量及缺失节点未对账，不报告为 0，也不作线上性能、服务健康或真实业务验收判断。

## 修复与回归（2026-11-17）

按上述根因做最小测试修复：

- `tests/e2e/jev-local-dispatch.spec.ts`：在单题受控响应前检查 `question.type === 'noul'`，带值参数题返回 `noul=1`；无值动作题仍按 Choice 候选匹配。
- `tests/e2e/jev-observation.spec.ts`：同时识别 `risk_judgment` 与 `repeat_judgment` 为 Gate 请求；只有 `satisfied` 结果题才检查动作后的 ABC 读回，参数 Noul 不再被当作结果题。

红灯证据为本轮定向复现的 6 失败；修复后执行结果如下：

| 验证 | 结果 | 命令与时间 |
| --- | --- | --- |
| 原失败 + 邻例 | 9 passed / 0 skipped | `npm run test:e2e -- tests/e2e/jev-local-dispatch.spec.ts tests/e2e/jev-observation.spec.ts --grep 'local Dispatch reaches real SDK|Gate uses real SDK fresh handles|combobox button submission'`，2026-11-17 10:55–10:56 +0800 |
| 完整浏览器回归 | 182 passed / 4 skipped | `npm run test:e2e`，2026-11-17 10:56–10:58 +0800 |
| 构建 + 产物契约 | TypeScript/Web/IIFE/产物检查通过；2 tests passed | `npm run build`，2026-11-17 10:58 +0800 |
| 相关单测 | 100 passed / 0 skipped | `npm test -- tests/jev-action-gate.test.ts tests/jev-local-dispatch.test.ts tests/playwright-config.test.ts`，2026-11-17 10:58 +0800 |

运行环境：Node `v26.10.0`，Chrome 使用项目 Playwright 配置，默认受控模式；真实模型与 Langfuse 不适用。构建仍有既有大 chunk warning，未按本任务处理。

修复后的直接改动文件哈希：`tests/e2e/jev-local-dispatch.spec.ts` `9b43c4c9142bcf4932eb0f3d08c708dc72eb0a4effd93962bb8a64791ac2e0d6`；`tests/e2e/jev-observation.spec.ts` `7ce528e6fdc748ef76e5025ab038e641848f8e1d6bb65efc1ea6b2ea6adbe3b6`。除继续存在的未提交工作区改动外，HEAD 仍为上述提交；完整工作区身份以 `git status` / `git diff` 为准。

修复后的完整 E2E 重新执行了原用例的一次 SDK 派发、独立 DOM 读回、刷新句柄差异、二次低置信、授权恢复及结果判定断言。此前“不能证明这些链路可用”的调查期边界已由本轮通过解除；完整 E2E 仍不等价于真实 provider、真实 Maycur 或业务 UAT。

对应项目规则 R02/R06/R10/R11：协议消费者必须同步；原失败必须保留；历史成功绑定其版本；测试通过不能代替真实任务验收。恢复入口为原 JEV/Gate 归档 change 和对应 TCON-JEV/TCON-GATE 需求资产，不把本调查挂成普通 Agent 效率 change 已完成项。
