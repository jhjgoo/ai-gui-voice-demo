# 真实 SDK Gate 夹具迁移

范围仅 `tests/e2e/jev-observation.spec.ts` 顶部 mode/lowAgain 参数化用例；Agent 执行分支和其余 legacy controller 直接测试保持原行为。原文件冻结在 [jev-observation-before-migration.ts.txt](jev-observation-before-migration.ts.txt)。

全量旧失败见 `e2e-final.log`：两条 JEV 仍喂旧三表 fill_plan 和 candidates 题型，导致 Gate 根本未被调用。迁移为当前观察的单任务 PLAN、draft/review、最终 finish，并显式提供 route/arguments/独立 Noul 结果响应。目标与参数 oracle 要求实际 Reference/ABC，不用第一候选充当正确答案。

保留和新增的独立断言：

- Agent/JEV 均实际调用 Gate 2 次；首次低置信后获取真实 SDK 新句柄。
- 连续低置信先不派发，真实字段为空、只出现一个授权问题；用户修改文本不能替代授权。
- 授权只派发一次，真实 DOM Reference=ABC、真实 input 事件恰好一次。
- JEV 最终正确退出、3 次 PLAN（draft/review/global review）、保留授权前 blocked/not-sent（如适用）与唯一 sent 动作及实际读回证据；独立结果检查恰好一次。

迁移首轮 [e2e-observation-migration.log](e2e-observation-migration.log)：39/41。两条失败均在旧 SDK `effect:satisfied` 预期；新局部 action 不附 SDK expectedEffect，真实 SDK 正确返回 `not-applicable`，语义结果由独立 Noul 核对。本次把 JEV 预期明确为 not-applicable；Agent 仍为 satisfied。没有删除/放宽 DOM=ABC、恰好一次 input、2 次 Gate 及授权断言。

第二轮 [e2e-observation-migration-final.log](e2e-observation-migration-final.log)：40/41，唯一失败来自新增 execution 总长度=1 的错误假设。授权前 blocked/not-sent 也被保留，所以授权路径总历史应为 2 条；现明确检查 blocked+唯一 sent，非授权路径为唯一 sent。真实 DOM/恰好一次 input/Gate 2 次全部保持。

最终命令 `npx playwright test tests/e2e/jev-observation.spec.ts`：**41/41 通过，0 skip**；原始结果：[e2e-observation-migration-v3.log](e2e-observation-migration-v3.log)。类型检查 `npx tsc --noEmit`：[e2e-observation-types.log](e2e-observation-types.log) 与最终 [e2e-observation-types-final.log](e2e-observation-types-final.log)，均 exit 0。其余 controller/browser 测试已按冻结文件逐字节核对无改动。

这是实际 Chrome/SDK、受控模型的机制检查，不是自然语言真实模型或后台业务验收。使用 Playwright 自有临时服务；未重启用户常用服务，未改产品或环境配置。
