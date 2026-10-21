import { z } from 'zod'
import type { JournalTransaction, ContextCheckpoint } from './workspace-journal.js'

const contextSummarySchema = z.object({
  goal: z.string(),
  confirmedState: z.string(),
  completedActions: z.array(z.string()),
  blockedOrFailedActions: z.array(z.string()),
  pendingWork: z.array(z.string()),
  nextStep: z.string(),
}).strict()

export type ContextSummary = z.infer<typeof contextSummarySchema>

export type CompactionInput = {
  currentCheckpoint?: ContextCheckpoint
  transactions: JournalTransaction[]
}

export class ContextCompactionError extends Error {
  readonly code = 'CONTEXT_COMPACTION_FAILED'
}

export const compactContext = async ({
  currentCheckpoint,
  transactions,
  summarize,
}: CompactionInput & { summarize: (input: CompactionInput) => Promise<unknown> }): Promise<ContextCheckpoint> => {
  const result = contextSummarySchema.safeParse(await summarize({ currentCheckpoint, transactions }))
  if (!result.success) throw new ContextCompactionError('Context compaction returned an invalid checkpoint')
  return { revision: (currentCheckpoint?.revision ?? 0) + 1, ...result.data }
}
