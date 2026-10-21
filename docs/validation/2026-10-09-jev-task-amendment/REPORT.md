# 主动任务修改入口与真实恢复失败

2026-10-09，恢复1.2/2.1、参数3.1，TCON-JEV-05/08/09/12。**主动修改入口已实现并通过机制验证；真实中途修改任务6轮均未完整完成，不能验收整体能力。** 参数7/11、恢复0/10、对象5/8保持。

## 修复内容

旧benchmark把主动修改伪装成user.answer、使用task-amendment-*问题ID。生产当前材料无此gap，拒绝是正确行为；此前只有问答、暂停/继续及页面handoff，没有文字修改当前任务的入口。

现在task.resume支持可选amendment，trim后1～2000字符。浮层在已启动的Agent/JEV任务暂停或等待时提供“补充或修改当前任务”；SDK随继续发送原文，server沿既有会话/阶段路由传给AgentCore。运行中仍先暂停，不新增并行修改通道。普通继续、合法问答和过期回答校验保留。

AgentCore把修改作为独立用户事实追加。JEV有材料时在新观察后调用现有PLAN patch，输入明确userAmendment；没有材料则使用原初始PLAN。成功后清pendingAmendment，失败保留，点击继续可重试；旧材料不能在未完成修订时继续执行。其他字段保留依赖既有局部失效合同。普通Agent仍为ReAct，系统提示词未改。

修改文字不能授权待授权动作；必须先处理原授权问题。scripted不接收文字修改。SDK没有业务风险判断、字段推理或case规则。benchmark主动修改走amendment，真实问题回答继续使用user.answer；接纳、投递及页面结果分别记录。

改动见[本轮差异](changes.patch)。这是开发实现，不是经过真实模型完整验收的产品能力；没有重启、部署或推广用户服务。

## 检查

- 全量单元1166通过、5跳过；随后补无效patch后继续重试及脚本拒绝修改断言，Agent文件62项再次通过。重试仍处理pending修改，最终仅写目标字段一次。
- 真实WebSocket路由14项通过：amendment独立于question answer传入Core；原跨socket、暂停、取消等路由回归仍通过。
- `tests/e2e/jev-observation.spec.ts` 41项浏览器契约通过，含两种模式的浮层输入/重绘保留/发送，以及待授权时修改不能替代授权。
- build通过，含2项产物检查；TypeScript通过。OpenSpec严格校验16项、迁移698条本地链接及git diff --check通过，文档校验不代表业务通过。
- 首次红测、首次测试代码误读executeRequests结构、首次UI测试未实际选择模式的失败均保留。另给浮层添加started条件，避免未开始时读取空脚本设置。

受控PLAN/JEV答案证明的是协议与消费者，不证明真实模型会正确规划或映射。新增测试无固定生产金额或业务词分支。

## 真实博查回放

使用上一轮实际失败PLAN（初始PLAN调用0）和真实deepseek-v4-flash patch、bocha-jev-v1、Chrome/SDK。原页面与重排页面各3轮，Gate关闭。详见[逐轮结果](browser-summary.json)。

- 6轮完整正确均为false，原始失败没有删除。
- 2轮在修改触发前停滞，没有投递，不计修改入口通过。
- 4轮实际投递并接纳，均调用1次真实PLAN patch；此前相同入口会被当过期回答拒绝。
- 这4轮中3轮仍保留旧第二条金额520，1轮误把第一条目标553写到第二条；最终均未确认。没有将“接纳4/4”写成“任务成功4/4”。

因此只能确认入口贯通，不能声称真实修改闭环完成。发现错对象写入后未扩大自然语言矩阵，也没有调整阈值或追加业务特判。

## 新暴露的根因链

失败run `jev-browser-1f3cecec-ac10-4cf5-965d-31f96d18d9ad-mid-run-modification@objects-reordered-2-jev-A`，见[原始请求及回答](wrong-owner-trace.json)：

1. 页面原已填写第一条553、第二条520；用户要求第二条改480、第一条不变。
2. PLAN正确备新值480，同时给第一条新增“保持不变”约束。
3. 当前clearChangedGoalState规则在约束新增时清字段绑定和完成证据。这是源码规则，新增约束是否等价不能由业务字符串判断。
4. 后续第一条goal的真实动作请求只剩第二条控件：ownerContext为工作餐金额，拟写553；第一条当前同值553的控件没有出现在动作候选中。
5. 博查给该错误映射yes=0.8315，越过未改动的0.8门槛，实际第二条被写成553。随后第二条新值480的正确候选仅yes=0.5991，任务停滞。

这是PLAN修订、位置失效、同值控件证据与错误模型判断相叠加。不是修改文本丢失，也不是简单的API超时。不能以保留全部旧绑定解决，因为新约束也可能真正改变对象范围；不能把完成判断并入动作题或降低阈值。

下一切片应先冻结此链路及“真实范围变化必须换对象”的相反例，区分旧位置线索与已确认完成；独立复核目标归属/完成之后再派发，不用同值机械认定或单纯保留旧映射。当前尚未修改这部分，也不以本报告替代设计和真实反例验证。

## 证据边界及复现

没有自然语言初始PLAN的本轮完整矩阵、Agent配对、Langfuse远端回读或每刻UAT；服务未统一重启，全局.env未改。历史参数候选继续不采用，PLAN系统/工具提示词未改。OpenSpec任务不勾整项、不归档。

[归档](raw-evidence.tar.gz)含全部日志、冻结材料、真实模型I/O、各轮独立页面oracle、开发红绿及源码前后；[manifest](manifest.json)记录dirty源码和归档hash。恢复到仓库原路径后，可运行：

```sh
npx vitest run tests/jev-agent.test.ts tests/runtime-protocol.test.ts tests/runtime-client.test.ts tests/server-routing.test.ts
npx playwright test tests/e2e/jev-observation.spec.ts
JEV_MODEL=bocha-jev-v1 node --env-file-if-exists=.env --import tsx .logs/jev-task-amendment-20261009/frozen-browser.ts --live --suite autonomy --arm plan-jev --case mid-run-modification --repeats 3 --dispatch-shape A --out .logs/recheck-task-amendment.json
```

冻结脚本不代表初始规划通过；后续复测必须使用新输出文件保留现有失败。原始输入及模型用量在归档内，未核账或计算整体提速收益。
