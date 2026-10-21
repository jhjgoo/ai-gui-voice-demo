# 尚未闭合的开发与验证

以下逐文保留 open_items，不代表每项都尚无代码；可能是已实现但缺当前证据。先按 project-context 的状态边界核对，再建立或并入对应 change，不照旧计划重复实现。原始里程碑、测试编号不重编。未来平台/语音/生产接入见 [roadmap](../roadmap.md)。

## foundation

### [2026-08-19-ai-gui-voice-demo-m1.md](../../docs/superpowers/plans/2026-08-19-ai-gui-voice-demo-m1.md)

- M1 checkbox 未勾选不能判为未实现；当前背景记录自动验收完成，但本次未重跑。
- 计划中的真实 LLM 人工验收不能从自动用例或期望输出推定通过；真实 Maycur、Voice、生产回迁均保留 roadmap。

### [2026-08-21-demo-model-thinking-controls.md](../../docs/superpowers/plans/2026-08-21-demo-model-thinking-controls.md)

- 勾选完成及旧全量验证记录仅为历史证据；本次读取 provider 构造代码，未调用真实模型。

### [2026-08-21-m1-acceptance-closeout.md](../../docs/superpowers/plans/2026-08-21-m1-acceptance-closeout.md)

- 保留实现出入，不在本迁移删除兼容代码或伪称修复。
- 真实模型及真实 App/H5 结果仍须独立证据。

### [2026-08-21-runtime-mode-switch.md](../../docs/superpowers/plans/2026-08-21-runtime-mode-switch.md)

- 真实 provider 可用与真实运行效果不由 health 声明证明。
- JEV 恢复已知缺陷不得通过复用 Agent 模式或旧测试预期消解。 补充裁决：9月28日恢复计划已报告机制修复及974/145自动回归；TCO的未实施措辞有漂移，仍开放的是完整真实任务与业务推广验收，不能把历史反例直接称为现存未修。

### [2026-08-24-m2a-closeout-m2b-handoff.md](../../docs/superpowers/plans/2026-08-24-m2a-closeout-m2b-handoff.md)

- M3 真字段语义及安全局部续填仍未交付；自动回归不证明真实业务。
- 生产 token 用户/页面/有效期校验需正式接入，环境 token 比较不是完成证明。

### [2026-08-24-m2a-zero-intrusion-runtime.md](../../docs/superpowers/plans/2026-08-24-m2a-zero-intrusion-runtime.md)

- 原 Task 6 手工 Agent 操作与该阶段未提供模型 UI 矛盾；完成记录明确真实模型不是 M2a 出口，未据此声称通过。
- 真实生产 token、权限、跨路由/断线恢复与 M3 Adapter 未由 M2a 自动回归覆盖。

### [2026-08-24-m2b-collaboration-interaction.md](../../docs/superpowers/plans/2026-08-24-m2b-collaboration-interaction.md)

- 137/17 等旧测试计数不作为当前结果；不从完成勾选推断真实业务通过。
- 无障碍、移动端视觉、真实页面字段绑定及平台恢复仍按 roadmap 补证。

### [2026-08-12-ai-gui-voice-product-direction-design.md](../../docs/superpowers/specs/2026-08-12-ai-gui-voice-product-direction-design.md)

- 10～15 单/100 明细、3～5 小时、50%/70%/60% 等数字未被本次验证；不可作对外承诺。
- 统一 AI 工作台和通用表单引擎的进入信号保留，均未声称上线；试点与正式 PRD/埋点仍待执行。

### [2026-08-19-ai-gui-voice-independent-demo-design.md](../../docs/superpowers/specs/2026-08-19-ai-gui-voice-independent-demo-design.md)

- 真实页面 Generic Spike 和 Adapter uplift 仍需 M3 证据；Playwright 注入不能证明生产 CSP/CORS/鉴权。
- 真实语音、MCP/业务收集、100 明细性能与生产平台非当前 Demo 完成项。

### [2026-08-19-platform-adapter-plugin-architecture-design.md](../../docs/superpowers/specs/2026-08-19-platform-adapter-plugin-architecture-design.md)

