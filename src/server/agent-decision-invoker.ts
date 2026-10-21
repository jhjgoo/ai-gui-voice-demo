import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages'
import { ChatOpenAI } from '@langchain/openai'
import { tool } from 'langchain'
import { ZodError } from 'zod'
import {
  agentDecisionWireSchema,
  decodeAgentDecision,
  type AgentDecision,
} from '../shared/agent-decision.js'

export type DecisionFailureStage =
  | 'missing_tool_call'
  | 'invalid_json'
  | 'wire_schema'
  | 'domain_schema'
  | 'invalid_target'

export type DecisionAttempt = {
  decision?: AgentDecision
  failure?: {
    stage: DecisionFailureStage
    message: string
    issuePaths: string[]
    rawArguments?: string
  }
  raw: unknown
}

type DecisionFailure = NonNullable<DecisionAttempt['failure']>

type BoundDecisionModel = {
  invoke: (messages: BaseMessage[], options?: unknown) => Promise<unknown>
}

const decisionTool = tool(async (input) => input, {
  name: 'agent_decision',
  description: 'Return exactly one bounded Agent decision for the supplied browser state. Every schema property is required; use the documented inactive value when a field is unused.',
  schema: agentDecisionWireSchema,
})

const valueRecord = (value: unknown): Record<string, any> | undefined =>
  value && typeof value === 'object' ? value as Record<string, any> : undefined

const rawResponse = (response: unknown): Record<string, any> | undefined => {
  const record = valueRecord(response)
  return valueRecord(record?.raw) ?? record
}

const rawArgumentsFor = (response: unknown): string | undefined => {
  const raw = rawResponse(response)
  const providerCall = Array.isArray(raw?.additional_kwargs?.tool_calls)
    ? raw.additional_kwargs.tool_calls.find((call: any) => call?.function?.name === 'agent_decision')
    : undefined
  if (typeof providerCall?.function?.arguments === 'string') return providerCall.function.arguments

  const invalidCall = Array.isArray(raw?.invalid_tool_calls)
    ? raw.invalid_tool_calls.find((call: any) => call?.name === 'agent_decision')
    : undefined
  if (typeof invalidCall?.args === 'string') return invalidCall.args

  const toolCall = Array.isArray(raw?.tool_calls)
    ? raw.tool_calls.find((call: any) => call?.name === 'agent_decision')
    : undefined
  if (typeof toolCall?.args === 'string') return toolCall.args
  if (toolCall?.args !== undefined) return JSON.stringify(toolCall.args)
  return undefined
}

const issuesFor = (error: unknown): string[] => error instanceof ZodError
  ? error.issues.map((issue) => issue.path.join('.')).filter(Boolean)
  : []

const messageFor = (error: unknown): string => error instanceof Error ? error.message : String(error)

const failureAttempt = (
  raw: unknown,
  stage: DecisionFailureStage,
  error: unknown,
  rawArguments?: string,
): DecisionAttempt => ({
  raw,
  failure: { stage, message: messageFor(error), issuePaths: issuesFor(error), ...(rawArguments === undefined ? {} : { rawArguments }) },
})

const missingToolText = (failure: DecisionFailure, raw: unknown): string | undefined => {
  const content = valueRecord(raw)?.content
  return failure.stage === 'missing_tool_call' && typeof content === 'string' && content.trim() ? content : undefined
}

const MAX_REPAIR_FEEDBACK_BYTES = 12 * 1024
const MAX_REPAIR_ERROR_BYTES = 2 * 1024
const MAX_REPAIR_RAW_ARGUMENT_BYTES = 8 * 1024
const MAX_REPAIR_ISSUES = 20
const MAX_REPAIR_ISSUE_BYTES = 160

const utf8Prefix = (value: string, maxBytes: number): string => {
  let bytes = 0
  let result = ''
  for (const character of value) {
    const characterBytes = Buffer.byteLength(character, 'utf8')
    if (bytes + characterBytes > maxBytes) break
    result += character
    bytes += characterBytes
  }
  return result
}

