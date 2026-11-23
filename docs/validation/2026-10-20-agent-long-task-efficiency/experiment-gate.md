# Agent Projection Experiment Gate

`scripts/evaluate-agent-projection-experiment.mjs` evaluates immutable result JSON with schema `agent-long-task-efficiency/experiment/v1`.

## Input contract

Every attempt keeps its `passed`, `failed`, `timeout`, `skipped`, or `not_executed` status. Attempts are paired one-to-one by `taskId` and `configId`; a missing arm, duplicate arm, malformed field, empty task set, or invalid schema fails the CLI with a non-zero exit.

## Adoption gate

`adoptCandidate` is true only when all conditions hold:

- every task where both arms are fully correct has at least 15% lower candidate provider input tokens;
- the median candidate/baseline duration reduction over fully correct paired tasks is at least 10%;
- candidate complete-task success rate over all attempts is not below baseline;
- candidate introduces no `wrongObject`, `wrongField`, `extraSideEffect`, or `saveFailure`;
- all usage and durations needed for the claimed gains are present;
- at least one task is fully correct in both arms.

Cost remains `unknown` and is not used to adopt the candidate. The reported default remains `baseline`; adoption only makes the measured candidate eligible for separate human review and default-variant change.

This deterministic report does not replace task 4.2's fixed real-model experiment or its independent page/business oracle.
