# 独立复核

2026-11-17，独立只读代理 Epicurus 对 SDK 三处缺陷及服务端无读回事务复验。该代理未编写这些修复，未运行付费模型。以下是主代理根据其会话交接保存的复核记录，不冒充已保存的原始运行日志。

## 结论

复核发现的四项问题均已关闭。实际 PageRuntime→RuntimeClient 路径验证未知派发不重放、第二动作抛错保留成功前缀、接管分支恰好一个批回执。AgentCore 实际 request/resume 路径验证 null 观察事务不覆盖上一批，也不在恢复后被下一动作丢弃。

| 场景 | 独立观察 |
| --- | --- |
| Adapter unknown dispatch | 实际派发 1 次，结果 uncertain |
| 批次第二项异常、最终观察成功 | 派发 1 次，回执 1 个，partial、stoppedAt=1，结果为 succeeded/uncertain，新观察存在 |
| 批次第二项异常、最终观察失败 | 同上，observation=null |
| 接管批请求、观察成功 | 执行 0 次，恰好一个 page.execute.batch.result，blocked，观察存在 |
| 接管批请求、观察失败 | 执行 0 次，恰好一个 page.execute.batch.result，uncertain，observation=null |
| null partial/failed 批次 | 上一已完成事务不变，第二条独立事务保留成功前缀、dispatch=unknown 与本批统计，无伪造观察 |
| 实际 resume 后下一动作 | journal 共 3 条，前两条未覆盖；同任务重建保留，新任务清空 |
| baseline/candidate 投影 | baseline recentLimit=1 保留当前批次；candidate recentLimit=0 保留不完整摘要和 unknown 引用，不归入 completed |
| 单动作 uncertain 无观察 | 同样独立保存，后续任务边界遵守既有合同 |

## 身份

| 源码 | SHA-256 |
| --- | --- |
| src/web/sdk-runtime/PageRuntime.ts | `0e79a0d646f9850502772e41a83d8d2de294ae4a287337b4ead123483e32e1bd` |
| src/web/sdk-runtime/PageAdapter.ts | `1973bffff0b311c616846b1291327b23e8d01288f7ac11348efdc31a6f490931` |
| src/web/sdk-runtime/RuntimeClient.ts | `306b9a15cf419d537ac14895442097f4bdcca3524bbb6bf692723506226a1cbb` |
| src/server/agent.ts | `cc153c4e303302c1158aa953af9eb8d35a085e383c7bd3c183964c8e9cf27aef` |
| src/server/workspace-journal.ts | `d8755335b61b03c3b840e69b833ccf0c2efeea5a2d86959e7f0b2c23e2354f5a` |
| src/server/context-projector.ts | `8308daa10c90c9e1106018c48bab5e1a8cdefd317173a97d5982c76746ebf878` |

SDK 探针通过仓库根目录的 `TSX_DISABLE_CACHE=1 node --import tsx --input-type=module` stdin 执行，代理没有保存临时脚本或 stdout 文件。journal 探针报告退出 0、前后指纹相同，但同样没有可链接的原始日志。因此本页是独立复核意见；可重跑的持久化证据来自仓库回归测试、[实际批次 RED](sdk-evidence/real-batch-prefix-red.log)、[GREEN](sdk-evidence/real-batch-prefix-green.log)、[journal RED](journal-null-red.log)、[601 项模块回归](journal-null-green.log)及最终门禁。数量不与这些回归相加。

本结论不覆盖 UI、门禁取消 runner、真实 provider、历史预算裁剪收益或业务 UAT。日志 sanitizer 后续 root-string 修复单列在 [SDK 报告](sdk.md)，不冒充该次独立检查的一部分。

## P0 与日志最终独立复核

另由只读代理 Boyle 复核最后的 P0 替身、完成 oracle 和日志边界。它发现原生 select 的 value 不匹配时仍回退 textContent，导致未选中的 option 被算作当前值；该 P1 使 gate-04 全绿不足以验收。原[探针代码](p0-independent-review/probe.mjs)与[stdout](p0-independent-review/stdout.log)已保留。

主代理先补真实浏览器[RED](p0-native-select-red.log)，再修复原生值比较与组件库已选值分离，并取得[3项GREEN](p0-native-select-green.log)。Boyle 随后用当前 oracle 源代码复验，正常值通过，错 select、错 input、未 ready 各自失败，退出0且执行前后源哈希相同；[GREEN代码](p0-independent-green/probe.mjs)、[stdout](p0-independent-green/stdout.log)和[身份](p0-independent-green/source-hashes.json)可重跑。其探针使用最小 DOM/locator 替身，真实浏览器证据仍由上述 Playwright 回归及最终门禁承担。

该代理同时确认当前替身使用 agent_decision 并走真实 Runtime，六项分母和阈值未降低；root-string、保留键下原始数组项与 action value 探针脱敏。在审查的实际调用路径中未再发现有明确输入来源支持的日志泄露，不扩大为通用任意对象安全证明。
