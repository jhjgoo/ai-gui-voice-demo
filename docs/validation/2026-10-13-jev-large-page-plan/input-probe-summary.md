# Input probe: first diagnostic batch

Only experiment files changed; product input policy is not adopted from these probes. Native transport uses the existing credential/environment and HTTP proxy 127.0.0.1:10808; no credential is saved. Source: runtime-recovery/local-today.jsonl, original result trace 5d66d69a-2720-4d43-a54b-878d05434665 callIndex 5 and original arguments trace af77800b-e927-4400-bccd-d9e6289cc64d callIndex 9. Full request/body/duration preserved in separate JSONL files.

| Diagnostic | Native | Bocha | Interpretation |
|---|---|---|---|
| Raw state, one original Noul each | Both 400 max_tokens_exceeded, 100694/100763 bytes | Not run | Single state itself is too large; splitting alone cannot fix original |
| Exact repeated text reference v1 | Both 400, 80934/81003 bytes | Both 422, request_content_tokens 33596/33607 | Conservative savings calculation missed two-occurrence opportunities; retained as failed experiment |
| Exact references v2 (correct net savings formula) | Both 400, 77412/77481 bytes | Both 200; satisfied .5001, unsatisfied .7764 | Bocha logical outcome unknown under unchanged .8/.2; no adoption |
| Node groups: all 19 nodes, all 26 actions | Node n7; action decline | 422 expanded_input_tokens counted33446, incomplete count | Neither capacity + semantic success |
| Same groups, omit repeated action ID/target inside node criterion | Node n7; action decline | Node n15; input Hangzhou into round-trip combobox | Capacity fixed for Bocha but wrong object; no adoption |
| Same compact groups + actual selectedNode context in second question | Node n7; action decline | Node n15; wrong-object input again | No benefit; no adoption |

There are 21 actual HTTP requests in this batch: 2 raw, 4 references-v1, 4 references-v2, 3 node, 4 compact-node, 4 node-context. No retries or selected best-of outputs. Node probe's original native decline is not a technical failure; Bocha node n15 action a18 is a semantic failure, not successful selection.

All 19 legal nodes and 26 original actions are preserved in node groups; each second choice includes decline even for one action. Original task.value, constraints, node facts, portal/parent links and question instructions remain. Tightened node criterion removes only repeated action IDs and target (outer node supplies the exact target); it does not delete candidate facts. References decode with assert.deepEqual to the original JSON state before every request. No substring, filtering or top-K used.

The largest unique string is unpairedBefore[72].node.name: 19842 characters / 21002 UTF-8 bytes, before node p72, role div, actions scroll, no parent. It contains aggregate page labels/records/logs. It is retained literally. Exact whole-string reference compression cannot remove it. A subsequent structural representation needs a separate recorded design decision and new counterexamples; 200 alone remains insufficient.

No product implementation, red/green claim, SDK task or business acceptance is claimed for this batch.

## Subsequent lossless structural probes

After the main change design/spec explicitly allowed lossless columns/rows, the following were run with the same original state, questions and .8/.2 interpretation:

| Diagnostic | Native | Bocha | Adoption |
|---|---|---|---|
| Single global table per before/current with explicit absent cells | Both 400; 92225/92294 bytes | Both 422, complete request counts 39130/39141 | No |
| Global tables + exact string references | Both 400; 68943/69012 bytes | 200, .7604/.7545 => unknown | No |
| Tables grouped by exact existing key set; shared identical properties per table; string references | 200, 51624/51693 bytes; .81/.13 => satisfied | 200, .9523/.6520 => unknown | First diagnostic only, not adopted |
| Frozen grouped-table candidate, three complete repetitions each provider | All 200; .79/.13, .79/.13, .75/.13 => 0/3 confirmed | All 200; .9523/.6520 each => 0/3 confirmed | No; first good native sample does not replace repeats |
| Same grouped references with task/page at root (remove data wrapper only) | 200, .78/.15 => unknown | 200, .9741/.5845 => unknown | No |

The grouped-table decoder merges exactly sharedNodeProperties with each row's values and restores original sequence by position, preserving original observation index. Property-set grouping avoids absent placeholders without equating absence/null/empty. It reconstructs each original JSON array exactly before every request. The original long string remains intact; no substring or scope loss.

Native grouped-table calls report input_tokens 31846/31855 per proposition, output_tokens 22 each. All failed original requests, all child calls, and Bocha's distinct usage accounting remain separate; this is not a token-saving comparison against incomplete rejected counts.

`input-candidate.ts` freezes the first technically successful grouped-table transformation as a pure helper, SHA-256 b3688bd3b854f7979b330bfe6d823086d976fb81de9917f07047d16e828ca167. This is experiment code, not imported by product. Positive repetition failure means this candidate lacks adoption evidence. No false completion is established in these original positive inputs, but negative/independent semantic tests and real SDK task success have not yet been established. The independent holdout is not consumed to tune this candidate.

The giant aggregate label includes page diagnostic log data, so reports should identify its location/size rather than copy the literal. Raw requests were already present in the previous local trace and are preserved only as the authorized evidence artifacts; no provider credentials or headers are written by these scripts.
