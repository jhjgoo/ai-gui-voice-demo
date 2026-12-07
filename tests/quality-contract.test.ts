import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { Writable } from 'node:stream'
import { execFileSync, spawn } from 'node:child_process'
import { afterEach, expect, it } from 'vitest'
import { checkDocs } from '../scripts/check-docs.mjs'
import { changedSources, deterministicEnvironment, deterministicOverrides, qualitySteps, runQualitySteps, sourceHashes, type QualityResult } from '../scripts/verify-contract.mjs'

const temporaryRoots: string[] = []
afterEach(() => temporaryRoots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const runQualityWrapper = async (firstChildSource: string) => {
  const wrapper = `
import { runQualitySteps } from '../scripts/verify-contract.mjs'
import { Writable } from 'node:stream'
const steps = [
  ['first', process.execPath, ['-e', ${JSON.stringify(firstChildSource)}]],
  ['later', process.execPath, ['-e', 'console.log("LATER_EXECUTED")']],
]
const records = []
const status = await runQualitySteps(steps, process.env, {
  openLog: () => new Writable({ write(chunk, encoding, done) { done() } }),
  add: result => records.push(result),
})
console.log(JSON.stringify({ records, status }))
process.exitCode = status
`
  const child = spawn(process.execPath, ['--input-type=module', '-e', wrapper], {
    cwd: import.meta.dirname,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', chunk => { output += chunk })
  child.stderr.on('data', chunk => { output += chunk })
  return { child, getOutput: () => output }
}

it('detects an unlisted active change and broken links in current entries', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'quality-docs-'))
  temporaryRoots.push(root)
  mkdirSync(resolve(root, 'openspec/changes/fix-one'), { recursive: true })
  mkdirSync(resolve(root, 'testing'), { recursive: true })
  mkdirSync(resolve(root, '.test-privateer'), { recursive: true })
  for (const file of ['README.md', 'CONTEXT.md', 'AGENTS.md', 'LESSONS.md', 'testing/TCO.md',
    '.test-privateer/project.md', 'openspec/README.md', 'openspec/project-context.md', 'openspec/roadmap.md']) {
    writeFileSync(resolve(root, file), '')
  }
  writeFileSync(resolve(root, 'README.md'), '[missing](missing.md)\n`openspec/changes/retired/tasks.md`')
  expect(checkDocs(root).errors).toEqual(expect.arrayContaining([
    'openspec/README.md: missing active change fix-one',
    'README.md: broken link missing.md',
    'README.md: missing change path openspec/changes/retired/tasks.md',
  ]))
  writeFileSync(resolve(root, 'README.md'), '[current](openspec/README.md)')
  writeFileSync(resolve(root, 'openspec/README.md'), '[fix](changes/fix-one/proposal.md)')
  writeFileSync(resolve(root, 'openspec/changes/fix-one/proposal.md'), '# Fix')
  expect(checkDocs(root).errors).toEqual([])
  writeFileSync(resolve(root, '.test-privateer/project.md'), '- 依据版本或来源快照：Git commit `0000000000000000000000000000000000000000`')
  expect(checkDocs(root).errors).toContain('.test-privateer/project.md: unavailable source commit 0000000000000000000000000000000000000000')
})

it('runs real child processes and stops at the first failed gate while retaining its output', async () => {
  const records: QualityResult[] = []
  let output = ''
  const status = await runQualitySteps([
    ['pass', process.execPath, ['-e', 'process.stdout.write("first")']],
    ['fail', process.execPath, ['-e', 'process.stderr.write("failure");process.exit(7)']],
    ['must-not-run', process.execPath, ['-e', 'process.exit(0)']],
  ], process.env, {
    openLog: () => new Writable({ write(chunk, _encoding, done) { output += chunk.toString(); done() } }),
    add: result => records.push(result),
  })
  expect(status).toBe(7)
  expect(records.map(result => [result.name, result.exitCode])).toEqual([['pass', 0], ['fail', 7]])
  expect(output).toContain('failure')
})

