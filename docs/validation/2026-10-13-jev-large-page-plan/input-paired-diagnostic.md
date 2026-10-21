# Paired SDK large-page capacity gap

The product remained frozen during this diagnostic. Inputs are the actual `large-selfcheck.json` large-portal row's `initial` and `menuObservation`: 289 observed nodes before, 293 after, 289 retained SDK instances. The real SDK click opened the last Category combobox's portal. No DOM oracle, event counters, storage or ideal final state enters the model request.

The explicit diagnostic local task follows the fixture user's requested Category=Blue, preserving Settlement claim 48 Category=Unassigned and no-save restrictions. This is not a natural PLAN sample. `decideLocalTool` itself constructs the request from these actual snapshots and the same compact action receipt fields used by runtime. A sentinel captures the resulting request before HTTP.

| Request | Size | Native result |
|---|---:|---|
| Full original six propositions | 200589 B | 400 max_tokens_exceeded |
| Frozen v1 compact state | 176061 B | State itself remains large |
| Six separate v1 compact propositions | 176513–176582 B each | All six 400 max_tokens_exceeded |

All seven actual calls and exact inputs are in `input-paired-probe.jsonl`; request provenance/counts are in `input-paired-input.json`. The candidate only table-encodes unpaired nodes, so this page's 289 before/current pairs retain their repeated structure. Whole-string references alone cannot offset that overhead. No semantic result or runtime recovery is claimed.

Proposed next diagnostic, subject to prior change design/spec update: encode paired before and current nodes with the same lossless tables, keeping a separate exact pair-position and beforeIndex/currentIndex mapping. Restore `observationsByInstance` deeply equal to original wire before probing. Every node, property, value, array order and before/current association remains. This must not turn pairs into name matches, discard values, or infer equality from missing fields. Successful native capacity probes and paired opposing-state/constraint/no-readback cases are required before production revision.

## Approved v2 first diagnostic: both sides in tables

Following the design update, the paired before/current nodes were encoded using the same grouped-table helper as unpaired nodes, plus an exact pairIndices array. The complete wire state reconstructed deeply equal before any request. `input-candidate-v2.ts` and `input-paired-v2-first.jsonl` preserve this experimental version; product stayed v1.

This first v2 form still fails all six propositions on both providers: native 400, Bocha 422 with complete request_content_tokens approximately 37600. Each single request is about 105 KB. No three-round repetition was spent on this deterministically over-capacity form. Before/current property values of unchanged retained instances still appear twice across the two tables. The next proposed mechanical refinement factors strictly identical properties within each actual SDK instance pair into a shared table, with each side's nonidentical/present-only properties retained separately. It needs prior design acknowledgement and complete reconstruction/semantic verification, not field deletion.
