# 人工干预后的执行证据归属修复

首轮 runtime-live manual-add#3（task c7ddf4d2-1a18-40bf-b8ef-b4f15a275604，session f8f0a5fa-7aca-4557-8a5f-6bacc61f71df）真实失败：自动打开一个编辑区后，用户手动追加另一个；恢复 PLAN 将第二个当自动额外结果关闭。独立 DOM oracle 为 Add=2、Remove=1、editorCount=1。原始 39 轮日志未更改。

根因：registerObservation 将恢复后的 observation-4 无条件赋给旧 unknown attempt 的 pendingReadback.after。旧 action factsVersion=1，当前 user facts=2；虽然 wire 标记 currentUserFacts=false，仍给出 before=0、after=2 的错误动作归属。未知回执创建记录时还用 before 充当 after。

修复：after 可缺省；没有真实读回时保留 action/before/unknown receipt，不制造 after。takeover 或事实版本变更切断 pendingReadback 关联；旧终止执行的迟到 unknown 仍保留历史，不能重新挂待补读回。连续同版本补读回继续可用。真实 SDK receipt 的 after 保留，并附 afterEvidence（source、factsVersion、interrupted）；current page 始终单独提供 PLAN。没有加入业务词规则或机械禁止修改人工对象。

修改：agent.ts、jev-local-plan.ts 类型/输入投影、两组 local 测试。jev-agent.test.ts 与 e2e/jev-observation.spec.ts 只为 after 可选类型补非空断言，既有成功读回断言不变。PLAN 提示和描述由主线独立负责。所有既有修改文件保存 *-causal-before.txt。

验证：causal-red.log 为 5 failed / 89 passed，覆盖真实缺陷和缺 after 的投影崩溃；causal-green.log 为 94 passed。causal-full-test.log 为 1338 passed / 5 skipped。首次构建只有四处测试 after 可选的 TS2532，原始 causal-build.log 保留；修正非空断言后 causal-build-green.log 构建及 2 项产物验证通过。新增断言还核对旧真实 SDK after 未被人工页面覆写、连续 unknown followup 仍可补齐、跨干预真实 receipt 的 provenance 透出。

边界：mock-contract 证据证明证据组装与恢复隔离；原生 PLAN 归因和真实页面 39 轮复测由主线协调，本报告不宣称它们已通过。未提交、未重启服务。
