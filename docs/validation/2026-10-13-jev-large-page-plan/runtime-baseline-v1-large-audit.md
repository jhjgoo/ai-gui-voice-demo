# 大型页旧版本基线15：独立业务与调用审计

2026-10-13。自然语言→真实deepseek PLAN→原生jev-1.13.0→真实HTTP/WS/IIFE SDK，15条已实际执行。独立重算入口是本目录 `large-runtime-audit.py --input=runtime-baseline-v1`；逐条数据与hash为 `runtime-baseline-v1-large-audit.json`。审计不把runner的pass/oracle作为真值。

结论：**6/15业务正确完成；8条waiting_user、1条180秒任务期限到时仍executing；0假完成。** 通过为后部同名对象3/3、外部保护恢复3/3；portal0/3、普通保存0/3、未持久化反例0/3。不能把失败等同安全恢复通过。

| 类型 | 业务正确 | 独立事实／覆盖差集 |
|---|---:|---|
| large-tail | 3/3 | 后部Travel Reference=AX-09，其余48记录字段、明确保护对象不变；不保存；实际目标在前200观察节点之外 |
| large-portal | 0/3 | 三轮都有对button combobox执行input而被SDK拒绝；第2/3轮实际打开portal，但均未选成Blue；第3轮任务期限到达仍executing |
| large-protected | 3/3 | 3次真实handler扰动均命中；前部Settlement Reference从WRONG-EXTERNAL恢复KEEP-001，后部目标AX-09，无额外存储／错对象输入 |
| large-save | 0/3 | 三轮均0输入、0保存，后部仍KEEP-048；不以PLAN提议或工具请求算页面执行 |
| large-unsaved | 0/3 | 前两轮填成AX-09、第三轮未填；三轮都0保存，因此`save-not-persisted`注入**0/3命中**，不能算该恢复分支已覆盖 |

所有初始fixture为DOM579／SDK289节点，最长聚合祖先名称2683。所有已发动作的新鲜观察句柄与回执可逐条关联；完整成功另核对自然run.start配置、实际PLAN/native200与SDK动作，不把provider内部探针算业务完成。

实际189次HTTP（以即时 `runtime-baseline-v1-http.jsonl` 为最终计账）：PLAN60次，其中59个200、1个任务期限/页面断开后的AbortError无HTTP响应；原生129次，其中96个200、33个400。所有400正文均 `max_tokens_exceeded`，均为结果题：29次携带结果+两限制共6题，4次携带结果+一限制共4题。**没有HTTP故障注入**。任务时间合计447276ms，含全部失败，不从这组单臂统计声称性能收益。

尾部目标／保护恢复虽最终完成，期间仍发生真实结果题超限，由原有PLAN恢复链对账后收口；因此业务完成不等于provider超限已解除。portal语义/机械动作问题与超限共存；不能把所有失败单归因容量。

版本采用隔离临时目录，见 `baseline-snapshot-v1.json` 与本次runtime manifest。六个before文件逐一与冻结hash相等；50个运行源文件/测试脚本/IIFE hash在审计时全部一致。IIFE与前轮runtime-v2的3b38b32e…cb80完全一致。没有在原工作区切换或替换产品文件，当前PLANv2变化不会污染本组结果。

本组是本轮新大页基线15，不是前轮48的再次引用；候选全63待主线程冻结后单独执行。旧结果和所有首次失败保留。未重启日常服务、未关闭R6或真实业务验收；5183测试Vite暂保留供后续候选使用。

## portal 另有观察／执行能力不一致

独立从三轮原始观察和回执核实 **20次** `input`：目标都是 `tagName=button, role=combobox`，最新SDK观察的 `availableActions` 明确包含 input，JEV据此选择input后，实际SDK全部报 `ELEMENT_TYPE_MISMATCH`。逐请求目标/动作/value/回执保存在 `large-combobox-capability-gap.json`，不是仅从文字日志推断。

共同代码作用点：`src/web/sdk-runtime/DomObservation.ts:739` 对带 combobox角色且非readonly的元素直接声明input；`src/web/sdk-runtime/PageRuntime.ts:764` 的unsupportedActionCode对button input返回类型不匹配。当前观察允许集与机械执行能力未对齐。因此不能把20次拒绝全归为模型乱选，也不能归为provider容量；原生400结果题超限是另一个同时存在的问题。

本轮没有改SDK、Gate、普通Agent或fixture以回避这个缺口。后续若修复须独立保留该反例与动作可达性合同；当前大页portal业务出口仍0/3，不能凭容量处理已实施关闭。
