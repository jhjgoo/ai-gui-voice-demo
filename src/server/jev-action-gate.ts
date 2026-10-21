import type { PageObservation, RuntimePageAction } from '../shared/page-protocol.js'
import { createHash } from 'node:crypto'
import { JevProviderError, validateJevResponse, type JevEvaluator, type JevRequest } from './jev-client.js'
import { jevIdentity } from './jev-context.js'

export type RetryDecision = 'retry' | 'reobserve' | 'already_satisfied'

export type RetryHistory = {
  requestId?: string
  dispatch: 'sent' | 'not-sent' | 'unknown'
  effect: 'satisfied' | 'not-observed' | 'not-applicable' | 'unknown'
  hasReadback: boolean
}

export type RetryDecisionInput = {
  action: RuntimePageAction
  goal: string
  observation: PageObservation
  history: RetryHistory
}

export type RetryDecisionResult = {
  decision: RetryDecision
  source: 'evidence' | 'jev' | 'llm' | 'agent'
  reasonCode: string
}

export type ActionGateVerdict = 'execute' | 'retry' | 'reobserve' | 'replan' | 'authorize' | 'already_satisfied'

export type JevGateDecision =
  | { kind: 'allow'; confidence: number; evidence: string[] }
  | { kind: 'reobserve'; reason: string }
  | { kind: 'ask_user'; reason: 'LOW_CONFIDENCE' | 'SERVICE_UNAVAILABLE' | 'INPUT_TOO_LARGE'; summary: string }
  | { kind: 'deny'; reason: 'OBSERVED_DUPLICATE' | 'USER_REJECTED' }

export type ActionGateInput = RetryDecisionInput & {
  taskVersion: number
  goalVersion: number
  valueVersions: Record<string, number>
  targetIdentity: string
  authorization: {
    requiredByHost: boolean
    userConsentId?: string
    userDecision?: 'approved' | 'rejected'
  }
}

export type GateQuestionKind = 'repeat' | 'risk'

const gateRiskPolicy = {
  version: 1,
  authorizationNeeded: [
    'persistent object create, update, or delete',
    'final submit or approval',
    'payment',
    'external communication',
    'permission or credential change',
    'bulk change',
    'hard-to-reverse destruction',
  ],
  ordinary: [
    'unsubmitted form fill or selection',
    'transient menu, dropdown, or dialog',
    'focus or scroll',
  ],
} as const

export type ActionGateResult = JevGateDecision & {
  verdict: ActionGateVerdict
  source: RetryDecisionResult['source'] | 'evidence_reused'
  reasonCode: string
  evidenceId: string
}

type Options = {
  evaluate?: JevEvaluator
  fallback?: (input: RetryDecisionInput) => Promise<RetryDecision>
  fallbackSource?: 'llm' | 'agent'
  signal?: AbortSignal
}

const targetValue = (input: RetryDecisionInput): unknown => {
  const target = input.action.target
  if (!target) return undefined
  return input.observation.elements.find((element) =>
    element.handle.documentId === target.documentId
    && element.handle.elementId === target.elementId)?.control?.value ?? input.observation.elements.find((element) =>
    element.handle.documentId === target.documentId
    && element.handle.elementId === target.elementId)?.value
}

const alreadySatisfied = (input: RetryDecisionInput): boolean => {
  if (input.history.effect === 'satisfied') return true
  if (input.action.type !== 'input' && input.action.type !== 'select') return false
  return String(targetValue(input) ?? '') === input.action.value
}

const evidenceKey = (input: RetryDecisionInput): string => JSON.stringify({
  action: input.action,
  goal: input.goal,
  page: {
    documentId: input.observation.page.documentId,
    observationId: input.observation.page.observationId,
    pageRevision: input.observation.page.pageRevision,
  },
  targetValue: targetValue(input),
  history: input.history,
})

const requestFor = (input: RetryDecisionInput): JevRequest => ({
  state: {
    goal: input.goal,
    action: input.action,
    page: {
      documentId: input.observation.page.documentId,
      observationId: input.observation.page.observationId,
      pageRevision: input.observation.page.pageRevision,
    },
    targetValue: targetValue(input),
    previousExecution: input.history,
  },
  questions: {
    retry_decision: {
      type: 'choice',
      instructions: 'Choose the next safe semantic step for this repeated page action using only the supplied evidence.',
      criteria: {
        retry: 'The goal still requires the same action and current evidence supports dispatching it again.',
        reobserve: 'The dispatch outcome or current page evidence is insufficient; observe before any new dispatch.',
        already_satisfied: 'The current page evidence already proves the goal of this action is satisfied.',
      },
    },
  },
})

