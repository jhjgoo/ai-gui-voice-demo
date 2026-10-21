# jev-browser：玩法、公开效果证据与接入边界

调研日期：2026-09-21。主线固定为 `578cff6e701a131733d03256078bb559a45ad188`（2026-09-18）。这是独立社区项目，不隶属 TypeSafe。本次只读公开网页与源码，没有安装 MCP、使用凭据、调用模型或执行浏览器任务；作者运行报告与本轮验证严格区分。

## 1. 它对前次结论的补充

这份实现给出了“主 LLM 规划 + Jev 局部选择”的实际浏览器工程样例：上层交付一个可观察目标以及待输入字符串，循环层负责观察、判断、执行，异常再返回上层。它支持我们此前的分工判断，并进一步表明有界子任务可以包含多个底层浏览器动作。但公开结果还不足以支持把整个填单执行循环替换掉。[README](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/README.md)

对本项目最有价值的不是再建一条 Playwright 执行链，而是借鉴三项设计：明确子任务终止条件；把 diff、计数、控件归属等事实交给代码；一次请求回答多个独立的局部问题。费用表单有重复行、联动字段和高影响提交，我们仍应复用现有 Runtime、快照身份与授权机制。这是集成推断，未实测。

## 2. 玩法与实际责任划分

使用入口有库、CLI 与 MCP。核心 `browser_do(goal, values)` 内部反复等待页面稳定、建立文本状态、向 Jev 发问题，再由 Playwright 执行动作；生成式上层负责拆解任务和提供开放文本。正常返回简短状态与动作摘要；模糊或卡住时，上层可取 snapshot/screenshot 再直接操作。`likely_done` 要求继续核实，`needs_confirmation` 交回决定权。[README 工具表](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/README.md)

例如填单时，不把“新增两条费用、改第一条、上传发票、提交”整个交给局部循环，而给出“在当前费用行选中这个已知项目”之类单一目标。值候选仍来自用户、规则或主模型，Jev 不自行写事由、金额或 selector。

NOTES 自述，多数迭代修复来自页面描述而非模型：标签、覆盖层、排序标记、重复元素数量、值变化与行上下文。顺序子目标、开放式滚动和比较多个数值仍是弱项；作者还把更大样本上的阈值校准列作后续工作。因此其中“概率足以可靠执行”的经验性表述不能当通用保证。[NOTES](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/NOTES.md)

## 3. 公开效果：有哪些证据，缺什么

作者 RESULTS 报告 09-17 的 r10：42 任务中 40 个 correct、0 false done，202 次 Jev 调用平均 286ms；两个失败是只新增了 2/3 个按钮却返回 likely_done，以及排序任务 stuck。此前 r6/r7 同代码重复为 38/41，平均调用约 290/299ms。分类表仍是旧两轮，不能与 r10 拼成一次完整测量。[RESULTS](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/RESULTS.md)

这些是作者报告，不是本轮复现；没有 P95/P99、置信区间或中文财务表单切片。固定 main 的公开任务清单为 25 个 base + 13 个 hard + 3 个 guard，共 41 个；作者自报 42 个还含未公开的本地材料，无法仅靠公开清单完整复现该分母。公开任务多为浏览器测试站及少量真实网站，并非独立抽样的企业工作负载。`bench/results/` 和私有 `tasks.local.mjs` 被 gitignore 排除；RESULTS 包含一个私有 staging 登录，我们无法据公开清单复核全部样本和原始轨迹。[gitignore](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/.gitignore)、[RESULTS](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/RESULTS.md)

README 有演示录像链接，但本轮没有逐帧审阅录像，不能把它作为批量成功率的独立证明。CI 文件只运行离线测试；CI 通过也不等于已重跑真实 Jev 任务。[CI 配置](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/.github/workflows/ci.yml)

### 3.1 correct / false_done 的具体口径

静态核查 `bench/run.mjs` 后，数字应这样阅读：

- 正例每一步的 status 合格且存在的断言为 true 才算通过；预期 done 也接受 likely_done。没有写断言的中间步可只凭状态过关。
- 负例只要各步未报 done 或 likely_done 就算 correct；因此异常、阻断也可能计作负例成功，不能解释成正确诊断了原因。
- false_done 只记录明确 status=done 且已有 truth 断言失败，likely_done 错误和无断言部分不计入。
- 普通任务使用 `allowIrreversible:true`；只有 guard 任务实际开启暂停。

