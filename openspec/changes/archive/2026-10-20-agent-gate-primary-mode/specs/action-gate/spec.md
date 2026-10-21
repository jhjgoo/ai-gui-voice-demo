# action-gate Delta

## ADDED Requirements

### Requirement: Gate questions stay single-direction

Agent 主路径中的 Gate SHALL keep each JEV request to one decision direction. A newly proposed action asks only whether execution needs authorization; a suspected repeat first asks only whether it remains needed, and only asks the risk question after repetition is confidently still needed. A mechanically observed satisfied value returns without a JEV call.

#### Scenario: First proposal is not asked about repetition
- **WHEN** Agent proposes an action for the first time under the same logical task and goal
- **THEN** Gate asks only the risk question; uncertainty in that answer follows the existing reobserve/authorization rule and is not mixed with a repetition question.

#### Scenario: Suspected repeat is resolved before risk
- **WHEN** the same logical action is proposed again after a dispatch
- **THEN** Gate first asks only whether the action remains needed; if confidently needed, it makes a separate risk request before execution.

#### Scenario: Current value already satisfies a value action
- **WHEN** an input or select target's observed current value equals the proposed value
- **THEN** Gate returns `succeeded + dispatch=not-sent + effect=satisfied` without calling JEV, dispatching to SDK, requesting user authorization, or counting a newly completed page operation.

### Requirement: Risk questions are decidable and separate from authorization

The Gate risk question SHALL classify only the immediate effect of the complete proposed action. Its choices SHALL distinguish reversible local effect, persistent or external effect, and insufficient effect evidence. It SHALL NOT ask whether to prompt the user, and user approval or host authorization state SHALL NOT change the risk classification.

#### Scenario: Action effect evidence is missing
- **WHEN** the proposed click has only a label such as save or create and no trusted action-effect metadata, local persistence evidence, or commit boundary fact
- **THEN** Gate returns `insufficient_effect_evidence` and the controller obtains new decision-relevant evidence or asks the user once; it does not reinterpret the same low-confidence ordinary/risk answer as a reliable classification.

#### Scenario: User approval does not change risk
- **WHEN** the same action is evaluated before and after a one-action user approval
- **THEN** the effect classification remains based on action facts; approval only authorizes that canonical action for one dispatch.

#### Scenario: Refresh does not create new decision evidence
- **WHEN** a new observation changes only page revision, observation ID, unrelated elements, or ordering while the action-effect evidence fingerprint is unchanged
- **THEN** Gate does not call JEV with the same risk question again.

### Requirement: Native JEV proxy route is explicit

AgentCore SHALL use the server's configured `HTTPS_PROXY` for Typesafe JEV requests when present, without routing Bocha or Aliyun JEV through that provider-specific dispatcher. Missing proxy configuration SHALL preserve direct operation; an unavailable configured proxy SHALL surface as a provider failure rather than silently bypassing it.

#### Scenario: Typesafe through proxy
- **WHEN** `HTTPS_PROXY` is configured and the selected model is native Typesafe JEV
- **THEN** the Typesafe request uses an HTTP proxy tunnel; Gate, PLAN and other native JEV callers share this provider path without changing request shape or credentials.

#### Scenario: Other providers are unchanged
- **WHEN** the selected model is Bocha or Aliyun, or `HTTPS_PROXY` is not configured
- **THEN** request transport follows its existing route and response validation remains unchanged.

### Requirement: Gate evidence is bounded without losing the decision

AgentCore SHALL send a bounded projection of observed page evidence to Gate, prioritizing the proposed target, its current and proposed values, its local context, and explicitly declared authorization evidence. It SHALL preserve the complete proposed action and user goal; if these essential inputs alone exceed the safe request budget, it SHALL report an input-capacity failure without calling it provider unavailability or silently bypassing Gate. The projection SHALL not use business-word rules or change Gate's decision threshold.

#### Scenario: Oversized first-page label
- **WHEN** an unrelated observed element has a very long label in a large first-page observation
- **THEN** Gate still receives the target and relevant context in a bounded request, and the long label cannot exhaust the provider input limit.

#### Scenario: Local risk and repeat evidence survives pruning
- **WHEN** a proposed action has siblings, a current value, prior dispatch/readback, or an element explicitly marked as requiring authorization
- **THEN** that evidence is present in the corresponding single-direction Gate request even when unrelated page elements are omitted.

#### Scenario: Input failure differs from provider outage
- **WHEN** provider rejects Gate input as too large, or essential input alone exceeds the local safe budget
- **THEN** observation and user-facing authorization reason identify an input-capacity error; it is not labeled as a transient service outage or retried as one.

### Requirement: Semantic risk policy belongs to AgentCore Gate