export class AgentDecisionInvoker {
  private readonly model: BoundDecisionModel
  private readonly invokeOptions?: unknown
  private readonly namedToolModel: BoundDecisionModel
  private readonly repairModel: BoundDecisionModel
  private lastRaw: unknown

  constructor(model: BaseChatModel, invokeOptions?: unknown,
    // DeepSeek rejects a forced named tool while thinking is on; the caller decides per provider capability.
    toolChoice: string = 'agent_decision') {
    const bindTools = model.bindTools as unknown as (
      tools: unknown[], options: { tool_choice: string },
    ) => BoundDecisionModel
    this.namedToolModel = bindTools.call(model, [decisionTool], { tool_choice: toolChoice })
    this.model = toolChoice === 'agent_decision'
      ? this.namedToolModel
      : bindTools.call(model, [decisionTool], { tool_choice: 'auto' })
    this.repairModel = toolChoice === 'agent_decision' && model instanceof ChatOpenAI
      ? bindTools.call(model, [decisionTool], { tool_choice: 'auto' })
      : this.model
    this.invokeOptions = invokeOptions
  }

  async invoke(messages: BaseMessage[]): Promise<DecisionAttempt> {
    return this.parse(this.model.invoke(messages, this.invokeOptions))
  }

  private async parse(invoke: Promise<unknown>): Promise<DecisionAttempt> {
    const raw = await invoke
    this.lastRaw = raw
    const rawArguments = rawArgumentsFor(raw)
    if (rawArguments === undefined) return failureAttempt(raw, 'missing_tool_call', new Error('agent_decision tool call is missing'))

    let wire: unknown
    try {
      wire = JSON.parse(rawArguments)
    } catch (error) {
      return failureAttempt(raw, 'invalid_json', error, rawArguments)
    }

    const parsedWire = agentDecisionWireSchema.safeParse(wire)
    if (!parsedWire.success) return failureAttempt(raw, 'wire_schema', parsedWire.error, rawArguments)

    try {
      return { raw, decision: decodeAgentDecision(parsedWire.data) }
    } catch (error) {
      return failureAttempt(raw, 'domain_schema', error, rawArguments)
    }
  }

  repair(messages: BaseMessage[], failure: NonNullable<DecisionAttempt['failure']>): Promise<DecisionAttempt> {
    if (failure.stage !== 'missing_tool_call') return this.invoke(this.repairInput(messages, failure))
    // MiMo turns a second consecutive named-tool request into ordinary JSON text.
    const content = missingToolText(failure, this.lastRaw)
    const repairInput = this.repairInput(messages, failure)
    const fallback = content === undefined ? [] : [new AIMessage(content)]
    return this.parse(this.repairModel.invoke([...messages, ...fallback, ...repairInput.slice(messages.length)], this.invokeOptions))
  }

  repairInput(messages: BaseMessage[], failure: NonNullable<DecisionAttempt['failure']>): BaseMessage[] {
    const issuePaths = failure.issuePaths
      .slice(0, MAX_REPAIR_ISSUES)
      .map((path) => utf8Prefix(path, MAX_REPAIR_ISSUE_BYTES))
    const omittedIssues = failure.issuePaths.length - issuePaths.length
    const feedback = utf8Prefix([
      'The previous agent_decision was invalid. Regenerate one agent_decision for the exact same browserState and user task.',
      `failureStage: ${failure.stage}`,
      `error: ${utf8Prefix(failure.message, MAX_REPAIR_ERROR_BYTES)}`,
      `issuePaths (showing ${issuePaths.length} of ${failure.issuePaths.length}; omitted ${omittedIssues}): ${JSON.stringify(issuePaths)}`,
      `rawArguments: ${failure.rawArguments === undefined ? '(none)' : utf8Prefix(failure.rawArguments, MAX_REPAIR_RAW_ARGUMENT_BYTES)}`,
      'Do not add page facts. Return only the bound agent_decision tool. Do not add or rename schema properties.'
    ].join('\n'), MAX_REPAIR_FEEDBACK_BYTES)
    return [...messages, new HumanMessage(feedback)]
  }
}
