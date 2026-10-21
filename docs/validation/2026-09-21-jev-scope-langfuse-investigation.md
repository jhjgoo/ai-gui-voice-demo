# JEV 超限与 Langfuse 输入输出：调查及优化方案

调查对象：本地最新真实 session `f8cdc114-65b0-4424-aa3c-144ed04a71ab`（2026-09-21 12:07—12:09，北京时间）。用户未指定新 session，选取最近有 Jev 路由的真实会话；结论限于该记录。路径为当前项目异常调查＋有界优化设计，本轮未修改产品代码或重跑业务任务。

## 已核实事实

本地 `.logs/model-calls.jsonl`：43 次 `llm_recover`、2 次 `jev_plan`、7 次 `jev`。`jev.route` 42 条：28 次 SCOPE_TOO_LARGE、7 次 LOW_CONFIDENCE、6 次 RECOVERY_BUDGET_EXHAUSTED、1 次 ACTION_NO_PROGRESS。投影与路由会分别记录同一个超限，不能把 56 条错误码当作 56 次独立失败。

28 次投影超限中：首次 original/local 为 251/251；其余 27 次 local 均未超过 180，包括 20、22、4、2 个元素。根据 `buildJevContext` 的失败分支，这 27 次触发的是描述序列化后的 128 KiB 检查。失败诊断未记录实际字节数、最大字段或超限阶段，因此尚不能归因到某个特定页面文本、choices 或祖先。

7 次 Jev 请求均返回成功，但最终都走 LOW_CONFIDENCE；执行采用事件中 38 次均为 LLM。调用次数不能冒充 Jev 实际执行。字段映射中某个答案低置信即可抛出整个决策，这会让其他独立的高置信字段也无法执行。

本地 `LANGFUSE_CAPTURE_PROMPTS=1`。通过 Langfuse CLI 的 `observations list --session-id ... --name jev.decide --fields core,basic,io` 读取远端：7 条 generation 均有可解析 JSON 输入（state/questions）和输出（各问题的 choice/probabilities）。不是采集开关未开启，也不是所有 Jev IO 都未上传。

`maycur-agent-run` 和 `jev.projection` 没有 input/output。根节点查询的首个 100 条记录中，100 条具有同一 observation ID、同一 trace ID，且返回了后续游标；不以此断言全量重复数。源码在每次 generation 和 event 上报时都附带同一个 root span，符合该重复现象。两类节点当前都缺乏可读内容，容易把根节点或路由事件的空白当作 Jev 调用空白。

## 方案比较

| 方案 | 影响 | 选择 |
| --- | --- | --- |
| 调高 180 / 128 KiB 限制 | 无法解释少量元素也超大；可能增加延迟和输入费用 | 不作为首选 |
| 修正投影载荷与观测 | 保留现有执行器和安全限制，解决重复信息与诊断缺失 | 第一阶段 |
| 分层范围选择或分块评估 | 可处理真正的大候选集，但增加 Jev 调用和选区错误风险 | 在测得压缩后仍超限时启用 |

## 第一阶段：先明确超限来源并压缩重复信息

作用点：`jev-context.ts`、`jev-fill-controller.ts`。

1. 保留统一上层错误类别，但增加 `stage`（projection/plan/request）、`limitKind`（candidates/bytes）、actual/limit、original/local counts、按字段分组的字节数、最大节点字节数。诊断仅计数和内部 ID，不把业务原文复制到默认日志。必须覆盖 prepare/choose 的另外两处 128 KiB 守卫。
2. shared context 以节点表保存 label、role、scope、关系；父祖先只引用节点 ID，避免每个候选重复展开完整祖先标签。字段值和 control 中重复的 label/value 合并到单一字段。身份／歧义校验仍使用完整观察，不把展示压缩后的文本当作唯一身份。
3. 区分可执行候选和结构上下文；容器仍提供作用域证据，但不和真正的动作候选混用数量预算。精简模型输入不能改变完整观察上的授权、必填、重复字段、候选归属和句柄检查。
4. 值、原生 option value、业务标识不静默截断。超长文本确需摘要时明确标注不完整；依赖被省略差异才能匹配的候选必须交回主模型，不能让截断制造唯一匹配。

