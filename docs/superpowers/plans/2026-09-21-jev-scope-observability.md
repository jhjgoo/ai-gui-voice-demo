# JEV 范围与观测优化实施记录

用户已批准 `docs/validation/2026-09-21-jev-scope-langfuse-investigation.md` 的方案并要求开始优化。沿当前分支增量实施，保留既有未提交改动，不打包提交。

- [x] 候选共享结构、各层预算诊断、必要时一次有界范围选择、独立高置信字段采用及测试。
- [x] Langfuse 根节点生命周期、事件 IO、内容采集开关、可读结果及测试。
- [x] AgentCore 集成、真实 API 合成验证、Langfuse 远端 IO 与根节点回读。
- [x] 独立审查、适当全量回归、顺序构建和 E2E、更新测试证据。

边界：保留 180 候选／128 KiB 限制；原始值和身份不静默裁剪；完整观察执行授权／歧义检查；不得用降低置信阈值提高采用率。真实验证仅合成任务，不操作用户业务单据。失败 payload 原始内容未保存，不伪称已经定位历史具体膨胀字段。

API：controller diagnostic 可携带 input/output（敏感内容须由 observer 统一按 capturePrompts 策略处理），details 仅安全计数。ModelObserver 新增 finish({input?,output?}) 终结根节点；兼容现有 flush 调用但禁止每次事件重复 root。根任务负责 AgentCore finish 和解码后的决策记录集成。

完成证据：[范围与观测验证](../../validation/2026-09-21-jev-scope-observability.md)。612 单元通过、127 浏览器通过、构建通过；三条 JEV session 远端回读确认 root 唯一及 IO。七类真实 API 合成对照正确性通过，速度／成本目标仍未证明。
