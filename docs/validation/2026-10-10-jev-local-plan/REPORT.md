# 局部 PLAN 首轮实施与真实模型验证

2026-10-10。入口：[TCO](../../../testing/TCO.md)；[恢复任务](../../../openspec/changes/jev-recovery-acceptance/tasks.md)、[参数任务](../../../openspec/changes/jev-decision-input-experiments/tasks.md)。

**实施中，未完成 change，未切换运行入口。** 新局部 PLAN 模块由测试和评测 runner 调用，`JevFillController` / `agent.ts` 仍使用原运行链。不能将本报告当作新 JEV 模式上线或页面验收。普通 Agent、SDK、Gate、Choice 阈值本轮均未改。

## 已实现的子项

| 任务 | 实现 | 验证与边界 |
| --- | --- | --- |
| 恢复1.3 | `jev-local-plan.ts` 接收 `tasks[{target,intent,value?,constraints?}]`，宿主生成任务/批次标识；当前观察唯一锚点；保留精确字面值；不生成三表 | schema、重复ID、过期观察/事实、两个对象、纯动作；未接 controller，整项不勾选 |
| 恢复1.3/2.2 | 专用 PLAN 下发/提问/完成三出口，恰好一个；一次结构定向 repair 保留原需求及错误；网络失败不走内容 repair | 单元红绿，真实三工具输出；完成输出仅是 PLAN 的判断，仍需运行层结果保护及独立全链 oracle |
| 恢复2.2 | 新提示词与旧提示词隔离；补当前页面 loading/validation 事实；真实生成/缺值/已填/未见表单开发集 | 真实模型仍有约束/冗余任务失败；不是原24开发+8留出完整验收 |
| 参数2.7 | provider adapter 增加原生 Score，校验等级、分布、期望分及 legend | 原生 Bocha Choice/Noul/Score 各一次成功；未校准结果消费者、不证明页面决策正确 |
| 恢复2.2测试 | 既有评测 runner 支持局部协议和三个出口；target/value 归属检查、缺观察拒绝、provider故障留档 | 自动检查不认证完整语义；增加逐条人工语义复核，保留失败 |

新代码没有业务金额、页面名字或测试答案 few-shot。旧 `jevPlanPrompt`/patch/repair 前缀与实施前 hash 相同，旧版本保留读取；真正的会话迁移仍属恢复4.2。

## 真实模型结果

PLAN 请求模型 `deepseek-v4-flash`，网关响应 `model_name` 为 `deepseek-flash`；本报告记录两者，不自行认定为不同或同一具体版本。thinking disabled、无 SDK 操作。每份 JSONL 对应 manifest、实际输出、usage、全部失败。下表数字不混成整体成功率。

| 文件 | 请求数 | 结果及用途 |
| --- | ---: | --- |
| [初始探针](live-plan.jsonl) | 18 | 结构/显式值18/18；人工发现一次丢“不保存”、两次下发保持不变任务 |
| [同提示词对照](prompt-comparison.jsonl) | 36 | 候选编辑脚本失败后误启动；两臂实际提示词相同，不用于声称提示词改善，成本和原始结果保留 |
| [V2对照](prompt-comparison-v2.jsonl) | 36 | 两臂均结构18/18；“不保存”完整保留0/3→3/3；保持不变任务仍3/3多发 |
| [V3对照](prompt-comparison-v3.jsonl) | 36 | 结构两臂18/18；不保存2/3→3/3；仍有一条多发任务及约束遗漏，不能标语义全通过 |
| [三出口探针](control-exits-live.jsonl) | 30 | 结构30/30，显式出口/值26/30；授权备值3次都错误追问，已填1次重发；另有未见表单大任务混入 intent |
| [V4三出口对照](control-comparison-v4.jsonl) | 60 | 两臂各30、结构全通过；人工合同检查23/30→27/30，详见下述局限 |
| [静态保存证据探针](static-evidence-live.jsonl) | 6 | 同控件、相反静态正文，已保存3/3选择完成、未保存3/3下发保存任务；仅局部输入探针 |

合计 **222 次 PLAN 请求**。最初6个开发案例、新增4个控制案例及2个静态证据案例均已参与调试，不能改称留出。独立业务语义复核与完整原24开发、≥8新留出仍待做。

