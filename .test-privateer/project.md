# Test Privateer 项目配置

<!-- test-privateer-managed:start -->
## Setup 状态

- 配置契约版本：`test-privateer-project-profile/v2`
- Setup 状态：`ready`
- 最近校准时间：`2026-11-17`
- 依据版本或来源快照：可解析 Git commit `247a6e50e529cc14a64db43ba8bf6a695a615e21`；维护时工作树来源 SHA-256 见 `openspec/migration/profile-source-manifest-2026-11-17.json`。该 manifest 是校准时快照，后续来源变化按失效条件重核；dirty 状态本身不否定证据。旧无效提交仅在治理报告保留为纠错记录。
- 失效条件：项目规则、产品架构、OpenSpec 变更流程、`package.json` 测试入口、Playwright/Vitest 配置、TCO、治理责任、验证资产位置或真实模型/Langfuse 边界发生实质变化
- 当前阻塞：无
- 恢复入口：重跑 `setup-test-privateer`，按受影响表面定向复核来源与证据

## 适用范围

- 项目／模块：AI GUI Runtime、AgentCore 普通 Agent、浏览器 SDK、Demo Adapter、服务端协议与测试证据链（历史 JEV/Gate 运行时已于 2026-12-08 移除）
- 不适用范围：生产 Maycur 权限/审计/持久化断线恢复、真实 Maycur Adapter/UAT、语音、App/H5 及未授权真实业务数据操作

## 权威来源

- 项目规则：`AGENTS.md`
- 产品与架构：`openspec/project-context.md`；使用说明见 `README.md`
- 变更与验收合同：`openspec/README.md`、`openspec/roadmap.md`、`openspec/specs/*/spec.md`、`openspec/changes/*/`
- 构建与 CI：`package.json`、`vitest.config.ts`、`playwright.config.ts`、`.github/workflows/quality.yml`（已存在本地定义，远端运行未验证）
- 开发收尾约定：`AGENTS.md` 指向 `openspec/project-context.md` 的 Test Privateer 资产联动与四组门禁
- 项目测试地图：`testing/TCO.md`

## 权威测试资产索引

| 资产 | 权威位置 | 维护责任 | 访问边界 | 保留／失效条件 | 状态与恢复入口 |
| --- | --- | --- | --- | --- | --- |
| 项目 TCO | `testing/TCO.md` | 当前任务合成者 | 项目内公开文档；保留原 M/I/JEV/TCON 编号 | 项目覆盖、长期风险、架构或验收证据变化时定向更新 | ready |
| 需求测试资产 | `testing/requirements/**`、`testing/*/TCO.md` | 对应需求分析合成者 | 项目内公开文档 | 需求合同、用例、证据或编号映射变化时更新 | ready |
| 测试 Run | `docs/validation/<验证主题>/` | 当前任务合成者 | 项目内版本化报告；真实业务材料须脱敏 | 与报告记录的源码/构建身份、Prompt、配置、模型和命令绑定 | ready |
| 原始证据 | Run 目录内 `raw/`、结果文件、日志、trace 或报告引用的外部受控存储 | 当前任务合成者 | 不复制、提交或回显秘密；远端观测须按同调用身份对账 | 清理后仍可复核；版本或入口失效时重跑受影响检查 | ready：本轮确定性原始输出已保存并回读，见 `docs/validation/2026-11-17-quality-remediation/REPORT.md`；其他历史证据仍按原报告和 Git 记录核对 |
| 测试报告 | `docs/validation/**/REPORT.md` | 当前任务合成者 | 项目内公开文档；保留全部失败、跳过和未执行项 | 改动使证据失效时重跑并另立版本记录 | ready |
| 盲测子代理隔离输出 | 未配置 | 未配置 | 完整 Test Loop 未配置 | 未配置 | not_applicable：普通 Setup 未建立完整 Loop |

- 测试命令：`package.json` 的 `test`、`build`、`test:e2e`、`verify:contract`、`typecheck`、`docs:check`、`spec:check` 及显式实模型入口；命令存在不表示本次已通过

## 测试框架与驱动约定

