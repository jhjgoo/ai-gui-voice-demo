import type { PageObservation } from '../shared/protocol.js'
import type {
  ContextCheckpoint,
  JournalObservation,
  JournalTransaction,
  JournalTransactionIntegrity,
  JournalUserChange,
  WorkspaceJournal,
} from './workspace-journal.js'
import { projectAgentPageObservation, type AgentPageProjectionMode } from './model-projection.js'

export type ContextBudget = {
  contextWindowTokens: number
  reserveTokens: number
  recentTransactionLimit: number
}

export type ContextProjection = {
  agentState: {
    userRequest: string
    step: { current: number; max: number; remaining: number }
    userModificationHistory?: JournalUserChange[]
  }
  checkpoint?: ContextCheckpoint
  agentHistory: JournalTransaction[]
  historyDigest?: HistoryDigest
  taskBaseline?: JournalObservation
  browserState?: ReturnType<typeof projectAgentPageObservation> | JournalObservation
  estimatedTokens: number
  withinBudget: boolean
}

type HistoryDigestTransaction = {
  sourceTransactionSequences: number[]
  integrity: JournalTransactionIntegrity
  executable: false
  actionTypes: string[]
  actionTargetIds: string[]
  actionTargetNames: string[]
  actionValues: string[]
  resultStatuses: string[]
  resultDispatches: string[]
  resultEffects: string[]
  observationIds: string[]
  documentIds: string[]
  pageRevisions: number[]
  message?: string
  userModification?: JournalTransaction['userModification']
}

export type HistoryDigest = {
  omittedTransactionCount: number
  transactions: HistoryDigestTransaction[]
  completedTransactions: number[][]
  unknownDispatches: number[][]
}

export type ContextProjectionVariant = 'baseline' | 'candidate'

type ProjectContextInput = {
  taskInput: string
  journal: WorkspaceJournal
  budget: ContextBudget
  latestObservation?: PageObservation
  agentScopeIds?: string[]
  agentPageProjectionMode?: AgentPageProjectionMode
  activeRegionProjection?: boolean
  // Standalone callers retain candidate behavior; AgentCore explicitly defaults to baseline.
  projectionVariant?: ContextProjectionVariant
}

const estimateTokens = (value: Omit<ContextProjection, 'estimatedTokens' | 'withinBudget'>): number =>
  Math.ceil(Buffer.byteLength(JSON.stringify(value), 'utf8') / 4)

const digestTransaction = (transaction: JournalTransaction): HistoryDigestTransaction | undefined => {
  const entries = transaction.entries
  const sequences = entries.map(entry => entry.sequence)
  const actions = entries.filter(entry => entry.type === 'action')
  const results = entries.filter(entry => entry.type === 'action.result')
  const observations = entries.filter(entry => entry.type === 'observation')
  const hasUnknownDispatch = results.some(result => result.dispatch === 'unknown')
  const missingObservation = transaction.integrity === 'action-result-without-observation'
  const expectedIntegrity: JournalTransactionIntegrity = missingObservation ? 'action-result-without-observation'
    : hasUnknownDispatch ? 'atomic-unknown-dispatch' : 'complete-action-result-observation'
  const structurallyComplete = actions.length > 0
    && results.length > 0
    && (missingObservation ? observations.length === 0 && entries.at(-1)?.type === 'action.result'
      : observations.length > 0 && entries.at(-1)?.type === 'observation')
    && sequences.every((sequence, index) => Number.isSafeInteger(sequence) && sequence > 0 && (index === 0 || sequence > sequences[index - 1]!))
    && transaction.integrity === expectedIntegrity
  if (!structurallyComplete) return undefined

  const messages = results.flatMap(result => result.message === undefined ? [] : [result.message])
  return {
    sourceTransactionSequences: sequences,
    integrity: expectedIntegrity,
    executable: false,
    actionTypes: actions.map(action => action.actionType),
    actionTargetIds: actions.flatMap(action => action.targetId === undefined ? [] : [action.targetId]),
    actionTargetNames: actions.flatMap(action => action.targetName === undefined ? [] : [action.targetName]),
    actionValues: actions.flatMap(action => action.value === undefined ? [] : [action.value]),
    resultStatuses: results.map(result => result.status),
    resultDispatches: results.flatMap(result => result.dispatch === undefined ? [] : [result.dispatch]),
    resultEffects: results.flatMap(result => result.effect === undefined ? [] : [result.effect]),
    observationIds: observations.map(observation => observation.observationId),
    documentIds: observations.map(observation => observation.documentId),
    pageRevisions: observations.map(observation => observation.pageRevision),
    ...(messages[0] ? { message: messages[0] } : {}),
    ...(transaction.userModification ? { userModification: transaction.userModification } : {}),
  }
}

