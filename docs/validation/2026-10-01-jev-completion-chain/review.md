# 本轮独立代码审查

范围：仅 `.logs/jev-contract-20261001/before/` 至当前的 `src/server/jev-fill-controller.ts`、`tests/jev-fill-controller.test.ts`、`scripts/evaluate-jev-plan.ts`。未将其他 dirty 历史列为本轮问题。按 requesting-code-review、项目 SDD/Ponytail 与 jev-dispatch 合同审阅；图谱返回旧行号，具体判断回退当前源码。未修改产品代码。

## P1

未发现可复现的 P1。

## P2：完成未知缓存跨 next 丢失，相同证据仍重发完成请求

位置：`src/server/jev-fill-controller.ts:1576`、`:1800`。

本轮把完成 LOW_CONFIDENCE 从持久 `lowConfidenceEvidence` 改成 `nextMaterial` 局部 `uncertainCompletions`，确实让独立动作能够继续；但如果完成未知后所有动作得到高置信 no，控制器会请求补充观察。下一次观察只有 revision/observationId 更新、语义事实不变时，局部集合已丢失，完全相同的完成题和适用性题会再次调用 provider，然后才返回 `NO_CANDIDATE_STALLED`。这违背 jev-dispatch 的 Low confidence 场景“无新证据不重复相同请求”，会额外消耗模型调用且让同证据再次采样。

实际最小复现：`node --import tsx .logs/jev-contract-20261001/review-repro.ts`。Profile.Name=Nora，约束 Only in Workspace A，按钮 Open Workspace A。完成答案 yes=.45/no=.55；动作 no=.95。连续输入同内容同元素的 page1/page2：

```
next1: need_patch / NO_CANDIDATE / need_observation
next2: need_patch / NO_CANDIDATE_STALLED / protocol_error
questions: [readback_matches_goal], [feasible_c0], [readback_matches_goal], [feasible_c0]
completionRequests: 2
sameCompletionPayload: true
```

建议：独立缓存“完成判断未知”的语义证据指纹，跨 next 跳过同证据完成题，但不把它恢复成整个 goal 的动作阻塞条件；证据或材料变化应可重问。增加上述二次 next 的回归，并保留当前支持动作、全拒绝、全未知及分页检查。

## Minor：投影反例未覆盖值修订分支

位置：`tests/jev-fill-controller.test.ts:5056-5082`。

新增 patched 用例修改的是 constraints，且 `applyPatch` 会清除 goalDispatches；首步 Save 点击不携带 valueRef。因此这组用例没有执行新增 `previousDispatch.valueRef` / `valueRevision` 比较的两条分支，也没有独立覆盖同 revision 的成功回执。当前测试能证明 fresh 投影及若干上游屏障，不能称为该值修订 guard 已直接验证。负例的 `readback?.state ?? {}` 允许完全没有完成请求时通过，报告应区分“上游阻止完成请求”和“请求存在但排除了动作摘要”。建议补一个有实际 valueRef 的动作及当前/过期修订对照；未据此断言生产实现已出错。

## 已确认与验证边界

- 当前 next 内完成未知不会阻断独立高置信支持动作；全拒绝/未知不派发也不完成。分页用例确实进入第二候选页并只发一次完成题。
- recentAction 是当前 goal 的既有派发记录，只在成功回执、同 document、新 pageRevision、效果已读回时加入；不发送句柄。patch 清除改动目标的历史动作。它没有绕过完成语义问题。
- `responseMetadata` 仅增加评测输出字段，未改 PLAN 判定。
- 独立重跑：`npx vitest run tests/jev-fill-controller.test.ts -t 'keeps action applicability independent|keeps later candidate pages|grounds completion in the current goal'`，8 passed，270 skipped。
- 本审查及 mock 用例不构成真实模型/浏览器/业务验收；完整 matrix 由主代理执行，本报告不替其宣称通过。

审阅文件 SHA256：

```
56aba64a08c6ba9680d836324f1833ea49d42b3f8805e72cd72127280c5a26de  src/server/jev-fill-controller.ts
a542b844550f0de422ffeeff1fdfe17c1c9a593df968a8f5a54f70caf9c1c993  tests/jev-fill-controller.test.ts
4d1722b4a400078f7faa79275cf4d5346c45f345a502b4b513171340b9559dd2  scripts/evaluate-jev-plan.ts
```
