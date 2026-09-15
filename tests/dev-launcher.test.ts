import { readFileSync } from 'node:fs'
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
// @ts-expect-error The executable launcher is tested directly and has no declaration file.
import { waitForFileUpdate, waitForProcessExit } from '../scripts/dev.mjs'

const root = process.cwd()
const packageJson = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
const launcher = readFileSync(resolve(root, 'scripts/dev.mjs'), 'utf8')
const gitignore = readFileSync(resolve(root, '.gitignore'), 'utf8')

describe('development launcher', () => {
  test('watches the Runtime IIFE alongside the web and demo server', () => {
    expect(packageJson.scripts['dev:iife']).toContain('vite build --mode iife --watch')
    expect(launcher).toContain("start('dev:iife')")
  })

  test('owns child process groups so a later restart does not retain old services', () => {
    expect(launcher).toContain('detached: true')
    expect(launcher).toContain('recoverProjectPorts')
    expect(launcher).toContain('recoverPreviousChildren')
    expect(launcher).toContain('writeRunState')
    expect(gitignore).toContain('.maycur-dev-pids.json')
  })

  test('stops already-started services when the initial IIFE build fails', () => {
    expect(launcher).toContain('void main().catch((error) => {')
    expect(launcher).toContain('stop(1)')
    expect(launcher).toContain('process.exitCode = code')
  })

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
