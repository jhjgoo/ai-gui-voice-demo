# JEV Dispatch：最小决策循环

日期：2026-09-23。状态：待验证设计，当前代码尚未按此实现。

这版只回答一件事：Dispatch 如何拿 PLAN 和 SDK 读回，让 JEV 自己推进一个子目标。它**不设“三种问题路由器”**。每轮固定顺序是「确认当前子目标状态 → 选一个下一动作 → 等待 SDK 读回」。值绑定并入动作候选，不单独设 `value_ref` 问题。外层如何处理动作请求不在此图中；Agent 模式保留现有 ReAct。

```mermaid
flowchart LR
    P["PLAN：目标、备值、依赖"] --> G["按依赖取当前子目标"]
    S["SDK：当前页面观察、上次动作读回"] --> V["JEV 问题①：目标状态？"]
    G --> V
    G -->|所有目标已核对完成| D["任务完成"]
    V -->|done：当前读回支持完成| N["下一个子目标／全部完成"]
    N --> G
    V -->|continue：还需操作| C["编译当前页面可执行动作候选"]
    V -->|uncertain 或低置信度| R["重新观察／报告阻塞证据"]
    C -->|候选非空| A["JEV 问题②：选一个动作候选 ID"]
    C -->|候选为空| R
    A -->|选中且可信| E["输出一个 ActionRequest"]
    A -->|低置信度| R
    E --> W["等待 SDK 执行结果"]
    W --> S
    R -->|新页面证据| S
    R -->|确认为 PLAN 内容缺口| P
```

