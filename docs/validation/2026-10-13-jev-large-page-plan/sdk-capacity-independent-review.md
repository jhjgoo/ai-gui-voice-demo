# SDK能力与容量遥测独立审查

本次只读检查当前源码和已有红绿证据，没有修改产品或重新跑整仓测试。范围是移除仅由 ARIA role 推出的 input 能力，以及容量恢复子命题的真实调用遥测；不是所有 SDK 或容量算法的重新验收。

当前范围内未发现可证明的新阻断缺陷。

SDK作用点正确：`DomObservation.ts:729` 仅在非只读且接受文本或 contenteditable 时提供 input；这与 `DomActionExecutor.ts:81` 的真实输入入口条件一致。button/div 的 role=combobox/textbox 本身不提供可写实现，以前暴露的能力本就会在执行时被 ELEMENT_TYPE_MISMATCH 拒绝。删除该能力没有取消原本可执行的原生输入路径。click、pressKey、focus 的 declared/native 分支仍独立保留，readonly combobox 仍能打开选项。继承 contenteditable 由 `isContentEditable` 支持，未仅限定显式属性。

已有新增浏览器测试分别检查 button combobox、div combobox、非可编辑 textbox、readonly input 不暴露 input，并真实点击按钮揭示；另一条真实输入原生 input、textarea 和 contenteditable，独立检查 DOM 值与成功回执。`sdk-capability-green.log` 的2条通过与改动目标直接相关。构建通过证明可构建，不证明 portal 整任务已完成；真实应用组件、跨框架或所有 ARIA 组合没有由这两例穷尽。

容量遥测链路成立：`jev-local-dispatch.ts:213` 对每个真实子HTTP调用传入 propositionId；`agent.ts:1786` 保留原 result_check stage，并在 details 标 capacityRecovery/propositionId。每次 provider 调用都有独立 callIndex、输入/输出与实际 usage，异常路径也保留相同 details，没有为合并后的答案伪造 generation 或再次累计模型 token。原始超限请求没有 propositionId，因此不会被误标成子题。observer output 保持 pending_validation，没有将收到答案冒充已采纳。

`model-observer.ts:62,72` 使用锚定模式匹配 satisfied、unsatisfied、constraint_<数字>_(un)satisfied，子约束题继续归 jev_result_check/completion；不匹配任意包含同词的未知键。`model-observer.ts:467` 将 details 实际带入远端 generation metadata，当前路径不会因事件 summaryFields 白名单丢掉这两个字段。

证据边界：现有 `model-observer.test.ts:236` 覆盖命题purpose/questionKind分类，`root-capacity-regression.log` 显示126定向检查通过；本次所读测试未发现直接对 AgentCore→远端 metadata 的 capacityRecovery/propositionId 做一体断言。这是测试连接的未覆盖点，源码传递路径本身可直接核实，不报告为已发生丢失。后续真实 trace 验收需检查失败原题、每个拆题与相同 goalId/taskRevision 的联系，不能只数HTTP200。

仍需如实保留的产品限制：移除虚假 input 能力只能防止选到不可执行原语，不能保证模型改选 click/正确 portal option；遥测修正只改善辨识，不改变此前参数拒绝和模型语义失误。这两个改动不能据工程检查单独关闭大型页面业务任务。

审查依据：[SDK红灯](sdk-capability-red.log)、[SDK绿灯](sdk-capability-green.log)、[容量定向回归](root-capacity-regression.log)，以及当前相关源码。源文件SHA-256见 [审查清单](sdk-capacity-independent-review.json)。
