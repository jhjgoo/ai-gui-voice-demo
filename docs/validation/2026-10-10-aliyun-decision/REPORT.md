# 阿里云决策模型接入与实测（2026-10-10）

已接入可选 provider `decision-model-preview`，工程与协议检查通过；当前局部工具循环未通过真实模型验收，不改默认 provider、不据此关闭 JEV 完整优化任务。

## 实现和依据

依据阿里云[决策模型 API](https://help.aliyun.com/zh/model-studio/decision-model-api)与[地域端点文档](https://help.aliyun.com/zh/model-studio/regions)。默认北京 trial `/compatible-mode/v1/systemone`，支持 `ALIYUN_JEV_BASE_URL` 覆盖为业务空间端点；服务端 `DASHSCOPE_API_KEY` 已写本机忽略文件 `.env`，不进入浏览器/报告。类型与前端下拉、Runtime run.start、AgentCore provider 可用性和独立凭据端点已贯通。

复用既有 Choice/Noul/Score 校验。只有阿里云缺省 output_tokens 时归一为0，缺失 input_tokens/负数/null仍拒绝；保留 request_id、latency_ms、原始概率与confidence。费用未知，不套用 Typesafe 价格。保留 Typesafe 的服务端模型别名配置。普通 Agent ReAct、PLAN/Dispatch提示词、SDK页面执行和Gate策略未调整；新局部工具循环仍未接在线入口。本次仅让已有在线 JEV/Gate evaluator 可以选择新 provider。

## 版本与工程证据

工作区已有大量未提交变更，本次边界以 `before.tar.gz`/`before.json` 为准；最终版本见 `after.json` 和 `implementation.diff`，不是 HEAD 全量差异。API key不在这些快照中。

- 红测：`red.log` 9失败、`red-runtime.log` 4失败；`alias-red.log` 单独捕获新增枚举误拒服务端别名的问题，已恢复兼容。
- 最终 `npm test`：1261通过、5跳过，见 `unit-final.log`。
- 最终 `npm run build`：类型检查、两种Vite构建与2个构建产物测试通过，见 `build-final.log`。
- 构建SDK模型选择→run.start：博查/阿里云2/2通过，见 `ui-e2e.json`。此项使用受控网关，不冒充真实模型验收。
- 独立 provider reviewer 未发现阻塞缺陷；指出benchmark帮助仍要求Typesafe key，已改成所选provider key。审查未执行真实模型测试，不能替代下面实测。

## 真实调用与工具路由

本轮60次阿里云调用：连通性1次、固定工具题30次、Noul/Score各1次、真实SDK测试27次；全部有效返回实际模型decision-model-preview，输入共41300 tokens，费用未知。原始证据：`connectivity.json`、`live.jsonl`、`sdk-live-wire.json`；汇总 `accounting.json`。无需代理，未出现451。

冻结既有 development.json 的10例×3；不修改题目、选项、阈值。采用规则沿用工具路由所选概率≥0.70且领先差≥0.20；动作参数≥0.80。confidence与所选概率不同，保留原值，不将两者互换。

| 固定场景 | 三次消费结果 | 是否符合预期下一工具 |
| --- | --- | --- |
| 输入前 | execute_action | 3/3 |
| 输入后已满足 | execute_action | 0/3，重复提议 |
| 下拉选择前 | execute_action | 3/3 |
| 下拉选择后 | 低置信弃权 | 0/3 |
| 静态入口点击前 | 低置信弃权 | 0/3 |
| 入口点击后标题出现 | execute_action | 0/3 |
| 真实表单入口点击前 | 低置信弃权 | 0/3 |
| 真实表单已打开 | execute_action | 0/3 |
| 点击无变化 | execute_action | 3/3，允许合法重试 |
| 加载中 | 低置信弃权 | 0/3 |

直接下一工具匹配9/30；这是开发集诊断，不是自然语言任务准确率。此前同输入原生21/30、博查21/30，模型失败组成不同；不据此推导整体供应商优劣。30道题请求耗时中位132.8ms，provider latency_ms中位70.45ms；原生历史使用代理，网络不同，不能据此量化模型加速收益。

Noul简单事实返回0.83，Score返回2且完整分布/legend通过校验。三种原语可调用不代表复杂结果判断已校准。

## 真实 SDK 边界

`JEV_LOCAL_LIVE=1 JEV_LOCAL_MODEL=decision-model-preview` 的冻结PLAN→局部Dispatch→真实SDK→第二轮测试，四类各3次，完整0/12（`sdk-live.json`）。

- 输入3次：首次实际输入007且独立DOM读回正确；第二轮再次提议同一输入，未执行第二次提议。
- 下拉3次：首次真实选中opaque-b；第二轮工具选择低置信而停止。
- 静态入口3次、真实表单入口3次：第一轮工具路由低置信，尚未点击。

此测试限定两轮，不能代替允许中间观察的完整自主循环；它验证冻结PLAN局部边界，不含自然PLAN和真实业务页面。未将HTTP成功、协议成功或首动作正确算成完整任务成功。Noul实验采纳规则未默认启用，未测远端Langfuse回读。

## 结论与后续

任务4.4的provider集成与对比出口达成，保留为用户可选项。当前证据不支持用阿里云替换默认决策模型来解决重复动作/低置信问题；2.6/2.7/3.1/3.2/4.1～4.3继续开放。下一步仍需沿独立局部意图、可观察终点和工具题意做受控对照，先修复完成后仍选择执行的判断，再验证自然PLAN及允许观察的完整循环；不能通过进一步降低门槛把这些失败变成通过。

## 本地交付状态

本轮开始时8000/5173无监听服务。完成验证后通过项目原有`npm run dev`启动AgentCore、SDK构建watch与Web；`service-start.json`和`service-health.json`记录进程及健康检查，两端HTTP200，agentAvailable/jevAvailable均为true。刷新Runtime后可选阿里云模型；没有修改默认provider。配置密钥保存在忽略的`.env`（0600），改动文件和文本证据扫描未发现密钥。健康检查只证明服务可用，不代替真实任务闭环或远端Langfuse验收。

OpenSpec strict校验与迁移检查通过；仅4.4完成，当前8/15。迁移快照保留原README/TCO，未删除历史文档。
