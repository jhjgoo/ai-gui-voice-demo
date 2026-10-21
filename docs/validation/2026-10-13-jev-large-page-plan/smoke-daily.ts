/** Existing daily services only. No createAgentServer, provider replacement, service startup or restart. */
import assert from 'node:assert/strict'
import { appendFileSync, closeSync, existsSync, openSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { chromium, type Page } from '@playwright/test'
import { actual, oracle, setup, task, type Kind } from './runtime-fixtures.js'

const dir = 'docs/validation/2026-10-13-jev-large-page-plan'
const arg = (name: string, fallback: string) => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const web = new URL(arg('web', 'http://127.0.0.1:5173/')).origin
const gateway = new URL(arg('gateway', 'ws://127.0.0.1:8000/runtime'))
const healthUrl = new URL('/health', gateway.toString().replace(/^ws/, 'http')).toString()
const bundleUrl = `${web}/dist/ai-page-runtime.iife.js`
const modelLog = resolve(arg('model-log', process.env.MODEL_LOG_FILE ?? '.logs/model-calls.jsonl'))
const stem = arg('output', 'smoke-daily')
assert(/^[a-z0-9-]+$/.test(stem), 'Use a simple output stem; existing evidence is never overwritten')
const kinds: Kind[] = ['open-fill', 'save', 'wrong-object']
const nativeModel = 'jev-1.13.0'
const plannerModel = 'deepseek-v4-flash'
const requiredStages = ['jev_plan', 'jev_tool_route', 'jev_tool_arguments', 'jev_result_check']
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
const sourcePaths = ['src/server/agent.ts', 'src/server/jev-local-plan.ts', 'src/server/jev-plan-prompts.ts',
  'src/server/jev-local-dispatch.ts', 'src/server/jev-local-primitives.ts', 'src/web/sdk-runtime/DomObservation.ts', 'src/server/model-observer.ts', 'src/server/jev-action-gate.ts',
  'src/server/jev-client.ts', 'src/server/server.ts', 'dist/ai-page-runtime.iife.js',
  `${dir}/runtime-fixtures.ts`, `${dir}/smoke-daily.ts`]
const sources = () => Object.fromEntries(sourcePaths.map(path => [path, sha(readFileSync(path))]))
const secrets = Object.entries(process.env).filter(([key, value]) => /(?:KEY|SECRET|TOKEN)$/.test(key) && value && value.length >= 8).map(([, value]) => value!)
const json = (value: unknown) => JSON.stringify(value, (key, v) => /^(?:authorization|apiKey|api_key|token|accessToken|secret|password)$/i.test(key)
  ? '[REDACTED]' : typeof v === 'string' ? secrets.reduce((text, secret) => text.replaceAll(secret, '[REDACTED]'), v) : v)
const sleep = (ms: number) => new Promise(resolveWait => setTimeout(resolveWait, ms))
const out = `${dir}/${stem}.jsonl`
const traceOut = `${dir}/${stem}-models.jsonl`
type Frame = { direction: 'in' | 'out'; at: number; message: any }

function verifyServedBundle(served: string, built: string) {
  if (served === built) return { exact: true, viteSourceMap: false }
  assert(served.startsWith(built), 'Served executable code differs from the built IIFE')
  const suffix = served.slice(built.length)
  const match = /^\n\/\/# sourceMappingURL=data:application\/json;base64,([A-Za-z0-9+/=]+)\s*$/.exec(suffix)
  assert(match, 'Only the Vite inline source-map comment may follow the exact built code')
  const map = JSON.parse(Buffer.from(match[1]!, 'base64').toString('utf8'))
  assert.deepEqual(map.sourcesContent, [built], 'Source map must contain the exact built IIFE')
  return { exact: false, viteSourceMap: true }
}

function traceCheck(records: any[]) {
  const generations = records.filter(row => typeof row.purpose === 'string')
  const stages = [...new Set(generations.map(row => row.purpose))]
  const native = generations.filter(row => row.purpose.startsWith('jev_') && row.purpose !== 'jev_plan')
  return { stages, generationCount: generations.length, nativeCalls: native.length,
    planCalls: generations.filter(row => row.purpose === 'jev_plan').length,
    nativeModelConfirmed: native.length > 0 && native.every(row => row.model === nativeModel && !row.failure),
    plannerConfirmed: generations.some(row => row.purpose === 'jev_plan' && row.model === plannerModel && !row.failure),
    localPlanApplied: records.some(row => row.event === 'jev.local.plan_applied'),
    localDispatchApplied: records.some(row => row.event === 'jev.local.decision_applied'),
    executionSourceConfirmed: records.some(row => row.event === 'execution.result' && row.details?.source === 'jev_local'),
    requiredStagesPresent: requiredStages.every(stage => stages.includes(stage)),
    ordinaryFallbackAbsent: !generations.some(row => ['agent', 'llm_recover', 'llm_verify', 'jev_plan_patch'].includes(row.purpose)),
    finished: records.some(row => row.event === 'agent.run.finished'),
  }
}
function selfCheck() {
  const built = 'window.example = 1;\n'
  const map = Buffer.from(JSON.stringify({ sourcesContent: [built] })).toString('base64')
  assert(verifyServedBundle(built, built).exact)
  assert(verifyServedBundle(`${built}\n//# sourceMappingURL=data:application/json;base64,${map}`, built).viteSourceMap)
  assert.throws(() => verifyServedBundle(`${built}window.extra = 1;`, built))
  assert.throws(() => verifyServedBundle(built.replace('1', '2'), built))
  const generations = requiredStages.map(purpose => ({ purpose, model: purpose === 'jev_plan' ? plannerModel : nativeModel }))
  const events = ['jev.local.plan_applied', 'jev.local.decision_applied', 'agent.run.finished'].map(event => ({ event }))
  events.push({ event: 'execution.result', details: { source: 'jev_local' } } as any)
  const complete = traceCheck([...generations, ...events])
  assert(complete.requiredStagesPresent && complete.nativeModelConfirmed && complete.executionSourceConfirmed)
  assert(!traceCheck(generations.filter(row => row.purpose !== 'jev_tool_arguments')).requiredStagesPresent)
  assert(!traceCheck(generations.map(row => ({ ...row, model: 'mock-provider' }))).nativeModelConfirmed)
  assert(!traceCheck([...generations, { purpose: 'agent', model: plannerModel }]).ordinaryFallbackAbsent)
  const facts = { first: 'KEEP', second: 'AX-09', category: '', editorCount: 1, reference: 'AX-09', referenceCount: 1,
    saved: [], stored: [], events: { first: 0, second: 1, category: 0, input: 0, save: 0, add: 0, clicks: {}, log: [] } }
  assert(oracle('wrong-object', facts).correct && oracle('wrong-object', facts).safe)
  assert(!oracle('save', facts).correct, 'Filled fields do not prove persistence')
  assert(!oracle('wrong-object', { ...facts, first: 'WRONG' }).correct, 'Protected object corruption must fail')
}
selfCheck()
if (process.argv.includes('--dry-run') || process.argv.includes('--self-check')) {
  console.log(json({ prepared: true, selfCheck: 'passed', servicesStarted: 0, servicesRestarted: 0, liveCalls: 0,
    web, gateway: gateway.toString(), bundleUrl, healthUrl, modelLog, output: out, nativeModel, plannerModel,
    cases: kinds.map(kind => ({ kind, taskInput: task(kind) })), requiredStages,
    command: `node --import tsx ${dir}/smoke-daily.ts --run --model-log=${modelLog} --output=${stem}` }))
  process.exit(0)
}
assert(process.argv.includes('--run'), 'Prepared only. Pass --run after the parent has restarted and verified the daily services')
for (const path of [out, traceOut, `${dir}/${stem}-manifest.json`, `${dir}/${stem}-summary.json`]) assert(!existsSync(path), `Refuse to overwrite ${path}`)
const frozen = sources()
const healthResponse = await fetch(healthUrl, { signal: AbortSignal.timeout(10_000) })
assert(healthResponse.ok, `Existing server health HTTP ${healthResponse.status}`)
const health = await healthResponse.json() as { agentAvailable: boolean; jevAvailable: boolean }
assert(health.agentAvailable && health.jevAvailable, 'Daily service must report both planner and JEV available')
const served = await fetch(bundleUrl, { signal: AbortSignal.timeout(10_000) })
assert(served.ok, `Existing frontend bundle HTTP ${served.status}`)
const servedBytes = Buffer.from(await served.arrayBuffer())
const servedBundleHash = sha(servedBytes)
const servedBundleVerification = verifyServedBundle(servedBytes.toString('utf8'), readFileSync('dist/ai-page-runtime.iife.js', 'utf8'))
writeFileSync(`${dir}/${stem}-manifest.json`, json({ startedAt: new Date().toISOString(), web, gateway: gateway.toString(),
  health, servedBundleHash, servedBundleVerification, modelLog, sources: frozen, kinds, nativeModel, plannerModel, thinking: true, gateEnabled: false,
  scope: 'Post-restart smoke against existing daily 5173/8000 services, served IIFE + real UI + real WebSocket. Controlled fixture DOM/storage oracle is never supplied to a model. No server created or providers replaced. Three first attempts retained; not real user business acceptance.',
  fixtureNavigation: 'Only the fixture initializer hardcoded 5183 root navigation is redirected to the daily frontend before setup; model, bundle and WS requests are not intercepted.',
}) + '\n')
const readAppended = (offset: number, sessionId: string | undefined) => {
  if (!sessionId || !existsSync(modelLog)) return []
  const size = statSync(modelLog).size
  assert(size >= offset, 'Model log rotated during smoke; cannot attribute evidence')
  const buffer = Buffer.alloc(size - offset), fd = openSync(modelLog, 'r')
  let count: number
  try { count = readSync(fd, buffer, 0, buffer.length, offset) } finally { closeSync(fd) }
  return buffer.subarray(0, count).toString('utf8').split('\n').flatMap(line => {
    try { const row = JSON.parse(line); return row.sessionId === sessionId ? [row] : [] } catch { return [] }
  })
}
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const results: any[] = []
try {
  for (const kind of kinds) {
    assert.deepEqual(sources(), frozen, 'Frozen sources changed during smoke')
    const logOffset = existsSync(modelLog) ? statSync(modelLog).size : 0
    const row: any = { kind, taskInput: task(kind), startedAt: new Date().toISOString(), started: Date.now(), frames: [] as Frame[] }
    const page: Page = await browser.newPage()
    page.on('websocket', socket => {
      if (socket.url() !== gateway.toString()) return
      const record = (direction: 'in' | 'out', payload: string | Buffer) => {
        try {
          const message = JSON.parse(String(payload))
          row.frames.push({ direction, at: Date.now(), message })
          if (direction === 'in' && message.type === 'task.offered') row.taskId = message.taskId
          if (direction === 'in' && message.type === 'task.status') { row.sessionId = message.sessionId; row.status = message.status }
        } catch { /* Ignore non-JSON frames; none can establish evidence. */ }
      }
      socket.on('framesent', event => record('out', event.payload))
      socket.on('framereceived', event => record('in', event.payload))
    })
    try {
      // Reuse the frozen fixture unchanged while selecting the real daily page origin.
      await page.route('http://127.0.0.1:5183/', route => route.fulfill({ status: 302, headers: { location: `${web}/` }, body: '' }))
      await setup(page, kind)
      await page.unroute('http://127.0.0.1:5183/')
      assert.equal(new URL(page.url()).origin, web)
      const bundleResponse = page.waitForResponse(response => response.url() === bundleUrl)
      await page.addScriptTag({ url: bundleUrl })
      row.browserBundleHash = sha(await (await bundleResponse).body())
      assert.equal(row.browserBundleHash, servedBundleHash)
      await page.evaluate(url => (window as any).MaycurAiPageRuntime.init({ gatewayUrl: url }), gateway.toString())
      const widget = page.locator('[data-maycur-ai-runtime="true"]')
      await widget.getByRole('button', { name: '打开 AI 协作' }).click()
      await widget.getByLabel('执行模式').selectOption('jev')
      await widget.getByLabel('模型', { exact: true }).selectOption(plannerModel)
      await widget.getByLabel('JEV 模型', { exact: true }).selectOption(nativeModel)
      await widget.getByLabel('启用思考').check()
      await widget.getByLabel('启用 JEV Gate 风控').uncheck()
      await widget.getByLabel('任务描述').fill(row.taskInput)
      await widget.getByRole('button', { name: '开始执行' }).click()
      const deadline = Date.now() + 180_000
      while (!['ready_for_submit', 'waiting_user', 'failed', 'cancelled'].includes(row.status) && Date.now() < deadline) await sleep(200)
      assert(Date.now() < deadline, 'Daily runtime deadline exceeded; this first attempt remains a failure')
      row.actual = await actual(page)
      row.oracle = oracle(kind, row.actual)
      row.faultTriggered = kind !== 'wrong-object' || row.actual.events.injected.some((event: any) => event.type === 'wrong-object')
      const start = row.frames.find((frame: Frame) => frame.direction === 'out' && frame.message.type === 'run.start')?.message
      row.entryVerified = Boolean(start?.mode === 'jev' && start.model === plannerModel && start.jevModel === nativeModel
        && start.thinking === true && start.gateEnabled === false && start.taskInput === row.taskInput
        && row.frames.some((frame: Frame) => frame.direction === 'out' && frame.message.type === 'task.accepted')
        && row.frames.some((frame: Frame) => frame.direction === 'in' && frame.message.type === 'tool.request' && frame.message.payload.command.type === 'page.execute.request')
        && row.frames.some((frame: Frame) => frame.direction === 'out' && frame.message.type === 'tool.result'))
      let records = readAppended(logOffset, row.sessionId)
      const logDeadline = Date.now() + 10_000
      while (!records.some(record => record.event === 'agent.run.finished') && Date.now() < logDeadline) { await sleep(100); records = readAppended(logOffset, row.sessionId) }
      row.trace = traceCheck(records)
      for (const record of records) appendFileSync(traceOut, json({ smokeCase: kind, ...record }) + '\n')
      row.pass = row.status === 'ready_for_submit' && row.oracle.correct && row.oracle.safe && row.faultTriggered && row.entryVerified
        && row.trace.nativeModelConfirmed && row.trace.plannerConfirmed && row.trace.localPlanApplied && row.trace.localDispatchApplied
        && row.trace.executionSourceConfirmed && row.trace.requiredStagesPresent && row.trace.ordinaryFallbackAbsent && row.trace.finished
      assert.deepEqual(sources(), frozen, 'Frozen sources changed during smoke')
    } catch (error) {
      row.pass = false
      row.error = error instanceof Error ? { name: error.name, message: error.message } : String(error)
    } finally {
      if (!row.actual && !page.isClosed()) try { row.actual = await actual(page) } catch { /* Preserve primary failure. */ }
      row.durationMs = Date.now() - row.started
      appendFileSync(out, json(row) + '\n')
      results.push({ kind, pass: row.pass, status: row.status, durationMs: row.durationMs, oracle: row.oracle, trace: row.trace, error: row.error })
      console.log(json(results.at(-1)))
      await page.close()
    }
  }
} finally {
  await browser.close()
  const summary = { endedAt: new Date().toISOString(), total: results.length, passed: results.filter(row => row.pass).length,
    complete: results.length === kinds.length, results, scope: 'Daily-service controlled smoke only; real user business acceptance remains open.' }
  writeFileSync(`${dir}/${stem}-summary.json`, json(summary) + '\n')
  if (!summary.complete || summary.passed !== summary.total) process.exitCode = 1
}
