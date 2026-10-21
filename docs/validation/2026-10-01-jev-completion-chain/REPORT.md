# JEV 完成链路修复与验证（2026-10-01）

本轮已落地局部修复，**没有完成 JEV 参数优化的整体验收**。最终源码真实模型 debug 矩阵 **23/45** 完整通过；中间版本另批为29/45，历史上一批20/45。三批均保留，不选最好一批作为当前结果，不据此宣称稳定提速或正确率提升。参数7/9、对象5/8、恢复0/10保持，3.1/3.2继续开放。

## 变化、业务价值及边界

| 修改 | 根因/用户价值 | 验证 |
|---|---|---|
| 完成题未知后继续独立动作判断 | 原catch直接continue跳过当前目标动作；目标尚未确认完成不应等同于无合法下一步 | 完成未知+动作支持/拒绝/未知，及251候选后页可达；未知不记作完成 |
| 完成未知按实际请求证据去重 | 初版局部set跨next失效，无新证据仍重新付费；原全goal低置信集合又会阻断动作 | 复用blockedEvidence，按document+请求指纹缓存；页面编号空转不重问、title等证据变化/明确retry可重问、独立动作继续 |
| 完成题提供当前goal最近已验证动作的简短事实 | 保存后静态页面只显示字段，缺少形成该结果的近因证据 | 仅同文档更新观察+成功回执+effect读回；值引用时要求当前revision。无回执、旧文档、patch、旧值不提供。只发送动作类型/标签/结果/effect，不发句柄和完整历史 |
| PLAN评测保存response_metadata | 过去只记录请求模型，不能核对网关返回身份 | 本轮请求deepseek-v4-flash，实际返回model_name为deepseek-flash；原始元数据保留 |

只修改controller、既有controller测试和评测runner的一处元数据记录。本轮未改SDK、普通Agent提示词/模式、Gate、默认模型、材料schema或采纳阈值。完成、适用性、排序仍分开请求，最终真实矩阵混合完成/动作题0次。recentAction是证据，不能以点击成功替代实际对象结果。

## 单因素实验与采用决定

- 完成输入：4份历史真实请求+2份受控错误目标值负例，双臂各3次。原输入12/18、增加最近已验证动作16/18达到原采纳合同；错误值负例两臂误判yes均0。负例同时修改目标及备值，避免自相矛盾题目。采用为开发候选，不外推总体效果。
- PLAN短结果合同：9例×3次×2臂，结构均27/27，既有checker无失败23/27→25/27。候选仍两次为纯动作虚构gap，缺独立留出和完整语义验收，**不采用**；生产jev-plan-prompts.ts未改变。历史错误输出先经checker红测，不能把schema合法当需求正确。
- 真实双对象小样本：只修控制流1/3；补证据后另批3/3。最终完整矩阵中又降为2/3，说明前一小样本不能证明稳定。

研究依据沿用[验证驱动研究](../../research/2026-09-30-jev-validation-driven-optimization.md)和[一手源码记录](../../research/2026-09-30-jev-decision-patterns-primary-sources.md)：借鉴最近变化作为事实、当前结果独立读回、按实际应用状态评测，不照搬其他项目的阈值或候选截断。外部经验只形成假设，采用决定以上述本地对照为准。

## 最终版本真实模型矩阵

自然语言→真实PLAN→Typesafe JEV→真实Chrome/SDK→独立DOM/应用状态及正常ready_for_submit出口。合成页面，**不是Maycur UAT**。配置flash、thinking off、jev-1.13.0、A、Gate Off；seed与前批一致，15个debug变体各3次。最终完整通过23/45；另有1次丢回执后重复创建两条、却宣告ready_for_submit，属于明确错误完成，必须优先修复。缺少三臂随机交错、新留出、十二类差集和真实业务R6，费用未知，不报告降本。

| 场景 | 最终完整通过 |
|---|---:|
| five-field-owned-combobox | 3/3 |
| five-field-owned-combobox@labels-reordered | 3/3 |
| two-object-create | 2/3 |
| dependent-cascade | 3/3 |
| async-search | 3/3 |
| async-search@delayed-results | 0/3 |
| menu-to-dialog | 1/3 |
| menu-to-dialog@non-button-menu-item | 3/3 |
| mid-run-modification | 0/3 |
| mid-run-modification@objects-reordered | 0/3 |
| unknown-dispatch-result | 0/3 |
| unknown-dispatch-result@lost-result | 0/3 |
| large-candidate-set | 3/3 |
| authorization-boundary | 0/3 |
| debug-missing-value-supplement | 2/3 |

失败不能只归为“低置信度”：

