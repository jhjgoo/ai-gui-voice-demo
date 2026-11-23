# RUN-20261117-001 项目质量审计

目标是识别当前项目的重复设计、遗留代码、文档漂移、测试证据缺口及自主开发治理问题，交付有定位依据的整改建议。

- 对象为当前工作树，起始 HEAD 为 `247a6e50e529cc14a64db43ba8bf6a695a615e21`。已有大量未提交改动，不能把 HEAD 当作完整源码身份。
- 授权为只读审计、静态检查和报告。没有实施产品修改、删除历史证据、修改 CI、运行真实模型或访问真实业务数据的授权。
- 当前阶段为报告完成。四个分区均返回结果，主执行者交叉复核后写入 `REPORT.md`。
- 完成条件为每个分区均有结果，重要发现有来源及反证核验，建议区分机械检查与人工决定，明确未覆盖范围。
- 静态扫描入口为 `static-audit.py`，原始结果保存为 `raw/static-audit.json`。扫描仅产生候选，不能独立证明死代码或文档语义错误。
- 唯一合成者为当前主执行者。最终报告写入同目录 `REPORT.md`。

执行顺序沿 Investigation。

1. Route through the **how** skill. 分区读取实际入口与消费者。
2. Throughput checkpoint. `n/a, read-only investigation`。
3. Produce the investigation output. 合成证据、优先级、取舍及建议。
4. Apply the **unslop** skill to the reply. 核对表达和未验证范围。

Swarm 阶段 Frame、Fan out、Aggregate、Report 均完成。