| 测试表面 | 适用性 | 项目选定框架或入口 | 选择来源 | 六段入口／缺口 | Harness 状态 | 最近长期证据 | 阻塞／恢复入口 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 单元／契约／集成 | 适用 | Vitest：`npm test`（`tests/**/*.test.ts`） | `package.json`、`vitest.config.ts` | Prepare：测试文件与夹具；Start：Vitest 进程；Drive：函数/协议/服务端集成调用；Observe：独立断言与退出码；Preserve：正式 Run 写入 `docs/validation/` 并保留失败输出；Restore：测试自清理 mock/临时状态 | verified | `docs/validation/2026-11-17-quality-remediation/gate-05/unit.log` 与 manifest；仅本机确定性能力 | 无；源码变化后重跑受影响层 |
| 浏览器／E2E／UI | 适用 | Playwright Chrome：`npm run test:e2e` | `package.json`、`playwright.config.ts` | Prepare：本地页面、运行时与测试夹具；Start：配置内临时 Web/AgentCore 服务与就绪 URL；Drive：Chrome 用户路径；Observe：页面终态、协议与业务断言；Preserve：Playwright 输出与版本化报告/原始证据；Restore：配置释放临时端口并关闭服务，失败残留写入报告 | verified | `docs/validation/2026-11-17-quality-remediation/gate-05/e2e.log`、`gate-05/p0-report.json`、`gate-05-cleanup.json`；本机Chrome | 真实业务与其他浏览器仍未验证 |
| 构建与产物契约 | 适用 | `npm run build`（TypeScript、Web/IIFE 构建及 `tests/build-output.test.ts`） | `package.json` | Prepare：当前源码与依赖；Start：构建命令；Drive：编译与产物生成；Observe：构建错误、退出码与产物断言；Preserve：正式 Run 记录版本和输出；Restore：无运行态残留 | verified | `docs/validation/2026-11-17-quality-remediation/gate-05/build.log` 与 `build-identity.json` | 无；构建变化后重跑 |
| 默认质量门禁 | 适用 | `npm run verify:contract`，包含类型、文档/迁移、OpenSpec、单元、构建、确定性浏览器和 P0 检查 | `package.json`、`scripts/verify-contract.mjs`、`.github/workflows/quality.yml` | Prepare：依赖与 Chrome；Start/Drive：同一脚本本地或 CI 执行；Observe：各命令退出码及断言；Preserve：`.logs/quality/`、测试输出与 Run；Restore：各 runner 清理临时服务 | verified | `docs/validation/2026-11-17-quality-remediation/gate-05/manifest.json` 与 `gate-05-cleanup.json`；仅本机能力，远端CI未验证 | 任一必需检查失败保持未通过，真实模型/业务验收仍为显式独立入口 |
| 真实模型／Agent 评测 | 适用，仅显式授权运行 | Playwright `RUN_REAL_LLM=1` 路径与项目验证脚本 | `playwright.config.ts`、`README.md`、`testing/TCO.md` | Prepare：用户临时提供模型配置和任务材料；Start：显式环境变量与目标服务；Drive：真实模型任务或对照脚本；Observe：页面/业务状态、trace、provider usage 与远端 Langfuse 同身份对账；Preserve：脱敏原始请求/观测和版本化报告；Restore：关闭本轮服务、浏览器和临时数据，不保存秘密 | declared_unverified | `docs/validation/**/REPORT.md` | 凭据只在运行环境字段中临时提供；缺少凭据、代理或远端对账时不得宣称验收 |
| 长任务性能对照 | 适用 | 项目自有 baseline/candidate 对照与 benchmark/验证脚本 | `openspec/changes/archive/2026-12-07-agent-long-task-efficiency/`、`testing/TCO.md`、`package.json` | Prepare：冻结任务、起始页面和配置；Start：同 provider/model/开关交错执行；Drive：完整 Runtime 任务；Observe：provider usage、耗时、正确率、副作用与保存 oracle；Preserve：全部失败和原始对照证据；Restore：清理本轮页面/服务状态并保留证据 | declared_unverified | `docs/validation/2026-10-20-agent-long-task-efficiency/` 及后续版本化报告 | candidate 未达 TCO 联合门槛前保持 baseline |

## 环境与安全边界

- 允许环境：本机确定性 Vitest/Playwright/构建；显式授权且凭据由运行环境提供时的真实模型、Langfuse 核对和受控真实页面验证
- 禁止环境与动作：默认验证不调用付费模型；不得操作生产业务数据、自动最终提交、上传附件或清理来源不明的既有数据；不得读取、复制、回显或提交 `.env`、API key、Token、Cookie 等秘密
- 网络、费用或共享资源限制：真实模型和远端观测须记录 provider/model、实际 usage、费用已知性、代理路由与同请求对照；Playwright 配置串行执行并分配临时端口

