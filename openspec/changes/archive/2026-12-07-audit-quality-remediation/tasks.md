# Tasks

证据目录：`docs/validation/2026-11-17-quality-remediation/`。Q01–Q15 对应原项目审计编号；MW-01–07 对应前端审计。研究性建议必须有接受/驳回及理由，不以无证据改动凑完成。已有真实模型/UAT 开放任务不在本 change 勾选。

## 1. 规则与开发测试流程

- [x] 1.1【Q05/07/09；Claims match evidence layer】合并原审计与 MW 清单并写勘误，保留原始证据；依赖两份报告；验证所有22项均有处置及证据入口，撤回未经证明的计数错误/工作区失信/认知上限。证据：[合并审计](../../../../docs/validation/2026-11-17-project-quality-audit/REPORT.md)、[逐项处置](../../../../docs/validation/2026-11-17-quality-remediation/REPORT.md)。
- [x] 1.2【Q05/06/14；Reproducible deterministic quality gate】治理 README/CONTEXT/OpenSpec 当前入口、TCO、项目配置和冻结迁移源；依赖1.1；checker 可重跑，维护 TCO 不改变冻结源，所有原 TCON 和失败证据可追溯。证据：[治理记录](../../../../docs/validation/2026-11-17-quality-remediation/governance.md)、[集成 docs:check](../../../../docs/validation/2026-11-17-quality-remediation/docs-integrated.log)；最初迁移身份缺口仍明确报告。
- [x] 1.3【Q07/09/15；Reproducible deterministic quality gate】在 package/scripts/CI 建立 docs:check、生产 unused 与 verify:contract；依赖1.1；定向行为测试证明断链/门禁失败返回非零，保留 dirty 初态 manifest，不强制新 worktree。证据：[门禁独立复核与 9 项行为回归](../../../../docs/validation/2026-11-17-quality-remediation/gate-review.md)、[CI action 身份](../../../../docs/validation/2026-11-17-quality-remediation/ci-actions.txt)；远端 CI 未执行。
- [x] 1.4【Q04/15；Browser evidence for interaction claims】真实模型 oracle 拒绝字段正确但 failed/waiting，退休已有替代覆盖的四个 skip，脚本补子进程生命周期测试；依赖1.1；运行定向单元及用例选择检查，不调用真实模型。证据：[测试质量记录](../../../../docs/validation/2026-11-17-quality-remediation/test-quality.md)，8 单元、2 浏览器替代用例和无网络用例列举。

## 2. SDK 与协议

- [x] 2.1【Q01；TCON-DOM-01/R-PRIV-01】PageRuntime/RuntimeLogger 日志边界脱敏，原始 DOM 属性和 action 值不能绕过；依赖1.3；密码/普通邻例日志测试验证全部输出，失败路径同样保护。证据：[SDK 记录](../../../../docs/validation/2026-11-17-quality-remediation/sdk.md)、[root-string RED](../../../../docs/validation/2026-11-17-quality-remediation/logger-root-red.log)、[6项 GREEN](../../../../docs/validation/2026-11-17-quality-remediation/logger-root-green.log)。
- [x] 2.2【Q02/08；Terminal batch evidence/TCON-ACT-01】page-protocol/RuntimeClient/PageRuntime/AgentCore 同步 null observation 异常和零基 stoppedAt；依赖1.3；双抛异常恰好一回执、第一/第二失败、Gate 后续未派发及消费者回归通过。证据：[真实 SDK 129项](../../../../docs/validation/2026-11-17-quality-remediation/sdk-evidence/sdk-integrated-green.log)、[服务端601项](../../../../docs/validation/2026-11-17-quality-remediation/journal-null-green.log)、[实际恢复独立复核](../../../../docs/validation/2026-11-17-quality-remediation/independent-review.md)。
- [x] 2.3【Q13；Adapter failure isolation/TCON-DOM-01】批单动作复用计划及观察故障隔离；依赖2.2；未派发回退、部分派发不重放、supplement 抛错返回 Generic 均通过。证据：[SDK RED/GREEN](../../../../docs/validation/2026-11-17-quality-remediation/sdk.md)、[独立实际派发核验](../../../../docs/validation/2026-11-17-quality-remediation/independent-review.md)。

## 3. 服务端状态与遗留路径

- [x] 3.1【Q03；TCON-RUN-01】server phase 前按连接内 session/request 丢弃已登记迟到回执；依赖1.3；同连接 A 取消超时/B 启动/A 回执不关闭 B 的时序测试通过。证据：[server RED/GREEN 与 socket 回归](../../../../docs/validation/2026-11-17-quality-remediation/server.md)。
- [x] 3.2【Q10；TCON-PROJ-01/CTX-02】projector/journal 事务不重复，不误称历史修改 active；依赖1.3；连续同字段相反和跨字段修改、unknown dispatch、baseline 隔离测试通过；真实收益保持开放。证据：[server 投影回归](../../../../docs/validation/2026-11-17-quality-remediation/server.md)。
- [x] 3.3【Q12；TCON-JEV-01】AgentCore 移除不可达旧 JEV 初始化/恢复，保留 local 正式入口和独立实验 Controller；依赖3.1/3.2；三模式与旧实验消费者分别通过。证据：[server 模式与 benchmark 消费者](../../../../docs/validation/2026-11-17-quality-remediation/server.md)。
- [x] 3.4【Q11/15；Question and answer identity/TCON-UI-01】删除不能闭环的正式 candidate 协议/UI/confirm 及无消费者 component-drivers；依赖2.2和4.1；迁移现行测试至 user.question，保持未知消息拒绝和 Harness 边界，类型与协议/UI回归通过。证据：[协议回归](../../../../docs/validation/2026-11-17-quality-remediation/protocol-green.log)、[UI与退休映射](../../../../docs/validation/2026-11-17-quality-remediation/frontend.md)、[类型检查](../../../../docs/validation/2026-11-17-quality-remediation/typecheck-pre-final.log)。

