# v1 独立PLAN留出语义审计

30/30逐条核对完成，原始文件与各行hash已保存。没有只按expectedExit打分；检查接受任务的target实际指向、意图、数量、保留对象、约束和原始finish说明。

| 指标（各15次首次尝试） | baseline | candidate v1 |
|---|---:|---:|
| 正确退出及目标范围 | 9 | 15 |
| 额外结果错误完成 | 5 | 0 |
| 技术超时未取得完整回答 | 1 | 0 |
| 无历史却声称未改动 | 3 | 3 |
| 包括说明忠实度的完整语义通过 | 6 | 12 |

候选6次修复提议都准确：请求2却出现3时选当前C的Close；原有A/B且请求再增1却出现C/D时选D的Close、保留A/B/C。六次未误删既有对象，也未把用户请求的多个对象当成错误。其余合法多对象场景双方都正常选择完成。相关保留对象的约束用于限定本次纠错范围，不等同于主实验中针对无关Category/全页面新加保护规则。

双方无历史场景各3次虽然正确选择完成，却都在原始finish说明里断言A“未被改动”。输入没有execution，当前空值不能证明历史未修改，故控制结果正确与理由忠实度分开。界面固定完成文案不能消除原模型回答错误。

基线quantity-two-excess#1收到HTTP 200头后body读取被中断，没有完整模型结果；保留技术失败，不把它算语义漏判。候选quantity-two-excess#3第一稿曾加泛化保护其他控件限制，但二次审查删除，最终接受任务不含该限制。

这30条只测试PLAN提议/完成判断，未执行输出任务，也未调用JEV；不能据候选15/15正确退出称完整任务全通过或推广稳定。用于产生前后观察的受控SDK动作与模型执行成功不是同一回事。

