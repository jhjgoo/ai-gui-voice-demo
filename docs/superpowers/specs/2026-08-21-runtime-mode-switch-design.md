# Runtime Mode Switch Design

> **历史定位（2026-08-24）：** 本文的 iframe 仅是 M1 Harness 的调试面板。脚本验证/Agent 推理两个运行模式仍会保留，但 M2 的 UI 将由同页 SDK Shadow DOM 容器承载，页面工具改由 AgentCore 经 WebSocket 下发。

## Goal

Allow a user to switch between deterministic scripted validation and real Agent inference for each Demo run without restarting AgentCore.

## Scope

The existing iframe receives one new page control, **execution mode**:

- `scripted`: deterministic tool sequence; no model provider call.
- `agent`: LangChain/DeepSeek-driven tool selection.

Execution mode is independent of model and thinking configuration. The three values are retained in React state for the lifetime of the loaded page and reset only by page refresh. They are not stored in localStorage, cookies, server state, or environment variables.

## Interaction

The control order is:

1. Execution mode select: `脚本验证` (default) and `Agent 推理`.
2. Existing model select and thinking checkbox.
3. Existing `开始填写` button, unchanged.

When `scripted` is selected, the model and thinking controls remain visible but disabled, because they do not affect deterministic execution. Switching back to `agent` reenables their previous selections.

`Agent 推理` is disabled when AgentCore declares that real-provider configuration is unavailable. No automatic fallback changes a selected `agent` run into a scripted run.

## Protocol and Server

`RunOptions` gains a strict `mode: z.enum(['scripted', 'agent'])` field. Every iframe `POST /runs` sends `{ session, options }`; raw legacy FormSession requests keep their existing compatibility path.

AgentCore keeps the selected options in `RunContext`. Its execution dispatch uses `context.runOptions.mode`, rather than process-wide `DEMO_MODEL`, to choose `runScripted` or `runLangChain`.

The server process must be started with `OPENAI_API_KEY` and `OPENAI_BASE_URL` for `agent` to be available. These values stay server-side. A health response exposes a non-secret capability such as `agentAvailable`; it never returns credential or endpoint values.

`scripted` remains available regardless of real-provider configuration. The old environment-only scripted path is retained only where test harness compatibility requires it; it must not override an explicit per-run mode.

## Errors

An unavailable or malformed selected mode is rejected at the HTTP boundary. If an `agent` run is unavailable, the UI disables the choice before the run starts; a server-side check remains the trust boundary and returns a clear failure if configuration changes after health was read.

No confirmation dialog or special button text is added. Selecting Agent mode and pressing the existing start button is the Demo user's explicit decision to perform a real provider call.

## Verification

- Protocol tests accept only `scripted` / `agent` and reject unknown mode values.
- AgentCore mock-provider tests prove `scripted` does not create a provider request and `agent` applies the selected model/thinking values.
- Iframe tests prove controls retain their selections after a completed or failed run, and are reset on page reload.
- Deterministic E2E starts an AgentCore that can service both mode choices, asserts scripted page filling, and intercepts an Agent-mode request without transmitting it to a provider.
- Existing real-LLM E2E remains opt-in and is used only with explicit credentials and endpoint configuration.
