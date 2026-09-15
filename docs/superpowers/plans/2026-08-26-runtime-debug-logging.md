# Runtime Debug Logging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a bookmark-injected Runtime print actionable local diagnostics for real-page observation, tool execution and WebSocket failures when explicitly initialized with `logLevel: 'debug'`.

**Architecture:** A dependency-free `RuntimeLogger` is created once by `iife-entry.ts` and passed to `RuntimeClient` and `PageRuntime`. `SameDocumentController` exposes optional generic DOM evidence for the current observed element; it remains unavailable to AgentCore and has no Maycur-specific knowledge.

**Tech Stack:** TypeScript, browser Console API, Vitest, Playwright.

---

### Task 1: Add the local logger contract and IIFE configuration

**Files:**
- Create: `src/web/sdk-runtime/RuntimeLogger.ts`
- Modify: `src/web/sdk-runtime/iife-entry.ts:8-65`
- Test: `tests/runtime-logger.test.ts`

- [x] **Step 1: Write the failing logger tests**

  Add tests that spy on `console.debug` and `console.error` and establish:

  ```ts
  it('is silent by default', () => {
    createRuntimeLogger().debug('observe', { title: 'Private form' })
    expect(console.debug).not.toHaveBeenCalled()
  })

  it('prints evidence only at debug level', () => {
    createRuntimeLogger('debug').debug('execute', { reason: 'Element is not interactable' })
    expect(console.debug).toHaveBeenCalledWith('[MaycurAiRuntime][execute]', { reason: 'Element is not interactable' })
  })

  it('prints failures at error and debug levels', () => {
    createRuntimeLogger('error').error('transport', { reason: 'closed' })
    expect(console.error).toHaveBeenCalledWith('[MaycurAiRuntime][transport]', { reason: 'closed' })
  })
  ```

- [x] **Step 2: Run the logger test to verify it fails**

  Run: `rtk npx vitest run tests/runtime-logger.test.ts`

  Expected: FAIL because `RuntimeLogger.ts` does not exist.

- [x] **Step 3: Implement the smallest logger**

  Export `RuntimeLogLevel = 'silent' | 'error' | 'debug'`, `RuntimeLogger` with `debug()` and `error()`, and `createRuntimeLogger(level = 'silent')`. Use only `console.debug`/`console.error`, preserve the exact `[MaycurAiRuntime][event]` prefix, and do not buffer or transmit events. Add `logLevel?: RuntimeLogLevel` to `RuntimeInit`; create one logger in `init()`.

- [x] **Step 4: Run the logger test to verify it passes**

  Run: `rtk npx vitest run tests/runtime-logger.test.ts`

  Expected: PASS.

### Task 2: Log generic page observation and action evidence

**Files:**
- Modify: `src/web/sdk-runtime/PageRuntime.ts:17-398`
- Modify: `tests/page-runtime.test.ts`

- [x] **Step 1: Write failing PageRuntime logging tests**

  Inject a fake `RuntimeLogger` into `new PageRuntime(...)`. Assert `observe()` logs the returned generic observation and a rejected `select` action logs the action, current handle and controller failure code:

  ```ts
  expect(logger.debug).toHaveBeenCalledWith('page.observe', expect.objectContaining({ observation }))
  expect(logger.error).toHaveBeenCalledWith('page.execute.rejected', expect.objectContaining({
    action: expect.objectContaining({ type: 'select' }),
    result: expect.objectContaining({ status: 'rejected', failure: { code: 'OPTION_NOT_AVAILABLE' } }),
  }))
  ```

- [x] **Step 2: Run the PageRuntime logging tests to verify they fail**

  Run: `rtk npx vitest run tests/page-runtime.test.ts -t "logs"`

  Expected: FAIL because the constructor does not accept a logger and no events are emitted.

- [x] **Step 3: Implement generic DOM evidence and logging**

  Add optional `getElementDebugInfo(index)` to `PageControllerPort`. `SameDocumentController` returns `connected`, `tagName`, `role`, accessible name, current attributes, value/text, bounded `outerHTML`, computed style, rectangle and center-point element description. `PageRuntime` logs the full observation in `debug`; it logs stale/blocked/rejected/uncertain execution results with `error`, and successful actions with `debug`. Pass the logger through `createPageRuntime(document, withAiAction, logger)`.

- [x] **Step 4: Run the PageRuntime logging tests to verify they pass**

  Run: `rtk npx vitest run tests/page-runtime.test.ts`

  Expected: PASS, including all previous opaque-handle and safety tests.

### Task 3: Log Runtime protocol boundaries without logging the bootstrap token

**Files:**
- Modify: `src/web/sdk-runtime/RuntimeClient.ts:38-320`
- Modify: `src/web/sdk-runtime/iife-entry.ts:45-65`
- Modify: `tests/runtime-client.test.ts`

- [x] **Step 1: Write failing transport logging tests**

  Use `FakeSocket` and a debug logger. Assert socket open, incoming `tool.request`, outgoing `tool.result` and socket close log their message types. Give the client `bootstrapToken: 'never-log-this'` and assert the string is absent from every logger call.

- [x] **Step 2: Run the transport test to verify it fails**

  Run: `rtk npx vitest run tests/runtime-client.test.ts -t "logs Runtime transport"`

  Expected: FAIL because `RuntimeClientOptions` has no logger and does not emit events.

- [x] **Step 3: Implement transport logging**

  Add `logger?: RuntimeLogger` to `RuntimeClientOptions` and fall back to a silent logger. Log sanitized message objects only, never the constructed gateway URL. Log malformed protocol frames and socket errors through `error`; log valid inbound/outbound frames and lifecycle transitions through `debug`. On `createPageRuntime` rejection, make IIFE emit `runtime.initialize.failed` before restoring the idle overlay.

- [x] **Step 4: Run the RuntimeClient tests to verify they pass**

  Run: `rtk npx vitest run tests/runtime-client.test.ts`

  Expected: PASS, including the new token-absence test.

### Task 4: Document and verify the bookmark diagnostic path

**Files:**
- Modify: `README.md`
- Verify: `tests/runtime-logger.test.ts`, `tests/page-runtime.test.ts`, `tests/runtime-client.test.ts`

- [x] **Step 1: Document the Debug bookmark invocation**

  Add a `logLevel: 'debug'` bookmark example and list `silent`, `error`, and `debug`. State that Debug logs full page evidence locally in DevTools and must not be used as production telemetry.

- [x] **Step 2: Run complete verification**

  Run:

  ```bash
  rtk npm test
  rtk npm run build
  rtk npm run test:e2e -- --workers=1
  rtk git diff --check
  ```

  Expected: all commands exit 0.

- [x] **Step 3: Rebuild and restart the local Demo**

  Run `rtk npm run build`, restart the local dev script with `DEMO_ALLOW_ANY_ORIGIN=1`, then verify `/runtime` and `/health` respond. Copy the Debug bookmark URL from the updated README.
