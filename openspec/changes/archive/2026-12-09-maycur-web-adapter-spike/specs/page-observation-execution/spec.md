## ADDED Requirements

### Requirement: Adapter manifest validation and page level observation

SDK 加载受信 `PageAdapter` 时 SHALL 校验其结构合法性（支持带 `manifest.id`、`manifest.version`、`manifest.apiVersion` 的声明及现有兼容形态；当声明不兼容的 `apiVersion` 时 MUST 拒绝启用并安全降级回 Generic 路径），并支持可选的页面级观察 Hook（`observePage`）在 Generic 观察之上补充页面阻塞状态（仅可收紧为 `loading`/`blocked` 或保留原态）与可见校验错误摘要。页面级 Hook 抛错时 MUST 按当前 document 禁用 Adapter 并保留完整 Generic 观察结果；Adapter 的加载、命中与降级状态 SHALL 以脱敏技术摘要写入本地诊断。

#### Scenario: Adapter declares an unsupported apiVersion

- **WHEN** 宿主加载的 Adapter 模块声明了不受支持的 `manifest.apiVersion`
- **THEN** SDK SHALL 拒绝激活该 Adapter、记录不兼容诊断原因，并在当前实例全程回退至 Generic DOM 路径。

#### Scenario: Page level observation hook throws an error

- **WHEN** Adapter 的页面级观察 Hook 在真实页面扫描时抛出异常
- **THEN** SDK SHALL 捕获异常、对当前 document 禁用该 Adapter，并返回未受损的 Generic `PageObservation`。

#### Scenario: Adapter supplements loading state and validation errors

- **WHEN** Adapter 的页面级观察 Hook 识别到平台 loading 遮罩或表单可见校验错误
- **THEN** SDK SHALL 将补充状态与去重后的可见错误合并进本次 `PageObservation`，同时保留 Generic 已发现的全部元素与交互区域。
