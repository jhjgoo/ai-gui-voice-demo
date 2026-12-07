# 实施与验证记录

本轮沿 `preserve-active-calendar-projection` 实施通用区域观察和普通 Agent 有界投影。只使用本地确定性模型替身；真实模型、Langfuse 新调用和原业务页面复验未执行。默认开关保持关闭，不重启日常服务，不提交。

## 当前结论与版本

机制实现、定向验证及完整确定性门禁通过。旧投影在大页面中按周拆开日历；启用新投影后，预算内的活动区域一次保留全部当前可执行目标及只读上下文。SDK 根据通用 DOM 结构提供事实，不按站点、业务词、固定日期或组件 class 判断日历；原共享动作索引和执行能力保持不变。

本轮可以确认受控页面的候选完整性、预算降级、旧引用拒绝和独立字段读回；还不能确认真实模型误选率下降或原业务耗时改善。真实模型、原业务复验与默认采纳继续由 change 第 5 组任务跟踪。

完整门禁运行于 2026-11-23 20:49:28～20:54:18（Asia/Shanghai），基线 HEAD 为 `9814d04313c06dad687f9b6ecdea0d9713e8e76d`，Node 为 `v26.10.0`。交付包含未提交改动，不能只用 HEAD 代表测试版本：[门禁清单](gate-01/manifest.json)记录 310 个输入文件 SHA-256、实际命令和确定性环境；运行期间输入变更为 0，未执行步骤为 0。[保全清单](gate-01/preservation.json)核对复制日志及 P0 报告哈希，并记录 16 个构建产物哈希。此后的修改仅为报告、TCO 和任务状态，文档补验单列。

## 执行结果

| 验证 | 实际结果 | 原始证据 |
| --- | --- | --- |
| Agent、投影及共享索引定向单元 | 6 文件、224/224 通过 | [最终定向日志](agent-green-targeted-04.log) |
| 最终浏览器定向 | Chrome 22/22 通过 | [日志](targeted-browser-01.log)、[退出码](targeted-browser-01.exit) |
| 完整门禁：类型 | 两套 TypeScript 配置通过 | [日志](gate-01/typecheck.log) |
| 完整门禁：文档与规格 | 文档入口 9 项、迁移单元 7 项、当时链接 918 条；规格 16 项通过 | [文档](gate-01/docs.log)、[规格](gate-01/specs.log) |
| 完整门禁：单元 | 71 文件通过、1 文件跳过；1572 通过、7 跳过 | [日志](gate-01/unit.log) |
| 完整门禁：构建 | 标准包及 IIFE 构建通过，2 个产物测试通过 | [日志](gate-01/build.log) |
| 完整门禁：浏览器 | Chrome 228/228 通过 | [日志](gate-01/e2e.log) |
| 完整门禁：P0 | 6/6 任务完成，17/17 机械动作成功，10 次点击无误点；全部既定门槛通过 | [报告](gate-01/p0-dom-benchmark.json)、[日志](gate-01/p0.log) |

最终定向命令：

```sh
npm test -- tests/model-projection.test.ts tests/context-projector.test.ts tests/agent-compact-action-space.test.ts tests/agent-page-projection-variant.test.ts tests/agent.test.ts tests/page-action-index.test.ts
npm run test:e2e -- tests/e2e/agent-active-region.spec.ts tests/e2e/interaction-region-boundaries.spec.ts --output docs/validation/2026-11-23-active-calendar-projection/implementation/targeted-browser-01-artifacts
npm run verify:contract
```

三次命令退出码均为 0；定向单元退出码在日志末尾。最终门禁重新覆盖相同测试及其最终源码身份。共享协议此前 121 项、补充失效引用后 Runtime 74 项通过，原始记录保留在本目录，均被最终门禁覆盖。

7 个单元跳过中，5 个依赖 `RUN_REAL_LLM=1`，本轮未运行；另 2 个产物测试按约定在构建步骤执行并通过。保留构建包超过 500 kB 的警告、规格长条款提示、颜色环境变量警告及迁移检查原有 `testing/TCO.md` 历史身份未验证提示；本轮未将它们包装为已解决。P0 使用确定性模型替身且区域开关关闭，只证明原工程门禁，无新旧性能比较。

## 合同与消费者核对

| 设计矩阵 | 对应验证与边界 |
| --- | --- |
| C1 完整候选 | `agent-active-region.spec.ts`：120 背景控件、42/84 日期及导航，实际 DOM 经 Runtime→Agent→SDK；未修改 DOM 语义的已安装 AntD 组件也通过 |
| C2 新观察与旧引用 | Agent 定向和浏览器覆盖开始/结束、切月、关闭重开及接管；旧句柄不派发 |
| C3 通用结构 | Portal 双面板、内联 grid、原生 dialog、安装组件；英文/中文、域名及 class 变形；边界测试另覆盖 frame、shadow、嵌套 popover |
| C4 独立结果 | 错误日期即使执行成功也不能满足实际字段读回，纠正及跨月选择另验；禁用状态与歧义 owner 不升级成能力或归属 |
| C5 明确预算 | `model-projection.test.ts` 覆盖 100/101 目标、32 KiB 边界、同优先级合计超预算、长上下文与子范围降级；不静默截取后声明完整 |
| C6 消费者与兼容 | 协议接受缺少区域字段的旧观察；共享索引不插入 context；默认关闭及 baseline/candidate 正交；完整门禁回归普通 Agent、JEV、Gate、scripted 和 IIFE |
| C7 真实采纳 | 未执行。脱敏历史输入见上层目录；真实模型、原业务、Langfuse 新旧对照与性能采纳不由上述确定性结果替代 |

