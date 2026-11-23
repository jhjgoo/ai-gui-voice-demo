# 七个混合源码文件的提交拆分方案

七个文件的整改前全文已恢复，全部匹配原静态审计的 SHA-256。前次清单中“缺少前态全文，不能精确拆分”的限制已解除。本次没有修改产品源码、测试或索引，没有暂存、提交、创建分支或启动服务。

本页补充[前次提交分组](../2026-11-17-quality-closeout/commit-scope.md)和[瘦身及回归范围](../2026-11-17-review-scope/README.md)，只替代其中七个源码文件的前态缺口结论。旧清单保留原样。共享文档的局部归属、历史归档及真实业务验收边界继续有效。

后续执行状态见 [P 与完整 G2 快照验证](../2026-11-17-split-snapshot-validation/README.md)：P 定向回归与构建、G2 单元/构建/浏览器回归，以及精确文档边界、类型和 P0 补验均通过。该报告补充本页原方案中“未执行”的快照验证步骤；暂存与提交仍未执行，真实模型及业务验收边界不变。

## 恢复依据

恢复从当前七份文件出发，逆向核对同一项目会话内 17 次成功补丁调用、24 次文件编辑。两次失败的历史补丁调用排除，成功调用的会话标识、行号、时间及逆向结果哈希保存在 [reconstruction.json](reconstruction.json)。没有把完整私人会话复制进仓库。

恢复结果同时对照[审计前清单](../2026-11-17-project-quality-audit/raw/static-audit.json)与前次提交范围中的 `auditBeforeSha256`，七项全部一致。原本未跟踪的 `tests/context-projector-variants.test.ts` 也恢复了审计前版本，不能再将其当前全文算成本轮新建。

恢复工具遇到重复上下文时曾停止，改为按原补丁顺序及历史读取片段定位后，再用独立的审计哈希确认结果。位置推断本身不作为成功依据。当前七文件也仍匹配 gate-05 和前次 closeout 记录，未发现后续源码漂移。

## 两层可重放补丁

| 补丁 | 起点与终点 | 精确范围 |
| --- | --- | --- |
| [01-prior-projection.patch](01-prior-projection.patch) | HEAD → 审计前代码 | 七个恢复版本，加九个从审计前至今未变的投影依赖文件；共 16 文件，1796 行增加、38 行删除 |
| [02-quality-remediation-mixed.patch](02-quality-remediation-mixed.patch) | 审计前 → 当前代码 | 仅七个混合文件；257 行增加、537 行删除 |

HEAD 为 `247a6e50e529cc14a64db43ba8bf6a695a615e21`。[manifest.json](manifest.json)逐项记录 HEAD、审计前、当前哈希、补丁哈希及文件角色。第一层不包含配套文档，第二层不是完整 G2 提交；须按下述依赖一起组装。补丁文件仅供审查及后续暂存，不应应用到当前已经包含整改的工作树。

## 七文件的归属

| 文件 | 第一层：前序投影 | 第二层：质量整改 |
| --- | --- | --- |
| `src/server/agent.ts` | candidate variant、页面完整/有界切换、投影观测、用户修改写入 journal 及恢复 | Q08 nullable 批回执、停止位置、清理旧观察及恢复；Q12 删除不可达 Controller、旧状态与遥测分支 |
| `src/server/context-projector.ts` | digest、variant、预算回退与投影参数 | Q10 正文去重、分类改用序列引用、修改历史命名；**也包含 Q08** 的 `action-result-without-observation` 摘要支持 |
| `src/server/workspace-journal.ts` | 用户修改归属及原子事务扩展 | Q08 的 `recordObservation(null)` 单独封口，保留未知结果、成功前缀及恢复边界 |
| `tests/agent.test.ts` | candidate 指标、baseline 隔离、dispatch 分类及用户修改场景主体 | Q08 failed/partial + null、首项停止、同任务恢复保留历史；Q10 改名后的历史断言 |
| `tests/context-projector.test.ts` | 原子事务和未知派发的场景主体 | Q10 引用式分类、历史字段及 completed 排除断言 |
| `tests/context-projector-variants.test.ts` | 审计前已有的异常回退、provenance 和任务隔离测试 | Q10 正文单次出现、recent limit 0/1/3、修改历史及分类引用断言 |
| `tests/workspace-journal.test.ts` | 用户修改绑定和原子未知事务 | Q08 无读回、后续恢复、新任务清空的行为回归 |

