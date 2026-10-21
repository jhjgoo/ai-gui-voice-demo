# Score/Noul 消费及操作后结果验证

2026-10-10，承接参数2.7/4.1、对象4.1/4.2的局部实施。**未切实时入口、未重启、未完成完整自然语言链或R6。**

## 本轮实现与价值

| 实现 | 消除的用户问题 | 证据 |
| --- | --- | --- |
| Score 与 Noul 分开消费，controller 可注入Score evaluator及显式结果policy | 排名最高不能直接当可执行；Noul也不借用Choice confidence | 同分/全不适用不产生action；非法响应、缺答、错model拒绝；晚回包失效 |
| Noul分别判断已满足证据与未满足证据 | 缺证据或互相矛盾时保持unknown，不冒充已完成/确定失败 | 全部概率组合及真实无读回/仅回执反例 |
| 验证阶段保留所有已观察节点和值 | 跨对象限制不能因裁掉第一行值而失效 | fresh审查发现第一行KEEP/BROKEN生成相同wire，红→绿修复 |
| SDK稳定实例续接观察锚点 | 句柄轮换不能丢掉仍是同一控件的位置线索 | 同document/唯一instance匹配；同名重建不继承，红→绿 |
| 原生select唯一value→text投影为selectedOption | JEV不必猜opaque value是否就是用户指定选项 | 原生正例与combobox查询反例；真实SDK概率及结果对照 |
| 操作后提供实际页面文本及近期动作事实 | 仅有工具成功码不能判断是否该继续执行或验结果 | 扩展真实SDK测试暴露重复选择操作，保留全部失败 |

PLAN模型输出不增加字段；anchorInstanceId是宿主从SDK取的定位线索，不是完成证据/业务对象身份，不进入wire。普通Agent ReAct、SDK、Gate未修改。

## 原语校准

[数据集](../../../testing/requirements/2026-09-21-jev-mode/2026-10-10-local-primitives.json)预先固定8个开发Noul、8个留出Noul及各4个Score场景，每项3次。原语孤立输入不等于自然PLAN或页面完整任务。重复结果大多相同，不声称是统计独立样本。

Noul依据[官方文档](https://docs.typesafe.ai/primitives/noul)核对为yes的概率；问题ID不提供模型语义，具体问题及true/false边界必须写入instructions/criteria。Score依据[官方文档](https://docs.typesafe.ai/primitives/score)保留分布和期望等级，不解释成可执行概率。官方只支持设计假设，Bocha以实际响应为准。

初始0.95/0.05是冻结待测候选，非已批准生产阈值。开发v1/v2均9/36，v3/v4为12/36（含Score）。v1使用笼统的正反命题，出现同时高概率；v4把具体任务和明确真假条件写入题目，否定题改问尚需改变的可观察状态。

开发v4 Noul的预设网格：positiveMin∈{0.8,0.85,0.9,0.95}、negativeMax∈{0.05,0.1,0.15,0.2}。从开发数据选择全部标签正确的最严格组合得到0.8/0.2，Noul为24/24。见 [网格及选择依据](dev-calibration.json)。这与Choice数值相同，但来自独立原语数据；Choice采纳合同未动。该candidate在留出执行前冻结，未根据留出重调。

[留出原始结果](heldout-v4.jsonl)：30/36，其中Noul21/24、Score9/12；没有假完成，但“跨对象保留条件被破坏”3次仍判unknown。Score的全不适用期望等级上界候选有失败；开发中的多合法、归属未知也不支持当前绝对等级界限，故Score只作分布信息，不启用最高分或分数阈值自动执行。**policy仍未成为默认配置，2.7不能整体关闭。**

## 浏览器扩展验证

沿上轮 `tests/e2e/jev-local-dispatch.spec.ts`，在独立DOM值与事件次数校验后，新增“同一任务依据新观察再路由→Noul确认”的第二轮断言。使用真实SDK、真实Bocha、冻结PLAN；第二次模型若又提议动作，测试不执行它，保留为失败。此前9/9仅能证明第一次动作正确，不能据此外推自治循环。

- v3：0/9；action-context：0/9；result-route：0/9；anchor：0/9。各轮第一次实际操作均通过DOM oracle，卡点在之后再次操作/低置信/结果unknown。
- 补原生selectedOption并使用开发冻结policy：6/9。输入和select各3/3完成结果确认；打开编辑区仍3/3想再次点击。
- before-readback继续用实际操作前content作对照，仍6/9，入口3/3继续提议重复点击；最终结果与全量调用统计见 [browser-summary](browser-summary.json)。该字段由测试宿主从真实SDK原观察传入，不能伪造完成标志；实时循环尚待接线。

多个改动组合的整链结果不能只归因一条prompt。可单独对账的证据是：丢锚点/跨对象值的互换反例，select的raw Noul概率变化，以及每次实际wire。仍无整任务速度/成本收益结论，新增调用全部计入；费用未知，token/耗时见[完整调用账本](provider-accounting.json)。

## 版本、检查与下一出口

本轮首次代码快照 `before.tar.gz` / `before.json`；各prompt版本、原始请求响应、stdout/stderr、冻结policy和最终源码快照保留。所有profile是显式实验参数，没有修改.env、默认provider或服务。

单元/契约1233通过、5跳过，build通过；具体见unit-delivery/build-delivery日志。控制模型SDK3/3只证明接线；真实模型各轮成功/失败分母如上。OpenSpec严格校验16/16及migration来源/链接校验通过（openspec.log、migration.log），仅证明文档结构/来源，不证明产品行为。最终[源码边界核对](boundary-check.json)确认本轮普通Agent入口、SDK、Gate相对before快照未变。

下一步须继续解决：动态入口结果归属/路由仍重复提议，跨对象限制的结果题，Score分布如何有效参与下一步路由；随后才接入批内循环、批后PLAN复核、未知回执对账和Langfuse实际回读。三个change checkbox维持既有值，不归档不宣称全量完成。