- 真实 Maycur Adapter 尚未完成；PageAdapter seam 与 Demo Adapter 不能替代 M3。
- Web/H5 是否共享入口、稳定字段语义、版本/降级策略需真实 Spike；长期 hook 及发布治理按证据再收敛。

### [2026-08-21-m1-acceptance-closeout-design.md](../../docs/superpowers/specs/2026-08-21-m1-acceptance-closeout-design.md)

- 当前 HTTP 兼容是否后续清理需独立变更，本次保留事实。
- 不复述旧通过数量，不把未跑真实模型记为通过。

### [2026-08-21-runtime-mode-switch-design.md](../../docs/superpowers/specs/2026-08-21-runtime-mode-switch-design.md)

- agentAvailable/jevAvailable 是配置检测不是远端 smoke。
- Gate 开启的 scripted 可触发服务端判断，不套用无 Gate 的零模型证明。

### [2026-08-24-two-track-roadmap.md](../../docs/superpowers/specs/2026-08-24-two-track-roadmap.md)

- 真实模型和真实 Maycur UAT、M3 范围与 oracle 仍需冻结；不能让 JEV fixture 通过替代。
- 生产权限/灰度/审计、第二平台、多平台表单、附件自动上传、自动最终提交不是已承诺交付。

### [2026-08-24-zero-intrusion-sdk-runtime-design.md](../../docs/superpowers/specs/2026-08-24-zero-intrusion-sdk-runtime-design.md)

- 旧 M2b 完成条目仍写 session.patch，不能据其状态断言当前协议。
- 真实 Adapter、生产鉴权、语音与跨文档/持久化恢复需独立里程碑证据。

## sdk

### [2026-08-25-demo-runtime-entry.md](../../docs/superpowers/plans/2026-08-25-demo-runtime-entry.md)

- 生产 Token 的用户、页面和有效期仍需外部 validateBootstrapToken 集成。

### [2026-08-25-floating-bookmark-runtime.md](../../docs/superpowers/plans/2026-08-25-floating-bookmark-runtime.md)

- Web/H5 视觉与可访问性深测不由该旧自动测试数量证明。

### [2026-08-25-m2c-page-controller-recovery.md](../../docs/superpowers/plans/2026-08-25-m2c-page-controller-recovery.md)

- 真实陌生页面恢复与 App/H5 尚未因此获得验收证据。

### [2026-08-26-agent-action-reason.md](../../docs/superpowers/plans/2026-08-26-agent-action-reason.md)

- Step 5 明确待用户页面手验；不将其余勾选当作该手验已完成。

### [2026-08-26-dev-watch-launcher.md](../../docs/superpowers/plans/2026-08-26-dev-watch-launcher.md)

- 本次不启动服务，不证明端口当前可用；Windows 回收行为与 POSIX 不同，不能由静态配置断言全平台生命周期通过。

### [2026-08-26-local-bookmark-any-origin.md](../../docs/superpowers/plans/2026-08-26-local-bookmark-any-origin.md)

- 任意来源例外只用于本机 Demo，生产身份集成仍待交付。

### [2026-08-26-m2d-page-controller-parity.md](../../docs/superpowers/plans/2026-08-26-m2d-page-controller-parity.md)

- 真实 Portal 动画和页面样本需分层验证；历史勾选不是当前通过证据。

### [2026-08-26-remove-demo-cheats.md](../../docs/superpowers/plans/2026-08-26-remove-demo-cheats.md)

- 构建字符串检查只是边界保护，不能单独证明没有隐式作弊；需独立 oracle 与真实业务 UAT。

### [2026-08-26-runtime-debug-logging.md](../../docs/superpowers/plans/2026-08-26-runtime-debug-logging.md)

- 错误级日志仍可能带页面证据，真实页面共享 Console 内容前需按实际内容处理；本规格不建立上传/存储渠道。

### [2026-08-27-page-agent-inspired-action-outcome-verification.md](../../docs/superpowers/plans/2026-08-27-page-agent-inspired-action-outcome-verification.md)

- 当前 executeCore catch 将异常包装 unsupported/not-sent，派发后异常的真实不确定性表达须单列技术债，文档不虚构修复。

