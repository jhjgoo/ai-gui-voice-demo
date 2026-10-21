# Paired large-page capacity recovery v2

The original v1 froze before paired large SDK observations were tested. This revision follows the main change's added paired-evidence, compact JSON text and model-specific adoption provisions. v1 and every failed intermediate probe remain intact.

## Final implementation and adoption boundary

`compactLocalResultEvidence` now uses one node-table helper for unpaired nodes and actual SDK instance pairs. For each pair, properties literally present and equal on both sides form its shared node; all other present properties remain in the before/current nodes. The three sets use exact tables with pair positions and original observation indices. Grouping by the existing node role permits more identical metadata to be shared; it neither filters nor selects nodes. `pairIndices` explicitly preserves pair order and beforeIndex/currentIndex. Original retainedInstances remain.

When pairs exist, the entire encoded object is sent as compact JSON text. JSON.parse then the reference/table decoder reconstruct the original wire state. Text references and literal reference-shaped objects retain the existing escape mechanism. No-pair output stays byte-identical to v1. The question instructions, criteria, policy and original response consumer stay unchanged.

Only the specifically validated native model `jev-1.13.0` may enter this capacity recovery after a real `PROVIDER_INPUT_TOO_LARGE`. Bocha, Aliyun and unknown models preserve the original provider failure and existing PLAN recovery, without an experimental fallback. This is required because the Bocha v2 independent no-readback case regressed from unknown to unsatisfied; technical compatibility is not semantic acceptance. No new configuration framework, probability threshold, model selection or business rule was added.

The first failed original request and every real child remain separately observable. All v1 full-answer, fresh-snapshot, cancellation, model and failure checks remain in Dispatch. Unknown continues to PLAN; no local result is manufactured to force progress.

## Actual SDK capacity evidence

`input-paired-input.json` uses the selfcheck's actual 289-node initial observation and 293-node portal observation, with 289 retained instances. Product Dispatch builds the original six propositions. The explicit fixture-user task is not natural PLAN, and model input excludes DOM oracle/event/storage/ideal after state.

- Original full request 200589 B: native 400.
- v1 compact individual propositions about 176 KB: all native 400.
- Both sides separately table-encoded: about 105 KB; native 400, Bocha 422.
- Shared properties plus differences: about 79 KB; native 400, Bocha 200 but unknown.
- Additional role grouping: about 67 KB structured state; native 400.
- Extra retained relationship table / duplicate index removal were diagnosed and preserved, but are unnecessary in the final implementation.
- The simpler shared/role table as JSON text: about 75 KB on the wire (escaped JSON text increases bytes), native input_tokens approximately 29760–29781 and Bocha approximately 29788–29822. All six propositions × both providers × three complete repetitions = 36/36 HTTP200, recorded in `input-paired-v2-role-json-repeat.jsonl`.

The object-versus-JSON-text outcome establishes an actual capacity effect; provider internal formatting is an inference, not an inspected implementation. It illustrates why wire bytes alone cannot stand in for the provider tokenizer.

On this open-menu state, native outcome probabilities remain approximately .07/.95, correctly not selecting Blue yet. Protection/no-save conditions are unknown, so the unchanged result flow returns to PLAN. These calls prove capacity and preserve non-completion; full runtime progress remains a separate main-thread acceptance requirement.

## Independent semantics and mechanical checks

`input-independent-v2.jsonl` holds 72 actual calls: 8 independently supplied snapshots, original/compact arms, both providers. These are now explicit regression replays, not new unseen samples after the first round. Original inputs/questions/oracles were not edited to improve scores.

Native v2 introduced no overall satisfied decision on the known negative, protected-value violation, wrong-object or missing-readback inputs. The protected-value violation still returns an unsatisfied constraint while the local field can be satisfied. Missing readback remains unknown. Some valid results and restrictions remain unknown, increasing possible PLAN work. Bocha's no-readback outcome became unsatisfied (.0191/.8772), so Bocha fallback is disabled rather than silently accepted.

- `input-v2-red.log`: paired encoding test first failed (1 failed, 14 passed).
- `input-v2-provider-red.log`: the three nonvalidated-model guard cases first failed (3 failed, 15 passed).
- `input-v2-final-green.log`: 88 checks passed across capacity, Dispatch and primitives.
- `input-v2-final-typecheck.log`: tsc --noEmit exited 0.
- `input-product-v2-equivalence.json`: final product wire is byte-identical to the frozen tested candidate on 10 inputs: original unpaired failure, actual SDK paired large page and all eight independent snapshots.
- The reconstruction test covers reordered pair indices, missing versus null versus empty current/prior readbacks, new portal nodes and literal objects shaped like both reference markers.

## Frozen hashes and remaining limits

SHA-256:

- primitives: `bca566866c263d6dfca7ef3fac8180931c12e22e1bb411c0a7027bed479b6b4d`
- Dispatch: `b5aacc8e045a6aea2f3b224cf5ca221208e3f88ee6679787eb6c309e7026929e`
- capacity tests: `c4172084f7f493b29cc10c6f344e7099a9dc8202a2405ff1d2993ff46b34eb5e`
- frozen experiment: `b05c800fa7c03f7cdb24b47af6d6cf753298fb470d88c9407210036501566e6a`

Full native natural-PLAN/runtime/SDK testing is handed to the main validation pass. This mechanism does not guarantee support for arbitrary larger unique evidence. A compact child that still exceeds capacity fails explicitly; no truncation, blind retry or partial merge occurs. Parameter and tool-route capacity remain unchanged because their tested candidate representations lacked semantic success. The cost includes the initial failed request, every proposition and any extra PLAN turn. No service restart, commit, .env/provider-client/Gate/ordinary-Agent/SDK change occurred in this subtask.