**谁决定问哪个问题？** 没有模型路由器，也没有“看到某业务按钮就调用某问题”的规则。控制器总是先进入状态确认阶段；回答是 `continue` 才进入动作选择阶段。这是协议顺序，如同“发送动作后必须等读回”，不是按“提交、删除、付款”等业务词分流。同一次 JEV 调用里的问题彼此独立，所以后一个问题不能依赖前一个问题刚给出的答案；这也是两阶段顺序调用的原因。[官方问题组合规则](https://docs.typesafe.ai/primitives)。PLAN 的依赖关系决定当前子目标，SDK 的通用 affordance 决定哪些页面动作物理上可执行；这些都不替 JEV 判断哪个动作能推进目标。

## 两个 JEV 请求，各问一件事

官方接口是 `POST /v1/systemone`，请求 `{state, model, questions}`；Choice 返回 `choice`、`probabilities`、`confidence`。[官方 API](https://docs.typesafe.ai/api)、[Choice 文档](https://docs.typesafe.ai/primitives/choice)。下面的内容和数值仅说明数据形状，不能当业务常量或实测结果。

**① 目标状态：** SDK 每次读回后，JEV 只判断当前目标是否已由页面证明，不选择控件。

```json
{
  "state": {
    "goal": {"id": "g1", "outcome": "新增一条交通费明细", "valueRefs": ["v1"]},
    "expectedValues": [{"id": "v1", "value": "交通费"}],
    "observation": {"revision": "18", "visible": "费用明细菜单：新建费用、选择已有费用"},
    "lastAction": "无"
  },
  "model": "jev-latest",
  "questions": {
    "goal_state": {
      "type": "choice",
      "instructions": "当前 observation 对 goal 的结果是什么？只判断当前目标状态。",
      "criteria": {
        "done": "当前页面有与 goal 对应的完成证据",
        "continue": "当前页面明确显示目标尚未完成，仍可继续操作",
        "uncertain": "当前页面不足以区分已完成与未完成"
      }
    }
  }
}
```

若返回 `answers.goal_state.choice = "continue"` 且置信度足够，控制器进入动作阶段；`done` 只在**当前 SDK 读回**可关联目标时记账；`uncertain` 或低置信度不当作完成，也不盲目重做动作。

**② 下一动作：** 控制器把 SDK 当前可执行动作与当前目标相关的 PLAN 备值编译成候选。每个候选已包含 `operation + target + 可选 valueRef`；JEV 只选候选 ID，控制器取回原始值并组装动作。例子中菜单尚未打开新表单，所以候选只有当前可点的两项：

```json
{
  "state": {
    "goal": {"id": "g1", "outcome": "新增一条交通费明细"},
    "values": [{"id": "v1", "value": "交通费"}],
    "pageRevision": "18",
    "candidates": [
      {"id": "a1", "operation": "click", "target": "新建费用"},
      {"id": "a2", "operation": "click", "target": "选择已有费用"}
    ]
  },
  "model": "jev-latest",
  "questions": {
    "next_action": {
      "type": "choice",
      "instructions": "从当前 candidates 选一个最能推进 goal 的下一动作。",
      "criteria": {
        "a1": "点击当前菜单的“新建费用”，进入新费用表单",
        "a2": "点击当前菜单的“选择已有费用”，选择已有记录"
      }
    }
  }
}
```

```json
{
  "answers": {
    "next_action": {
      "type": "choice",
      "choice": "a1",
      "probabilities": {"a1": 0.94, "a2": 0.06},
      "confidence": 0.88
    }
  }
}
```

于是 Dispatch 输出 `ActionRequest(click, a1 对应的 SDK 句柄, pageRevision=18)`。SDK 读回新表单后**重新构造候选**。若出现“类型”输入控件与多个 PLAN 值，候选可以是 `(input, 类型控件, v1)` 等完整动作；JEV 仍只回答 `next_action`，不生成“交通费”文本。候选限于**一个当前目标和当前页面的活动结构**（例如已打开的弹框或菜单），不按业务名称筛字段，也不把全任务的所有字段与值相乘后一次性送入 JEV。活动结构无法唯一定位、或候选仍过多时如何扩展观察范围，是待验证问题。页面版本变化后旧候选失效。

## 哪些是机械协议，哪些仍需验证

- 机械协议：PLAN 依赖选当前目标；SDK 给可用操作和页面句柄；控制器把候选 ID 映射成类型化动作、等待读回。这些都不按业务词判断“应该点什么”。
- JEV 语义判断：当前目标是否完成、哪个**完整动作候选**最能推进它。Choice 置信度低时不自动执行；`no_match` 是候选为空或恢复后仍无可信动作的控制器状态，不混进动作 Choice。`confidence` 是概率分布集中程度，不是正确率保证。[官方置信度说明](https://docs.typesafe.ai/confidence)。
- 待验证风险：正常一轮状态＋动作需两次 JEV 调用；候选过多时仍可能慢或低置信度。先用真实任务测调用次数、完成率、耗时和成本，再决定是否能安全跳过明确未完成的状态询问，或细分页面局部。不能提前声称此设计必然更快。

## 与官方建议及 jev-ultrafast 的距离

官方文档推荐把判断拆成有边界的 Choice/Score/Noul 问题，再由代码组合结果；同一请求中的独立问题可以并行求值，但 JEV 不生成文本，输入也不是视觉图像。[官方问题原语](https://docs.typesafe.ai/primitives)、[状态格式](https://docs.typesafe.ai/concepts/state)。这些是能力边界，不构成某一种浏览器 Agent 架构的“最佳”认证。

[`jev-ultrafast/model.py`](https://github.com/browser-use/jev-ultrafast/blob/main/jev_ultrafast/model.py) 在一轮请求中同时发送操作 Choice 和每种操作的目标 Choice，代码只消费选中操作对应的目标；[`agent.py`](https://github.com/browser-use/jev-ultrafast/blob/main/jev_ultrafast/agent.py) 观察、选一个动作、执行、再观察。需要输入新文本时它另调小型 LLM。它还把 `DONE`、`BLOCKED` 放进操作候选。本方案沿用“实时动作空间、一轮一个动作、执行后再观察”，但**刻意将目标状态与动作选择分开**，并由 PLAN 预备值；因而不能声称调用次数、耗时或准确率已经与该项目相当。

需要重点实验的差距是两次串行调用与完整动作候选数量。如果候选集膨胀，动作问题应考虑像该项目一样把操作和目标作为同一请求中的独立问题，由控制器只消费相关答案；这仍不能让 JEV 生成缺失内容。是否采用，必须由本项目真实表单的配对结果决定。

当前 [`nextMaterial`](/Users/jianghongjian/Workspace/Code/Maycur/ai-gui-voice-demo/src/server/jev-fill-controller.ts:758) 仍把动作、`complete`、`more`、`no_match` 混在同一 Choice；本图是目标设计，不是当前运行描述。本文件只约束 Dispatch；实际落地前还需用同一任务的 SDK 读回和 JEV 输入输出证明它能自行推进，而不会因低置信度反复退出。
