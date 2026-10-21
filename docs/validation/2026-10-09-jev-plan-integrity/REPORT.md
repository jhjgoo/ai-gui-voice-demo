# PLAN 完整性与补值续行：博查调试记录

2026-10-09，继续 `jev-recovery-acceptance` 2.2、2.1/1.2及参数包2.6/2.7。博查仅通过测试进程 `JEV_MODEL=bocha-jev-v1` 使用；普通Agent、Gate、SDK、数值采纳阈值和服务默认provider未改，未统一重启/部署。没有本轮远端Langfuse回读。

## 已落地的最小改动

1. 专用PLAN共用提示词区分新对象的实际内容、已有对象定位文字和未知属性；数值与单位按语义字段备值，避免逐词拆值；纯结构任务允许零值/零gap。patch明确“暂时不知道/稍后再填”不是撤销需求，不应关闭未解决缺口。initial/patch/repair继续使用现有工具/schema，不加在线审核模型或业务默认值。
2. `nextMaterial.observeUnavailable`原先直接返回观察/停滞，只有page_evidence且还有ready goal时才暂缓。现在若另有真实可回答的user_fact缺口，暂缓当前不可推进目标，到已有ask_user路径；共享缺口查询，保留原完成态和拒选条件。空候选、A拒选、B拒选三项先红后绿；已解决缺口不再提问。
3. benchmark不再把Typesafe单价套给博查；博查价格未核实时为unknown，复用既有费用未知传播。补一项实际pricing入口回归；首次构建暴露JEV价格类型未允许undefined和测试UsageCall字段误用，已修正，红日志保留。

本轮前后产品差异见[implementation.patch](implementation.patch)，包括PLAN和controller；benchmark价格改动另见源码和[文件hash](summary.json)。大量历史dirty变更保留，不把整个git diff当本轮工作。Agent和TaskMaterial前后hash相同。

## PLAN 比较：不能用结构通过代替语义正确

复用生产工具schema和既有runner，同一配置交错请求，主模型配置deepseek-v4-flash、thinking关闭；实际response metadata保留。以下为预先声明的显式检查，不是完整语义通过率。

| 比较 | 基线显式检查 | 候选显式检查 | 决定 |
| --- | --- | --- | --- |
| 第一候选，13例×3 | 34/39 | 33/39 | 拒用：纯创建反而虚构gap |
| 第二候选，同组 | 36/39 | 37/39 | 进入浏览器；出现把单位拆字段并反复写金额，未作为最终版本 |
| 第二候选新留出8例×3 | 22/24 | 23/24 | 有1次把暂未知金额gap错误关闭，保留失败 |
| 第三候选，增加单位反例 | 33/39 | 37/39 | 局部开发候选；仍有EMPTY_FIELD_STATE、UNREFERENCED_VALUE各一次 |
| patch单因素，4例×3 | 11/12 | 12/12 | 采用明确缺口解决条件的文字；小样本不证明所有patch语义 |
| 最终候选，已见8例回归 | 19/24 | 23/24 | 仍一次将已有对象名称准备为编辑值；不能视为新盲测或全面修复 |

共354次离线PLAN调用，全部保留。source标签不符合精确合同仍算失败，不因数值恰好正确删失败。两份早期语义检查未覆盖“多余单位字段”，浏览器暴露后补入后续检查；早期分数不回写伪装为同一oracle。

可复用资产：[主评测及全部候选](../../../testing/requirements/2026-09-21-jev-mode/2026-10-09-jev-plan-integrity-eval.json)、[patch对照](../../../testing/requirements/2026-09-21-jev-mode/2026-10-09-jev-integrity-patch-dataset.json)、[已见留出回归](../../../testing/requirements/2026-09-21-jev-mode/2026-10-09-jev-integrity-final-regression.json)。数据中的期望只进离线检查，不发送给模型；所有这些样本现在均已见。

## 真实浏览器：仍未达到完整验收

真实PLAN+博查+SDK、隔离Chrome及合成页面，共33轮，全部尝试保留。各版本分开，不能合并挑成功。

