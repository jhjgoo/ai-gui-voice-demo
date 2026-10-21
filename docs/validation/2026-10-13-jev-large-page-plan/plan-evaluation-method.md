# PLAN 专用合同与真实配对方法

本轮仅修改 `src/server/jev-plan-prompts.ts` 的 local 专用段和 `src/server/jev-local-plan.ts` 的字段/工具描述，旧 common 未修改；不改变模型出口、schema 结构、机械校验、一次生成及至多一次 repair，也不引入固定语义复核。沿 P1–P14 与 TCON-JEV-01/02/04/05/06/08/09/10/11/12，完整 runtime 证据由主线程单列。

## 合同红绿

`tests/jev-local-plan.test.ts` 新增测试通过实际 `planLocalDecision` 捕捉传给 model.bindTools/invoke 的合同，覆盖初次、有效执行后和一次结构修复。红：58 通过、1 失败；绿：59 通过。日志保留在 plan-contract-red.log / plan-contract-green.log。该测试只证明指令进入实际模型边界，不能证明模型理解语义。

## 基线和候选

- 基线从本轮 `before/src/server/jev-local-plan.ts` 及 `jev-plan-prompts.ts` 冻结源码加载。为在证据目录执行，仅把 relative import 重定位到相同生产依赖；runner 逐字断言此变换和 prompt 原文完全一致。正常首轮、结构修复、执行后工具与 system 均来自真实生产函数，不手写模拟工具。
- 候选直接 import 当前生产 `planLocalDecision`。plan-candidate 中保存候选源码副本供审查。每个样本前比较源码和 cases 哈希，任何漂移均停止。
- 相同模型 `deepseek-v4-flash`、thinking enabled、tool_choice auto、stream false、timeout 60 秒、maxRetries 0。使用既有 .env 凭据与指定代理环境，不写出凭据。
- 27 场景，每场景每组 3 次，共 162 首尝试。按 repeat + index 翻转先后顺序，组内串行，每次完整调用 production planner；repair 计入 HTTP 成本，不覆盖首个输出。

## 输入和 oracle 边界

`plan-cases.json` 冻结全部输入与可人工判定 oracle；模型只接收 `localPlanInput(task,snapshot,context)`。oracle、case ID、行号、预期出口等评测字段不进入模型。每个 case 断言 baselineInput 与 candidate localPlanInput 完全相等。

真实历史原样回放包括 open-fill#3 第 1/9 次 HTTP、wrong-object#2 第 5 次、duplicate-entry#3 第 5 次、manual-add#2/#3 第 4 次以及原大型金额 payload。重新构建 PageObservation 只恢复被 PLAN 输入投影省略的机械身份；runner 断言重新投影与历史完整 JSON 深相等。没有删元素、裁短内容或删除执行历史。

scope 原始输入来自上一轮真实 SDK 冻结观察。相反场景对请求/值/字段名称/可见保存状态的变形是显式合成输入，不能称真实页面执行；真实历史和变形均属开发回归，不称未见留出。原大型金额 5 场景每组 15 次完整回放保留在同一矩阵，不以短输入替代。

## 判读与局限

原始 request/HTTP body、延迟、所有工具输出、归一化 decision、错误均逐行保存在 plan-paired-v1.jsonl。必须检查 raw tool arguments 的 intent/value/constraints/finish.message。没有自动关键词 pass，也不按 schema 合法计语义通过。语义审计分别判断目标/对象、值及授权、限制来源及阶段、出口/终点、事实陈述来源；失败和超时保留完整分母。

未执行页面动作，未调用 JEV Dispatch，也不证明恢复最终结果、真实业务持久化、日常 runtime 或完整验收。约束收窄后能否发现后续误改仍需完整 runtime 对照。

## Runner 启动问题

首次启动在冻结 cases 比较阶段遇到 JSON 序列化丢弃 undefined 属性的比较差异，零模型调用。改为双方 JSON 归一化后比较，保留 plan-runner-startup-failure.log；它不是模型样本或产品失败。所有真实尝试只写新文件，未重跑挑优。