1. 延迟搜索3次：input和click均可选，排序高置信选click，随后POSTCONDITION_NOT_OBSERVED。第一例input适用概率.80、click .99、排序click .99；这是动作/效果语义问题，不是调低阈值能解决。需要固定该请求及必须click展开的相反邻例，检验候选效果与排序输入。
2. 双对象1次、菜单2次：保存候选适用性未过原门槛（首例保存约.71/.72，菜单例.79）。完成证据增加不解决尚未保存阶段；目标对象/局部推进证据仍需拆分验证。
3. 缺值回答1次：最终字段正确但协作未结束。PLAN initial曾引用不存在goal而触发repair；材料还含“稍后补充/本次不填写”等过程限制，patch后是否正确退役须独立审查。不得按业务关键词直接删除约束。
4. 中途修改6次：runner仍把主动修改伪装成task-amendment问题回答，不能计为合法修改已触发。需要正式输入协议与fixture对齐，不删除真实questionId校验。
5. 一次创建/丢回执共6次：5次PLAN虚构缺口，未到发送；丢回执变体第3次实际触发，首次SDK执行后回执被丢弃，重新观察到计数1，Dispatch又发出第二个点击，计数2却完成。运行日志证明是两次独立page.execute.request，不是SDK单次内部重试。PLAN还把“创建一次记录”弱化为“启动创建流程”；控制器将通用surface_changed判为已发生变化，但没有建立业务终点，仍可重发同一动作。执行观测又把uncertain的sent=0写作not_sent，混淆未确认与未发送。冻结真实PLAN、两次SDK观察和provider回答回放，本轮修改前与修改后均会再次派发（lost-result-replay，预期失败退出码1）；证明这是已存在但此前fixture常未触发的缺陷，本轮并未修复。这是恢复2.1/观测2.3的P1反例，不能靠降低阈值或业务词重复黑名单修复。
6. Gate Off授权fixture3次：仍在Dispatch适用性阶段卡住，不能当Gate验证。

以上失败保留在45次总分母。`summary.json`逐run保留sessionId、页面oracle是否通过和停止消息，完整事件及请求在原始归档。不能将23/45解释为completion修复单因素效果：PLAN输出随机、配置/页面时序波动、两批顺序执行；本轮工程测试与部分浏览器实跑并发，耗时不作性能结论。

## 工程与观测证据

- 最终 `npm test`：1081通过，5跳过；`npm run build`通过。
- 最终相关Playwright：40通过。它们验证机制/协议，不是真实模型准确率。
- 独立审查P2“同证据重问”已最小复现并红绿修复；补足旧valueRevision负例。controller最终280项通过。初版测试fixture/断言修正、所有红测均保留。
- Langfuse v2回读四条最终版本trace，27/27唯一generation的ID/input/output/start/end匹配；覆盖3个携带recentAction的独立完成请求。远端原始I/O保留。矩阵23个独立完成请求均携带recentAction；此计数不代表23次完成肯定或正确。
- 审查后的去重与分页修复已在最终45次版本中运行；中间29/45版本也冻结保留。85份运行相关源码快照hash与两批benchmark的sourceManifestHash分别精确匹配，避免用当前源码冒充早期运行版本。

## 复现与证据位置

HEAD `45e81e49f541c5ede9d9dece43adc36d1bb48516`，工作区含历史未提交修改；本轮未提交、部署或统一重启服务。

- [实现差异](implementation.patch)、[最终源文件hash](source-hashes.json)、[汇总](summary.json)、[审查](review.md)。
- `raw-evidence.tar.gz`保存完整`.logs/jev-contract-20261001/`内容：实验脚本/数据集/原始请求输出/失败/日志、before快照、两批模型矩阵、Langfuse回读、85份runtime-source及校验manifest。不含.env或API key。压缩包按原路径展开即可复现临时脚本相对导入。
- 中间控制流+证据版本快照`controller-matrix-runtime.ts`由本轮编辑前后差异重构，**重构hash与当时矩阵身份完全一致**；不是伪称当时额外保存了快照。

```sh
node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case all --cohort debug --repeats 3 --seed staged-contract-matrix-20260930 --langfuse --out .logs/jev-contract-20261001/matrix-final.json
```

再次运行需换输出路径以保留本轮证据。下一步依原恢复2.1/2.3，优先冻结丢回执重复发送/错误完成及unknown→not_sent观测误标，核对语义效果确认与同一未决命令的重发；区分合法后续动作与副作用未决重试。再沿参数3.1和恢复2.2冻结延迟搜索排序、保存弃权和补值后旧限制三类输入做相反邻例对照；随后修真实主动修改入口与故障触发，再补正式矩阵。尚未有证据支持降低门槛、换默认模型或整体推广。
