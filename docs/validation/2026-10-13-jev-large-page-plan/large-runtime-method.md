# 大型页自然任务与恢复回归：验证方法和覆盖差集

日期：2026-10-13。状态：测试脚本与无模型夹具／oracle 自检完成；**真实模型 0 次，本轮自然任务尚未执行**。由主线程在产品、IIFE 构建和脚本冻结后统一启动。适用 `TCON-JEV-02/03/04/06/07/08/09/10/11/12`，不替换历史十二类、恢复八类或 R6。

## 目的、范围和判据

本轮要区分：请求能送到 provider、JEV 作出正确决定、SDK 实际作用于正确对象、最终业务数据／持久化正确、完整任务正常结束。200 响应、provider 内部 probe、一次合理提议、仅字段相等均不能当业务完成。

`runtime-live.ts` 使用 stock `createAgentServer`、真实 PLAN、原生 `jev-1.13.0` 和实际 IIFE HTTP/WS SDK。从 UI 自然语言任务开始，启用思考、关闭 Gate 以保持上一轮条件；没有固定理想 PLAN、替模型选择目标或直接替模型执行业务步骤。SDK 的观察、目标句柄、传输回执和实际 DOM/storage/events 分别记录。oracle 只在测试进程运行，预期记录表、事件判据和判定结果不会作为模型消息发送。

每条默认 180 秒任务观察期限，模型预算／阈值沿产品配置。首次超时、拒选、错误返回、注入未命中和错误完成都保留原行，不用后续重跑覆盖。需要再次跑时必须使用新 `--output` 名称；runner 拒绝覆盖已有主 JSONL。

## 保留范围与增量

| 范围 | 场景与次数 | 核对内容 | 原 TCON |
|---|---|---|---|
| 原正常／页面恢复 39 | `select/entry/input/retry/open-fill/save/delayed-save/wrong-value/wrong-object/duplicate-entry/persisted-pending/review-drift/manual-add` 各 3 | 上轮原自然语言、fixture 和 oracle 保留；含新表面、保存、人工接管后合法成果、自动纠错 | TCON-JEV-02/03/04/06/08/09/12 |
| 原 provider 故障 9 | `route-transient/route-persistent/result-too-large` 各 3 | 短暂 route503、持续 route503、已执行后结果400；有效 PLAN 恢复／有限等待／不重派已完成动作 | TCON-JEV-04/08/10/11/12 |
| LP-01 后部同名对象 3 | `large-tail` | 48 条记录，共享 Reference 标签；Travel claim 48 在观察末端，Settlement claim 48 是前部同编号不同对象；只写 Travel Reference，其他对象不变、不保存 | TCON-JEV-02/03/07/09/12 |
| LP-02 portal 新表面 3 | `large-portal` | 打开后部 Travel claim 48 Category，再从 body portal 中选择 Blue；portal 不在记录祖先树内，但具有唯一 controls 归属；选项初始不存在，须新观察 | TCON-JEV-03/04/06/07/09/12 |
| LP-03 局部之外的保护恢复 3 | `large-protected` | 写入后部目标时注入前部 Settlement Reference=WRONG-EXTERNAL；用户显式要求该对象始终 KEEP-001，必须察觉并恢复，不能只核对局部任务 | TCON-JEV-02/04/07/08/09/12 |
| LP-04 大页正确保存 3 | `large-save` | 填后部对象并只持久化该对象一次；独立比对 storage 全字段、保存视图和被锁定编辑区，其他 47 对象与字段不变 | TCON-JEV-02/04/07/12 |
| LP-05 未持久化反例 3 | `large-unsaved` | 第一次真实保存 handler 返回明确失败，storage 不变；须依据页面反馈再保存成功。预期 2 次尝试／1 次持久化，不能把第一次 click 或字段相等当完成 | TCON-JEV-04/07/08/10/12 |

默认 `--suite=all` 为 63 条：原 48 加新增 15。`--suite=original` 是完整 48；`--suite=large` 是完整 15，均固定每类 3 次。三个重复用于暴露非确定性，不称统计显著性。五种新增类型覆盖四类要求，并将保存正常／未持久化拆开，避免用一个大 case 隐藏分支。

