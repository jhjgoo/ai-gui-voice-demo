import { execFile } from 'node:child_process'
import { createJevEvaluator, type JevPrimitiveRequest } from '../../../src/server/jev-client.js'

export const models = ['jev-1.13.0', 'bocha-jev-v1', 'decision-model-preview'] as const
export type Model = typeof models[number]
export const nativeProxy = 'http://127.0.0.1:10808'

// Test-process transport only. Production adapters still construct/validate every request.
// Sequential use is deliberate: the capture belongs to one logical request at a time.
export function providerCapture() {
  const original = globalThis.fetch
  let calls: unknown[] = []
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    const startedAt = new Date().toISOString(), start = performance.now()
    let response: Response
    if (new URL(url).hostname === 'api.typesafe.ai') {
      const authorization = new Headers(init?.headers).get('Authorization')
      if (!authorization || /[\r\n]/.test(authorization)) throw new Error('Invalid authorization')
      const args = ['-q', '--config', '-', '--silent', '--show-error', '--connect-timeout', '10', '--max-time', '15', '--retry', '0',
        '--noproxy', '', '--proxy', nativeProxy, '--header', 'Content-Type: application/json',
        '--write-out', '\n%{http_code}', url]
      const transport = await new Promise<{ stdout: string; error?: string }>(resolve => {
        const child = execFile('curl', args, { maxBuffer: 2_000_000 }, (error, stdout) => resolve({ stdout, error: error ? String(error.code) : undefined }))
        const abort = () => child.kill('SIGTERM')
        init?.signal?.addEventListener('abort', abort, { once: true })
        child.once('exit', () => init?.signal?.removeEventListener('abort', abort))
        // Never put credentials in argv, evidence, or error output.
        child.stdin!.end(`header = ${JSON.stringify(`Authorization: ${authorization}`)}\ndata = ${JSON.stringify(String(init?.body ?? ''))}\n`)
      })
      const split = transport.stdout.lastIndexOf('\n')
      const status = Number(transport.stdout.slice(split + 1))
      if (transport.error || status < 100) {
        calls.push({ url, startedAt, durationMs: performance.now() - start, transportError: transport.error, status })
        throw new Error('Native transport failed')
      }
      response = new Response(transport.stdout.slice(0, split), { status })
    } else {
      try { response = await original(input, init) }
      catch {
        calls.push({ url, startedAt, durationMs: performance.now() - start, transportError: 'fetch failed' })
        throw new Error('Provider transport failed')
      }
    }
    calls.push({ url, startedAt, durationMs: performance.now() - start, status: response.status,
      request: JSON.parse(String(init?.body)), body: await response.clone().json().catch(() => ({ unparsedBody: true })) })
    return response
  }
  return {
    async run(model: Model, request: JevPrimitiveRequest) {
      calls = []
      const start = performance.now(), startedAt = new Date().toISOString()
      try {
        const response = await createJevEvaluator({ model })(request)
        return { model, startedAt, durationMs: performance.now() - start, response, calls: structuredClone(calls) }
      } catch (error) {
        return { model, startedAt, durationMs: performance.now() - start,
          error: error instanceof Error ? error.message : 'Unknown error', calls: structuredClone(calls) }
      }
    },
    restore() { globalThis.fetch = original },
  }
}
