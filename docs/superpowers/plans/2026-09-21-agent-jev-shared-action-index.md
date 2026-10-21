# Agent/JEV Shared Action Index Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Make Agent and JEV consume one Server-owned page action index and one explicit decision-policy seam while leaving SDK observation and execution responsibilities unchanged.

**Architecture:** `PageActionIndex` is built in `src/server` from a complete `PageObservation`; it owns generic target aliases, affordances, structural scopes, containment and current-revision lookup. Agent and JEV create different projections from that index. `runContextBoundAgentLoop` executes decisions supplied by a `decide()` function and has no model/JEV-specific routing logic.

**Tech Stack:** TypeScript, Vitest, existing PageObservation/PageAction protocol.

**Spec:** `docs/research/2026-09-21-agent-jev-shared-execution-architecture.md`

## Global Constraints

- AgentCore/Server owns task reasoning, scope/target/action selection, tool invocation, recovery and completion.
- SDK Core only observes generic page facts, validates and executes a concrete requested action, settles, and returns evidence.
- Do not add Maycur URLs, business field names, CSS selectors, trace IDs or case-specific branches.
- Agent mode must make zero JEV provider calls.
- Reuse the current Runtime, compiler and tool gateway; do not create another browser executor or workflow framework.
- No new dependency.

## Review Focus

- A structural parent appearing after its child must not make containment order-dependent.
- More than 255 actions must remain represented in the complete index; provider projection limits stay outside it.
- Agent aliases and JEV candidates must resolve to handles from the same observation revision.
- A JEV fallback must invoke the Agent policy through the policy seam without moving decision logic into the execution loop.
- Context overflow must compact and retry once through the Agent policy, preserving existing behavior.

---

### Task 1: Server-owned PageActionIndex

**Files:**
- Create: `src/server/page-action-index.ts`
- Create: `tests/page-action-index.test.ts`

**Interfaces:**
- Consumes: `PageObservation`, `PageElement`, `ElementHandle` from `src/shared/page-protocol.ts`.
- Produces: `buildPageActionIndex(observation): PageActionIndex`; index fields `targets`, `scopes`, `aliases`; methods `target(id)`, `idFor(element)`, `contains(element, scope)`.

- [x] **Step 1: Write failing tests for complete targets, structural containment, aliases and no candidate truncation.**
- [x] **Step 2: Run `npx vitest run tests/page-action-index.test.ts`; expect module-not-found failure.**
- [x] **Step 3: Implement the smallest immutable index using observation facts and parent handles only.**
- [x] **Step 4: Run `npx vitest run tests/page-action-index.test.ts`; expect all tests to pass.**
- [x] **Step 5: Do not commit because the current branch contains an existing uncommitted JEV change set; record the ruling in the ledger.**

### Task 2: Route Agent and JEV projections through the index

**Files:**
- Modify: `src/server/model-projection.ts`
- Modify: `src/server/jev-context.ts`
- Modify: `tests/model-projection.test.ts`
- Modify: `tests/jev-context.test.ts`

**Interfaces:**
- Consumes: `buildPageActionIndex(observation)` from Task 1.
- Produces: existing `projectPageObservation`, `modelAliasesFor`, and `buildJevContext` behavior backed by the shared index.

- [x] **Step 1: Add failing tests proving both projections preserve the complete target set and share order-independent structural containment.**
- [x] **Step 2: Run `npx vitest run tests/model-projection.test.ts tests/jev-context.test.ts`; expect the new assertions to fail.**
- [x] **Step 3: Replace duplicate actionable/alias/containment discovery with PageActionIndex, keeping Agent and JEV projection shapes separate.**
- [x] **Step 4: Run `npx vitest run tests/page-action-index.test.ts tests/model-projection.test.ts tests/jev-context.test.ts`; expect all tests to pass.**
- [x] **Step 5: Record the no-commit ruling in the ledger.**

### Task 3: Explicit decision-policy seam

**Files:**
- Modify: `src/server/context-bound-agent-loop.ts`
- Modify: `src/server/agent.ts`
- Modify: `tests/context-bound-agent-loop.test.ts`
- Modify: `tests/jev-agent.test.ts`

**Interfaces:**
- Consumes: existing model projection, JEV controller and compiled tool-call responses.
- Produces: `createContextBoundModelPolicy(options): () => Promise<ContextBoundDecision>` and `runContextBoundAgentLoop({ decide, execute, maxTurns })`.

- [x] **Step 1: Rewrite loop tests against `decide()` and add failing tests for one compaction retry and JEV-fast/Agent-fallback composition.**
- [x] **Step 2: Run `npx vitest run tests/context-bound-agent-loop.test.ts`; expect type/export failures.**
- [x] **Step 3: Extract model projection/invocation/compaction into `createContextBoundModelPolicy`; keep the loop responsible only for requesting a decision and executing tool calls.**
- [x] **Step 4: Compose the existing JEV decision with the Agent policy in `AgentCore.runLangChain`; do not change SDK APIs or JEV/Agent mode selection.**
- [x] **Step 5: Run `npx vitest run tests/context-bound-agent-loop.test.ts tests/jev-agent.test.ts tests/agent.test.ts`; expect all tests to pass.**
- [x] **Step 6: Record the no-commit ruling in the ledger.**

### Task 4: Boundary and regression verification

**Files:**
- Modify: `testing/requirements/2026-09-21-agent-jev-shared-loop/2026-09-21-agent-jev-shared-loop-test-analysis.md`
- Create: `docs/validation/2026-09-21-agent-jev-shared-action-index.md`

**Interfaces:**
- Consumes: completed Tasks 1–3.
- Produces: verification evidence and remaining rollout boundaries.

- [x] **Step 1: Run focused Agent/JEV/index tests and record exact counts.**
- [x] **Step 2: Run `npm test`; expect zero failures.**
- [x] **Step 3: Run `npm run build`; expect TypeScript and build verification to pass.**
- [x] **Step 4: Scan changed production files for business literals, URLs, selectors and trace IDs; expect none introduced.**
- [x] **Step 5: Document evidence and explicitly state that PreparedTask/continuation and end-to-end performance rollout remain separate later phases.**

## Trace follow-up

三条真实 Chrome/Langfuse trace 证明共享动作索引已经消除了 Agent/JEV 的目录分叉，但复合控件 `value/optionFor` 事实和 JEV plan 契约仍会共同阻断执行。后续实施以 [`2026-09-21-agent-jev-composite-control-decision-contract.md`](./2026-09-21-agent-jev-composite-control-decision-contract.md) 为准；该计划补入教程核查得到的原子判断、同状态批处理、依赖分阶段、概率校准和分层预算要求。
