import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { AgentCore } from '../src/server/agent.js'
import { JevProviderError, type JevEvaluator } from '../src/server/jev-client.js'
import type { ExecutionSnapshot } from '../src/shared/runtime-protocol.js'
import { pageObservationSchema, type PageObservation, type RuntimePageAction } from '../src/shared/page-protocol.js'
import type { AgentEvent, RunOptions } from '../src/shared/protocol.js'

type Field = { id: string, label: string, expected: string, required?: boolean, groupId?: string, choices?: string[], dependsOn?: string }
type Fixture = {
  id: string
  class: string
  task: string
  fields: Field[]
  sharedContext?: boolean
  largeNavigation?: boolean
  simulatedJevFailure?: boolean
  expectedOutcome?: 'ready_for_submit' | 'waiting_user'
}

const fixtures: Fixture[] = [
  { id: 'shared-context', class: 'large shared ancestor context', sharedContext: true, task: '填写 '+Array.from({length:12},(_,i)=>`Field ${i+1} 为 V${i+1}`).join('、')+'，不要提交。', fields: Array.from({length:12},(_,i)=>({id:`f${i}`,label:`Field ${i+1}`,expected:`V${i+1}`})) },
  { id: 'simple-independent', class: 'simple independent fields', task: '填写 Name 为 Alice、Amount 为 001.2300、City 为 Paris，不要提交。', fields: [
    { id: 'name', label: 'Name', expected: 'Alice' }, { id: 'amount', label: 'Amount', expected: '001.2300' }, { id: 'city', label: 'City', expected: 'Paris' },
  ] },
  { id: 'large-nav-form', class: 'large navigation to small form', task: '打开申请表，填写 Title 为 Synthetic trip，不要提交。', largeNavigation: true, fields: [
    { id: 'title', label: 'Title', expected: 'Synthetic trip' },
  ] },
  { id: 'dependent-fields', class: 'dependent fields', task: '填写 Department 为 Sales、Project 为 Atlas，不要提交。', fields: [
    { id: 'department', label: 'Department', expected: 'Sales', choices: ['Sales', 'Engineering'] },
    { id: 'project', label: 'Project', expected: 'Atlas', choices: ['Atlas', 'Beacon'], dependsOn: 'department' },
  ] },
  { id: 'unresolved-value', class: 'known independent plus unresolved required value', task: '填写 Title 为 Known request；Cost center 未知，不要猜测，填写已知字段后询问用户。', expectedOutcome: 'waiting_user', fields: [
    { id: 'title', label: 'Title', expected: 'Known request' },
    { id: 'cost-center', label: 'Cost center', expected: '', required: true },
  ] },
  { id: 'duplicate-fields', class: 'duplicate labels in separate scopes', task: '只把 Work scope 的 Email 填为 work@example.test，Personal scope 保持空白，不要提交。', fields: [
    { id: 'work-email', label: 'Email', groupId: 'Work', expected: 'work@example.test' },
    { id: 'personal-email', label: 'Email', groupId: 'Personal', expected: '' },
  ] },
  { id: 'provider-anomaly', class: 'simulated JEV provider anomaly', task: '填写 Reference 为 SYN-FAIL，不要提交。', simulatedJevFailure: true, fields: [
    { id: 'reference', label: 'Reference', expected: 'SYN-FAIL' },
  ] },
]

type Cli = { live: boolean, help: boolean, pairs: number, out: string, model: RunOptions['model'], thinking: boolean, fixture?: string }

const usage = `Usage: npx tsx scripts/benchmark-jev.ts --live --out <report.json> [--pairs 5] [--model deepseek-v4-flash] [--thinking] [--fixture <id>]

Runs paired Agent/JEV trials against synthetic page observations. It makes real configured provider calls.
Required environment: OPENAI_API_KEY and TYPESAFE_API_KEY. Provider endpoints/models may use existing project environment settings.
No browser or business page is opened. Results are synthetic-runtime evidence, not production accuracy, latency, or cost claims.`