AgentCore SHALL provide a versioned, bounded semantic risk policy to the Gate risk question. The policy SHALL define authorization-needed classes such as persistent-object create/update/delete, final submission or approval, payment, external communication, permission or credential change, bulk change, and hard-to-reverse destruction; it SHALL define ordinary reversible local operations such as filling/selecting an unsubmitted value and opening transient UI. SDK SHALL NOT maintain or infer this business-risk policy; host/adapter `requiresUserAuthorization` remains a technical authorization fact that Gate cannot lower.

#### Scenario: High-impact action is classified against explicit policy
- **WHEN** Agent proposes a final submit, send, delete, payment, permission change, bulk change, or other externally persistent action
- **THEN** the Gate risk request contains the policy classes and sufficient action/local evidence for JEV to choose `authorization_needed` rather than inventing its own risk definition.

#### Scenario: Ordinary form operation is not treated as high risk
- **WHEN** Agent proposes filling, selecting, focusing, scrolling, or opening a transient menu/dropdown/dialog without an external or persistent side effect
- **THEN** Gate evaluates it against the ordinary class and does not require user authorization merely because the policy lists high-impact classes.

#### Scenario: SDK remains mechanical
- **WHEN** Gate is enabled or disabled
- **THEN** browser SDK does not call JEV, keep provider credentials, or classify actions by submit/delete/payment/send business words; it may only expose host-declared technical authorization requirements and native control facts.

#### Scenario: One approval survives the freshness observation
- **WHEN** a low-confidence Gate decision asks the user to authorize one action and the approval flow refreshes the page before dispatch
- **THEN** the refreshed observation is used to rebind the action and consume that approval exactly once; the same approval is not sent back through Gate because the page revision changed only as part of the authorized freshness observation.

## MODIFIED Requirements

### Requirement: Independent cross-mode switch

Gate SHALL 作为独立于执行模式的开关存在。当前试验阶段新运行默认关闭，由用户显式开启。Agent 主路径验证阶段推荐组合为 `mode=agent, gateEnabled=true`；关闭时仍保留 SDK 机械有效性、传输幂等和宿主显式授权约束。开启时三模式每条可派发动作经过统一 Gate 边界。

#### Scenario: Enabled batch
- **WHEN** Agent 在 Gate 开启时提出批量动作
- **THEN** 逐条判断、执行并读回，页面变化使尚未执行动作 deferred 重新提议；不得以 batch 绕过判断。

#### Scenario: Disabled gate
- **WHEN** 任一模式关闭 Gate
- **THEN** 不产生 Gate provider 调用；JEV 模式自身 Dispatch 调用不受此开关替代。

#### Scenario: Agent Gate-on comparison
- **WHEN** 用户执行 Agent+Gate 真实验证
- **THEN** Gate 配置仅影响动作重复/风险判断和授权流转，不得改变 Agent 模型、提示词或 ReAct 决策。

## ADDED Requirements

### Requirement: Authorization resumes preserve actual dispatch history

An authorization resume SHALL retain the actual dispatched action identity and dispatch/readback outcome before returning to Agent reasoning, for both Gate-only and host authorization paths. The one-action approval SHALL NOT authorize subsequent proposals.

#### Scenario: Same action after successful authorization
- **WHEN** an authorized action was dispatched and Agent proposes the same logical action again after a new observation
- **THEN** Gate receives the prior dispatch/readback evidence and checks repetition first; the system does not treat it as a first action merely because authorization bypassed the ordinary action loop.

#### Scenario: Authorization did not dispatch
- **WHEN** an authorization is rejected, stale, cancelled, or returns a not-sent result
- **THEN** it does not create a successful dispatch record or permission for the next proposal.

### Requirement: Gate consumes the shared action lifecycle record

The Gate SHALL receive prior execution evidence only when it belongs to the same canonical action signature in the same document. Ordinary dispatch and both authorization-resume paths SHALL update the same record from the actual SDK result, including `requestId`, dispatch state, effect, and readback observation identity. A missing readback SHALL remain unknown; the Gate SHALL NOT infer that an authorized action was dispatched or satisfied merely because the user approved it.

#### Scenario: Authorized Gate action is proposed again
- **WHEN** a Gate-only or host-authorized action is dispatched and Agent proposes the same semantic action after observing the result
- **THEN** Gate receives the previous action's actual dispatch/readback record and evaluates repetition before risk; it does not re-ask first-action risk because the path changed.

#### Scenario: New action does not inherit old history
- **WHEN** a different action or a target in another document is proposed
- **THEN** Gate receives no previous execution record for the old signature.

#### Scenario: Uncertain result lacks observation
- **WHEN** a dispatch request times out or returns `uncertain` without a page observation
- **THEN** history is marked `unknown` with no readback reference; before a semantically identical action can be sent again, AgentCore obtains a new observation and uses the bounded repeat/recovery flow.
