# 项目审计整改与验证

日期：2026-11-17。实施入口：[audit-quality-remediation](../../../openspec/changes/audit-quality-remediation/tasks.md)。统一问题清单：[原项目审计](../2026-11-17-project-quality-audit/REPORT.md)，已合并现代前端 MW-01～07。原始审计报告、失败记录及既有脏改动保留。

## 验证状态

已完成22项处置和本轮确定性工程验收。证实的缺陷已修复，未经证明的审计推断已撤回，真实模型与业务缺口继续开放。最终 `npm run verify:contract` 于北京时间 2026-11-17 13:32:50～13:36:59 执行，七步均退出0；[manifest](gate-05/manifest.json)记录 `changedDuringRun=[]`、`notRun=[]`。

| 检查 | 最终结果 | 证据 |
| --- | --- | --- |
| 类型与生产 unused | 通过 | [typecheck](gate-05/typecheck.log) |
| 文档与迁移 | 9份当前入口、888条迁移本地链接通过；7项迁移行为测试通过，原始TCO身份缺口显式保留 | [docs](gate-05/docs.log) |
| OpenSpec | 15项通过，0失败；保留一条既有长 Requirement INFO | [specs](gate-05/specs.log) |
| 单元/契约/集成 | 1539通过、7条件跳过；其中5项为真实模型测试，另2项产物检查在随后构建阶段通过 | [unit](gate-05/unit.log) |
| 构建 | Web与IIFE构建成功，2项产物断言通过；既有大chunk提示保留，未调高警告阈值 | [build](gate-05/build.log)、[16份构建身份](build-identity.json) |
| 完整确定性浏览器 | Chrome 206/206通过，0跳过 | [e2e](gate-05/e2e.log) |
| 独立P0门禁 | 六组完整任务6/6；发现30/30、候选30/31、机械17/17、误点击0/10，原阈值全部通过 | [p0](gate-05/p0-report.json) |

本机为 Node 26.10.0、Chrome 157.0.8103.79。默认环境固定 baseline，清空真实 provider 凭据及 opt-in；P0仅使用本机HTTP模型替身。观察到的35个本轮子进程全部退出，见[清理记录](gate-05-cleanup.json)。后续仅更新交付文档与校准快照，产品/测试/脚本/构建身份一致性由[收尾身份记录](finalization-identity.json)核对，文档与规格补验见[收尾检查](docs-final.log)。

## 规则与流程先行

- README/CONTEXT 统一指向 OpenSpec 当前入口；保留 R01～R16 和原 M/I/JEV/TCON 编号，将规则映射为四组交付检查，不以增加规则数量代替执行。
- TCO 收敛为覆盖、风险及证据入口；旧正文按字节冻结。迁移 checker 区分维护文档与冻结来源，恢复了匹配原登记哈希的历史 Git blob。最初 2026-09-28 TCO 身份仍明确标记未确认。
- `npm run verify:contract` 为唯一完整工程入口，`npm run verify` 为其别名；本地与 CI 共用类型/生产 unused、文档/迁移、OpenSpec、单元、构建、确定性 E2E、P0 七步。
- 门禁保存命令、退出码、未执行项、取消状态、初始 dirty 状态和源码哈希；运行中新增、删除或修改受检文件会令最终结果失败。付费模型开关和凭据清空，不读取或展示 `.env` 内容。
- 取消不能被子进程 exit 0 覆盖；脚本测试验证真实子进程行为。模型成功判据要求明确 ready 终态、独立页面值、未提交及无失败，waiting/failed 不再算完成。

治理与失败记录见 [governance.md](governance.md)、[gate-review.md](gate-review.md)、[detached 后代清理补验](gate-detached.md)、[test-quality.md](test-quality.md)。CI action 标签已在官方 Git 仓库核对，见 [ci-actions.txt](ci-actions.txt)；远端 CI 和分支保护未运行或修改。

## 22 项处置

