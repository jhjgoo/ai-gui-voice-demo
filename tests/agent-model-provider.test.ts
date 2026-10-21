import { afterEach, expect, it, vi } from 'vitest'
import { agentModelProvider } from '../src/server/agent.js'

afterEach(() => {
  vi.unstubAllEnvs()
})

it('routes GLM-5.3-FlashX to Zhipu with thinking enabled and low reasoning effort', () => {
  vi.stubEnv('ZHIPU_API_KEY', 'zhipu-test-key')
  vi.stubEnv('ZHIPU_BASE_URL', 'https://zhipu.example/v4/')
  expect(agentModelProvider('glm-5.3-flashx', false)).toEqual({
    apiKey: 'zhipu-test-key',
    configuration: { baseURL: 'https://zhipu.example/v4' },
    model: 'glm-5.3-flashx',
    modelKwargs: { thinking: { type: 'enabled' }, reasoning_effort: 'low' },
  })
})

it('keeps DeepSeek on the existing OpenAI-compatible configuration', () => {
  vi.stubEnv('OPENAI_API_KEY', 'openai-test-key')
  vi.stubEnv('OPENAI_BASE_URL', 'https://deepseek.example/v1')
  expect(agentModelProvider('deepseek-v4-flash', false)).toEqual({
    apiKey: 'openai-test-key',
    configuration: { baseURL: 'https://deepseek.example/v1' },
    model: 'deepseek-v4-flash',
    modelKwargs: { thinking: { type: 'disabled' } },
  })
})

it('routes MiMo UltraSpeed to its dedicated provider and thinking choice', () => {
  vi.stubEnv('MIMO_API_KEY', 'mimo-test-key')
  vi.stubEnv('MIMO_BASE_URL', 'https://mimo.example/v1/')
  expect(agentModelProvider('mimo-v2.6-pro-ultraspeed', true)).toEqual({
    apiKey: 'mimo-test-key',
    configuration: { baseURL: 'https://mimo.example/v1' },
    model: 'mimo-v2.6-pro-ultraspeed',
    modelKwargs: { thinking: { type: 'enabled' } },
  })
  expect(agentModelProvider('mimo-v2.6-pro-ultraspeed', false).modelKwargs).toEqual({
    thinking: { type: 'disabled' },
  })
})

it('routes Qwen3.8-Flash to Bailian and maps thinking to enable_thinking', () => {
  vi.stubEnv('DASHSCOPE_API_KEY', 'dashscope-test-key')
  vi.stubEnv('DASHSCOPE_BASE_URL', 'https://dashscope.example/compatible-mode/v1/')
  expect(agentModelProvider('qwen3.8-flash', true)).toEqual({
    apiKey: 'dashscope-test-key',
    configuration: { baseURL: 'https://dashscope.example/compatible-mode/v1' },
    model: 'qwen3.8-flash',
    modelKwargs: { enable_thinking: true },
  })
  expect(agentModelProvider('qwen3.8-flash', false).modelKwargs).toEqual({
    enable_thinking: false,
  })
})

it('fails clearly when the selected provider key is missing', () => {
  vi.stubEnv('ZHIPU_API_KEY', '')
  expect(() => agentModelProvider('glm-5.3-flashx', true)).toThrow('需要设置 ZHIPU_API_KEY')
  vi.stubEnv('MIMO_API_KEY', '')
  expect(() => agentModelProvider('mimo-v2.6-pro-ultraspeed', true)).toThrow('需要设置 MIMO_API_KEY')
  vi.stubEnv('DASHSCOPE_API_KEY', '')
  expect(() => agentModelProvider('qwen3.8-flash', true)).toThrow('需要设置 DASHSCOPE_API_KEY')
})