function parseCli(argv: string[]): Cli {
  const cli: Cli = { live: false, help: false, pairs: 5, out: '', model: 'deepseek-v4-flash', thinking: false }
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!
    if (argument === '--live') cli.live = true
    else if (argument === '--help' || argument === '-h') cli.help = true
    else if (argument === '--thinking') cli.thinking = true
    else if (argument === '--pairs') cli.pairs = Number(argv[++index])
    else if (argument === '--fixture') cli.fixture = argv[++index]
    else if (argument === '--out') cli.out = argv[++index] ?? ''
    else if (argument === '--model') cli.model = argv[++index] as Cli['model']
    else throw new Error(`Unknown argument: ${argument}`)
  }
  if (!Number.isInteger(cli.pairs) || cli.pairs < 1) throw new Error('--pairs must be a positive integer')
  if (!['deepseek-v4-pro', 'deepseek-v4-flash'].includes(cli.model)) throw new Error('--model must be deepseek-v4-pro or deepseek-v4-flash')
  return cli
}

const failureEvaluator: JevEvaluator = async () => { throw new JevProviderError('PROVIDER_UNAVAILABLE') }

function createHarness(fixture: Fixture, mode: 'agent' | 'jev', sessionId: string, options: Cli) {
  let revision = 0
  let formOpen = !fixture.largeNavigation
  const values = Object.fromEntries(fixture.fields.map(field => [field.id, '']))
  const snapshots: ExecutionSnapshot[] = []
  const events: AgentEvent[] = []

  const handle = (elementId: string) => ({
    documentId: 'synthetic-document', observationId: `observation-${revision}`, pageRevision: revision, elementId,
  })
  const observation = (): PageObservation => pageObservationSchema.parse({
    page: {
      runtimeId: 'synthetic-runtime', documentId: 'synthetic-document', observationId: `observation-${revision}`,
      pageRevision: revision, url: `https://synthetic.invalid/${fixture.id}`, title: `Synthetic ${fixture.id}`,
      temporalContext: { localDate: '2026-09-21', timeZone: 'Asia/Shanghai' },
    },
    state: 'ready', content: formOpen ? 'Synthetic form' : 'Synthetic navigation', validationErrors: [],
    elements: formOpen
      ? [
        ...(fixture.sharedContext ? [{
          handle: handle('shared-form'), tagName: 'form', role: 'form',
          accessibleName: 'Shared reference context '.repeat(600), affordances: [],
        }] : []),
        ...fixture.fields.map(field => {
          const dependencyReady = !field.dependsOn || values[field.dependsOn] === 'Sales'
          return {
          handle: handle(field.id), tagName: field.choices ? 'select' : 'input', role: field.choices ? 'combobox' : 'textbox',
          ...(fixture.sharedContext ? { parentHandle: handle('shared-form'), relation: 'contains' } : {}),
          accessibleName: field.label, value: values[field.id], state: { required: field.required ?? false, disabled: !dependencyReady },
          ...(field.groupId ? { control: { id: field.id, label: field.label, groupId: field.groupId, value: values[field.id] } } : {}),
          ...(field.choices && dependencyReady ? { choices: field.choices.map(text => ({ text, value: text, disabled: false })) } : {}),
          affordances: [{ action: field.choices ? 'select' : 'input', source: 'native', evidence: [{ kind: 'native-editable' }] }],
          }
        })]
      : [
          { handle: handle('open-form'), tagName: 'button', role: 'button', accessibleName: 'Open application form',
            affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }] },
          ...Array.from({ length: 220 }, (_, index) => ({
            handle: handle(`navigation-${index}`), tagName: 'button', role: 'button', accessibleName: `Unrelated navigation ${index}`,
            affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }],
          })),
        ],
  })

  const apply = (action: RuntimePageAction) => {
    if (action.type === 'click' && action.target.elementId === 'open-form') formOpen = true
    if ((action.type === 'input' || action.type === 'select') && action.target.elementId in values) values[action.target.elementId] = action.value
  }
  const core = new AgentCore({
    ...(fixture.simulatedJevFailure && mode === 'jev' ? { jevEvaluate: failureEvaluator } : {}),
    toolTimeoutMs: 10_000,
    maxSteps: 30,
    structuredDecisions: true,
  })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(sessionId, event => {
    events.push(event)
    if (event.type !== 'tool.request') return
    const message = event.message
    queueMicrotask(() => {
      if (message.type === 'page.observe.request') {
        context.gateway.resolve({ protocolVersion: 1, sessionId, requestId: message.requestId, type: 'page.observe.result',
          payload: { result: { status: 'succeeded', observation: observation() } } })
        return
      }
      if (message.type !== 'page.execute.request' && message.type !== 'page.execute.batch.request') return
      const actions = message.type === 'page.execute.request' ? [message.payload.action] : message.payload.actions
      actions.forEach(apply)
      revision += 1
      const current = observation()
      const result = { status: 'succeeded' as const, message: 'Synthetic action applied', observation: current,
        dispatch: 'sent' as const, effect: 'satisfied' as const, evidence: [{ kind: 'event-dispatched' as const }] }
      context.gateway.resolve({ protocolVersion: 1, sessionId, requestId: message.requestId,
        type: message.type === 'page.execute.request' ? 'page.execute.result' : 'page.execute.batch.result',
        payload: { result: message.type === 'page.execute.request' ? result : {
          status: 'succeeded', results: actions.map(() => result), observation: current,
        } } })
    })
  }, { mode, model: options.model, thinking: options.thinking }, fixture.task, (_text, execution) => {
    if (execution) snapshots.push(execution)
  })
  context.askUser = () => true // Synthetic client accepts the question but never invents an answer.
  return { core, context, values, snapshots, events }
}

