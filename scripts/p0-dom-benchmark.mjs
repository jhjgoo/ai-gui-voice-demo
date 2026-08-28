import { createServer } from 'node:http'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'

const telemetry = []
let toolCallSequence = 0
let activePlan
const taskIntents = () => [
  { kind: 'set', label: '报销标题', value: '上海客户交流差旅报销' },
  { kind: 'set', label: '法人实体', value: '每刻科技' },
  { kind: 'set', label: '费用承担部门', value: '华东销售部' },
  { kind: 'set', label: '项目', value: '客户 A 交付项目' },
  { kind: 'set', label: '币种', value: '人民币' },
  { kind: 'click', label: '添加费用明细' },
  { kind: 'set', label: '类型', value: '交通费' },
  { kind: 'set', label: '日期', value: '2026-08-12' },
  { kind: 'set', label: '金额', value: '268' },
  { kind: 'set', label: '说明', value: '高铁票' },
  { kind: 'click', label: '保存明细' },
  { kind: 'click', label: '添加费用明细' },
  { kind: 'set', label: '类型', value: '餐饮费' },
  { kind: 'set', label: '日期', value: '2026-08-13' },
  { kind: 'set', label: '金额', value: '186' },
  { kind: 'set', label: '说明', value: '客户工作餐' },
  { kind: 'click', label: '保存明细' },
]

const toolCall = (name, args) => ({
  id: `p0-tool-${++toolCallSequence}`,
  type: 'function',
  function: { name, arguments: JSON.stringify(args) },
})

const parseToolResult = (last) => {
  if (last?.role !== 'tool' || typeof last.content !== 'string') return undefined
  try { return JSON.parse(last.content) } catch { return undefined }
}

const nextPlannedCall = (messages) => {
  const last = messages.at(-1)
  const toolResult = parseToolResult(last)
  if (!messages.some((message) => message?.role === 'tool')) {
    activePlan = { index: 0, pending: undefined }
    return toolCall('observe_page', {})
  }
  if (!activePlan) activePlan = { index: 0, pending: undefined }
  if (toolResult?.status === 'rejected' && toolResult?.duplicate === true) return undefined
  if (activePlan.pending && toolResult?.status === 'succeeded') {
    activePlan.reobserveCount = 0
    if (activePlan.pending.completes) activePlan.index += 1
  }
  activePlan.pending = undefined
  const observation = toolResult?.observation
  const reobserve = () => {
    activePlan.reobserveCount = (activePlan.reobserveCount ?? 0) + 1
    return activePlan.reobserveCount <= 10 ? toolCall('observe_page', {}) : undefined
  }
  if (!observation?.elements) return reobserve()
  while (activePlan.index < taskIntents().length) {
    const intent = taskIntents()[activePlan.index]
    const exact = (name) => observation.elements.find((element) => element.accessibleName === name)
    const field = exact(intent.label) ?? observation.elements.find((element) => element.accessibleName?.startsWith(intent.label))
    if (intent.kind === 'click') {
      if (!field?.availableActions?.includes('click')) return reobserve()
      activePlan.pending = { completes: true }
      return toolCall('execute_page_action', { action: { type: 'click', target: field.handle }, reason: `点击${intent.label}` })
    }
    if (field?.value != null && String(field.value) === intent.value) {
      activePlan.index += 1
      continue
    }
    const directlyEditable = field?.role !== 'combobox' && (['input', 'textarea'].includes(field?.tagName)
      || field?.role === 'textbox' || field?.tagName === 'div' && field?.availableActions?.includes('input')
    )
    if (field?.availableActions?.includes('input') && directlyEditable) {
      activePlan.pending = { completes: true }
      return toolCall('execute_page_action', { action: { type: 'input', target: field.handle, value: intent.value }, reason: `填写${intent.label}` })
    }
    if (field?.availableActions?.includes('select')) {
      activePlan.pending = { completes: true }
      return toolCall('execute_page_action', { action: { type: 'select', target: field.handle, value: intent.value }, reason: `选择${intent.label}` })
    }
    const choice = exact(intent.value)
    if (choice?.availableActions?.includes('click')) {
      activePlan.pending = { completes: true }
      return toolCall('execute_page_action', { action: { type: 'click', target: choice.handle }, reason: `选择${intent.value}` })
    }
    if (field?.availableActions?.includes('click')) {
      activePlan.pending = { completes: false }
      return toolCall('execute_page_action', { action: { type: 'click', target: field.handle }, reason: `展开${intent.label}` })
    }
    return reobserve()
  }
  return undefined
}
const modelStub = createServer((request, response) => {
  let raw = ''
  request.setEncoding('utf8')
  request.on('data', (chunk) => { raw += chunk })
  request.on('end', () => {
    let body = {}
    try { body = JSON.parse(raw) } catch {}
    const messages = Array.isArray(body.messages) ? body.messages : []
    const last = messages.at(-1)
    const plannedCall = nextPlannedCall(messages)
    const toolCalls = plannedCall ? [plannedCall] : []
    const invocation = {
      sequence: telemetry.length + 1,
      path: request.url,
      lastMessage: last ? {
        role: last.role,
        toolCallId: last.tool_call_id,
        contentType: typeof last.content,
        toolResultStatus: parseToolResult(last)?.status,
      } : null,
      toolNames: Array.isArray(body.tools) ? body.tools.map((tool) => tool?.function?.name).filter(Boolean) : [],
      returned: { finish: toolCalls.length ? 'tool_calls' : 'stop', toolCalls: toolCalls.map((call) => call.function) },
    }
    telemetry.push(invocation)
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({
      id: `p0-stub-${invocation.sequence}`,
      object: 'chat.completion',
      created: 0,
      model: body.model ?? 'p0-deterministic-stub',
      choices: [{
        index: 0,
        message: { role: 'assistant', content: toolCalls.length ? null : '页面任务尚未完成。', tool_calls: toolCalls },
        finish_reason: toolCalls.length ? 'tool_calls' : 'stop',
      }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }))
  })
})
await new Promise((resolve, reject) => {
  modelStub.once('error', reject)
  modelStub.listen(0, '127.0.0.1', resolve)
})
const address = modelStub.address()
if (!address || typeof address === 'string') throw new Error('Could not allocate deterministic model stub port')

