# JEV 动态入口、对象读回与 PLAN 覆盖验证

日期：2026-09-28 晚至 2026-09-29 凌晨。沿用参数包 2.4、对象包 2.1/2.2、恢复包 2.2/2.3；不新增里程碑编号。

## 结论与采用状态

本轮修复了一个明确的读回缺陷，并强化现有评测工具，但**完整任务没有通过验收**。两批真实自然语言→PLAN→Typesafe JEV→SDK 各跑三次，分别正确 2/3、1/3；三个失败都出现名称为空的已保存记录，而系统报告 ready_for_submit。未删除失败，未调低阈值，未改变普通 Agent 提示词。

| 内容 | 当前决定 | 依据与边界 |
| --- | --- | --- |
| 候选事实集中在 state.candidates、两题引用同一 cN | 保留前轮开发实现，参数包 2.4 仍未关闭 | 前轮固定输入回放支持该最小变化；完整任务仍失败，不能声称整体收益 |
| 推断点击摘要的对象读回 | 保留本轮机制修复 | 真实 SDK 正反例、取消/重建/技术重试回归通过；不能填补 PLAN 遗漏的值 |
| 增补对象名称备值说明的 PLAN prompt | **不采用**，只保存在冻结评测数据中 | 54 次交错对照里 candidate 仍遗漏名称，未证明有效 |
| 提广、降本与效率提升 | 未验收 | 十二类配对、恢复八类及真实业务 R6 尚未闭合 |

## 1. 根因与实现

**第二条记录保存后不结束：** SDK 对重复兄弟 `li` 提供通用 inferred click，controller 原本将所有 click 摘要排除出静态/正文完成证据。第二条保存使结果行被视为候选动作，读回无法完成。修复位于 `src/server/jev-fill-controller.ts`，SDK 发现规则不变。

新增路径仅用于 object_state：成功点击/按键后，同文档新鲜观察确实发生预期变化，原绑定编辑 owner 消失，绑定 anchors 包含当前目标所有值，唯一重绑定的非编辑摘要在同一结构 scope 含全部值，且其交互能力至多是推断点击。显式按钮、选项、编辑中字段、跨行拼值与歧义摘要不能走此路径。

独立审查发现并补齐三类误完成反例：取消后回到原有同值记录；该记录 DOM 重建或无关文案变化；stale 恢复先隐藏旧列表、重试后又显示。最终以 `objectSummaryHistory` 按 goal 保留“此前已出现匹配非编辑摘要”的负证据，不依赖 DOM 身份或整段文本指纹。技术重试不清除它，受影响材料更新沿 `clearChangedGoalState` 清除，无关 goal 保留。本路径不承诺区分同值重复新建，需要更强对象证据时保持未确认。

**漏名称却报完成：** 真实失败 PLAN 只将金额放进 values/fieldIntents，名称留在 outcome/objectRef。Dispatch 无法生成遗漏内容，依材料填金额、保存并按材料读回；材料结构合法不等于覆盖用户需求。独立 fixture oracle 直接读取两条对象的名称和金额，拒绝这些错误产物。该问题仍未修复，不能算 JEV 置信度或 SDK 输入故障。

## 2. 机制回归

| 证据 | 结果 | 实际能证明什么 |
| --- | --- | --- |
| `browser-red-3.log` | 修复前失败 | 两条对象已经正确保存，controller 却未 complete；真实 Chrome/SDK |
| `existing-summary-red.log`、`summary-churn-red.log`、`summary-retry-red.log` | 旧中间方案分别失败 | 取消、重挂载/改文案、stale 重试可导致误完成 |
| `summary-retry-green.log` | 4 通过 | 四种取消变形不再由新增路径误完成 |
| `summary-patch.log` | 1 通过 | 相关材料清历史，无关目标保留 |
| `unit-verified.log` | 994 通过、5 跳过 | 全部单元/契约回归；之后仅补 patch 断言并单独通过 |
| `browser-verified.log` | 20 通过 | JEV observation/mode 浏览器回归，含保存、选项、拼值、歧义、编辑仍可见五种真实 SDK 场景 |
| `build-verified.log` | 通过 | 类型检查、两种 bundle 构建及产物检查 |

受控模型的浏览器机制检查不计真实 JEV 成功率。独立 reviewer 最后限定复核 35 通过、193 未选中，未发现本新增路径的阻塞问题；既有其他完成分支不因此获得审计结论。

## 3. 真实完整任务

命令（两批分别使用不同 out，完整日志保留）：

```sh
node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case two-object-create --repeats 3 --seed entry-semantics-20260928 --langfuse --out .logs/jev-completion-20260928/browser-final-live.json
```

