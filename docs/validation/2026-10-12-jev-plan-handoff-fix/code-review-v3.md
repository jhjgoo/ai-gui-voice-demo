# v3 独立代码审查

当前结论：取消边界 P2 经修复与独立复核已关闭，本轮审查未发现剩余产品缺陷。观察等待是通用事实读回，没有业务词判断、测试夹具识别或机械完成判定。以下保留初次发现和复现，并在末节记录关闭证据；本报告仅是代码与受控取消证据，不代替完整业务验收。

## 范围与版本

只读审查 PLAN `observe_page` 出口、`observeLocalPageChange`、工具 schema 的必填 constraints、Dispatch 参数弃权回 PLAN，以及 `loop.ts`/`loop-delayed.ts` 的宿主等待。按 `challenging-test-designs` 的独立审查要求工作；没有修改产品、发起模型请求或代写修复。

MCP graph 找到旧的 PLAN/Dispatch 符号，但 coverage 对本轮文件报告 `metadata_changed`；因此读取当前源码。审查时 SHA-256 与 `source-v3.json` 六项全部一致：

- `src/server/jev-local-plan.ts`
- `src/server/jev-plan-prompts.ts`
- `src/server/jev-local-dispatch.ts`
- `src/server/jev-local-primitives.ts`
- 本目录 `loop.ts`
- 本目录 `loop-delayed.ts`

定向 84/84 与 tsc 通过由实施方提供，本审查未重复全量运行；独立执行了下述无模型取消反例。

## 历史发现（已关闭）：P2 观察回调挂起会绕过取消出口（TCON-JEV-08/12）

**直接证据。** `src/server/jev-local-plan.ts:263` 等待 `options.observe(options.signal)`，只有回调返回后才再次 `throwIfAborted()`。250ms 间隔有可取消 timer，但不能覆盖这个 await。`loop.ts:222` 的回调调用 `read()`，并不使用传入 signal；浏览器 `page.evaluate` 的等待不由这个 AbortSignal 中断。

独立复现使用当前 v3 导出函数、一个有效的无元素快照，以及以下 callback；没有页面写入或模型调用：

```ts
let settled = false
const controller = new AbortController()
observeLocalPageChange({
  before,
  signal: controller.signal,
  observe: () => new Promise(() => {}),
}).then(() => { settled = true }, () => { settled = true })
controller.abort(new Error('cancelled'))
await new Promise(resolve => setTimeout(resolve, 20))
// 实际：settled === false
```

**影响。** 取消发生在轮询间隔或已完成观察之间时能退出；取消发生在挂起的观察调用中时不能退出。若浏览器观察挂起，用户取消或既有 120 秒 signal 到期也不会让此 helper 的 Promise 结束。这是 generic observation seam 的边界，不是延迟保存的业务策略。

**最小修正。** 让等待 observation Promise 的过程本身可由原 signal 结束，清理 abort listener，且不要声称这会取消底层浏览器操作；或明确要求 callback 自身可取消，并在实际宿主实现该要求。回归应把取消安排在 callback 已开始、尚未返回的时刻，断言及时 reject；同时保留正常事实变化、未变化间隔取消以及 late callback 不被接纳的用例。不需要增加新期限、保存关键词或重试规则。

## 已核对的实现边界

