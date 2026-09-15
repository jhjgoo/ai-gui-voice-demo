import { defineConfig } from '@playwright/test'
import { createServer } from 'node:net'

export const deterministicBootstrapToken = 'demo-bootstrap-token-for-e2e-tests'

const availablePort = async (): Promise<number> => new Promise((resolve, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const address = server.address()
    if (!address || typeof address === 'string') {
      server.close()
      reject(new Error('Could not allocate a TCP port for Playwright'))
      return
    }
    server.close((error) => error ? reject(error) : resolve(address.port))
  })
})

export const agentCoreEnv = (realModelRun: boolean): Record<string, string> => realModelRun
  ? { NODE_ENV: 'production' }
  : {
      NODE_ENV: 'test',
      MAYCUR_RUNTIME_BOOTSTRAP_TOKEN: deterministicBootstrapToken,
      DEMO_RUNTIME_AUTH: 'disabled',
    }

export const reuseAgentCoreServer = (_realModelRun: boolean, _ci: boolean) => false

export const e2eTestSelection = (realModelRun: boolean, p0ModelStubRun: boolean) => realModelRun
  ? {
      testMatch: [
        '**/real-llm-expense-flow.spec.ts',
        '**/p0-dom-benchmark.spec.ts',
      ],
    }
  : p0ModelStubRun ? {
      testMatch: '**/*.spec.ts',
      testIgnore: '**/real-llm-expense-flow.spec.ts',
    } : {
      testMatch: '**/*.spec.ts',
      testIgnore: [
        '**/real-llm-expense-flow.spec.ts',
        '**/p0-dom-benchmark.spec.ts',
      ],
    }

export const validateRealModelConfig = (
  environment: Record<string, string | undefined>,
) => {
  if (!environment.OPENAI_API_KEY) throw new Error('RUN_REAL_LLM=1 需要 OPENAI_API_KEY')
  if (!environment.OPENAI_BASE_URL) throw new Error('RUN_REAL_LLM=1 需要 OPENAI_BASE_URL')
}

const realModelRun = process.env.RUN_REAL_LLM === '1'
const p0ModelStubRun = process.env.P0_MODEL_STUB === '1'
const externalRealRun = realModelRun && process.env.REAL_LLM_EXTERNAL === '1'

if (realModelRun) validateRealModelConfig(process.env)

const webPort = Number(process.env.PLAYWRIGHT_WEB_PORT) || await availablePort()
const agentCorePort = Number(process.env.PLAYWRIGHT_AGENT_CORE_PORT) || await availablePort()
export const webOrigin = externalRealRun ? (process.env.REAL_LLM_WEB_ORIGIN ?? 'http://127.0.0.1:5173') : `http://127.0.0.1:${webPort}`
export const agentCoreUrl = externalRealRun ? (process.env.REAL_LLM_AGENT_CORE_URL ?? 'http://127.0.0.1:8000') : `http://127.0.0.1:${agentCorePort}`
process.env.PLAYWRIGHT_WEB_PORT = String(webPort)
process.env.PLAYWRIGHT_AGENT_CORE_PORT = String(agentCorePort)
process.env.PLAYWRIGHT_WEB_ORIGIN = webOrigin
process.env.PLAYWRIGHT_AGENT_CORE_URL = agentCoreUrl

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  ...e2eTestSelection(realModelRun, p0ModelStubRun),
  use: { baseURL: webOrigin },
  projects: [{ name: 'chrome', use: { channel: 'chrome' } }],
  webServer: externalRealRun ? undefined : [
    {
      command: `npm run dev:web -- --port ${webPort}`,
      url: webOrigin,
      env: { VITE_AGENT_CORE_URL: agentCoreUrl },
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev:server',
      url: `${agentCoreUrl}/health`,
      env: {
        ...agentCoreEnv(realModelRun),
        MAYCUR_AGENT_CORE_PORT: String(agentCorePort),
        MAYCUR_ALLOWED_ORIGIN: webOrigin,
      },
      reuseExistingServer: reuseAgentCoreServer(realModelRun, Boolean(process.env.CI)),
    },
  ],
})