## 4. 现代前端

- [x] 4.1【MW-01/05；Anchored question interaction/TCON-UI-01】SDK 支持真实宿主模态框，标准夹具真实模态，宿主背景仍受限；依赖1.3；原生模态前后初始化/关闭/销毁、组件库模态及无模态邻例定向浏览器通过。证据：[20项真实浏览器及41项单元](../../../../docs/validation/2026-11-17-quality-remediation/frontend.md)。
- [x] 4.2【MW-02/03/04/06；TCON-UI-01/02】隐藏/标签/焦点修复含带统计消息和首次打开/关闭；依赖4.1；真实 computed style/visibility/activeElement、草稿和事件次数回归通过。证据：[前端实测矩阵](../../../../docs/validation/2026-11-17-quality-remediation/frontend.md)。
- [x] 4.3【MW-07；TCON-UI-02】定位请求按帧合并并安全销毁；依赖4.2；突发事件一次定位、最终位置、窄屏和锚点失效测试通过，不宣称未经测量的 INP 收益。证据：[前端实测矩阵](../../../../docs/validation/2026-11-17-quality-remediation/frontend.md)。

## 5. 集成与证据

- [x] 5.1【全部；R06/R10/R11】运行最终 verify:contract（单元、构建、完整确定性 E2E、P0、docs/迁移/OpenSpec/类型），保留全部失败与补验，核对源码 hash；依赖1–4全部实施。证据：[gate-05 manifest](../../../../docs/validation/2026-11-17-quality-remediation/gate-05/manifest.json)，七步退出0、运行中源码无变化；1539单元通过/7条件跳过、构建2项、206 E2E、P0六组通过；此前失败、取消及oracle假阳性全部保留在[报告](../../../../docs/validation/2026-11-17-quality-remediation/REPORT.md)。
- [x] 5.2【全部；Claims match evidence layer】复核 diff/任务与合并审计逐项对应，报告已修复/有据驳回/仍未验证，并更新 TCO/规则执行索引；依赖5.1；历史 provider/UAT 不伪造完成，不自动提交/部署/归档。证据：[22项处置及边界](../../../../docs/validation/2026-11-17-quality-remediation/REPORT.md)、[独立复核](../../../../docs/validation/2026-11-17-quality-remediation/independent-review.md)、[P0完整纠错记录](../../../../docs/validation/2026-11-17-quality-remediation/p0.md)。

## 6. 已授权的合同与日常入口收口

2026-11-17 用户追加授权同步主规格、整理可审查提交范围及核对日常服务版本与入口冒烟。沿用上述工程验收；不提交、不归档、不执行真实模型或真实业务 UAT。

- [x] 6.1【R01/R11】通过 sync-specs 合并三个已验收 delta，保留主规格原有场景与历史缺口；依赖5.2；验证五个 Requirement 合并、无重复、未涉及条款不变，OpenSpec 与文档检查通过。证据：[语义核对](../../../../docs/validation/2026-11-17-quality-closeout/spec-semantic-check.json)、[规格检查](../../../../docs/validation/2026-11-17-quality-closeout/spec-final.log)、[文档检查](../../../../docs/validation/2026-11-17-quality-closeout/docs-final.log)。
- [x] 6.2【R02/R11】按实际 dirty diff 和原始身份清单整理提交范围；依赖5.2；逐路径区分整改、前序改动及混合文件，提供审查顺序和排除清单，不整体暂存或提交。证据：[分组与拆分限制](../../../../docs/validation/2026-11-17-quality-closeout/commit-scope.md)、[992路径清单](../../../../docs/validation/2026-11-17-quality-closeout/commit-scope.json)。15个混合文件须按差异审查，其中7个源码/测试文件缺少整改前全文，不能安全机械拆分；本项完成仅指范围清单，不代表独立提交已构造或验证。
- [x] 6.3【R10/R11】核对日常 Web/AgentCore 端口和进程归属，必要时按现有入口启动；依赖5.1；记录加载源码与浏览器 IIFE 身份，检查纯宿主、Runtime、Harness 及受控执行，保留全部失败。普通 Agent 模型推理及真实业务结果不以入口冒烟替代。证据：[入口报告与全部尝试](../../../../docs/validation/2026-11-17-quality-closeout/REPORT.md)、[32个实际加载模块](../../../../docs/validation/2026-11-17-quality-closeout/loaded-server.json)、[浏览器结果](../../../../docs/validation/2026-11-17-quality-closeout/smoke-2026-11-17T05-56-11.027Z/result.json)。
