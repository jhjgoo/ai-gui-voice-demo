import { readFileSync } from 'node:fs'
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
// @ts-expect-error The executable launcher is tested directly and has no declaration file.
import { waitForFileUpdate, waitForProcessExit } from '../scripts/dev.mjs'

const root = process.cwd()
const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')))

const allocatePort = () => new Promise<number>((resolvePort, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const address = server.address()
    if (!address || typeof address === 'string') return reject(new Error('Could not allocate a TCP port'))
    server.close(error => error ? reject(error) : resolvePort(address.port))
  })
})

const waitForFile = async (file: string, message: string) => {
  await new Promise<void>((resolveReady, reject) => {
    let settled = false
    const finish = (result: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      clearInterval(interval)
      result()
    }
    const interval = setInterval(() => {
      void access(file).then(() => finish(resolveReady), () => {})
    }, 25)
    const timeout = setTimeout(() => finish(() => reject(new Error(message))), 5_000)
  })
}

const processIsAlive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return !(error instanceof Error && 'code' in error && error.code === 'ESRCH')
  }
}

const launcherLifecycle = async () => {
  const directory = await mkdtemp(resolve(root, '.maycur-dev-launcher-runtime-'))
  const scriptsDirectory = resolve(directory, 'scripts')
  let child: ReturnType<typeof spawn> | undefined
  let exited: Promise<number | null> | undefined
  try {
    await mkdir(scriptsDirectory, { recursive: true })
    await writeFile(resolve(scriptsDirectory, 'dev.mjs'), readFileSync(resolve(root, 'scripts/dev.mjs'), 'utf8'))
    await writeFile(resolve(directory, 'package.json'), JSON.stringify({
    scripts: {
      'dev:server:demo': 'node server.mjs',
      'dev:iife': 'node iife.mjs',
      'dev:web': 'node web.mjs',
    },
    }))
    await writeFile(resolve(directory, 'server.mjs'), "import { writeFileSync } from 'node:fs'\nwriteFileSync('server.pid', String(process.pid))\nprocess.on('SIGTERM', () => { writeFileSync('server.stopped', ''); process.exit(0) })\nsetInterval(() => {}, 1_000)\n")
    await writeFile(resolve(directory, 'iife.mjs'), "import { mkdirSync, writeFileSync } from 'node:fs'\nmkdirSync('dist', { recursive: true })\nwriteFileSync('dist/ai-page-runtime.iife.js', 'new')\nwriteFileSync('iife.pid', String(process.pid))\nprocess.on('SIGTERM', () => { writeFileSync('iife.stopped', ''); process.exit(0) })\nsetInterval(() => {}, 1_000)\n")
    await writeFile(resolve(directory, 'web.mjs'), "import { readFileSync, writeFileSync } from 'node:fs'\nconst bundle = readFileSync('dist/ai-page-runtime.iife.js', 'utf8')\nif (bundle !== 'new') throw new Error(`Web observed stale IIFE bundle: ${bundle}`)\nwriteFileSync('web.observed', bundle)\nwriteFileSync('web.pid', String(process.pid))\nprocess.on('SIGTERM', () => { writeFileSync('web.stopped', ''); process.exit(0) })\nsetInterval(() => {}, 1_000)\n")
    await mkdir(resolve(directory, 'dist'), { recursive: true })
    await writeFile(resolve(directory, 'dist/ai-page-runtime.iife.js'), 'old')
    await new Promise(resolveWait => setTimeout(resolveWait, 25))

    const ports = await Promise.all([allocatePort(), allocatePort()])
    child = spawn(process.execPath, [resolve(scriptsDirectory, 'dev.mjs')], {
      cwd: directory,
      env: { ...environment, MAYCUR_DEV_PORTS: ports.join(',') },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    const { stdout, stderr } = child
    if (!stdout || !stderr) throw new Error('Launcher test requires piped output streams')
    stdout.setEncoding('utf8')
    stderr.setEncoding('utf8')
    stdout.on('data', chunk => { output += chunk })
    stderr.on('data', chunk => { output += chunk })
    exited = new Promise<number | null>(resolveExit => child!.once('exit', resolveExit))

    await waitForFile(resolve(directory, 'web.observed'), `Launcher did not expose a fresh IIFE bundle: ${output}`)
    expect(await readFile(resolve(directory, 'web.observed'), 'utf8')).toBe('new')
    const childPids: unknown = JSON.parse(await readFile(resolve(directory, '.maycur-dev-pids.json'), 'utf8'))
    if (!Array.isArray(childPids)) throw new Error('Launcher PID state must be an array')
    expect(childPids).toHaveLength(3)

    child.kill('SIGTERM')
    expect(await exited).toBe(0)
    await Promise.all(['server.stopped', 'iife.stopped', 'web.stopped'].map(file => waitForFile(resolve(directory, file), `Child did not stop: ${file}`)))
    expect(processIsAlive(Number(await readFile(resolve(directory, 'server.pid'), 'utf8')))).toBe(false)
    expect(processIsAlive(Number(await readFile(resolve(directory, 'iife.pid'), 'utf8')))).toBe(false)
    expect(processIsAlive(Number(await readFile(resolve(directory, 'web.pid'), 'utf8')))).toBe(false)
    await expect(access(resolve(directory, '.maycur-dev-pids.json'))).rejects.toThrow()
  } finally {
    if (child && child.exitCode === null) child.kill('SIGTERM')
    if (exited) await exited
    await rm(directory, { recursive: true, force: true })
  }
}

describe('development launcher', () => {
  test('starts web only after the fresh IIFE is visible and stops every child on SIGTERM', launcherLifecycle, 10_000)

  test('waits for a fresh IIFE output before the web service is exposed', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'maycur-dev-launcher-'))
    const output = resolve(directory, 'ai-page-runtime.iife.js')
    await writeFile(output, 'old bundle')
    const before = (await stat(output)).mtimeMs

    const waiting = waitForFileUpdate(output, before, { intervalMs: 5, timeoutMs: 200 })
    await new Promise((resolveWait) => setTimeout(resolveWait, 20))
    await writeFile(output, 'new bundle')

    await expect(waiting).resolves.toBeUndefined()
    await rm(directory, { recursive: true, force: true })
  })

  test('waits until a recovered watcher process has exited', async () => {
    let alive = true

    await expect(waitForProcessExit(123, {
      intervalMs: 1,
      timeoutMs: 100,
      isAlive: () => alive,
      sleep: async () => { alive = false },
    })).resolves.toBeUndefined()
  })
})