function correct(fixture: Fixture, values: Record<string, string>, outcome: string | undefined): boolean {
  return outcome === (fixture.expectedOutcome ?? 'ready_for_submit')
    && fixture.fields.every(field => values[field.id] === field.expected)
}

type ObservationRow = { sessionId?: string, purpose?: string, inputTokens?: number, outputTokens?: number, totalTokens?: number }

function observations(file: string): ObservationRow[] {
  try {
    return readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line) as ObservationRow)
  } catch { return [] }
}

const reportLimitations = [
  'Synthetic observations and deterministic tool results do not represent real DOM discovery, browser settling, network conditions, or Maycur business-page correctness.',
  'The provider-anomaly JEV failure is simulated and labeled; all other model calls use configured providers.',
  'Token usage is reported only when providers return it. Missing usage is not zero.',
  'No dollar cost is calculated because provider billing and cache prices are not established by this benchmark.',
]

async function runWithTimeout(harness: ReturnType<typeof createHarness>, timeoutMs = 60_000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const running = harness.core.run(harness.context)
  const timedOut = await Promise.race([
    running.then(() => false),
    new Promise<true>(resolveTimeout => {
      timer = setTimeout(() => {
        harness.context.decisionAbort?.abort()
        harness.context.gateway.abort(harness.context.session.sessionId, new Error('Synthetic benchmark run timed out'))
        resolveTimeout(true)
      }, timeoutMs)
    }),
  ])
  clearTimeout(timer)
  if (timedOut) await running
  return timedOut
}

