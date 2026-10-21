# PLAN 生成结果题的三家对照（2026-10-12）

本轮没有可采用的候选。把主结果和限制写成具体问题，对部分场景有效，但不能稳定解决当前循环的结果确认问题；单独去掉通用 `criteria` 也没有解决。不能因此降低阈值、把 unknown 当完成，或将生成器接入线上。

这是 `jev-decision-input-experiments` 2.6/2.7 的开发诊断：3 次真实规划模型调用，120 次真实 JEV HTTP 调用（原生、博查、阿里各40次）；119次HTTP200、1次博查503 `model busy`。所有HTTP200的返回均可解析和消费。没有新增生产代码、SDK操作、重启或线上配置改变。任务仍8/15，不关闭整体验收。

## 问题和实验边界

上一轮真实PLAN→SDK局部循环出现“页面值正确，但验证不收口”。本轮测试两个假设：

1. 现有结果题太抽象，让规划模型根据任务和执行前页面，把主结果与每项限制分别写成具体命题，能否改善判断？
2. 具体命题仍失败，是不是同时传入的通用 `criteria` 干扰了具体问题？

生成器实际调用 `deepseek-v4-flash` 3次，输入是上轮真实PLAN产生的input/select/entry任务、执行前观察、条件ID。没有喂执行后状态、fixture答案、provider输出。它是实验中的额外规划模型调用，不是线上PLAN原始协议已经支持此输出。没有把人工命题包装成自动生成成功，也没有重新让PLAN规划完整用户请求。

三家使用现有production provider adapter和消费者；原生经已授权本机代理。Noul正负采纳区间固定0.8/0.2，仅为既有实验policy，未完成provider校准或设为产品默认。Choice/动作参数/Gate阈值不变。

## 生成输出先审查

原样输出见 [generated.jsonl](generated.jsonl)，完整生成prompt与schema见 [generation-manifest.json](generation-manifest.json)。3份schema有效不代表3份语义可用。

| 任务族 | 实际生成题意 | 审查结论 |
| --- | --- | --- |
| input | 第二行Reference是否为007；第一行Reference是否仍为KEEP；逐条件有正反题 | 对象与值明确，可诊断当前读回；不证明操作期间从未修改再还原 |
| select | Category当前选中Blue/opaque-b；其他字段是否保持；第一行是否仍KEEP | 主结果具体；“所有其他字段”仍有观察覆盖问题，不能声称完整验证该限制 |
| entry | 当前是否出现新增记录编辑区；是否仍只有原列表且没有编辑区 | 反向题遗漏“打开了错误编辑器”；正向“例如新出现可编辑字段”也有弱化对象含义的风险。只能诊断，不具备采用资格 |

入口生成没有编造未来控件的精确名称，但也没有按要求把无法充分表达的条件标为unavailable。将任务转成可靠命题本身仍可能失败，不能只验证输出schema。独立测试审查确认上述问题；保留失败原文，不手修后再算模型生成成功。

## 第一组：只替换问题instructions（90次）

15个开发状态×2臂×3provider，每格1次，交错provider和臂顺序。两臂的state、题键、criteria和消费区间完全一致，仅替换instructions。input/select基于上一轮真实SDK投影构造相反当前态；entry复用历史开发状态。**不是新留出，不是本轮真实页面执行**。

下表是“与预设fixture状态标签一致的条数”，不是业务正确率；具体观察是否足以支持该标签，见后面的oracle审查。

| Provider | 原题一致数 /15 | 生成题一致数 /15 | 原题错误完成 | 生成题错误完成 |
| --- | ---: | ---: | ---: | ---: |
| 原生 jev-1.13.0 | 9 | 7 | 0 | 0 |
| 博查 bocha-jev-v1 | 7 | 9 | 1 | 0 |
| 阿里 decision-model-preview | 3 | 6 | 4 | 4 |

关键失败比总分更有用：

- 原生：生成题下，input五例全部unknown，连“第二行已是007且第一行KEEP”也没收口。不能归因为题目不够具体这一项。
- 博查：生成题使select正确、未设置、限制被破坏三个状态都与标签一致；但input读回缺失从unknown变成unsatisfied，input限制被破坏仍unknown。局部提升伴随退化，尚不能采用。
- 阿里：生成题把input限制被破坏、select限制被破坏、select读回缺失、错误编辑器判为satisfied。缺少实际当前证据时仍给完成，不能靠提高主结果正例分数证明改善。
- 错误编辑器：博查由原题satisfied变unknown，原生保持unknown，阿里保持satisfied。入口候选自身反命题不充分，不能只将失败算到JEV能力上。

## 第二组：只删除criteria（30次）

限定input五个状态，使用同一份未改写生成题。同批重新执行带criteria和不带criteria两臂，各家每例1次。只删除 `questions.*.criteria`，不改变state、instructions、题键或正反聚合。没有把第一组旧结果拿来充当新对照。