- `observe_page` 用非空 reason 返回 `kind: observe`，与 `waiting_user`、`complete` 分开。接收前沿用 `assertCurrentPlan`；不由 reason 字符串执行动作或判断页面成功。
- 等待指纹排除 observation handle、pageRevision 和 temporalContext 时钟。比较页面内容、状态、字段值、选项、动作能力与映射后的关系，同时保留 factsVersion、documentId 和 URL；出现差异仅返回新快照，后续仍需 PLAN 判断。轮询 250ms 为通用间隔，不匹配保存文本、记录名或测试 run ID。
- `while` 没有独立延长任务期限。正常 sleep 的 timer 与 abort listener 有清理，signal 已取消的检查也覆盖 listener 注册竞态。未观察到新的页面写入能力。
- 正常宿主 observe 返回后更新当前 observation，再走 PLAN。observe 出口仍消耗既有 PLAN wire，且不会把批次预算重置。Dispatch round/JEV 请求限额与原阈值未变。
- 工具输出 schema 强制 constraints 数组；历史 `acceptLocalTaskBatch` 仍允许 omitted constraints，与本次兼容选择一致。代码不会通过强制空数组而判定用户无约束。真实 provider 若忽略必填 schema，接受层依然可能收下省略项，这是已选择的兼容边界，不能声称存在强制语义校验。
- `PARAMETERS_DECLINED`/`NO_SUPPORTED_ARGUMENTS` 改为 typed return_plan，不执行 candidate、不降低概率阈值。回 PLAN 本身没有声称完成，理由仍需结合当前页面和执行记录解释。

## 非阻塞覆盖缺口

新增“waits through handle churn”测试只用 `snapshot(2)` 改 observationId/pageRevision，elementId 仍相同；尚未实际检验 target IDs 和 parent/optionFor 引用同时轮换。建议用相同事实、全新 elementId 且关系同步重映射的观察作第一次回调，再返回真正值变化，断言第一次没有提前结束。再分别改变 factsVersion、documentId、页面错误/状态及父子关系，确认这些真实变化能结束等待。这些是等待机制的区分力检查，不是新业务词 oracle。

观察指纹复用了 `planPage` 的投影，不能宣称比较了原始 PageObservation 的每一项：例如元素 instanceId、control.id、错误关联对象等没有完整进入该投影。当前任务要求的是 PLAN 可读事实变化；如后续把 helper 承诺扩大为“所有 SDK 事实变化”，需要先明确这些关系与身份是否包含在定义中，不能用本轮测试作全保真证明。

## 阶段交接

初审交接要求已由下述修复复核处理。可继续既有真实矩阵与语义复核；仍须分别核对 pending→观察变化→PLAN 完成的真实保存路径及失败保存对照。旧报告与旧日志保持原样。

## 取消修复复核与 P2 关闭（2026-10-12）

对照 `source-v3.json` 确认：六项冻结产品/宿主文件中，只有 `jev-local-plan.ts` 的 observation await 改成可取消 Promise 包装；PLAN 提示、Dispatch、结果题、两个 loop 均未改变。修正后 `jev-local-plan.ts` SHA-256 为 `d85cbf822b0d169b0a3e2094a0028116e964ee0991e83902018b71df8112b143`。

代码核对：观察 callback 未返回时，abort listener 会立即 reject 外层等待；返回值和错误均清理 listener；callback 晚到的 resolve/reject 不能改变已经拒绝的外层 Promise，也不会进入后续事实比较或新轮询。callback 的同步 throw 被 Promise 链接收。原 signal、期限和只读 observation 能力不变，取消宿主等待不等于中断底层传输。

执行证据：

- `observe-cancel-red.log` 明确复现修复前目标断言：预期 cancelled、实际 still pending，46 通过、1 失败。
- `observe-cancel-green.log` 为 PLAN 47、Dispatch 39，共 86 通过。
- 本审阅者另执行两个无模型反例，均先等待 callback 确认已开始，再 abort；第一个随后返回新 factsVersion，第二个随后抛出 transport error。两者均及时 reject 原取消原因，callback 调用次数保持 1，晚到值未接纳、晚到错误未产生未处理拒绝。这样补足新增单测立即 abort 的时序覆盖。
- handle churn 单测现已真实改 elementId；工具 schema 必填 constraints 与历史 parser 可省略的兼容选择也有明确测试。parent/optionFor 同步轮换仍是可补的关系覆盖，不是本轮已复现产品缺陷。

据此关闭上述 P2。本轮复核没有新增产品缺陷；未重新发起真实模型调用，也不据延迟保存 3/3 或定向 86/86 推导全任务验收通过。
