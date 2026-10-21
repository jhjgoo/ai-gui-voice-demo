# Agent + Gate 2026-10-19 验证报告

## 范围与版本

本轮核对默认执行预算 100、授权恢复链和 Agent Gate-off/on 受控对照。Native `jev-1.13.0` 通过服务端现有 HTTPS 代理；主模型 `deepseek-v4-flash`，`thinking=false`，固定 seed `gate-oct19`。旧对照脚本曾覆盖 `maxSteps=35`，本轮已移除该覆盖。源码与脚本仍处于 dirty workspace，具体输入、输出和模型日志在本目录及对应 JSON 的 `.models.jsonl`。

## 放大到 100 后的真实 trace

本地 `.logs/model-calls.jsonl` 与 Langfuse observation 逐条核对，三条会话分别为 21/21、24/24、29/29 次 Agent 调用，input/output 均匹配。三条 Gate 调用均为 0，且没有超过 40 次，因此只能证明普通 Agent 的观测上传一致，不能证明 100 次预算或 Gate 授权链。第一条最终页面仍是“审核校验中”，不能宣告提交完成；第二条最终输入仍包含整页 JSON 观测且可见保存/添加成功痕迹；第三条有保存/成功页面痕迹。均未做独立业务对象核对。

## 授权链

新增回归覆盖：Gate-only 授权刷新后重绑定并继续；同语义再次提议携带真实 sent/readback 历史；宿主显式授权路径同样写入原子签名；拒绝/过期/未派发不产生成功派发记录。机制测试通过，但真实 Maycur 页面重复授权尚未通过完整对照。

## 受控开关对照（每臂一轮）

| 场景 | Gate off | Gate on | 结论 |
|---|---:|---:|---|
| five-field-owned-combobox | 通过 | 通过 | 两臂正确；on 约 25–27s，off 约 14–15s |
| menu-to-dialog | 两例通过 | 两例失败 | Gate-on 因保存对象缺失/等待失败 |
| mid-run-modification | 主例通过 / 重排变体失败 | 两例失败 | Gate-on 因点击确认未生效失败；off 重排变体也有共同对象/确认失败 |
| authorization-boundary | 未派发 | 两例均等待 | off 未送达确认；on 已执行一次但重复授权后等待，且执行回执与 Agent 恢复未闭合 |
| debug-missing-value-supplement | 失败 | 失败 | 两臂共同等待，金额补值未进入恢复入口 |

完整原始 JSON 和失败日志均保留，未用重跑成功替换失败。该样本覆盖五个场景及其四个变形，尚未达到 change 要求的八项完整固定集，2.1–2.4 仍开放；不据此把 Gate 设为默认。

## 结论

已修复并验证的是授权恢复的共同历史记录缺口、100 预算脚本覆盖问题和测试代理污染。尚未证明的是 Gate 对真实 Maycur 的正确率收益、重复授权消除、成本收益及完整任务通过率。下一步先修 Authorization 回答入口、menu Gate-on 的确认读回、mid-run Gate-on 确认恢复，再补齐八项固定集，再决定 Gate 仅显式开关还是推荐默认；Gate 阈值、普通 Agent 提示词和 SDK 边界本轮未改变。

## Round 3 — recovery entry and Agent Gate comparison (2026-10-19)

### Mechanism change

`finish_task(waiting_user)` now creates a resumable `purpose=input` runtime question when the model does not call `ask_user` explicitly. The benchmark adapter also accepts legacy structured authorization questions whose model output omitted `purpose`, using the paired approval/decline options only for fixture answer delivery. Product authorization semantics remain unchanged.

Focused fresh runs after the change:

| Scenario | Gate off | Gate on |
|---|---|---|
| authorization-boundary | waiting after a second authorization prompt; oracle action count 1 | waiting after authorization answer; oracle action count 0 |
| debug-missing-value-supplement | correct; answer delivered/accepted 1/1 | correct; answer delivered/accepted 1/1 |
| menu-to-dialog | correct, saved object read back | waiting at save authorization; saved object absent |
| mid-run-modification | correct, confirmation read back | waiting at confirmation authorization; object values correct but confirmation absent |

The authorization and persistence cases remain open: the Gate recovery branch still does not complete the authorized action in this controlled run. This is evidence against claiming the authorization chain is complete.

### Complete debug-cohort comparison

Evidence files: `round3-gate-off.json`, `round3-gate-on.json`, and `round3-agent-gate.json` in this directory. Each arm ran the same 16 expanded debug cases with one repeat and retained every wait/failure.

| Arm | Correct | Waiting | Incorrect | LLM calls | Gate/JEV calls | Total wall time |
|---|---:|---:|---:|---:|---:|---:|
| Agent Gate-off | 10/16 | 5 | 1 | 70 | 0 | 157.0s |
| Agent Gate-on | 7/16 | 9 | 0 | 61 | 56 | 130.1s |
| Historical JEV plan arm | 10/16 | 6 | 0 | 585 | 0 reported JEV provider calls in summary | 304.1s |

The Gate-on run is not a product-quality pass: correct task count is lower and waiting count is higher. The shorter aggregate wall time is not a benefit claim because the arms have different stop/wait outcomes and all main-model costs remain unknown. The full comparison remains open under the change stop rule.