const reportPath = 'test-results/p0-dom-benchmark.json'
if (existsSync(reportPath)) unlinkSync(reportPath)
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const child = spawn(npmCommand, [
  'run', 'test:e2e', '--', 'tests/e2e/p0-dom-benchmark.spec.ts', '--workers=1',
], {
  cwd: process.cwd(),
  env: process.env.RUN_REAL_LLM === '1' ? process.env : {
      ...process.env,
      OPENAI_API_KEY: 'p0-local-stub-key',
      OPENAI_BASE_URL: `http://127.0.0.1:${address.port}/v1`,
      P0_MODEL_STUB: '1',
    },
})
let childStdout = ''
let childStderr = ''
child.stdout.setEncoding('utf8')
child.stderr.setEncoding('utf8')
child.stdout.on('data', (chunk) => { childStdout += chunk })
child.stderr.on('data', (chunk) => { childStderr += chunk })
const childStatus = await new Promise((resolve, reject) => {
  child.once('error', reject)
  child.once('close', resolve)
})
modelStub.close()

if (!existsSync(reportPath)) {
  process.stderr.write(childStdout)
  process.stderr.write(childStderr)
  process.stderr.write('P0 benchmark did not produce test-results/p0-dom-benchmark.json\n')
  process.exit(typeof childStatus === 'number' ? childStatus : 1)
}

const report = JSON.parse(readFileSync(reportPath, 'utf8'))
report.modelStubTelemetry = telemetry
report.modelStubObserved = telemetry.length > 0
const reportText = `${JSON.stringify(report, null, 2)}\n`
writeFileSync(reportPath, reportText)
process.stdout.write(reportText)

if (report?.thresholds?.passed !== true || childStatus !== 0) process.exit(1)