const isCompletedDigest = (transaction: HistoryDigestTransaction): boolean =>
  transaction.integrity === 'complete-action-result-observation'
  && transaction.resultStatuses.length > 0
  && transaction.resultStatuses.every(status => status === 'succeeded')
  && transaction.resultDispatches.length === transaction.resultStatuses.length
  && transaction.resultDispatches.every(dispatch => dispatch === 'sent')
  && transaction.resultEffects.length === transaction.resultStatuses.length
  && transaction.resultEffects.every(effect => effect === 'satisfied')

const buildHistoryDigest = (
  transactions: JournalTransaction[],
  omittedTransactionCount: number,
): HistoryDigest | undefined => {
  if (omittedTransactionCount === 0 && !transactions.some(transaction =>
    transaction.integrity === 'atomic-unknown-dispatch' || transaction.integrity === 'action-result-without-observation')) return undefined
  try {
    const summarized = transactions.map(digestTransaction)
    if (summarized.some(transaction => transaction === undefined)) return undefined
    const complete = summarized as HistoryDigestTransaction[]
    return {
      omittedTransactionCount,
      transactions: complete.slice(0, omittedTransactionCount),
      completedTransactions: complete.slice(0, omittedTransactionCount).filter(isCompletedDigest).map(transaction => transaction.sourceTransactionSequences),
      unknownDispatches: complete.filter(transaction => transaction.resultDispatches.includes('unknown')).map(transaction => transaction.sourceTransactionSequences),
    }
  } catch {
    return undefined
  }
}

const sanitizeTransaction = (tx: JournalTransaction): JournalTransaction => ({
  ...tx,
  ...(tx.semanticIntent && typeof tx.semanticIntent === 'object'
    ? { semanticIntent: Object.fromEntries(Object.entries(tx.semanticIntent).filter(([key]) => key !== 'targetId')) }
    : {}),
})

export const projectContext = ({
  taskInput,
  journal,
  budget,
  latestObservation: observedPage,
  agentScopeIds,
  agentPageProjectionMode,
  activeRegionProjection = false,
  projectionVariant = 'candidate',
}: ProjectContextInput): ContextProjection => {
  const limit = Math.max(0, budget.recentTransactionLimit)
  const maximumTokens = Math.max(0, budget.contextWindowTokens - budget.reserveTokens)
  const latestObservation = observedPage
    ? projectAgentPageObservation(observedPage, agentScopeIds, agentPageProjectionMode, activeRegionProjection)
    : journal.latestObservation()
  const checkpoint = journal.checkpoint()
  const maxSteps = budget.recentTransactionLimit
  const candidate = projectionVariant === 'candidate'
  const allTransactions = candidate ? journal.recentTransactions(Number.MAX_SAFE_INTEGER) : []
  const userModificationHistory = candidate ? journal.userModifications() : []

  const project = (includeDigest: boolean, includeCandidateFacts: boolean): ContextProjection | undefined => {
    for (let count = limit; count >= 0; count -= 1) {
      const agentHistory = journal.recentTransactions(count).map(tx => {
        if (includeCandidateFacts) return sanitizeTransaction(tx)
        // Keep new journal metadata out of the legacy model input without mutating the journal.
        const { integrity, userModification, ...baselineTransaction } = tx
        return sanitizeTransaction(baselineTransaction)
      })
      const omittedTransactionCount = Math.max(0, allTransactions.length - agentHistory.length)
      const historyDigest = includeDigest ? buildHistoryDigest(allTransactions, omittedTransactionCount) : undefined
      const digestRequired = omittedTransactionCount > 0
        || allTransactions.some(transaction =>
          transaction.integrity === 'atomic-unknown-dispatch' || transaction.integrity === 'action-result-without-observation')
      if (includeDigest && digestRequired && !historyDigest) return undefined
      const agentState = {
        userRequest: taskInput,
        step: {
          current: agentHistory.length + 1,
          max: maxSteps,
          remaining: Math.max(0, maxSteps - agentHistory.length),
        },
        ...(includeCandidateFacts && userModificationHistory.length ? { userModificationHistory } : {}),
      }
      const taskBaseline = journal.baseline()
      const projection = includeCandidateFacts
        ? {
            taskBaseline,
            checkpoint,
            ...(includeDigest && historyDigest ? { historyDigest } : {}),
            agentHistory,
            agentState,
            browserState: latestObservation,
          }
        : {
            agentState,
            checkpoint,
            agentHistory,
            ...(includeDigest && historyDigest ? { historyDigest } : {}),
            taskBaseline,
            browserState: latestObservation,
          }
      const estimatedTokens = estimateTokens(projection)
      if (estimatedTokens <= maximumTokens) return { ...projection, estimatedTokens, withinBudget: true }
      if (count === 0 && !includeDigest) return { ...projection, estimatedTokens, withinBudget: false }
    }
    return undefined
  }

  if (projectionVariant === 'candidate') {
    const digested = project(true, true)
    if (digested) return digested
  }

  const baseline = project(false, false)
  if (baseline) return baseline

  throw new Error('Unreachable context projection state')
}
