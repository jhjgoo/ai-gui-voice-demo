# JEV 未知回执恢复修复（2026-10-09）

本轮完成恢复包 2.1/2.3 的局部修复：已发送但回执未知的动作，不再因 DOM 重建、动态行文本变化或后续动作覆盖而再次发送。**没有完成 JEV 参数优化整体验收**；参数 7/9、对象 5/8、恢复 0/10 保持开放。

## 根因与改动

| 根因 | 实现与用户价值 | 区分性验证 |
| --- | --- | --- |
| 只保存最后一次派发，A 未知→B→A 时遗忘 A | 未决动作独立保存在 controller state，后续 B 不覆盖 A | B 可执行，回到 A 必须对账；用户 retry 不擦除未知结果 |
| 把 DOM 身份变化当新动作 | 同实例保留命令与完整归属实例身份；重建后用动作、值、目标标签及完整归属标签链匹配 | remount 后副作用计数保持 1；实例未变而按钮标签变化也不直接重发 |
| 动态 rowContext 混入身份、最近 section 丢失外层归属 | 身份不读 rowContext/字段值；保留完整 owner 链的明确标签 | 行计数变化且重建仍不重发；Workspace A/B 下同名 Details 不误拦 B |
| 将通用页面变化或未变化当作副作用结论 | surface_changed 不证明未执行；仅唯一定位的具体字段/状态读回沿已有链路对账 | 字段已应用则完成，明确未应用则重新决策；无法确认的结构动作等待观察 |
| uncertain 回执的 sent=0 被标为 not_sent | 执行事件中 businessReadback 明确为 unknown | Agent 层丢回执测试核对 execution.result 与页面读回 |

未知动作记录在具体效果对账或目标独立完成时清理；同名同归属且无法区分的新旧节点保留未知，不宣称识别出了新对象。本实现针对未确认的派发，不对所有正常重复操作加次数限制。独立、已获动作判断支持的其他命令仍可推进。

生产改动仅 controller 和 agent 的上述执行观测表达（后者沿用 10 月 1 日切片）。本轮未更改 SDK、普通 Agent 提示词/ReAct、Gate、PLAN 提示词/schema、模型和置信度阈值。完成题与动作题仍分离。

## 实际验证及失败保留

- 第一轮红测：remount、A→B→A 两项失败；修复后通过。审查又发现动态行文本及嵌套同名区域问题，先保留失败再修复。
- 第二轮 2 failed / 8 passed；中间候选仍 1 failed / 343 passed，因为 semanticLabel 间接优先读取 rowContext。改为明确标签后通过，独立审查的 remount+行文本回放也转绿。
- 最终全量单元/契约：**1092 passed，5 skipped**；构建及产物检查通过。
- 最终相关 Playwright：**40 passed**（jev-mode、jev-observation）。这些是协议与机制证据，不能当模型准确率。
- 独立复审 344 项相关检查及定向回放通过，见 [最终审查](review-final.md)。之后新增的 remounted-owner 回归包含在最终 1092 项中；生产 controller hash 与复审相同。

### 真实 Chrome / SDK 副作用回放

使用历史真实失败 PLAN，固定 provider 的动作回答；页面通过真实 SDK 观察/执行。首次动作执行后故意不把回执交给 controller，再核对页面实际计数。**这是故障机制验证，不是自然语言全链成功率。**

| 变体 | 修复前证据 | 最终结果 |
| --- | --- | --- |
| 同一按钮 | 计数 1 | 计数 1，保持未知、没有重发 |
| 按钮 DOM 重建 | 计数 2，重复执行 | 计数 1，保持未知 |
| A 未知→合法 B→A | 计数 2，重复执行 | B 正常执行，A 计数保持 1 |
| 归属行与按钮一起重建、计数文本变化 | 独立 controller 变形复现重发 | 真实 SDK 计数 1 |
| Workspace A/B 内同名区域 | 独立 controller 复现误拦 B | 两个合法对象动作均执行，总计数 2 |

后两条的红证据是 controller 回放，不冒充修复前 SDK 同源配对。完整 SDK 请求与观察保存在 browser-final-after.json；正确等待不计任务完成。

### 本轮真实模型运行

自然语言“创建一次记录。”，原正常变体和丢回执变体各 3 次：**0/6 完整通过，全部 waiting_user**。6 次 PLAN 都追问并未在需求或当前页面明确要求的记录字段；每次 1 PLAN、0 JEV 请求、0 页面执行，应用计数 0。故障变体 **0/3 实际命中**，不能据此证明恢复修复有效，也没有本轮远端 unknown 节点的 Langfuse 验收证据。

请求模型 deepseek-v4-flash，保留实际响应元数据与原始输出。该批在最终归属身份修正前运行；因未进入 Dispatch，仅作为 PLAN 缺口证据，不充作最终 controller 的模型验收。未重复相同未命中实验来凑样本，也未改 oracle 或给用户需求补 case 答案。

## 版本、复现与后续出口

HEAD `45e81e49f541c5ede9d9dece43adc36d1bb48516`；工作区包含历史未提交变更。本轮没有提交、部署或统一重启用户服务。测试服务使用独立临时端口。

- [实现差异](implementation.patch)从 10 月 1 日未知回执切片前冻结版本到当前版本，仅列 4 个相关代码/测试文件；其余历史 dirty 变更不属于本次交付。
- [源码哈希](source-hashes.json)、[运行摘要](summary.json)、原始审查及失败全部保留。
- `raw-evidence.tar.gz` 保留 `.logs/jev-unknown-20261001/` 与 `.logs/jev-unknown-20261009/`，含红绿日志、before/after、实际模型输出、受控 SDK 回放与完整观察。历史 PLAN 单独冻结，最终回放不依赖其他未归档临时日志；不含 .env/key。

```sh
npx vitest run tests/jev-fill-controller.test.ts tests/jev-agent.test.ts
node --import tsx .logs/jev-unknown-20261009/browser-replay.ts
npx playwright test tests/e2e/jev-mode.spec.ts tests/e2e/jev-observation.spec.ts
```

回放需先从归档恢复原路径，并为新结果使用不同输出文件名。最终运行前生产源文件没有变化；单纯移动历史 PLAN 到本归档的路径调整另跑一次验证。

下一出口仍是恢复 2.2 / 参数 3.1：先处理 PLAN 为纯动作虚构 gap 的输入链路，冻结相反邻例和独立语义 oracle；再处理延迟搜索动作排序、保存弃权及补值后旧约束。已知主动修改 fixture 还需对齐真实输入协议。完整正常矩阵、新留出、Langfuse 恢复分支实读、真实业务 R6 与提速降本均未验收，不勾选完整任务。
