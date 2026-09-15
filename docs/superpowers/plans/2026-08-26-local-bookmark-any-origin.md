# Local Bookmark Any-Origin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow a locally started Demo bookmark to connect from any web origin only when two explicit Demo switches are enabled, while preserving the normal origin and token checks everywhere else.

**Architecture:** Keep the decision at the AgentCore HTTP/WebSocket boundary. A small predicate requires both `DEMO_RUNTIME_AUTH=disabled` and `DEMO_ALLOW_ANY_ORIGIN=1`; it controls only Runtime upgrade origin acceptance and HTTP CORS headers. Token validation remains independent and unchanged outside the existing Demo-auth switch.

**Tech Stack:** TypeScript, Node HTTP, ws, Vitest.

---

### Task 1: Lock down the two-switch origin boundary

**Files:**
- Modify: `tests/agent.test.ts`
- Modify: `src/server/server.ts`

- [x] **Step 1: Write the failing Runtime upgrade test**

  Add a test that stubs both Demo environment variables, connects with `runtimeClient(baseUrl, null, 'https://external.example')`, and closes the returned socket. Retain the existing test proving that `DEMO_RUNTIME_AUTH=disabled` alone rejects that origin with HTTP 403.

- [x] **Step 2: Run the focused test to verify it fails**

  Run: `rtk npx vitest run tests/agent.test.ts -t "allows any Runtime origin only"`

  Expected: FAIL with `Unexpected response: 403`.

- [x] **Step 3: Implement the minimal origin predicates**

  In `src/server/server.ts`, add:

  ```ts
  const demoAllowsAnyOrigin = () =>
    process.env.DEMO_RUNTIME_AUTH === 'disabled'
    && process.env.DEMO_ALLOW_ANY_ORIGIN === '1'

  const originAllowed = (origin: string | undefined) =>
    demoAllowsAnyOrigin() || origin === allowedOrigin
  ```

  Use `originAllowed()` for HTTP CORS and the `/runtime` WebSocket upgrade. In permissive Demo mode emit `Access-Control-Allow-Origin: *`; otherwise emit `allowedOrigin`. Do not alter token validation.

- [x] **Step 4: Run the focused test to verify it passes**

  Run: `rtk npx vitest run tests/agent.test.ts -t "Runtime origin"`

  Expected: PASS, including the existing rejected-origin test.

### Task 2: Cover HTTP CORS and document safe local use

**Files:**
- Modify: `tests/agent.test.ts`
- Modify: `README.md`

- [x] **Step 1: Write the failing CORS test**

  POST a valid `FormSession` to `/demo/scripted-runs` with `Origin: https://external.example` while both switches are stubbed. Assert HTTP 201 and `access-control-allow-origin` equals `*`. Assert the existing default origin behavior remains covered by its Runtime test.

- [x] **Step 2: Run the focused CORS test to verify it fails**

  Run: `rtk npx vitest run tests/agent.test.ts -t "Demo CORS"`

  Expected: FAIL because the response does not have `Access-Control-Allow-Origin: *`.

- [x] **Step 3: Run the focused test to verify it passes**

  Run: `rtk npx vitest run tests/agent.test.ts -t "Demo CORS"`

  Expected: PASS after Task 1's minimal CORS implementation.

- [x] **Step 4: Update the README**

  Keep `MAYCUR_ALLOWED_ORIGIN` and production Token guidance. Add a clearly labelled local-only command:

  ```bash
  export DEMO_RUNTIME_AUTH='disabled'
  export DEMO_ALLOW_ANY_ORIGIN='1'
  npm run dev:server
  ```

  State that this lets external pages connect to the local Demo gateway and must never be used in production. Explain that omitting either variable keeps the configured-origin and Token boundary.

### Task 3: Verify the full repository and restart the Demo

**Files:**
- Verify only: `tests/agent.test.ts`, `README.md`, `src/server/server.ts`

- [x] **Step 1: Run unit tests**

  Run: `rtk npm test`

  Expected: all tests pass.

- [x] **Step 2: Run build and browser regression suite**

  Run:

  ```bash
  rtk npm run build
  rtk npm run test:e2e -- --workers=1
  rtk git diff --check
  ```

  Expected: each command exits with status 0.

- [x] **Step 3: Restart the local servers with both Demo switches**

  Stop the current `npm run dev` process, then run `rtk npm run dev` with `DEMO_RUNTIME_AUTH=disabled` and `DEMO_ALLOW_ANY_ORIGIN=1` exported in its environment. Verify `http://127.0.0.1:5173/runtime` and `http://127.0.0.1:8000/health` respond.