失败 payload 的具体膨胀来源未保留，因此第一步是恢复诊断能力，再用真实只读快照验证压缩比例；不承诺去重可消除全部 27 次失败。

## 第二阶段：真正大范围的有界决策

只在第一阶段后仍超过预算时触发。复用 optionFor、父子关系、dialog/form/group/row 形成作用域索引。明确活动控件或弹窗时直接进入；确实多个可选范围时让 Jev 先选择范围，再在范围内匹配动作。每轮最多增加一次范围选择，不无界分块；无法唯一选区或子范围仍超限时交回 LLM。

范围选择保留所有范围及歧义证据。不能前 N 截取，不能在一个分块发现候选就假定其他分块没有同名目标。大原生选项集优先由已有精确值规则检查完整集合，不把全量选项反复塞入每个问题。

对 LOW_CONFIDENCE 做独立槽位处理：无依赖、不同目标且通过完整观察守卫的高置信动作可以执行；低置信槽位暂缓，依赖它的槽位保持阻塞。目标冲突、批量边界和授权仍交给现有编译器。有效字段动作存在时，不让无关 next 导航问题否决整批。保持当前置信阈值，避免通过降低阈值制造执行占比。

## Langfuse 展示方案

作用点：`model-observer.ts` 和 `agent.ts` 的 Jev 记录点，不新增追踪 SDK。

- 每个 episode 只在结束时输出一个 root span，记录真实开始／结束时间；generation/event 只输出自身 span。root input 放任务概览，output 放终态、引擎统计和主要回退原因。子节点可即时发送，沿用非阻塞队列及超时处理。
- `jev.decide` Input 提供当前任务阶段、局部作用域、候选节点和问题；保留原始请求用于展开查看。Output 同时保留提供商原始答案，以及候选 ID → 目标名称／作用域、top 概率、第二候选概率／margin、阈值、采用或拒绝原因。采用结果由控制器补充关联的 selection/route 事件，不能在 evaluator 返回时假装已采用。
- `jev.projection`、`jev.route` 增加简明 input/output：投影前后数量和字节、限制、路由结果、原因及下一引擎。未调用 API 时明确 `providerCalled=false`，没有模型 output 是事实，不能伪造生成结果。
- 关闭内容采集时明确显示 `captureMode=summary`，保留计数／原因；开启时允许查看完整业务输入输出，保留既有敏感信息处理。鉴权头／API key 永远不进入载荷。低置信与超限使用可读说明和 WARNING 状态，不只有一个代码。
- 遥测描述裁剪／去重与真正发给 Jev 的载荷预算是两套边界，不能只把日志缩小后宣称超限修好。历史记录不自动重发或补造。

官方依据：Langfuse 的 observation IO 使用 `langfuse.observation.input/output`；v4 的总览 IO 应放在 root observation，生命周期内不应持续把同一 span 当作新更新反复发送。

- https://langfuse.com/faq/all/empty-trace-input-and-output
- https://langfuse.com/integrations/native/opentelemetry
- https://langfuse.com/integrations/native/opentelemetry/migration-to-v4

## 验证标准与质检

- 少量候选＋超长共享祖先：原因须准确区分字节与数量；去重后语义仍可区分同名行。
- 大页面＋小弹窗／两个同名区域／长选项列表：只缩小有结构依据的范围，不盲截断，不跨 scope 填写。
- 准备阶段和最终请求各自膨胀：能看到确切 stage 和占用，守卫仍有效。
- 一高一低置信独立字段：只执行可靠字段；依赖或目标冲突时禁止错误部分执行。
- 提供商成功、超限未调用、低置信拒绝、超时四条链路：前端调用／采用／确认数与 Langfuse 对账，未知不能写零。
- 用远端 observations API 回读新 trace，验证一个 episode 一个 root、真实 generation IO 与可读 route IO；只看本地 JSONL 或 mocked fetch 不算远端验证完成。
- 最后用同一任务初态配对验证真实执行占比、完成结果、端到端时间和已返回用量；Jev 调用增多不等于优化成功。

方案自校已完成：不把提高限额当根因修复；不把远端实际存在的 IO 描述为丢失；不将字节超限进一步猜成某一字段；不将独立槽位拆分绕过依赖与安全检查。当前交付为调查和优化方案，产品实现、回归与远端新 trace 验证尚未执行。
