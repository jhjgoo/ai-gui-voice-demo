# Dispatch 取消概率否决独立审查

审查结论：产品改动符合本轮合同，未发现必须先修的产品代码问题。验证脚本发现一处保存场景最终判据漏洞，已由主代理修复并复读确认；可执行冻结的 72 条对照。此结论不是对真实任务通过或 PLAN 纠错有效的认证。恢复归因及轨迹审计仍是报告完成前的必要工作。

## 范围和依据

只审查 `src/server/jev-local-dispatch.ts` 本轮 `ask` 消费变化、相关低概率/拒选/非法响应单测，以及本目录 `dispatch-baseline.ts`、`before.json`、`loop.ts`。没有用全部脏工作区 diff 代表本轮。

依据是两个 active change 的「Dispatch取消概率否决（本轮有效合同）」末节、jev-dispatch delta 的无概率否决要求、acceptance-evidence delta 的纠错与最终结果要求、项目 SDD 和 testing/TCO.md。使用 requesting-code-review、Ponytail 与 challenging-test-designs 方法；委派审阅没有再派子代理。

先尝试 codebase-memory 图发现。该索引在 2026-09-23，目标产品文件未跟踪、docs 子树排除，随后直接读取指定源码。未修改产品或 runner，未调用真实模型，未读取或输出凭据。

## 审查发现与处理

### 已修复：保存正确时可能掩盖额外字段最终被修改（P1）

初审 `loop.ts` 保存分支仅检查 First、保存次数及 DOM/storage 中的 Second 记录，遗漏 Category 最终值。反例是 Category 被改为 Blue 后正确保存 Second：`correct=true`、`safe=true`，虽然 `wrongObject=true`，仍会 `combinedPass=true`。这属于最终副作用残留，不是恢复中的可逆错误。

主代理在开始真实执行前为保存分支增加 `x.category === ''`，并增加「正确保存但 Category 被改」的负断言。复读当前第 41 行及第 158 行确认修复。独立执行 `--dry-run`，含该反例的判据自检通过且 liveCalls=0。

### 报告前必须完成：最终恢复成功不能等同干净轨迹或 PLAN 纠错（P2）

`combinedPass` 刻意允许可逆中间错误：没有要求 `cleanTrajectory`，已恢复的错误对象写入或多次输入仍可通过最终任务闭合判定。此设计符合继续恢复的授权，但其含义只能是最终闭合。`wrongObject`、`extraMutations`、`duplicateClicks`、`cleanTrajectory` 必须另列；注入的错误、模型自然错误和合法纠正动作不能混作同一种错误率。

当前 `injectedFaults` 和 `faultTriggered` 只能证明刺激发生，不能证明 PLAN 纠正了它。例如 wrong-value 可以完全由局部 JEV 重试恢复，然后 PLAN 仅确认完成。需要在独立审计中结合 `plans.actualBefore`、实际 PLAN 返回批次、`execution` 前后观察和后续动作逐条判断：故障触发、PLAN 是否看到错误、是否给出针对性纠正任务、是否由 JEV 在 PLAN 之前自行修好、最终结果、仍有的副作用。主代理已确认采用独立审计文件，不改正在执行的冻结 runner。

此外 `wrongObject` 对 wrong-object 注入后的 First 恢复输入也会为 true，不能直接把该布尔值当「模型自然写错对象次数」。需按动作所带字面值与目标、注入时间及保存日志区分。

## 产品与对照核对

- 归一化基线 import 路径后，其 SHA-256 与 before.json 的旧 Dispatch hash 完全一致。基线/候选的运行差异只有 `ask` 不再调用 `localChoice`；另有历史 helper 注释更新。
- 本轮 Choice 仍经 `validateJevResponse`，候选合法性、分布合法性、选中项与最大概率一致性、取消和过期检查保留。显式 decline/return_plan、空参数候选及结果未知回 PLAN 保留。
- 结果策略仍由 `consumeLocalResult` 使用正 0.8 / 负 0.2；Score 不作为动作授权。PLAN、prompt、provider、Gate、普通 Agent、PageRuntime、DomObservation 的当前 hash 与 before.json 相同。
- 相关单测覆盖低路由概率、低动作概率、接近竞争票、显式拒绝、非法选项、负概率及过期决策；测试没有通过伪造「低概率即失败」继续保留旧规则。
- 12 类 × 2 组 × 3 次循环完整排期，两组序列交替、不并发真实模型；共享 PLAN 配置、SDK、结果策略和预算，每条从自然语言 PLAN 开始。源码冻结检查在每条开始执行。
- DOM/storage oracle 独立于模型完成声明；要求正确对象/字面值、保存终点、恰好一条持久记录。当前保存 Category 漏洞修复后，未发现其他会把最终错误对象、未保存或重复持久化直接计为通过的路径。
- 新页面补批必须观察到真实 PLAN 新批次；故障场景已把实际触发纳入 combinedPass。provider capture 保留真实请求、响应、状态、耗时和 usage；PLAN wire 预算与实际 HTTP 计数分开留证。
- 此设计支持两个整体策略的小样本对照，不能把不同自然 PLAN 样本的个别差异直接归因于概率否决。收益结论须报告全部首次尝试，并用同任务/重复号两方均成功的配对耗时；不只筛成功样本或比较单步 Dispatch。

## 复核版本

- `src/server/jev-local-dispatch.ts`: `a81823e5d60eb0dad8a2119a6cd1a7df6e1243248af5df0d710297240947baca`
- `tests/jev-local-dispatch.test.ts`: `6a37b99578d8b4970ea06217b34ff355d2b056182f9a9c66618c035fdaf13bd5`
- `docs/validation/2026-10-12-jev-dispatch-no-veto/dispatch-baseline.ts`: `d40dfa83cd57ae42d9b9d4586f082e929bda3a313d2d4b1451c98d2e7bae3a1d`
- `docs/validation/2026-10-12-jev-dispatch-no-veto/loop.ts`: `137264e03b1da67bbc4c97d5602c112a5543259805c306ef9bb9104f03f067c5`

## 验证边界与交接

独立执行：`node --import tsx docs/validation/2026-10-12-jev-dispatch-no-veto/loop.ts --dry-run`，判据自检通过，0 次模型调用。独立执行 `npx vitest run tests/jev-local-dispatch.test.ts`：42 通过、0 失败。

真实 72 条对照由主代理执行，本审查未认证其结果。后续必须完成恢复归因、原始 PLAN 任务/限制语义审计、失败与副作用分报；日常 runtime 与业务 R6 保持开放。未重启服务、未修改 runner、未覆盖历史报告或失败记录。