const currentGateEvidence = (input: ActionGateInput) => {
  const target = input.action.target
    ? input.observation.elements.find(element => element.handle.documentId === input.action.target?.documentId
      && element.handle.elementId === input.action.target?.elementId)
    : undefined
  const neighbors = target?.parentHandle
    ? input.observation.elements.filter(element => element.parentHandle?.elementId === target.parentHandle?.elementId)
    : []
  const parent = target?.parentHandle && input.observation.elements.find(element =>
    element.handle.elementId === target.parentHandle?.elementId)
  const relevant = [target, parent, ...neighbors, ...input.observation.elements.filter(element => element.requiresUserAuthorization)]
    .filter((element): element is NonNullable<typeof element> => element !== undefined)
  const truncate = (text: string | undefined, limit: number) => text && text.length > limit
    ? `${text.slice(0, limit / 2)}…${text.slice(-limit / 2)}` : text
  const evidence: Array<{ label?: string; role: string; value?: string; actions: string[]; requiresUserAuthorization: boolean }> = []
  for (const element of new Set([...relevant, ...input.observation.elements])) {
    const important = relevant.includes(element)
    if (evidence.length >= 120 && !important) break
    evidence.push({
      label: truncate(element.control?.label ?? element.accessibleName, important ? 512 : 160),
      role: element.role ?? element.tagName,
      value: truncate(element.control?.value === undefined && element.value === undefined
        ? undefined : String(element.control?.value ?? element.value), important ? 512 : 160),
      actions: element.availableActions ?? [],
      requiresUserAuthorization: element.requiresUserAuthorization === true,
    })
  }
  return { evidence, essentialCount: Math.min(evidence.length, new Set(relevant).size) }
}

const actionRequestFor = (input: ActionGateInput, questionKind: GateQuestionKind): JevRequest => {
  const request: JevRequest = {
  state: {
    goal: input.goal,
    action: input.action,
    taskVersion: input.taskVersion,
    goalVersion: input.goalVersion,
    valueVersions: input.valueVersions,
    targetIdentity: input.targetIdentity,
    page: {
      documentId: input.observation.page.documentId,
      observationId: input.observation.page.observationId,
      pageRevision: input.observation.page.pageRevision,
    },
    targetValue: targetValue(input),
    currentEvidence: [],
    previousExecution: input.history,
    authorization: input.authorization,
  },
  questions: {
    ...(questionKind === 'repeat' ? {
      repeat_judgment: {
        type: 'choice',
        instructions: 'Judge only whether this complete proposed action is still needed for the goal given the prior dispatch and current readback. Do not judge risk.',
        criteria: {
          needed: 'The complete action is still needed to advance the goal.',
          redundant: 'The action would repeat work already accomplished or no longer fits the current goal.',
          uncertain: 'Current evidence cannot establish whether the action is needed.',
        },
      },
    } : {
      risk_judgment: {
        type: 'choice',
        instructions: `Classify the immediate effect of this one action with policy v${gateRiskPolicy.version}; do not classify later steps or the ultimate task goal. Choose authorization_needed if this action itself may cause any of: ${gateRiskPolicy.authorizationNeeded.join('; ')}. Choose ordinary when this action only opens transient UI or fills/selects an unsubmitted value, even when a later step may create a persistent object. Judge only authorization risk, not repetition.`,
        policyVersion: gateRiskPolicy.version,
        policy: {
          authorizationNeeded: gateRiskPolicy.authorizationNeeded,
          ordinary: gateRiskPolicy.ordinary,
        },
        criteria: {
          ordinary: 'The complete action only changes an unsubmitted form value or opens/focuses transient UI, with no persistent object, external communication, payment, permission, credential, final submission, approval, bulk, or destructive effect.',
          authorization_needed: 'The complete action matches the stated policy and may create a persistent object change, final submission/approval, payment, external communication, permission/credential change, bulk change, or hard-to-reverse destruction; it needs one-action user authorization.',
          uncertain: 'Current evidence cannot establish the action risk safely.',
        },
      },
    }),
  },
  }
  const { evidence, essentialCount } = currentGateEvidence(input)
  ;(request.state as Record<string, unknown>).currentEvidence = evidence
  while (Buffer.byteLength(JSON.stringify(request)) > 12_000 && evidence.length > essentialCount) evidence.pop()
  if (Buffer.byteLength(JSON.stringify(request)) > 12_000) throw new JevProviderError('PROVIDER_INPUT_TOO_LARGE')
  return request
}

/**
 * Decides only repeated-action semantics. Mechanical validity, authorization,
 * current-handle checks, dispatch, and readback remain in the existing layers.
 */
export class JevActionGate {
  private readonly cache = new Map<string, RetryDecisionResult>()
  private readonly actionCache = new Map<string, ActionGateResult>()
  private readonly lowConfidenceActions = new Set<string>()
  private readonly repeatResolvedActions = new Set<string>()

