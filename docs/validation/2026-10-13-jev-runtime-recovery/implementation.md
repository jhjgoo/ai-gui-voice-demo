# 2026-10-13 PLAN 与日常 runtime 恢复增量

## 实现

- 正常合法 PLAN 批次立即接收，不再固定 draft→review 第二次生成。结构/当前句柄/瞬态 ID 校验保留，一次定向 repair 上限保留；批次结束仍 fresh observe 后回专用 PLAN 判断原请求终点。原 review 导出文本保留为历史资源，不在产品调用链拼入。
- 原必要自检归入首次 localPlanPrompt。必须以用户事实、当前对象与有效限制核对任务；未知值仅在明确授权生成时准备。一般填写请求、日期回答、未选择的估算选项均不构成金额或其他值的生成授权。缺失且必要的信息走 ask_user。fill_plan 工具说明同步。
- PLAN 调用 metadata.localPlanPhase 记录 plan/repair，AgentCore 记录到 ModelObserver.details，并以不同 activity 显示正常计划与结构修复；不改 model-observer 的类型或普通 Agent。
- 只在 decideLocalTool 边界捕获 JevProviderError。首次任何 provider 错误先 fresh observe，再以 dispatchFeedback 传当前任务、错误 reason、stage、已有执行标识和安全 providerDetails 给 PLAN。执行/Gate 失败不被这一 catch 捕获；取消/接管优先。没有切普通 Agent 或把错误当完成。
- 同请求、同页面事实且没有新成功执行时，短暂不可用/超时/限流可在一次 PLAN 对账后再试一次；再次失败明确等待。输入超限/配置/格式错误第一次仍交 PLAN，但再次提议原样请求会在调用前等待，不重发 HTTP。显式用户继续开始新运行，可再次尝试。
- 同任务内容/目标在当前观察中的位置/页面事实/退回原因反复 return_plan，在一次重新规划后明确等待。复用 observeLocalPageChange 的语义页指纹：包含 document、url、factsVersion，忽略观察 ID、页修订号和临时 handle 刷新；新页面事实、成功动作或新用户事实可解除旧障碍。不解析业务词、不改变 Choice 采纳、结果 0.8/0.2 或独立 Gate。
- 上轮执行因果证据、未知 receipt、人工干预隔离保持不变。

## 测试与证据

本轮原源快照由主线预存 before/；增量 diff 为 plan-runtime-increment.diff；冻结 hash 为 runtime-source-hashes.json。

1. plan-runtime-red.log：52 failed / 52 passed，先修改单次协议脚本及新增 provider 恢复/有界退出测试，确认旧实现不能满足。
2. plan-runtime-green.log：104 passed。
3. plan-runtime-green-final.log：108 passed（local PLAN 57，runtime 51），另覆盖纯观察版本刷新、新真实页面事实解除旧超限障碍、PLAN repair 标记、Gate provider 隔离和日期选项的用户事实边界。
4. runtime-build.log：tsc、Vite/IIFE 与 2 项构建产物验证通过；存在原有大 chunk 提示。主线通知统一跑全量前这次 build 已开始并完成，未再重复。完整 npm test/e2e 由主线统一跑。

旧 fake 双 batch 脚本在本 agent 所有的 local-plan/local-runtime 测试迁移成单次协议，结构校验、取消、原子动作、未知结果、授权、人工干预等断言保留。其他 jev-agent/e2e 的迁移由主线负责。日期-only 单元用例验证宿主事实传递和提问出口，不声称 fake 模型证明真实模型不会编造；真实 trace 5ff125db 的 today_only 及金额 553/300 反例已复核，真实 PLAN 对照由主线执行。

## 范围与待验

本 agent 修改五个源/测试文件：agent.ts、jev-local-plan.ts、jev-plan-prompts.ts、jev-local-plan.test.ts、jev-local-runtime.test.ts。client 错误细分由 runtime_tests 独立负责；未改 Dispatch/SDK/普通 Agent 提示/Gate 策略。provider 的安全 details 使用 client 新类型，不传播原始 body、认证头或密钥。

执行后 provider 故障不触发宿主重放动作；PLAN 根据真实历史和 fresh 页面规划剩余工作，专门测试仅写一次后完成。其模型语义可靠性仍需真实反例/浏览器验证，不以 mock 输出冒充业务通过。真实 48 条运行与 30 条 PLAN 对照由主线协调，本文不预先宣称通过。

源码于 2026-10-13 10:54（Asia/Shanghai）冻结，未提交、未重启日常服务。
