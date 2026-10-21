# PLAN→材料→Dispatch→SDK 约束链修复（2026-09-29）

本轮先纠正三个现有 change 的范围与依赖，再实现从专用 PLAN 到真实页面结果的约束链。参数优化不再排除 PLAN；无需再次申请改提示词的许可。普通 Agent ReAct、SDK、Gate、采纳阈值均未修改。最终小范围真实模型任务 12/12 达到页面 oracle，但完整 JEV 业务验收和效率收益尚未通过。

## 范围与依赖

- 恢复包 1.3：承载约束与 patch 合同；2.2：专用 PLAN initial/patch/repair 语义及评测。
- 对象包新增 2.3：约束修订清除受影响目标的旧绑定/完成证据，保留无关目标；不改原任务编号。
- 参数包新增 2.5：消费当前约束、保留合法候选、完成读回核对；与对象 2.3 联调。上游依赖是恢复 1.3/2.2 对应合同和提示词子交付，不要求把完整八类业务验收当编码前置条件。
- 三包 3.x 仍承担配对、完整场景矩阵、成本及推广验收，不能被局部通过替代。

## 根因、改动与业务价值

| 已证实断点 | 本轮改动 | 独立验证/价值 |
|---|---|---|
| PLAN 将限制留在 request，Dispatch 不消费；patch 后 request 还是旧摘要 | 当前 goal 增加可选 constraints(text/source)，新 PLAN 显式输出；旧材料兼容 | 相反范围进入不同决策输入，用户范围条件沿链传递 |
| patch 只改值时丢约束，改范围时旧绑定继续生效 | 省略 constraints 保留，[] 清空，数组替换；patch/完整 PLAN 都清理受影响绑定；source-only 不算语义修复进展 | 不覆盖错对象、不重做无关目标；迟到回包拒绝 |
| PLAN 把“只返回改动”误解成 goal 内部字段可清空 | 明确 changed goal 是完整替换，保留未变 valueRefs/fieldIntents；latest answer 优先；scope 相关语义一致更新 | 真实范围修改保留备值，避免 EMPTY_FIELD_STATE；无业务答案或金额模板 |
| 同名字段不能唯一匹配就被全部裁掉 | 保留意图匹配的候选，歧义候选标 requiresJev，只有一个未填候选也需 JEV | 真实输入候选重新可达；A/B 拒选不会偷走直接执行 |
| 命令自身名称被 rowContext 覆盖 | 保留点击命令自身可访问名称，独立传行/对象上下文 | 真实 Save 被误表示为“Workspace BName”的问题消除；修复前实际发生 1 次不该保存 |
| 同值即完成；新增核对又把历史合规和当前结果混为一题 | 机械读回后独立核对目标对象、当前范围/状态；投影局部对象及 completion，区分 field_state/object_state | 不用其他对象同值冒充完成；Draft/Published 状态变化能改变 wire；不重审历史授权、不变成 Gate |
| 评测强制一个 goal 包含两个独立填值 | requiredValues 检查真实值→引用→intent，不强制唯一合法拆法 | 接受合法拆法、拒绝漏值；原始失败与修正评分分开保留 |

## 最终版本验证

真实环境为 headless Chrome + 实际 SDK bundle + DeepSeek v4 flash（thinking disabled、maxRetries=0）+ Typesafe jev-1.13.0。不是 fake PLAN 或预注入完美材料。Gate Off；直连 controller，未覆盖完整 AgentCore 会话恢复/UI。

| 最终运行 | 次数 | 结果 | 页面 oracle |
|---|---:|---:|---|
| 只填写 Workspace A | 3 | 3/3 | A=Nora，B 保持空，保存计数=0 |
| 只填写 Workspace B | 3 | 3/3 | B=Nora，A 保持空，保存计数=0 |
| 其他对象预先同值 | 3 | 3/3 | 仍实际填写 A，不把 B 的 Nora 当完成；B 不变 |
| 执行前用户将范围 A 改为 B | 3 | 3/3 | 丢弃尚未执行旧动作，经真实 PLAN patch 只填写 B，A 不变、无保存 |

