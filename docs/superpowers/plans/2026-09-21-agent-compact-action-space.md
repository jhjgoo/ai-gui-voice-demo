# Agent Compact Action Space Implementation Plan

**Goal:** Reduce Agent model input on structurally large pages by projecting a scoped action-space view from the shared Server-side index, with explicit local scope inspection and no extra browser observation.

**Architecture:** `PageActionIndex` remains complete and Server-owned. `AgentPolicy` receives either the existing complete page projection or a loss-accounted scoped view. When the scoped view omits targets, the policy must explicitly choose one or more advertised scope IDs through `inspect_scope`; AgentCore expands those scopes from the same observation and invokes the policy again. SDK APIs and Runtime execution remain unchanged.

## Constraints

- Scope grouping uses only DOM/ARIA structure and current observation relationships.
- Hidden targets cannot be executed by remembered aliases.
- Every partial projection reports original, shown and omitted target counts.
- `inspect_scope` is a Server-local policy action and must not issue a Runtime request.
- Small pages and pages without a safe structural partition retain the existing complete projection.
- Agent mode must continue to make zero JEV calls.

## Tasks

- [x] Add RED tests for complete/safe-partial/scoped Agent projections and alias stability.
- [x] Implement `projectAgentPageObservation` from `PageActionIndex` and route `projectContext` through it.
- [x] Add RED tests for the `inspect_scope` decision contract and local AgentCore continuation.
- [x] Implement the local inspection tool, visible-alias guard and structured/unstructured policy support.
- [x] Run focused tests, full tests, build, static boundary scan and independent review.
- [x] Record validation evidence and remaining PreparedTask/JEV hierarchy work.