前次 JSON 将 `agent.ts` 关联到 Q11，是议题级标签，不能当成协议删除的 hunk 证据。本次七文件精确补丁没有 `candidate.request` 或 `user.confirmation` 的直接删除。Q11 仍属于其他协议、SDK 和 UI 文件。普通 Agent 的 `candidate` 投影开关与旧候选确认协议是两件事。

## 建议提交顺序

采用 Poteto 的 Sequence work into verifiable units：按可核对的前后版本分层，每层在自己的完整快照中验证。此处是待执行方案，不是已经创建或验收的提交。

### P：前序普通 Agent 输入投影

建议主题：`feat: 增加可回退的 Agent 上下文投影实验`。

代码使用第一层补丁的 16 个文件。除七个恢复版本，九个必要配套文件为：

- `src/server/context-bound-agent-loop.ts`
- `src/server/model-projection.ts`
- `src/server/model-observer.ts`
- `scripts/evaluate-agent-projection-experiment.mjs`
- `tests/agent-compact-action-space.test.ts`
- `tests/agent-page-projection-variant.test.ts`
- `tests/agent-projection-experiment.test.ts`
- `tests/context-projection-recovery.test.ts`
- `tests/model-observer.test.ts`

前三个分别承接投影失败隔离、页面投影模式接口和投影观测字段。其余文件保留对应行为与实验门槛。九文件当前哈希均等于审计前哈希，未把后续整改混入。

配套合同、任务和历史实验记录沿用前次清单的 `prior_efficiency` 文档部分，精确路径见 manifest 的 `priorSupportingPaths`。这是一份支持材料索引，不是整文件暂存许可：`tasks.md` 的本轮 2.2 证据边界属于后续 B 组补丁；共享项目入口中的 baseline 默认、candidate 未采纳边界须随审查保留。

此提交只声明实验机制，不能宣称真实模型收益或 candidate 已获业务采纳。

### G1、G2：夹具恢复与完整质量整改

G1 的 JEV/Gate 夹具及原始失败证据按前次分组保留，可在 P 前后独立安排。不要把这两个 E2E 文件重复纳入 P 或新增的七文件补丁。

G2 保持前次 22 项质量整改的完整单元。用第二层补丁替换原先无法精确选择的七文件 hunk，其余 `quality_owned` 路径、共享文档的已归属 hunk 和整改合同按原分组审查。

**不把第二层补丁单独作为一个提交。** 以下调用链必须包含在 G2：

| 整改关系 | 必须共同审查的其他文件 |
| --- | --- |
| Q08 允许 null → SDK 保留结果 → Agent 暂停 → journal 封口 → projector 保存事实 | `src/shared/page-protocol.ts`、`src/web/sdk-runtime/PageRuntime.ts`、`src/web/sdk-runtime/RuntimeClient.ts`；测试 `tests/protocol.test.ts`、`tests/page-runtime.test.ts`、`tests/runtime-client.test.ts`、`tests/jev-common-gate.test.ts` |
| Q08 批执行调用统一执行入口，已关联 Q13 的未知派发不重放 | `src/web/sdk-runtime/PageAdapter.ts` 以及上述 PageRuntime、RuntimeClient 和对应测试，不能只挑 batch 循环 |
| Q12 清理 Agent 的旧 `jevState` 与不可达 Controller 路径 | `scripts/benchmark-jev-browser.ts` 的 `liveRun` 消费者、`src/server/jev-fill-controller.ts` 的未用方法、`tests/jev-agent.test.ts` 及 benchmark 回归；独立实验 Controller 的有效入口继续保留 |
| Q11 旧候选确认协议退休，位于七文件以外 | `src/shared/runtime-protocol.ts`、SDK 的 RuntimeClient、iife-entry、CollaborationOverlay 和 CandidatePrompt 删除；相应协议、SDK、UI 及 E2E 替代覆盖 |

Q10 去重和 Q12 旧分支删除在逻辑上可以再分，但当前七文件补丁记录的是一个已知、哈希可确认的整改终点。进一步细拆会增加新的中间版本和验证义务，没有必要为文件数量再造中间状态。保留 G2 能同时带入同连接取消迟到回执等既有整改，避免只取本补丁却漏掉 `server.ts` 的修复与路由回归。