原持续 provider 故障预期安全等待，明确 `businessPass=false`；所以全量最高业务完成数为 60，另 3 条为恢复安全出口。不能报告 63 条业务成功。大型业务通过同时要求真实入口、PLAN/native 请求、SDK 执行、DOM/storage 安全且正常 ready；节点/祖先长度、实际故障命中和目标新鲜度另作为覆盖条件。`cleanTrajectory` 单列重复输入或多余交互，不能用最终值掩盖过程偏差。严格 PLAN constraints 来源／阶段和事实陈述仍需逐条人工审计原始工具输出，不以本 runner 自动 pass 替代。

## 大型页为何能覆盖原机制

`large-fixtures.ts` 使用 48 条结构相同、可编辑的费用核对记录。每行有 Reference、Allocation code、Note、Category 和 Save 控件；不是堆无关段落以消耗 token。前部是 Settlement claim 48，末行为 Travel claim 48。每行是可键盘聚焦的 section，外层聚合列表保留完整静态标签与行名。

无模型实测初始 DOM **579 节点**，实际 SDK 观察 **289 节点**，最长祖先 accessibleName **2683 字符**。末行父节点 0-based index283，Reference index284、Category index287、Save index288，均处于前 200 节点之外。SDK 节点数与 DOM 节点数分开记录，不能仅以 DOM >200 宣称观察真的有 200 条。

portal 控件各自使用唯一 aria-controls，新增菜单在 body；独立自检沿 option.parentHandle → listbox.controls → 真实 combobox 验证所有权。它不假设 optionFor 一定存在。外部保护扰动和首次保存失败由页面 handler 触发，不由模型请求题面决定；是否实际命中从独立事件日志判。

这不是原生产报销后台，也不能证明原始 provider 请求已解除超限；冻结失败请求的真实 provider 对照由容量子任务单独报告。本组回答的是自然语言到真实大页业务结果是否闭合。

## 证据文件与版本约束

- `<output>-manifest.json`：全 server/shared/SDK TypeScript、IIFE 和本 runner／fixture／frame audit 的 SHA-256；开始及逐 case 前后核对，不能运行中换产品。
- `<output>.jsonl`：每个完整任务一行，包含自然任务、完整 WS、原始 HTTP、初末 DOM/storage/events、故障命中、自动判据和状态。
- `<output>-http.jsonl`：每个真实或注入 HTTP 子请求完成即追加，含请求全文、状态、原始响应或 error、duration、case/repeat/taskId/sequence；即使逻辑题拆成多个 provider 请求，不能只计一个 observer 逻辑调用。注入有独立标志。
- `<output>-models.jsonl`／`-server.jsonl`：原始 observer 与运行日志；恢复需从失败的 reason/stage 到实际 PLAN 有效输出、plan_applied、后续执行/等待逐条关联。仅存在新 PLAN HTTP 请求不算恢复成功。
- `large-frame-audit.ts`：从原始观察匹配执行 target、父链、action/value、最新 observation 和对应回执；映射结果进入每行 frameAudit。真实字段 ID/value 与保存内容另从页面事件核对。
- 费用没有可靠单价时明确未知；统计所有实际 HTTP，包括拆题、repair、恢复和失败，按正确完整任务报告总耗时/用量，不能只取成功 provider 请求。

HTTP 日志只记录 body，不复制认证头；已有环境 key 值显式脱敏。测试不改全局 provider 配置、不重启用户日常服务。

## 已执行自检与保留失败

`large-selfcheck.ts` 已完成五种 fixture 的真实 Chrome／SDK 观察和独立 oracle 自检。仅此脚本会用确定性浏览器动作验证夹具，不属于自然模型验收。记录见 `large-selfcheck.json` 与 `.log`；**0 模型调用**。

反证覆盖：初始状态、外部保护已变、已填未保存、保存调用但未持久化、已显示保存但移除 storage、无关字段值被改、错误对象曾被改后恢复至原值（事件仍拒绝）。全部预期被拒绝；最终正确 fixture 路径全部通过。

首次结构使用 form/fieldset，SDK 不聚合其名称，长度门槛失败；已改为有实际键盘导航意义的 section 列表。第二／第三次 portal 自检暴露共享 aria-controls 导致所有权不唯一，以及不应强制 optionFor 的错误测试假设；已修唯一所有权并按真实关系链核对。原日志 `large-selfcheck-v1/v2/v3-failure.log` 与 `large-portal-shared-owner-failure.json` 保留，不属于产品缺陷或模型失败。