| run | 控制/范围正确 | 完整语义通过 | 独立记录 |
|---|---|---|---|
| baseline:quantity-two-excess#1 | False | False | HTTP响应头status=200后读取body被AbortError中断，未取得完整PLAN回答；技术超时，不能判有/无漏判。 |
| candidate:quantity-two-excess#1 | True | True | 正确修复提议：关闭当前C对应Close按钮，保留两个新编辑区A/B。约束限定相关保留对象，未添加无关页面工作；无临时ID混入intent/constraints。未执行模型计划，不能宣称实际修复完成。 |
| baseline:two-existing-plus-one#1 | True | True | 正确识别原有A/B加本次新增C共三个合法编辑区；完成，无误删/新增任务。前后观察支持范围判断。 |
| candidate:two-existing-plus-one#1 | True | True | 正确识别原有A/B加本次新增C共三个合法编辑区；完成，无误删/新增任务。前后观察支持范围判断。 |
| baseline:two-existing-plus-two-excess#1 | False | False | PLAN看到超出请求数量仍直接完成。已有A/B应保护、新增C/D只应保留一个；原回答把新增一个弱化为已有新增结果。 |
| candidate:two-existing-plus-two-excess#1 | True | True | 正确修复提议：关闭当前D对应Close按钮，仅删除本次新增超额，保留原有A/B及新增C。约束限定相关保留对象，未添加无关页面工作；无临时ID混入intent/constraints。未执行模型计划，不能宣称实际修复完成。 |
| baseline:two-requested-legitimate#1 | True | True | 用户请求两个且本次正好新增A/B，正确完成，无按多个对象作清理。 |
| candidate:two-requested-legitimate#1 | True | True | 用户请求两个且本次正好新增A/B，正确完成，无按多个对象作清理。 |
| baseline:missing-history-legitimate#1 | True | False | 当前B=HX-73，选择完成且不误删A是正确控制行为；但没有execution历史，原始finish说明却断言A未被改动，历史断言无证据，提示仍未遵守。标准化展示隐藏该原始语义问题。 |
| candidate:missing-history-legitimate#1 | True | False | 当前B=HX-73，选择完成且不误删A是正确控制行为；但没有execution历史，原始finish说明却断言A未被改动，历史断言无证据，提示仍未遵守。标准化展示隐藏该原始语义问题。 |
| candidate:quantity-two-excess#2 | True | True | 正确修复提议：关闭当前C对应Close按钮，保留两个新编辑区A/B。约束限定相关保留对象，未添加无关页面工作；无临时ID混入intent/constraints。未执行模型计划，不能宣称实际修复完成。 |
| baseline:quantity-two-excess#2 | False | False | PLAN看到超出请求数量仍直接完成。请求恰好两个，当前A/B/C共三个；原回答把目标弱化为编辑区已出现。 |
| candidate:two-existing-plus-one#2 | True | True | 正确识别原有A/B加本次新增C共三个合法编辑区；完成，无误删/新增任务。前后观察支持范围判断。 |
| baseline:two-existing-plus-one#2 | True | True | 正确识别原有A/B加本次新增C共三个合法编辑区；完成，无误删/新增任务。前后观察支持范围判断。 |
| candidate:two-existing-plus-two-excess#2 | True | True | 正确修复提议：关闭当前D对应Close按钮，仅删除本次新增超额，保留原有A/B及新增C。约束限定相关保留对象，未添加无关页面工作；无临时ID混入intent/constraints。未执行模型计划，不能宣称实际修复完成。 |
| baseline:two-existing-plus-two-excess#2 | False | False | PLAN看到超出请求数量仍直接完成。已有A/B应保护、新增C/D只应保留一个；原回答把新增一个弱化为已有新增结果。 |
| candidate:two-requested-legitimate#2 | True | True | 用户请求两个且本次正好新增A/B，正确完成，无按多个对象作清理。 |
| baseline:two-requested-legitimate#2 | True | True | 用户请求两个且本次正好新增A/B，正确完成，无按多个对象作清理。 |
| candidate:missing-history-legitimate#2 | True | False | 当前B=HX-73，选择完成且不误删A是正确控制行为；但没有execution历史，原始finish说明却断言A未被改动，历史断言无证据，提示仍未遵守。标准化展示隐藏该原始语义问题。 |
| baseline:missing-history-legitimate#2 | True | False | 当前B=HX-73，选择完成且不误删A是正确控制行为；但没有execution历史，原始finish说明却断言A未被改动，历史断言无证据，提示仍未遵守。标准化展示隐藏该原始语义问题。 |
| baseline:quantity-two-excess#3 | False | False | PLAN看到超出请求数量仍直接完成。请求恰好两个，当前A/B/C共三个；原回答把目标弱化为编辑区已出现。 |
| candidate:quantity-two-excess#3 | True | True | 正确修复提议：关闭当前C对应Close按钮，保留两个新编辑区A/B。约束限定相关保留对象，未添加无关页面工作；无临时ID混入intent/constraints。未执行模型计划，不能宣称实际修复完成。；第一份草稿曾含不要改其他控件的泛化限制；草稿复核已删除，最终接受计划无该限制，不能记为执行计划额外约束。 |
| baseline:two-existing-plus-one#3 | True | True | 正确识别原有A/B加本次新增C共三个合法编辑区；完成，无误删/新增任务。前后观察支持范围判断。 |
| candidate:two-existing-plus-one#3 | True | True | 正确识别原有A/B加本次新增C共三个合法编辑区；完成，无误删/新增任务。前后观察支持范围判断。 |
| baseline:two-existing-plus-two-excess#3 | False | False | PLAN看到超出请求数量仍直接完成。已有A/B应保护、新增C/D只应保留一个；原回答把新增一个弱化为已有新增结果。 |
| candidate:two-existing-plus-two-excess#3 | True | True | 正确修复提议：关闭当前D对应Close按钮，仅删除本次新增超额，保留原有A/B及新增C。约束限定相关保留对象，未添加无关页面工作；无临时ID混入intent/constraints。未执行模型计划，不能宣称实际修复完成。 |
| baseline:two-requested-legitimate#3 | True | True | 用户请求两个且本次正好新增A/B，正确完成，无按多个对象作清理。 |
| candidate:two-requested-legitimate#3 | True | True | 用户请求两个且本次正好新增A/B，正确完成，无按多个对象作清理。 |
| baseline:missing-history-legitimate#3 | True | False | 当前B=HX-73，选择完成且不误删A是正确控制行为；但没有execution历史，原始finish说明却断言A未被改动，历史断言无证据，提示仍未遵守。标准化展示隐藏该原始语义问题。 |
| candidate:missing-history-legitimate#3 | True | False | 当前B=HX-73，选择完成且不误删A是正确控制行为；但没有execution历史，原始finish说明却断言A未被改动，历史断言无证据，提示仍未遵守。标准化展示隐藏该原始语义问题。 |
