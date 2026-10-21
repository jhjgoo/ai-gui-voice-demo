# 对称 valueReadback 最终独立审查

日期：2026-10-12。范围仅为 `projectLocalResultEvidence` 的前后对称 `valueReadback` 表示、既有 `verify_result` 接入、相关定向测试及冻结请求一致性；不审查其他 dirty 改动。此前 `code-review.md` 与 `plan-evidence-review.md` 保留。

**结论：本轮范围内未发现可证明的功能缺陷。49/49 冻结诊断请求与当前产品 helper 从原始输入重建的请求完全一致，包括 JSON 属性顺序。** 未将机械配对、字符串长度或读回存在性用作完成判断。

## 源码检查

- 配对和 unpaired 的 before/current 两侧现在使用相同 readable 函数。节点除了把顶层 `value` 搬入 `valueReadback.value`，其余 ID、parent、owners、state、selectedOption、choices 等事实原样保留；原始索引、页面 anchor、正文、约束和关系保留。身份配对仍只消费既有唯一 retainedInstances，不按同名、同值或索引猜身份。
- `value: ''` 是 observed，原始值为空字符串，characterCount=0；空格、换行不会 trim。不存在 value 与显式 undefined 都是 not_observed，这与原始 JSON 网络载荷会省略 undefined 的边界一致，不会把未知值补为空字符串。两种 JS 层面缺失形式被归并，不声称可以重建其 own-property 差异。
- null、false、0、其他数字、对象及数组在 observed.value 内保持原始类型和值，不强制转为字符串；非字符串不添加 characterCount。本次可证明范围是现有 JSON 载荷可表达的值，不扩展为 BigInt、循环引用等本就无法正常发送的值。
- characterCount 使用 `[...value].length`，是 Unicode code point 数量，不是 UTF-16 code unit 数或用户可见 grapheme 数；例如 🔍 为 1、e 加组合重音为 2。原始字符串完整保留，没有归一化、长度匹配或借此断言结果满足。
- `localResultRequest` 和 `consumeLocalResult` 从函数定义至文件末尾仍与 `before-source.json` 逐字一致。题意、约束命题、原语消费与阈值均未改。单侧表示候选未进入此实现。

## 独立执行结果

1. `npx vitest run tests/jev-local-primitives.test.ts tests/jev-local-dispatch.test.ts`：56 通过，0 失败。
2. 24 组额外内存断言：12 类值 × paired/unpaired，逐一检查前后两侧原值、类型、parent/owners、读回状态、字符数及输入不变异，全部通过。值覆盖空串、空格、换行、emoji、组合字符、null、false、0、整数、对象、数组、undefined。断言未写入产品代码。
3. 核对 `candidate-final.json` 的四个 source hash，当前文件全部一致：PLAN 源码及提示未改变；primitives SHA-256 为 `6cc13d9d05f1871a1d55f61af01e6bb70e95c31384beeafcb422c5bd2fd61372`，Dispatch 为 `86b3d214e3b3640b278fa703bcf72a0418564e48f34a41adcdd8586137bc7ce5`。

## 冻结请求一致性

读取 `result-cases.json` 的 39 个原始 state，以及 `fresh-result-observations.json` 的 10 个 rawState；ID 全部唯一。对每条输入调用**当前实际导出的** `projectLocalResultEvidence`，再调用当前 `localResultRequest`，最后与 `value-symmetric.jsonl` 对应 ID 的 request 对比：

- 请求对象经 JSON 序列化后深度相等：49/49。
- `JSON.stringify` 的完整字符串相等，包括属性顺序：49/49。
- 不仅问题与阈值相同，task、page、before、配对、unpaired、读回和值表示也相同。

这证明诊断脚本拼装的 49 份候选请求与最终产品 helper + 问题构造函数一致。没有重新生成浏览器观察、调用 provider 或重走 Dispatch 的工具路由；因此不把该检查称为 49 次真实全链执行。

同时从冻结结果重新计数：symmetric 45/49，配对基线 40/49；没有“基线通过而 symmetric 失败”的场景，没有 falseComplete。仍失败的四项为 `input-holdout-001`、`input-holdout-011`、`RPF-07`、`RPF-08`。这些输入均已暴露，名称含 holdout 也不能使它们重新成为留出集；此计数只能报告为已暴露诊断集成绩，不能推出稳定泛化或完整业务通过。

本次只新增本审查报告，未修改原审计文件、生产代码、题意或阈值，未做新模型调用。浏览器全链、真正新留出和日常 runtime 集成结果由主任务另行核对。
