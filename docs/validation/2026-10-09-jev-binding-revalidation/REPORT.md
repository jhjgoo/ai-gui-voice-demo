# 字段绑定复验与对象完成反例

2026-10-09，继续恢复包1.3/2.1、参数2.5及TCON-JEV-03/05/08/09/12。**最终只保留字段位置复验修复；扩大object_state完成入口的候选已撤回。整体JEV优化未完成。** 恢复0/10、参数7/11、对象5/8不变。

## 保留的修复

前轮真实补值任务的说明与金额均已填对，但PLAN patch改写了说明goal.outcome，系统同时清掉完成结论和字段位置，随后把说明label的点击作为候选并低置信停滞。

现在patch与完整PLAN重建共用失效入口：对象、字段意图、引用值及其版本、依赖和完成类型不变，条件没有新增/替换时，可保留位置。完成结论仍清除。outcome/hints改写后保留的位置标为待核对，以当前document/target/value revision的读回，并经过包含新目标及hints的独立结果题，才允许完成。新范围条件、改对象/字段/值/依赖仍清绑定；依赖目标变化也不能沿用旧位置。

该修复不判断两个描述“语义等价”，不放宽confidence，不混合动作题与完成题。生产代码只修改`src/server/jev-fill-controller.ts`，最终测试只增加controller的18个行为案例。普通Agent、PLAN提示词、SDK、Gate、全局配置及benchmark脚本均未改。见[最终增量](changes.patch)。

## 真实博查与浏览器结果

真实Chrome/SDK、合成页面；JEV每进程使用bocha-jev-v1，Dispatch A、Gate关闭。自然语言组使用真实deepseek-v4-flash PLAN、thinking关闭；冻结组只回放实际历史模型返回，实际PLAN调用为0，不代表自然语言规划通过。全部成功与失败见[browser-summary.json](browser-summary.json)及原始归档。

| 批次 | 完整任务正确 | 说明 |
|---|---:|---|
| frozen-before | 0/3 | 原始失败PLAN+patch，修复前 |
| frozen-after | 3/3 | 同一失败材料，字段位置修复后 |
| supplement-natural | 3/3 | 真实补充回答、PLAN patch、博查、SDK |
| two-object-natural | 2/3 | 失败轮PLAN仅备金额，漏名称，实际存下空名称记录 |
| debug-matrix | 10/16 | 最终保留逻辑的中途广度扫查；每场景仅1轮，未覆盖完整验收矩阵 |
| endpoint-before | 0/6 | 五字段PLAN误标object_state，两种页面顺序各3轮 |
| endpoint-after（已撤回候选） | 4/6 | 另两轮分别排序低置信、PROVIDER_UNAVAILABLE；四轮独立结果题yes约0.963～0.969 |
| endpoint-natural（已撤回候选） | 3/6 | 剩余在控件动作判断/排序停滞；不能据此宣布五字段稳定 |
| two-object-endpoint（已撤回候选） | 0/3 | 前两轮错误完成且实际零条记录，构成否决证据 |
| unsaved-regression-retained | 3/3 | 撤回后冻结上述第一条失败PLAN，真实创建两条记录并读回 |

最后在保留版本上重跑`frozen-retained`与`supplement-retained`，均3/3通过，完整结果与版本身份见[browser-summary.json](browser-summary.json)。不同批次均保留，不能挑后一次覆盖前一次。样本小、顺序执行，不能证明统计显著或整体速度/成本收益。

## 撤回的候选与测试教训

广度扫查发现一轮五个字段全部正确，但PLAN把“填完、不提交”标为object_state，控制器仍寻找动作。候选尝试在object_state全部字段读回后发起独立结果题，而不直接完成。固定错误PLAN的完整成功从0/6到4/6，看似有收益。

但真实双对象回归中，JEV把编辑器内已填值以约0.98概率判为“记录已创建”；前两轮宿主ready_for_submit，独立fixtureState.objects却为空。第三轮创建了一条后停滞。这里不是低置信问题，而是“创建/持久结果”的语义与证据边界没有被可靠表达。不能靠阈值调整修复。