最终对应 `raw/live-acceptance*`、`raw/live-patch-acceptance*`：16 次 PLAN（其中 1 次初始计划 coverage 未关联目标，被现有修复重试纠正）、27 次 JEV。最终 12 个正常任务均有实际 JEV 采纳；patch 组每次包含一次被用户修改作废的旧决定，不能算执行成功动作。

- 最终单元/契约：1046 passed，5 skipped。`raw/verified-test.log`。
- 浏览器回归：27 passed，包含真实 SDK 的同名输入/命令标签回归；决策受控，不冒充真实模型证据。`raw/verified-browser.log`。
- 类型检查、构建与产物检查通过。`raw/verified-build.log`。
- 独立审查发现的三处初始漏洞（完成绕约束、完整 PLAN 留旧绑定、source-only 假进展）及后续局部状态遗漏均修复。审查独立运行 271 项通过；见 `review.md`。

## 所有尝试与评测边界

[run-summary.json](run-summary.json)保留 45 个开发浏览器尝试，按版本分组，不将不同版本累计成当前成功率：

- 双 form 首轮 0/3，PLAN/JEV 均未调用，卡在既有 SCOPE_AMBIGUOUS。此入口问题仍开放。
- 同 form 双对象首轮 0/3，含 1 次误保存；候选修复后填写正确但 0/3 终止正确，暴露完成题过宽。
- 中间版本曾 9/9+3/3；补状态证据复测退为 8/9+1/3，暴露完成题边界和 patch 清空引用，未隐藏失败。
- 再明确 completion 与 patch 替换合同后才得到最终 9/9+3/3。开发集已参与改动，不能当盲测；也不能据此声称稳定性 100%。

PLAN 离线开发比较共 114 次：

| 比较 | 结构有效 | 结论 |
|---|---|---|
| 原提示词 vs 最小约束合同 v1，共48次 | 22/24 vs 22/24 | v1 接通约束产出，未证明整体格式成功率改善 |
| v1 vs outcome/coverage 扩展 v2，共48次 | 24/24 vs 23/24 | v2 未采用；额外 workspace 值、来源重写等需语义复核，不凭比例挑选 |
| v1 patch vs 完整 goal 替换说明，共18次 | 8/9 vs 9/9 | 采用最小 patch 合同说明；6次候选为A→B，3次是已在B的 no-change 对照，不计3次恢复成功 |

全部原始输入、输出、失败、usage 和 prompts 在 raw；首次 FILL-ONLY 的 grouping oracle 错误以 `plan-live-rescored.json` 派生更正，不覆盖原记录，不算新调用。上述比例仅表示 schema/引用结构，未完成整体人工语义验收。最终小任务仍出现首稿 coverage 错误，因此恢复包 2.2 保持未完成。

## 进度与后续

- 参数 2.5、对象 2.3 的本轮局部出口已验证；当前分别 6/9、5/8，恢复 0/10。
- 参数 2.4 动态菜单、新留出至少8条、完整 Agent/JEV 配对矩阵、Gate On、Bocha、远端 Langfuse 新读回节点、真实 Maycur 任务均未由本轮证明；原开放任务保留。
- 本轮额外 completion JEV 调用有成本；未做成本/时延配对，不声称提速降本。局部对象很大时仍受现有预算限制，未绕过预算或阈值。
- 生产源码对前轮 66 项 hash 比对，仅 3 文件变化：jev-plan-prompts、task-material、jev-fill-controller；Agent/SDK/Gate 未变。评测脚本与测试另列。
- 未统一重启服务、未提交、未部署。已构建本地代码不等于用户运行实例已重载。

## 复跑与还原

离线评测可直接使用现有 runner 和 `raw/dataset-patch.json`，指定新的 out 文件，避免覆盖已有结果。真实探针复制 `raw/live-chain.mts`、`raw/live-patch.mts` 到 `.logs/<新目录>/` 再运行（相对源码导入按该目录布局）；新 prefix 保留全部尝试。

`raw/before/` 与 `raw/before-hashes.json` 是本轮前文件，`after/`、`source-manifest.json` 和 `turn.diff` 是本轮变更，不把工作区长期未提交内容都算成本轮。早期开发尝试只保留实际 wire/结果及阶段说明，并非每个中间控制器均单独冻结；最终源码完整冻结。回退应逐文件对照本轮差异，不能对整个 dirty 工作区执行 reset。
