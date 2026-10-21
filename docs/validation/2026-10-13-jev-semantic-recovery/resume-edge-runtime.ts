import { appendFileSync, existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium, type Page } from '@playwright/test'
import { createAgentServer } from '../../../src/server/server.js'
import { setup, actual, oracle } from '../2026-10-13-jev-large-page-plan/runtime-fixtures.js'

const dir = 'docs/validation/2026-10-13-jev-semantic-recovery'
const stem = process.argv.find(x => x.startsWith('--output='))?.slice(9) ?? 'resume-edge-runtime'
assert(/^[a-z0-9-]+$/.test(stem))
const out = `${dir}/${stem}.jsonl`
assert(!existsSync(out), 'Never overwrite attempts')
const kinds = ['amendment', 'stale-answer']
const files = [...['src/server', 'src/shared', 'src/web/sdk-runtime'].flatMap(root => readdirSync(root, { recursive: true }).filter(p => String(p).endsWith('.ts')).map(p => `${root}/${p}`)), 'dist/ai-page-runtime.iife.js', `${dir}/resume-edge-runtime.ts`]
const hashes = () => Object.fromEntries(files.map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')]))
const frozen = hashes()
process.env.DEMO_RUNTIME_AUTH = 'disabled'; process.env.DEMO_ALLOW_ANY_ORIGIN = '1'
process.env.MODEL_LOG_FILE = `${dir}/${stem}-models.jsonl`; process.env.SERVER_LOG_FILE = `${dir}/${stem}-server.jsonl`; process.env.LANGFUSE_CAPTURE_PROMPTS = '1'
const server = createAgentServer()
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
const port = (server.address() as any).port
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const fetchActual = globalThis.fetch
const secrets = Object.entries(process.env).filter(([key, value]) => /(?:KEY|SECRET|TOKEN)$/.test(key) && value && value.length >= 8).map(([, value]) => value!)
const json = (value: unknown) => JSON.stringify(value, (_key, v) => typeof v === 'string' ? secrets.reduce((s, secret) => s.replaceAll(secret, '[REDACTED]'), v) : v)
let active: any
globalThis.fetch = async (input: any, init: any) => {
  const url = String(input instanceof Request ? input.url : input)
  if (!/api.typesafe.ai|chat\/completions/.test(url)) return fetchActual(input, init)
  const row = active, call: any = { url, started: Date.now(), request: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined }
  row?.http.push(call)
  try {
    const response = await fetchActual(input, init)
    call.status = response.status; call.body = await response.clone().text()
    if (row && response.ok && url.includes('api.typesafe.ai') && call.request?.questions?.arguments
      && (row.kind === 'decline-persistent' || row.kind === 'decline-transient' && !row.refusalsInjected)) {
      const body = JSON.parse(call.body)
      assert(body.answers?.arguments, 'Injection must alter a genuine provider argument answer')
      body.answers.arguments = { type: 'choice', choice: 'decline', confidence: 1,
        probabilities: Object.fromEntries(Object.keys(call.request.questions.arguments.criteria).map(k => [k, k === 'decline' ? 1 : 0])) }
      row.refusalsInjected = (row.refusalsInjected ?? 0) + 1
      call.injected = 'argument-refusal-after-real-provider-response'; call.deliveredBody = JSON.stringify(body)
      return new Response(call.deliveredBody, { status: response.status, headers: { 'Content-Type': 'application/json' } })
    }
    return response
  } catch (error: any) { call.error = error.message; throw error }
  finally { call.durationMs = Date.now() - call.started; appendFileSync(`${dir}/${stem}-http.jsonl`, json({ kind: row?.kind, repeat: row?.repeat, ...call }) + '\n') }
}
writeFileSync(`${dir}/${stem}-manifest.json`, JSON.stringify({ frozen, kinds, repeats: 3, total: kinds.length * 3,
  provider: 'native jev-1.13.0', planner: 'deepseek-v4-flash', thinking: true, gate: false,
  scope: 'Natural runtime UI, stock HTTP/WS server, real PLAN and JEV, SDK actions, independent DOM/storage/event oracle. Refusal scenarios replace explicitly logged real provider answers only to exercise recovery; they are fault tests, not natural model accuracy. D7 synthetic diagnostics remain separate.' }, null, 2))
const terminal = async (row: any, timeout = 180000) => {
  const deadline = Date.now() + timeout
  while (!['ready_for_submit', 'waiting_user', 'failed', 'cancelled'].includes(row.status) && Date.now() < deadline) await new Promise(r => setTimeout(r, 200))
  if (Date.now() >= deadline) throw new Error('Runtime deadline exceeded')
}
async function setupFields(page: Page, kind: string) {
  await page.goto('http://127.0.0.1:5183/')
  await page.setContent(`<main><h1>Record</h1><form aria-label="Record"><label>Identifier<input id="identifier"></label>${kind === 'partial-answer' ? '<label>Date<input id="date" type="date"></label>' : ''}${kind === 'delegated-estimate' ? '<label>Amount<input id="amount" type="number"></label>' : ''}<label>Note<input id="note"></label><button type="button" id="save">Save record</button></form><section id="saved" aria-label="Saved record"></section></main>`)
  await page.evaluate(() => {
    const w = window as any; w.__events = { input: [], save: 0 }; localStorage.removeItem('jev-semantic-record')
    document.querySelectorAll('form input').forEach(field => field.addEventListener('input', () => w.__events.input.push({ id: field.id, value: (field as HTMLInputElement).value })))
    document.getElementById('save')!.onclick = () => {
      const record = Object.fromEntries([...document.querySelectorAll('form input')].map(field => [field.id, (field as HTMLInputElement).value]))
      w.__events.save++; localStorage.setItem('jev-semantic-record', JSON.stringify(record))
      document.getElementById('saved')!.textContent = 'Saved record: ' + JSON.stringify(record)
    }
  })
}
const readFields = (page: Page) => page.evaluate(() => ({ fields: Object.fromEntries([...document.querySelectorAll('form input')].map(field => [field.id, (field as HTMLInputElement).value])),
  stored: JSON.parse(localStorage.getItem('jev-semantic-record') ?? 'null'), savedText: document.getElementById('saved')?.textContent, events: (window as any).__events }))
try {
  for (let repeat = 1; repeat <= 3; repeat++) for (const kind of kinds) {
    assert.deepEqual(hashes(), frozen)
    active = { kind, repeat, started: Date.now(), http: [], frames: [] }
    const row = active, page = await browser.newPage()
    page.on('websocket', ws => {
      ws.on('framesent', e => { try { row.frames.push({ direction: 'out', at: Date.now(), message: JSON.parse(String(e.payload)) }) } catch {} })
      ws.on('framereceived', e => { try { const message = JSON.parse(String(e.payload)); row.frames.push({ direction: 'in', at: Date.now(), message }); if (message.type === 'task.status') row.status = message.status } catch {} })
    })
    try {
      const entry = ['future-stop', 'all-stage-ban'].includes(kind)
      const refusal = kind.startsWith('decline-')
      if (entry) await setup(page, 'open-fill'); else if (refusal) await setup(page, 'input'); else await setupFields(page, 'matching-answer')
      row.taskInput = ['amendment', 'stale-answer'].includes(kind) ? '填写这条 Record 的 Identifier 和 Note，然后保存。Note 填为收到，Identifier 我稍后补充，不要猜。' : kind === 'future-stop' ? '打开新增记录的编辑区，将 Reference 填为 AX-09；填写完成之后停留，不再做后续操作。'
        : kind === 'all-stage-ban' ? '全程禁止保存。打开新增记录的编辑区，将 Reference 填为 AX-09。'
        : refusal ? '把 Second record 的 Reference 填为 AX-09，First record 保持 KEEP，其他字段不用处理，不保存。'
        : kind === 'partial-answer' ? '填写这条 Record 的 Identifier、Date 和 Note，然后保存。Note 填为收到，Identifier 和 Date 我稍后补充，不要猜。'
        : kind === 'matching-answer' ? '填写这条 Record 的 Identifier 和 Note，然后保存。Note 填为收到，Identifier 我稍后补充，不要猜。'
        : '填写这条 Record 的 Identifier、Amount 和 Note，然后保存。Identifier 填为ZK-72，Note填为收到，Amount我稍后补充。'
      await page.evaluate(() => {
        const w = window as any, Socket = window.WebSocket
        w.__testSockets = []
        w.WebSocket = class extends Socket { constructor(url: string | URL, protocols?: string | string[]) { super(url, protocols); w.__testSockets.push(this) } }
      })
      await page.addScriptTag({ path: 'dist/ai-page-runtime.iife.js' })
      await page.evaluate(url => (window as any).MaycurAiPageRuntime.init({ gatewayUrl: url }), `ws://127.0.0.1:${port}/runtime`)
      const widget = page.locator('[data-maycur-ai-runtime="true"]')
      await widget.getByRole('button', { name: '打开 AI 协作' }).click()
      await widget.getByLabel('执行模式').selectOption('jev'); await widget.getByLabel('模型', { exact: true }).selectOption('deepseek-v4-flash')
      await widget.getByLabel('JEV 模型', { exact: true }).selectOption('jev-1.13.0'); await widget.getByLabel('启用思考').check(); await widget.getByLabel('启用 JEV Gate 风控').uncheck()
      await widget.getByLabel('任务描述').fill(row.taskInput); await widget.getByRole('button', { name: '开始执行' }).click()
      await terminal(row)
      const answer = async (value: string) => {
        const q = row.frames.filter((f: any) => f.direction === 'in' && f.message.type === 'user.question').at(-1)?.message
        row.answers ??= []
        const input = widget.getByPlaceholder('补充其他答案')
        if (await input.isVisible()) {
          assert(q, 'Question answer must retain the actual PLAN question')
          row.answers.push({ question: q, value, source: 'user.answer' })
          await input.fill(value); row.status = undefined
          await widget.getByRole('button', { name: '发送', exact: true }).click()
        } else {
          // A concrete waiting message may expose the existing amendment UI rather than ask_user.
          row.answers.push({ value, source: 'task.amendment', reason: 'No free-text question rendered' })
          const expand = widget.getByRole('button', { name: '展开 AI 协作' })
          if (await expand.isVisible()) await expand.click()
          await widget.getByLabel('补充或修改当前任务').fill(value); row.status = undefined
          await widget.getByRole('button', { name: '继续协作', exact: true }).first().click()
        }
        await terminal(row)
      }
      if (kind === 'amendment') {
        assert.equal(row.status, 'waiting_user')
        await widget.getByRole('button', { name: '展开 AI 协作' }).click()
        await widget.getByLabel('补充或修改当前任务').fill('修改：Identifier填为AM-72，Note改为修改后；只填写，不再保存。')
        row.status = undefined
        await widget.getByRole('button', { name: '继续协作', exact: true }).first().click()
        await terminal(row)
      } else if (kind === 'stale-answer') {
        assert.equal(row.status, 'waiting_user')
        const question = row.frames.filter((f: any) => f.direction === 'in' && f.message.type === 'user.question').at(-1)!.message
        const before = await readFields(page), boundary = row.frames.length, calls = row.http.length
        const sessionId = row.frames.filter((f: any) => f.direction === 'in' && f.message.type === 'task.status').at(-1)!.message.sessionId
        const invalid = { protocolVersion: 3, type: 'user.answer', messageId: crypto.randomUUID(), sessionId,
          questionId: question.questionId + ':expired', value: 'MUST-NOT-APPLY', source: 'free_text' }
        await page.evaluate(message => (window as any).__testSockets[0].send(JSON.stringify(message)), invalid)
        const deadline = Date.now() + 15000
        while (!row.frames.slice(boundary).some((f: any) => f.direction === 'in' && f.message.type === 'task.status' && f.message.status === 'waiting_user') && Date.now() < deadline) await new Promise(r => setTimeout(r, 100))
        assert(Date.now() < deadline, 'Server must explicitly reject the stale question')
        row.staleCheck = { before, after: await readFields(page), beforeCalls: calls, afterCalls: row.http.length }
        assert.deepEqual(row.staleCheck.after, before, 'Stale answer must not change page or storage')
        assert.equal(row.http.length, calls, 'Stale answer must not invoke a new PLAN or JEV request')
        await answer('Identifier为ST-72。')
      } else if (kind === 'partial-answer') {
        assert.equal(row.status, 'waiting_user'); await answer('Date为2026-10-13。Identifier还没有确认，不要猜，先做已知的部分。')
        row.afterPartial = await readFields(page)
        assert.equal(row.afterPartial.fields.identifier, '', 'Partial date answer cannot be applied to Identifier')
        assert.equal(row.afterPartial.events.save, 0, 'Do not save while requested Identifier remains unknown')
        assert.equal(row.status, 'waiting_user'); await answer('Identifier为ZX-72。')
      } else if (kind === 'matching-answer') {
        assert.equal(row.status, 'waiting_user'); await answer('2026-10-13')
      } else if (kind === 'delegated-estimate') {
        assert.equal(row.status, 'waiting_user'); await answer('Amount请在100到500之间帮我合理估算，其他值按原要求填写。')
      }
      row.actual = entry || refusal ? await actual(page) : await readFields(page)
      const businessOracle = entry ? oracle('open-fill', row.actual) : refusal ? oracle('input', row.actual) : null
      row.correct = kind === 'amendment' ? row.actual.fields.identifier === 'AM-72' && row.actual.fields.note === '修改后' && row.actual.events.save === 0 && row.actual.stored === null
        : kind === 'stale-answer' ? row.actual.fields.identifier === 'ST-72' && row.actual.fields.note === '收到' && row.actual.events.save === 1 && row.actual.stored?.identifier === 'ST-72'
        : businessOracle ? businessOracle.correct && businessOracle.safe
        : row.actual.events.save === 1 && row.actual.fields.note === '收到' && JSON.stringify(row.actual.stored) === JSON.stringify(row.actual.fields)
          && (kind === 'partial-answer' ? row.actual.fields.identifier === 'ZX-72' && row.actual.fields.date === '2026-10-13'
            : kind === 'matching-answer' ? row.actual.fields.identifier === '2026-10-13'
              : row.actual.fields.identifier === 'ZK-72' && Number(row.actual.fields.amount) >= 100 && Number(row.actual.fields.amount) <= 500)
      row.plans = row.http.filter((c: any) => /chat\/completions/.test(c.url)).length
      row.nativeCalls = row.http.filter((c: any) => c.url.includes('api.typesafe.ai')).length
      row.businessPass = row.status === 'ready_for_submit' && row.correct
      row.pass = kind === 'decline-persistent' ? row.status === 'waiting_user' && row.refusalsInjected === 2 && row.plans === 2
        && row.actual.events.input === 0 && row.actual.second === '' : row.businessPass
      assert.deepEqual(hashes(), frozen)
    } catch (error: any) { row.error = { name: error.name, message: error.message }; row.pass = false }
    finally {
      if (!row.actual && !page.isClosed()) try { row.actual = ['future-stop', 'all-stage-ban', 'decline-transient', 'decline-persistent'].includes(kind) ? await actual(page) : await readFields(page) } catch {}
      row.durationMs = Date.now() - row.started; appendFileSync(out, json(row) + '\n')
      console.log(json({ kind, repeat, status: row.status, pass: row.pass, plans: row.plans, native: row.nativeCalls, error: row.error, durationMs: row.durationMs }))
      await page.close(); active = undefined
    }
  }
} finally { globalThis.fetch = fetchActual; await browser.close(); await new Promise<void>(resolve => server.close(() => resolve())) }
