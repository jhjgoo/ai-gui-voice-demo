import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

it('rejects a local-plan dataset without its observation before scheduling requests', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jev-plan-invalid-'))
  try {
    const dataset = join(dir, 'dataset.json')
    await writeFile(dataset, JSON.stringify({ format: 'local-tasks-v1', fixtures: {}, baseline: {}, candidate: {},
      cases: [{ id: 'missing-observation', stage: 'initial', payload: { task: 'Set a reference' } }] }))
    const result = await promisify(execFile)(process.execPath, ['--import', 'tsx', 'scripts/evaluate-jev-plan.ts', '--dataset', dataset])
      .then(value => ({ ...value, code: 0 }), error => error)
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('missing-observation: invalid local-plan observation')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

it.each([402, 503])('accounts for HTTP %s without treating a provider outage as model output', async status => {
  const dir = await mkdtemp(join(tmpdir(), 'jev-plan-provider-'))
  let requests = 0
  const server = createServer((request, response) => {
    requests++
    request.resume()
    response.writeHead(status, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ error: { message: 'sensitive-provider-detail', type: 'invalid_request_error', code: 'account_unavailable' } }))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address() as { port: number }
    const out = join(dir, 'result.jsonl')
    const result = await promisify(execFile)(process.execPath, ['--import', 'tsx', 'scripts/evaluate-jev-plan.ts',
      '--live', '--cases', 'PLAN-EVAL-01', '--repeats', '3', '--out', out], {
      env: { ...process.env, OPENAI_API_KEY: 'local-test-only', OPENAI_BASE_URL: `http://127.0.0.1:${address.port}/v1` },
    }).then(value => ({ ...value, code: 0 }), error => error)
    expect(result.code).toBe(status === 402 ? 1 : 0)
    const raw = await readFile(out, 'utf8')
    const rows = raw.trim().split('\n').map(line => JSON.parse(line))
    if (status === 402) expect(requests).toBeLessThanOrEqual(4)
    else expect(requests).toBe(6)
    expect(rows).toHaveLength(requests)
    expect(rows.every(row => row.providerStatus === status && row.structuralValid === null)).toBe(true)
    expect(raw).not.toContain('sensitive-provider-detail')
    const execution = JSON.parse(await readFile(out + '.execution.json', 'utf8'))
    expect(execution.planned).toBe(6)
    expect(execution.attempted).toBe(requests)
    expect(execution.notSent).toHaveLength(6 - requests)
    expect(execution.stoppedFor).toBe(status === 402 ? 402 : null)
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    await rm(dir, { recursive: true, force: true })
  }
}, 15_000)
