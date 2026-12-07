# Spec Delta

## MODIFIED Requirements

### Requirement: Local Opt In Diagnostics

init.logLevel SHALL 支持 silent/error/debug，默认 silent。error 输出安全失败诊断，debug 在当前页面 Console 的 [MaycurAiRuntime] 前缀下输出事件、技术状态、句柄、数量及分段耗时；日志不得改变执行语义、重试或等待策略。日志边界 MUST 对页面内容、输入值、原始 DOM/HTML、请求材料及自由文本错误进行脱敏，包括注入的自定义 logger；不得因 debug 显式开启而绕过该边界。

#### Scenario: Operator diagnoses an unclickable element
- **WHEN** debug 模式下目标无法操作
- **THEN** SDK SHALL 输出可用的技术标签、状态、rect、样式与安全命中摘要，保持原结果语义；silent 模式不得输出这些诊断。

#### Scenario: Input or thrown error contains page content
- **WHEN** 观察、动作、回执或错误包含用户输入或页面原文
- **THEN** Console 和自定义 logger 均不收到原文，日志保留排障所需的技术事件与结果状态。