| 编号 | 处置与判定范围 | 证据入口 |
| --- | --- | --- |
| Q01 | SDK 日志边界脱敏；补充小写 token 状根字符串泄露反例及修复 | [sdk.md](sdk.md)、[6项日志回归](logger-root-green.log) |
| Q02 | 批执行和恢复观察双故障仍返回关联回执；未知读回不伪造，真实批次保留成功前缀 | [sdk.md](sdk.md)、[独立复核](independent-review.md) |
| Q03 | stale 回执在 phase 分派前按连接和请求归属消费，不关闭下一任务 | [server.md](server.md) |
| Q04 | 三条成功型真实模型用例统一严格完成 oracle；本地反例通过，真实调用未执行 | [test-quality.md](test-quality.md) |
| Q05 | 当前权威入口统一，归档链接与活动变更清单检查自动化 | [governance.md](governance.md) |
| Q06 | 修复维护文件误作冻结源和不存在的提交身份；原迁移来源缺口未伪造 | [governance.md](governance.md) |
| Q07 | 撤回 dirty 自动失信的判断；使用文件所有权、初态与 hash 核对交付 | [决策记录](decisions.tsv) |
| Q08 | 停止索引统一为零基失败项或下一未执行项；null 读回形成独立事务，实际恢复后不会覆盖 | [server.md](server.md)、[独立复核](independent-review.md)、[601项回归](journal-null-green.log) |
| Q09 | 完整门禁包含确定性 P0；修复陈旧模型替身及 DOM oracle，撤回无合同依据的分母修改建议 | [p0.md](p0.md)、[门禁脚本](../../../scripts/verify-contract.mjs) |
| Q10 | 摘要正文只保留一份，分类引用事务身份；历史修改按顺序保留，默认 baseline 不变 | [server.md](server.md) |
| Q11 | 退出不能闭环的 candidate 半协议、UI 与 confirm；使用现行 user.question/answer | [前端退休映射](frontend.md)、[协议 GREEN](protocol-green.log) |
| Q12 | 删除正式 AgentCore 不可达 JEV 状态及 benchmark 死注入；保留独立实验 Controller | [server.md](server.md) |
| Q13 | 批单动作复用 Adapter 计划，补充观察故障保留 Generic；已派发或派发未知不重放 | [sdk.md](sdk.md)、[独立复核](independent-review.md) |
| Q14 | TCO 移除逐轮重复历史，保留原文与编号追溯 | [governance.md](governance.md) |
| Q15 | 退休四个有替代覆盖的永久 skip，改用脚本行为测试、生产 unused 检查并删除无消费者文件 | [test-quality.md](test-quality.md)、task 3.4 |
| MW-01 | 原生宿主模态中的 SDK 输入与发送，保持背景不可交互 | [前端矩阵](frontend.md) |
| MW-02 | hidden 与实际显示、键盘可达状态一致 | [前端矩阵](frontend.md) |
| MW-03 | 活动统计更新保持焦点、草稿和选择；打开/关闭明确回焦点 | [前端矩阵](frontend.md) |
| MW-04 | 移除输入框行内 outline 抑制，真实浏览器核对焦点样式 | [前端矩阵](frontend.md) |
| MW-05 | 标准夹具使用真实 showModal 生命周期与关闭状态同步 | [前端矩阵](frontend.md) |
| MW-06 | 自由文本使用持续可见且显式关联的标签 | [前端矩阵](frontend.md) |
| MW-07 | 突发定位事件按帧合并并处理异步/销毁边界；不宣称未测的 INP 收益 | [前端矩阵](frontend.md) |

原审计另外列出五项“形状重构候选”，未列为缺陷。本轮逐项保留现行实现：provider schema 注释保留兼容原因；projectionVariant 默认值保留独立调用方语义；DOM 能力检测不改造成新接口层；测试夹具叙述不为抽象而抽象；benchmark 的用户接受证据对象不在没有失败案例时重写。这些建议没有可证明的行为收益，不能以增加改动量标记“优化”。原文及其未来触发范围保留。

## 尝试与版本

起始 HEAD 为 `247a6e50e529cc14a64db43ba8bf6a695a615e21`。修复前 167 个源码文件身份位于[原审计清单](../2026-11-17-project-quality-audit/raw/static-audit.json)；该清单先于本轮修复，未事后伪造 before。

