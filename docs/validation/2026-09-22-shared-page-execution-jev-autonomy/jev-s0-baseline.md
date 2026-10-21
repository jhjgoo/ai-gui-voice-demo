# JEV-S0 可比基线

## 冻结对象

- 基线源码来自开始实施 JEV-S0 前的工作区快照，Git HEAD 为 `45e81e49f541c5ede9d9dece43adc36d1bb48516`。
- 快照包含当时的 tracked dirty diff 和 17 个相关未跟踪源文件哈希，不包含 `.env`、运行日志、凭据或 API key。
- 源码快照 SHA-256：`91ef6428d96865c311ea171c228e5b94da03e76abc7c82bf1fb66083810594ed`。
- SDK bundle SHA-256：`48e6d87753c9f02af9dc4d5e4ac00b3d349657657d171d9b07f229df975659f0`。

## 基线执行

使用冻结源码中的既有五字段用例和独立 Chrome/SDK 桥接执行 `--dry-run`：

- 浏览器：Chrome 153.0.8010.53
- 用例：`chinese-five-field-owned-combobox`
- 完成：1/1
- 独立页面状态判定：正确
- 动作 wall time：1108.905 ms
- 模型调用：0（dry-run）
- 报告 SHA-256：`3817646a1a13faa9d69533061b3ee312dfeed3f792b30a496e045cf8f0994fc1`

本结果只证明冻结 SDK 桥接和独立页面状态 oracle 可复现，不证明 Agent 或 JEV 的准确率、时延与成本收益。真实模型对照继续使用 `deepseek-v4-flash`、thinking disabled、120000 ms timeout，并完整统计所有 LLM/JEV 请求。

## JEV-S0 新增判定基础

- `MeasuredRun` 将 `correct`、`failed`、`unsupported`、LLM 次数、JEV 请求数、JEV 动作数、时延和费用分开统计。
- JEV 只确认已有页面值时 `jevActions=0`，不计入 autonomous correct。
- 任一费用未知时总费用保持 `null`，同时单独报告已知费用，避免把未知误算为零。
- 请求到决策、派发结果和回读按 request ID 关联；缺少 decision ID、结果状态或 readback 时报告 incomplete。
- 场景目录固定九类：五字段、多对象、级联、异步搜索、菜单弹层、中途修改、未知派发、大候选和授权边界；expected state 只供测试进程读取。

