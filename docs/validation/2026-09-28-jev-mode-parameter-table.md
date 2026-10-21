# JEV 模式参数表（代码级参考）

日期：2026-09-28。基于当前工作区代码静态梳理：`src/server/jev-fill-controller.ts`、`jev-context.ts`、`jev-plan-prompts.ts`、`task-material.ts`、`jev-client.ts`；字段内容以 trace 707c5497 实测请求核验。归属判定整合[决策价值审查](./2026-09-28-jev-707c-decision-value-review.md)与[独立复核](./2026-09-28-jev-707c-claude-review.md)（下文"判定"列注明来源：主审 / 复核 F#）。本表是语义契约参考，不是模型效果实测。

## 1. 数据流与问题形态

```text
SDK 页面观察 → buildJevContext（投影/预算）
  → PLAN：fill_plan / fill_plan_patch → TaskMaterial（version/values/goals/gaps/coverage）
  → JevFillController.nextMaterial：候选生成 → 相关性排序 → 分页 → 组装 JevRequest
  → jev-client：POST {base}/v1/systemone，body = {state, questions, model}
  → provider（bocha-jev-v1 / Typesafe jev-1.13.0）→ answers
  → 宿主验收（分布校验 + 0.8/0.2 门槛）→ ActionGate（独立）→ SDK 执行 → 读回
```

JEV 共有四类问题形态，state 结构不同：

| 形态 | questions 键 | 触发条件 | 组装位置 |
|---|---|---|---|
| Dispatch A（默认） | `next_action`（+条件性 `candidate_feasible`） | material 路径常规派发 | jev-fill-controller.ts:1841-1853 |
| Dispatch B | `operation_capability` + `target_input/select/click` | `JEV_DISPATCH_SHAPE=B` 或内部基准开关 | :1854-1874 |
| 区域选择 | `scope` | 投影超预算且可分区时先问一次 | :2049 |
| 旧版绑定（slot） | `slot_{id}` | legacy plan 路径（无 material） | :2182-2191 |

## 2. HTTP 请求顶层

| 参数 | 说明 | 来源 |
|---|---|---|
| `state` | 见 §3/§6，由控制器组装 | jev-fill-controller.ts |
| `questions` | 见 §4，`Record<问题名, {type, instructions, criteria?}>` | 同上 |
| `model` | 模型路由；`bocha-jev-v1` 走博查，其余走 Typesafe（默认 `jev-1.13.0`） | jev-client.ts:72-81 |

端点 `POST {base}/v1/systemone`（jev-client.ts:106-108）；`base` 默认博查 `https://jev.bocha.cn`、Typesafe `https://api.typesafe.ai`；`Authorization: Bearer`（密钥仅经环境变量 `BOCHA_JEV_API_KEY` / `TYPESAFE_API_KEY` 注入，不出现在代码或日志）。博查 429 时等 1 秒重试一次。

## 3. Dispatch（A/B 形）state 参数

### 3.1 任务上下文

| 字段 | 类型/取值 | 组装位置 | 用途 | 判定 |
|---|---|---|---|---|
| `state.materialVersion` | 正整数 | :1878 ← material.version | 宿主版本关联 | 移出模型输入，留宿主校验（主审） |
| `state.goal.id` | string | :1879 | 引用 | 单目标请求移出；跨目标才用短引用（主审） |
| `state.goal.outcome` | ≤1000 字符文本 | :1879 | 目标语义 | 保留但须改为当前语义子目标（主审；PLAN 提示词第 6 行"ONE object_state goal"约束需同步修订） |
| `state.goal.objectRef` | ≤500 字符文本 | :1879 | 对象区分 | 保留；不可伪造页面绑定（主审）。注意 goal 的 `hints`/`completion` **不发送** |
| `state.intents[]` | `{id, meaning, valueRef}` 全量 | :1880 ← goal.fieldIntents | 字段语义 | meaning 保留；id 仅在有引用时给短别名；valueRef 关系须展开或短引用（主审） |
| `state.values[]` | `{id, revision, value, source}` 按 goal.valueRefs | :1793-1796 | 备值 | value 按当前涉及字段提供；revision、source 移出留宿主（主审） |
| `state.dependencies[]` | `{id, status: completed\|pending}` | :1882 | 前置状态 | 留宿主；对被派发 goal 结构上恒为全 completed——readyTaskGoals 已过滤（主审；复核 F4 升格为不变量） |

