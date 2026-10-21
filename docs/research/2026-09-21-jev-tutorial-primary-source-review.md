# JEV 教程主张的一手来源核查

日期：2026-09-21

范围：把用户提供的长图视为待核查材料，只核对其中关于 TypeSafe/Jev 原语、`fast-jev-compaction`、上下文预算、批处理和概率校准的主张。外部证据仅采用 TypeSafe 官方文档与对应 GitHub 仓库在固定 commit `e3f262a7f4d42bd8dd32ced30d26176f7cb545b0` 的 README/源码。本文没有调用 Jev、没有复现教程 Demo，也没有修改产品代码。

## 结论

教程能够佐证当前架构的主线：**完整候选与身份关系由代码持有，策略只看有损失说明的局部投影；把同一 state 上的独立判断合进一批；概率只决定路由，副作用、预算、回读和失败处理继续由代码控制。** 这与当前 `PageActionIndex + Agent inspect_scope + JevFillController` 的方向一致。

它还能提升方案的地方主要有三点：把 context/request/action/recovery 四类预算拆开；让 JEV 的问题按相同 state 尽可能批量化；把阈值升级为按动作风险和真实数据校准的策略，并完整记录原始概率、margin、实际采用与最终结果。

教程中的“一次快速请求”“0.8 就自动执行”“无幻觉”以及 Demo 的压缩率/通过结果不能直接迁移为本项目结论。`fast-jev-compaction` 源码会按预算拆成多请求并重复发送 state；默认阈值是 0.5；保留文本不等于不丢信息；仓库动画是脚本化演示，明确不调用 API。

## 关键主张对照

