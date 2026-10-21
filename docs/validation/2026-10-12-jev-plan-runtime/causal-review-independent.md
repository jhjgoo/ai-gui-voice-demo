# null 与人工干预因果证据独立代码审查

审查使用本轮 `jev-local-dispatch-before.txt`、`agent.ts-causal-before.txt`、`jev-local-plan.ts-causal-before.txt`、`jev-plan-prompts.ts-before-intervention.txt` 等冻结快照，不用仓库全量diff归属改动。产品文件未由审查者修改。

`jev-local-dispatch.ts:141` 仅将未提供的task.value省略，显式空字符串和具体字符串保留。不按Save等业务词判断动作，无Choice概率门槛变化。原30条原生路由诊断支持这一方向，但只是同一冻结失败形状的路由证据，不等于完整执行已通过。

`agent.ts:724` 的后续观察只填入仍连续、同factsVersion的pendingReadback；人工接管与有效新事实升版清pending。`recordLocalExecution`保留旧派发时factsVersion及attempt；未知无回执不再伪造after。迟到旧结果被terminal/跨版本标为interrupted，不能重新挂pending。真实SDK receipt的观察仍保留，并带source/factsVersion/interrupted，未为防止误归因而删除有效执行证据。

`localPlanInput`允许after缺省，仍保留action/before/receipt；不再因没有after丢掉真实未知attempt。存在after时执行机械顺序核对并传其来源。临时ID校验同步支持缺省after。PLAN提示和工具描述把请求新增数与全页总数分开，要求结合人工来源和回执证据；仍允许独立可证的自动不良效果纠正及用户明确全页清理，不新增机械业务规则。

独立运行 `npx vitest run tests/jev-local-runtime.test.ts tests/jev-local-plan.test.ts tests/jev-local-dispatch.test.ts`：144通过，0失败。覆盖unknown连续readback、接管时inflight、unknown后接管、amendment、新旧事实版本、真实receipt保留及无值/空值区别。公共函数的新增分支均受localJevState控制；本增量不修改SDK/Gate，普通Agent流程未进入该证据处理分支。

当前未发现需阻塞的实现问题。真实PLAN15并非全绿：返回的14条均在对象范围和任务合同上正确，1条首请求正文超时；原始finish理由有4条因果过度断言、1条歧义。详见 `plan-manual-provenance-audit.*`。代码/本地测试/PLAN提议不足以证明原manual-add#3实际误删已在日常runtime闭合，必须看新版39的真实动作与保存结果；旧失败保留。
