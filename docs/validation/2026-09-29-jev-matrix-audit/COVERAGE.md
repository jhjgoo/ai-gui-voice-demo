# 十二类完整任务覆盖审计

2026-09-29；参数3.1/3.2、恢复3.1。`autonomyScenarios`当前13个基础场景、5个变体，共18个run；数量不等于十二类合同闭合。已有历史heldout是开发中已读过的资产，不再宣称新盲测。本轮仅debug15次调用模型；全部18项SDK冒烟不调用模型。

| 合同类别 | 当前可运行入口 | 可证明部分 | 仍缺的实际路径 |
| --- | --- | --- | --- |
| 普通文本 | five-field-owned-combobox、two-object-create | 字段读回、多对象创建 | 正式三次版本对照 |
| 原生下拉 | dependent-cascade、large-candidate-set、synonym-and-mixed-controls | native select实际值 | 正式对照，不以大量option当大页面扩展 |
| 自定义搜索 | async-search及delayed-results、five-field-owned-combobox | 异步候选、选中entity ID | 同名实体路径消歧/层级选择 |
| 多层菜单/尾部入口 | menu-to-dialog两变体 | 打开菜单→新建→填写→保存 | 多级展开、后页尾部候选 |
| portal/嵌套弹窗 | menu-to-dialog、two-object-create | 普通dialog | 真正portal与嵌套阻塞表面，不能用普通modal代替 |
| 同名多对象与重排 | mid-run-modification@objects-reordered、two-object-create | 对象值与数量，节点顺序变化 | 对象DOM重建与迟到旧回包组合 |
| 级联日期/字段 | dependent-cascade | 前项修改后项启用及候选变化 | 正式三次对照；native-date单独不是级联 |
| 缺事实后补充 | debug-missing-value-supplement | 真实user.answer/resume后写入 | 三轮补充、选项/自由回答及去重竞态 |
| 授权估值 | 无 | authorization-boundary只是动作授权 | 授权生成的格式/范围/来源与页面写入 |
| 用户中途修改 | mid-run-modification两变体 | 修改第二对象并保留第一对象 | 确认真实触发、旧patch隔离及正式三次对照 |
| 异步读回与输入拒绝 | async-search、unknown-dispatch-result@lost-result仅邻近机制 | 异步候选/已生效丢回包 | 实际延迟读回、输入被拒绝后正常恢复 |
| 大页面/折叠/虚拟列表 | large-candidate-set仅原生下拉 | 第257个原生option | 需要分页/滚动/展开后才能观察的正确目标 |

另外保留Gate开关/用户授权、provider故障、暂停与回答竞态作为独立故障/机制组，正确等待不计正常任务成功。

本轮先核对SDK可执行性：给现有场景补smokeProbe，并在runner复用SDK select原语；目标同时满足名称/上下文/动作能力，避免选中同名label。初次all在模型调用前拒绝缺probe，select旧runner使级联字段保持空，首次补select后4个场景仍误选label；全部原始失败保留，最终18/18。这不证明PLAN、JEV、协作或动作授权正确。

随后当前冻结版本debug每项1次真实PLAN/JEV/SDK查漏，使用Gate Off、A、Typesafe jev-1.13.0、deepseek-v4-flash、thinking off。结果与实际触发在REPORT及raw中逐项列出；该诊断不替代每类三次、Agent/旧JEV/新JEV比较。参数3.1保持未完成。先修本轮真实断点，再补上述差集和正式对照，不能以选择容易通过的任务缩减合同。
