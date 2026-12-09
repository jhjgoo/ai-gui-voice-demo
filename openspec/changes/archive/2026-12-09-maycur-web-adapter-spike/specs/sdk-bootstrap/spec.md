## ADDED Requirements

### Requirement: Independent platform adapter artifact delivery

仓库构建流程 SHALL 将 Maycur Web Adapter 打包为独立于 `ai-page-runtime.iife.js` 的静态产物（如 `dist/maycur-page-adapter.mjs`），确保通用 SDK IIFE 不内联任何每刻平台专用选择器或组件适配代码；宿主集成与本地开发/书签调优入口 SHALL 仅通过受信 `platformAdapter.load` 回调按需加载该独立产物，禁止由 AgentCore 或远端消息动态下发 Adapter URL 或代码。

#### Scenario: Generic IIFE bundle is verified for platform isolation

- **WHEN** 执行项目构建并检查 `dist/ai-page-runtime.iife.js` 与独立 Adapter 产物
- **THEN** 通用 IIFE 产物 MUST 不包含 Maycur Adapter 专用标识或规则，独立 Adapter 产物可被标准模块加载并导出合法的 `PageAdapter` 契约。

#### Scenario: Adapter artifact fails to load in host browser

- **WHEN** 宿主配置的 `platformAdapter.load` 因网络失败或资源不可达而拒绝
- **THEN** SDK SHALL 不阻断启动器与任务执行，自动降级至 Generic DOM 路径并在当前文档内不重复重试加载。
