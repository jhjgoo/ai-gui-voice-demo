# Agent/Gate 共享动作生命周期协议验证（2026-10-20）

## 目的

验证 JEV 历史错题提炼出的共享协议是否覆盖普通 Agent、Gate-only 授权恢复、宿主显式授权恢复和未知结果：规范动作身份、真实派发记录、可恢复问题绑定、独立读回。随后用同一固定 debug 集比较 Gate-off/on。

## 机制回归

命令：

```bash
npx vitest run tests/jev-common-gate.test.ts -t 'unknown dispatch|shared dispatch record|consumes a Gate-only approval once'
npx vitest run tests/jev-common-gate.test.ts tests/jev-action-gate.test.ts tests/agent.test.ts tests/runtime-protocol.test.ts tests/page-runtime.test.ts
```

结果：定向共享协议 4/4 通过；Agent/Gate/JEV 定向集合 254/254 通过；`npx tsc --noEmit` 通过。

覆盖的旧错题回归：

- Gate-only 授权后留下签名、真实 `dispatch/effect` 和读回 observation 引用；
- 普通授权恢复仍写入同一派发记录；
- 派发超时保留 `dispatch=unknown`，没有伪造 `not-sent` 或读回；
- 同一动作换 document 后不继承旧签名/历史。

## 完整 Gate 开关对照

固定参数：debug cohort 全部 16 个场景，seed `gate-shared-20261020`，`shared-agent`，默认预算 100，`deepseek-v4-flash`，thinking disabled，Chrome，timeout 120s；两轮只改变 `gateEnabled`。

| 指标 | Gate-off | Gate-on |
|---|---:|---:|
| 场景数 | 16 | 16 |
| 正确完成 | 12 | 6 |
| incorrect | 2 | 1 |
| waiting_user | 2 | 9 |
| Agent 调用 | 71 | 63 |
| JEV Gate 请求 | 0 | 55 |
| 总耗时 | 152.7s | 136.1s |
| 已知 JEV 费用 | 0 | 0.002625756 USD |

Gate-on 的较短总耗时不能解释为收益，因为等待和未完成比例更高。

Gate-off 未通过：

- `mid-run-modification@objects-reordered`：ready_for_submit 但独立 oracle 不符；
- `unknown-dispatch-result`：ready_for_submit 但 oracle 不符；
- `unknown-dispatch-result@lost-result`、`@labeled-lost-result`：等待未知结果。

Gate-on 未通过：

- `two-object-create`：等待；
- `menu-to-dialog`：失败；`@non-button-menu-item` 等待；
- `mid-run-modification` 及重排变体：等待；
- `unknown-dispatch-result` 三个变体：等待；
- `large-candidate-set`：等待；
- `authorization-boundary`：等待。

原始结果及模型日志：

- [`gate-off-20261020-shared-protocol.json`](./gate-off-20261020-shared-protocol.json)
- [`gate-on-20261020-shared-protocol.json`](./gate-on-20261020-shared-protocol.json)
- 对应 `.models.jsonl` 文件保留完整调用记录。

## 判定

共享协议的机制层回归通过，但完整业务对照仍未通过。Gate-on 正确率低于 Gate-off，且等待显著增加；任务 1.3b 只完成机制部分，任务 2.1–2.4 保持开放，不能把 Gate 设为默认。下一轮应先针对 Gate-on 的授权恢复、保存读回和未知结果等待逐项定位，不改变阈值或绕过 Gate。

## 协议收紧后的复跑（r2）

规范签名随后补入预期效果参数，因此 10/20 首轮完整对照不作为当前版本证据；本轮使用同一参数集合重新执行，结果如下：

| 指标 | Gate-off | Gate-on |
|---|---:|---:|
| 场景数 | 16 | 16 |
| 正确完成 | 12 | 6 |
| waiting_user | 4 | 10 |
| Agent 调用 | 70 | 65 |
| JEV Gate 请求 | 0 | 56 |
| 总耗时 | 151.3s | 139.3s |
| 已知 JEV 费用 | 0 | 0.002679054 USD |

Gate-off 等待：`mid-run-modification@objects-reordered`、三个 `unknown-dispatch-result` 变体。Gate-on 等待：`two-object-create`、`menu-to-dialog` 两个变体、`mid-run-modification` 两个变体、三个 `unknown-dispatch-result` 变体、`large-candidate-set`、`authorization-boundary`。

当前版本原始结果和模型日志：

- [`gate-off-20261020-shared-protocol-r2.json`](./gate-off-20261020-shared-protocol-r2.json)
- [`gate-on-20261020-shared-protocol-r2.json`](./gate-on-20261020-shared-protocol-r2.json)
- 对应 `gate-*-20261020-shared-protocol-r2.models.jsonl`

该复跑仍未通过完整任务 stop rule：Gate-on 正确率低于 Gate-off，等待数为 10/16。共享协议机制回归通过，但 Gate 仍只能保留为显式开关，不能设为默认。
