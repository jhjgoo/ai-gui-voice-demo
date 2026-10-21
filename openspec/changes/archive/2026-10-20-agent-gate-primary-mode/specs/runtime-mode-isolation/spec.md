# runtime-mode-isolation Delta

## MODIFIED Requirements

### Requirement: Normal agent remains ReAct

普通 `agent` 模式 SHALL 作为通用填单主路径，并保留服务端 ReAct 推理与工具循环。它可共享完整页面事实、动作索引、机械执行及结果关联，MAY 使用独立 Gate，但 MUST NOT 被强制套入 JEV 的 PLAN/Dispatch、局部候选阈值或 JEV 专用计划结构。

#### Scenario: 普通 Agent 使用共享执行
- **WHEN** mode 为 agent，且一个动作通过共享页面执行通道派发
- **THEN** 动作决策仍来自普通 Agent 路径，不要求先创建 JEV PLAN，也不以 JEV 的置信门槛替代 Agent 决策。

#### Scenario: Agent uses Gate
- **WHEN** mode 为 agent 且 gateEnabled 为 true
- **THEN** Agent 决策仍是 ReAct；页面动作先经独立 Gate，再由 SDK 机械执行。

### Requirement: JEV dedicated plan and dispatch

`jev` 模式 SHALL 保留为实验路径，用于复现和继续研究其专用 PLAN/Dispatch 协议；它不再是通用填单推荐主路径。其已知缺陷和开放任务 SHALL 保留在历史 change 中，不得因产品推荐变化而删除证据或勾选未验收项。

#### Scenario: PLAN 或恢复发生错误
- **WHEN** JEV PLAN 无进展、失败或用户回答需要分类处理
- **THEN** 按 JEV 恢复契约停止、询问或修订材料；不能把错误吞入普通 Agent 循环并宣称 JEV 自主完成。

#### Scenario: JEV experimental entry selected
- **WHEN** 用户显式选择 `jev` 模式
- **THEN** 该运行按实验路径记录，不作为通用填单推荐路径或 Agent+Gate 对照结论。
