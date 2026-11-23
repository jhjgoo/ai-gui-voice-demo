# Tasks

## 1. 冻结基线与可观测性

- [x] 1.1【Req: Bounded context projection / TCON-PROJ-01, TCON-CTX-01】在 `src/server/model-observer.ts`、`src/server/agent.ts` 和相关共享类型中为普通 Agent 模型调用记录投影版本、任务/episode/decision 关联、投影估算字节、历史事务/摘要计数、页面 revision、实际 provider input/output usage 与候选省略原因；默认不采集页面正文，验证 `tests/model-observer.test.ts`、`tests/agent.test.ts` 及脱敏断言通过。
- [x] 1.2【Req: Bounded context projection / TCON-PROJ-01】建立 baseline 输入快照指纹与不可变的 trace 摘要产物，使用已确认的 session `b7fcee02-2c06-4e02-810f-c89a57ad0d7d` 及至少一条正常邻例；验证报告必须记录源码/配置/provider/model、完整失败分母、日志 SHA-256 和“无终态/保存 oracle”的证据限制，不复制原始页面或用户值。
- [x] 1.3【Req: Bounded context projection / TCON-CTX-02】为 journal 事务边界补充测试夹具，证明 action、result、observation、用户修改和未知派发不能被摘要或尾部裁成互相分离的片段；验证 `tests/workspace-journal.test.ts` 与 `tests/context-projector.test.ts` 的旧红测在新实现前确实能抓住拆分错误。

## 2. 宿主事实投影与历史压缩

- [x] 2.1【Req: Bounded context projection / Scenario 长历史被紧凑投影】在 `src/server/context-projector.ts` / `src/server/workspace-journal.ts` 实现只由已有 journal 事实生成的有界 `historyDigest`（或等价最小结构），显式区分用户要求/修改、对象归属、动作 dispatch、effect、读回、未知/冲突和未完成项；不得调用第二个模型或加入业务名称/case 分支。验证 `tests/context-projector.test.ts` 覆盖字段保留、旧句柄不可执行和摘要失败回退 baseline。
- [x] 2.2【Req: Bounded context projection / Scenario 用户中途补充或修改任务】贯通用户变更和 checkpoint/投影的版本与适用对象：同一 task 保留按顺序排列的 `userModificationHistory`，撤回、补充和修改不被旧摘要覆盖，新任务不继承上一个 task 的历史。机制层验证 `tests/workspace-journal.test.ts`、`tests/agent.test.ts`、`tests/context-projector-variants.test.ts`；修改对连续同名/相反要求的完整业务判定仍由 2.3、4.2 和 5.3 取证，不因本项完成而关闭。
- [ ] 2.3【Req: Bounded context projection / Scenario 多个对象有相同字段名称】为重复字段、多对象、部分成功、sent-unknown、保存后读回和额外结果清理增加反例；独立 oracle 检查对象归属、字段终值、未重复副作用和保存结果。验证不得只检查投影 JSON schema，需运行 `tests/e2e/real-llm-expense-flow.spec.ts` 或等价受控 Runtime 入口并保留失败样本。

## 3. 页面按需投影与模式隔离

- [x] 3.1【Req: Bounded context projection / Scenario 页面更新后历史包含旧句柄】在 `src/server/model-projection.ts` 与 `src/server/agent.ts` 将首轮、恢复、document/pageRevision 变化和结构变化标为完整 action-space 投影；连续同 revision 的局部回合可使用有界 scope/变化投影，但 `execute_page_action` 仍以最新 observation/alias map 校验。验证 `tests/model-projection.test.ts`、`tests/context-projector.test.ts`、`tests/agent.test.ts` 和 stale/hidden-target E2E。
- [x] 3.2【Req: ReAct mode ownership】证明普通 Agent 不经过 JEV PLAN/Dispatch、Agent system prompt 和工具语义未改变；Gate/JEV/Scripted 分支不受新 variant 影响。验证 `tests/jev-agent.test.ts`、`tests/agent.test.ts`、`tests/server-routing.test.ts` 与运行模式隔离断言。
- [x] 3.3【Req: Bounded context projection / Scenario 长任务仍超过模型上下文】保持 `ContextBoundAgentLoop` 一次 compact-and-retry、工具不重放和 `CONTEXT_EXHAUSTED` 出口；为投影构造失败、provider context-length、摘要不合法和超限回退增加集成测试。验证 `tests/context-bound-agent-loop.test.ts` 以及失败日志中的 reason code/终态分类。
- [x] 3.4【Req: Bounded context projection / Scenario 用户回答恢复后旧目标失效】在 `src/server/agent.ts` 保持用户回答恢复时旧目标零派发；当目标 repair 仍重试旧 alias，先强制新鲜观察且下一轮使用完整 action space，再由模型选择当前支持目标。验证 `tests/agent-compact-action-space.test.ts` 的 red/green 用例和普通重复 invalid target 仍失败的邻例；真实 Runtime/Langfuse 验收保留在 5.3。

## 4. 固定条件的模型与完整任务对照

- [x] 4.1【Req: Bounded context projection / Scenario 投影格式节省字节但未节省模型 tokens】扩展 `testing/TCO.md` 的 TCON-PROJ-01、TCON-CTX-05/06 与新 change 证据入口，定义 baseline、candidate、provider usage、模型调用、工具耗时、正确任务总耗时、错误对象/字段、额外副作用、保存结果和成本未知的统计口径；验证 OpenSpec 链接与迁移 hash 一致。
- [ ] 4.2【Req: Bounded context projection】使用相同 provider/model/thinking/tool choice、任务输入、页面起始状态和运行配置，交错执行 baseline/candidate 的固定任务集，覆盖正常邻例、长页面、多对象同名字段、中途修改、异步等待、保存和 provider/context-length 故障；每轮保留所有失败、超时、跳过和未执行项。验证 `docs/validation/2026-10-20-agent-long-task-efficiency/` 中的版本化报告、原始结果路径和独立页面/业务 oracle。
- [x] 4.3【Req: Bounded context projection】只有 candidate 同时满足 provider input tokens 至少下降 15%、正确任务中位总耗时至少下降 10%、完整任务成功率不低于 baseline、无新增对象/字段/额外副作用/保存失败时，才允许开启默认 variant；否则保持 baseline。验证自动统计脚本的门槛判定和人工复核，禁止以单题通过、字节数或模型自报完成勾选任务。

## 5. 文档、回滚与最终验收

- [x] 5.1【Req: Bounded context projection / TCON-PROJ-01】更新 `README.md`、`openspec/README.md`、`openspec/project-context.md` 和 `openspec/roadmap.md`，只记录已实施且有证据的 Agent 优化状态；明确 JEV/Gate 归档仍为暂挂、普通 Agent ReAct 边界不变，并保留历史文档路径。验证 `openspec validate --all --strict --no-interactive` 与 `python openspec/migration/check.py`。
- [x] 5.2【Req: Bounded context projection】提供显式实验开关、默认 baseline、关闭候选即可回滚的运行说明；验证候选关闭后模型输入语义、SDK 协议、journal 原始记录和普通 Agent 任务结果与变更前一致。
- [ ] 5.3【Req: Bounded context projection / TCON-PROJ-01, TCON-CTX-01..06】完成单元/集成/构建/受控浏览器/真实 provider 对照后，按 `testing/TCO.md` 分层回填证据；未完成的真实业务、Maycur Web/App/H5、费用和生产部署保持开放，不得以文档齐全或 OpenSpec 通过宣称产品验收。