### 3.2 页面事实

| 字段 | 类型/取值 | 组装位置 | 用途 | 判定 |
|---|---|---|---|---|
| `state.page.title` | string | :1883 ← observation.page.title | 页面背景 | 无歧义时可省；导航/错页判断时保留（主审） |
| `state.page.surface.kind` | `control\|dialog\|form\|navigation` | :1884 ← context.kind（jev-context.ts:148-185） | 区域类型 | 保留简洁类型（主审） |
| `state.page.surface.ancestors[]` | 见 §5.2 节点字段；仅候选的共享祖先（`.nodes`），不含候选本身 | :1885 ← projectJevElements | 结构关系 | 投影为候选所属区域/行短引用；勿留脱节祖先片段（主审）。另含 control 元数据与 rowContext，本次为空被省略（复核 F5） |
| `state.page.surface.objectBinding` | `none\|bound\|missing\|ambiguous` | :1886 ← boundElements 状态 | 对象绑定 | 不发裸枚举，改发可解释事实（主审） |
| `state.page.surface.goalFieldsOnActiveSurface[]` | `{label, value}` | :1887-1889，双向标签包含匹配 intent.meaning | 当前字段值 | 读回确认后投影为带对象归属的已满足项——现行匹配松散且条目无对象标识（复核 F3） |

### 3.3 观测统计（主审"可移出"组，全部留宿主/日志）

| 字段 | 内容 | 组装位置 |
|---|---|---|
| `state.coverage.cursor / shownCount / totalCount / omittedCount` | 分页游标 / 本页数 / 去重后总候选数 / 未展示数；页大小 250（:1774） | :1891 |
| `state.projection.questionKind` | 固定 `dispatch` | :1802 |
| `state.projection.observationId` | observation.page.observationId | :1803 |
| `state.projection.included` | `{elements, candidates, values}` 计数 | :1804 |
| `state.projection.omitted` | `[{region, reason: irrelevant\|budget, expandable}]` | :1805-1808 |
| `state.projection.inputBytes` | 整个请求序列化字节的固定点（迭代 3 次收敛） | :1898-1902 |

## 4. questions 参数

| 问题 | type | instructions 要点 | criteria | 触发条件与机制 |
|---|---|---|---|---|
| `next_action` | choice | 选一个推进当前 goal 的动作；只用候选附带备值；不判完成 | `c{cursor+index}` → 候选 JSON（§5.1）；**无 none** | A 形必发（:1843-1847） |
| `candidate_feasible` | choice | 独立选出"安全适用"的一个，无则 none | 同上 + `none` | 条件触发（:1813-1818）：候选不全是唯一 intent 绑定时才发。**现行承担四项职责**：条件性唯一拒选通道、none→游标翻页（:1947-1951）、与 next_action 交叉校验（:1963）、同选且 p≥0.5 时救援放行（:1954-1962）——重构前须迁移（复核 F1） |
| `operation_capability` | choice | 选操作能力或 none | `input/select/click` 计数描述 + none | B 形（:1856-1865） |
| `target_{op}` | choice | 固定操作下选目标或 none | 该操作类型的候选子集 + none | B 形，按存在的操作类型逐题（:1866-1874）；none 且有遗漏时同样推进游标（:1926-1931） |
| `scope` | choice | 选结构上唯一的区域 | `s{i}` → 区域描述 + `no_match` | 投影超预算时先问一次（:2049） |
| `slot_{id}` | choice | 定字段/选项目标 | `c{i}` → §5.3 + `no_match` | legacy 路径（:2182） |

答案键必须与问题键完全一致（jev-client.ts:52）。

## 5. criteria 候选字段

### 5.1 Dispatch 候选（describeGoalCandidate，:1200-1217）

