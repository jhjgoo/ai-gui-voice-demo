# agent-gate-primary Requirements

## ADDED Requirements

### Requirement: Agent and Gate share action identity and dispatch history

AgentCore SHALL use one canonical action signature and one dispatch record across ordinary Agent execution, Gate evaluation, Gate-only authorization recovery, and SDK explicit-authorization recovery. The signature SHALL include the current document identity, action type and parameters, and the semantic target identity from the current observation; it SHALL exclude transient handles and observation/page revisions. Each dispatch record SHALL bind the exact signature to the actual Runtime request ID, dispatch state, effect/result, and an optional reference to the observation returned by SDK. A signature from one action MUST NOT be paired with another action's dispatch result.

#### Scenario: Same logical action after a refreshed handle
- **WHEN** the same action target is rebound after an authorization freshness observation and the target remains uniquely identified in the same document
- **THEN** the canonical signature remains the same despite the new handle/revision, and the one-time approval may be consumed for that action only.

#### Scenario: Different action or document
- **WHEN** the action type/value/semantic target changes or the document changes
- **THEN** the old approval and dispatch evidence do not apply to the new proposal.

#### Scenario: Dispatch state follows the SDK receipt
- **WHEN** an action returns a concrete SDK receipt or an unknown timeout
- **THEN** the shared dispatch record preserves `sent`, `not-sent`, or `unknown` exactly; it does not infer dispatch from authorization, a request attempt, or a model decision.

### Requirement: Recovery questions preserve task and action binding

AgentCore SHALL represent user input and action authorization as recoverable questions identified by `questionId` and purpose. An action-authorization question SHALL additionally bind the requested action signature, document, fresh-evidence fingerprint, and single-dispatch scope. Only an answer to the currently active question with a matching purpose and binding MAY resume that path. Rejected, cancelled, expired, mismatched, or ambiguous answers MUST NOT dispatch an action or discard unrelated task progress.

#### Scenario: Authorized action resumes once after fresh observation
- **WHEN** the user approves a current action-authorization question and the same document/evidence remains valid after refresh and unique target rebinding
- **THEN** AgentCore dispatches that signed action at most once, records the SDK receipt, consumes the approval, and returns the readback to Agent reasoning.

#### Scenario: Stale or mismatched user answer
- **WHEN** an answer has an old/wrong question ID, wrong purpose, expired binding, or a target that cannot be uniquely rebound
- **THEN** the active task remains waiting or returns to observation without dispatching the action or silently treating the answer as task input.

### Requirement: Action readback is independent from dispatch and task completion

AgentCore SHALL treat dispatch and readback as separate facts. A concrete SDK observation SHALL be registered as a new page observation and associated with the signed action; absent observation or an unknown action result SHALL remain unknown until a fresh observation is obtained. Neither `dispatch=sent`, SDK/controller success, nor one satisfied action SHALL by itself finish the user task. Persistent save/submit outcomes SHALL be checked against the correct object and an independent oracle when running acceptance comparisons.

#### Scenario: Action sent without confirmed effect
- **WHEN** SDK reports `dispatch=sent` but the expected effect is `not-observed` or `unknown`
- **THEN** Agent continues from the fresh observation or requests a bounded recovery decision; it does not announce the task or save operation as complete and does not blindly repeat the action.

#### Scenario: Click reports success but saved object is absent
- **WHEN** a save/click action is dispatched and the independent page/data oracle finds no saved object
- **THEN** the full task is recorded as failed or waiting according to the observed recovery state, not as a successful save.

### Requirement: Default execution budget supports longer tasks

The default shared execution budget SHALL be 100 instead of 40. Explicit `maxSteps` overrides SHALL remain effective; model turns and page tool requests retain their existing separate counters and exhaustion behavior.

#### Scenario: No explicit budget override
- **WHEN** a run uses the default execution budget
- **THEN** the model loop and page tool request counter each use a limit of 100.

### Requirement: Agent is the primary filling mode

系统 SHALL 将普通 `agent` ReAct 作为通用填单推荐主路径。`jev` 自治模式 SHALL 保留为实验路径，不得在产品入口或文档中宣称其已达到更快、更稳或更低成本。

#### Scenario: User requests general filling
- **WHEN** 用户未显式要求 JEV 实验，而提出自然语言填单任务
- **THEN** 默认推荐路径是 `agent`；用户可显式选择 JEV 实验路径。

#### Scenario: JEV autonomous path fails
- **WHEN** JEV PLAN/Dispatch 实验路径失败
- **THEN** 该失败不得被解释为普通 Agent 已接管并按 JEV 模式成功验收。

## Requirement: JEV Gate is independent from Agent reasoning

Agent 模式 MAY 通过独立 Gate 逐动作判断重复与风险。Agent SHALL 保持 ReAct 推理和提示词，不生成 JEV PLAN，不调用 JEV Dispatch，也不显式调用 Gate。

#### Scenario: Agent action is gated
- **WHEN** Agent 在 `gateEnabled=true` 时提出页面动作
- **THEN** 动作先由服务端 Gate 判断，再交给 SDK；Gate 结果作为工具结果返回 Agent。

#### Scenario: Gate is disabled
- **WHEN** Agent 在 `gateEnabled=false` 时提出页面动作
- **THEN** 不产生 Gate provider 调用，Agent 直接通过既有 SDK 机械边界执行。

## Requirement: SDK does not own JEV decisions

浏览器 SDK MUST NOT 调用 JEV、保存模型密钥或按用户目标做重复/风险判断。JEV 调用 SHALL 保留在 AgentCore 服务端执行边界。

#### Scenario: SDK executes gated action
- **WHEN** Gate 放行一个动作
- **THEN** SDK 仅执行该动作并读回页面事实，不感知 Gate provider 或判断依据。

## Requirement: Adoption requires complete-task evidence

Agent+Gate 是否成为推荐默认 MUST 由同任务完整对照决定，而非 Gate 单题准确率或 provider 可用性。对照 SHALL 至少包含 Agent Gate-off 与 Gate-on 的完整任务正确率、首次通过率、总耗时、调用成本、误拦、漏拦和人工授权。

#### Scenario: Gate improves local accuracy only
- **WHEN** Gate 单题判断准确但完整任务正确率或通畅性没有改善
- **THEN** 不得将 Agent+Gate 声明为推荐默认。