### [2026-08-28-adversarial-demo-runtime.md](../../docs/superpowers/plans/2026-08-28-adversarial-demo-runtime.md)

- Demo Adapter 通过不代表 M3 Maycur Adapter；真实模型和真实组件 UAT 独立。

### [2026-08-28-ant-design-travel-demo-stabilization.md](../../docs/superpowers/plans/2026-08-28-ant-design-travel-demo-stabilization.md)

- 未重跑六矩阵；复杂差旅全规则是否当前完整通过不能由计划预期 PASS 推断。

### [2026-08-28-generic-dom-sdk-runtime.md](../../docs/superpowers/plans/2026-08-28-generic-dom-sdk-runtime.md)

- 未知派发异常与 null observation 的当前 schema 表达仍有边界，保留缺口；不宣称全部旧目标已完。

### [2026-08-28-p0-dom-benchmark.md](../../docs/superpowers/plans/2026-08-28-p0-dom-benchmark.md)

- 2026-08-28 报告 real model 未运行；当前真实模型、真实 Maycur 与费用收益仍开放。

### [2026-08-25-demo-runtime-entry-design.md](../../docs/superpowers/specs/2026-08-25-demo-runtime-entry-design.md)

- 生产 Token 发放与身份集成仍非当前实现，真实 Maycur Adapter 不在本设计验收内。

### [2026-08-25-floating-bookmark-runtime-design.md](../../docs/superpowers/specs/2026-08-25-floating-bookmark-runtime-design.md)

- H5 抽屉属于当时后续方向，不能推断 Native/App 能力已交付。

### [2026-08-25-m2c-page-controller-recovery-design.md](../../docs/superpowers/specs/2026-08-25-m2c-page-controller-recovery-design.md)

- Page-Agent 上游行为引用是历史研究材料，本次未联网复核或引入新依赖。

### [2026-08-25-task-input-runtime-panel-design.md](../../docs/superpowers/specs/2026-08-25-task-input-runtime-panel-design.md)

- 基础输入已迁移，源文明确“活动内容进一步丰富另行规划”，不当作未定义智能计划已完成。

### [2026-08-26-m2d-page-controller-parity-design.md](../../docs/superpowers/specs/2026-08-26-m2d-page-controller-parity-design.md)

- 文头“待审阅”不代表现实现未落地；实际覆盖以版本化证据，真实 Maycur Spike 仍开放。

### [2026-08-26-runtime-debug-logging-design.md](../../docs/superpowers/specs/2026-08-26-runtime-debug-logging-design.md)

- debug 含真实页面内容，不能把本地诊断无条件当成生产遥测安全摘要。

### [2026-08-27-generic-dom-affordance-runtime-design.md](../../docs/superpowers/specs/2026-08-27-generic-dom-affordance-runtime-design.md)

- 真实 Maycur/中文候选与 App/H5 不由 P0 fixture 推广；当前派发后异常 schema 表达仍需技术核对。

### [2026-08-28-ant-design-travel-demo-stabilization-design.md](../../docs/superpowers/specs/2026-08-28-ant-design-travel-demo-stabilization-design.md)

- 差旅完整字段、规则与六矩阵当前通过需重跑；真实 Maycur 适配与生产金额/业务效率验收未完成。

## agent

### [2026-08-31-interaction-fallback-human-handoff.md](../../docs/superpowers/plans/2026-08-31-interaction-fallback-human-handoff.md)

- 真实宿主页受控输入框拒绝写入与用户接管恢复仍需复验；不得由历史 fallback 单测推断全控件成功。
- 历史固定限次停机尚在 Agent 源码，需后续改造并对真实需要重复的正常路径验证。

### [2026-09-01-agent-context-projection-observability.md](../../docs/superpowers/plans/2026-09-01-agent-context-projection-observability.md)

- 真实长任务压缩后输入曲线、usage 缺失时估算误差以及摘要网络/格式失败对用户的影响仍需证据。
- tokenizer 和最终投影仍超预算时的明确处理属于未完成能力，不能声称现有裁剪已经保证供应商接受。

### [2026-09-01-agent-usage-title-metadata.md](../../docs/superpowers/plans/2026-09-01-agent-usage-title-metadata.md)