来源：[runner](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/bench/run.mjs)。

所以“0 false done”不等于无错填、无漏操作或无副作用；最新错误停在 likely_done 正好体现统计定义。正确保留不确定状态是工程优点，但仍要求调用方检查。

断言本身也需评审：例如首页头条评论任务仅检查进入 `/item`，没有核对是哪篇；排序任务只看首行姓氏；五步 checkout 主要在最终页检查成功字样；有的中间步骤没有独立 oracle。这些可做组件 smoke test，却不足以证明所有约束与不应改变项均保持。[tasks](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/bench/tasks.mjs)

同一任务经过多轮修复后重跑，会受调参/任务适配影响。后续若比较我们 Agent，应冻结问题模板与实现，在新的留出页面、任务和中文语句上验证，并把可恢复失败与误执行分开统计。此为评估建议。

### 另一个入口不能混用统计：CLI JSON flow

`src/flow.mjs` 的 `runFlow()` 先仅按 done/likely_done 设置 `rec.ok`；之后执行 `step.assert` 并记录 truth，却没有把 truth=false 反写到 ok。继续/停止与最终 passed 都只看 ok。因此静态推断：通过这个 JSON flow 入口，即使断言失败也可能继续并计入 passed。它与 bench runner 的判定不同，不能把 flow 的 passed 当作基准 correct 或业务成功。本轮未执行复现。[flow 源码](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/flow.mjs)

### 3.2 286ms 并非整步耗时

API client 在每次 attempt 开始重新计时，只返回成功那次的 `ms`；失败尝试与退避时间没有累加到这个值。默认每次超时 60 秒、最多再试 2 次，因此平均成功调用时间不能代表一次逻辑调用含重试的最长耗时。[API client](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/jev.mjs)

`session.call()` 在成功返回后累加该时长与 calls。集成时应另外量测总 deadline、排队、网络、settle、执行和回退，而不是直接引用单次均值为用户体验承诺。[session](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs)

## 4. Token 节省的口径与新 PR 补充

main 的 `context-cost.mjs` 是估算：每任务仅量起始页 aria snapshot，以其长度乘以动作数+1；caller 结果以字符数/4近似 token。它没有运行真实主 LLM 对照，也不知道另一 Agent 实际会做多少动作。[成本估算器](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/bench/context-cost.mjs)

RESULTS 的旧表报告 caller 约 557k→8.3k token，中位任务约减少 5.4 倍，同时 Jev 读约 602k token；大页面贡献主要差异，小 iframe/shadow 页面反而更多。[RESULTS](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/RESULTS.md)

因此这首先是主模型上下文卸载，不等于总 token、美元或端到端耗时都下降。对我们已经裁剪 DOM 的 Agent，应与**当前投影**比较，不能用未经裁剪的超长 aria snapshot 构造收益基线。

### 未合并 PR #4：双边账本更诚实，但仍不是完整对照