## 身份、数据准备和清理

- 账号／角色来源：确定性测试无需账号；真实模型只需运行环境中的 `OPENAI_API_KEY`、`OPENAI_BASE_URL` 等字段；真实 Maycur/UAT 身份由用户在授权时临时提供
- 数据准备入口：测试夹具、Playwright 临时服务、OpenSpec change 定义的任务材料；真实业务数据须由用户明确授权并脱敏
- 清理责任与边界：自动测试清理本轮页面、服务、浏览器和临时文件；真实业务额外对象只能在前端确认来源后清理，保存/提交结果必须独立读取
- 共享资源及串并行策略：Playwright `workers: 1`；真实模型、Langfuse、共享页面和共享账号按 Run 合同串行

## 质量门槛与责任角色

- 质量门槛及来源：`testing/TCO.md` 的 TCON/R 编号与 active change 验收条件；工程通过、模型接入、完整任务和业务验收分层判定
- 测试责任角色：当前任务合成者负责测试设计、执行记录与共享资产同步；独立审查/盲测仅在对应 Run 授权时加入
- 发布或风险接受角色：用户/产品负责人按 OpenSpec 决策记录确认；工程绿灯不能代替业务风险接受
- CI 必需检查与门禁含义：`.github/workflows/quality.yml` 已定义 `npm run verify:contract`，本地与 CI 共用同一确定性入口；远端运行和分支保护是否强制该 job 未验证。工程通过不代表 provider 或业务验收。

## 缺陷平台与 Finding 升级边界

- 缺陷平台／入口：OpenSpec active change tasks 与 `docs/validation/**/REPORT.md`
- 从 Finding 升级为缺陷的条件：有可复现输入或真实失败证据，且影响合同行为、验收证据、数据安全或业务结果；局部不确定保留为取证任务
- 创建、更新和关闭权限：当前任务合成者可记录和更新；合同范围、风险接受、归档和业务缺口关闭由用户确认

## 验证器与健康检查入口

- 启动入口与适用表面：`npm test`、`npm run build`、`npm run test:e2e`；Playwright 配置负责临时 Web/AgentCore 服务
- 就绪检查（Doctor）：Playwright webServer URL 与 AgentCore `/health`；真实模型配置由 `playwright.config.ts` 显式校验
- 用户路径驱动入口：Chrome E2E、Runtime Demo、真实模型 spec 和 change 授权的验证脚本
- 证据捕获与保留：版本化 `docs/validation/`、脱敏 raw 输出、trace/provider usage 与 Langfuse 同身份对账
- 清理与恢复：测试配置关闭临时服务；真实页面/业务残留按 Run 记录清理或交回用户决定
- 并行隔离条件：默认 E2E 串行；真实模型与真实业务会话不得并行共享状态
- 最近证据指针及失效条件：见各验证报告记录的源码/构建身份、配置和命令；未绑定当前版本的历史成功不证明新版本

## 完整 Test Loop 就绪

- 状态：`not_configured`
- 状态含义：普通 Setup 已建立项目配置；未承诺持续盲测、独立子代理合成或完整闭环运行
- 适用范围与依据：普通 Setup 只校准各测试入口；后续审计整改已验证本机确定性 Harness，但不自动建立持续盲测 Loop；完整 Loop 仍需独立的 Run 合同和盲测边界
- 项目治理前置项：引用上方资产、质量责任、缺陷权限和 CI 状态
- 唯一合成者及共享资产写入规则：未配置完整 Loop；普通任务仍由当前任务合成者维护共享资产

## 已确认补充

- `2026-11-17` — 全项目普通 Setup — 用户 — 授权创建唯一 Test Privateer 配置并接入项目协作入口；未授权运行产品测试、安装依赖、修改 CI 或配置模型
- `2026-11-17` — 审计整改 — 用户 — 后续授权 `audit-quality-remediation` 实施与确定性质量入口、测试和本地 CI 定义；本轮不运行付费模型或真实业务 UAT。此授权不改写前次 Setup 的执行边界。

## 未决配置

- 普通 Setup 无待确认项。CI 本地定义已有后续授权，远端运行与分支保护仍未验证；完整 Loop 或真实业务 UAT 沿各自授权范围另行处理。
<!-- test-privateer-managed:end -->

## 人工说明

受管区外内容由项目成员维护，Setup 重跑不得删除或改写。