- 不同提供商缺失/部分 usage、失败调用及长标题实际界面展示未在本次重跑。

### [2026-09-01-browser-temporal-context.md](../../docs/superpowers/plans/2026-09-01-browser-temporal-context.md)

- 跨时区、午夜/DST 切换与观察更新时机的真实页面验证仍需补齐；不宣称已具备业务日历解释器。

### [2026-09-08-compact-collaboration-workbench.md](../../docs/superpowers/plans/2026-09-08-compact-collaboration-workbench.md)

- 真实宿主焦点、200% 缩放、读屏与移动端视觉可用性仍有未覆盖验证，合成 E2E 不代表全部通过。

### [2026-09-09-agent-decision-structured-output-ask-user.md](../../docs/superpowers/plans/2026-09-09-agent-decision-structured-output-ask-user.md)

- 真实提供商工具参数、一次 repair 后不改变用户意图及宿主问答恢复需持续验证；旧未勾选任务不能据此推断当前未实现。

### [2026-09-09-page-agent-backed-agent-loop-stability.md](../../docs/superpowers/plans/2026-09-09-page-agent-backed-agent-loop-stability.md)

- 历史 real-model 单字段 smoke 不能证明长任务稳定；恢复重复和不同字段同名点击仍需反例与正常邻近案例。

### [2026-09-10-agent-decision-schema-and-composite-control-stability.md](../../docs/superpowers/plans/2026-09-10-agent-decision-schema-and-composite-control-stability.md)

- 异步挂载/替换元素/归属未知的真实页面仍需验证；有限反馈体积和 flush 截止的单测不是远端观测完整性证明。

### [2026-09-10-runtime-task-origin-routing.md](../../docs/superpowers/plans/2026-09-10-runtime-task-origin-routing.md)

- 真实弱网/首启 UAT、全部暂停/取消浏览器交错及远端 trace 关联完整性仍未由迁移验证。

### [2026-09-11-date-range-gridcell-owner-fix.md](../../docs/superpowers/plans/2026-09-11-date-range-gridcell-owner-fix.md)

- 修订后的 synthetic owner 正例不能证明真实 Maycur 日期区间已通过；保留现场复验缺口。
- SDK 归属解析的实现细节由 SDK 域负责，本域只迁移 Agent 消费事实与验证要求。

### [2026-09-15-action-authorization-user-copy.md](../../docs/superpowers/plans/2026-09-15-action-authorization-user-copy.md)

- 真实宿主授权弹层的焦点、快捷选项和授权与当前动作一致性尚需回归；迁移没有触发真实授权。

### [2026-09-15-anchored-user-question.md](../../docs/superpowers/plans/2026-09-15-anchored-user-question.md)

- 焦点被宿主弹框抢走和有限问题缺快捷选项是已报告待复验证据缺口，不能在本次迁移声称解决。
- 触屏/读屏/200% 缩放与过期锚点异步回调需要实际覆盖，保留既有测试入口。

### [2026-09-15-page-loading-wait.md](../../docs/superpowers/plans/2026-09-15-page-loading-wait.md)

- 真实 Maycur 初始加载、慢响应及连续等待后的任务正确性仍待现场验证；累计等待治理为未完成项。

### [2026-09-17-agent-prompt-contract-hardening.md](../../docs/superpowers/plans/2026-09-17-agent-prompt-contract-hardening.md)

- 每模型每场景 5 次、thinking enabled、真实长任务和宿主页未完成；两模型各一次合成结果不能声称生产稳定。

### [2026-08-31-interaction-fallback-human-handoff-design.md](../../docs/superpowers/specs/2026-08-31-interaction-fallback-human-handoff-design.md)

- 固定失败计数仍在源码，最新 Gate 边界的迁移尚未实现；真实接管/受控输入恢复待验证。

### [2026-08-31-workspace-session-and-run-controls-design.md](../../docs/superpowers/specs/2026-08-31-workspace-session-and-run-controls-design.md)

- 内存工作区不提供重启恢复、跨设备/账户持久化；语音/H5 后续阶段不能当成已实现。
- 技术策略缓存由 SDK 域追踪实现状态，本域迁移其跨 run 使用限制而非声称缓存覆盖所有控件。

