import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AssistantMessage } from '@mariozechner/pi-ai'
import { extractPiTokenUsage, resolvePiModelConfig } from '../src/server/pi-model-provider.js'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('resolvePiModelConfig', () => {
  it('resolves DeepSeek models with openai-completions and thinking payload', () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-ds')
    vi.stubEnv('OPENAI_BASE_URL', 'https://api.deepseek.com/v1/')
    const config = resolvePiModelConfig('deepseek-v4-flash', false)
    expect(config.model).toMatchObject({
      id: 'deepseek-v4-flash',
      api: 'openai-completions',
      baseUrl: 'https://api.deepseek.com/v1',
    })
    expect(config.apiKey).toBe('sk-ds')
    expect(config.thinkingLevel).toBe('off')
    expect(config.onPayload({ model: 'deepseek-v4-flash' })).toEqual({
      model: 'deepseek-v4-flash',
      thinking: { type: 'disabled' },
    })
  })

  it('resolves GLM-5.3-FlashX with forced enabled thinking and low reasoning_effort', () => {
    vi.stubEnv('ZHIPU_API_KEY', 'sk-glm')
    const config = resolvePiModelConfig('glm-5.3-flashx', false)
    expect(config.model.baseUrl).toBe('https://open.bigmodel.cn/api/paas/v4')
    expect(config.thinkingLevel).toBe('low')
    expect(config.onPayload({ model: 'glm-5.3-flashx' })).toEqual({
      model: 'glm-5.3-flashx',
      thinking: { type: 'enabled' },
      reasoning_effort: 'low',
    })
  })

  it('resolves Qwen3.8-Flash and MiMo with their respective keys and thinking switches', () => {
    vi.stubEnv('DASHSCOPE_API_KEY', 'sk-qwen')
    vi.stubEnv('MIMO_API_KEY', 'sk-mimo')
    const qwen = resolvePiModelConfig('qwen3.8-flash', true)
    expect(qwen.onPayload({})).toEqual({ enable_thinking: true })
    const mimo = resolvePiModelConfig('mimo-v2.6-pro-ultraspeed', false)
    expect(mimo.onPayload({})).toEqual({ thinking: { type: 'disabled' } })
  })

  it('throws on unsupported models or missing API keys', () => {
    vi.stubEnv('OPENAI_API_KEY', '')
    expect(() => resolvePiModelConfig('deepseek-v4-pro', false)).toThrow('OPENAI_API_KEY')
    expect(() => resolvePiModelConfig('unknown-model', false)).toThrow('不支持的 Agent 模型')
  })
})

describe('extractPiTokenUsage', () => {
  it('maps pi-ai usage including cacheRead into total inputTokens and cachedInputTokens', () => {
    const message = {
      role: 'assistant',
      content: [],
      api: 'openai-completions',
      provider: 'deepseek',
      model: 'deepseek-v4-flash',
      stopReason: 'toolUse',
      timestamp: Date.now(),
      usage: {
        input: 4_000,
        cacheRead: 16_000,
        cacheWrite: 0,
        output: 80,
        totalTokens: 20_080,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      },
    } as AssistantMessage
    expect(extractPiTokenUsage(message)).toEqual({
      inputTokens: 20_000,
      cachedInputTokens: 16_000,
      outputTokens: 80,
      totalTokens: 20_080,
    })
  })
})
