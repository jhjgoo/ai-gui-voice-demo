# JEV 参数优化实施记录（2026-09-28）

## 结论与边界

参数包工程项 1.1、1.2、2.1～2.3 已交付；对象包共用机制 1.1、1.2、2.1、2.2 已交付。完整业务矩阵、参数收益和 R6 **未通过，保持 active**。本记录不代替真实环境验收，不宣称低置信已解决或速度/成本改善。

工作区基于 `45e81e49f541c5ede9d9dece43adc36d1bb48516`，包含此前未提交实现；本轮前文件副本及451个文件hash在 [.logs基线](../../../.logs/jev-input-implementation-20260928/baseline.json)。不得用 HEAD 或 git reset 覆盖原有工作。当前身份及原始日志hash见 [manifest.json](manifest.json)。未提交、未重启用户服务；浏览器验证由现有 Playwright webServer 启动测试服务。

## 实际交付与业务价值

| 变更 | 作用点 | 可观察价值与验证 |
|---|---|---|
| wire 不再带 materialVersion、goal.id、value.revision、projection | controller `nextMaterial → choose → evaluate`；Agent observer 第三参数携带宿主 metadata | 消除指定管理字段占用；宿主仍关联任务/值版本、观察与预算。直接断言最终 provider 实参，而非中间JSON；真实 generation 回读也确认 |
| progress 使用同一三态读回 | `assessIntentReadback`；原 `intentHasReadback` 兼容包装 | 同值不同对象或无owner为unknown，不再假完成；归属已确认且值不符为unsatisfied；正常预填、同owner有效绑定继续推进 |
| recentAction 只投影当前goal现有记录 | 复用 goalDispatches，不新增历史引擎 | 保留目标、预期值、实际status/effect；文档/值版本不相容时省略，不把success回包当页面完成 |
| 异步旧答案不改变新材料 | choose返回/异常消费前、dispatch前及Gate返回后检查 material/observation | 用户修改值后，旧动作、旧none和旧异常均不能执行或推进新任务分页 |
| 独立对象oracle | fixture对象键、当前字段、已提交实体、保存计数 | 正常顺序变形接受；交换值、重复对象、未选实体、假保存和多保存拒绝 |

没有修改普通Agent提示词、PLAN提示词、SDK产品代码、Gate策略、采纳阈值、provider配置、超时、A/B默认选择；未新增C或新runner。`agent.ts` 仅改JEV观测 metadata 传递。当前A/B题意和候选长身份仍保留：本轮不是全部参数最终最简化。

## 任务与Scenario证据

| 任务/合同 | 当前可运行证据（测试名称可直接检索） | 完成边界 |
|---|---|---|
| 参数1.1 基线与最终请求捕获 | controller `keeps dispatch management metadata out of the final provider request without losing diagnostics`；基线253项通过 | 基线保留；未冻结三臂收益矩阵 |
| 参数1.2、对象1.2 独立oracle | fixture `judges logical object contents independently of creation order and rejects exchanged values`、`distinguishes fill-only and saved endpoints...`；metrics `rejects typed-but-unselected and filled-but-unsaved page state`；浏览器 `object oracle accepts actual reverse creation order...` | 实际错误产物可拒绝，未以工具名作oracle |
| 参数2.1 管理信息分离 | controller wire/分页测试、Agent metadata observer测试；Langfuse回读两个generation | 指定state路径移除；不声称候选所有内部引用都已删 |
| 对象1.1、2.1 intended object / unknown | controller `does not complete ownerless equal-value fields...`、`does not claim a different object...`、`keeps progress unknown for multiple matching owners...`、`projects current owned values...` | 错owner、无owner、多owner不完成；明确owner正常推进；未知有取证动作 |
| 对象2.2 changed facts | controller `keeps an independent completed goal...`、`clears a stored object binding when a stable goal id changes object`、`does not carry completed prerequisites into a new document...`、`reuses a semantic intent binding after reorder...`、三个in-flight/none/error反例；浏览器 `JEV keeps object progress after real DOM remount and edits only the corrected object` | 真实SDK操作两个同名字段；重建/重排第二对象后只改它，第一对象值和数量保留。此机制测试预置material、受控选择，**不是PLAN质量证据** |
| 参数2.2 progress/recent effects | controller `drops obsolete recent actions...`、`does not turn a successful receipt into completed progress...`；复用门户选项和object_state未保存断言 | 当前对象值、归属、近期结果可核验；用户修改后旧效果不冒充新进度 |
| 参数2.3 candidate/refusal/coverage | 复用controller A/B固定证据、能力/目标不符、低概率、两题冲突、>255候选、误导首批→尾页、none翻页、旧文档/观察拒绝；新增旧none污染游标反例 | 输入精简未删合法候选或放松采纳；HTTP成功但拒采纳可观测 |
| 参数3.1/3.2、对象3.x | 下方真实模型失败与已知缺口 | 不勾选；无完整十二类×三次×Agent/旧JEV/新JEV对照，无Gate On完整业务验收，无R6 |

四处旧controller测试曾隐含“无owner但唯一同值即完成”的错误前提；已补明确结构owner以继续验证原门户选项/readonly/field-state/gap行为，原断言未放宽，并新增无owner与错owner负例。未修改保持有效绑定的无标签表单正常用例。

对象oracle第一次只修了数组排序，真实反向创建检查进一步发现夹具ID仍按创建顺序生成。该**限定名称各异**的双记录夹具现在用输入名称作稳定逻辑ID，原完整对象字段/数量检查保留；名称相同的业务场景不能复用此键。旧live结果的fixture hash已变，不能算最终夹具版本的完整验收。

