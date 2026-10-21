# Design（迁移示范）

## Context

业务动机见proposal；规范行为见spec delta。现有TaskMaterial、intentBindings、goalDispatches、journal和读回接口可复用，不创建第二套进度引擎。

## Goals / Non-Goals

把可信对象事实投影给JEV，并确保其不会放大模糊匹配结果。不改Gate、普通Agent提示词、SDK业务职责或模型采纳阈值。

## Decisions

- 先检查`src/server/jev-fill-controller.ts`的`intentHasReadback`及`nextMaterial`相关投影。已确认绑定上的读回与无绑定的标签匹配分开处理；无绑定不能靠业务词表补猜。
- 对象未确认时提供候选及结构归属供定位/观察；未确认不做所有动作的前置否决。
- 使用现有绑定/值版本/文档新鲜度关联进度；模型只看必要语义事实，完整校验身份留宿主。
- 将读回机制修复与“显式进度是否改善模型决策”分成两层实验。参数对照双方共享已修复机制，避免混淆因果。

## Risks / Trade-offs

- 保守标记可能增加观察次数：同时测正常单对象和明确绑定场景，不能全拒绝追求零错写。
- 页面缺少对象身份：记录具体缺失，先验证通用观察能力，不加费用/法人等定向分支。
- 进度投影可能增加输入：测总成本及返工，不只测字节。

## Migration Plan

首项任务冻结实际工作区基线；修改限定JEV路径，复用已有测试与观测。参数候选无收益时不采用，但不退回已证明错误的对象匹配。新进度契约须由对应层次证据支持后才同步主规格；部分完成仍保留active change。
