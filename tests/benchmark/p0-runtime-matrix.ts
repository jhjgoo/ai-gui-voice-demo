import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, type Page, type WebSocket } from '@playwright/test'
import { reachedReadyForSubmit } from '../e2e/real-llm-completion.js'

export type MatrixRun = {
  fixture: 'baseline' | 'adversarial'
  adapter: 'off' | 'demo'
  runner: 'Scripted' | 'Agent'
  modelSource: 'deterministic-form-session' | 'deterministic-model-stub' | 'real-model-opt-in'
  completed: boolean
  actions: number
  observes: number
  rejected: number
  stale: number
  waitingUser: number
  falseClicks: number
  technicalFailures: number
  durationMs: number
  failureSamples: string[]
  publicTrace: string[]
  socketClosed: boolean
}

export type RuntimeMatrixResult = { runs: MatrixRun[] }

type MatrixCase = Pick<MatrixRun, 'fixture' | 'adapter' | 'runner'>
type FrameEvent = { direction: 'sent' | 'received', frame: Record<string, unknown> }

export const countTechnicalFailures = ({ rejected, stale, waitingUser, socketClosed }: {
  rejected: number, stale: number, waitingUser: number, socketClosed: boolean
}) => rejected + stale + waitingUser + Number(socketClosed)

const cases: MatrixCase[] = [
  { fixture: 'baseline', adapter: 'off', runner: 'Scripted' },
  { fixture: 'baseline', adapter: 'off', runner: 'Agent' },
  { fixture: 'adversarial', adapter: 'off', runner: 'Scripted' },
  { fixture: 'adversarial', adapter: 'off', runner: 'Agent' },
  { fixture: 'adversarial', adapter: 'demo', runner: 'Scripted' },
  { fixture: 'adversarial', adapter: 'demo', runner: 'Agent' },
]

const runtimeBundle = resolve(process.cwd(), 'dist/ai-page-runtime.iife.js')
const formSession = readFileSync(resolve(process.cwd(), 'fixtures/form-session.json'), 'utf8')
const agentTask = [
  '填写当前可见的费用报销单，停在可提交状态但不要提交。',
  '报销标题：上海客户交流差旅报销；法人实体：每刻科技；费用承担部门：华东销售部；',
  '项目：客户 A 交付项目；币种：人民币。',
  '添加两条明细：交通费，2026-08-12，268，高铁票；餐饮费，2026-08-13，186，客户工作餐。',
].join('')

const parseFrame = (payload: string | Buffer): Record<string, unknown> | undefined => {
  try {
    return JSON.parse(typeof payload === 'string' ? payload : payload.toString()) as Record<string, unknown>
  } catch {
    return undefined
  }
}

const commandType = (frame: Record<string, unknown>) => {
  const payload = frame.payload as { command?: { type?: string } } | undefined
  return payload?.command?.type
}

const actionType = (frame: Record<string, unknown>) => {
  const payload = frame.payload as { command?: { payload?: { action?: { type?: string, target?: { elementId?: string } } } } } | undefined
  return payload?.command?.payload?.action
}

const toolResult = (frame: Record<string, unknown>) => {
  const payload = frame.payload as { result?: { payload?: { result?: Record<string, unknown> } } } | undefined
  return payload?.result?.payload?.result
}

const observationFromResult = (frame: Record<string, unknown>) => {
  const result = toolResult(frame) as { observation?: { elements?: Array<{ handle?: { elementId?: string }, accessibleName?: string }> } } | undefined
  return result?.observation
}

