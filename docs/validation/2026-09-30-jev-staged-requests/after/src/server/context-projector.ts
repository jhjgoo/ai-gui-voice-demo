import type { PageObservation } from '../shared/protocol.js'
import type { ContextCheckpoint, JournalObservation, JournalTransaction, WorkspaceJournal } from './workspace-journal.js'
import { projectAgentPageObservation } from './model-projection.js'

export type ContextBudget = {
  contextWindowTokens: number
  reserveTokens: number
  recentTransactionLimit: number
}

export type ContextProjection = {
  agentState: {
    userRequest: string
    step: { current: number; max: number; remaining: number }
  }
  checkpoint?: ContextCheckpoint
  agentHistory: JournalTransaction[]
  taskBaseline?: JournalObservation
  browserState?: ReturnType<typeof projectAgentPageObservation> | JournalObservation
  estimatedTokens: number
  withinBudget: boolean
}

type ProjectContextInput = {
  taskInput: string
  journal: WorkspaceJournal
  budget: ContextBudget
  latestObservation?: PageObservation
  agentScopeIds?: string[]
}

const estimateTokens = (value: Omit<ContextProjection, 'estimatedTokens' | 'withinBudget'>): number =>
  Math.ceil(Buffer.byteLength(JSON.stringify(value), 'utf8') / 4)

export const projectContext = ({ taskInput, journal, budget, latestObservation: observedPage, agentScopeIds }: ProjectContextInput): ContextProjection => {
  const limit = Math.max(0, budget.recentTransactionLimit)
  const maximumTokens = Math.max(0, budget.contextWindowTokens - budget.reserveTokens)
  const latestObservation = observedPage ? projectAgentPageObservation(observedPage, agentScopeIds) : journal.latestObservation()
  const checkpoint = journal.checkpoint()
  const maxSteps = budget.recentTransactionLimit

  for (let count = limit; count >= 0; count -= 1) {
    const agentHistory = journal.recentTransactions(count).map((tx) => ({
      ...tx,
      ...(tx.semanticIntent && typeof tx.semanticIntent === 'object'
        ? { semanticIntent: Object.fromEntries(Object.entries(tx.semanticIntent).filter(([key]) => key !== 'targetId')) }
        : {}),
    }))
    const projection = {
      agentState: {
        userRequest: taskInput,
        step: {
          current: agentHistory.length + 1,
          max: maxSteps,
          remaining: Math.max(0, maxSteps - agentHistory.length),
        },
      },
      checkpoint,
      agentHistory,
      taskBaseline: journal.baseline(),
      browserState: latestObservation,
    }
    const estimatedTokens = estimateTokens(projection)
    if (estimatedTokens <= maximumTokens || count === 0) {
      return { ...projection, estimatedTokens, withinBudget: estimatedTokens <= maximumTokens }
    }
  }

  throw new Error('Unreachable context projection state')
}
