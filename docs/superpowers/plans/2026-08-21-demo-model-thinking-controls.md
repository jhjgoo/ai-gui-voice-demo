# Demo Model and Thinking Controls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the M1 Agent iframe choose an allowlisted DeepSeek model and whether to enable thinking for its next run.

**Architecture:** Add a validated `RunOptions` object to the existing run request. The iframe sends only `deepseek-v4-pro` or `deepseek-v4-flash` and a boolean thinking flag. AgentCore receives the validated options per run and constructs `ChatOpenAI` with DeepSeek's documented `thinking` request parameter. No setting is persisted and no arbitrary model/request parameters are accepted.

**Tech Stack:** TypeScript, React, Zod, LangChain `ChatOpenAI`, Vitest, Playwright.

---

### Task 1: Add a typed, allowlisted run configuration

**Files:**
- Modify: `src/shared/protocol.ts`
- Test: `tests/protocol.test.ts`

- [x] Add a failing test that rejects an unallowlisted model and accepts `{ model: 'deepseek-v4-flash', thinking: false }`.
- [x] Add `runOptionsSchema` with the two model literals and `thinking: z.boolean()`, then embed it in `runRequestSchema` with `formSessionSchema`.
- [x] Run `npm test -- tests/protocol.test.ts` and confirm it passes.

### Task 2: Apply the configuration in AgentCore and its HTTP boundary

**Files:**
- Modify: `src/server/agent.ts`
- Modify: `src/server/server.ts`
- Test: `tests/agent.test.ts`

- [x] Add a failing mock-provider assertion that a per-run `deepseek-v4-flash` selection is sent as the model and `thinking: { type: 'disabled' }` is forwarded when `thinking` is false.
- [x] Parse the typed run request at `POST /runs`, pass its options into `AgentCore.createRun`, and use its run-local options when constructing `ChatOpenAI`.
- [x] Preserve environment variables only as the default for manual runs without UI options; do not persist the selected controls.
- [x] Run `npm test -- tests/agent.test.ts` and confirm it passes.

### Task 3: Expose the two controls in the demo iframe

**Files:**
- Modify: `src/web/agent-ui/AgentPanel.tsx`
- Test: `tests/agent-panel.test.ts`

- [x] Add a failing test for the exported default run options.
- [x] Render a model `<select>` and thinking checkbox before the start button; disable both while a run is active.
- [x] Include the selected options in the run POST body under the typed `options` key.
- [x] Run `npm test -- tests/agent-panel.test.ts` and confirm it passes.

### Task 4: Verify the completed demo

**Files:**
- Modify: `README.md`
- Test: `tests/e2e/expense-flow.spec.ts`

- [x] Document the two non-persistent Demo controls and their allowlist.
- [x] Extend the deterministic E2E request assertion to verify defaults are posted.
- [x] Run `npm run build`, `npm test`, and `npm run test:e2e`.

User-owned workflow: leave all resulting changes uncommitted for the user to review and commit.
