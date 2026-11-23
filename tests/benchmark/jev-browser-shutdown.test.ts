import { expect, it } from 'vitest'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

it('awaits pending telemetry before a timed-out browser benchmark exits', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'jev-shutdown-'))
  const timers = new Set<ReturnType<typeof setTimeout>>()
  let providerRequests = 0
  let telemetryRequests = 0
  let acknowledged = 0
  const server = createServer((request, response) => {
    if (!request.url?.includes('/otel/')) {
      providerRequests++ // Deliberately hang PLAN; the benchmark must abort it at its own deadline.
      request.resume()
      return
    }
    telemetryRequests++
    request.resume()
    request.on('end', () => {
      const timer = setTimeout(() => {
        timers.delete(timer)
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end('{}', () => { acknowledged++ })
      }, 800)
      timers.add(timer)
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as { port: number }
  const base = `http://127.0.0.1:${address.port}`
  try {
    const exit = await new Promise<{ code: number | string | null; acknowledged: number; stderr: string }>(resolve => {
      execFile(process.execPath, ['--import', 'tsx', 'scripts/benchmark-jev-browser.ts',
        '--live', '--langfuse', '--suite', 'autonomy', '--arm', 'plan-jev', '--case', 'two-object-create',
        '--timeout-ms', '1000', '--out', join(directory, 'report.json')], {
        cwd: process.cwd(), timeout: 20_000,
        env: { ...process.env, OPENAI_API_KEY: 'test-only', OPENAI_BASE_URL: `${base}/v1`,
          TYPESAFE_API_KEY: 'test-only', JEV_BASE_URL: base,
          LANGFUSE_BASE_URL: base, LANGFUSE_PUBLIC_KEY: 'test-only', LANGFUSE_SECRET_KEY: 'test-only',
          LANGFUSE_INGESTION_TIMEOUT_MS: '3000' },
      }, (error, _stdout, stderr) => resolve({ code: error?.code ?? 0, acknowledged, stderr }))
    })
    expect(exit.code, exit.stderr).toBe(2)
    const report = JSON.parse(await readFile(join(directory, 'report.json'), 'utf8'))
    expect(report.runs[0].timedOut).toBe(true)
    expect(providerRequests).toBeGreaterThan(0)
    expect(telemetryRequests).toBeGreaterThan(0)
    expect(exit.acknowledged).toBe(telemetryRequests)
  } finally {
    for (const timer of timers) clearTimeout(timer)
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
