# 主规格与日常入口收口

2026-11-17 用户要求继续完成主规格同步、可审查提交范围整理，以及日常服务版本核对和入口冒烟。本轮没有修改产品代码；沿用 [gate-05 工程验收](../2026-11-17-quality-remediation/REPORT.md)，新增证据只证明合同同步与本机日常入口。

## 当前结论

- 已合并 `audit-quality-remediation` 的三个 delta。新增四个 Requirement，修改日志诊断一个 Requirement；21个未涉及的原 Requirement 保持不变。change 保持 active，历史业务缺口未关闭。
- 原来 5173/8000 均无监听。通过 `npm run dev` 启动日常 AgentCore、IIFE watch、Web，保留运行供用户使用。
- 186个受检源码/测试/脚本/配置文件与 gate-05 相同，16个构建文件与验收快照相同。浏览器实际收到的 IIFE 可执行正文与该构建逐字相同。
- AgentCore 进程实际加载的32个项目模块与从当前磁盘、同一 tsx 启动方式独立加载的模块逐字相同，包含 server、AgentCore、共享协议和 journal。不是仅凭健康检查或文件修改时间推断。
- Chrome 日常入口冒烟通过。受控脚本通过实际 `ws://127.0.0.1:8000/runtime` 填入五字段和两条明细，公开状态到达 `ready_for_submit`，未提交。
- 普通 Agent 仅验证模式、模型、思考、任务输入和未开始时不建执行连接；没有启动真实模型任务。Harness 验证实际连接与操作入口。

## 主规格与提交范围

同步对象由本轮 `openspec status --change audit-quality-remediation --json` 返回路径确定，写前读取 `openspec instructions specs --change audit-quality-remediation --json`。

| 主规格 | 合并结果 |
| --- | --- |
| `acceptance-evidence` | 新增确定性质量门禁和真实浏览器判定要求 |
| `page-observation-execution` | 新增批次终态证据、零基停止位置和 Adapter 故障隔离 |
| `sdk-bootstrap` | 日志诊断改为安全投影，覆盖自定义 logger 和自由文本异常 |

[语义核对](spec-semantic-check.json) 比较 delta、现行主规格与 HEAD 中原条款，检查重复标题、完整条款和未涉及内容；[OpenSpec 同步校验](spec-sync.log) 为13个主规格通过。[全量规格补验](spec-final.log) 为15项通过，保留既有长 Requirement 提示；[文档补验](docs-final.log) 包含7项迁移回归。9/28 原 TCO 迁移身份缺口仍开放。

提交范围由 [commit-scope.md](commit-scope.md) 和 [commit-scope.json](commit-scope.json) 按路径、混合改动和依赖划分。它们是审查清单，不是已暂存文件或已创建提交。历史证据压缩归档和前序功能修改保留原状态。

清单采集时登记992个路径，其中整改专属候选233个，混合15个，前序 JEV/Gate 13个，前置审计证据24个，历史归档609个，前序投影19个，其他原有改动50个，本轮收口29个。15个混合文件不能整文件暂存；其中7个源码/测试文件只有整改前哈希、缺少完整前态，不能可靠机械拆分。分组仅供审查，未声称可独立 cherry-pick。清单后的文档完成标记和最终证据身份另由 [finalization.json](finalization.json) 记录，原快照不改写。

## 版本与运行证据

| 对象 | 证据 |
| --- | --- |
| HEAD、dirty 初态、文件身份 | [initial-status.txt](initial-status.txt)、[initial-identity.json](initial-identity.json)；身份采集发生于三主规格同步后、日常服务启动前 |
| 验收版本对照 | [gate-identity-check.json](gate-identity-check.json) |
| 启动命令、根目录、父进程 | [service-launch.json](service-launch.json) |
| 交接时监听、进程、健康与 Inspector 清理 | [final-service-state.json](final-service-state.json)、[启动日志](service-startup.log) |
| 实际加载模块与安全配置摘录 | [loaded-server.json](loaded-server.json)、[复跑脚本](verify-loaded-server.mjs) |
| 实际浏览器网络、公开协议、独立 DOM 值 | [第三轮冒烟](smoke-2026-11-17T05-56-11.027Z/result.json)、[截图](smoke-2026-11-17T05-56-11.027Z/runtime.png)、[复跑脚本](daily-smoke.mjs) |

`verify-loaded-server.mjs` 需要先对已核实的 AgentCore PID 启用本地 Inspector。它只读取脚本与安全配置字段，不改脚本；读取后关闭 Inspector。临时诊断监听关闭另行核验。新鲜参考进程仅 import 模块，不启动第二个服务或调用模型。

服务端运行默认仍为 `baseline`。开发入口显式使用 `DEMO_RUNTIME_AUTH=disabled`，现有环境中的 `DEMO_ALLOW_ANY_ORIGIN=1` 保持原值；这是本机 Demo 配置，不是生产接入认证。`/health` 的 available 只表示配置可用。

## 全部尝试与纠错

1. [冒烟01](smoke-2026-11-17T05-54-14.813Z/result.json) 在版本断言失败，尚未启动任务。Vite 在磁盘 IIFE 后追加 inline source map，整响应哈希自然不同。定位到完整差异后，探针要求正文完全一致、后缀只能是映射注释、`sourcesContent` 等于磁盘原文；没有放宽可执行代码一致性。
2. [冒烟02](smoke-2026-11-17T05-55-12.584Z/result.json) 五字段、两明细和终态均已达到，但探针错误地把内层 `page.observe.result` 当外层类型，协议断言失败。按现行 `runtime-protocol` 读取 `tool.result.payload.result.type` 后补验，旧失败保留。
3. [冒烟03](smoke-2026-11-17T05-56-11.027Z/result.json) 四组检查全部通过，没有 pageerror 或浏览器外部请求；后者仅表示浏览器请求范围，不是服务器网络审计。
4. 第一次模块身份核对32项通过，但 Inspector 的关闭表达式没有关闭监听。改用当前 Node 内建模块访问，重跑仍32项相同并独立核验监听消失；保留 [初次模块记录](loaded-server-before-inspector-close-fix.json) 和 [最终日志](loaded-server-final.log)。
5. 准备阶段有一次图查询正则语法错误、一次只读 JSON 摘要脚本访问空数组失败，以及两个不存在的文件名查询。均未修改产品或执行任务；后续依据真实路径与结构读取。未把这些准备失败计为产品失败，也未将其隐藏成已通过测试。

本轮把以上探针规则加入 [LESSONS L10](../../../LESSONS.md#l10)。按 Prove It Works 原则，运行版本分别检查实际进程模块和浏览器响应，不用重启成功替代加载身份。

## 未验证范围

未运行真实普通 Agent、JEV/Gate provider、Langfuse 对账或真实 Maycur/UAT；不声称模型业务完成、远端观测恢复或 candidate 性能收益。未运行远端 CI、设置分支保护、提交、推送、部署或归档。未再次运行全量单元/E2E；产品、测试、配置身份未变，本轮只补规格/文档校验与日常入口证据。
