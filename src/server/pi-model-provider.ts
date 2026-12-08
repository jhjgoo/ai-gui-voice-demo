import type { AssistantMessage, Model, OpenAICompletionsCompat } from '@mariozechner/pi-ai'
import type { ThinkingLevel } from '@mariozechner/pi-agent-core'
import { agentModelSchema } from '../shared/protocol.js'

export type PiModelConfig = {
  model: Model<'openai-completions'>
  apiKey: string
  thinkingLevel: ThinkingLevel
  onPayload: (payload: unknown) => unknown
}

const baseCompat = (extra?: Partial<OpenAICompletionsCompat>): OpenAICompletionsCompat => ({
  supportsStrictMode: false,
  supportsDeveloperRole: false,
  supportsStore: false,
  maxTokensField: 'max_tokens',
  ...extra,
})

const mergePayload = (payload: unknown, extra: Record<string, unknown>): unknown => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload
  return { ...(payload as Record<string, unknown>), ...extra }
}

const buildModel = (
  id: string,
  provider: string,
  baseUrl: string,
  reasoning: boolean,
  compat?: Partial<OpenAICompletionsCompat>,
): Model<'openai-completions'> => ({
  id,
  name: id,
  api: 'openai-completions',
  provider,
  baseUrl: baseUrl.replace(/\/+$/, ''),
  reasoning,
  input: ['text'],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 128_000,
  maxTokens: 4_096,
  compat: baseCompat(compat),
})

/**
 * Resolves a whitelisted Agent model to a `@mariozechner/pi-ai` openai-completions
 * Model plus vendor-specific thinking payload overrides.
 */
export const resolvePiModelConfig = (modelId: string, thinking: boolean): PiModelConfig => {
  if (modelId === 'glm-5.3-flashx') {
    const apiKey = process.env.ZHIPU_API_KEY
    if (!apiKey) throw new Error('需要设置 ZHIPU_API_KEY')
    const baseUrl = process.env.ZHIPU_BASE_URL ?? 'https://open.bigmodel.cn/api/paas/v4'
    return {
      model: buildModel(modelId, 'zai', baseUrl, true, { thinkingFormat: 'zai' }),
      apiKey,
      thinkingLevel: 'low',
      // GLM-5.3 系列无法关闭思考（disabled 报 code 1210），reasoning_effort=low 是唯一可用的降开销手段。
      onPayload: (payload) => mergePayload(payload, { thinking: { type: 'enabled' }, reasoning_effort: 'low' }),
    }
  }
  if (modelId === 'mimo-v2.6-pro-ultraspeed') {
    const apiKey = process.env.MIMO_API_KEY
    if (!apiKey) throw new Error('需要设置 MIMO_API_KEY')
    const baseUrl = process.env.MIMO_BASE_URL ?? 'https://api.xiaomimimo.com/v1'
    return {
      model: buildModel(modelId, 'xiaomi', baseUrl, thinking),
      apiKey,
      thinkingLevel: thinking ? 'low' : 'off',
      onPayload: (payload) => mergePayload(payload, { thinking: { type: thinking ? 'enabled' : 'disabled' } }),
    }
  }
  if (modelId === 'qwen3.8-flash') {
    const apiKey = process.env.DASHSCOPE_API_KEY
    if (!apiKey) throw new Error('需要设置 DASHSCOPE_API_KEY')
    const baseUrl = process.env.DASHSCOPE_BASE_URL ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1'
    return {
      model: buildModel(modelId, 'qwen', baseUrl, thinking, { thinkingFormat: 'qwen' }),
      apiKey,
      thinkingLevel: thinking ? 'low' : 'off',
      onPayload: (payload) => mergePayload(payload, { enable_thinking: thinking }),
    }
  }
  if (!agentModelSchema.safeParse(modelId).success) throw new Error('不支持的 Agent 模型')
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) throw new Error('需要设置 OPENAI_API_KEY')
  const baseUrl = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1'
  return {
    model: buildModel(modelId, 'deepseek', baseUrl, thinking, { thinkingFormat: 'deepseek' }),
    apiKey,
    thinkingLevel: thinking ? 'low' : 'off',
    onPayload: (payload) => mergePayload(payload, { thinking: { type: thinking ? 'enabled' : 'disabled' } }),
  }
}

export const extractPiTokenUsage = (message: AssistantMessage): {
  inputTokens?: number
  cachedInputTokens?: number
  outputTokens?: number
  totalTokens?: number
} => {
  const usage = message.usage
  if (!usage) return {}
  // pi-ai reports uncached input in usage.input and cached read in usage.cacheRead;
  // sum them for total inputTokens while preserving cachedInputTokens for Langfuse input_cache_read.
  const hasAny = usage.input > 0 || usage.cacheRead > 0 || usage.output > 0 || usage.totalTokens > 0
  if (!hasAny) return {}
  const inputTokens = usage.input + usage.cacheRead
  const totalTokens = usage.totalTokens > 0 ? usage.totalTokens : inputTokens + usage.output
  return {
    inputTokens,
    ...(usage.cacheRead > 0 ? { cachedInputTokens: usage.cacheRead } : {}),
    outputTokens: usage.output,
    totalTokens,
  }
}
