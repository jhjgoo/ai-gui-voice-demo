# 完整模块链路 runner

`loop-stable.ts` 沿用上一轮四个自然语言任务及对应 fieldset/section 结构，增加入口打开后第二批填写、填写后保存记录两例。每类三次；直接调用产品 `planLocalDecision`、`decideLocalTool`、原生 JEV 和浏览器真实 SDK。PLAN thinking enabled、`thinking: true`，不重写 PLAN 任务或 JEV 请求，不预置理想计划。

独立 oracle 读取当前 DOM、保存后的记录 DOM、夹具 localStorage 和实际 input/click/save 事件。它能识别错对象后恢复、重复点击、重复写入、只填未保存、重复保存、无授权保存。open-fill 必须实际发生打开后的第二次 PLAN 任务批；retry 必须实际拒绝首次输入并由 SDK 再次输入。夹具持久化只支持本地模块验证，不是后台/真实业务保存验收。

命令（仓库根目录，Vite 5183 已启动）：

```sh
node --import tsx docs/validation/2026-10-12-jev-result-plan-fix/loop-stable.ts --dry-run
node --import tsx docs/validation/2026-10-12-jev-result-plan-fix/loop-stable.ts --self-check
node --env-file=.env --import tsx docs/validation/2026-10-12-jev-result-plan-fix/loop-stable.ts --run-frozen --output=loop-stable
```

真实运行须使用已冻结候选。脚本拒绝覆盖已有输出，逐流程检查源码 hash；在独立文件保留所有 PLAN start/end/error callback、实际 HTTP 请求响应/失败和 JEV 请求结果。每次流程最多六轮 Dispatch、十八次 JEV、六次 PLAN、120 秒；这是测试上限，不是新增产品限额。误完成或错对象/重复副作用停止该场景余下重复，未跑计 skipped；PLAN 401/402/403 停止整批。普通低置信是失败，不能脚本选正确答案重试。

## 准备与首批结果

- `loop.ts --dry-run` 通过；实际 Chrome 上六夹具 oracle 自校通过，模型调用零。准备阶段首次语法拼接错误、浏览器 evaluate 中 tsx 的 `__name` 辅助函数缺失已在模型运行前修复，不计产品失败。
- `loop.jsonl` 是第一批十八流程，但其原四夹具被改成 main/form 结构；此偏差已报告并保留为结构变体，不能当与历史同结构的配对对照。完整 6/18；入口与下拉各 3/3，其余均因低置信未完成。52 次 JEV、24 次 PLAN HTTP 均 200；0 错对象/额外副作用/假完成。详见 `loop-summary.json`、`loop-manifest.json`、`loop-events.jsonl`。
- `loop-stable.ts` 已恢复原四夹具的 HTML 结构，并通过 dry-run 与六夹具真实浏览器 oracle 自校（`loop-stable-self-check.json`）。首批脚本和所有原证据保留，不覆盖。

这些是新架构模块的完整模型/SDK流程，未接日常 runtime，会话切换、业务 UAT、R6、Agent 配对收益均不由本轮证明。

## 最终冻结配置对照

最终已执行 thinking enabled/auto 与 disabled/required 两批，各排期18条；后者可通过 `--thinking-disabled --output=loop-disabled` 运行。实际35条，1条因同场景重复Add副作用停跑。完整合同通过8/18与11/18，见 [独立对照报告](loop-comparison.md)；原始两批不再改写。
