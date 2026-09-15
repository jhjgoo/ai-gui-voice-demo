# Runtime Mode Switch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Let the Demo choose scripted validation or real Agent inference for each run without restarting AgentCore.

**Architecture:** Extend the strict `RunOptions` request contract with `mode`. AgentCore resolves mode from the run-local options and retains `AgentCoreOptions.mode` only as a test/legacy fallback. The `/health` response exposes one non-secret boolean that lets the iframe disable Agent mode when provider configuration is absent.

**Tech Stack:** TypeScript, React, Zod, Node HTTP server, LangChain, Vitest, Playwright.

---

### Task 1: Make execution mode a validated request option

**Files:**
- Modify: `src/shared/protocol.ts`
- Modify: `tests/protocol.test.ts`

- [x] **Step 1: Add red tests for the only two execution modes.**

  Add to the existing run-options test:

  ```ts
  expect(runOptionsSchema.parse({
    mode: 'scripted',
    model: 'deepseek-v4-flash',
    thinking: false,
  })).toEqual({
    mode: 'scripted',
    model: 'deepseek-v4-flash',
    thinking: false,
  })
  expect(() => runOptionsSchema.parse({
    mode: 'browser-rpa',
    model: 'deepseek-v4-pro',
    thinking: false,
  })).toThrow()
  ```

- [x] **Step 2: Run the focused test and observe the missing-mode failure.**

  Run: `rtk npm test -- tests/protocol.test.ts`

  Expected: FAIL because the schema neither requires nor emits `mode`.

- [x] **Step 3: Add the strict mode enum to the existing schema.**

  Change `runOptionsSchema` to:

  ```ts
  export const runOptionsSchema = z.object({
    mode: z.enum(['scripted', 'agent']),
    model: z.enum(['deepseek-v4-pro', 'deepseek-v4-flash']),
    thinking: z.boolean(),
  }).strict()
  ```

  Update every protocol test RunOptions fixture to include `mode`.

- [x] **Step 4: Verify the contract.**

  Run: `rtk npm test -- tests/protocol.test.ts`

  Expected: PASS.

### Task 2: Dispatch AgentCore per run and advertise real-provider capability

**Files:**
- Modify: `src/server/agent.ts`
- Modify: `src/server/server.ts`
- Modify: `tests/agent.test.ts`

- [x] **Step 1: Add failing server tests for the mode boundary and health capability.**

  Add a test that starts `createAgentServer({ mode: 'scripted' })`, then asserts `GET /health` returns:

  ```ts
  expect(await health.json()).toEqual({ agentAvailable: false })
  ```

  Add a request body with `options.mode: 'agent'` to a server without an injected model or provider environment and assert a non-SSE `409` response with `{ message: 'Agent inference is unavailable' }`.

  Add a scripted body:

  ```ts
  body: JSON.stringify({
    session,
    options: { mode: 'scripted', model: 'deepseek-v4-pro', thinking: false },
  })
  ```

  and assert it completes through the same 19 page requests even if `AgentCoreOptions.mode` is `'model'`.

- [x] **Step 2: Run the focused Agent tests and observe failure.**

  Run: `rtk npm test -- tests/agent.test.ts`

  Expected: FAIL because health is `204`, no availability method exists, and AgentCore ignores `options.mode`.

- [x] **Step 3: Implement one public capability check and one run-local resolver.**

  In `AgentCore`, add:

  ```ts
  agentAvailable(): boolean {
    return Boolean(this.options.model || (process.env.OPENAI_API_KEY && process.env.OPENAI_BASE_URL))
  }

  private executionMode(context: RunContext): 'scripted' | 'agent' {
    if (context.runOptions) return context.runOptions.mode
    return this.options.mode === 'scripted' ? 'scripted' : 'agent'
  }
  ```

  Update `run()` to call `runScripted(context)` only for `executionMode(context) === 'scripted'`; otherwise call `runLangChain(context)`. Remove the `DEMO_MODEL`/`NODE_ENV` decision branch: explicit requests now own runtime selection, while `AgentCoreOptions.mode` remains the narrow test fallback.

  In the `GET /health` branch, return JSON `200` using `writeJson(response, 200, { agentAvailable: core.agentAvailable() })`. Include `GET` in `Access-Control-Allow-Methods`.

  Before opening SSE for a shaped run request, reject unavailable Agent inference:

  ```ts
  if (runRequest.success
    && runRequest.data.options.mode === 'agent'
    && !core.agentAvailable()) {
    writeJson(response, 409, { message: 'Agent inference is unavailable' })
    return
  }
  ```

- [x] **Step 4: Update existing shaped request fixtures.**

  Add `mode: 'scripted'` to deterministic request bodies and `mode: 'agent'` to provider/mock-model request bodies. Keep raw legacy FormSession requests unchanged so the compatibility path remains covered.

- [x] **Step 5: Verify the server behavior.**

  Run: `rtk npm test -- tests/agent.test.ts`

  Expected: PASS; scripted and fake-model tests continue to run without provider credentials.

### Task 3: Add the iframe mode selector and retain choices during the loaded page

**Files:**
- Modify: `src/web/agent-ui/AgentPanel.tsx`
- Modify: `tests/agent-panel.test.ts`

