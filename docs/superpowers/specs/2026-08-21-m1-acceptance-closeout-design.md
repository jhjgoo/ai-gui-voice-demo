# M1 Acceptance Closeout Design

> **历史定位（2026-08-24）：** 本文描述的 iframe 工具桥只服务于 M1 Harness 验收。M2 不延续其宿主协作、`postMessage` 或 SSE/HTTP 回传协议；正式嵌入式 Runtime 的替代设计见 [零侵入 SDK Runtime 设计](./2026-08-24-zero-intrusion-sdk-runtime-design.md)。

## Goal

Close the remaining M1 acceptance gaps: make thinking mode explicit, prove Agent-driven mobile Modal execution, and remove the obsolete raw run-request compatibility path.

## 1. Explicit thinking configuration

The existing `thinking` boolean is an exact provider request option, not a hint. AgentCore passes one of these per Agent run:

- `thinking: { type: 'enabled' }` when the user selects thinking.
- `thinking: { type: 'disabled' }` when they turn it off.

Scripted runs do not construct a provider request. A mock OpenAI-compatible provider test asserts both enabled and disabled payloads.

## 2. Mobile Modal end-to-end acceptance

Add a deterministic Playwright test at the existing mobile viewport. It starts the iframe in `scripted` mode, waits for the full-screen expense-detail dialog, lets the shared host runtime execute all page tool requests, and asserts:

- first and second details are saved and visible in the host list;
- the URL stays on the same document throughout;
- no submission occurs;
- the iframe reaches `task.ready_for_submit`.

This reuses the same tool bridge and `runScripted` flow as desktop validation. It does not introduce a mobile-specific executor or bypass page tools.

## 3. One strict run boundary

`POST /api/sessions/:sessionId/runs` accepts only `runRequestSchema` (`{ session, options }`). It no longer parses a bare `FormSession`. Therefore `RunContext.runOptions` becomes required and every run has an explicit execution mode. The server's Agent-availability check applies uniformly before SSE is opened.

This is safe for the Demo because its only caller, AgentPanel, has already used the wrapped request since M1. No production compatibility promise is affected.

## Verification

- Protocol/server tests reject bare FormSession bodies and all malformed wrapped requests.
- Mock provider tests assert `thinking.enabled` and `thinking.disabled` exactly.
- Desktop and mobile scripted E2E run without a provider and end before submission.
- The real-model E2E remains opt-in and is not executed by the default suite.