运行中发现部分 case 继承旧 scope 的 id，覆盖了 intended id；这仅影响标签，没有改变 task/snapshot/oracle 或模型输入。保留原 runner、case 和 raw 输出哈希不变，按冻结数组顺序和组顺序确定 caseOrdinal。`plan-audit-view.py` 验证每条 repeat/group/rawId/rows/task 与该位置一致，生成包含 intended caseId、完整 raw message 和原样 decision 的派生视图；审计应以 caseOrdinal + repeat + group 定位，不按重复 rawId 聚合。该脚本不自动判语义。

## V2（V1 完整后启动）

V1 全部 162 首尝试完成后才修订，主线程先把漏保护、跨字段借值、扩大到保存、生成认证与中性起草之间的边界写入现有 change。V2 改写同一 intent/value/constraints 和事实来源段落及相关 description：已满足的显式保持仍约束当前任务；答案绑定所回答对象/字段；用户指令不证明它已执行；不增加用户终点之外的持久化；无完成事件证据时仍可中性或前瞻起草。

V2 合同红 58/59、绿 59/59，专用源码在 plan-candidate-v2，hash 在 plan-v2-freeze.json。未改 schema 形状、旧 common、解析/机械校验、控制出口、调用数、Agent/Gate/Dispatch/SDK。

`plan-eval-v2.ts` 全部 27 类×3 = 81，仅加载最终生产候选。复用 V1 冻结的 81 baseline，不重跑它们，也不混用 V1 candidate。此轮比较不是交错运行，成本差异还受服务时段/并行 runtime 负载影响，不能将耗时差全部归因提示词。每条保留原始 wire、工具输出、归一化 decision、错误和 usage；超时不重新跑。模型只收到与 V1 完全相同的 localPlanInput payload。稳定 caseOrdinal/id 直接写入 V2 输出，避免旧标签继承问题。

V1 机械统计：基线 81 首尝试/81 HTTP/79 返回 decision/2 超时，总 568.985 秒；候选 81/81/79/2，总 948.477 秒。分别有 401103 / 486213 已报告 tokens（超时无 usage，未知部分不补零估算）。这些不是语义正确率，也没有提速证据。详细计数见 plan-mechanical-summary.json；最终语义结论需独立逐条审计。

## 单因子来源诊断（独立副本，正式产品不变）

V2 仍在原大页 estimate 回放复制旧 plan 中的已达成目标保护；这一原始 previousBatch 确实包含三条旧模型 constraints。仅实验副本将 localPlanInput 中 previousBatch.tasks 投影从 intent/value/constraints 改成 intent/value，内部 batch、feedback task 关联、execution、task、递归 userFacts 均保留。代码没有判断限制语义、匹配业务词或改输出；实际模块仍走相同 planLocalDecision。正式源码保持 V2 不动，且原生 runtime 使用该版本。

主线程已先更新现有 change 批准诊断。8 场景×两组×3轮共48，组顺序交错；全部在 V2 81条落盘后开始，单独文件，不作为新正式版本或最终验收。每条对照的 system/tools 字节相同，投影输入断言只删除旧计划 constraints，所有用户要求仍在原请求/有效补充中。保留 explicit keep、all-stage no-save、后阶段 stop 及两种自动纠偏相反场景。

原 P8 case22 的裸字符串 question/answer 是合成压力输入，不是生产问答回放。它仍保留原失败分母。诊断另通过生产 acceptLocalPlanDecision 构建带 host questionId 的 RuntimeUserQuestion，再配 free_text RuntimeUserAnswer；一组问题问日期，另一组明确问 Reference，同一字面答案。target 省略，符合可选定位 schema。它们证明协议形状而非真实运行中问过这些问题；不能据旧裸字符串失误直接宣称生产问答关联失效，也不能借新例覆盖原失败。
