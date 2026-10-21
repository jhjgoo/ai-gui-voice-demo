# 同类服务故障恢复身份修复

依据恢复 change 的“v3完整验证后的同类服务故障识别修复”，只修改 `AgentCore.runLocalJev`。原 v3 的持续503输入、完整源码与7次请求仍保留，未重写失败结果。

## 原因与实现

旧 recoveredObstacles 使用包含整个 provider request 的身份；相同页面与执行进度下，PLAN 改写 intent/constraints 即生成新身份。v3 原始审计证明6个不同 request key 导致7次连续503才停止，不是已有固定三次预算被突破。

现在 PROVIDER_TIMEOUT / PROVIDER_UNAVAILABLE / PROVIDER_RATE_LIMITED 的恢复身份是调用时的有效 progress、decisionStage、配置 model 及结构化 reasonCode。progress 继续由当前机械页面事实指纹与成功执行数构成，不新增业务判断、不使用字符串相似度，也不改次数预算。仍给一次 fresh observe + PLAN 恢复，同身份再次失败按原出口等待。

输入超限、格式/配置等其他错误继续按完整原 request 身份去重；providerFailures 缓存也保持完整 request 键，PLAN 改材料后仍可尝试。成功响应仅清除同进度/阶段/model 的三类旧服务障碍，其他阶段不会被成功路由顺便清除。新提示为“JEV 在相同页面进度下重新规划后仍无法继续…”，不再将不同字面请求说成同一请求。

无普通Agent ReAct、Gate、PLAN prompt、provider client、SDK 或阈值修改。所有改动在 `service-fault-agent.patch`；版本在 `service-fault-freeze.json`。

## 合同红绿

全部通过既有 AgentCore 运行入口，FakeToolCallingModel/provider 位于模型边界，SDK请求由既有运行夹具接收并真实修改其可观察状态；没有测试私有 key 函数或将生产key计算当expected。

- 三类服务故障的 PLAN 近义改写：每类都只容许原有一次恢复，两次失败后等待且无动作。
- 页面事实改变重新开放恢复机会。
- 同值成功 SDK 执行仍形成新执行进度，后续结果服务故障可恢复。
- 失败→服务成功 return_plan→相同页面后续新失败不会沿用旧障碍提前中止。
- 路由服务成功不清除参数阶段持续故障。
- 不同结构化服务故障类别保留各自恢复机会。
- 输入超限后的实际请求材料变化可重新尝试，原完整请求重复故障仍由既有测试保护。

`service-fault-contract-red.log` 首轮54通过/4失败；补完阶段与错误类别相反合同后 `service-fault-contract-red-complete.log` 为55通过/5失败。源码改动后 `service-fault-contract-green.log`：local-runtime、jev-agent、common-gate、local-capacity四文件139/139通过。`service-fault-typecheck.log` 对应 `npx tsc --noEmit` exit 0（成功无输出）。

上述仅是工程恢复合同证据，没有调用真实模型、没有运行新的完整任务或重启服务，不能宣称原生持续故障业务验收通过。最终完整63由主线程在此冻结源码上另行运行，全量工程回归也由主线程负责。
