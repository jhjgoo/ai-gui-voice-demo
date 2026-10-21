# JEV 恢复链、PLAN 提示词与有效验收记录

日期：2026-09-28。工作区：`codex/agent-prompt-contract-hardening`，未提交，原有改动保留。

## 结论

恢复机制修复和评测工具已落地；**JEV 完整任务验收未通过，JEV-R6 不可关闭**。不能让用户把单测全绿、停止错误接管或重启成功理解成业务可用。

普通 Agent 的 ReAct system prompt 与本轮修改前逐字一致，hash 见 [evidence-manifest.json](./evidence-manifest.json)。没有给 SDK 增加票据、提交、删除、付款等业务判断，也没有降低 JEV 采用阈值。Gate 没有并入 Dispatch。

## 已修复机制及证据

| 根因 | 本轮改动 | 检查 |
| --- | --- | --- |
| 回答被直接当字段文字 | 自由回答/选项统一进入 PLAN patch；应用成功后消费答案 | 真实 AgentCore resume 连续三轮，包括代估指令；指令没有写入页面 |
| 同回答换 source 重复算新事实 | 未解决的同问题/同文本答案去重；明确继续单独获得一次重试机会 | free_text → option 反例先红后绿；factsVersion 与 PLAN 次数不增 |
| schema/ref 错误丢失上下文 | typed issue(code/path/message/ref)，携原稿定向修复一次；持续失败保留进度等待 | 引用/schema 非法时 execute=0，修复后才继续；没有普通 ReAct 接管 |
| revision/gap 文案伪造修复进展 | 按相关材料、缺口身份与是否形成可回答问题判断进展，忽略 revision/source/outcome/gap 文案包装 | revision-only、文案 A→B→A、无进展回放先红后绿 |
| 全局 gap 关闭丢 coverage | patch 可显式补该 gap 的 goalIds，再关闭并转移需求关联 | 含真实 coverage 行的 global-gap 反例先红后绿；不删原需求 |
| 低置信挡住其他独立提问 | 独立目标仍可推进；无可执行目标时优先暴露可回答 gap | 实际命中 JEV 的低置信与后续新观察恢复；其他问题不会被压住 |
| 隐藏未覆盖需求 | 删除旧的 unlinked coverage 静默过滤，改由 PLAN 修复 | 未关联正向需求原文及路径传给 PLAN，不能靠丢需求通过 |
| 观測缺错误路径/泄露详情 | 默认摘要保留 code/path 与 requestId，详细 I/O 受现有 capture 开关控制 | observer 隐私/关联检查；真实 Langfuse API 读回 |

最终机制检查：`npm test` **974 passed / 5 skipped**；`npm run build` 通过；`npm run test:e2e` **145 passed / 4 skipped**。先前 E2E 曾有两处超时，保留原失败；隔离重跑通过，冻结源码后的完整重跑也通过，没有只取最后一条成功覆盖失败。最终 candidate8 的提示词与离线 checker 修改后重新跑全量单元/构建；145 项 E2E 是此前已冻结共享执行代码的验证，未将其冒充真实模型测试。

原有“Dispatch 低置信”测试实际上未调用 evaluator，已改为必须断言真实调用和 LOW_CONFIDENCE 命中。新增语义 oracle 反例能拒绝：对象值交换、生成指令成为字段值、未解除 gap 的伪修复。语义检查通过仍标 pending，不能自动冒充完整语义通过。

## PLAN 实验

复用生产 tool schema、validate/apply 函数，新增 `scripts/evaluate-jev-plan.ts`。24 条开发样本（12 initial / 8 patch / 4 repair），每条 3 次；保留 baseline、所有候选、完整请求响应、model/thinking、usage、时延、源码及 prompt hash。expected 不进入模型请求。后续加入三组各 8 条留出/迁移样本，先前留出一旦用于调参就视为回归集。

| 实验 | 原始结构/引用通过 | 结论 |
| --- | --- | --- |
| 首轮 A/B | baseline 65/72，候选 69/72 | 不能由格式改善推导业务正确 |
| candidate2 | 72/72 | 语义审查发现隐藏控件被当缺口、候选变选定值等，未据此宣布通过 |
| candidate5 | 开发 72/72；首次留出 22/24 | 数值范围被写为区间文字，拒绝作为通过版本 |
| candidate6 | 开发 70/72；新留出 23/24 | 保存依赖倒置等语义错误仍存在；用于真实页面定位后续瓶颈 |
| candidate7 | 开发 71/72；新迁移集 23/24 | 对象备值集中到同一目标，避免保存与缺字段依赖倒置；仍有格式、长度、来源失败 |

candidate7 是之前的本地实验提示词，不是通过业务推广门槛的版本。它没有具体票据名称/金额 few-shot；initial、patch、repair 单独导出，只由 JEV PLAN 使用。

明确失败包括：

- candidate6：缺地点/金额的字段目标反而依赖对象先保存。
- candidate7：一条代拟标题被标成 user-answer；迁移集通知语三次均超过用户明确的 15 字限制。
- 同一实际非法 PLAN 定向纠错也非必然成功：展开区域的 completion 修复 3/3；保留备注约束的 coverage 修复仍出现未关联行/机械关联。
- global-gap 真实 patch 首答 2/3 合法、1/3 缺 coverage 承接关系。宿主可以带错误再修一次，但不能把 mock 通过当成模型稳定。

[语义失败记录](./semantic-review-findings.json)为实施者审阅，不是盲评；未列出的输出不能被当作语义通过。结构率只代表格式和引用校验。

### 最后一次针对真实停留约束的修复：candidate8