it('clears live opt-ins and credentials, and includes a separate P0 gate', () => {
  const environment = deterministicEnvironment({ RUN_REAL_LLM: '1', OPENAI_API_KEY: 'private',
    LANGFUSE_SECRET_KEY: 'private', PLAYWRIGHT_WEB_PORT: '5173', JEV_LOCAL_LIVE: '1',
    OPENSPEC_TELEMETRY: '1', PLAYWRIGHT_CHANNEL: 'inherited-channel', VERIFY_BUILD_OUTPUT: '1',
    ZHIPU_API_KEY: 'private', BOCHA_JEV_API_KEY: 'private', TYPESAFE_API_KEY: 'private' })
  expect(environment.RUN_REAL_LLM).toBe('0')
  expect(environment.OPENAI_API_KEY).toBe('')
  expect(environment.LANGFUSE_SECRET_KEY).toBe('')
  expect(environment.PLAYWRIGHT_WEB_PORT).toBe('')
  expect(environment.JEV_LOCAL_LIVE).toBe('0')
  expect(environment.OPENSPEC_TELEMETRY).toBe('0')
  expect(environment.DO_NOT_TRACK).toBe('1')
  expect([environment.ZHIPU_API_KEY, environment.BOCHA_JEV_API_KEY, environment.TYPESAFE_API_KEY]).toEqual(['', '', ''])
  expect(deterministicOverrides).toEqual({
    RUN_REAL_LLM: '0', REAL_LLM_EXTERNAL: '0', P0_MODEL_STUB: '0', JEV_LOCAL_LIVE: '0',
    ROUTING_REAL_MODEL: '0', AGENT_CONTEXT_PROJECTION_VARIANT: 'baseline',
    AGENT_ACTIVE_REGION_PROJECTION: 'disabled',
    JEV_LOCAL_MODEL: 'bocha-jev-v1', MODEL_LOG_FILE: '', SERVER_LOG_FILE: '',
    OPENSPEC_TELEMETRY: '0', DO_NOT_TRACK: '1', PLAYWRIGHT_CHANNEL: 'chrome',
    VERIFY_BUILD_OUTPUT: '0',
  })
  expect(environment).toMatchObject(deterministicOverrides)
  expect(qualitySteps.map(([name]) => name)).toEqual(['typecheck', 'docs', 'specs', 'unit', 'build', 'e2e', 'p0'])
})

it.each(['environment', 'dotenv'])('pins routing, projection, model and log sinks from %s', source => {
  const root = mkdtempSync(resolve(tmpdir(), 'quality-env-'))
  temporaryRoots.push(root)
  const inherited = {
    ROUTING_REAL_MODEL: '1',
    AGENT_CONTEXT_PROJECTION_VARIANT: 'candidate',
    AGENT_ACTIVE_REGION_PROJECTION: 'enabled',
    JEV_LOCAL_MODEL: 'invalid-model',
    MODEL_LOG_FILE: resolve(root, 'daily-model.jsonl'),
    SERVER_LOG_FILE: resolve(root, 'daily-server.log'),
  }
  const expected = {
    ROUTING_REAL_MODEL: '0',
    AGENT_CONTEXT_PROJECTION_VARIANT: 'baseline',
    AGENT_ACTIVE_REGION_PROJECTION: 'disabled',
    JEV_LOCAL_MODEL: 'bocha-jev-v1',
    MODEL_LOG_FILE: '',
    SERVER_LOG_FILE: '',
  }
  const envPath = resolve(root, '.env')
  writeFileSync(envPath, Object.entries(inherited).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join('\n'))
  const output = execFileSync(process.execPath, [
    `--env-file=${envPath}`, '-e',
    `console.log(JSON.stringify(Object.fromEntries(${JSON.stringify(Object.keys(expected))}.map(key => [key, process.env[key]]))))`,
  ], { env: deterministicEnvironment(source === 'environment' ? inherited : {}), encoding: 'utf8' })
  expect(JSON.parse(output)).toEqual(expected)
})

