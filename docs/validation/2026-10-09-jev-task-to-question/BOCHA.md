# 博查 JEV 临时调试记录

2026-10-09，用户授权暂用博查调试。仅测试进程设置 `JEV_MODEL=bocha-jev-v1`；未修改 `.env`、默认 provider 或重启用户服务。实际日志含 30 次 `bocha-jev-v1` generation，PLAN 仍使用原主模型配置。

本轮用隔离 Chrome、真实 SDK 与真实模型执行合成页面任务；不是生产页面验收。每场景/变体三次，全部结果保留。

| 场景 | 正确结果且正常结束 | 主要观察 |
| --- | --- | --- |
| 双对象创建 | 1/3 | 两次 PLAN 将名称留在 hints/outcome，未生成对应 values/fieldIntents；SDK 只填金额，保存为空名称对象，随后绑定停滞。 |
| 中途补金额 | 1/3 | 一次没有进入询问而 NO_CANDIDATE；两次实际回答并 patch，其中一次成功，另一次 LOW_CONFIDENCE。 |
| 创建一次，正常回执 | 1/3 | 一次无依据 plan gap 且 patch 未解除；一次页面计数已为 1，却 LOW_CONFIDENCE 停滞。 |
| 创建一次，丢回执变体 | 0/3 | 两次实际计数为 1，RESULT_UNKNOWN 停滞；一次未执行，NO_CANDIDATE。未出现计数 2。 |

总计 **3/12 完整成功**。页面 oracle 单独命中但系统仍等待不计完整成功。没有地区不可用阻塞，但换 provider 并未消除材料遗漏和完成闭环问题。这批没有同输入 Typesafe 对照，不能比较两家能力或认定失败全由某一模型导致。

两条双对象失败的 PLAN 已明确写出名称，却只在提示文字里保留，证明语义材料仍不完整；本轮不把结构校验通过当 PLAN 正确。创建入口首条 gap.detail 自称没有必填依据仍生成 gap，是另一条独立残余。补值和完成拒绝尚需按冻结请求分析，不先归咎于置信阈值。

参数任务仍 7/11，不勾选 2.6/2.7 或矩阵验收。本轮固定阈值、题意与产品源码；下一步用上述材料失败和真实候选请求分别定位 PLAN 契约与同向问题，保留单因素对照。此前 Typesafe 451 作为历史结果保留；博查现可用于后续调试。

**费用限制：** 现有 runner 的 pricing/knownCostUsd 仍套 Typesafe 单价，这批字段不用于博查成本或降本结论。没有重新运行单元/构建，因为本轮只切测试进程 provider 和记录证据。

[逐次结果](bocha-summary.json)；[全部运行与模型原始日志](bocha-raw-evidence.tar.gz)。每份浏览器 JSON 均含实际 provider/model、源码 manifest hash、SDK hash、Chrome 版本和原始请求/结果关联；保留失败退出状态。报告不声明远端 Langfuse 已回读。

复现时对每个 case 使用新的输出路径：

```sh
JEV_MODEL=bocha-jev-v1 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case two-object-create --repeats 3 --dispatch-shape A --out <new-path.json>
```

另外两个 case 为 `debug-missing-value-supplement` 和 `unknown-dispatch-result`（后者含 base/lost-result 两变体）。