普通 Agent 在创建运行时冻结独立开关，并在恢复时保留。关闭开关不消费区域描述；JEV/Gate/scripted 沿原投影与执行入口。区域预算为累计 100 个可执行目标、32768 UTF-8 字节；超限保留目录并降级检查，无法细分时请求用户协作。预算针对区域，不能宣传为整个 Prompt 的全局硬上限。

兼容方向：新版服务端接受旧 SDK 观察；旧服务端严格 schema 可能拒绝新版 SDK 元数据。部署必须先升级服务端，再加载新版 IIFE；回滚旧服务端前先停发新字段或配套回滚 SDK。`AGENT_ACTIVE_REGION_PROJECTION` 仅值为 `enabled` 时启用，默认及未知值关闭。本轮没有核对日常服务实际加载版本，不宣称已在日常入口生效。

## 红例与中间失败

旧投影省略活动日历的红例见 `red-model-projection.log`；新协议与 Runtime 尚不支持区域的红例见 `red-protocol-runtime.log`。

接续实施时，原浏览器夹具只给 gridcell 设置了 ARIA 名称，没有文本或尺寸，SDK 因零高度排除全部日期格。这是夹具问题，不能当作投影缺陷的 RED。补足布局后，原断言只期望日期格和导航，漏掉合同要求的输入和键盘目标。实现曾随这个过窄断言连续收缩成员过滤；该方向已撤销，恢复全部原有可执行目标，禁用节点仅进入只读 context。

这段调试错误地重复覆盖 `e2e-active-region.log`，现存文件只保留最后一次单例通过。覆盖前五次退出码均为 1：第一次得到 0 个可点击日期格；补布局后四次均因区域成员集合与过窄 expected 不同而失败。它们的原始 stdout 已被覆盖，不能声称全部原始输出仍在版本化目录。上述过程记录保留，最后一次单例绿灯也不作为最终合同验收。后续每次运行使用独立文件名，重建了更完整的原路径红绿证据。

新增区分性红例：

| 记录 | 预期失败 |
| --- | --- |
| `red-region-freshness-01.log` | 协议接受旧 observation/revision 的成员引用 |
| `red-region-runtime-02.log` | Runtime 丢失 root/owner 且重复成员未去重 |
| `red-dom-boundaries-01.log` | 6 个浏览器边界用例失败：静态禁用内容、表单边界、冲突 owner、shadow 焦点、嵌套 popover、frame 焦点 |
| `red-context-password-01.log` | 只读上下文泄漏禁用密码框的测试值 |
| `red-region-gate-env-01.log` | 默认门禁没有固定新开关，环境与 dotenv 可改变测试配置 |
| `red-dom-review-01.log` | 独立复核提出的定位包装层、隐藏/未分配文本、禁用 select 值与 activeDescendant 丢失，3 个浏览器红例 |
| `red-region-incomplete-reference-01.log` | Runtime 丢弃失效成员后仍留下缩小的区域 |
| `red-slotted-text-01.log` | 开放 shadow 中已分配并渲染的文本节点未进入 context |
| `e2e-agent-region-red-02.log` | 已安装 AntD 的真实 table/TD 可执行，但没有显式角色，区域描述缺失 |
| `red-context-labels-01.log` | 禁用子节点状态与实际可见 label 关联丢失 |

`typecheck-integration-01.log` 在并行实现尚未完成时运行，包含未对齐的投影类型和焦点 Element 类型错误。这是中间编译失败，不是行为 RED。最终类型验证单列。

独立只读复核覆盖协议、DOM 观察和 Runtime，4 项发现均转成上述浏览器红例；未把最小 DOM 形状探查当作浏览器验收。上下文状态现在与 PageElement 共用同一 schema，避免手工复制字段再次漂移。原生 table 支持先补本 change 的 D1 和 spec，再实现；证据来自未修改角色和 DOM 结构的安装组件，不是为测试补造语义。

后续 AntD 测试曾用 `[tabindex]` 猜测 SDK 的完整能力集合，产生多次断言失败。最终独立枚举该组件 42 个日期及启用导航按钮，并逐项核对 SDK 和投影；全部控件种类的穷尽成员验证保留在中性夹具。没有缩小产品成员筛选来迁就该错误判据。

[尝试索引](attempts.json)冻结 63 份现存实施日志的哈希、原有退出码及结果行，文件名含 `green` 不代表成功。25 份记录有非零退出码，25 份没有可恢复的退出码，后者保留未知，不补写成功。早期 Agent 探查也存在覆盖日志的缺口，次数和原输出无法重建；`agent-green-targeted-03.log` 的退出码为空，由 `-04` 和完整门禁提供最终证据。原失败、夹具错误、中间编译失败和最终通过分别保留，不把本索引称为完整历史输出。

## 证据含义

单元测试检查协议、身份、预算、默认开关和当前目录检查；浏览器测试从实际 DOM 和正式 Runtime 取得观察。完整 Agent 测试仅在模型边界注入确定性决策，以独立字段值和应用状态判断结果。它们证明机制和受控链路，不证明真实模型选日正确率或性能改善。

R01/R02/R12 由同 change 合同、消费者核对及 LESSONS L01 纠错规则承接；R05/R08 由新观察、旧引用零派发和独立字段读回覆盖本轮相关行为；R06/R10/R11 由红绿、失败记录及版本清单承接，其中早期日志覆盖仍是证据缺口。R03/R04/R13/R14/R15 对应的 PLAN、JEV 题目、Provider 重试和 Gate 授权逻辑未修改。R07/R09/R16 所需真实模型、业务及远端新调用证据未取得，不能据工程门禁关闭第 5 组任务。