| 字段 | 内容 | 判定 |
|---|---|---|
| `id` | `e{allElements 下标}`，非稳定别名 | 清理结构引用后可移出——ancestors 的 `parent` 复用同一别名空间（本 trace `n0.parent="e0"`），不可孤立删除（主审；复核 F6：键 `c{cursor+index}` 是绝对下标编码，被 :1933/:1966 解析依赖） |
| `goalId` | 当前 goal | 单目标请求移出（主审） |
| `intentId` / `valueRef` | 字段绑定时才有；通用 click 无 | 有绑定才提供（主审） |
| `action` | `click\|input\|select` | 保留（主审） |
| `objectIdentity` / `targetIdentity` | 24 位十六进制指纹 | 长哈希留宿主；需要关系时用区域语义＋短 ID / 短 targetRef（主审） |
| `label` | semanticLabel：control.label → accessibleName → rowContext | 必须保留（主审） |
| `rowContext` / `ownerContext` | 所属行/结构宿主文本 | 只保留增量信息，不重复标签（主审） |
| `role` | element.role ?? tagName | 保留语义角色，不写业务黑名单（主审） |
| `currentValue` / `value` / `expectedValue` | 当前值/备值/期望读回值 | 字段动作时关键；undefined 不进 JSON（主审） |
| `scope` / `expanded` | control.groupId / state.expanded | 与区域关系合并 / 相关时保留（主审） |

### 5.2 ancestors 节点（projectJevElements describe，jev-context.ts:95-104）

`{id, identity, label, tagName, inputType, role, rowContext, parent, scope, relation, control}`；候选元素另含 `{optionFor, value, state, choices, authorization, actions}`，但 ancestors 只取 `.nodes`（非候选），故后一组不出现。`identity` 为指纹哈希，判"留宿主、需要关系用短别名"（主审）。

### 5.3 legacy 绑定候选（describe，:2000-2002）

`{id: e{下标}, label, role, value, scope, optionFor, ownerLabel, actions}`。

## 6. 其他形态的 state

| 形态 | state 字段 |
|---|---|
| scope | `{phase: 'scope', task, scopes: 区域描述[], nodes}`（:2049） |
| legacy 绑定 | `{task, goal: plan.goal（纯文本）, temporalContext, pending: [{id, operation, semanticName, scope, value}], elements: 投影描述, nodes}`（:2191） |

## 7. 响应参数与校验

| 参数 | 约束 | 位置 |
|---|---|---|
| `model` | 非空 string | jev-client.ts:38 |
| `answers.{key}.type` | `choice\|noul`，须与问题 type 一致 | :39-42, 56-57 |
| `answers.{key}.choice` | 必须是 criteria 既有键 | :60 |
| `answers.{key}.probabilities` | 键集与 criteria 完全一致；总和 1±0.02；选中项不小于任何单项 | :59-64 |
| `answers.{key}.confidence` | 0–1 | :40 |
| `usage.input_tokens / output_tokens` | 非负整数 | :43 |

## 8. 验收与运行控制参数

| 参数 | 值 | 位置 | 说明 |
|---|---|---|---|
| 采用门槛 | probability ≥ 0.8 且 margin ≥ 0.2 | :819-820 | 不达标 → LOW_CONFIDENCE → 重观察；同证据复现 → LOW_CONFIDENCE_STALLED → waiting_user |
| 救援门槛 | 同选且 p ≥ 0.5 | :1960 | 仅 A 形 candidate_feasible 路径（复核 F1） |
| 请求字节预算 | 128 KiB（`JEV_MAX_BYTES`） | jev-context.ts:31 | projection/plan/request 三阶段检查 |
| 候选数预算 | 512（`JEV_MAX_CANDIDATES`） | :30 | 超限走 scope 分区 |
| Dispatch 分页 | 每页 250 | :1774 | 相关候选排首页；拒选且有余量时翻页 |
| PLAN 次数 | 每 factsVersion ≤ 2 | :608-610 | 超 → PLAN_BUDGET_EXHAUSTED；用户显式 retry 重置一次 |
| patch 修复重试 | ≤ 2 | :405 | 校验失败重试一轮 |
| 恢复预算 | recoveryCount ≥ 2 → 禁用执行 | :569-571 | |
| provider 退避 | 连续 2 次不可用 → 30 s 冷却 | :772-773 | 博查 429 单次 1 s 重试 |
| 超时 | `JEV_TIMEOUT_MS`，默认 15000，上限 60000 | jev-client.ts:79-83 | |