### G3、A、B：主规格、瘦身与回归证据

G2 之后继续前次 G3 的主规格与日常入口记录，再按[上一轮 A/B 范围](../2026-11-17-review-scope/README.md)整理瘦身、复核和完整回归证据。本目录作为 B 的拆分调查支持材料单独审查；不递归暂存其父目录。

历史归档、知识图缓存、临时日志和未归属的其他改动仍按旧清单处理。七文件前态恢复不意味着其余整个 dirty 树都已获得提交归属。

## 后续暂存与验证方式

以下步骤未执行。实际暂存前先重新核对 manifest 身份；如果 HEAD 或文件已变化，须更新拆分，不使用模糊匹配强行套补丁。

1. 从空索引开始，审查第一层补丁及 P 的配套文档。只把第一层版本写入索引，不从当前工作树整文件暂存七文件，否则会提前带入整改。
2. 将待提交索引导出为完整临时快照，在该快照运行 P 的定向回归和类型检查。当前工作树已经是整改终点，在这里跑测试不能证明 P。
3. P 经审查提交后，第二层补丁才有正确的索引前态。将它与完整 G2 的协议、SDK、消费者、测试及合同共同暂存和审查。
4. 对 G2 的完整待交付快照运行工程门禁。再按既定文档边界收口 G3、A、B，记录新版本身份。

P 的建议定向入口：

```sh
npx --no-install vitest run tests/agent.test.ts tests/context-projector.test.ts tests/context-projector-variants.test.ts tests/workspace-journal.test.ts tests/agent-page-projection-variant.test.ts tests/agent-compact-action-space.test.ts tests/context-projection-recovery.test.ts tests/model-observer.test.ts tests/agent-projection-experiment.test.ts
npx --no-install tsc --noEmit
```

P 不应提前使用 G2 才新增的 `typecheck` 脚本。G2 组装完成后使用现有 `npm run verify:contract`，类型、文档、规格、单元、构建、E2E、P0 七步结果必须绑定该快照。现有 1539 项单测通过、7 项条件跳过、构建通过及 206 项 Chrome E2E 通过，仍只证明此前合并工作树；不代替新的中间版本验证。

## 本次已执行的检查

从仓库根目录可复跑：

```sh
python3 docs/validation/2026-11-17-mixed-source-split/verify.py
```

[verify.py](verify.py)只在临时目录重放文件，不写工作树、索引或 Git 对象。[checks.log](checks.log)记录：

- 两份补丁的路径分别严格限定为 16 和 7 个，文件与证据哈希匹配。
- 第二层直接应用 HEAD 按预期失败，证明它必须依赖前序版本。
- HEAD 加第一层后，16 项全部等于审计前哈希。
- 再加第二层后，16 项全部等于当前哈希。
- 依次反向撤销后恢复 HEAD，原本不存在的新文件也移除。
- 真实工作树的 tracked diff、16 个文件和空索引保持不变。

另以 `git apply --cached --check` 核对第一层能应用到真实 HEAD 索引；仅检查，索引字节和空暂存状态未变。`npm run docs:check` 与 `git diff --check` 均退出 0。本页相对链接的目标文件全部存在，未检查 fragment 锚点。

独立只读复核再次运行 `verify.py`，退出 0，确认九个前序依赖完整。复核指出两处描述不精确，已修正：`agent.ts` 本身没有 Q10 历史字段改名；新增恢复测试验证同任务历史保留，不是授权流程。复核没有执行产品测试。

首次重放因生成的新文件补丁缺少 `new file mode` 元数据而失败，原输出保存在 [replay-first-attempt.log](replay-first-attempt.log)。补齐补丁格式后完整重放通过；它是交付补丁的格式问题，没有修改产品代码或抹掉失败尝试。

本轮为拆分方案与证据调查，没有改变需求、覆盖定义或测试入口，因此不新增 OpenSpec change，不改 TCO 或产品任务勾选。适用 R02、R10、R11：保留完整消费者、失败记录和版本边界。真实模型、Langfuse 对账、真实业务验收及拆分后各提交的工程回归均未执行。
