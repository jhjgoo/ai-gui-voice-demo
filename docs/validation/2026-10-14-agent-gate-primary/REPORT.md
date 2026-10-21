# Agent+Gate 主路径冻结与未执行项

日期：2026-10-14。变更：`openspec/changes/agent-gate-primary-mode`。本报告只记录方向裁决、基线冻结和当前证据边界；本 change 的 9 项任务均未开始，未执行 Gate 修复或 Gate-off/on 对照。

## 版本

- Git HEAD：`45e81e49f541c5ede9d9dece43adc36d1bb48516`，工作区 dirty。
- 冻结时相关源码 SHA-256：`src/server/jev-action-gate.ts` `33082d172bcc1562f58f17dce253a8c700f2c984a876e8f5ed8467cf4bae88ee`；`src/server/agent.ts` `c4b2d2256d22c34b39f145ac98a1559200d3a7ccc2f8582c1224588b10fb3ed4`；`tests/jev-action-gate.test.ts` `28e2b5c81513bbb4ca3c3b74f3af91dfc3104d39b4c1369fc682cc54ad9fde73`。
- 测试上下文冻结快照：[TCO-before.txt](TCO-before.txt)。

## 已确认的问题与方向

- 2026-10-14 用户真实运行显示：页面证据刷新后，Gate 反复请求“是否授权执行这一次页面操作”。已知缺陷是把风险与疑似重复判断混在低置信路径中，且证据变化本身没有形成可判定的放行、拒绝或重新观察进展。
- 裁决：JEV 不再作为完整填单自治执行器优化；普通 Agent ReAct 回到通用主路径；Gate 只判断已提出动作的重复、风险与授权，不规划、不生成内容、不选择控件。
- 必修行为见 tasks 1.1–1.3：入口文案与推荐状态、Agent+Gate 链路核对、Gate 单题决策与重复授权修复。普通 Agent 提示词和 SDK 职责不变。

## 未执行与证据缺口

| 项目 | 状态 |
|---|---|
| Gate 单题决策 / 重复授权回归 | 未开始；尚无复现旧失败的新红测。 |
| 真实任务集冻结 | 未开始；尚未记录任务、页面、Agent 模型、thinking、JEV provider、阈值、预算和源码身份。 |
| Agent Gate-off 基线 | 未执行；无完整任务正确率、首次通过率、总耗时、调用量和失败清单。 |
| Agent Gate-on 对照 | 未执行；无 Gate 拦截、误拦、漏拦、授权和 provider 延迟数据。 |
| 采纳建议 | 未形成；不能凭单题准确率或 HTTP 200 决定 Gate 默认状态。 |

## 结论

本目录只证明主路径方向与测试上下文已冻结。`agent + independent Gate` 尚未证明优于 Gate-off，也尚未修复用户看到的重复授权体验；相关任务保持 0/9。