- [x] **Step 1: Write red tests for defaults and retention helpers.**

  Replace the reset-oriented test with:

  ```ts
  expect(defaultRunOptions).toEqual({
    mode: 'scripted',
    model: 'deepseek-v4-pro',
    thinking: false,
  })
  ```

  Remove `resetRunOptions` from the public test contract; the next run must retain the same state object values rather than recreate defaults after `finally`.

- [x] **Step 2: Run the focused iframe test and observe failure.**

  Run: `rtk npm test -- tests/agent-panel.test.ts`

  Expected: FAIL because defaults lack `mode` and the reset helper is still exported/used.

- [x] **Step 3: Implement minimal UI state and health parsing.**

  Define a local health shape:

  ```ts
  type Health = { agentAvailable: boolean }
  ```

  Initialize one `currentOptions` state from `defaultRunOptions` and an `agentAvailable` state from `false`. Parse the health JSON only when `response.ok`; reject malformed JSON as unavailable.

  Render this select before the existing model control:

  ```tsx
  <label>
    执行模式
    <select
      aria-label="执行模式"
      value={currentOptions.mode}
      disabled={running}
      onChange={(event) => setCurrentOptions((options) => ({
        ...options,
        mode: event.target.value as RunOptions['mode'],
      }))}
    >
      <option value="scripted">脚本验证</option>
      <option value="agent" disabled={!agentAvailable}>Agent 推理</option>
    </select>
  </label>
  ```

  Set `disabled={running || currentOptions.mode === 'scripted'}` on the model select and thinking checkbox. Keep their stored values intact. Remove `setCurrentOptions(...)` from `start()`'s `finally`; only running state and pending request state reset there. The existing POST already sends `currentOptions`, so it carries `mode` automatically.

- [x] **Step 4: Verify the focused UI contract.**

  Run: `rtk npm test -- tests/agent-panel.test.ts`

  Expected: PASS.

### Task 4: Cover browser behavior, real-run selection, and documentation

**Files:**
- Modify: `tests/e2e/expense-flow.spec.ts`
- Modify: `tests/e2e/real-llm-expense-flow.spec.ts`
- Modify: `playwright.config.ts`
- Modify: `tests/playwright-config.test.ts`
- Modify: `README.md`

- [x] **Step 1: Add red deterministic E2E assertions for mode.**

  In the full scripted filling test, assert the intercepted body has:

  ```ts
  expect(runRequestBody.options).toEqual({
    mode: 'scripted',
    model: 'deepseek-v4-pro',
    thinking: false,
  })
  ```

  Replace the old reset-after-run E2E with a retention test. Intercept `/health` and return `{ agentAvailable: true }`, choose `Agent 推理`, Flash, and thinking, then return to `脚本验证`, complete the scripted run, select `Agent 推理` again, and assert Flash/thinking values were retained. This never starts an Agent mode and never calls a provider.

  Add a failed-run variant by intercepting the run request with `500`; assert the selected mode/model/thinking values remain after `task.failed`.

- [x] **Step 2: Run deterministic E2E and observe failure.**

  Run: `rtk npm run test:e2e -- --grep "stops before submission|retains|failed run"`

  Expected: FAIL because mode is not present and the current UI resets options in `finally`.

- [x] **Step 3: Make test startup mode-neutral and make real E2E explicitly select Agent.**

  Change the non-real `agentCoreEnv` branch to avoid `DEMO_MODEL`; it needs no provider variables because each deterministic E2E posts `mode: 'scripted'`.

  In `real-llm-expense-flow.spec.ts`, before clicking start:

  ```ts
  await frame.getByLabel('执行模式').selectOption('agent')
  ```

  Keep the existing `RUN_REAL_LLM=1` test selection, credentials/base URL validation, and one-spec-only isolation unchanged.

- [x] **Step 4: Document actual manual usage.**

  Replace the statement that scripted execution is test-only. Document that a single manual AgentCore process can always run `脚本验证`; it enables `Agent 推理` only when started with `OPENAI_API_KEY` and `OPENAI_BASE_URL`. Update the control section to list execution mode, state that all controls retain their values until refresh, and state that no environment is mutated by toggling them.

- [x] **Step 5: Run focused E2E and configuration tests.**

  Run: `rtk npm test -- tests/playwright-config.test.ts`

  Expected: PASS.

  Run: `rtk npm run test:e2e`

  Expected: PASS with deterministic scripted execution and no provider calls.

### Task 5: Run final local verification

**Files:**
- Modify: `docs/superpowers/plans/2026-08-21-runtime-mode-switch.md`

- [x] **Step 1: Mark the completed plan steps.**

  Replace each completed `- [x]` in this plan with `- [x]` after its corresponding verification passes.

- [x] **Step 2: Run the full local suite.**

  Run: `rtk npm run build`

  Expected: PASS; the existing PageController `eval` warning may remain.

  Run: `rtk npm test`

  Expected: PASS.

  Run: `rtk npm run test:e2e`

  Expected: PASS; default E2E performs no provider call.

  Run: `rtk git diff --check`

  Expected: no output and exit code 0.

- [x] **Step 3: Leave the working tree uncommitted.**

  The user owns the final Git commit. Do not run `git commit`, push, or open a pull request.