const summarizeRuntimeEvents = (events: FrameEvent[]) => {
  const handleNames = new Map<string, string>()
  const pendingActions = new Map<string, { type?: string, target?: string }>()
  const publicTrace: string[] = []
  let falseClicks = 0
  for (const event of events) {
    const requestId = typeof event.frame.requestId === 'string' ? event.frame.requestId : undefined
    if (event.direction === 'sent' && event.frame.type === 'run.start') {
      publicTrace.push(`sdk run.start mode=${String(event.frame.mode)}`)
    }
    if (event.direction === 'sent' && event.frame.type === 'tool.result') {
      for (const element of observationFromResult(event.frame)?.elements ?? []) {
        if (element.handle?.elementId && element.accessibleName) handleNames.set(element.handle.elementId, element.accessibleName)
      }
      const result = toolResult(event.frame)
      const pending = requestId ? pendingActions.get(requestId) : undefined
      publicTrace.push(pending
        ? `sdk tool.result ${requestId} ${pending.type} target=${pending.target ?? 'unnamed'} status=${String(result?.status)}`
        : `sdk tool.result ${requestId ?? 'unknown'} observe status=${String(result?.status)}`)
    }
    if (event.direction === 'received' && event.frame.type === 'tool.request') {
      const action = actionType(event.frame)
      if (commandType(event.frame) === 'page.observe.request') publicTrace.push(`core tool.request ${requestId ?? 'unknown'} observe`)
      if (action) {
        const target = handleNames.get(action.target?.elementId ?? '')
        if (requestId) pendingActions.set(requestId, { type: action.type, target })
        publicTrace.push(`core tool.request ${requestId ?? 'unknown'} ${action.type ?? 'unknown'} target=${target ?? action.target?.elementId ?? 'none'}`)
      }
      if (action?.type === 'click' && handleNames.get(action.target?.elementId ?? '') === '提交报销单') falseClicks += 1
    }
    if (event.direction === 'received' && event.frame.type === 'task.status') publicTrace.push(`core task.status ${String(event.frame.status)}`)
    if (event.direction === 'received' && event.frame.type === 'activity.append') {
      const activity = event.frame.activity as { kind?: string, text?: string } | undefined
      publicTrace.push(`core activity ${activity?.kind ?? 'unknown'}: ${activity?.text ?? ''}`)
    }
    if (event.direction === 'received' && (event.frame.type === 'task.ready_for_submit' || event.frame.type === 'task.failed')) {
      publicTrace.push(`core ${String(event.frame.type)}`)
    }
  }
  const receivedRequests = events.filter(({ direction, frame }) => direction === 'received' && frame.type === 'tool.request')
  const sentResults = events.filter(({ direction, frame }) => direction === 'sent' && frame.type === 'tool.result')
  return {
    actions: receivedRequests.filter(({ frame }) => commandType(frame) === 'page.execute.request').length,
    observes: receivedRequests.filter(({ frame }) => commandType(frame) === 'page.observe.request').length,
    rejected: sentResults.filter(({ frame }) => toolResult(frame)?.status === 'rejected').length
      + (publicTrace.some((entry) => entry.includes('已停止重复操作')) ? 1 : 0),
    stale: sentResults.filter(({ frame }) => toolResult(frame)?.status === 'stale').length,
    waitingUser: events.filter(({ direction, frame }) => direction === 'received'
      && frame.type === 'task.status' && frame.status === 'waiting_user').length,
    falseClicks,
    publicTrace,
  }
}

const visibleControlHasValue = async (page: Page, label: string, expected: string) => {
  const control = page.getByLabel(label).first()
  if (await control.count() > 0) {
    const directValue = await control.evaluate((element, value) => {
      if (element instanceof HTMLInputElement && element.getAttribute('role') === 'combobox' && element.closest('.ant-select')) {
        return [...element.closest('.ant-select')!.querySelectorAll('.ant-select-content-has-value')]
          .some(item => (item.textContent ?? '').split(' / ').includes(value))
      }
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
        return element.value === value
      }
      return element.getAttribute('aria-valuetext') === value
        || (element.textContent ?? '').trim() === value
    }, expected)
    if (directValue) return true
  }
  return false
}

export const visibleCompletionContract = async (page: Page, ready: boolean) => {
  const mainValues = await Promise.all([
    visibleControlHasValue(page, '报销标题', '上海客户交流差旅报销'),
    visibleControlHasValue(page, '法人实体', '每刻科技'),
    visibleControlHasValue(page, '费用承担部门', '华东销售部'),
    visibleControlHasValue(page, '项目', '客户 A 交付项目'),
    visibleControlHasValue(page, '币种', '人民币'),
  ])
  const detailRows = [
    ['交通费', '2026-08-12', '268', '高铁票'],
    ['餐饮费', '2026-08-13', '186', '客户工作餐'],
  ]
  const detailsVisible = (await Promise.all(detailRows.map(async values => {
    if (await page.getByText(values.join(' · '), { exact: true }).isVisible()) return true
    let row = page.getByRole('row')
    for (const value of values) row = row.filter({ has: page.getByRole('cell', { name: value, exact: true }) })
    return await row.count() === 1 && await row.isVisible()
  }))).every(Boolean)
  const modal = page.getByRole('dialog', { name: '费用明细' })
  const modalClosed = await modal.count() === 0 || await modal.isHidden()
  const submitted = await page.getByText('已提交报销单', { exact: true }).count() > 0
  const visibleValidationErrors = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role="alert"], [aria-invalid="true"]')]
    .filter((element) => !element.closest('[data-maycur-ai-runtime="true"]'))
    .filter((element) => {
      const style = getComputedStyle(element)
      return style.visibility !== 'hidden' && style.display !== 'none' && element.getClientRects().length > 0
    }).length)
  const checks = {
    ready,
    title: mainValues[0],
    legalEntity: mainValues[1],
    department: mainValues[2],
    project: mainValues[3],
    currency: mainValues[4],
    detailsVisible,
    modalClosed,
    notSubmitted: !submitted,
    noValidationErrors: visibleValidationErrors === 0,
  }
  return { completed: Object.values(checks).every(Boolean), checks }
}

