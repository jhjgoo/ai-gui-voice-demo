# 百炼 Qwen3.8-Flash 接入依据

2026-10-15。只记录本次 Agent 模型接入所需的官方接口合同；产品效果以本项目验证报告为准。

| 结论 | 官方来源 | 本项目取舍 |
|---|---|---|
| 调用模型 ID 为 `qwen3.8-flash`。模型页列出函数调用和结构化输出能力。 | [Qwen3.8-Flash 模型页](https://docs.bailian.console.aliyun.com/zh/model-studio/qwen3-8-flash.md) | 精确加入 Agent 模型白名单；不凭能力声明推断填单正确率。 |
| Chat Completions 可使用 OpenAI 兼容接口，通用基地址为 `https://dashscope.aliyuncs.com/compatible-mode/v1`；业务空间可配置自己的端点。 | [OpenAI 兼容接口](https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-api-via-openai-chat-completions.md) | 用已有 `ChatOpenAI`，服务端 `DASHSCOPE_BASE_URL` 可覆盖。 |
| Qwen 混合思考通过请求参数 `enable_thinking` 开关；该参数不属于 OpenAI 标准字段。 | [深度思考](https://docs.bailian.console.aliyun.com/zh/model-studio/deep-thinking.md) | 将运行的 boolean `thinking` 映射为 Qwen provider 的 `modelKwargs.enable_thinking`，不影响其他模型。 |
| 兼容接口支持工具调用；模型能否稳定遵守本项目 `agent_decision` 契约还须实际测量。 | [Function Calling](https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-function-calling.md) | 保留原 Agent ReAct 和工具调用路径；不增加文本兜底。 |
| 文档介绍 JSON Object/JSON Schema 结构化输出。 | [结构化输出](https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-structured-output.md) | 当前生产 Agent 使用工具调用；本次未采纳 JSON Schema 请求格式。 |

本次研究按 `research` 技能原应委托后台代理；代理启动遇到容量错误，改由主线程直接核对官方文档。接入与实测见 [验证报告](../validation/2026-10-15-qwen38-agent-model/REPORT.md)。
