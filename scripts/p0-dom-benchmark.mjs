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

const parseMessageJson = (message) => {
  const raw = typeof message?.content === 'string'
    ? message.content
    : Array.isArray(message?.content)
      ? message.content.map(part => (typeof part?.text === 'string' ? part.text : '')).join('\n')
      : ''
  const start = raw.indexOf('{')
  if (start < 0) return undefined
  try { return JSON.parse(raw.slice(start)) } catch { return undefined }
}

const nextPlannedCall = (messages, useNativeTools) => {
  const lastPayload = parseMessageJson(messages.at(-1))
  const observation = lastPayload?.browserState ?? (lastPayload?.elements ? lastPayload : undefined)
  const decision = (kind, actions = [], message = '') => {
    if (useNativeTools) {
      if (kind === 'actions') return toolCall('execute_page_actions', { actions })
      return toolCall('finish_task', { kind, message })
    }
    return toolCall('agent_decision', {
      evaluationPreviousGoal: '根据当前页面与动作结果核对',
      memory: `P0 固定夹具步骤 ${activePlan?.index ?? 0}`,
      nextGoal: kind === 'actions' ? '继续填写当前任务' : '',
      kind, actions, message, scopeIds: [], target: '',
      questionId: '', question: '', options: [], allowFreeText: false,
    })
  }
  if (!observation?.elements) return decision('waiting_user', [], '没有当前页面观察')
  if (activePlan?.documentId !== observation.page.documentId) {
    activePlan = { documentId: observation.page.documentId, index: 0 }
  }
  const toolOutcome = lastPayload?.result ?? lastPayload
  const results = useNativeTools
    ? (Array.isArray(toolOutcome?.results) ? toolOutcome.results : toolOutcome?.status ? [{ status: toolOutcome.status }] : [])
    : (lastPayload.agentHistory?.at(-1)?.entries?.filter(entry => entry.type === 'action.result') ?? [])
  if (activePlan.pending) {
    if (!results.length || results.some(result => result.status !== 'succeeded')) {
      return decision('waiting_user', [], '上一步动作未成功')
    }
    if (activePlan.pending.completes) activePlan.index += 1
    activePlan.pending = undefined
  }
  const act = (type, target, value = '', completes = true) => {
    activePlan.pending = { completes }
    if (useNativeTools) {
      return decision('actions', [{
        type,
        target: target.id,
        ...(value ? { value } : {}),
        reason: `P0 固定任务操作 ${target.name}`,
      }])
    }
    return decision('actions', [{
      type, target: target.id, value, direction: '', amount: 0, key: '',
      reason: `P0 固定任务操作 ${target.name}`,
    }])
  }
  const exact = name => observation.elements.find(element => element.name === name && element.actions.includes('click'))
  while (activePlan.index < taskIntents().length) {
    const intent = taskIntents()[activePlan.index]
    const fields = observation.elements.filter(element => element.name === intent.label)
    const field = fields.find(element => element.actions.includes('select') || element.actions.includes('input'))
      ?? fields.find(element => element.role === 'combobox')
      ?? exact(intent.label)
    if (intent.kind === 'click') {
      if (field?.actions.includes('click')) return act('click', field)
      const detailsTab = observation.elements.find(element => element.role === 'tab' && element.name === '费用明细')
      if (intent.label === '添加费用明细' && detailsTab) return act('click', detailsTab, '', false)
      return decision('waiting_user', [], `未找到 ${intent.label}`)
    }
    if (field?.value != null && String(field.value) === intent.value) {
      activePlan.index += 1
      continue
    }
    if (field?.actions.includes('select')) return act('select', field, intent.value)
    if (field?.actions.includes('input') && field.role !== 'combobox') {
      return act('input', field, intent.value)
    }
    const choice = exact(intent.value)
    if (choice?.actions.includes('click')) return act('click', choice)
    const category = intent.label === '项目' ? exact('客户') : undefined
    if (category?.actions.includes('click')) return act('click', category, '', false)
    if (field?.actions.includes('click')) {
      return act('click', field, '', false)
    }
    return decision('waiting_user', [], `未找到 ${intent.label} 的操作入口`)
  }
  return decision('ready_for_submit', [], '固定任务动作结束，请核对页面')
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
    const toolNames = Array.isArray(body.tools) ? body.tools.map((tool) => tool?.function?.name).filter(Boolean) : []
    const useNativeTools = toolNames.includes('execute_page_actions')
    const plannedCall = nextPlannedCall(messages, useNativeTools)
    const toolCalls = plannedCall ? [plannedCall] : []
    const invocation = {
      sequence: telemetry.length + 1,
      path: request.url,
      lastMessage: last ? {
        role: last.role,
        toolCallId: last.tool_call_id,
        contentType: typeof last.content,
        toolResultStatus: parseMessageJson(last)?.status,
      } : null,
      toolNames,
      returned: { finish: toolCalls.length ? 'tool_calls' : 'stop', toolCalls: toolCalls.map((call) => call.function) },
    }
    telemetry.push(invocation)
    if (body.stream) {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
      const chunkBase = {
        id: `p0-stub-${invocation.sequence}`,
        object: 'chat.completion.chunk',
        created: 0,
        model: body.model ?? 'p0-deterministic-stub',
      }
      const delta = toolCalls.length
        ? { role: 'assistant', tool_calls: toolCalls.map((call, index) => ({ index, ...call })) }
        : { role: 'assistant', content: '页面任务尚未完成。' }
      response.write(`data: ${JSON.stringify({ ...chunkBase, choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`)
      response.write(`data: ${JSON.stringify({
        ...chunkBase,
        choices: [{ index: 0, delta: {}, finish_reason: toolCalls.length ? 'tool_calls' : 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      })}\n\n`)
      response.write('data: [DONE]\n\n')
      response.end()
      return
    }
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
child.stdout.setEncoding('utf8')
child.stderr.setEncoding('utf8')
child.stdout.on('data', (chunk) => process.stderr.write(chunk))
child.stderr.on('data', (chunk) => process.stderr.write(chunk))
const childStatus = await new Promise((resolve, reject) => {
  child.once('error', reject)
  child.once('close', resolve)
})
modelStub.close()

if (!existsSync(reportPath)) {
  process.stderr.write('P0 benchmark did not produce test-results/p0-dom-benchmark.json\n')
  process.exit(1)
}

const report = JSON.parse(readFileSync(reportPath, 'utf8'))
report.modelStubTelemetry = telemetry
report.modelStubObserved = telemetry.length > 0
const reportText = `${JSON.stringify(report, null, 2)}\n`
writeFileSync(reportPath, reportText)
process.stdout.write(reportText)

if (report?.thresholds?.passed !== true || childStatus !== 0) process.exit(1)
