import type { BaseMessage } from '@langchain/core/messages'

export type ContextBoundToolCall = {
  id: string
  name: string
  args: unknown
}

type ContextBoundModel = {
  invoke(input: BaseMessage[]): Promise<{ tool_calls?: ContextBoundToolCall[] }>
}

type ContextBoundAgentLoopOptions = {
  maxTurns: number
  project: () => BaseMessage[]
  model: ContextBoundModel
  execute: (call: ContextBoundToolCall) => Promise<void>
  compact?: () => Promise<void>
  isContextLengthError?: (error: unknown) => boolean
}

export class ContextExhaustedError extends Error {
  readonly code = 'CONTEXT_EXHAUSTED'

  constructor() {
    super('Model context is exhausted after one compaction retry')
  }
}

export const runContextBoundAgentLoop = async ({
  maxTurns,
  project,
  model,
  execute,
  compact,
  isContextLengthError = () => false,
}: ContextBoundAgentLoopOptions): Promise<void> => {
  let compacted = false
  for (let turn = 0; turn < maxTurns; turn += 1) {
    let response: { tool_calls?: ContextBoundToolCall[] }
    try {
      response = await model.invoke(project())
    } catch (error) {
      if (!isContextLengthError(error)) throw error
      if (compacted || !compact) throw new ContextExhaustedError()
      compacted = true
      await compact()
      try {
        response = await model.invoke(project())
      } catch (retryError) {
        if (isContextLengthError(retryError)) throw new ContextExhaustedError()
        throw retryError
      }
    }
    const calls = response.tool_calls ?? []
    if (calls.length === 0) return
    // Execute a model-provided batch in order, then re-plan from one fresh
    // observation on the next model turn.
    for (const call of calls) await execute(call)
  }
  throw new Error('Agent exceeded the maximum number of model turns')
}