## 执行记录

日志目录：[` .logs/jev-input-implementation-20260928 `](../../../.logs/jev-input-implementation-20260928)。全量与定向命令均在项目根目录执行。

| 命令/证据 | 结果 |
|---|---|
| `npx vitest run tests/jev-fill-controller.test.ts tests/benchmark/jev-autonomy-metrics.test.ts tests/benchmark/jev-autonomy-scenarios.test.ts tests/fixtures/jev-autonomy-scenarios.test.ts`（baseline-tests.log） | 修改前253通过 |
| wire-red / identity-oracle-red / progress-red / stale-red / review-stale-red / oracle-browser-red / projection-purity-red | 保存真实失败：管理字段仍在wire、observer缺metadata、对象顺序误拒、无owner误完成、旧值派发、旧none污染游标、真实创建顺序误拒、已有统计对象被原地修改 |
| `npm test`（unit-delivery-final.log） | 988通过、5跳过；包含Agent/scripted/Gate既有回归，跳过项不记通过 |
| `npm run build`（build-delivery-final.log） | 通过；TypeScript、Vite、SDK bundle及2个构建输出测试 |
| `npx playwright test tests/e2e/jev-mode.spec.ts tests/e2e/jev-observation.spec.ts`（browser-acceptance.log） | 15通过；真实Chrome/SDK，含实际反向创建oracle、DOM重挂载局部修改 |
| runner dry-run（bridge-smoke.json） | 2/2正确，只证明桥接与DOM oracle |
| `openspec validate --all --strict --no-interactive`、`python openspec/migration/check.py` | 见 docs-validation.log / migration-validation.log；仅文档结构及历史保留 |

独立只读review发现旧none响应仍能污染新任务分页；新增none/error红→绿检查并修复共同消费入口，定向复核通过。最后oracle夹具修正亦定向复核。统计函数对已有projection的非突变合同也补红例，改为返回副本；最终全量测试复核。自检结论：工程作用点与合同相符，业务效果证据仍不足。

## 真实PLAN/JEV/SDK与Langfuse

实际命令（`.env`只由进程加载，没有把凭据写入报告）：

```sh
node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case five-field-owned-combobox --repeats 1 --out .logs/jev-input-implementation-20260928/live-smoke.json
node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --langfuse --suite autonomy --arm plan-jev --case two-object-create --repeats 1 --out .logs/jev-input-implementation-20260928/live-two-object.json
```

- provider/model：typesafe `jev-1.13.0`；PLAN `deepseek-v4-flash`；shape A。真实模型从自然语言起跑，未预置完美PLAN。
- 五字段基础+重排：2/2正确，各1次PLAN，**各0次JEV请求、8次确定性动作**；约3.99s/3.61s，只说明该样本机械执行成功。
- 双对象：约6.22s，2次PLAN（首次 UNKNOWN_VALUE_REF/INTENT_OUTSIDE_GOAL 后自修复），2次JEV请求、0采纳、0页面动作，最终 `LOW_CONFIDENCE_STALLED` / waiting_user，实际 objects=[]。失败保留，不能把waiting当成功或排除分母。
- 两次JEV均在“新增记录”：`next_action=c0`，概率1；`candidate_feasible=none`，概率0.66/0.68、provider confidence 0.31/0.36，c0只有0.34/0.32。现行采纳要求0.8，故拒绝。**证实题间分歧与拒采纳链；尚不能证明是provider问题或单个state字段造成。** 不改阈值、不删none来掩盖。
- Langfuse API回读200，2条 `jev.dispatch.action` generation，input/output均存在；metadata包含taskRevision/goalId/valueRevisions/projectionSummary；input指定管理字段已移除，output明确 `rejected_by_probability_contract`。trace：`44f0d454a8c0ec42cfcf7e394204d60d7a5883c8099b334ddfffd9939e7add26`；generation：`cd6a8b5123e96c6c`、`3d338bb302d4671c`。摘要见manifest，原始回读见langfuse-readback.json。
- 真实模型运行发生在最后旧none/error保护和夹具身份修正之前，报告保留各自source/SDK/harness hash；可证明参数投影和generation读回，**不能冒充最后版本完整验收**。
- 价格缺主模型费率，总cost=null；已知JEV费用仅为部分费用，不宣称降本。

## 尚未解决与下一步

1. 两个独立form的初版机制浏览器用例在进入Dispatch前返回 `SCOPE_AMBIGUOUS`（browser.log / browser-diagnosis.log）。同一form重复对象15项绿色不能覆盖它；保留为未解决场景。
2. 双对象动态入口仍被动作/可执行性两题分歧卡住；这是完整任务推广阻塞。当前design明确保留题意/采纳，不在本次实现中暗改。下一步应基于该实际输入做候选题意/局部阶段信息的受控比较，再修订design/tasks；不能只降低confidence。
3. 十二类完整矩阵、三臂/三次、Gate On、真实业务R6及收益目标均未闭合；历史恢复run未自动计为当前版本通过。参数3.1/3.2、对象3.x继续未完成，testing/TCO的完整验收结论尚不更新。
4. 开发版本保留本轮工程改造，不推广或归档。若需回退，仅逆向本轮controller/agent投影差异，保留已证实必要的owner/旧响应修复；利用before副本逐块比对，不整文件覆盖后续并发修改。

迁移checker原先把“所有任务未执行”当永久断言，实施勾选后已改为输出完成任务数量；历史来源hash、覆盖、链接验证全部保留。其product_tests_run=false仍表示**该checker不执行产品测试**，不是本轮没跑测试。
