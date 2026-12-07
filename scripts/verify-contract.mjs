import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, createWriteStream } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
export const qualitySteps = [
  ['typecheck', npm, ['run', 'typecheck']],
  ['docs', npm, ['run', 'docs:check']],
  ['specs', npm, ['run', 'spec:check']],
  ['unit', npm, ['test']],
  ['build', npm, ['run', 'build']],
  ['e2e', npm, ['run', 'test:e2e']],
  ['p0', npm, ['run', 'benchmark:p0']],
]
export const deterministicOverrides = Object.freeze({
  RUN_REAL_LLM: '0', REAL_LLM_EXTERNAL: '0', P0_MODEL_STUB: '0', JEV_LOCAL_LIVE: '0',
  ROUTING_REAL_MODEL: '0', AGENT_CONTEXT_PROJECTION_VARIANT: 'baseline',
  AGENT_ACTIVE_REGION_PROJECTION: 'disabled',
  JEV_LOCAL_MODEL: 'bocha-jev-v1', MODEL_LOG_FILE: '', SERVER_LOG_FILE: '',
  OPENSPEC_TELEMETRY: '0', DO_NOT_TRACK: '1', PLAYWRIGHT_CHANNEL: 'chrome',
  VERIFY_BUILD_OUTPUT: '0',
})
export const deterministicEnvironment = (environment) => ({
  ...environment,
  ...deterministicOverrides,
  OPENAI_API_KEY: '', OPENAI_BASE_URL: '', OPENAI_MODEL: '',
  GLM_API_KEY: '', ZHIPU_API_KEY: '', MIMO_API_KEY: '', DASHSCOPE_API_KEY: '',
  BOCHA_JEV_API_KEY: '', TYPESAFE_API_KEY: '',
  LANGFUSE_PUBLIC_KEY: '', LANGFUSE_SECRET_KEY: '',
  PLAYWRIGHT_WEB_PORT: '', PLAYWRIGHT_AGENT_CORE_PORT: '',
  REAL_LLM_WEB_ORIGIN: '', REAL_LLM_AGENT_CORE_URL: '',
})

export function sourceHashes(cwd = root) {
  const files = execFileSync('git', ['ls-files', '-coz', '--exclude-standard', '--',
    'src', 'tests', 'scripts', 'fixtures', 'public', '.github', '.test-privateer',
    '*.config.*', 'tsconfig*.json', 'package.json', 'package-lock.json', '*.html',
    'AGENTS.md', 'LESSONS.md', 'README.md', 'CONTEXT.md', 'testing/TCO.md',
    'openspec'], { cwd, encoding: 'utf8' }).split('\0').filter(file => file && !file.includes('/__pycache__/'))
  const hashes = {}
  for (const file of [...new Set(files)].sort()) {
    try { hashes[file] = createHash('sha256').update(readFileSync(resolve(cwd, file))).digest('hex') }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  return hashes
}

export function changedSources(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(file => before[file] !== after[file])
}

const ownedPids = pid => {
  const processes = execFileSync('ps', ['-eo', 'pid=,ppid='], { encoding: 'utf8' })
    .trim().split(/\n+/).map(line => line.trim().split(/\s+/).map(Number))
  const children = new Map()
  for (const [pid, parent] of processes) {
    children.set(parent, [...children.get(parent) ?? [], pid])
  }
  const owned = [pid]
  const pending = [pid]
  const seen = new Set(pending)
  while (pending.length) {
    for (const descendantPid of children.get(pending.shift()) ?? []) {
      if (seen.has(descendantPid)) continue
      seen.add(descendantPid)
      pending.push(descendantPid)
      owned.push(descendantPid)
    }
  }
  return owned
}

const signalOwned = (pids, signal) => {
  for (const pid of pids) {
    try { process.kill(pid, signal) }
    catch (error) {
      if (error.code !== 'ESRCH') throw error
    }
  }
}

export async function runQualitySteps(steps, environment, record, cwd = root) {
  for (const [name, command, args] of steps) {
    const result = { name, command: [command, ...args], startedAt: new Date().toISOString() }
    const log = record.openLog(name)
    const child = spawn(command, args, {
      cwd,
      env: environment,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    })
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', data => { log.write(data); process.stdout.write(data) })
    }
    let cancelledSignal
    let escalation
    let owned
    const stop = signal => {
      if (cancelledSignal) return
      cancelledSignal = signal
      try {
        if (process.platform === 'win32') child.kill(signal)
        else {
          owned = ownedPids(child.pid)
          try { process.kill(-child.pid, signal) }
          catch (error) {
            if (error.code !== 'ESRCH') throw error
          }
          signalOwned(owned.slice(1), signal)
        }
      } catch (error) {
        if (error.code !== 'ESRCH') child.kill(signal)
      }
      escalation = new Promise(resolveEscalation => {
        setTimeout(() => {
          try {
            if (process.platform === 'win32') child.kill('SIGKILL')
            else {
              try { process.kill(-child.pid, 'SIGKILL') }
              catch (error) {
                if (error.code !== 'ESRCH') child.kill('SIGKILL')
              }
              signalOwned(owned.slice(1), 'SIGKILL')
            }
          } catch {}
          resolveEscalation()
        }, 1000)
      })
    }
    const interrupt = () => stop('SIGINT')
    const terminate = () => stop('SIGTERM')
    process.on('SIGINT', interrupt)
    process.on('SIGTERM', terminate)
    const status = await new Promise(resolveStatus => {
      child.once('error', error => { log.write(`${error.message}\n`); resolveStatus(1) })
      child.once('close', code => resolveStatus(code ?? 1))
    })
    await new Promise(resolveLog => log.end(resolveLog))
    await escalation
    process.removeListener('SIGINT', interrupt)
    process.removeListener('SIGTERM', terminate)
    if (cancelledSignal) result.cancelledSignal = cancelledSignal
    result.exitCode = cancelledSignal ? 1 : status
    result.finishedAt = new Date().toISOString()
    record.add(result)
    if (result.exitCode !== 0) return result.exitCode
  }
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = resolve(root, '.logs/quality', new Date().toISOString().replaceAll(':', '-'))
  mkdirSync(directory, { recursive: true })
  const hashes = sourceHashes()
  const manifest = {
    startedAt: new Date().toISOString(),
    head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    node: process.version, hashes, steps: [],
    environmentOverrides: deterministicOverrides,
    plannedSteps: qualitySteps.map(([name]) => name),
  }
  const save = () => writeFileSync(resolve(directory, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  writeFileSync(resolve(directory, 'workspace-before.txt'), execFileSync('git', ['status', '--short'], { cwd: root }))
  save()
  console.log(`Quality evidence: ${directory}`)
  const status = await runQualitySteps(qualitySteps, deterministicEnvironment(process.env), {
    openLog: name => createWriteStream(resolve(directory, `${name}.log`)),
    add: result => { manifest.steps.push(result); save() },
  })
  manifest.finishedAt = new Date().toISOString()
  manifest.exitCode = status
  manifest.notRun = qualitySteps.slice(manifest.steps.length).map(([name]) => name)
  manifest.changedDuringRun = changedSources(hashes, sourceHashes())
  if (manifest.changedDuringRun.length) manifest.exitCode = 1
  save()
  process.exitCode = manifest.exitCode
}
