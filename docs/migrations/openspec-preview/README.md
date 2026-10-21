# OpenSpec 迁移示范（非正式规格）

此目录只演示历史JEV方案如何拆成OpenSpec变更包，未在当前项目启用OpenSpec，也不声明产品已满足规格。

- 来源：[参数业务价值方案](../../superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)中的“对象关系与可信进度”。
- [proposal](./openspec/changes/jev-object-progress-evidence/proposal.md)：为什么改、边界、能力。
- [spec delta](./openspec/changes/jev-object-progress-evidence/specs/jev-dispatch/spec.md)：可判定行为。
- [design](./openspec/changes/jev-object-progress-evidence/design.md)：源码作用点与取舍。
- [tasks](./openspec/changes/jev-object-progress-evidence/tasks.md)：带验证的未完成任务。
- [候选config](./openspec/config.yaml)：默认schema加项目约束。

本示范目标目录没有JEV主规格，使用ADDED；正式迁移时先查基线，相同Requirement已有定义须改用MODIFIED并携带完整更新块。示范不产生运行期schema，不改任何JEV请求。

校验方式：将本目录的`openspec/`复制到临时演练根目录，执行`openspec validate --all --strict --no-interactive`。记录见[演练结果](../openspec-preview-validation.json)。校验通过只说明OpenSpec结构可识别。
