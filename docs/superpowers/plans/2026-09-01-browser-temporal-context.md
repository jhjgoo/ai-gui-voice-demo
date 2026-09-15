# Browser Temporal Context Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the page Agent the browser-local date and time zone so it can evaluate relative date requests such as “今天” against observed field values.

**Architecture:** Add optional, browser-derived temporal facts to `PageObservation.page`; `PageRuntime.observe()` is the sole producer. The existing context projector forwards the latest observation unchanged, so no date parser, business-field rule, or Maycur adapter is added.

**Tech Stack:** TypeScript, Zod, Vitest, browser `Intl` and `Date` APIs.

---

### Task 1: Define and produce temporal facts

**Files:**
- Modify: `src/shared/page-protocol.ts:102-117`
- Modify: `src/web/sdk-runtime/PageRuntime.ts:395`
- Test: `tests/protocol.test.ts`
- Test: `tests/page-runtime.test.ts`

- [x] **Step 1: Write failing protocol and runtime tests**

Add a schema fixture where `page.temporalContext` is `{ localDate: '2026-09-01', timeZone: 'Asia/Shanghai' }`, and assert parsing preserves it. Add a `PageRuntime.observe()` test that stubs the browser clock/formatter and expects that same object in `observation.page`.

- [x] **Step 2: Run the focused tests and verify RED**

Run: `rtk npm test -- --run tests/protocol.test.ts tests/page-runtime.test.ts`

Expected: the new assertions fail because the protocol rejects `temporalContext` or runtime observations omit it.

- [x] **Step 3: Implement the minimal protocol and runtime change**

Extend the page schema with:

```ts
temporalContext: z.object({
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeZone: z.string().min(1),
}).strict().optional(),
```

Have `PageRuntime.observe()` emit browser-local `localDate` via `Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())`, together with `Intl.DateTimeFormat().resolvedOptions().timeZone`. Do not derive dates on the server.

- [x] **Step 4: Run the focused tests and verify GREEN**

Run: `rtk npm test -- --run tests/protocol.test.ts tests/page-runtime.test.ts`

Expected: exit 0; the new tests and existing focused tests pass.

### Task 2: Make the fact explicit to the Agent

**Files:**
- Modify: `src/server/agent.ts:88-92`
- Test: `tests/agent.test.ts`

- [x] **Step 1: Write a failing Agent-context regression test**

Create an observation with `page.temporalContext` set to `2026-09-01 / Asia/Shanghai`, run the fake model once, and assert its HumanMessage JSON contains those values. Assert the SystemMessage directs the model to treat these browser facts as the source of truth for relative date words.

- [x] **Step 2: Run the focused test and verify RED**

Run: `rtk npm test -- --run tests/agent.test.ts`

Expected: the prompt assertion fails because `systemPrompt` does not instruct the model how to use the existing observation field.

- [x] **Step 3: Implement the minimal prompt clarification**

Append one system-prompt sentence: when `latestObservation.page.temporalContext` is present, use its `localDate` and `timeZone` as the only date/time basis for relative user requests such as “今天”; do not invent a clock when absent.

- [x] **Step 4: Run the focused test and verify GREEN**

Run: `rtk npm test -- --run tests/agent.test.ts`

Expected: exit 0, including the new temporal-context regression.

### Task 3: Verify the integration boundary

**Files:**
- Modify: none unless a preceding test identifies a protocol compatibility defect
- Test: `tests/runtime-client.test.ts`

- [x] **Step 1: Run protocol/client compatibility tests**

Run: `rtk npm test -- --run tests/runtime-protocol.test.ts tests/runtime-client.test.ts tests/context-projector.test.ts`

Expected: exit 0; optional temporal facts preserve compatibility with recorded observations that do not have them.

- [x] **Step 2: Build the distributable runtime**

Run: `rtk npm run build`

Expected: exit 0.
