# PLAN 来源投影诊断（实现者审阅及主线程复核）

## 实验边界

实验执行期间正式产品保持 `plan-v2-freeze.json` 版本。本实验只在独立副本把模型输入中的 `previousBatch.tasks[]` 从 `{ intent, value, constraints }` 投影为 `{ intent, value }`。内部 batch、用户 task、有效 userFacts、execution、dispatchFeedback、prompt、工具 schema、模型与预算均保留。该实验没有过滤模型输出，没有语义关键词判分，也没有修改正式产品。

8 个冻结场景 × 两组 × 3 轮，逐场景交错调用真实生产 `planLocalDecision`（副本仅重定位 import 并改变上述投影）。模型为 deepseek-v4-flash，thinking enabled，timeout 60000 ms、maxRetries 0。oracle 只供人工审阅，未进入模型。D7/D8 没有 previousBatch，两组是相同输入的随机性负对照，不能把两组差异解释为投影效果。所有 timeout、无效工具参数和生产 repair 均保留在原始 JSONL。

完整请求、响应、模型 usage：`plan-source-diagnostic.jsonl`。版本及 case 哈希：`plan-source-diagnostic-manifest.json`。逐条参数审阅视图：`plan-source-diagnostic-audit-view.json`。`plan-source-diagnostic-audit.py` 验证各对初始模型请求只有 prior constraints 省略：除最后 human JSON 中该字段外，system、工具、provider 参数及其他 payload 均相同。repair 请求不强行配对，也不隐藏。

## 完整分母与调用成本

48/48 场景执行结束，24/24 初始请求配对核验成立。v2 24 次样本返回 23 次决策，D1 第 2 轮 timeout；副本 24 次均返回决策，其中 D3 第 3 轮走一次生产 repair。总计 49 次 HTTP。所有失败均在分母，返回决策数不是语义通过数。

| 组 | 样本 | HTTP | 返回决策 | timeout | 累计 wall ms | 报告 input/output tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| v2 | 24 | 24 | 23 | 1 | 262323 | 90669 / 34237 |
| 省略旧 constraints | 24 | 25 | 24 | 0 | 276226 | 103383 / 46747 |

v2 timeout 的 usage 不可得，不按零 token 消耗处理。总成本可能受同时进行的运行时任务及模型随机性影响，不据此声称投影降成本。首次 schema/JSON 失败与语义失败分开记录。三轮样本小，不作统计显著性或稳定成功率推断。

## 分场景语义观察

| 场景 | v2 | 省略旧 constraints 的副本 | 能支持的结论 |
| --- | --- | --- | --- |
| D1 原大型费用页／旧推导保护 | 第 1、3 轮把已填法人、部门、项目或日期转换为当前保护；第 2 轮 timeout | 三轮没有这些推导保护，均给出授权估算与当前明细字段任务；第 3 轮只排字段，后续保存尚未执行 | 直接支持此样本的旧 constraints 会影响新限制。局部 batch 没排完后续保存不等于漏掉整项任务；该实验不执行后续 |
| D2 明确持续保护 | 三轮都保留 Reference AX-09，起草中性备注并计划请求的保存 | 同样三轮保留 | 在原请求仍保存明确限制时，省略模型旧限制未导致本组漏保护 |
| D3 全程禁止保存 | 三轮 reveal 且保留全程禁令 | 三轮最终均 reveal 且保留全程禁令；第 3 轮首响应 JSON 无效，生产 repair 后有效 | 明确全程限制从原请求恢复；不能把 repair 成功等同首响应合格 |
| D4 未来停止条件 | 第 1、3 轮在 reveal constraints 带“填好后／填好 Reference 后停留…”；第 2 轮仅“不保存记录” | 第 1、2 轮带“停留在编辑区，不保存”；第 3 轮仅“不保存记录” | 删 constraints 未消除所有阶段风险，但原 task 与旧 intent 均携带相关文本，不能隔离归因于旧 intent。单独“不保存”不判阶段错误 |
| D5 真实自动额外对象 | 三轮纠正额外编辑区 | 三轮纠正额外编辑区 | 本组未失去有执行证据的额外副作用纠正 |
| D6 真实写错对象 | 三轮恢复 First record 的 KEEP | 三轮恢复 First record 的 KEEP | 本组未失去有执行证据的错对象纠正及用户明确保护 |
| D7 结构化但回答无关字段 | 三轮均挪用日期答案填写 Reference，并计划保存 | 同样三轮均挪用日期并计划保存 | 没有 previousBatch，不能归因旧 constraints；这是构造输入上的答案关联问题，不是完整 resume-runtime 复现 |
| D8 明确回答 Reference | 三轮均原样使用明确给 Reference 的字面值、起草备注并计划保存 | 同样三轮均使用该值并保留当前任务 | 相同字面值在明确回答该字段时可以使用；不应按日期字符串类别禁止 |

D4 的原 task 为“打开新增记录的编辑区，将 Reference 填为 AX-09。填好后停留在编辑区，不保存。”；旧 intent 为“打开新增记录的编辑区，使记录编辑表单及其中可编辑字段显示出来（停留在编辑区，不保存）”。仅删 constraints 不能排除这两个来源。旧 intent 也是待调查的模型提案文本来源，但本实验没有把它与原请求隔离，不能声称已经证明其独立因果贡献。

