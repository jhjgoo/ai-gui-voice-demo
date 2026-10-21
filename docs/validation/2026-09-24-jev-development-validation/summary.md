# JEV-R5 真实验证摘要

验证日期：2026-09-25。结论：**保留默认 Dispatch A，不采用 B，不提出 C**。

## 受控身份与覆盖

Typesafe `jev-1.13.0` 与 Bocha `bocha-jev-v1` 分别完成固定 debug cohort、固定 seed `task10-r5-debug-20260925` 的 15 组 A/B 配对（各 30 arms）。两次比较的 `dispatch.valid=true`，provider/model 独立记录；主规划模型均为 `deepseek-v4-flash`，thinking 关闭，Chrome、90 秒 arm timeout、repeat=1。每个 pair 复用相同 Task Material，expected state 只供独立 oracle 使用，没有传给模型。

debug cohort 覆盖普通 input、只读 owned combobox、动态/延迟菜单、menu→dialog 保存、同名对象和标签重排、用户补值、lost-result、260+ candidates、授权边界。为用户补值增加了最小通用 fixture `debug-missing-value-supplement`。

## A/B 数字

| JEV provider/model | Shape | 正确/总数 | JEV requests / runtime accepted | JEV input tokens | ReAct recover | 选择概率均值 | margin 均值 | provider confidence 均值 | typed provider error |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Typesafe / `jev-1.13.0` | A | 4/15 | 23 / 20 | 22,077 | 3 | 0.9563 | 0.9126 | 0.9122 | 0 |
| Typesafe / `jev-1.13.0` | B | 2/15 | 14 / 4 | 11,829 | 1 | 0.7846 | 0.5693 | 0.5686 | 0 |
| Bocha / `bocha-jev-v1` | A | 3/15 | 28 / 0 | 6,158 | 28 | 0.6137 | 0.2723 | 0.6137 | 26 `PROVIDER_INPUT_TOO_LARGE` |
| Bocha / `bocha-jev-v1` | B | 3/15 | 125 / 5 | 119,646 | 8 | 0.9559 | 0.9119 | 0.9559 | 8 `PROVIDER_INPUT_TOO_LARGE` |

Typesafe 的 JEV provider 调用为 A 23 次（22,077 input / 1,379 output tokens）、B 14 次（11,829 / 909）。对应 OpenAI-compatible 主规划合计 5,743 input / 984 output tokens，恢复合计 11,853 / 1,401。Bocha 的成功调用为 A 2 次、B 117 次；provider 未返回 output-token usage，表中 JEV input tokens 来自 benchmark 统一请求计数。对应主规划合计 5,720 / 955，恢复合计 140,831 / 13,778。

Typesafe 的 2 个双方正确、可比较时延 pair 中，B 比 A 慢 9.16%；Bocha 的 2 个 pair 中 B 快 20.32%。样本仅 2 对，不能外推。Typesafe B 正确率更低；Bocha 正确率持平但 B 输入 token 激增，并有 8 次 typed oversize。两 provider 均未观察到 HTTP 422、429、5xx 或 CLI timeout；Bocha 的 34 次 typed input-too-large 必须单独计入 provider error。

## 故障实验与修复边界

- async-search 的真实 Typesafe 修复后回归共 4 arms：3 `failed`、1 `waiting_user`，0 个 false `ready_for_submit`；4/4 的独立 `selectedEntity` oracle 仍未满足。通用 finish guard 现基于 SDK `expanded combobox + option` 事实阻止完成，不依赖场景名或控件标签。Agent/JEV 定向测试为 179/179；scripted 模式不走该 finish seam。
- lost-result 的真实 provider 回归 4 arms 均因低置信、0 accepted 而未派发，所以不能作为 sent-unknown 端到端通过证据。通用 gateway-timeout integration 测试证明 execute 已在页面生效而回执丢失时会转换为 typed `uncertain`，JEV 重新观察并对账成功；没有按 benchmark case 名分支。

## 回归结果

- 7 个计划定向 Vitest：7 files、297/297 tests 通过。
- `jev-mode.spec.ts` + `jev-observation.spec.ts`，系统 Chrome：13/13 通过。前者是 UI/协议 mock；后者是真实浏览器+SDK，不包含真实 provider。
- `rtk npm test`：55 files 通过、1 skipped；903 tests 通过、5 skipped。
- `rtk npm run build`：tsc、Vite、IIFE、build-output 2/2 通过；只有既有 chunk-size warning。
- `rtk npm run test:e2e`：145 passed、4 skipped、0 failed，3.9m。

原始报告和 JSONL 保存在本目录；汇总与失败索引不复制 raw model I/O。失败分类见 `failure-index.json`。
