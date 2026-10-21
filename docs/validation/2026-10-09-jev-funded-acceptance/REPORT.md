# 充值后真实 PLAN→博查→SDK 续验

日期：2026-10-09。关联 `jev-recovery-acceptance` 1.1/1.3/2.1/2.2、参数优化2.4/2.5及TCON-JEV-02/03/04/05/08/09/12。**局部修复已接入，完整验收未通过。** 恢复0/10、参数7/11、对象5/8保持；不归档，不以本轮检查关闭完整矩阵或R6。

## 环境与边界

用户充值后独立真实PLAN探针成功，HTTP402阻断已解除。本轮使用 `deepseek-v4-flash`（响应model_name为deepseek-flash）、thinking关闭、每进程 `JEV_MODEL=bocha-jev-v1`、Dispatch A、Gate关闭。未改全局.env，未统一重启/部署。自然语言组使用当前真实PLAN输出，无预置正确计划；隔离组另行标明。真实模型和Chrome/SDK运行于测试页面，不是真实每刻业务UAT。

## 已接入的三个改动

| 改动 | 原始证据与原因 | 对用户的价值 | 验证与局限 |
| --- | --- | --- | --- |
| 当前页只有一个候选时，复用独立yes/no可执行性题 | 真实wire仅一个criteria；博查422 `too_short` 明确至少2项。旧代码误发单候选排序题 | 消除本地构造的非法请求；不增加complete/no_match混合选项、不降低阈值 | 控制器yes/no红绿；原错误PLAN隔离回放3次均无422，但仍因名称字段匹配失败而0/3完整，不能说任务修好了 |
| 422分类不再统一报输入太长 | 实际错误在问题选项数量，而不是输入大小 | 避免错误归因后继续无效剪枝 | 422默认参数配置错误，明确too_long/string_too_long及413归输入超限；client反例红绿，不对外输出原始错误正文 |
| 专用PLAN repair后缀按原任务修引用 | 原始UNKNOWN_GOAL_REF修复时删除真实延期金额gap，最后金额为空却ready_for_submit | 修正格式时保留用户尚待完成的需求 | 13输入×2臂×3次真实PLAN，现有显式检查32/39→38/39；候选仍1次结构失败。初始PLAN/patch/普通Agent提示词未改 |

最小增量见[changes.patch](changes.patch)，最终源文件见after/；本轮之前的源码在raw压缩包before/。SDK/Gate实现、风险策略和采纳阈值不变。

## 真实运行结果（不能合并成一个成功率）

| 批次 / 原始文件 | 完整成功 | 独立页面结果 / 实际命中 |
| --- | --- | --- |
| 充值后自然语言双对象 `two-object.json` | 2/3 | 1次单候选422；未创建完整对象 |
| 充值后自然语言补值 `supplement.json` | 2/3 | 失败1次repair删真实gap，金额为空却宣称完成；独立页面oracle捕获 |
| 自然语言普通/丢回执/有标签丢回执 `unknown.json` | 8/9 | 6次丢回执均实际触发并完成，无重复副作用；普通组1次动作置信度0.761停滞 |
| 单候选修复后自然语言双对象 `two-object-fixed.json` | 2/3 | 失败PLAN把名称和金额intent指向同一金额valueRef，页面名称变成553/480 |
| 冻结原422失败PLAN `singleton-fixed.json` | 0/3 | 0次PLAN；3次无422，但原材料语义为Description，页面Name未绑定，均创建空名称后对象绑定停滞 |
| 注入原非法草稿→真实repair→真实user.answer→patch→JEV/SDK `repair-browser.json` | 2/3 | 3/3都保留真实gap、提问并填写说明和66；1次后续动作判定低置信停滞，故只能算页面oracle3/3、完整链2/3 |
| 最终自然语言补值 `supplement-final.json` | 1/3 | 2次初始PLAN就没有金额goal/gap，只保留在约束；首个动作可执行性低置信停滞，未进入repair/补值 |

每组次数、模型节点和回答次数见[browser-summary.json](browser-summary.json)。`unclassified`是日志中的其他事件，**不是未分类的模型调用**。自然语言小样本波动大，未证明总体速度/成本/准确率改善。不得用隔离样本替代自然语言样本，也不得只取最后成功的一轮。