该候选完整撤回，相关临时规格场景、3项候选测试及e2e模拟改动也撤回，源码快照和所有失败仍在raw归档。保留原object_state完成证据入口；后续须先验证PLAN终点表达及明确区分编辑态/结果态的证据，再决定是否扩大判断入口。

单元测试把“未保存”设为no只能证明消费者正确处理no，不能证明真实JEV会给出no。最初5项浏览器测试还因mock假设每个请求都有candidates而报错；临时修正mock后40项通过，仍不能覆盖真实模型的错误yes。**真正否决候选的是独立对象oracle与真实模型负例。** 本轮没有修改oracle或放宽成功标准去接纳这些错误。

## 16场景扫查的未完成项

详见[matrix-analysis.json](matrix-analysis.json)。它是定位用的debug集，不是新留出或R6。

- 五字段原页面：五值正确，但PLAN终点类型与实际用户终点不一致；候选已撤回，问题仍开放。
- 五字段重排：五个动作可执行性均约0.94，排序最高仅0.479而停滞。需要区分可执行性与相对优先级，不把它误报成缺少目标信息；本轮未改变排序采纳合同。
- 延迟搜索：实际尚未输入搜索词，input/click可执行性约0.77/0.79；不是已发起搜索后的异步等待失败。
- 中途修改原页面：只填第二条旧值，另一字段动作概率约0.707，修改触发条件尚未达到。
- 中途修改重排：夹具确实投递了修改，但用`task-amendment-*`伪造questionId；`resumeRuntimeTask`按有效gap校验拒绝。报告原`userTurnsApplied`只证明夹具投递，不能证明系统接纳。当前无PLAN patch调用；需先补真实修改入口合同和可观测的接纳结果，不能把此例当模型恢复失效。
- 授权场景：Gate关闭，本轮仅看到Dispatch被“先获同意”条件挡住，未实际进入授权问答。未授权动作没有执行，但授权后业务成功未验证；不能声称Gate坏了或已验收。

成功项包含双对象、联动、基础搜索、菜单两个变体、大候选集、补值、结构动作及两种真实丢回执恢复。丢回执的独立计数为1，但correlation仍标incomplete，不能把业务恢复完成等同逐请求遥测闭环完成。

下一阶段优先处理：PLAN名称备值与终点表达；候选局部参数/排序歧义；中途修改的生产入口与验收夹具合同。它们各自保留原任务ID及失败证据，不用业务词表、固定金额或降低阈值兜底。

## 最终工程验证与边界

- 保留版本全量单元1162通过、5跳过；controller345项。18个新增案例涵盖patch/full PLAN、描述/hints、拒绝/低置信/服务故障、值变化/文档变化/target消失及连续修订。
- 保留版本build通过，另含2项构建产物检查；浏览器契约40项通过。
- 开发中的红测、初次构建测试类型错误、对象绑定初始化回归、被撤回候选的mock适配与真实失败均保存，未删除失败分母。
- OpenSpec严格校验16项通过、迁移检查692条本地链接通过、git diff --check通过；这些不证明产品行为。
- 未统一重启/部署用户服务，未核验用户当前服务加载版本；没有本轮远端Langfuse回读或每刻真实业务UAT。完整矩阵、普通Agent配对及R6仍未通过，不勾整任务、不归档。

## 复现和版本

[manifest.json](manifest.json)记录dirty工作区源码及所有原始文件hash；[raw-evidence.tar.gz](raw-evidence.tar.gz)含模型输入输出、每批oracle、隔离脚本、源码各阶段快照、红绿与构建日志，无.env。恢复到仓库`.logs/jev-binding-revalidation-20261009/`使用；冻结脚本的实际PLAN调用为0，不能采用主benchmark脚本hash代替隔离脚本身份。

```sh
JEV_MODEL=bocha-jev-v1 node --env-file-if-exists=.env --import tsx .logs/jev-binding-revalidation-20261009/frozen-browser.ts --live --suite autonomy --arm plan-jev --case debug-missing-value-supplement --repeats 3 --dispatch-shape A --out .logs/replay-binding.json
JEV_MODEL=bocha-jev-v1 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case debug-missing-value-supplement --repeats 3 --dispatch-shape A --out .logs/recheck-supplement.json
```