| 教程主张 | 判定 | 一手证据 | 对当前方案的意义 |
| --- | --- | --- | --- |
| Jev 用 Choice、Score、Noul 返回类型化判断，而不是生成任意文本 | **支持** | TypeSafe [System One](https://docs.typesafe.ai/concepts/system-one) 明确是 state + typed answers/probabilities；[Primitives](https://docs.typesafe.ai/primitives) 列出三种返回形态 | 继续让 JEV 只选择已知 operation/target/valueRef；生成文本、跨页规划和复杂恢复留给 Agent |
| 每个判断应原子化，复杂结论由代码组合 | **支持** | 官方 [Primitives](https://docs.typesafe.ai/primitives) 要求 one snap judgment，并说明独立因素应拆题后在代码组合；[Jev 1.13 jaggedness](https://docs.typesafe.ai/model-jaggedness/jev-1.13) 要求数学、计数、身份不变量放在代码里 | 佐证 Server 拥有 `PageActionIndex`、identity、scope、预算和执行守卫，JEV 不接管控制流 |
| 同一 state 的多问题应一次批量提出 | **支持，但有边界** | 官方 [Primitives](https://docs.typesafe.ai/primitives) 和 [Speculative fan-out](https://docs.typesafe.ai/patterns/fan-out) 说明问题并行、彼此独立，代码只消费有关答案；真实依赖必须第二次请求 | 当前控制器把多个 pending slot 放进一次 `questions` 是对的；scope 选择后候选才存在时仍需分阶段，不能把依赖伪装成并行 |
| `fast-jev-compaction` 对每个 tool call 同时问 `keepCall` 和 `keepResult` | **支持** | 固定源码 [`questionsFor`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/compact.ts#L55-L67) 创建两个 Noul；[`askBatch`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/compact.ts#L117-L133) 一批提交 | 可借鉴“一个对象多个独立头、代码组合结果”；UI 场景可分别判断 scope/target/完成证据，但不能让后一个问题依赖同批前一个答案 |
| 它把全部判断放进“一次快速请求” | **需修正** | README 开头这样概括，但正文说明问题会拆成多个请求、每次重发完整 state；[`batchCalls`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/compact.ts#L69-L99) 按 token 预算分批，[`compact`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/compact.ts#L271-L278) 才用 `Promise.all` 并发所有批次 | 本项目应度量 `questionCount`、`requestCount`、重复 state tokens 与 wall time，不能只报“一轮决策” |
| 它把“完整历史”给 Jev | **需修正** | README 与 [`fitState`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/state.ts#L187-L303) 表明 tool result 先替换成短 note，超预算后再截 input、压缩/省略旧消息、合并旧调用；因此是预算内视图，不是始终完整的原始历史 | 佐证“完整索引在代码侧、模型只看投影”；同时支持当前 `partial/omittedCount/scopes` 的显式损失说明，避免模型把省略误判为不存在 |
| 保留内容 verbatim，所以 compaction 无损 | **不支持这种强表述** | README 只承诺**留下的**文本不改写；[`decideCall`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/compact.ts#L101-L115) 仍会 `drop_result`/`drop_call`，README limitations 明言 probability 不是安全删除的证明 | 对 UI 不可把候选裁剪称为无损。当前动作索引保持完整、scope 投影明确 `partial`、未展示 target 禁止执行，这比静默丢弃更适合有副作用的页面操作 |
| 默认预算约为 state 25k、request 30k，并按阶梯缩减 | **支持，这是项目实现选择** | [`DEFAULT_OPTIONS`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/compact.ts#L17-L24) 与 [`fitState`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/state.ts#L187-L303) | 可借鉴预算阶梯和 stage telemetry；数值不能照搬。官方当前模型预算是总请求 64k、`state + longest question` 32k，[Models](https://docs.typesafe.ai/models)；本项目的 128 KiB/180 candidates 仍是本地策略 |
| 插件的 token 预算是精确供应商 token | **证据不足** | [`estimateTokens`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/state.ts#L19-L38) 是字符启发式；注释称对真实 transcript 高估 2–18%，但仓库没有公开校准数据集或复现脚本 | 本项目应优先使用 provider `usage`；本地估算只用于调用前保护，并记录估算误差 |
| 0.8 以上自动执行、0.5–0.8 谨慎、0.5 以下回退 | **只能作为示意，不能当通用规则** | 官方 [Confidence](https://docs.typesafe.ai/confidence) 明确阈值随动作后果和本地表现变化；Noul 文档也说明阈值取决于 false-positive/false-negative 成本。`fast-jev-compaction` 默认 `keepThreshold=0.5`，不是 0.8 | 当前 JEV `top >= .8 && margin >= .2` 是产品安全策略，不是官方校准结论。应按 input/select/navigation/submit 分层评估 precision、coverage、误执行成本 |
| probability、confidence 都能解释成“这次正确率” | **不支持** | [Choice](https://docs.typesafe.ai/primitives/choice) 定义 probability distribution；[Confidence](https://docs.typesafe.ai/confidence) 定义 confidence 为分布形状统计；[System One](https://docs.typesafe.ai/concepts/system-one) 说明 calibration 是群体性质，不保证单次答案正确；Noul 没有单独 confidence | trace 应分开记录 top probability、second probability、margin、confidence、no_match 和最终 oracle；不能把其中任一个字段命名为 accuracy |
| Jev “不会幻觉” | **只支持类型层，不支持语义零错** | 官方产品文案强调预定义类型不会产生 schema 外值，但 [System One](https://docs.typesafe.ai/concepts/system-one) 同时说明 calibration 不保证单次正确；[Jev 1.13 jaggedness](https://docs.typesafe.ai/model-jaggedness/jev-1.13) 列出字面理解、无关大 state、间接引用、对抗内容和结构不变量等失败模式 | `PageActionIndex` 可消除不存在的 target ID，却不能证明选中的真实 target 语义正确；freshness、唯一性、授权与执行后回读必须保留 |
| 教程 Demo 的 91.5% 压缩/测试通过能证明真实收益 | **证据不足** | 仓库 [README 动画说明](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/README.md#L179-L189) 明确动画是 scripted/dramatized、从不调用 API；动画源码使用写死的 scores 和 `148 ms` 文案，[`main.swift`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/demo/JevDemo/main.swift#L57-L102) | 只能当交互说明。不能外推本项目的 token、延迟、完成率或正确率；仍须同任务、同 Runtime、独立 oracle 的 A/B 测试 |

## 对当前三层架构的佐证与提升

### 1. 共享 `PageActionIndex`：得到直接佐证

`fast-jev-compaction` 先用 `tool_use_id` 把调用和结果配对，再给每对分配短 ID；模型只判断这些已经由代码建好的对象。[`collectToolCalls`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/state.ts#L58-L93) 这与本项目从 observation 一次构建完整 target/scope/alias 索引的思路一致：候选集合和引用完整性应由代码拥有，模型不应生成任意 DOM 定位。

当前 [`page-action-index.ts`](../../src/server/page-action-index.ts) 已保留完整 target、结构 scope、稳定短别名和 ancestry containment。建议继续把它作为唯一候选 universe；Agent 和 JEV 可以拥有不同投影，但不能复制 identity、scope containment 或 target 编号逻辑。

还能提升一层：为每次投影统一记录 `indexRevision / originalCount / shownCount / omittedCount / selectedScopeIds / operationCandidateCount`。这对应 `fast-jev-compaction` 的 `stateStage/stateTokens/requests`，也能让候选漏失与模型拒绝分开诊断。

### 2. Agent `inspect_scope`：比教程方案更适合有副作用 UI

教程中的 `fitState` 证明逐级压缩比一次硬截断更可控：先保留完整表示，超预算后逐级减小，并暴露最终 stage。当前 [`projectAgentPageObservation`](../../src/server/model-projection.ts#L121) 使用真实 form/group/row/dialog 等结构生成 scope 摘要；[`inspect_scope`](../../src/server/agent.ts#L1619) 只展开同一 observation，不增加浏览器观察；未展示别名不能执行。这正好把“预算内视图”变成显式、可恢复的策略动作。

建议补强两点：

1. 预算不要只按 target 数量触发。增加序列化 bytes/估算 tokens 与最大单 scope 大小，让压缩原因可观测；bytes、tokens、候选数分别记录，不能互相冒充。
2. `inspect_scope` 后只重新投影新增 scope 和必要 delta；长期方向是保留本地完整索引与策略可见集合，不把整个历史/整页随每次检查重复发送。`fast-jev-compaction` 每批重发完整 state 是它明确承认的成本，不应照搬。

### 3. `JevFillController`：批处理正确，校准与预算仍应细化

当前控制器已把同一页面事实上的多个 pending slot 合成一个 `questions` 请求，并让代码处理 binding、冲突、identity 唯一性、already-satisfied 和回读。这符合官方“独立问题并行、代码组合”的建议，也比让 JEV 返回一个自由文本大计划更稳。[`jev-fill-controller.ts`](../../src/server/jev-fill-controller.ts#L426)

后续提升应是：

- 把 `scope route`、`target match`、`readback verification` 作为不同 question family 统计；只有共享同一 state 且没有真实依赖的题才合批。
- 将预算拆为 provider context（官方 token）、projection（本地 bytes/candidates）、controller（planner/recovery/action attempts）和 session deadline。当前 128 KiB、180 candidates、两次 recovery、`.8/.2` 不能显示成一个统一“JEV budget”。
- 保留完整概率分布，按风险切片做 reliability/coverage 表；`input/select/open` 可分别校准，提交或授权动作继续使用更强硬守卫。现有 [`acceptedChoice`](../../src/server/jev-fill-controller.ts#L280) 只看 top 和 margin，尚未证明是中文业务表单上的最佳阈值。
- 批处理要记录 state 重复成本。一个 controller episode 至少记录 `logicalDecisionCount / providerRequestCount / questionCount / repeatedStateTokens / accepted / deferred / no_match / recovered / confirmedAction`。
- 继续保留严格响应 schema 和 fail-closed。插件的 [`parseJevResponse/noulAnswer`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/request.ts#L38-L79) 只检查 `answers` 是对象、答案是有限数，没有验证 `[0,1]`、完整 discriminator 或每题齐备，不能复制到会派发页面副作用的路径。

## 不可直接迁移的内容

1. **把 compaction 的可逆删除风险等同于 UI 写操作风险。** 旧文件可以重读，错填/错提交可能造成真实副作用；UI 需要更保守的阈值、授权和回读。
2. **复用 `keepCall/keepResult` 的 0.5 默认阈值。** 这是仓库对可重跑工具历史的选择，不是 Jev 官方通用阈值，更不适用于表单提交。
3. **把 `Promise.all` 当成单请求。** 它只是客户端并发多个批次；每批仍是一次 API 请求并重复发送 state。
4. **把字符估算当供应商 token 真值。** 仓库自己承认不用 tokenizer；本项目应优先记录 provider usage，并保留本地估算误差。
5. **用动画、单个示例或“测试仍通过”证明生产正确率。** 示例没有真实 API、没有中文表单、没有动态 DOM、同名控件、授权或独立业务 oracle。
6. **复制无界 `Promise.all` 和裸 `fetch`。** 插件 [`JevClient.ask`](https://github.com/tamaratran/fast-jev-compaction/blob/e3f262a7f4d42bd8dd32ced30d26176f7cb545b0/src/client.ts#L15-L42) 没有 timeout/retry；本项目应保持 deadline、abort、受控并发和 429/529 退避。
7. **让模型决定不可重取证据能否丢弃。** 插件给 Jev 的 result 只是 `ok/error + 字符数`，却询问“重新执行是否可行”；对时点值、外部副作用和已变化文件缺少足够证据。UI 侧应先由 provenance/freshness/authorization 硬规则保护，再让模型判断剩余语义问题。

## 建议的下一步验证

不需要据此重写架构。最小增量是把教程带来的三个假设加入既有消融：

1. 同候选 universe 下比较“每 slot 串行请求”与“同 state 批量 questions”，记录 provider 请求数、重复输入 tokens、P50/P95 和最终任务正确率。
2. 同页面下比较完整投影、scope 摘要 + `inspect_scope`、JEV 层级 scope 路由，检查正确候选是否始终在完整索引中，并用独立 DOM/业务 oracle 判定结果。
3. 固定 Jev 版本，用真实中文任务分别校准可逆输入、导航、提交前判断；报告 top probability、margin、confidence（若有）、拒绝率、误执行率和覆盖率，不预设 0.8 是答案。

这些证据完成前，可以说教程**佐证了当前分层和批处理方向**，不能说它已经证明当前实现会更快、更准或能用某个固定阈值安全自动执行。