it('detects added, changed and removed source or fixture files in a dirty checkout', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'quality-source-'))
  temporaryRoots.push(root)
  execFileSync('git', ['init', '-q', root])
  mkdirSync(resolve(root, 'src'))
  mkdirSync(resolve(root, 'fixtures'))
  writeFileSync(resolve(root, 'src/main.ts'), 'before')
  writeFileSync(resolve(root, 'fixtures/form.html'), '<input>')
  const before = sourceHashes(root)
  writeFileSync(resolve(root, 'src/main.ts'), 'after')
  writeFileSync(resolve(root, 'src/new.ts'), 'new')
  rmSync(resolve(root, 'fixtures/form.html'))
  expect(changedSources(before, sourceHashes(root)).sort()).toEqual(['fixtures/form.html', 'src/main.ts', 'src/new.ts'])
})

it('treats cancellation as failure even when the cancelled child exits zero', async () => {
  const { child, getOutput } = await runQualityWrapper(`
process.on('SIGTERM', () => process.exit(0))
console.log('READY')
setInterval(() => {}, 1000)
`)
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`quality runner did not become ready: ${getOutput()}`)), 5000)
      const onReady = () => {
        if (/^READY$/m.test(getOutput())) {
          clearTimeout(timer)
          child.stdout.removeListener('data', onReady)
          child.kill('SIGTERM')
          resolve()
        }
      }
      child.stdout.on('data', onReady)
    })
    const exit = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill('SIGKILL')
        reject(new Error(`quality runner did not exit after cancellation: ${getOutput()}`))
      }, 5000)
      child.once('close', (code, signal) => {
        clearTimeout(timer)
        resolve({ code, signal })
      })
    })
    const output = getOutput()
    expect(exit).toEqual({ code: 1, signal: null })
    expect(output).not.toContain('LATER_EXECUTED')
    expect(output).toContain('"cancelledSignal":"SIGTERM"')
  } finally {
    child.kill('SIGKILL')
  }
}, 15000)

it('terminates an inherited grandchild when the quality runner is cancelled', async () => {
  const { child, getOutput } = await runQualityWrapper(`
const { spawn } = require('node:child_process')
const grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: ['ignore', 1, 2] })
console.log('GRANDCHILD', grandchild.pid)
console.log('READY')
setInterval(() => {}, 1000)
`)
  let grandchildPid: number | undefined
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`quality runner did not report grandchild: ${getOutput()}`)), 5000)
      const onReady = () => {
        grandchildPid = Number(getOutput().match(/^GRANDCHILD (\d+)$/m)?.[1] ?? 0) || grandchildPid
        if (/^READY$/m.test(getOutput())) {
          clearTimeout(timer)
          child.stdout.removeListener('data', onReady)
          child.kill('SIGTERM')
          resolve()
        }
      }
      child.stdout.on('data', onReady)
    })
    expect(grandchildPid).toBeGreaterThan(0)
    process.kill(grandchildPid!, 0)
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill('SIGKILL')
        reject(new Error(`quality runner did not exit after cancellation: ${getOutput()}`))
      }, 5000)
      child.once('close', () => {
        clearTimeout(timer)
        resolve()
      })
    })
    expect(() => process.kill(grandchildPid!, 0)).toThrow()
  } finally {
    child.kill('SIGKILL')
    if (grandchildPid) {
      try { process.kill(grandchildPid, 'SIGKILL') } catch {}
    }
  }
}, 15000)