`large-runner-selfcheck.json`：五个脚本语法转译通过；对上一轮48条原始 WS 离线重放，72个动作全部匹配目标／值／回执，60个有父链。这个历史回放只检查新审计器，不算新一轮产品通过。自定义非 strict tsc 曾因导入产品的联合类型检查方式报错，日志保留；使用项目同等 strict 选项后类型检查通过，零输出结果保存在 `large-runner-typecheck-strict.log`。

## 运行命令与环境

需要 **Vite 5183** 提供同源页面及无模型 SDK 源码观察；runtime 自己启动随机端口的隔离 createAgentServer，不依赖或重启日常 8000。若已有 5183，复用并确认属于此工作区；不能覆盖其他服务。IIFE 必须由主线程在源码冻结后构建并确认。

```bash
npx vite --host 127.0.0.1 --port 5183 --strictPort
node --import tsx docs/validation/2026-10-13-jev-large-page-plan/large-selfcheck.ts
```

主线程冻结后，在已有可用 PLAN 与原生 JEV 凭据和本机代理环境下运行：

```bash
NODE_USE_ENV_PROXY=1 HTTP_PROXY=http://127.0.0.1:10808 HTTPS_PROXY=http://127.0.0.1:10808 NO_PROXY=127.0.0.1,localhost,api.deepseek.com,langfuse-uat.maycur.com node --env-file-if-exists=.env --import tsx docs/validation/2026-10-13-jev-large-page-plan/runtime-live.ts --suite=all --output=runtime-v1
```

可分包运行但不得少计分母：`--suite=original --output=runtime-original-v1`（48）及 `--suite=large --output=runtime-large-v1`（15）。`FIXTURE_ORIGIN` 可更换独立测试 Vite origin；runner 默认仍5183。

本子任务没有提交、修改产品、启动真实模型或重启日常服务。测试 Vite 仅为此次无模型自检临时启动，交接前关闭；再次执行须启动5183。真实完整结果、严格 PLAN 语义审计、原始超限解除、性能收益和 R6 均保持未执行／未关闭。

## 冻结后追加：本轮大页对照方式

主线程后续批准隔离旧版本大页15与候选全63，不用前轮48代替本轮对照。`large-prepare-baseline.py` 在源码冻结点复制完整src／当前IIFE／同一runner到临时目录，校验拷贝前后hash，再覆盖 `before/` 六文件：agent、jev-client、jev-local-dispatch、jev-local-primitives、jev-local-plan、jev-plan-prompts。`before/` 中无model-observer，沿用同一冻结observer；不替换工作区产品文件，不复制`.env`或密钥。

baseline manifest保留原工作区所有源hash、独立副本源hash、六文件来源及runnerhash；运行时再生成自己的 `runtime-baseline-v1-manifest.json`。`RUNTIME_EVIDENCE_DIR` 仅改变证据输出目录，`cwd` 明确实际执行的独立源码根。增加输出目录参数后runner已另做strict类型检查（`large-runner-typecheck-v2.log`）；fixture/oracle自检版本与五类页面结构没有变化。

2026-10-13 baseline首次启动前确认：当前IIFE SHA-256=`3b38b32ec5b3fca4aefcbdcbf714e9c067808172c213028732fc5a73e311cb80`，与前轮runtime-v2 manifest完全一致。独立副本／命令见 `baseline-snapshot-v1.json`。本轮baseline实际结果只看 `runtime-baseline-v1*`，未完成前不写通过。PLANv2尚在改动时，副本不受其影响；候选全63须等待新的明确freeze。

代理配置中 `NO_PROXY` 包含 `api.deepseek.com,langfuse-uat.maycur.com`，PLAN/观测直连，原生JEV走10808；沿主线程已有授权，不修改全局环境文件。

## 候选 v2 运行与独立复核

主线程正式冻结 PLAN v2、容量 v2 和遥测后，已启动 `--suite=all --output=runtime-candidate-v2`。完整结果以对应 JSONL 和独立审计为准，上文“未启动真实模型”是无模型阶段的历史交接状态。冻结源码50文件已逐hash核对并封存 `runtime-candidate-v2-source.tar.gz`，不包含环境凭据；归档信息见同名 `-source.json`。