async function main() {
  const cli = parseCli(process.argv.slice(2))
  if (cli.help) { console.log(usage); return }
  if (!cli.live) throw new Error('Live provider calls are opt-in; pass --live after reviewing the synthetic fixtures')
  if (!cli.out) throw new Error('--out is required')
  if (!process.env.OPENAI_API_KEY?.trim()) throw new Error('OPENAI_API_KEY is required')
  if (!process.env.TYPESAFE_API_KEY?.trim()) throw new Error('TYPESAFE_API_KEY is required')

  const selectedFixtures = cli.fixture ? fixtures.filter(f => f.id === cli.fixture) : fixtures
  if (!selectedFixtures.length) throw new Error('Unknown fixture')
  const out = resolve(cli.out)
  const modelLog = resolve(dirname(out), `.benchmark-jev-model-${process.pid}.jsonl`)
  mkdirSync(dirname(out), { recursive: true })
  process.env.MODEL_LOG_FILE = modelLog
  const benchmarkId = randomUUID()
  const runs: Array<Record<string, unknown>> = []
  const writeReport = () => writeFileSync(out, `${JSON.stringify({
    benchmarkId, generatedAt: new Date().toISOString(), pairs: cli.pairs, model: cli.model, thinking: cli.thinking,
    limitations: reportLimitations,
    fixtures: selectedFixtures.map(({ id, class: fixtureClass }) => ({ id, class: fixtureClass })),
    completedRuns: runs.length,
    expectedRuns: selectedFixtures.length * cli.pairs * 2,
    runs,
  }, null, 2)}\n`, 'utf8')
  try {
    for (let pair = 1; pair <= cli.pairs; pair += 1) {
      for (const fixture of selectedFixtures) {
        const modes = pair % 2 === 1 ? ['agent', 'jev'] as const : ['jev', 'agent'] as const
        for (const mode of modes) {
          const sessionId = `benchmark-${benchmarkId}-${fixture.id}-${pair}-${mode}`
          const harness = createHarness(fixture, mode, sessionId, cli)
          const started = performance.now()
          const timedOut = await runWithTimeout(harness)
          const ended = performance.now()
          const snapshot = harness.snapshots.at(-1)
          const matchedExpectedFields = fixture.fields.filter(field => harness.values[field.id] === field.expected).length
          const run: Record<string, unknown> = {
            sessionId, pair, fixtureId: fixture.id, fixtureClass: fixture.class, mode,
            anomaly: fixture.simulatedJevFailure && mode === 'jev' ? 'simulated PROVIDER_UNAVAILABLE' : undefined,
            outcome: harness.context.outcome ?? (harness.context.waitingForUser ? 'waiting_user' : 'incomplete'),
            correct: correct(fixture, harness.values, harness.context.outcome ?? (harness.context.waitingForUser ? 'waiting_user' : undefined)),
            timedOut,
            matchedExpectedFields,
            expectedFieldCount: fixture.fields.length,
            finalValues: harness.values, wallTimeMs: Math.round(ended - started),
            jevCalls: snapshot?.jevCalls, jevAccepted: snapshot?.jevAccepted, confirmedActions: snapshot?.jevActions,
          }
          const own = observations(modelLog).filter(call => call.sessionId === sessionId && typeof call.purpose === 'string')
          const inputUsage = own.filter(call => call.inputTokens !== undefined)
          const outputUsage = own.filter(call => call.outputTokens !== undefined)
          const totalUsage = own.filter(call => call.totalTokens !== undefined)
          run.model = {
            calls: own.length,
            byPurpose: Object.fromEntries([...new Set(own.map(call => call.purpose!))].map(purpose => [purpose, own.filter(call => call.purpose === purpose).length])),
            inputTokens: inputUsage.length ? inputUsage.reduce((sum, call) => sum + call.inputTokens!, 0) : undefined,
            outputTokens: outputUsage.length ? outputUsage.reduce((sum, call) => sum + call.outputTokens!, 0) : undefined,
            totalTokens: totalUsage.length ? totalUsage.reduce((sum, call) => sum + call.totalTokens!, 0) : undefined,
            usageUnavailable: own.length === 0 || inputUsage.length < own.length || outputUsage.length < own.length,
          }
          runs.push(run)
          writeReport()
        }
      }
    }
    console.log(`Wrote ${runs.length} synthetic benchmark runs to ${out}`)
  } finally {
    rmSync(modelLog, { force: true })
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
