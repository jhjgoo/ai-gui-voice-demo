# Standards 独立审查（2026-10-13）

审查固定点为本目录 `before/` 与 `before-manifest.json` 的实际 dirty 基线；6 个 before 文件哈希全部一致。逐文件统一 diff 对比当前候选，未使用 HEAD 替代基线，未修改产品代码。代码图两次检索无目标节点，按已知路径读取源文件补足。

## 发现

**0 项可确认的新增实现缺陷，0 项需要修改的代码味道。** 本结论限于以下读取范围，不能据此关闭真实模型或业务验收任务。

- **R02/R05：** `agent.ts` 的语义障碍键去除模型 intent/constraints，保留页面/用户事实版本/成功执行进展、实际锚点位置、精确备值、阶段及原因。首次拒选仍先新观察再回 PLAN；下一次同障碍才等待。改变锚点、备值或事实会改变身份；观察 ID/revision 单独更新不制造进展。既有部分请求成功清障机制未被本次改动放宽。
- **R03/R04：** 局部 JEV resume 不再把同一答案作为裸文本重复追加。`projectUserFacts` 只对同 questionId 的既有配对组装 answerToQuestion，递归保留 prior、amendment、humanHandoff；未匹配旧格式原样保留。未引入答案值解析、业务词匹配、权限扩大或新增智能决策层。
- **R02 模式隔离：** createRun 仅为 JEV 创建 localJevState，runLangChain 仅在 JEV 进入 runLocalJev。恢复条件的新增 `!localState` 不改变普通 Agent 答案追加；Gate 的待授权分支原样保留。专用 PLAN Prompt、tool/schema 修改不进入普通 ReAct Prompt。
- **R01/R06/R11：** 本轮行为已在现有 design/tasks 文末写入。机制红日志保留近义拒选和裸回答失败；绿日志记录 116 项 runtime/plan 检查，配对投影另有红绿记录。下表绑定本次实际读取版本；不重复运行主线程已执行的工具检查。

## 证据边界

Prompt 文本及 JSON 形状断言只能证明发送合同，不能证明模型按问题归属答案、阶段规划正确或整个任务成功。R03/R07 的真实正反语义、R09 远端实收、R10 完整尝试与成本、R11 日常加载版本仍须由主线程的真实验证及交付记录判断。本轮 tasks 5.1～5.6 当前保持未完成，审查没有将其勾选。

障碍键没有意图语义分类：同锚点同值同事实的另一种仅文本任务不能靠改措辞获得无限重试。这是本轮明确合同，已有换锚点/换值相反例；若真实合法任务需要不同恢复机会，须保留具体失败证据再修订合同，不能把任意模型改写当成进展。

## 实际读取范围

6 份完整 diff；agent.ts 的 createRun、resumeRuntimeTask 相关段、runLocalJev、recordLocalExecution 及 runLangChain 入口；jev-local-plan.ts 全部组装/接纳/调用与事实指纹；jev-local-dispatch.ts 路由/参数/结果消费者；jev-plan-prompts.ts 本轮专用 Prompt；两份测试的新增用例及相关恢复/Gate用例。规范读取 AGENTS R01～R12、LESSONS L01～L11、OpenSpec README/project-context/roadmap、runtime-mode-isolation spec、本轮 recovery design/tasks 文末。核对 runtime-red-v2/runtime-green-v2、answer-projection-red/answer-green 日志；没有审计所有真实模型输出。

## SHA-256

| 文件 | before | 审查时 current |
| --- | --- | --- |
| `src/server/agent.ts` | `0a25dd9be6bab02cebd8ffb8210f2f52d011d0ac13431e51298760ad5b985ab1` | `ef93712a8988370cabfbccee15e3ddb5af7b7fa6ba141cfeaa0e0aa81cfac4e5` |
| `src/server/jev-local-plan.ts` | `2c6f3c22ad7f497ab72b7424b536cf162bf9951b793e6e22ecae8eb8f162377f` | `69add03db4ed26bae6f0157ed09de12548ca4144306cfe0d65aff5479be44b9e` |
| `src/server/jev-local-dispatch.ts` | `b5aacc8e045a6aea2f3b224cf5ca221208e3f88ee6679787eb6c309e7026929e` | `00643ef22fdbf330f1c20efb2c21d3c4e57c69d433d8ad4bb93cdb044e09d513` |
| `src/server/jev-plan-prompts.ts` | `5444231055ce35d46c4b2c63d93f22a08b700b4db32681aaec587d455725f742` | `55c20b0190e2cca75c458da1397813021781cb4a596faaa92897c4c4650698c4` |
| `tests/jev-local-runtime.test.ts` | `fb131b7938e2efe31b99d3398ce3f6ed16e75720c1236a377e228765eeb934d6` | `ddd59099cc6081bb06887549bb663c3df02dd4f11065eab314c140fa348af3a2` |
| `tests/jev-local-plan.test.ts` | `ae9efebe9e304a118248825c1922c5ccbee1b18576fd946bb7e3665db8bba929` | `99f041a5cac47112d07706fc3c3cdb7e027434c53e084e4f50252612bdf133a4` |
