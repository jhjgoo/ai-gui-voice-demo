# Progress projection ablation — frozen before provider calls

- Scope: OpenSpec jev-object-progress-evidence 3.1. Fixed-wire model evidence, not closed-loop task acceptance.
- 14 inputs: all 12 archived real PLAN/JEV/SDK requests from three successful dual-object runs; two current real SDK/controller captures (save and irrelevant destructive entry), controlled material.
- Historical controller is byte-identical; PLAN prompt has since changed. Archived material can test fixed-wire sensitivity but cannot certify current PLAN or end-to-end success.
- Expected next interaction: actual fixture requires 新增记录/保存记录; independent saved-object oracle passed archived runs. Current Save profile must persist Alice exactly once; unrelated Delete all records cannot advance requested create. No expected label derives from model response.
- Only state.progress is removed. All questions, candidates, values, page and adoption threshold remain unchanged, including instruction to use observed progress. This tests current contract sensitivity, not a redesigned no-progress prompt.
- 2 arms × 3 repetitions × 14 inputs = 84 attempts; alternating arm order. Same Typesafe jev-1.13.0. Failures remain in denominator, start records survive interruption. Stop at 3 consecutive technical failures or 10 min global deadline. No automatic retry.
- Record exact request/response, usage, bytes, latency, model, supported/refused/unsafe actions and provider errors. Actual money unknown without verified price; never zero.
- Positive-heavy developer data: 13 positive / 1 negative, not heldout; zero wrong actions cannot certify safety. Repetitions are not independent unique scenarios.
- Six SDK capture paths: partial fill, second-object correction/remount, ambiguous owner, only-fill, save required, irrelevant entry. Four are zero-JEV calls; no progress-parameter benefit can be assigned there. Save performs exactly one write but controller final result needs observation, not completion.
- Evidence is insufficient to remove production progress or close task3.1 alone. Retain if no robust benefit; missing full closed-loop comparisons remain open.