切片报告分别保留 RED、无效夹具尝试、超时、处理中的类型错误、GREEN 和后续补验。主集成的两次类型失败位于 [首次](typecheck-integration-first.log)、[第二次](typecheck-integration-second.log)：先是并行候选协议迁移，再是 benchmark 旧状态与测试流类型引用。它们是集成错误，不充当产品旧错新对证据。

[docs 集成检查](docs-integrated.log)与[日志合同补充校验](spec-log-contract.log)已执行。定向轮次有重复测试，不能相加为独立覆盖数。

| 完整门禁尝试 | 结果与纠正 | 原始证据 |
| --- | --- | --- |
| gate-01 | typecheck 失败，删除兼容旁路后遗留 unused import；修正后再运行 | [manifest](gate-01/manifest.json)、[console](full-gate-01.console.log) |
| gate-02 | 类型/文档/规格通过；1534 单元通过、1 失败、7 跳过。benchmark 清单读取已删除 tracked 文件提前退出；修复后5项定向通过 | [manifest](gate-02/manifest.json)、[console](full-gate-02.console.log)、[补验](benchmark-manifest-green.log) |
| gate-03 | 1536 单元通过、7 跳过，构建与203项 E2E 通过；P0 期间因独立审查发现 journal 缺陷而主动取消，整轮退出1 | [manifest](gate-03/manifest.json)、[console](full-gate-03.console.log) |
| gate-04 | 七步退出0，1539单元通过/7跳过、构建2项通过、205项E2E与P0六组通过，源码运行中无变化；但独立复核发现原生select错值假阳性，不能作为最终验收 | [manifest](gate-04/manifest.json)、[console](full-gate-04.console.log)、[P0报告](gate-04/p0-report.json)、[原始探针](p0-independent-review/stdout.log) |
| gate-05 | 修复oracle并经独立复核后，七步全部退出0；1539单元通过/7条件跳过、构建2项、206项E2E、P0六组全部通过，源码运行中无变化 | [manifest](gate-05/manifest.json)、[console](full-gate-05.console.log)、[P0报告](gate-05/p0-report.json) |

gate-03 取消后本轮 detached Vite 曾残留，已按确认的 PID/父子关系清理；修复及真实子孙进程验证见 [gate-detached.md](gate-detached.md)。P0 另有四次定向尝试，含360秒超时和中间 oracle 错误，逐轮保留在 [p0.md](p0.md)。SDK 128项旁路通过曾错误覆盖真实缺陷，已撤回其证明力并补真实入口 RED/GREEN；日志根字符串漏项也保留 RED，未将这些失败从结论删除。

独立只读复核检查了未知派发、真实批前缀、接管回执、无读回事务及实际恢复路径，见 [independent-review.md](independent-review.md)。其中临时探针没有落盘的部分明确标为会话交接意见，不能替代可重跑的仓库回归。

gate-04 的原生 select 假阳性由真实浏览器补出[RED](p0-native-select-red.log)，修复后[3项 GREEN](p0-native-select-green.log)拒绝错选项、错金额/缺行、未ready、样式差异和combobox搜索词。该轮观察到的34个本次进程全部退出，见[清理记录](gate-04-cleanup.json)；产品源码未因这次 oracle 修复再变，仍须重跑受影响完整验收。

## 未验证边界

本轮未调用真实 provider、Langfuse 或生产 Maycur，没有业务 UAT、候选输入收益、性能提升或线上部署结论。没有提交、归档 change 或重启日常服务。已验证的受控浏览器不能证明其他浏览器、屏幕阅读器或全部 WCAG 要求；远端 CI 强制规则仍由仓库管理配置决定。

Firefox/WebKit、宿主 Shadow DOM 内原生dialog、软键盘和Windows进程树未认证。2026-09-28 原TCO迁移身份仍无法确认；当前维护入口和可恢复历史哈希已校准，不以新快照覆盖缺失历史。治理切片原14文件快照保存在[旧checkpoint](profile-source-governance-checkpoint.json)，最终[来源清单](../../../openspec/migration/profile-source-manifest-2026-11-17.json)只表示当前校准身份。
