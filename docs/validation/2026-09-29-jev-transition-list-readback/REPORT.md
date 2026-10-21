# JEV 菜单推进与列表结果读回

2026-09-29；参数2.4、对象3.2；TCON-JEV-02/03/06/09/10/12。本轮局部工程与模型验证通过，不代表十二类矩阵或真实业务验收。

## 根因、实现与业务价值

1. 动态菜单：请求只有入口的expanded状态及当前候选，没有表达哪些候选在前一步后新出现。复用goalDispatches保留动作前instanceId集合，下一次有效观察只投影当前候选及祖先中的新增节点名称/role。仅成功且effect=satisfied、同document、新revision、当前valueRevision有效时提供；没有稳定身份、失败、未知结果和patch失效不提供。它是观察时序事实，不声称弹层归属或赋予动作权限，不改变候选、题型、阈值与拒选。
2. 保存后不结束：菜单实际保存6/6，但4次完成题的readback为空。SDK只在content中出现结果值，静态list/listitem和列表标签未进入结构化观察。DomObservation仅扩充observe的结构准入（ARIA list/listitem、原生ul/ol/li），保留名称、父关系、可见/surface规则和动作证据；controller原有对象读回投影直接复用这些事实。SDK不判断任务完成，没有业务词分支。
3. 测试逃逸：旧菜单fixture检查只断言content含值和dialog消失，没有断言结构化结果与owner到达完成题。本轮补真实SDK父关系、两对象同值、隐藏/inert/runtime排除，以及已有可点击listitem的名称和执行回归。

先更新design/tasks，再实施。生产差分仅controller和DomObservation，见[差分](turn.diff)、[隔离检查](isolation-check.json)及[源码身份](source-manifest.json)。专用PLAN、普通Agent ReAct及其提示词、Gate、采纳条件不变；普通Agent共用SDK，因此纳入浏览器回归。

## 独立对照与实际任务

Typesafe jev-1.13.0；真实完整任务使用runner默认DeepSeek v4 flash、不启用thinking、Gate Off、Dispatch A、headless Chrome。模型/配置/所有请求响应及版本以各原始JSON和models.jsonl为准；未手工注入完美PLAN。

| 检查 | 原输入/前版 | 候选/最终版 | 结论边界 |
| --- | --- | --- | --- |
| 菜单时序证据：8输入×2臂×3，共48调用 | 正确支持9/24 | 24/24 | 6份实际菜单请求；2个无关动作反事实两臂各6/6拒绝，无错误采纳 |
| 完成列表证据：6输入×2臂×3，共36调用 | 正确支持6/18 | 18/18 | 4份实际失败完成请求0/12→12/12；2种合成反例两臂各6/6拒绝，无假完成 |
| 仅时序证据，真实菜单两变体各3次 | 前轮最终1/6 | 实际保存6/6，完整2/6 | 前后顺序小样本，完成仍失败，不能宣布修复 |
| 首版列表实现，真实菜单6次 | — | 5/6完整 | 实现有名称清空缺陷；该批不作为采用证明 |
| 修正后真实菜单，两变体各3次 | — | **6/6完整** | 每次1 PLAN、0 recover、0 verify、0 fallback；4次实际页面动作 |
| 最终版真实双对象创建3次 | — | **3/3完整** | 每次1 PLAN、0 recover、0 verify、0 fallback；8次实际页面动作，独立保存oracle正确 |

固定输入对照交错两臂顺序，只改变声明字段；原始问题/目标/值保持不变。列表对照的新增readback来自相同fixture最终真实SDK投影；草稿/错误Workspace反例明确标为synthetic-negative，不冒充用户trace或盲测。预期来自页面持久化结果与对象范围，模型自己的completed不作为oracle。对应原始文件在`raw/jev-transition-evidence-20260929/ablate*`、`raw/jev-list-readback-20260929/readback-*`，汇总见[results-summary](results-summary.json)。旧失败、首版失败和最终成功全部保留。

固定证据改善与当前小样本完整任务支持局部采用；没有证明全局成功率、耗时或每正确任务成本收益。六次菜单最终只有两次PLAN带约束从而命中独立完成题，两次均获得结构化列表/owner并采纳；固定输入12次正例补足相同失败材料的对照。主模型仍负责PLAN；纯确定性填值不记为JEV推理调用。

## 回归、审查及失败处理

- 动作时序：unit红例1失败/7通过，修复后controller+agent308通过；真实SDK旧2失败、新整个观察文件29通过。首次测试自身undefined断言错误修正记录保留，未算产品失败。
- 列表：原实现5个浏览器红例；首次扩充共用structuralRoles导致nameText清空listitem自身名称，3失败/108通过。独立审查也指出它会影响原有可点击listitem。修复限定为observe收集准入，恢复原structuralRoles和名称行为；首次源码保存在`raw/jev-list-readback-20260929/first-candidate/`。
- 最终`npm test`：1055通过、5跳过；`npm run build`通过（保留既有bundle大小警告）。Playwright `jev-observation`、`page-runtime`、`jev-mode`、`agent-decision-stability`：**115通过**，包含新测试和普通Agent共享SDK回归。日志在本报告raw对应目录。
- 独立审查：时序差分无可证实新阻断，另跑context/controller275通过；SDK名称问题修正后复核无剩余可证实阻断。未由审查者重复收费模型调用。

主要完整任务命令：

```sh
JEV_MODEL=jev-1.13.0 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case menu-to-dialog --repeats 3 --dispatch-shape A --out <新的结果路径>
JEV_MODEL=jev-1.13.0 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case two-object-create --repeats 3 --dispatch-shape A --out <新的结果路径>
```

OpenSpec严格结构校验16/16、迁移校验通过；这些只验证文档与来源，不代表产品行为。

固定对照脚本与输入保留原`.logs/jev-*/`相对路径，可由raw副本恢复到该路径并使用新的输出目录后运行。不要覆盖原始结果。日志不含密钥。

## 任务出口与剩余项

参数2.4局部出口可关闭：失败输入冻结与单因素对照、动态入口与无关动作拒选、真实两种菜单各3次、双对象邻例3次、现有只填/保存与分页/迟到答案消费者回归、可关联的模型I/O/采纳/SDK结果均有证据。此前多form入口修复沿[上一报告](../2026-09-29-jev-multiform-plan-contract/REPORT.md)保留。其成功不替代3.1/3.2矩阵和推广出口。

参数7/9；对象5/8；恢复0/10。对象3.2的菜单读回子问题闭合，多对象修改/补值/重建完整覆盖仍开放。PLAN整体语义与新留出、十二类Agent/旧JEV/新JEV比较、Gate On、Bocha、完整远端观测及真实Maycur验收仍未完成。没有重启常驻服务、提交或部署；隔离测试启动的服务不代表用户验收环境已更新。
