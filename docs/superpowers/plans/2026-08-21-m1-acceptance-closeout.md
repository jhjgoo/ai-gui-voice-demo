# M1 Acceptance Closeout Implementation Plan

> **历史定位（2026-08-24）：** 此计划已经完成，且其中 iframe 工具桥不会进入 M2。后续实现请使用 [M2a 零侵入 Runtime 计划](./2026-08-24-m2a-zero-intrusion-runtime.md) 与 [M2b 协作交互计划](./2026-08-24-m2b-collaboration-interaction.md)。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Close the remaining M1 acceptance gaps and remove the Demo's obsolete raw run-request compatibility path.

**Architecture:** All runs require strict `{ session, options }` input. AgentCore maps `thinking` exactly to the provider's enabled/disabled request field. The existing scripted execution and page bridge are reused unchanged for a mobile viewport E2E, so the test proves the same AgentCore-to-host path through a full-screen Modal.

**Tech Stack:** TypeScript, Zod, LangChain ChatOpenAI, Vitest, Playwright.

---

### Task 1: Require the typed run request at the HTTP boundary

**Files:**
- Modify: `src/server/agent.ts`
- Modify: `src/server/server.ts`
- Modify: `tests/agent.test.ts`

- [x] Add a failing HTTP test that posts the otherwise valid raw `session` to `/runs` and expects `400 { message: 'Invalid run request' }`.
- [x] Run `rtk npm test -- tests/agent.test.ts` and confirm the raw legacy request currently returns `200`.
- [x] Make `RunContext.runOptions` required; make `createRun` require `RunOptions`; remove the legacy `formSessionSchema` fallback/parser branch from `server.ts`; always pass `runRequest.data.session` and `.options` after successful parsing.
- [x] Make `executionMode` return `context.runOptions.mode` directly; delete `AgentCoreOptions.mode` fallback if its only remaining use is test compatibility, and update tests to send explicit modes.
- [x] Re-run `rtk npm test -- tests/agent.test.ts` and confirm the new rejection and all shaped runs pass.

### Task 2: Make thinking on/off exact provider behavior

**Files:**
- Modify: `src/server/agent.ts`
- Modify: `tests/agent.test.ts`

- [x] Add a mock OpenAI-compatible provider test sending `options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: true }`; assert its received JSON includes `thinking: { type: 'enabled' }`.
- [x] Run `rtk npm test -- tests/agent.test.ts` and confirm it fails because enabled thinking is absent.
- [x] Replace the conditional model kwargs with an explicit run-local mapping:

  ```ts
  modelKwargs: {
    thinking: { type: context.runOptions.thinking ? 'enabled' : 'disabled' },
  }
  ```

  Preserve legacy-free model selection from `context.runOptions.model`.
- [x] Re-run targeted Agent tests; confirm both enabled and disabled provider-body assertions pass.

### Task 3: Prove the mobile full-screen Modal via the real tool bridge

**Files:**
- Modify: `tests/e2e/expense-flow.spec.ts`
- Modify: `README.md`

- [x] Add a failing Playwright mobile test that sets `{ width: 390, height: 844 }`, loads `/`, clicks iframe `开始填写`, then asserts `task.ready_for_submit`, both saved detail list values, no submission text, and unchanged URL.
- [x] Run `rtk npm run test:e2e -- --grep "fills mobile detail modals"`; expect failure before the full bridge assertions exist.
- [x] Keep the test in `scripted` mode and wait on the existing iframe timeline; do not call the host's `添加费用明细` button directly and do not add a mobile-only executor.
- [x] Update README M1 scope/verification wording to state that mobile validation now includes the AgentCore → iframe → host tool bridge through full-screen Modal save/return, while App WebView/Native Bridge remains out of scope.
- [x] Re-run the focused test and confirm it passes without provider credentials.

### Task 4: Final verification and documentation hygiene

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-08-21-m1-acceptance-closeout.md`
- Modify: `docs/superpowers/plans/2026-08-21-runtime-mode-switch.md`

- [x] Update README automated verification counts to actual results and add a short note that the isolated E2E must run with no manual server occupying its test port.
- [x] Mark completed checklist items in both implementation plans.
- [x] Run `rtk npm run build`, `rtk npm test`, `rtk npm run test:e2e`, and `rtk git diff --check`.
- [x] Leave all changes uncommitted; the user owns the final commit.