it.runIf(process.platform === 'linux' || process.platform === 'darwin')('awaits escalation for an ignoring grandchild after its parent closes', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'quality-cancel-'))
  temporaryRoots.push(root)
  const readyPath = resolve(root, 'grandchild-ready')
  const grandchildSource = `
process.on('SIGTERM', () => {})
require('node:fs').writeFileSync(${JSON.stringify(readyPath)}, 'ready')
setInterval(() => {}, 1000)
`
  const { child, getOutput } = await runQualityWrapper(`
const { spawn } = require('node:child_process')
const { existsSync } = require('node:fs')
process.on('SIGTERM', () => process.exit(0))
const grandchild = spawn(process.execPath, ['-e', ${JSON.stringify(grandchildSource)}], { stdio: 'ignore' })
console.log('GRANDCHILD', grandchild.pid)
const readiness = setInterval(() => {
  if (existsSync(${JSON.stringify(readyPath)})) {
    clearInterval(readiness)
    console.log('READY')
  }
}, 10)
setInterval(() => {}, 1000)
`)
  let grandchildPid: number | undefined
  let cancelled = false
  const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
    child.once('close', (code, signal) => resolve({ code, signal }))
  })
  const deadline = setTimeout(() => child.kill('SIGKILL'), 5000)
  child.stdout.on('data', () => {
    const match = getOutput().match(/^GRANDCHILD (\d+)$/m)
    if (match) grandchildPid = Number(match[1])
    if (!cancelled && /^READY$/m.test(getOutput())) {
      cancelled = true
      child.kill('SIGTERM')
    }
  })
  try {
    expect(await closed).toEqual({ code: 1, signal: null })
    expect(getOutput()).not.toContain('LATER_EXECUTED')
    expect(getOutput()).toContain('"cancelledSignal":"SIGTERM"')
    if (!grandchildPid) throw new Error(`No grandchild PID: ${getOutput()}`)
    const descendant = grandchildPid
    await expect.poll(() => {
      try { process.kill(descendant, 0); return true }
      catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ESRCH') return false
        throw error
      }
    }, { timeout: 1000 }).toBe(false)
  } finally {
    clearTimeout(deadline)
    child.kill('SIGKILL')
    if (grandchildPid) {
      try { process.kill(grandchildPid, 'SIGKILL') } catch {}
    }
  }
}, 10000)

it.runIf(process.platform === 'linux' || process.platform === 'darwin')('terminates a detached grandchild when the quality runner is cancelled', async () => {
  const { child, getOutput } = await runQualityWrapper(`
const { spawn } = require('node:child_process')
const grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
  detached: true,
  stdio: 'ignore',
})
console.log('GRANDCHILD', grandchild.pid)
grandchild.unref()
setTimeout(() => console.log('READY'), 100)
setInterval(() => {}, 1000)
`)
  let grandchildPid: number | undefined
  let cancelled = false
  const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
    child.once('close', (code, signal) => resolve({ code, signal }))
  })
  const deadline = setTimeout(() => child.kill('SIGKILL'), 5000)
  const onOutput = () => {
    const match = getOutput().match(/^GRANDCHILD (\d+)$/m)
    if (match) grandchildPid = Number(match[1])
    if (!cancelled && /^READY$/m.test(getOutput())) {
      cancelled = true
      child.stdout.removeListener('data', onOutput)
      child.kill('SIGTERM')
    }
  }
  child.stdout.on('data', onOutput)
  try {
    expect(await closed).toEqual({ code: 1, signal: null })
    expect(getOutput()).not.toContain('LATER_EXECUTED')
    expect(getOutput()).toContain('"cancelledSignal":"SIGTERM"')
    if (!grandchildPid) throw new Error(`No grandchild PID: ${getOutput()}`)
    const descendant = grandchildPid
    await expect.poll(() => {
      try { process.kill(descendant, 0); return true }
      catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ESRCH') return false
        throw error
      }
    }, { timeout: 1500 }).toBe(false)
  } finally {
    clearTimeout(deadline)
    child.kill('SIGKILL')
    if (grandchildPid) {
      try { process.kill(grandchildPid, 'SIGKILL') } catch {}
    }
  }
}, 10000)