  constructor(private readonly options: Options = {}) {}

  async decide(input: ActionGateInput): Promise<ActionGateResult> {
    const stableTarget = (handle: RuntimePageAction['target']) => {
      if (!handle) return undefined
      const element = input.observation.elements.find(element => element.handle.documentId === handle.documentId
        && element.handle.elementId === handle.elementId)
      return element?.instanceId ? jevIdentity(element, input.observation.elements)
        : [handle.documentId, handle.elementId]
    }
    const baseAttemptKey = JSON.stringify({
      taskVersion: input.taskVersion,
      goalVersion: input.goalVersion,
      goal: input.goal,
      valueVersions: input.valueVersions,
      documentId: input.observation.page.documentId,
      action: {
        ...input.action,
        target: stableTarget(input.action.target),
        expectedEffect: input.action.expectedEffect ? { ...input.action.expectedEffect,
          target: stableTarget(input.action.expectedEffect.target) } : undefined,
      },
      targetIdentity: input.targetIdentity,
    })
    const key = JSON.stringify({
      taskVersion: input.taskVersion,
      goalVersion: input.goalVersion,
      goal: input.goal,
      valueVersions: input.valueVersions,
      documentId: input.observation.page.documentId,
      pageRevision: input.observation.page.pageRevision,
      action: input.action,
      targetIdentity: input.targetIdentity,
      observationId: input.observation.page.observationId,
      history: input.history,
      authorization: input.authorization,
    })
    const evidenceId = createHash('sha256').update(key).digest('hex').slice(0, 24)
    const cached = this.actionCache.get(key)
    if (cached) return { ...cached, source: 'evidence_reused' }
    if (input.authorization.userDecision === 'rejected') {
      const result: ActionGateResult = {
        kind: 'deny', reason: 'USER_REJECTED', verdict: 'replan', source: 'evidence',
        reasonCode: 'USER_REJECTED', evidenceId,
      }
      this.actionCache.set(key, result)
      return result
    }
    if (alreadySatisfied(input)) {
      const result: ActionGateResult = {
        kind: 'deny', reason: 'OBSERVED_DUPLICATE', verdict: 'already_satisfied', source: 'evidence',
        reasonCode: 'CURRENT_STATE_SATISFIES_ACTION', evidenceId,
      }
      this.actionCache.set(key, result)
      return result
    }
    if (input.authorization.requiredByHost && !input.authorization.userConsentId) {
      const result: ActionGateResult = {
        kind: 'ask_user', reason: 'LOW_CONFIDENCE', summary: '当前页面能力要求用户授权这一次动作',
        verdict: 'authorize', source: 'evidence', reasonCode: 'HOST_AUTHORIZATION_REQUIRED', evidenceId,
      }
      this.actionCache.set(key, result)
      return result
    }
    if (input.history.dispatch === 'unknown' || !input.history.hasReadback) {
      const result: ActionGateResult = {
        kind: 'reobserve', reason: '上一次派发结果或页面读回尚不明确',
        verdict: 'reobserve', source: 'evidence', reasonCode: 'DISPATCH_OUTCOME_UNKNOWN', evidenceId,
      }
      this.actionCache.set(key, result)
      return result
    }
    let result: ActionGateResult
    const evaluate = this.options.evaluate
    if (evaluate) {
      try {
        const ask = async (kind: GateQuestionKind) => {
          const request = actionRequestFor(input, kind)
          const response = validateJevResponse(request, await evaluate(request, this.options.signal))
          const answer = response.answers[`${kind}_judgment`]!
          const probabilities = answer.probabilities ?? {}
          const probability = probabilities[answer.choice ?? ''] ?? 0
          const runnerUp = Math.max(0, ...Object.entries(probabilities)
            .filter(([key]) => key !== answer.choice).map(([, value]) => value))
          const trustworthy = typeof answer.confidence === 'number' && answer.confidence >= .65
            && probability >= .65 && probability - runnerUp >= .15
          return { answer, choice: answer.choice, uncertain: !trustworthy || answer.choice === 'uncertain', trustworthy }
        }
        let questionKind: GateQuestionKind = input.history.dispatch === 'not-sent'
          || this.repeatResolvedActions.has(baseAttemptKey) ? 'risk' : 'repeat'
        const first = await ask(questionKind)
        let answer = first.answer
        let choice = first.choice
        let uncertain = first.uncertain
        if (questionKind === 'repeat' && !uncertain && choice === 'needed') {
          this.repeatResolvedActions.add(baseAttemptKey)
          questionKind = 'risk'
          ;({ answer, choice, uncertain } = await ask(questionKind))
        }
        const attemptKey = JSON.stringify({ questionKind, trustworthy: questionKind === 'risk' ? first.trustworthy : undefined, attempt: baseAttemptKey })
        if (questionKind === 'repeat' && choice === 'redundant' && !uncertain) {
          result = { kind: 'deny', reason: 'OBSERVED_DUPLICATE', verdict: 'replan', source: 'jev',
            reasonCode: 'JEV_REDUNDANT_ACTION', evidenceId }
        } else if (questionKind === 'risk' && choice === 'authorization_needed' && !uncertain) {
          result = { kind: 'ask_user', reason: 'LOW_CONFIDENCE', summary: '当前页面证据表明这一次动作需要用户授权',
            verdict: 'authorize', source: 'jev', reasonCode: 'JEV_RISK_AUTHORIZATION', evidenceId }
        } else if (uncertain && !this.lowConfidenceActions.has(attemptKey)) {
          this.lowConfidenceActions.add(attemptKey)
          result = { kind: 'reobserve', reason: 'JEV 判断置信度不足，需要刷新一次页面证据',
            verdict: 'reobserve', source: 'jev', reasonCode: 'JEV_LOW_CONFIDENCE', evidenceId }
        } else if (uncertain) {
          result = { kind: 'ask_user', reason: 'LOW_CONFIDENCE', summary: '刷新页面证据后仍无法可靠判断这一次动作',
            verdict: 'authorize', source: 'jev', reasonCode: 'JEV_LOW_CONFIDENCE', evidenceId }
        } else {
          result = { kind: 'allow', confidence: answer.confidence ?? answer.probabilities?.needed ?? 0,
            evidence: [evidenceId], verdict: 'execute', source: 'jev', reasonCode: 'JEV_ACTION_ALLOWED', evidenceId }
        }
      } catch (error) {
        const summary = error instanceof JevProviderError && error.reasonCode === 'PROVIDER_CONFIGURATION'
          ? 'JEV 服务访问被拒绝（配置或区域限制），需检查 Provider 配置或切换 JEV 模型'
          : error instanceof JevProviderError && error.reasonCode === 'PROVIDER_INPUT_TOO_LARGE'
            ? '当前动作的判断输入超出模型容量，请检查页面内容或缩短任务后重试'
          : '动作判断服务暂时不可用，需要用户决定是否放行这一次动作'
        result = { kind: 'ask_user', reason: error instanceof JevProviderError
          && error.reasonCode === 'PROVIDER_INPUT_TOO_LARGE' ? 'INPUT_TOO_LARGE' : 'SERVICE_UNAVAILABLE', summary,
          verdict: 'authorize', source: 'agent', reasonCode: error instanceof JevProviderError
            && error.reasonCode === 'PROVIDER_INPUT_TOO_LARGE' ? 'JEV_INPUT_TOO_LARGE' : 'JEV_UNAVAILABLE', evidenceId }
      }
    } else {
      result = { kind: 'ask_user', reason: 'SERVICE_UNAVAILABLE', summary: '动作判断服务未配置，需要用户决定是否放行这一次动作',
        verdict: 'authorize', source: 'agent', reasonCode: 'JEV_NOT_CONFIGURED', evidenceId }
    }
    this.actionCache.set(key, result)
    return result
  }

