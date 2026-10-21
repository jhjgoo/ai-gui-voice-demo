# Jev 一手资料研究（2026-09-20）

本文只核查公开一手资料；没有调用付费推理 API，没有发送项目或客户数据，没有实测模型正确率、延迟、中文效果。以下区分「官方契约」「供应商自评」「本项目接入推断」「待核实」。本报告供填单 Agent 接入设计使用，不是上线验证结果。

## 结论

Jev 适合作为填单 Agent 的有限候选判断器：在代码已经列出字段、下拉选项、记录或后续路径时选一个结果，或者对输入、动作结果作窄范围语义判断。它不能直接代替会生成字段值、解释、工具参数和多步计划的主 LLM。官方当前接口只提供 Choice、Score、Noul 三种原语，不提供任意文本生成；这意味着接入要新增决策适配器，而不能只替换 OpenAI 模型名或 baseURL。[System One](https://docs.typesafe.ai/concepts/system-one)、[HTTP API](https://docs.typesafe.ai/api)

最适合先验证的是「可枚举的业务候选 + 明确拒绝选项 + 执行前代码校验」；若候选提取本身还要多花一次主 LLM 调用，Jev 未必能减少整单成本或延迟。这是基于输出契约的工程推断，尚无本项目实验数据。

## 1. 模型定位与发布状态

TypeSafe 将其称为 System One 决策模型，训练方向为 RLCD（Reinforcement Learning for Calibrated Decisions），强调输出概率而非自回归文本；应把这些视为供应商的产品与训练描述，不能由此推断未公布的参数规模、底座或硬件架构。[AI primer](https://docs.typesafe.ai/introduction/machine-learning-primer)

当前版本为 `jev-1.13.0`，`jev-latest` 与 `jev-preview` 此时都指向它。需要可复现评估时应固定版本、记录返回的 `model`，因为别名会移动。[Models](https://docs.typesafe.ai/models)

官方于 2026-09-15 宣布 early access，直接访问仍按 waitlist 放量。另有第一方网关提供接入：Vercel 于 09-16 上架；Cloudflare 官方列出了 `typesafe/jev`。它们是不同访问渠道，账户、价格、限额和协议应按各自契约验证，不能把直接 API 权限当作已经具备。[发布公告](https://typesafe.ai/blog/introducing-system-one-models-and-jev)、[Vercel 上架公告](https://vercel.com/changelog/typesafe-ai-jev-now-available-on-ai-gateway)、[Cloudflare 模型页](https://developers.cloudflare.com/ai/models/typesafe/jev/)

## 2. 原生 API 契约

原生端点为 `POST https://api.typesafe.ai/v1/systemone`，认证为 `Authorization: Bearer <API_KEY>`，JSON 请求包含 `state`、`model`、`questions`，响应包含 `model`、`answers`、`usage`。`questions` 与 `answers` 按应用给出的 id 对应；问题 id 不参与模型推理，所以不能把关键语义只放在 id 上。[Quick start](https://docs.typesafe.ai/introduction/quickstart)、[API reference](https://docs.typesafe.ai/api)

| 原语 | 输入约束 | 返回和填单用途 |
| --- | --- | --- |
| Choice | `criteria` 是选项名到描述的映射；描述可为字符串、对象、数组或 null；最多 255 项 | 返回 `choice`、每项 `probabilities`、`confidence`；可选下拉项/候选字段 |
| Score | `criteria` 为 2–10 个有序等级 | 返回加权 `score`、`probabilities`、`legend`、`confidence`；可做辅助语义评分，不是精确金额提取 |
| Noul | 是/否问题，可分别写 true/false 标准 | 返回 `noul`（0–1）；可判断文本是否表达纠错意图；不返回 confidence |

来源：[Choice](https://docs.typesafe.ai/primitives/choice)、[API reference](https://docs.typesafe.ai/api)、[Confidence](https://docs.typesafe.ai/confidence)。

`state` 可是文本字符串、JSON 对象或数组，可以传用户转写文本、相关表单字段、候选项、历史动作摘要；当前不能直接输入图片、语音或视频。数字可以出现在 JSON 中，但不意味着数值推理可靠。[State](https://docs.typesafe.ai/concepts/state)

同请求的多个问题共享 state、彼此独立评估。若问题 B 依赖 A 的结果，应用必须分阶段调用或预先展开候选并用代码组合；不能把问题 id 当成跨问题变量。增加问题仍消耗 token；单请求并行不等于整个工作流无需串行。[Introduction](https://docs.typesafe.ai/introduction)

下面是为填单方案新写的契约示意，不是已运行结果。选择返回的 ID 必须映射回同一版本候选表；`none`/`ambiguous` 都应退回主 Agent 或澄清。

```json
{
  "model": "jev-1.13.0",
  "state": {
    "request": "给上海办公室采购电脑",
    "field": "费用类别",
    "candidate_snapshot": "demo-snapshot-001"
  },
  "questions": {
    "category": {
      "type": "choice",
      "instructions": "仅根据用户明确表达的用途选择费用类别；不能确定时选 ambiguous，没有合适类别时选 none。",
      "criteria": {
        "office_equipment": "办公设备采购，包括电脑",
        "travel": "因公出差的交通和住宿",
        "ambiguous": "信息不足或存在多个同样合理选项",
        "none": "以上类别均不适用"
      }
    }
  }
}
```

这是封闭选项选择；不会自动生成金额、事由长文本、任意 DOM selector 或工具参数。不存在原生 OpenAI `messages`/`tool_calls` 等价契约；需要应用端适配。官方的 `system-one-adapter-python` 是让传统 LLM 模拟 TypeSafe 接口用于比较的反向适配器，不等于 Jev 能直接作为 ChatOpenAI 使用。[System One adapter 官方仓库](https://github.com/typesafe-ai/system-one-adapter-python)

## 3. 概率、confidence 与拒绝

Choice 的 `choice` 是最大概率项，概率总和为 1，因此即使所有真实候选都不合适，仍会有一个最大项。官方建议选项可能不完备时增加 other/none；候选覆盖率必须单独评估。[Choice](https://docs.typesafe.ai/primitives/choice)

`confidence` 是分布集中程度的统计量，不能解释为「该单次选择的正确率」。公开 confidence 页面未给出完整公式；低熵/高 confidence 不会修复错误候选、缺失上下文或错误问题。阈值应按本地标注集、动作后果、版本与问题模板确定，文档示例里的 0.5/0.9 并非产品保证。[Confidence](https://docs.typesafe.ai/confidence)

官方对 calibration 的解释是群体预测与结果频率相符，不保证某一次正确。对本项目，建议同时记录原始分布、top1 概率、top1/top2 差距及拒绝率，通过误选成本来选阈值；这些是拟议评估方法，不是已标定阈值。[System One](https://docs.typesafe.ai/concepts/system-one)

## 4. 限制与填单影响

| 官方已知限制 | 对我们设计的影响（推断） |
| --- | --- |
| 数学、计数、精确数值与日期比较不可靠 | 金额、税额、日期顺序、必填数、上限规则由代码判断 |
| 大量无关 state 会降低效果 | 只传目标字段附近 DOM 摘要及候选，避免整页长 DOM/全历史 |
| 字面理解、否定、间接多跳较弱 | 问题写一个明确判断；业务依赖分解成代码和分阶段问题 |
| 对抗性 state 可能改变答案 | DOM 和用户文本仍作为不可信数据；不能作为安全授权来源 |
| 不保证不同提问之间概率恒等 | 不把 Noul 阈值复制给 Choice，不把正反问题当作必然互补 |
| 无生成能力 | 自由文本由现有模型/解析器产生，Jev 只选择已知候选 |

这些限制来自官方 09-17 更新的 [Jev 1.13 jaggedness](https://docs.typesafe.ai/model-jaggedness/jev-1.13)。因此「无 hallucination」在集成中只能理解为输出被限制在类型/候选空间，不能升级为语义零错误或业务零风险。

英语是主要训练语言；官方明确中文等 CJK 可处理，但效果低于英语。64k 是请求总 token 预算，另有限制 `state + 最长问题 ≤ 32k`。中文口语、语音转写错字、公司简称、相似下拉项需作为独立评估切片。[Models](https://docs.typesafe.ai/models)

## 5. 成本、延迟与运行参数

原生价格为每百万输入 token $0.042，输出免费。公开速率为每秒 250,000 token 与每分钟 1,200 请求，但限额处于动态调整期。请求仍返回输入与输出 usage；应根据实际 usage 算费。[Models](https://docs.typesafe.ai/models)

仅做量级演算：若单次请求实际计费输入为 5,000 token，则输入费用为 `5000 / 1,000,000 × 0.042 = $0.00021`；一万次约 $2.10。该估算不含网关差价、重复请求、候选提取 LLM、主模型回退和人工确认成本。

供应商声称单次 70–500ms，但说明其公开测量通常在美国西海岸、接近服务位置。它不是上海部署或本项目整单 P95 的保证；需要实测 DNS/TLS、网络、服务拥塞、重试、状态整理及 DOM 执行后的完整耗时。[发布公告](https://typesafe.ai/blog/introducing-system-one-models-and-jev)

JS/TS 原生 SDK 是 `@typesafe-ai/sdk`，Node.js 20+，调用 `client.systemOne()`；Python 是 `typesafe-sdk`，支持同步与异步客户端。[JavaScript SDK](https://docs.typesafe.ai/sdk/javascript)、[Python SDK](https://docs.typesafe.ai/sdk/python)

JS SDK 默认每次 attempt 超时 10,000ms，**没有总重试时间预算**；默认再重试 2 次，覆盖网络/超时、408、429 与 5xx，并尊重服务器重试延迟。实时语音链路应自行设总 deadline、熔断与回退；`RequestOptions.signal` 可取消当前请求及等待重试。[ClientConfig](https://docs.typesafe.ai/sdk/javascript/api/interfaces/TypeSafeClientConfig)、[RetryPolicy](https://docs.typesafe.ai/sdk/javascript/api/interfaces/RetryPolicy)、[RequestOptions](https://docs.typesafe.ai/sdk/javascript/api/interfaces/RequestOptions)

SDK 默认禁止浏览器直接使用；启用 `dangerouslyAllowBrowser` 会把 key 暴露给页面用户。应从现有 Node 服务端或代理调用。debug 日志会包含未脱敏请求/响应体，生产日志应只保留必要诊断字段。[ClientConfig](https://docs.typesafe.ai/sdk/javascript/api/interfaces/TypeSafeClientConfig)

原生 HTTP 文档列出 401、422、429、529；要对照实际 SDK 版本验证异常处理，不能在正式调用前声称错误分支已跑通。[API reference](https://docs.typesafe.ai/api)

## 6. 数据与部署

隐私政策承诺不以 Input 训练或微调模型，声明服务托管于美国；默认留存为满足服务/业务目的所需时间，并非默认零留存。法律页说明企业可以另议 ZDR；DPA 同样没有给出对所有账户通用的固定删除天数。[Privacy Policy](https://typesafe.ai/legal/privacy-policy)、[Legal](https://docs.typesafe.ai/legal)、[DPA](https://typesafe.ai/legal/data-processing)

官方 Models 页说明不提供客户数据微调或 LoRA，每个账户共用模型权重，通过 state/instructions/criteria 适配领域。[Models](https://docs.typesafe.ai/models)

本轮公开资料未找到可下载 Jev 权重、自托管步骤、私有化 SLA、明确区域部署承诺或完整训练论文。不能将社区 OpenJev/复刻品当作官方模型。对于真实报销数据、供应商账户等，先确认企业可用渠道、数据处理约定与允许发送字段；本次研究没有向外发送任何此类信息。

## 7. Benchmark 能说明什么

官方 workflow eval 涵盖安全事件、Agent 轨迹观测、发票处理、客服四类流程；每个模型在相同代码工作流中回答窄问题，再由代码组合结果。它使用强模型共识参考而非独立业务真值。[Workflow evals](https://evals.typesafe.ai/)

193.6 倍加速、444.6 倍降价来自供应商自己的工作流测量，官方承认属于收益较高的一端，并说明 LLM 对照需要输出概率，增加了耗时与成本。不能将该比率直接套到本项目已有单一结构化调用上。[发布公告](https://typesafe.ai/blog/introducing-system-one-models-and-jev)

发票例子与填单领域相近，但它输入已经结构化的发票、采购单、合同、供应商等材料，输出支付/补件/复核路径；数字、日期、账号和状态由代码处理。这能支持「代码 + 窄语义判断」的设计方向，不能证明 Jev 能 OCR 发票或可靠填写我们页面。[Invoice Processing](https://evals.typesafe.ai/invoice_processing)

官方基准网页的动态图表没有在本轮可读页面中给出足够可核对的完整测量表，因此本文不另报具体 accuracy 分数。也未找到可直接用于中国企业中文填单的公开官方测试集。

## 8. 网关作为备选，不作为首期依赖

Vercel 的第一方示例通过 `experimental_evaluate` 使用 `typesafe-ai/jev`，布尔问题叫 `boolean`；它是 AI SDK 实验评估 API，不是通常的文本生成调用。Cloudflare 的第一方例子使用 `env.AI.run('typesafe/jev', {state, questions})`，保留原生三原语。网关页面目前列的 32k 上下文应按网关契约处理，不能直接套原生 64k 总请求预算。[Vercel 模型页](https://vercel.com/ai-gateway/models/jev)、[Cloudflare 模型页](https://developers.cloudflare.com/ai/models/typesafe/jev/)

接入建议优先原生 REST 或原生 SDK，以便保留完整 probabilities 和明确版本；若直接账户未开通，再对备选网关作独立适配和契约回归。已有 OpenAI 兼容网关不自动意味着这个特殊模型也支持 Chat Completions；本报告不以网关通用营销文案推断可无缝替换。

## 9. 下一轮最值得验证的问题

以下为拟议实验，不是执行结果：

1. 固定 `jev-1.13.0`，用脱敏或合成中文请求和真实形态候选集，比较现有主 LLM、确定性规则、Jev 及带回退混合方案。
2. 标签区分唯一匹配、多个合理项、正确项缺失、无意图、旧 DOM 候选；记录候选召回率与候选内准确率，不能只报后者。
3. 观察 confidence/概率分桶下真实错误率和拒绝率，选能满足业务误写容忍度的阈值；不要先拍一个 0.9 再宣称可靠。
4. 测中文/中英混合、转写错字、否定纠正、近似名称、嵌套行、长噪声、注入文本；准确率与场景分布同时报告。
5. 在实际部署网络测单次和整单 P50/P95/P99、超时/重试、回退率、主 LLM 调用减少量、总费用。若只增一层判定而不减主链调用，先按质量提升而非加速项目评估。
6. 验证 no-match/ambiguous、超时、429/529、取消、版本变化、候选快照过期时不落错字段；动作执行结果必须由页面状态/业务回读确认。

停止阶段：已完成公开资料研究与接入约束整理；未执行模型/产品实验，未实现集成。项目方案应将上述事实结合本仓库代码证据，再决定首个可逆场景。
