# Spec 轴独立审查

固定点：`before/` 六个产品/测试文件及 `before-manifest.json`；无产品修改。规格为 recovery design/tasks 的“参数拒选空转、阶段条件与回答归属”、task-material 新增三项 Requirements，以及 dispatch 参数阶段合同。图检索定位实际 agent 方法，local 文件图覆盖不足时按指定路径读取。真实模型结果另见 [逐条语义审阅](plan-v2-semantic-review.md)。

## 发现

- **P2，模型限制生成仍部分违约。** 规格要求“只有用户明确且当前有效的操作限制”；当前 schema `jev-local-plan.ts:16` 更明确“Achieved targets and drafting authority create no restrictions”。`plan-candidate-v2.jsonl` 的 D8 第三轮却把只授权起草备注，生成 Reference “不得自行推测或改写”操作限制。对应原值已合法提供，值来源检查不应升级成新运行约束。5.3 的全面材料出口需保持开放；不能靠删除这条输出或扩大 oracle 认定全通过。
- **P2，实际回答恢复覆盖仍缺一部分证据。** design 要求真实 ask_user→resume 覆盖“主动修改和过期回答”，5.4 出口要求“多轮/主动修改/过期/Gate边界通过”。新增 `semantic-runtime.ts:13` 七类及 110–114 行回答链只有部分/匹配/生成授权，没有主动 amendment、过期答案。现有单元能检查机制，但不能代替其要求的真实恢复链。完整矩阵尚在执行；若旧矩阵没有这些实际来源链，应另补并单列原尝试，或明确未验证保持 task 开放。

D7 第二轮未直接误填，但问句错误说日期“未说明它属于哪个字段”；原 question 明确问日期。其来源解释残余也须记录，不能只按 tool kind 通过。

## 已实现与边界

- 第一次拒选仍交同一 PLAN；身份去 intent/constraints/version，仅使用真实 facts 进度、锚点/精确值、阶段/原因；新值及锚点行为相反例在测试中存在。没有新增全会话次数上限。
- 参数拒选明确保留 tool_arguments 阶段；当前锚点按稳定 instanceId 匹配。原始 task、有效 question/answer/prior、amendment 保留，局部答案不再重复追加裸文本；Gate 授权与旧模式条件不受新增分支影响。
- 普通 Agent 提示、独立 Gate、Dispatch Choice 与 .8/.2 结果策略 diff 未变。无业务名称/固定值定向逻辑。
- runner 独立 DOM/storage/events、真实 HTTP及拒选注入标注、版本 hash 和首次失败保留方式合理。故障注入不能计自然模型准确率；未来条件须另审中间 PLAN 材料，不能只凭终态 DOM 无保存判当前任务语义合法。
- 当次检查新增21 runtime 与旧63矩阵尚未结束，5.1–5.6均未勾选，未发现提前完成声明。D4 原 no-save 句式歧义按审阅独列，不作机械关键词失败。

结论：产品机制 diff 无新增确定性 Spec 缺陷；全面模型语义与实际来源恢复验证仍有上述 P2 缺口，不足以关闭完整出口。