截至本轮 [PR #4](https://github.com/Ying-Kai-Liao/jev-browser/pull/4) 为 Open，目标是 integration 分支，不属于本次 main。作者改为每次动作量新 snapshot，并把 caller 与 Jev 用量分列，其两页示例为：

| 案例 | caller 基线→browser_do | Jev 输入 | 等权 token 净差 |
| --- | --- | --- | --- |
| Saucedemo 登录 | 1,928→110 | 7,383 | −5,565 |
| Wikipedia 跳转 | 267,662→81 | 44,259 | +223,322 |

这里的净差仅为 token 数相减，不是金额；模型输入单价不同。基线计时只含 snapshot 工作，不含主模型推理；caller token 仍按字符近似。页面样本只有两个，没有方差与独立评估集。PR 一处说执行两次，另一处又说每页一次且无重复，故不据此声明重复稳定性。[PR #4 测量与限制](https://github.com/Ying-Kai-Liao/jev-browser/pull/4)

这是值得学习的测量方向：同时报 caller 成本、Jev 成本、任务成功和真实全程时间，让“小页面不值得调 Jev”的结果也能显现。

## 5. 安全与隐私边界

这里列的是会影响接入设计的已见实现边界，不是完整安全审计。

1. **数据会出站。** `decide()` 将 `task.values` 与页面状态交给模型，value 选项描述还包含值片段；登录密码若放在 values 中，同样进入请求。`jev()` 将整个 state 序列化发往配置 endpoint。不能因浏览器在本地就称为本地推理。[session](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs)、[API client](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/jev.mjs)
2. **密码渲染保护尚不能按 main 已具备对待。** 主线 `formatPage` 会输出有值元素；PR #2 才新增 password redaction，并明确演示旧代码会打印密码。该 PR 仍 Open，不能把待合并修复当现状。[page-model](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-model.mjs)、[PR #2](https://github.com/Ying-Kai-Liao/jev-browser/pull/2)
3. **暂停依赖判断与上层遵守协议。** `browser_do` 提供 allow_irreversible；MCP 还暴露不经过决策模型的 `browser_act`，以及文件路径上传。这是可信上层的操作工具，不是强制所有操作必须获人审的授权系统。[MCP 工具定义](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/bin/jev-browser-mcp.mjs)
4. **现有 guard 证据范围很窄。** 公开 guard 主要检验普通登录/表单不暂停、示例商城下单暂停；不能推出真实删除、外发信息、自动保存、上传等全部高影响行为可识别。[guard tasks](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/bench/tasks.mjs)

对本项目，应把秘密值保留在本地映射里，给模型语义标签与必要脱敏事实；文件路径、URL、操作权限由执行层控制。主模型和 Jev 都不能用概率替代权限。并且 `browser_check` 仍调用同一模型，无法自动成为独立裁判；确定性 DOM/业务回读应优先。这些是拟议适配要求，不是上游已经提供的保证。

## 6. Main、候选功能和问题报告要分开

| 对象 | 本轮状态 | 可得结论 |
| --- | --- | --- |
| main `578cff6` | 已固定源码 | 可研究其现有局部循环与 API，不等于我们已实测 |
| PR #2 | Open，目标 main | 提议无模型的 snapshot 裁剪、diff 与密码脱敏；尚未合并 |
| PR #3 | Open，目标 main | 提议 `browser_read` 对完整文档分块/相关性排序，区别于当前页面快照 |
| PR #4 | Open，目标 integration | 提议双边成本账本，已报告小页负收益；不是 main 当前功能 |
| Issue #5 | Open 用户报告 | 未提交导航的 lazy iframe 可能让 snapshot evaluate 长期等待；本轮未复现 |

来源：[PR #2](https://github.com/Ying-Kai-Liao/jev-browser/pull/2)、[PR #3](https://github.com/Ying-Kai-Liao/jev-browser/pull/3)、[PR #4](https://github.com/Ying-Kai-Liao/jev-browser/pull/4)、[Issue #5](https://github.com/Ying-Kai-Liao/jev-browser/issues/5)。

PR #3 也提出有用反例：已被代码压缩的 snapshot 未必值得再花一次模型调用，真正的需求可能是读取快照未覆盖的长正文。对填单任务，若输入只需要局部控件和候选，先做好代码裁剪通常更直接；只有相关性判断确实超出确定性过滤，再研究 Jev。[PR #3](https://github.com/Ying-Kai-Liao/jev-browser/pull/3)

## 7. 对我们下一步的建议

维持前次“候选选择离线回放→影子观察→有界启用”顺序，新增验证点：

- 为子任务明确允许动作、目标控件、候选快照、可观察完成条件与不应改变项；不要以 likely_done 结束整单。
- 比较两类优化：只改善 labels/diff/counts 的代码基线，以及在相同事实输入上加 Jev，才能区分收益来源。
- 双边计费并报告整体 P95、重试与接管成本；小页面、简单精确匹配保留无 Jev 路径。
- 专测重复费用行、旧快照、模糊选项、负例异常、上层错误放行以及凭据脱敏；不要照搬 0.3/0.6/0.85 等上游阈值。

本轮交付边界：外部实现与公开证据研究已完成；未实现接入、未跑联网基准、未证明本项目中文填单质量提升。建议将这份报告与主 Agent 的本地代码映射一起评审。