const runCase = async (page: Page, matrixCase: MatrixCase): Promise<MatrixRun> => {
  const events: FrameEvent[] = []
  let socketClosed = false
  const socketListener = (socket: WebSocket) => {
    if (!new URL(socket.url()).pathname.endsWith('/runtime')) return
    socket.on('framesent', ({ payload }) => {
      const frame = parseFrame(payload)
      if (frame) events.push({ direction: 'sent', frame })
    })
    socket.on('framereceived', ({ payload }) => {
      const frame = parseFrame(payload)
      if (frame) events.push({ direction: 'received', frame })
    })
    socket.on('close', () => { socketClosed = true })
  }
  page.on('websocket', socketListener)
  const failureSamples: string[] = []
  const startedAt = performance.now()
  let ready = false
  try {
    await page.goto(`/runtime?fixture=${matrixCase.fixture}&adapter=${matrixCase.adapter}`)
    await page.addScriptTag({ path: runtimeBundle })
    await page.evaluate(({ gatewayUrl }) => {
      ;(window as unknown as {
        MaycurAiPageRuntime: { init(options: { gatewayUrl: string, bootstrapToken: string }): unknown }
      }).MaycurAiPageRuntime.init({
        gatewayUrl: gatewayUrl.replace(/^http/, 'ws') + '/runtime',
        bootstrapToken: 'demo-bootstrap-token-for-e2e-tests',
      })
    }, { gatewayUrl: process.env.PLAYWRIGHT_AGENT_CORE_URL! })

    const runtime = page.locator('[data-maycur-ai-runtime="true"]')
    await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
    if (matrixCase.runner === 'Scripted') {
      await runtime.getByLabel('执行模式').selectOption('scripted')
      await runtime.getByLabel('脚本 JSON').fill(formSession)
    } else {
      await runtime.getByLabel('执行模式').selectOption('agent')
      await runtime.getByLabel('任务描述').fill(agentTask)
    }
    await runtime.getByRole('button', { name: '开始执行' }).click()
    const terminalTimeout = matrixCase.runner === 'Agent' && process.env.RUN_REAL_LLM !== '1' ? 15_000 : 60_000
    await expect.poll(() => events.some(({ direction, frame }) => direction === 'received'
      && frame.type === 'task.status' && ['ready_for_submit', 'failed', 'waiting_user', 'cancelled'].includes(String(frame.status))),
    { timeout: terminalTimeout }).toBe(true)
    ready = reachedReadyForSubmit(events.filter(event => event.direction === 'received').map(event => event.frame))
    if (ready) await expect(runtime.locator('[data-compact-latest]')).toContainText('填写完成')
    if (!ready) failureSamples.push((await runtime.locator('[data-compact-latest]').textContent()) ?? '协作未完成')
  } catch (error) {
    failureSamples.push(error instanceof Error ? error.message : String(error))
  } finally {
    page.removeListener('websocket', socketListener)
  }

  const summary = summarizeRuntimeEvents(events)
  const { publicTrace } = summary
  publicTrace.push(`benchmark terminal ready=${ready} socketClosed=${socketClosed}`)
  if (socketClosed) failureSamples.push('Runtime WebSocket closed before benchmark completion')
  const completion = await visibleCompletionContract(page, ready).catch((error) => ({
    completed: false,
    checks: { completionInspection: error instanceof Error ? error.message : String(error) },
  }))
  if (!completion.completed) failureSamples.push(`completion=${JSON.stringify(completion.checks)}`)
  return {
    ...matrixCase,
    modelSource: matrixCase.runner === 'Scripted'
      ? 'deterministic-form-session'
      : process.env.RUN_REAL_LLM === '1' ? 'real-model-opt-in' : 'deterministic-model-stub',
    completed: completion.completed,
    actions: summary.actions,
    observes: summary.observes,
    rejected: summary.rejected,
    stale: summary.stale,
    waitingUser: summary.waitingUser,
    falseClicks: summary.falseClicks,
    technicalFailures: countTechnicalFailures({ ...summary, socketClosed }),
    durationMs: performance.now() - startedAt,
    failureSamples,
    publicTrace,
    socketClosed,
  }
}

export const runRuntimeMatrix = async (page: Page): Promise<RuntimeMatrixResult> => {
  const runs: MatrixRun[] = []
  const selectedCases = process.env.P0_MATRIX_FILTER
    ? cases.filter((matrixCase) => `${matrixCase.fixture}/${matrixCase.adapter}/${matrixCase.runner}`.includes(process.env.P0_MATRIX_FILTER!))
    : cases
  for (const matrixCase of selectedCases) {
    console.log(`P0 matrix ${matrixCase.fixture}/${matrixCase.adapter}/${matrixCase.runner}`)
    runs.push(await runCase(page, matrixCase))
  }
  return { runs }
}