## 9. 模型输入归属总表（整合两轮审查）

- **保留语义**：goal.outcome/objectRef（子目标化后）、intents[].meaning、候选 label/role/action、surface.kind、criteria 键、协议字段（type、问题名）。
- **改写后保留**：valueRef+values.id 关系（展开或短别名）、ancestors（候选所属区域/行投影）、objectBinding（可解释事实）、goalFieldsOnActiveSurface（带对象归属的已满足项，须先修匹配与归属——F3）、objectIdentity（区域语义+短 ID）、candidate_feasible（先迁移拒选/翻页/救援职责——F1）。
- **移出模型输入、留宿主**：goal.id（单目标）、intents[].id（无引用时）、values[].revision/source、dependencies、materialVersion、page.title（无歧义时）、ancestors[].identity、候选 id=eN（清理引用后）、候选 goalId（单目标）、targetIdentity（无跨引用）、coverage.\*、projection.\*。`model` 属 HTTP 协议配置。
- **条件字段**：intentId/valueRef/value/expectedValue/currentValue/scope/expanded——仅字段类候选出现。

## 10. PLAN 材料参数（TaskMaterial schema，task-material.ts）

| 组 | 字段与约束 |
|---|---|
| `values[]` | `id`（1–64，ASCII）`revision`（正整数，变更才递增）`value`（≤8000）`source`（1–500，溯源标签） |
| `goals[]` | `outcome`（1–1000）`objectRef`（1–500）`dependsOn/valueRefs/fieldIntents/hints` 各 ≤24；`completion: field_state\|object_state` |
| `fieldIntents[]` | `id`、`meaning`（1–500）、`valueRef`；校验要求属于本 goal.valueRefs 且每个 valueRef 有 intent |
| `gaps[]` | `kind: user_fact\|page_evidence\|generated_value\|plan`；`question{text（1–500）, options ≤12[{id, label ≤160, valueRef?}]}` |
| 顶层 | `version`（正整数）、`request`（1–8000）、values ≤64、goals 1–64、gaps ≤64、coverage 1–64 行 |
| patch | `{baseVersion, values, goals, gaps, resolvedGapIds}`，按 id upsert；引用校验含 UNKNOWN_VALUE_REF / INTENT_OUTSIDE_GOAL / MISSING_INTENT / UNREFERENCED_VALUE / 循环依赖等 |

## 11. 环境变量与开关

| 名称 | 作用 | 默认 |
|---|---|---|
| `JEV_MODEL` | provider 模型选择 | `jev-1.13.0` |
| `JEV_BASE_URL` / `BOCHA_JEV_BASE_URL` | Typesafe / 博查端点 | `https://api.typesafe.ai` / `https://jev.bocha.cn` |
| `JEV_TIMEOUT_MS` | 请求超时 | 15000 |
| `JEV_DISPATCH_SHAPE` | A/B 形切换（内部基准用） | A |
| `BOCHA_JEV_API_KEY` / `TYPESAFE_API_KEY` | 鉴权（仅名称，值不入库） | 必填 |

## 附：reasonCode → 停机动作速查（节选）

`LOW_CONFIDENCE`→重观察（同证据复现即 STALLED→waiting_user）；`STALE_BINDING`/`MISSING_SURFACE`（OBJECT_BINDING_\*、NO_CANDIDATE）→重观察；`POSTCONDITION_NOT_OBSERVED`/`RESULT_UNKNOWN`→重观察/补材料；`MATERIAL_GAP` 系列→PLAN patch；`PROVIDER_*`→冷却/禁用；`AUTHORIZATION_REQUIRED`/`USER_TAKEOVER`→waiting_user；`FINAL_REVIEW`→complete 交主模型复核。完整映射见 jev-fill-controller.ts:474-491。
