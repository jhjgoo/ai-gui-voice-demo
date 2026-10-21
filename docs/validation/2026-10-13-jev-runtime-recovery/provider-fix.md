# Provider 输入超限分类与参数投影诊断

已实施 **provider 分类与非敏感详情**；**未采纳去除节点 actions 的投影候选**。原生和博查的原请求仍超限，本修复不宣称已解决大型页面输入预算。没有修改 agent、PLAN、observer、SDK，没有提交或重启，没有在用户业务页面执行动作，也没有调用阿里模型。

## 实施与合同

唯一产品修改是 `src/server/jev-client.ts`：

- 原生 HTTP 400 / `detail.error_type=max_tokens_exceeded` 与博查 HTTP 422 / `detail.code=token_budget_exceeded` 分类为 `PROVIDER_INPUT_TOO_LARGE`。
- 既有 401/403 配置错误、422 校验数组 too_long/string_too_long、413 大小、429 限流、503 不可用及 caller cancellation 保持原分类。输入超限不新增自动重发。
- `JevProviderError.details` 可选。HTTP 错误提供 `httpStatus`，只允许 `providerCode` 白名单、`budget:'expanded_input_tokens'`、非负安全整数 `countedTokens/limitTokens` 和布尔 `countComplete`。已支持代码白名单为 max_tokens_exceeded、token_budget_exceeded、too_long、string_too_long、too_short。
- 不保留消息、input echo、认证头、URL、原始响应体或任意 provider code 字符串。错误 message 仍为固定 `Jev evaluation failed`。纯超时/transport 异常可以没有 details。
- 新 details 形状已通知 runtime 实施者；异常交 PLAN、有限恢复及 observer 集成由其独立实现，本报告不假定已经接通。

## 先真实复放再决定投影

输入冻结自 `local-today.jsonl` trace `af77800b-e927-4400-bccd-d9e6289cc64d` 的参数题 callIndex 9。`provider-projection-inputs.json` 保存完整 original/candidate 及各自 hash。候选只删除 `state.page.nodes[*].actions`；脚本还原 actions 后与原始 deepEqual，questions/所有节点/身份/row/value/state/choices/关系与完整候选列表均未变，oracle 未放进模型输入。

| 配置 | 次数 | 实际结果 |
| --- | ---: | --- |
| 博查原始 | 1 | HTTP 422，counted_tokens=34194，limit=32768 |
| 博查仅去 actions | 3 | 均 HTTP 422，counted_tokens=33610，limit=32768 |
| 原生仅去 actions | 3 | 均 HTTP 200，但全部选择 decline，未给出目标出发地动作 |

请求 UTF-8 字节由 5253 降至 4804（449 字节）。博查两种结果均 `count_complete=false`，所以上述计数是服务端已计部分，不冒称完整展开输入准确减少了 584 tokens。原生没有执行任何候选；拒选是保留的实际语义结果，不能当页面操作成功。本实验没有对原生原输入新增完整配对，因此也不把原生拒选归因为删 actions 导致的回归。

主线在收到这些结果后明确同意不采纳该候选。`src/server/jev-local-dispatch.ts` 及其原测试文件哈希与本轮 before 完全一致。投影新测试曾在原实现失败，随后因候选未采纳从执行测试移出，原文保留于 `rejected-projection-test.ts.txt`，原 red 日志保留；这是撤回未采纳方案，不是删断言让产品需求变绿。没有继续删节点/候选、裁结果整页、改选择算法或业务词规则。

全部真实诊断输出见 `provider-projection-replay.jsonl` / `.log`，脚本 `provider-projection-replay.mjs`。API key 通过 Node env-file 读取 `.env`，未输出凭证。

## TDD 与最终产品复放

- `provider-red.log`：9 failed / 82 passed。8 个 provider 新断言复现错误分类/缺安全详情；1 个投影断言复现候选尚未实施。
- `provider-green.log`：client 41 + 原 Dispatch 49，共 **90 passed**。覆盖两个实际错误形状、白名单详情、任意字符串/无效数值拒绝、无 JSON 的 HTTP 状态保留及既有响应/分类/取消行为。
- `provider-typecheck.log`：`npx tsc --noEmit` exit 0。
- `provider-product-replay.json` / `.log`：用最终真实 `createJevEvaluator` 原样复放已冻结的原生结果题及博查参数题，2/2 正确分类，没有变更输入或执行页面动作。原生输出 details `{httpStatus:400,providerCode:max_tokens_exceeded}`；博查输出 details `{httpStatus:422,providerCode:token_budget_exceeded,budget:expanded_input_tokens,countedTokens:34194,limitTokens:32768,countComplete:false}`。

这 2 次产品复放证明 **分类及详情** 正确，不把仍然发生的 provider 超限计为模型成功。原生结果题整页未改。进一步缩减大型页面或调整 provider 预算必须有独立依据，本轮没有实施。

文件前后 SHA-256 在 `provider-fix-hashes.json`。本子任务没有重复全仓回归，主线统一对并行合并后的版本运行最终工程检查。
