import { spawn, spawnSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const projectPorts = (process.env.MAYCUR_DEV_PORTS ?? '5173,8000').split(',').map(Number)
if (projectPorts.some((port) => !Number.isInteger(port) || port <= 0 || port > 65_535)) {
  throw new Error('MAYCUR_DEV_PORTS must contain comma-separated TCP port numbers')
}
const runStatePath = resolve(projectRoot, '.maycur-dev-pids.json')
const children = new Set()
let stopping = false
let exitCode = 0

const listenerPids = (port) => {
  if (process.platform === 'win32') return []
  const result = spawnSync('lsof', ['-nP', `-tiTCP:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' })
  return result.stdout.split(/\s+/).map(Number).filter((pid) => Number.isInteger(pid) && pid > 0)
}

const processCwd = (pid) => {
  const result = spawnSync('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], { encoding: 'utf8' })
  return result.stdout.split('\n').find((line) => line.startsWith('n'))?.slice(1)
}

const stopProcessGroup = (pid, signal) => {
  if (process.platform === 'win32') {
    process.kill(pid, signal)
    return
  }
  try {
    process.kill(-pid, signal)
  } catch {
    process.kill(pid, signal)
  }
}

const writeRunState = () => writeFileSync(runStatePath, JSON.stringify([...children].flatMap(({ pid }) => pid ? [pid] : [])))
const clearRunState = () => rmSync(runStatePath, { force: true })

const isProcessAlive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return !(error instanceof Error && 'code' in error && error.code === 'ESRCH')
  }
}

export const waitForProcessExit = async (pid, { isAlive = isProcessAlive, sleep = (ms) => new Promise((resolveWait) => setTimeout(resolveWait, ms)), intervalMs = 100, timeoutMs = 2_000 } = {}) => {
  const deadline = Date.now() + timeoutMs
  while (isAlive(pid)) {
    if (Date.now() >= deadline) throw new Error(`Process ${pid} did not exit`)
    await sleep(intervalMs)
  }
}

const recoverPreviousChildren = async () => {
  let pids = []
  try { pids = JSON.parse(readFileSync(runStatePath, 'utf8')) } catch { return }
  for (const pid of pids) {
    if (!Number.isInteger(pid) || pid <= 0 || processCwd(pid) !== projectRoot) continue
    try {
      stopProcessGroup(pid, 'SIGTERM')
      try { await waitForProcessExit(pid) } catch {
        stopProcessGroup(pid, 'SIGKILL')
        await waitForProcessExit(pid)
      }
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ESRCH') throw error
    }
  }
  clearRunState()
}

const waitForPortRelease = async (port) => {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (listenerPids(port).length === 0) return
    await new Promise((resolveWait) => setTimeout(resolveWait, 100))
  }
  throw new Error(`Port ${port} did not release after stopping this project's previous process`)
}

export const waitForFileUpdate = async (file, previousMtimeMs = 0, { intervalMs = 100, timeoutMs = 30_000 } = {}) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      if ((await stat(file)).mtimeMs > previousMtimeMs) return
    } catch {}
    await new Promise((resolveWait) => setTimeout(resolveWait, intervalMs))
  }
  throw new Error(`Timed out waiting for ${file}`)
}

export const recoverProjectPorts = async () => {
  for (const port of projectPorts) {
    for (const pid of listenerPids(port)) {
      const cwd = processCwd(pid)
      if (cwd !== projectRoot) throw new Error(`Port ${port} is in use by PID ${pid} outside ${projectRoot}`)
      try {
        process.kill(pid, 'SIGTERM')
      } catch (error) {
        if (!(error instanceof Error) || !('code' in error) || error.code !== 'ESRCH') throw error
      }
    }
    await waitForPortRelease(port)
  }
}

const stopChild = (child, signal) => {
  if (!child.pid) return
  try { stopProcessGroup(child.pid, signal) } catch { child.kill(signal) }
}

const stop = (code = 0) => {
  if (stopping) return
  stopping = true
  exitCode = code
  process.exitCode = code
  for (const child of children) stopChild(child, 'SIGTERM')
  setTimeout(() => {
    for (const child of children) stopChild(child, 'SIGKILL')
  }, 5_000).unref()
}

const start = (script) => {
  const child = spawn(npm, ['run', script], { stdio: 'inherit', detached: true })
  children.add(child)
  writeRunState()
  child.once('error', (error) => {
    console.error(`Failed to start ${script}: ${error.message}`)
    if (!stopping) stop(1)
  })
  child.once('exit', (code) => {
    children.delete(child)
    writeRunState()
    if (!stopping) stop(code ?? 1)
    if (stopping && children.size === 0) {
      clearRunState()
      process.exit(exitCode)
    }
  })
  return child
}

process.once('SIGINT', () => stop())
process.once('SIGTERM', () => stop())
process.once('SIGHUP', () => stop())

const hasNpmScript = (name) => {
  try {
    const pkg = JSON.parse(readFileSync(resolve(projectRoot, 'package.json'), 'utf8'))
    return Boolean(pkg?.scripts && typeof pkg.scripts[name] === 'string')
  } catch {
    return false
  }
}

const main = async () => {
  await recoverPreviousChildren()
  await recoverProjectPorts()
  if (stopping) return
  const iifeOutput = resolve(projectRoot, 'dist/ai-page-runtime.iife.js')
  const iifeMtimeMs = await stat(iifeOutput).then((file) => file.mtimeMs).catch(() => 0)
  start('dev:server:demo')
  start('dev:iife')
  if (hasNpmScript('dev:adapter:maycur')) start('dev:adapter:maycur')
  await waitForFileUpdate(iifeOutput, iifeMtimeMs)
  if (stopping) return
  start('dev:web')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    stop(1)
  })
}