V4 改为正面要求 PLAN 在授权范围内实际备值，明确局部入口与未来字段的拆分，并把约束挂在受限任务。对照中授权备值由1/3正确变为3/3；缺值问题3/3仍正常；只填不保存2/3→3/3。V4 作为新模块继续开发的提示词候选，**不是推广验收通过**。

[逐条语义审查](control-v4-semantic-review.json)由实施者按原始需求与实际输出复核；不是独立评审或浏览器隐藏状态 oracle。V4 的3条失败均在“只改第二条，第一条不变”：两次省略第一条保护条件，另一次又将第一条单列任务。实际第二条备值均正确，没有在浏览器执行，不能据此宣称发生错写，也不能让结构绿掩盖合同缺口。生成值测试允许任何符合用户要求的值，没有指定固定数字为答案。

## Bocha 原语能力

[真实请求/响应](bocha-primitives.json)、[可复跑探针](bocha-primitives-probe.mjs)：`bocha-jev-v1` 三种原语均HTTP200。这是公共知识合成问题，非页面任务。Score为有序等级期望，不等同于Choice置信度；Noul为命题概率。类型支持不代表适用性或阈值已经校准；新消费者仍未启用。

## 工程证据

红绿日志：`protocol-*`（首轮9失败→15通过）、`stale-repair-*`（旧事实修复反例）、`score-*`（Score支持）、`eval-*`（独立值归属/缺观察/控制出口）、`control-exits-*`、`plan-evidence-*`。加载错误不作为有效行为红灯。

全量单元1197通过、5跳过见 [unit-final.log](unit-final.log)。初次构建指出validationErrors只有message、没有target，修正后73项定向检查通过见 [targeted-final.log](targeted-final.log)，构建和2项产物检查通过见 [build-final.log](build-final.log)；失败原件 [build.log](build.log) 保留。OpenSpec strict 16/16，迁移检查通过见对应日志；它们不认证产品行为。本轮未做真实浏览器 E2E、Langfuse 新路由回读、服务重启或业务推广。

随后 fresh-context 代码审查发现并修正三处 P2：

1. 当前观察中的同源 iframe 句柄使用子 documentId，不能强制等于根 documentId。任务及问题均按观察成员/observation/revision验证并保留SDK原句柄；`frame-anchor-red.log` → `review-fixes-final.log`。
2. repair评测重建payload丢invalidDraft/validationIssues，并可能漏真实repair指令。修正为保存错误证据、共用模块repair suffix；新增实际CLI→本地HTTP wire回归，`repair-wire-red.log` → `review-fixes-final.log`。不能用初始任务评测代替repair。
3. 静态保存状态不保证出现在交互元素中，删除正文会让相反页面生成相同PLAN输入。新PLAN保留SDK可见正文，并保留control.label作为名称后备；`static-evidence-red.log` → `review-fixes-final.log`，真实6次相反状态探针6/6。**这是PLAN输入，不是JEV Dispatch wire**；相关正文压缩尚未验证，暂不通过字符截断或业务关键词隐去结果事实，大页输入成本仍需后续矩阵衡量。

最新版本全量 **1201通过、5跳过**：[unit-reviewed.log](unit-reviewed.log)；构建与产物检查通过：[build-reviewed.log](build-reviewed.log)。原V4的27/30对应增加正文前的wire；静态证据探针对应审查修正后版本，二者不可冒充同一版本完整验收。[实施版本](implemented-manifest.json)与[审查后版本](reviewed-manifest.json)分别冻结源码/数据集，普通Agent/SDK/Gate/controller与本轮基线hash一致。

## 未完成依赖与状态

- 恢复1.1只有 [实施前hash](baseline.json)，尚未补完整可还原dirty基线与29份旧证据映射，因此不勾选。
- 恢复1.3/2.2仅完成上述模块及局部证据；controller 执行前接纳、三个出口的真实 resume/finish 生命周期、语义残余失败仍待闭合。
- 参数4.1路由、2.6选工具后参数、2.7原语校准、对象4.x、新批次循环/旧会话迁移/观测均仍待实施联调；不能接回旧三表以伪装新协议生效。
- 十二类/八类重复矩阵、自然语言全链、Agent对照、R6授权业务两轮未执行。

本轮保持 checkbox：恢复0/12、参数7/14、对象5/10；历史完成不是新实现完成。后续按已批准依赖持续推进，不需要再次授权常规实现。全部旧文档/失败证据保留。
