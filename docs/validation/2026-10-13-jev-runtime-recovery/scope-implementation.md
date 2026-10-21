# V2 缺值义务范围最小增量

根据 code-review.md CR-1，将 localPlanPrompt 的“requested or observed-required value”改为“needed to reach the user's requested endpoint”，并明确无关 required 字段不创建新义务，包括用户仅要求部分修改并在保存/提交前停止的情况。

产品只改 jev-plan-prompts.ts 同一行的该句范围；未改工具说明、其余提示、PLAN/runtime/client/Dispatch/Gate/SDK。改前源与测试保存 scope-before/，增量见 scope-increment.diff，冻结hash见 scope-source-hashes.json。

契约测试通过真实 planLocalDecision 组装并送出的 system/user 消息核对：用户终点为指定字段填好即停止，页面无关 required 空值仍完整传给模型；实际下发缺值指令必须限定到requested endpoint，旧未限定的OR义务不能继续下发。fake工具返回仅用于完成调用，不把它的finish结果当成模型语义证明。

红灯 scope-red.log：1 failed / 57 passed，明确失败于模型收到旧unscoped义务。绿灯 scope-green.log：PLAN/runtime共109 passed。未重复全量或构建，由主线程统一最终验证。

本测试是模型输入合同回归；是否仍有真实模型误追问/生成无关必填任务，由主线最终V2真实验证判断，不以此宣称语义通过。源码冻结，未提交、未重启。