## PLAN repair评测的证据强度

冻结原失败payload、4个既有repair回归，再构造8个新的repair输入：延期数量/日期、已知值纠正旧gap、goal ID拼写错误、无依据草稿缺口/值、用户明确保持字段不动、纯动作等。两臂交错各3次，共78次实际调用。新8例候选24/24通过现有结构和显式检查；原实际失败候选3/3、基线1/3保留gap。所有原始输出、结构错误及反例留存。

采用的后缀与冻结candidate完全一致。checker含目标/值/缺口数量和指定值等检查，不能验证全部自然语言意义；输出中`semanticVerdict`仍为pending，不改写成全面语义通过。人工复核目标关联、缺口内容及无据内容清理，不据此宣称统计显著或全场景稳定。候选唯一结构失败是PLAN-EVAL-21 repetition1把constraints写为字符串数组。

浏览器repair组是**受控非法草稿注入**，在createRun后仅设置invalidPlan及相同taskInput，后续模型/问答/执行均真实。未注入正确材料或伪造patch。独立脚本 `repair-browser.ts` 的hash另行冻结；benchmark记录的原主脚本hash不能代替这个脚本。

## 尚未解决的根因及下一步

1. **初始PLAN漏目标或备值错绑。** 本轮补值两次初始材料无金额goal/gap；双对象名称只在meaning中，valueRef指向金额。结构合法不代表需求覆盖。将原始初始PLAN输入与输出纳入回归，同时保留已有定位、明确不填写、相同合法值用于多字段的相反例，不能用“valueRef必须互异”或业务词断言修复。
2. **patch后的已完成字段被重新当动作处理。** repair组第3轮patch删除旧约束后，`clearChangedGoalState`清除了完成与intent绑定。后续state中说明已在页面，progress却unknown，候选c0是同名label的click，JEV拒绝且低置信。定位证据是`post-readback-low-confidence.json`。这里不是完成题低置信，也不是服务故障。下一步在既有2.1/1.3内固定“只变约束、值与对象未变”回放和scope/值真的改变的相反例，区分完成结论失效与当前页面重新建立字段绑定，仍须独立状态判定，不能跳过新约束。
3. **低置信后的观察没有新证据。** 相同问题重新出现，未带来消歧；不能降低阈值或原样无限重试。新证据应来自正确字段/对象读回和PLAN子目标，而不是把状态题与动作题合并。

上述问题已回写design/tasks，保持开放。历史页面测试多从合法材料起步，mock无法揭示PLAN遗漏；本轮自然语言组+独立页面oracle实际捕获假完成与错值，后续必须保留这层验证。

## 工程检查

- `npx vitest run --maxWorkers=1 --no-file-parallelism`：1127通过、5跳过；新控制器/client反例先红后绿。
- `npm run build`：tsc、两个Vite产物及2项产物检查通过。
- `npx playwright test tests/e2e/jev-mode.spec.ts tests/e2e/jev-observation.spec.ts`：40通过。
- 初次控制器测试helper把no映射成yes，修正为显式二元响应后通过；失败日志保留，不能把helper失败当产品反例。
- `openspec validate --all --strict`：16通过；`python3 openspec/migration/check.py`：通过（680本地链接）；`git diff --check`通过。OpenSpec/迁移检查只证明文档结构与溯源，不认证业务行为。

## 复跑与归档

[manifest.json](manifest.json)冻结源码/脚本/数据及完整raw文件hash。[raw-evidence.tar.gz](raw-evidence.tar.gz)包含所有成功、失败、脚本、前置源码和模型I/O；无.env或API密钥。解压到仓库`.logs/jev-funded-acceptance-20261009/`，原绝对模型日志路径按仓库位置替换。

```sh
JEV_MODEL=bocha-jev-v1 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case debug-missing-value-supplement --repeats 3 --dispatch-shape A --out .logs/next-supplement.json
node --env-file-if-exists=.env --import tsx scripts/evaluate-jev-plan.ts --live --dataset .logs/jev-funded-acceptance-20261009/repair-eval.json --repeats 3 --out .logs/next-repair.jsonl
```