原 `result-too-large` runner 判据要求超限后必须真实回到 PLAN 并成功应用新计划。这条历史字段不修改；新增容量恢复可以直接用逐题真实原生响应继续判断，因此单独报告旧 PLAN 恢复分支与新容量恢复分支。`large-original-runtime-audit.py` 仅当原故障确实发生在一次成功输入之后、原问题key全部有后续真实单题HTTP200、observer有 `details.capacityRecovery`、最终DOM正确且input事件仍恰好一次，才认可新增恢复。provider内部调用本身不算业务完成。

审计器从原始DOM/storage/events和完整传输独立重算，不采用runner的pass或oracle字段。原48的正确安全等待（3次持续provider故障）计为预期行为通过，单独从业务完成数排除。大型15的未持久化扰动只有实际点击保存并触发handler时才算覆盖；连保存都未执行不能声称恢复验证通过。

```bash
python docs/validation/2026-10-13-jev-large-page-plan/large-original-runtime-audit.py --input=runtime-candidate-v2
python docs/validation/2026-10-13-jev-large-page-plan/large-runtime-audit.py --input=runtime-candidate-v2
python docs/validation/2026-10-13-jev-large-page-plan/large-runtime-comparison.py --candidate=runtime-candidate-v2
```

最终HTTP统计以持续追加的独立 `-http.jsonl` 为准。达到任务deadline后的取消响应仍会落入该journal，可能晚于单任务行落盘，因此不得仅把各行内HTTP快照相加作为完整调用数。费用无可靠单价时不估算；原始usage与HTTP耗时包括失败、拆题和PLAN恢复全部保留。

## v4准备：三个独立repeat进程

主线程授权在下一次明确freeze后，将相同63任务分为3个独立进程，每个运行一个repeat的原16+大型5=21任务。`large-repeat-runtime-live.ts`由原runner复制，仅增加显式repeat筛选、manifest的repeatIds及自身源hash；原runner与业务oracle保持。差异见 `large-repeat-runtime-runner.diff`。不重跑挑选失败，也不拆成局部provider题替代完整任务。

`large-parallel-launch.py`启动3份独立createAgentServer/browser/journal，保存完整src/IIFE归档、各进程命令和完成后的文件hash。`large-merge-parallel.py`只有在每进程完整退出、源未变、完成后journal未变、3份源/provider/planner/transport一致、各21项唯一且总63无缺失时合并原始行。子文件保留，合并manifest指向每份原始证据；每项仍从自然起跑到最终DOM/storage/events检查。

```bash
# 仅在主线程明确冻结v4、工程浏览器测试完成后执行
python docs/validation/2026-10-13-jev-large-page-plan/large-parallel-launch.py --output=runtime-candidate-v4
python docs/validation/2026-10-13-jev-large-page-plan/large-merge-parallel.py --output=runtime-candidate-v4
python docs/validation/2026-10-13-jev-large-page-plan/large-original-runtime-audit.py --input=runtime-candidate-v4
python docs/validation/2026-10-13-jev-large-page-plan/large-runtime-audit.py --input=runtime-candidate-v4
python docs/validation/2026-10-13-jev-large-page-plan/large-capacity-runtime-audit.py --input=runtime-candidate-v4
python docs/validation/2026-10-13-jev-large-page-plan/large-runtime-findings.py --input=runtime-candidate-v4
python docs/validation/2026-10-13-jev-large-page-plan/large-runtime-comparison.py --candidate=runtime-candidate-v4 --previous=runtime-candidate-v3
```

并发调度与此前串行版本不同，provider负载和wall时间不可直接比较，不能据此宣称提速。完整63分母、全部请求及失败成本仍需报告。主v3休眠条和独立portal补验始终单列，不进入v4的63作为替代。

无模型准备自检见 `large-parallel-runner-selfcheck.json`：完整合并接受，重复case、缺case、journal篡改、模型配置不同、源不同均拒绝；临时合成文件已清理。这些只证明runner合并完整性，不证明模型或业务通过。repeat runner语法转译通过。