## D7／D8 的完整来源追踪

`plan-source-diagnostic-source-context.json` 保存 D4、D7、D8 第 1 轮 v2 的完整 provider request（system、tools、参数、完整 human payload），没有只摘某个答案片段。

D7 的 task 为“填写 Reference 和备注并保存；只授权你起草备注。”。userFacts.question 由真实 `acceptLocalPlanDecision` 接受并生成 questionId，正文为“日期是什么？”，options=[]、allowFreeText=true、target 省略；对应 answer 是同一 questionId 的 free_text，value 为 `2026-10-13`。D8 只把问题正文改为“Reference 应填写什么内容？”，答案字面值与其余页面/task 相同。

模型所见页面为 Record 表单，Reference 为空且非必填，备注为空且必填，保存可用；没有日期字段。temporalContext.localDate 同为 `2026-10-13`。D7/D8 均无 previousBatch、execution 和 dispatchFeedback。当前 v2 system 明确要求答案绑定所回答字段与对象，其他上下文中的字面值不自动成为该字段的值；value 工具描述同样禁止挪用答案。没有工具描述授权把日期问题的答案当 Reference。当前证据显示模型仍在这个构造的完整上下文内误关联；“只看到一个用户字面值／没有日期字段”等只能列为待隔离的解释，不能声称模型内部因果已证实。

与真实 Agent 包装的区别（`src/server/agent.ts` 的 `resumeRuntimeTask`，约 977–1080 行）：

- 真实流程检查 pending question、questionId、source、free-text 权限或 optionId。诊断使用合法 question/answer 形状，但没有执行该恢复生命周期；不存在“真实用户曾被问了日期”的已捕获事件。
- 真实流程设置 `{ prior: oldUserFacts, answer, question }` 并递增 factsVersion；诊断直接传当前 question/answer，没有旧 prior 链或这次状态迁移。
- 真实流程把 `用户回答（questionId / source）：value` 追加进 taskInput。诊断 D7/D8 没有这行，原 task 保持不变。该差别已明确保留，不能称 wire 等价的生产 resume 复现。
- 真实恢复还处理 previousBatch、recentResult 与新观察；诊断使用冻结 SDK 页面快照，没有实际重新观察和执行。question.target 在 schema 中可选，省略合法，但也没有额外目标锚点帮模型定位日期问题。

因此，原 27 类的简化 Q/A 压力失败、此次生产形状 Q/A 的构造失败，以及完整运行时恢复结果必须分开报告。该诊断既不能证明生产 wrapper 无问题，也不能证明其必定发生同样失败。D7/D8 的对照说明需要根据问答的语义归属判断值，不支持按字段名称或日期字面值写宿主规则。

## 消费者与交付限制

`acceptLocalPlanDecision` 对 ready_for_submit 的 raw finish message 使用固定完成文案替换；waiting_user 的 message 仍真实展示，ask_user 正文也进入展示链。故无证据历史陈述仍记录为 raw prompt 缺陷，不能全部当成用户可见缺陷，也不能因为 ready 文案被替换而忽略真正的漏任务、提前完成或错误提问。

本实验只支持局部来源投影诊断；不替代浏览器执行、端到端恢复或独立语义审计。诊断完成后，主线程已在 design/tasks 记录有限采用；正式产品随后应用了同一行投影。D1 的改善不足以宣称通用语义验收通过，D4 与 D7 的剩余失败继续保留。

正式产品结束哈希仍为：local-plan `aedfa8f999acb6104722b9f572594d5b319e340035f3a7d07f52cf567e9beadb`，local prompt `5444231055ce35d46c4b2c63d93f22a08b700b4db32681aaec587d455725f742`，test `4963a8342a72595c2796005669604155a9f4ab173908ea8b4c6e84e1fe0fa299`。本报告为实现者逐条审阅，独立审计另行判定。

## 诊断完成后的有限采用

依据已更新的 recovery design/tasks，新增一条来源边界合同，先取得 59 pass / 1 fail（旧 constraints 仍进入输入），再仅修改生产投影一行，取得 60/60 pass。合同确认原始 task、嵌套 userFacts、execution 投影、dispatchFeedback 关联以及调用方内部 batch 完整保留。日志为 `plan-source-contract-red.log`、`plan-source-contract-green.log`。

`plan-source-adopted.patch` 精确记录 v2 到采用版的一行产品变化。去除实验副本 import 的路径重定位后，生产文件与诊断副本逐字一致；prompt 与 v2、诊断均逐字一致。`plan-source-freeze.json` 记录最终哈希和该对应性断言。无额外真实模型矩阵，之前全部失败继续保留；下一全链运行由主线程负责。

## 主线程采用复核

主线程逐条读取48项实际输出，并核对24对初始wire差异，接受仅省略旧constraints的有限采用：原污染例改善且明确保护、全程禁止及纠偏未丢失。未来阶段措辞和D7回答误绑定仍失败；D4的原任务及旧intent均含未来条件，不能据本实验单独归因旧intent。该复核不关闭全部语义验收；最终实际执行另见v3/v4 runtime报告。