### [2026-09-01-agent-context-projection-observability-design.md](../../docs/superpowers/specs/2026-09-01-agent-context-projection-observability-design.md)

- 真实长表单 token 曲线、摘要失败用户体验、usage 缺失估算精度和真实内容脱敏复核尚待覆盖。

### [2026-09-01-agent-context-projection-observability-test.md](../../docs/superpowers/specs/2026-09-01-agent-context-projection-observability-test.md)

- 原候选 TCON-CTX-05/06 与 CH 真实执行证据仍欠缺；不创建新编号或伪造新执行报告。

### [2026-09-01-agent-usage-title-metadata-design.md](../../docs/superpowers/specs/2026-09-01-agent-usage-title-metadata-design.md)

- 跨提供商缺失 usage、失败消息和兼容活动的真实展示仍需现场确认。

### [2026-09-09-agent-tool-call-efficiency-accuracy-design.md](../../docs/superpowers/specs/2026-09-09-agent-tool-call-efficiency-accuracy-design.md)

- 真实长任务、复合控件异步归属、修复后模型反复请求动作和 end-to-end 成功率仍未证明。

### [2026-09-17-agent-prompt-contract-hardening-design.md](../../docs/superpowers/specs/2026-09-17-agent-prompt-contract-hardening-design.md)

- 5 次重复评估、thinking enabled、真实 Maycur/H5 与長任务仍是未验证；无本次执行结果。

## jev

### [2026-09-21-agent-compact-action-space.md](../../docs/superpowers/plans/2026-09-21-agent-compact-action-space.md)

- 复杂同名对象/大页投影复验

### [2026-09-21-agent-jev-composite-control-decision-contract.md](../../docs/superpowers/plans/2026-09-21-agent-jev-composite-control-decision-contract.md)

- 真实实体选择读回和错表面恢复；目标完成不能仅看label/value

### [2026-09-21-agent-jev-shared-action-index.md](../../docs/superpowers/plans/2026-09-21-agent-jev-shared-action-index.md)

- 新scope/旧句柄与完整索引当前版本回归

### [2026-09-21-jev-atomic-execution.md](../../docs/superpowers/plans/2026-09-21-jev-atomic-execution.md)

- value applied失败和复杂对象保存仍需真实组件验证

### [2026-09-21-jev-local-recovery.md](../../docs/superpowers/plans/2026-09-21-jev-local-recovery.md)

- 未知效果对账及三模式恢复隔离验收

### [2026-09-21-jev-mode.md](../../docs/superpowers/plans/2026-09-21-jev-mode.md)

- 真实provider与全任务结果补证

### [2026-09-21-jev-scope-observability.md](../../docs/superpowers/plans/2026-09-21-jev-scope-observability.md)

- Langfuse真实input/output与请求数量对账

### [2026-09-22-jev-action-judgment-gate.md](../../docs/superpowers/plans/2026-09-22-jev-action-judgment-gate.md)

- Gate跨模式/batch/授权恢复完整路径与误拦回归

### [2026-09-22-shared-page-execution-jev-autonomy.md](../../docs/superpowers/plans/2026-09-22-shared-page-execution-jev-autonomy.md)

- 真实 Maycur 法人、同名保存、新建菜单、异步级联、日期、补值/修改 UAT 未完成；Web/App/H5 分开，M4 草稿人工时间至少下降30%另测。
- 内部主模型单价、完整真实费用、代表性任务扩量仍待；保留 No-Go，历史 B/D 28/36对34/36、C/D13/36对36/36仅为计划报告的合成证据。
- 后续恢复修复仍沿 JEV-R1/R3/R4/R5/R6；确认框快捷选项/焦点与任意站点自动跨文档注入独立后置。

### [2026-09-24-jev-development-validation.md](../../docs/superpowers/plans/2026-09-24-jev-development-validation.md)

