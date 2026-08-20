# AI + GUI Voice Demo — M1

独立的 TypeScript 技术验证：已确认的费用报销 `FormSession` 由 AgentCore 通过受类型约束的页面工具操作宿主表单。表单 DOM 始终属于宿主页面；最终提交只允许用户使用宿主的原生“提交报销单”按钮完成。

## 本地运行

需要 Node.js 20+。先安装依赖：

```bash
npm install
```

在两个终端分别启动 AgentCore 和 Web：

```bash
npm run dev:server
```

```bash
npm run dev:web
```

然后打开终端输出的 Web 地址，点击右侧“开始填写”。M1 预期填完五个主表字段和两条费用明细，时间线到达 `task.ready_for_submit`；Agent 对“提交报销单”的探测会得到 `blocked`，这证明安全边界生效，不是需要绕过的失败条件。

真实手工运行必须同时设置以下环境变量：

```bash
export OPENAI_API_KEY='...'
export OPENAI_MODEL='...'
```

`DEMO_MODEL=scripted` 仅用于自动测试中的确定性 AgentCore，不能作为正常手工运行的模型配置。

## 自动验证

```bash
npm test
npm run test:e2e
```

端到端测试会自行以测试环境启动 `DEMO_MODEL=scripted` 的 AgentCore；不需要也不应为测试填写 OpenAI 凭据。

## M1 范围

M1 包含同文档内的桌面表单与移动视口全屏 Modal 验证。它不包含语音、Platform Adapter、真实 Maycur 页面、App WebView 或 Native Bridge。不会创建真实单据、调用提交接口，或自动提交表单。

## 验证记录

### 自动验证（2026-08-20）

在提交本文档前执行：

```bash
npm run build
npm test
npm run test:e2e
```

结果：三个命令均以退出码 0 完成。Vitest 为 5 个文件、27 个测试通过；Playwright 为 6 个 Chrome 用例通过，覆盖协议、Gateway、PageRuntime、确定性 Agent、桌面完整填单流和移动端同文档 Modal。构建仅报告了上游 PageController 包内 `eval` 的 Vite 警告，未影响构建结果。

### 真实模型手工验证

本机检查结果：`OPENAI_API_KEY` 与 `OPENAI_MODEL` 均未设置（仅检查变量是否存在，未读取或输出任何值）。因此本次手工验证被凭据缺失阻塞，未启动真实模型，也没有伪造模型名、耗时、终态或明细行数。

配置变量后，只执行一次“开始填写”，记录下列事实：模型名、开始至终态的耗时、终态（`task.ready_for_submit` 或首个失败层）、已完成明细行数。若出现 `uncertain`，停止并记录，不自动重试。