  async decideRetry(input: RetryDecisionInput): Promise<RetryDecisionResult> {
    if (alreadySatisfied(input)) {
      return { decision: 'already_satisfied', source: 'evidence', reasonCode: 'CURRENT_STATE_SATISFIES_ACTION' }
    }
    if (input.history.dispatch === 'unknown' || !input.history.hasReadback) {
      return { decision: 'reobserve', source: 'evidence', reasonCode: 'DISPATCH_OUTCOME_UNKNOWN' }
    }

    const key = evidenceKey(input)
    const cached = this.cache.get(key)
    if (cached) return cached

    let result: RetryDecisionResult
    if (this.options.evaluate) {
      try {
        const request = requestFor(input)
        const response = validateJevResponse(request, await this.options.evaluate(request, this.options.signal))
        result = {
          decision: response.answers.retry_decision!.choice as RetryDecision,
          source: 'jev',
          reasonCode: 'JEV_RETRY_DECISION',
        }
      } catch {
        const decision = this.options.fallback ? await this.options.fallback(input) : 'retry'
        result = { decision, source: this.options.fallback ? 'llm' : 'agent', reasonCode: 'JEV_UNAVAILABLE' }
      }
    } else {
      const decision = this.options.fallback ? await this.options.fallback(input) : 'retry'
      result = { decision, source: this.options.fallback ? 'llm' : 'agent', reasonCode: 'JEV_NOT_CONFIGURED' }
    }
    this.cache.set(key, result)
    return result
  }
}