| 原始结果 | 正确数 | 错误产物 | 调用情况 |
| --- | --- | --- | --- |
| [第一批](browser-live.json) | 2/3 | 第 2 次两条名称均空 | 每次 1 PLAN、4 JEV，4 次均采纳；0 recover/verify |
| [第二批](browser-final-live.json) | 1/3 | 第 2、3 次两条名称均空 | 每次 1 PLAN、4 JEV，4 次均采纳；0 recover/verify |

两批均使用 deepseek-v4-flash、thinking=false、Typesafe jev-1.13.0、Chrome 154；每批的 sourceManifest、SDK hash、模型请求与页面 oracle 在结果中保留。**两批源码版本不同，不合并成最终版成功率**；第二批也早于最终历史跨 stale 保留修复，不能冒称最终全部代码的真实验收。它们足以证明 PLAN 覆盖仍是阻塞点。模型原始日志与报告同目录保存，没有向 PLAN 注入完美材料。

## 4. PLAN 单因素评测

复用 `scripts/evaluate-jev-plan.ts`；新增 `checks.valueGroups`，按每个用户对象要求的全部数据值、fieldIntent 引用和不同 goal 关联独立检查，允许 ID 与合法顺序变化，拒绝只在 prose 中出现的数据和合并错对象。通过这些检查仍返回 pending，不冒充完整人工语义验收。

冻结数据：`testing/requirements/2026-09-21-jev-mode/2026-09-29-jev-plan-object-data.json`。1 条原失败重放、8 条在本次候选执行前冻结的新输入，每条两臂交错各 3 次，共 54 请求；expected 不发送给模型。覆盖改名/改值、逆序、英文、项目代码、只填不保存、纯动作、缺值、同数量不同对象。此次执行后这些输入已成为已见回归集，后续改 prompt 不能再称其盲测。

| 评估项 | baseline（27 次） | candidate（27 次） |
| --- | --- | --- |
| 结构有效 | 26 | 26 |
| 结构有效但值组缺失 | 0 | 1（原失败重放 repetition=1，两个名称缺失） |
| 结构失败 | 1（只填不保存的禁止约束进入空 coverage） | 1（同类问题） |
| provider 错误 | 0 | 0 |

人工抽查还发现 candidate 在“金额稍后补充”时提供“暂不填写先创建”的选项，不能据自动检查全绿宣布所有语义正确。未给全部输出作最终人工通过评级。候选只增加对象名称/描述/标识需要备值的通用说明，无业务例题或金额常量；由于仍遗漏，不写回生产 `jev-plan-prompts.ts`。原有 24 条开发集此次未重复执行，恢复包 2.2 继续未完成。[对照汇总](plan-comparison.json)、[全部请求响应](plan-object-eval.jsonl)、[冻结身份](plan-object-eval.jsonl.manifest.json)。

## 5. Langfuse 与版本边界

真实读回 HTTP 200、25 observations：第一批首个 session 中 1 个 jev.plan generation、4 个 jev.dispatch.action generation。四个 JEV 节点各自含同节点 start/end、完整 state/questions 输入、answers/selections 输出；候选引用可解析，最终采纳与页面成功分开记录。trace：`6d293d73ddbe7525a16f02d611b5fb5df506f94a2280f2efeabdf55b9c562f85`。[读回原始 body](langfuse-observations.json)。本次读取 fields 未请求 model 字段，不能据其 null 判断模型丢失。

该证据只覆盖正常 initial PLAN/Dispatch。Gate、patch、技术失败等观测出口未在本轮补齐，恢复包 2.3 不关闭。

OpenSpec strict 16/16通过，迁移校验通过（77主文档、4背景、135引用、579本地链接）。TCO新增本轮执行段；原TCO以TCO-before.txt原样留存并核对原hash，迁移登记同时记录新旧版本，没有覆盖原始内容。

本轮没有统一重启开发服务、未部署、未提交。全部源码身份见 [manifest](manifest.json)，dirty 工作区和原始失败均保留。普通 Agent、SDK 与生产 PLAN 相对本轮前快照未修改；中间实时运行具有各自版本，单元全绿不替代真实任务。

## 6. 未完成工作

参数包仍 5/8，对象包仍 4/7，恢复包仍 0/10；这里的机制交付不自动关闭含完整出口的任务。下一步优先沿恢复包 2.2 收敛“对象标识与待写数据”的 PLAN 覆盖，再以新留出和原 24 条回归验证；不能靠降低 JEV 阈值、把空名称加成 fixture 必填、写业务关键词或把失败从分母移除来过关。随后复跑参数包 2.4 的目标与邻例、十二类完整配对及授权业务 R6。
