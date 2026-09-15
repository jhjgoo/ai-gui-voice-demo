import { afterEach, expect, it, vi } from 'vitest'
import {
  agentCoreEnv,
  e2eTestSelection,
  reuseAgentCoreServer,
  validateRealModelConfig,
} from '../playwright.config.js'
import { readFileSync } from 'node:fs'

afterEach(() => vi.unstubAllEnvs())

it('keeps Runtime auth opt-in for the normal server script', () => {
  const scripts = (JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts
  expect(scripts['dev:server']).not.toContain('DEMO_RUNTIME_AUTH=disabled')
  expect(scripts['dev:server:demo']).toContain('DEMO_RUNTIME_AUTH=disabled')
})

it('starts a real-model Playwright server without an environment-selected mode', () => {
  const environment = agentCoreEnv(true)
  expect(environment).toEqual({ NODE_ENV: 'production' })
  expect(environment).not.toHaveProperty('DEMO_RUNTIME_AUTH')
})

it('starts deterministic Playwright tests without an environment-selected mode', () => {
  expect(agentCoreEnv(false)).toEqual({
    NODE_ENV: 'test',
    MAYCUR_RUNTIME_BOOTSTRAP_TOKEN: 'demo-bootstrap-token-for-e2e-tests',
    DEMO_RUNTIME_AUTH: 'disabled',
  })
})

it('never reuses an AgentCore server for a real-model run', () => {
  expect(reuseAgentCoreServer(true, false)).toBe(false)
})

it('never reuses an AgentCore server for a deterministic run', () => {
  expect(reuseAgentCoreServer(false, false)).toBe(false)
})

it('selects only the real-model expense flow when explicitly enabled', () => {
  expect(e2eTestSelection(true, false)).toEqual({
    testMatch: [
      '**/real-llm-expense-flow.spec.ts',
      '**/p0-dom-benchmark.spec.ts',
    ],
  })
})

it('excludes the real-model expense flow from deterministic E2E runs', () => {
  expect(e2eTestSelection(false, false)).toEqual({
    testMatch: '**/*.spec.ts',
    testIgnore: [
      '**/real-llm-expense-flow.spec.ts',
      '**/p0-dom-benchmark.spec.ts',
    ],
  })
})

it('collects the P0 spec when the deterministic benchmark stub is enabled', () => {
  expect(e2eTestSelection(false, true)).toEqual({
    testMatch: '**/*.spec.ts',
    testIgnore: '**/real-llm-expense-flow.spec.ts',
  })
})

it('requires an API key and explicit endpoint for a real-model run', () => {
  expect(() => validateRealModelConfig({})).toThrow('OPENAI_API_KEY')
  expect(() => validateRealModelConfig({ OPENAI_API_KEY: 'test-key' })).toThrow('OPENAI_BASE_URL')
  expect(() => validateRealModelConfig({
    OPENAI_API_KEY: 'test-key',
    OPENAI_BASE_URL: 'http://127.0.0.1:1234',
  })).not.toThrow()
})

it('applies the no-reuse rule to the AgentCore web server', async () => {
  vi.stubEnv('RUN_REAL_LLM', '1')
  vi.stubEnv('CI', '')
  vi.stubEnv('OPENAI_API_KEY', 'test-key')
  vi.stubEnv('OPENAI_BASE_URL', 'http://127.0.0.1:1234')
  vi.resetModules()
  const { default: config } = await import('../playwright.config.js')
  const servers = config.webServer as Array<{ reuseExistingServer?: boolean }>

  expect(config.testMatch).toEqual([
    '**/real-llm-expense-flow.spec.ts',
    '**/p0-dom-benchmark.spec.ts',
  ])
  expect(servers[1]?.reuseExistingServer).toBe(false)
})

it('serializes E2E cases that share the Runtime server', async () => {
  vi.resetModules()
  const { default: config } = await import('../playwright.config.js')
  expect(config.workers).toBe(1)
})