- Task11真实Maycur/UAT五项未完成；9/25本地复杂组件五字段trace不是生产业务页、不是M3完成。
- TCON-JEV04/05/08恢复/补充/PLANpatch缺陷复开，按9/28 JEV-R1/R3/R4/R5/R6修复，分别完成机制、本地任务和业务推广出口。 补充裁决：9月28日恢复计划已报告机制修复及974/145自动回归；TCO的未实施措辞有漂移，仍开放的是完整真实任务与业务推广验收，不能把历史反例直接称为现存未修。
- 方案B同口径增益、方案C触发条件、费用与全当前provider证据需按实际结果判定；不得仅凭任务勾选宣称胜过A。
- 9/28对象目标/可信进度/相关备值/管理信息外移/问题分责与覆盖增量继续独立追溯，不被旧fieldIntents工作覆盖为已完成。

### [2026-09-28-jev-recovery-acceptance-repair.md](../../docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md)

- 原任务1～6未闭合项逐组进入recovery tasks；完整任务与真实业务R6未通过

### [2026-09-21-jev-atomic-execution-design.md](../../docs/superpowers/specs/2026-09-21-jev-atomic-execution-design.md)

- JEV-R6真实业务推广仍未满足；9/28当前计划记录机制修复已落地但真实任务验收未通过，候选prompt不是已部署结论。
- 真实中文候选准确率、重复对象、日期/动态行与全成本需现版本独立验证；两条历史trace及早期合成变慢只作诊断，不补造因果或新成绩。

### [2026-09-21-jev-local-recovery-design.md](../../docs/superpowers/specs/2026-09-21-jev-local-recovery-design.md)

- 源会话用户补充后第二次退出原因未记录，应保持未知，不能追写一个确定原因。
- 9/28计划已报告机制修复与部分provider/browser调查，但完整八类任务验收未全部通过，R6业务未执行。
- 真实scope覆盖、中文选择准确率、模型费用和App/H5仍需独立现版本证据；普通Agent ReAct保持原行为。

### [2026-09-22-jev-action-judgment-gate-design.md](../../docs/superpowers/specs/2026-09-22-jev-action-judgment-gate-design.md)

- Gate confidence校准与真实误拦/误放行

### [2026-09-22-shared-page-execution-jev-autonomy-design.md](../../docs/superpowers/specs/2026-09-22-shared-page-execution-jev-autonomy-design.md)

- 页首仅三类合成结果与实施计划后补12类矩阵不一致：按各自报告时间/范围保留，尚无本次重新执行确认。
- 30个代表任务多次运行、置信区间/尾部证据、中文任务校准与主模型真实成本仍需验证；小样本P95不保证稳定性。
- 真实Maycur及App/H5、M4人工时间、第三方自动注入与确认UI均未由专项自动回归交付；No-Go继续。

### [2026-09-23-jev-dispatch-state-flow.md](../../docs/superpowers/specs/2026-09-23-jev-dispatch-state-flow.md)

- 状态频率/候选形状/超预算扩展成本实验

### [2026-09-23-jev-plan-gate-dispatch-optimization.md](../../docs/superpowers/specs/2026-09-23-jev-plan-gate-dispatch-optimization.md)

- E真实试点/置信校准/成本未闭合，普通Agent对照、GateOn/Off分组

### [2026-09-24-jev-evidence-dispatch-options.md](../../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)

- 自动投影语义保留、中文同名绑定、B胜A、C预算增益及真实效能仍需冻结实验；19项目开源对照/外部作者演示不是本项目实测。
- 已知9/28恢复缺陷沿JEV-R修复；当前TaskMaterial为主路径，legacy slots只是兼容，不退回旧状态机。 补充裁决：9月28日恢复计划已报告机制修复及974/145自动回归；TCO的未实施措辞有漂移，仍开放的是完整真实任务与业务推广验收，不能把历史反例直接称为现存未修。
- 真实Maycur/App/H5、主模型费用、业务UAT与M4人工草稿时间未证明；有限样本零错对象不等于零风险，看过heldout调参须换新留出集。

### [2026-09-28-jev-parameter-business-value-optimization.md](../../docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)

- 每项收益仍假设；对象证据、输入实验、恢复验收三个change承接全部落地顺序

### [2026-09-28-jev-plan-prompt-evaluation.md](../../docs/superpowers/specs/2026-09-28-jev-plan-prompt-evaluation.md)

- 当前prompt真实留出质量及完整任务验证；新数据要避免留出污染
