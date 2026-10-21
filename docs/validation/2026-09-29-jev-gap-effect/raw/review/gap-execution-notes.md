# 独立执行结果整理（不是原始 stdout）

原执行形式：Node + tsx heredoc，使用生产 JevFillController、pageObservationSchema、WorkspaceJournal 和受控 evaluate。未保存原始终端文件；以下依据当时工具输出和发送给主代理的消息整理。

| 检查阶段 | 实际观察 | 结论 |
| --- | --- | --- |
| 初版选择待确认状态 | input → owned option → failed/not-observed → 新观察仍为查询文本，返回 complete | P1 已复现并回传 |
| 修订后的选择待确认状态 | failed、uncertain、stale、rejected 及 succeeded 但弹层仍开且无选择，均不 complete，pending 保留；成功后收起或所属 option selected 可 complete | 原 P1 修复 |
| 同值查询收起 | 初版 NO_CANDIDATE；修订后派发重展开 click，pending 保留 | P2 修复 |
| 初版 page_evidence 独立目标 | g1 无 Amount 候选或 JEV 拒选时直接观察，不能填写可见 g2 Name | P2 已复现并回传 |
| 独立调度修订 | empty、A 拒选、B operation none、B target none × 局部/全局 gap × 独立/有依赖，共 16 组断言通过 | 独立 g2 可执行；依赖不越过；g2 读回后 g1 未完成；resolvedGaps 不持久化解除 |
| 单目标真缺口 | user_fact → ask_user；generated_value/plan → MATERIAL_GAP | 未误派发或误完成 |
| 完成后值修订 | page gap goal 完成后 resolvedGaps 不含 gap；value revision patch 清除 completed 并派发新值 700 | 生命周期检查通过 |
| 绑定 owner 消失 | 初版有历史 g1 对象绑定时直接 OBJECT_BINDING_MISSING，不能执行独立 g2 | 同类 P2 已复现并回传 |
| owner 延后修订 | missing 和 ambiguous owner 均执行独立 g2；其读回后恢复对应观察分类；有 dependsOn 不越过 | missing → MISSING_SURFACE，ambiguous → STALE_BINDING |

最后一次 ambiguous 合成检查的第一版未给两个同名 owner 独立 instanceId，结果是 MISSING_SURFACE，未命中预期歧义分支；该脚本的 STALE_BINDING 断言失败属于测试输入未构造出歧义。补上不同 instanceId 后实际命中 OBJECT_BINDING_AMBIGUOUS，独立/依赖两例断言通过。另一次拒选探针使用了不符合当前问题结构的受控答案，得到 PROVIDER_MALFORMED_RESPONSE；随后显式固定 A 并按实际 criteria 返回 none，才复现拒选阻塞。两次探针错误不计产品失败或通过。

主代理落盘日志另经只读核对：`../independent-branches.log` 261 项通过；`../independent-owner-red.log` missing-owner 新例失败；`../independent-owner-green.log` 修订后 262 项通过。这些是主代理运行证据，不冒充本子代理执行。

本记录不证明真实模型任务完成、自由输入 combobox、任意宿主实体提交或业务推广。