真实页面暴露出 PLAN 把“停在待提交”解释成 object_state，或额外生成状态目标。增加通用职责约束：只编辑字段时用 field_state；停止、等待审核、不改其他字段保留为执行约束，不成为目标。没有按中文业务词在运行时代码中删目标。

同一真实请求离线交错回放：candidate7 三次均错误要求 object_state；candidate8 三次均 field_state。补了可执行 completion oracle，原错误输出必须失败。随后独立真实浏览器复测 6 对：**candidate8 五字段成功 5/6，Agent 6/6**；一轮仍生成 object_state 并在后续 JEV 请求超时，全部尝试保留。

五次成功均为 PLAN + 确定性页面执行，JEV accepted=0；不能声称 JEV 自主性改善。[逐次证据](./browser-c8-summary.json)

candidate8 当前开发集原始结构 71/72，原留出回归 24/24；后者已用于迭代，不能再称独立留出。仍有 null valueRef 一例，生成通知语三次中两次超过 15 字。它是当前运行的本地实验版本，**不是完整语义验收通过**。本轮只有最初 A/B 为预先配对实验，后续候选是开发迭代，不能以挑最佳候选外推总体提升。

## 真实页面任务证据

使用真实 Chrome、SDK、deepseek-v4-flash（thinking=false）及 Typesafe `jev-1.13.0`，从原始自然语言开始；不注入 presetMaterial。JEV Gate 依场景既有配置；不用 Agent 执行接管补齐 JEV 成绩。每个报告记录实际源码、SDK、场景、provider/model 和工作区 hash。

candidate6：完成 45 对/90 arms 的既有场景特性调查，含故障组。JEV 8/45、Agent 31/45；没有一条正确 JEV run 同时实际采纳 JEV 决策。这是混合场景调查，**不是生产准确率**，也不是原计划八类验收矩阵的完成证据。[逐类摘要](./browser-c6-summary.json)

candidate7 定向复测：

| 场景（含既有变体，每种重复 3 次） | Agent | JEV | 主要阻塞 |
| --- | --- | --- | --- |
| 五字段及下拉 | 6/6 | 0/6 | 额外状态目标、NO_CANDIDATE / LOW_CONFIDENCE |
| 两对象创建 | 3/3 | 0/3 | 新增动作低置信、一次 provider timeout |
| 异步搜索 | 6/6 | 0/6 | 未调用 JEV 即被确定性 click 的预期效果阻塞 |
| 菜单进入弹框 | 6/6 | 0/6 | JEV 候选适用性低置信 |

[最终定向摘要](./browser-c7-summary.json)。这些失败均保留；无隐式 ReAct 并不等于任务完成。不得从失败等待更短推导提速，主模型价格未配置时成本为 unknown，不能当零。

候选适用性问题的独立回放：原问题混入“安全适用”，改成“推进当前子目标”后单例概率约 0.57→0.71，仍未达采用标准，因此未上线这次措辞变化，更未降低阈值。

## 观测与运行版本

[Langfuse 读回](./langfuse-readback-summary.json)：同一 trace 含 1 个 PLAN generation、2 个真实 JEV generation；JEV 节点有 state/questions 输入及 answers/selections 输出。HTTP 请求没有拆成 start/completed 两个 generation。纯代码执行没有 JEV generation 是正确行为。

前后端已重启：8000 `/health`、5173 `/runtime` 均 200，agentAvailable/jevAvailable 为 true。Vite 响应是在当前构建 IIFE 后追加 inline source map，已核对可执行代码完全一致；详见 [restart-health.json](./restart-health.json)。重启不构成模型验收。

## 未完成与下一步约束

1. PLAN 停留约束修复已有真实改善但仍非稳定通过；生成文本长度约束仍有失败。不能在 SDK 按业务词删除目标或裁剪内容。
2. 可编辑搜索型 combobox 的候选生成/执行后确认需修正：单纯点击没有达到搜索所需状态，现有执行检查直接停车。修复必须同时保住“搜索文字≠已选实体”的反例。
3. 新增/菜单动作的 JEV 适用性判断仍不可靠。需检查相关页面证据及决策问题契约，不能强选首项、降低阈值或加业务按钮词表掩盖。
4. 原定 8 类完整任务矩阵、暂停竞态的真实用户任务、Bocha 实际 smoke、授权业务 UAT/连续两轮回归未全部完成。JEV-R6 保持开放。

## 实施裁定（含代价）

- 复用现有脏工作区，不提交、不清理已有修改；代价：依赖本轮 before 快照与文件 hash 隔离证据。
- 所有材料回答统一经 PLAN，包括快捷选项；代价：选项也有一次 PLAN 调用，但避免第二套语义补丁入口。
- 离线评测保留本地原始产物，不为其另建 Langfuse 上传框架；代价：离线 A/B 不在 Langfuse UI 查看，真实运行仍可观测。
- 保留 ignored 审阅快照与 ledger 直到提交；代价：本地临时文件占用空间，避免脏工作区证据丢失。
- candidate6/7/8 只作本地实验，不因结构率提高宣称发布通过；代价：开发服务可试验新 prompt，仍有未通过项。
- 移除静默丢弃 coverage 的旧行为；代价：坏 PLAN 会增加一次纠错或等待，不再靠遗漏需求通关。
- 不采用尚未达标的 Dispatch 措辞回放，不降低阈值；代价：相关任务暂时仍停车。
- 用既有真实场景调查定位瓶颈，未将其冒充八类完整验收；代价：该验收及 R6 不能关闭。
- 语义审阅不是独立盲评；可执行 oracle 只覆盖明确局部约束；代价：完整语义接受结论仍待补齐。

没有已审定后故意略过的 minor 代码修复项。四项 Important 审阅发现均有先红后绿记录；上述未完成产品能力另列，未计入“已修复”。
