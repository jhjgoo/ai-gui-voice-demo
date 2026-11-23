import type { BaseMessage } from '@langchain/core/messages'

export type ContextBoundToolCall = {
  id: string
  name: string
  args: unknown
}

export type ContextBoundDecision = {
  tool_calls?: ContextBoundToolCall[]
}

type ContextBoundModel = {
  invoke: (input: BaseMessage[]) => Promise<ContextBoundDecision>
}

type ContextBoundModelPolicyOptions = {
  project: () => BaseMessage[]
  model: ContextBoundModel
  compact?: () => Promise<void>
  isContextLengthError?: (error: unknown) => boolean
}

type ContextBoundAgentLoopOptions = {
  maxTurns: number
  decide: () => Promise<ContextBoundDecision>
  execute: (call: ContextBoundToolCall) => Promise<void>
}

export class ContextExhaustedError extends Error {
  readonly code = 'CONTEXT_EXHAUSTED'

  constructor() {
    super('Model context is exhausted after one compaction retry')
  }
}

export const createContextBoundModelPolicy = ({
  project,
  model,
  compact,
  isContextLengthError = () => false,
}: ContextBoundModelPolicyOptions): (() => Promise<ContextBoundDecision>) => {
  let compacted = false
  return async () => {
    const input = project()
    try {
      return await model.invoke(input)
    } catch (error) {
      if (!isContextLengthError(error)) throw error
      if (compacted || !compact) throw new ContextExhaustedError()
      compacted = true
      await compact()
      const retryInput = project()
      try {
        return await model.invoke(retryInput)
      } catch (retryError) {
        if (isContextLengthError(retryError)) throw new ContextExhaustedError()
        throw retryError
      }
    }
  }
}

export const runContextBoundAgentLoop = async ({
  maxTurns,
  decide,
  execute,
}: ContextBoundAgentLoopOptions): Promise<void> => {
  for (let turn = 0; turn < maxTurns; turn += 1) {
    const calls = (await decide()).tool_calls ?? []
    if (calls.length === 0) return
    for (const call of calls) await execute(call)
  }
  throw new Error('Agent exceeded the maximum number of model turns')
}
