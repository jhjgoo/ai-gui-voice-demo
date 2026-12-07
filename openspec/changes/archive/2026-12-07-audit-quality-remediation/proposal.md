# Proposal

## Why

用户要求合并项目质量与现代前端审计，并修复核实的问题，优先完善规则和开发/测试流程。现有文档入口漂移、验证缺口及 Runtime/UI 异常使自主开发难以用同一版本证据判断完成。

## What Changes

- 合并两份审计，保留原编号及原始证据；撤回未经证明的 P0 分母错误、脏树即不可信及规则数量认知上限断言。
- 先统一当前入口、冻结迁移证据、规则执行索引和可复跑的本地/CI 确定性质量入口。
- 修复日志泄露、双重异常无回执、迟到回执、Adapter 路径和停止位置语义。
- 修复原生模态协作、隐藏、焦点、标签及重复定位调度。
- 清除正式入口不可达的旧 JEV 状态和无消费者实现，保留有用途的实验与历史证据。
- 校正真实模型完成 oracle、退休已替代测试，补脚本生命周期回归。
- **BREAKING** 内部批结果允许异常时 observation 为 null；停止位置统一为零基索引。无法闭环的历史 candidate 消息退出正式 Runtime 协议；版本同时交付服务端和 SDK。

## Capabilities

### New Capabilities

无新增产品模式。

### Modified Capabilities

- `page-observation-execution`：明确批次异常回执、停止索引及 Adapter 故障边界。
- `acceptance-evidence`：确定性默认门禁及浏览器行为判定要求。
- `sdk-bootstrap`：日志安全投影覆盖原始观察、动作和自由文本异常。

## Impact

影响 SDK、共享协议、AgentCore、实验投影、前端组件、测试、脚本和治理文档。沿用 M2C/M2D、TCON-DOM/ACT/UI/RUN/CTX/PROJ/JEV/GATE 既有编号。普通 Agent ReAct、默认 baseline 和 JEV/Gate 暂挂决定不变。不升级模型、不执行付费 provider 或生产业务、不部署、不提交 Git。