| 版本/场景 | 完整成功 | 失败事实 |
| --- | --- | --- |
| 第二候选双对象 | 2/3 | 一次PLAN额外生成单位值，两个意图交替写同一金额框，触及步数上限 |
| 第三候选双对象 | 1/3 | 修复稿混入过程性约束；另有低置信，材料完整也不保证执行成功 |
| 最终PLAN、控制流修复前：双对象 | 2/3 | 一次仍漏名称，形成空名称记录后绑定停滞 |
| 同版本：正常创建一次 | 3/3 | 名称等假想缺口本组未出现 |
| 同版本：真实补值 | 1/3 | 两次NO_CANDIDATE，未到用户回答 |
| 同版本：丢回执创建 | 0/3 | 三次实际计数均1，无重复创建，但均RESULT_UNKNOWN等待 |
| 最终控制流修复后：真实补值 | 2/3 | 3/3实际提问、回答并续行；一次后续LOW_CONFIDENCE未完成 |

控制流修复前12轮为6/12完整；其后只重跑受影响补值3次，**不拼成最终版本9类/12类通过率**。丢回执正确不重发只证明部分恢复行为，仍未证明能自动完成。普通Agent对照、十二类矩阵、业务R6仍开放。

本轮保留的后续根因线索：
- PLAN仍可能只把名称放在outcome/hints。提示词有所调整，但并未彻底根治漏值。
- 中间版本曾将不同意图绑定到同一输入框后交替改写；仅避免单位误备值不能证明绑定冲突这一普遍机制已解决。
- 完成题的实际wire可能只有字段/按钮，遗漏当前约束所需的其他字段或可见结果；丢回执且无明确对象读回时无法确认。需补证据来源/投影/消费者的独立对照，不能凭点击成功判完成。

## Dispatch 四组对照：不采用新问法

冻结真实字段/保存请求，并加入“只查看”和“实际写入值错误”反例；4组×4请求×3次，共48次博查调用。每组保持候选和采纳阈值不变，比较旧视图、当前意图展开视图、只改问法、组合。负例是明确标注的反事实输入，不冒充实际生产任务。

| 组 | 所有答案均高置信符合预期 | 正例至少一项可采用 | 反例误采纳 |
| --- | --- | --- | --- |
| 旧视图+旧问法 | 6/12 | 6/6 | 0/6 |
| 当前视图+旧问法 | 6/12 | 6/6 | 0/6 |
| 旧视图+新问法 | 9/12 | 6/6 | 0/6 |
| 当前视图+新问法 | 6/12 | 6/6 | 0/6 |

“所有答案正确”不能替代消费者行为：多个合法动作只需至少一个可推进。本组四臂在这一指标上相同，不能据9/12声称业务提升。当前视图在错误值反例上仍可能倾向yes但未越过原阈值；低置信拒采纳不算高置信正确拒绝。相同请求重复得到相同概率，不把重复次数当独立泛化证据。本轮**不合入新问法**，2.6/2.7保持未验收。

## 验证与任务状态

- 最终1098单元/契约通过、5跳过；40浏览器回归通过；build及2项产物检查通过。构建有既有chunk大小提示。
- 红绿证据：`pricing-red/green/final.log`、`gap-red/green.log`；最终`full-unit-final.log`、`build-closure.log`、`browser-closure.log`。
- 本轮自行复核，不声称独立代理审查。新增缺口路由复用既有ask_user/patch，不绕过SDK读回或强制接受模型答案；已有page_evidence、多目标、低置信分支由回归保护。
- 参数包7/11、恢复包0/10、对象包5/8保持。工程子项与局部模型证据不关闭整体任务，不归档/推广。

[汇总和逐次oracle](summary.json)，[原始模型/浏览器/测试日志](raw-evidence.tar.gz)。解压保留`.logs/jev-plan-integrity-20261009/`；旧失败未覆盖，无key/.env。复现需使用新输出路径，例如：

```sh
node --env-file-if-exists=.env --import tsx scripts/evaluate-jev-plan.ts --dataset testing/requirements/2026-09-21-jev-mode/2026-10-09-jev-plan-integrity-eval.json --candidate-key final --live --repeats 3 --out <new-plan.jsonl>
JEV_MODEL=bocha-jev-v1 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case debug-missing-value-supplement --repeats 3 --dispatch-shape A --out <new-browser.json>
```