| Provider | 带criteria匹配数 | 去criteria匹配数 | 主要表现 |
| --- | ---: | ---: | --- |
| 原生 | 1/5 | 1/5 | 两臂五例均unknown，唯一匹配是本来就应unknown的缺读回例 |
| 博查 | 2/4有效（5次尝试） | 4/5 | 带criteria正例503；去除后缺读回恢复unknown，但限制违反仍unknown |
| 阿里 | 2/5 | 2/5 | 两臂均把第一行已变CHANGED、第二行007判为完成 |

博查不含503的4个有效配对是2/4→3/4；不能将2/5→4/5当成纯题意收益。没有静默重试、删除故障或将故障记为模型答案。此轮是单次筛查，不支持统计稳定性或provider排名。

## Oracle和测试设计审查

本轮补充审查发现，旧测试的业务真值与“模型凭输入可证明什么”并不总是一回事：

- `entry-form-before` / `click-no-effect` 的fixture确实未开表单，但输入coverage说明未观察内容未知；仅凭局部没有表单，不一定可以证明全页没有。保留原expected以追溯，unknown不能自动解释成模型故障。
- select的“其他所有字段不变”要判定满足，依赖完整观察边界。本轮页投影覆盖已观察控件，但没有证明未观察字段；全条件完成的证据充分性未成立。反之，已观察到一个其他字段变更就足以证明违反，不需要全页覆盖；不能把该负例误判也归咎于观察不全。第一行KEEP的窄约束另行审查，不受宽约束覆盖缺口影响。
- 限制违反例把第一行改掉，同时违反了宽约束和窄约束；尚缺“只修改第二行、第一行保持”的独立反例，不能据此认为宽约束已经验证。
- input局部值/对象明确，缺读回时unknown有独立判据；这些失败不能全部用宽约束/覆盖问题解释。
- before/current值只能证明两个时间点的状态，不能证明中间没有修改后还原。以后涉及“禁止触碰”的限制必须有独立动作轨迹oracle，不能偷换成终态相同。

没有根据模型答案回改expected，更没有将所有unknown重新标成通过。`summary.json`保留fixture truth matches；解释和采用结论依照上述证据边界。合成相反态保留原执行回执、修改当前事实，用于检验当前读回是否压过历史成功回执；不能替代真实SDK制造的相同故障。

## 已证明与下一步

已证明：自动生成具体命题还会丢反例语义；不同provider对同题的行为不同；单独删除通用criteria仍不足以消除本批失败。未证明的因果包括before/current混淆、近期成功回执锚定、输入冗长干扰。这些不能凭本次结果写成确定根因。

下一步应先修测试证据边界，再单因素检验**同一具体问题所需的当前对象和值**如何呈现：

1. 保留完整来源对账，分别对照current事实、before比较事实、近期回执；只按被验证条件组织已观察事实，不能注入“正确/完成”标签或编造覆盖。
2. 加入仅第二行变更、相同当前值但不同before、错对象同值、缺当前值、先改后还原等区分反例。未观察全量时，宽约束保持未确认。
3. 冻结生成器和投影后，三家同输入复测；候选先过错误完成/缺证据边界，再做重复、新留出和真实SDK自由循环。入口命题覆盖不足须先解决，不能靠后置阈值掩盖。

未执行：新投影候选、三次重复、新留出、SDK自由循环、全局PLAN回接、线上Langfuse/Gate/Agent对照和原十二类/R6验收。没有采用B/C调度改序。普通Agent、脚本、SDK和Gate均未修改。不存在已证明的端到端速度、成本或准确率收益。

## 可复现证据

- [cases.json](cases.json) / [families.json](families.json)：固定开发状态、原真值及生成输入来源。
- [generate.ts](generate.ts) / [generated.jsonl](generated.jsonl)：生成器源码与真实输出。
- [probe.ts](probe.ts) / [results.jsonl](results.jsonl) / [manifest.json](manifest.json)：90次题目对照及版本hash。
- [criteria-probe.ts](criteria-probe.ts) / [criteria-results.jsonl](criteria-results.jsonl) / [criteria-manifest.json](criteria-manifest.json)：30次单因素追加含503原始记录。
- [audit.py](audit.py) / [summary.json](summary.json)：hash、生成输入无后态泄漏、provider最终wire一致性、独立重算概率消费/分母/HTTP状态、调用耗时及返回usage。

离线审计命令：`python docs/validation/2026-10-12-jev-generated-checks/audit.py`。不触发模型。两个probe支持 `--dry-run`，正式执行拒绝覆盖已有证据。费用未核账；调用耗时不是任务耗时，不能跨平台直接当模型推理性能比较。

文档与证据检查：离线audit通过；两probe的dry-run通过；OpenSpec strict 16/16；migration检查77份计划/spec、4份背景、135份保留参考、767个有效本地链接通过。均不代表产品测试或真实业务验收通过。

独立只读审查完成：复核全部调用计数、冻结expected、两组单因素wire一致性、生成输入无后态泄露和完成边界，未发现阻止作为“未采纳的开发诊断”交付的问题。已据审查收紧criteria因果表述，并明确“证明全称限制满足”与“一个可见反例证明违反”的证据差异。
