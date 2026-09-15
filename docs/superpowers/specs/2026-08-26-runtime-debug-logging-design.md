# Runtime Debug Logging Design

## Goal

Make a bookmark-injected SDK diagnosable on unfamiliar real pages without changing its DOM operation semantics or adding any business-specific Maycur logic.

## Decision

`MaycurAiPageRuntime.init()` accepts an optional `logLevel`:

```ts
type RuntimeLogLevel = 'silent' | 'error' | 'debug'

window.MaycurAiPageRuntime.init({
  gatewayUrl: 'ws://127.0.0.1:8000/runtime',
  logLevel: 'debug',
})
```

The default is `silent`. `error` emits failures only. `debug` emits every meaningful Runtime boundary event to the host page's DevTools Console under the prefix `[MaycurAiRuntime]`. Debug output is intentionally diagnostic-first and may contain real DOM text, options, attributes and HTML excerpts; it is only for developer-controlled local troubleshooting, not a production telemetry channel.

## Scope

### Runtime transport

`RuntimeClient` logs WebSocket lifecycle transitions and protocol flow:

- socket open, close and error;
- outgoing `sdk.hello`, `page.register`, `run.start` and `tool.result`;
- inbound `task.offered`, `activity.append`, `task.status`, `page.rejected` and `tool.request`;
- request ID, session ID, page ID, message type and elapsed duration.

It does not log `bootstrapToken` or the full WebSocket URL query string.

### Observation and execution

`PageRuntime` logs:

- observation summary: current URL, title, revision, element count, modal state and observed element descriptors;
- received page action and its opaque handle;
- target resolution evidence: tag, accessible name, disabled/ARIA state, bounding rectangle, computed visibility and a bounded `outerHTML` excerpt;
- execution result or rejection evidence, including stale handles, unsafe-control blocks, controller failure code and caught errors.

For an `Element is not interactable` result, the log also includes the target's center-point result from `document.elementFromPoint()` so an overlay, empty hitbox or an unexpected sibling can be identified.

### IIFE entry point

`iife-entry.ts` creates one logger per injected Runtime and passes it to `RuntimeClient` and `PageRuntime`. It logs initialization failures that currently only reset the overlay to idle. No UI control, server endpoint, browser storage, analytics stream or backend protocol field is introduced.

## Data flow

```text
bookmark init({ logLevel: 'debug' })
  → IIFE logger
  → RuntimeClient logs WebSocket / protocol boundaries
  → PageRuntime logs observation, target diagnosis, controller result
  → browser DevTools Console
```

All logs remain local to the host browser. They are not sent to AgentCore and cannot affect the LLM's observations or actions.

## Non-goals

- No Maycur selectors, adapter, form rule or component-specific workaround.
- No behavior retry or click fallback; the feature diagnoses failures rather than concealing them.
- No new panel UI or export service. Developers use the native Console's filtering and copy facilities.
- No change to production authorization, CORS or Runtime protocol schemas.

## Verification

Unit tests establish that `silent` produces no diagnostic calls, `error` emits a rejected action, and `debug` emits the action plus target evidence. Existing RuntimeClient tests establish that messages still flow and that tokens remain absent from logged payloads. Build output and E2E injection tests confirm the IIFE API remains usable.

## Review

The design has one small configuration surface (`logLevel`) and reuses browser Console APIs; it creates no dependency, server change or duplicate diagnostics store. The defined diagnostic fields are sufficient to distinguish model choice, stale handles, unavailable controls, occlusion and transport failure. There are no deferred requirements or ambiguous default behaviors.
