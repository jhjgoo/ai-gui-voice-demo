import { describe, expect, it, vi } from 'vitest'
import { createAssistantMessageEventStream, type AssistantMessage, type Model } from '@mariozechner/pi-ai'
import type { StreamFn } from '@mariozechner/pi-agent-core'
import { AgentCore } from '../src/server/agent.js'
import { ModelObserver } from '../src/server/model-observer.js'
import { compactPiContextMessages, piAgentSystemPrompt, runPiAgent } from '../src/server/pi-agent-runner.js'
import { SkillRegistry } from '../src/server/skill-registry.js'
import { resolve } from 'node:path'

const testModel: Model<'openai-completions'> = {
  id: 'deepseek-v4-flash',
  name: 'deepseek-v4-flash',
  api: 'openai-completions',
  provider: 'deepseek',
  baseUrl: 'https://api.deepseek.com/v1',
  reasoning: false,
  input: ['text'],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 128_000,
  maxTokens: 4_096,
}

const makeStream = (message: AssistantMessage) => {
  const stream = createAssistantMessageEventStream()
  queueMicrotask(() => {
    stream.push({ type: 'start', partial: message })
    stream.push({ type: 'done', reason: message.stopReason as 'stop' | 'length' | 'toolUse', message })
  })
  return stream
}

const assistantToolCall = (id: string, name: string, args: Record<string, unknown>, cacheRead = 0): AssistantMessage => ({
  role: 'assistant',
  content: [{ type: 'toolCall', id, name, arguments: args }],
  api: 'openai-completions',
  provider: 'deepseek',
  model: 'deepseek-v4-flash',
  stopReason: 'toolUse',
  timestamp: Date.now(),
  usage: {
    input: 500,
    cacheRead,
    cacheWrite: 0,
    output: 35,
    totalTokens: 535 + cacheRead,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  },
})

describe('pi-agent-runner', () => {
  it('keeps piAgentSystemPrompt free of hardcoded business words and legacy memory fields', () => {
    expect(piAgentSystemPrompt).not.toMatch(/差旅|报销|发票|票据|金额|币种|法人实体|收款账户/)
    expect(piAgentSystemPrompt).not.toMatch(/evaluationPreviousGoal|nextGoal|agent_decision/)
  })

  it('executes native multi-tool loop (load_skill -> execute_page_actions -> finish_task) and compacts old DOM snapshots', async () => {
    const seenContexts: Array<{ systemPrompt?: string; messageCount: number; texts: string[] }> = []
    let step = 0
    const streamFn: StreamFn = (_model, context) => {
      step += 1
      seenContexts.push({
        systemPrompt: context.systemPrompt,
        messageCount: context.messages.length,
        texts: context.messages.map((m) => typeof m.content === 'string' ? m.content : JSON.stringify(m.content)),
      })
      if (step === 1) {
        return makeStream(assistantToolCall('tc-1', 'load_skill', { name: 'travel-expense-estimation' }))
      }
      if (step === 2) {
        return makeStream(assistantToolCall('tc-2', 'execute_page_actions', {
          actions: [{ type: 'click', target: 'e1' }],
        }, 1200))
      }
      return makeStream(assistantToolCall('tc-3', 'finish_task', {
        kind: 'ready_for_submit',
        message: '已完成填写',
      }, 1500))
    }

    const executeActions = vi.fn(async () => ({
      summary: { status: 'succeeded', executed: 1 },
      browserState: { pageRevision: 2, elements: [{ id: 'e2', label: '新鲜元素' }] },
    }))
    const finishTask = vi.fn(async () => ({
      summary: { status: 'ready_for_submit' },
      terminate: true,
    }))

    await runPiAgent({
      modelConfig: { model: testModel, apiKey: 'test-key', thinkingLevel: 'off', onPayload: (p) => p },
      taskMessage: '用户任务：帮我估算并填写出差申请',
      sessionId: 'pi-test-session',
      maxTurns: 10,
      skillRegistry: new SkillRegistry(resolve(process.cwd(), 'skills')),
      streamFn,
      handlers: {
        getInitialBrowserState: () => ({ pageRevision: 1, elements: [{ id: 'e1', label: '初始超大DOM标记' }] }),
        executeActions,
        inspectScope: vi.fn(async () => ({ summary: { status: 'succeeded' } })),
        askUser: vi.fn(async () => ({ summary: { status: 'waiting_user' }, terminate: true })),
        waitPage: vi.fn(async () => ({ summary: { status: 'succeeded' } })),
        finishTask,
      },
    })

    expect(step).toBe(3)
    expect(executeActions).toHaveBeenCalledWith([{ type: 'click', target: 'e1' }])
    expect(finishTask).toHaveBeenCalledWith('ready_for_submit', '已完成填写')
    // Turn 1 systemPrompt contains compact skill catalog, not skill body
    expect(seenContexts[0]!.systemPrompt).toContain('travel-expense-estimation')
    expect(seenContexts[0]!.systemPrompt).not.toContain('一线城市')
    // Turn 2 receives loaded skill body in toolResult
    expect(seenContexts[1]!.texts.join('\n')).toContain('一线城市')
    // Turn 3 keeps messages[0] (task) immutable and folds messages[1] (initial browserState) while keeping latest browserState from turn 2
    expect(seenContexts[2]!.texts[0]).toContain('用户任务：帮我估算并填写出差申请')
    expect(seenContexts[2]!.texts[1]).not.toContain('初始超大DOM标记')
    expect(seenContexts[2]!.texts.join('\n')).toContain('新鲜元素')
  })

  it('folds older snapshot toolResults while keeping messages[0] immutable and preserving the latest snapshot', () => {
    const compacted = compactPiContextMessages([
      { role: 'user', content: '任务', timestamp: 1 },
      { role: 'user', content: '当前页面状态：\n{"old":true}', timestamp: 2 },
      {
        role: 'toolResult',
        toolCallId: 'c1',
        toolName: 'execute_page_actions',
        content: [{ type: 'text', text: '{"result":{"ok":1},"browserState":{"rev":1}}' }],
        details: { hasBrowserState: true, summaryText: '{"ok":1}' },
        isError: false,
        timestamp: 3,
      },
      {
        role: 'toolResult',
        toolCallId: 'c2',
        toolName: 'execute_page_actions',
        content: [{ type: 'text', text: '{"result":{"ok":2},"browserState":{"rev":2}}' }],
        details: { hasBrowserState: true, summaryText: '{"ok":2}' },
        isError: false,
        timestamp: 4,
      },
    ])
    expect(compacted[0]).toMatchObject({ content: '任务' })
    expect(compacted[1]).toMatchObject({ content: '（初始页面快照已由后续最新观察取代）' })
    expect((compacted[2] as { content: Array<{ text: string }> }).content[0]!.text).toBe('{"ok":1}')
    expect((compacted[3] as { content: Array<{ text: string }> }).content[0]!.text).toContain('"rev":2')
  })

  it('drives AgentCore end-to-end through pi-agent-core with load_skill and native actions', async () => {
    const obs = {
      page: {
        runtimeId: 'r1', documentId: 'doc-1', observationId: 'obs-1', pageRevision: 1,
        url: 'https://example.test/travel', title: '差旅申请',
      },
      state: 'ready' as const,
      content: '新建差旅申请',
      elements: [{
        handle: { documentId: 'doc-1', observationId: 'obs-1', pageRevision: 1, elementId: 'el-amount' },
        tagName: 'input', role: 'textbox', accessibleName: '预计消费金额',
        availableActions: ['input' as const], value: '',
      }],
      validationErrors: [],
    }
    let step = 0
    const streamFn: StreamFn = () => {
      step += 1
      if (step === 1) return makeStream(assistantToolCall('c1', 'load_skill', { name: 'travel-expense-estimation' }))
      if (step === 2) {
        return makeStream(assistantToolCall('c2', 'ask_user', {
          questionId: 'est-amount',
          question: '预计消费金额建议按以下标准预估，请选择或自行填写：',
          options: [
            { id: 'rail', label: '2200', description: '高铁往返1200+住宿600+餐补360', recommended: true },
            { id: 'zero', label: '0', description: '暂不预估' },
          ],
          allowFreeText: true,
        }))
      }
      return makeStream(assistantToolCall('c3', 'finish_task', { kind: 'waiting_user', message: 'done' }))
    }
    const questions: unknown[] = []
    const activities: string[] = []
    const core = new AgentCore({ piStreamFn: streamFn, skillRegistry: new SkillRegistry(resolve(process.cwd(), 'skills')) })
    let context!: ReturnType<AgentCore['createRun']>
    context = core.createRun('pi-core-e2e', (event) => {
      if (event.type !== 'tool.request') return
      queueMicrotask(() => context.gateway.resolve({
        protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: obs } },
      }))
    }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, '帮我新建差旅申请', (t) => activities.push(t), undefined, undefined, undefined, (q) => {
      questions.push(q)
      return true
    })

    await core.run(context)

    expect(step).toBe(2)
    expect(context.waitingForUser).toBe(true)
    expect(activities.some((a) => a.includes('travel-expense-estimation'))).toBe(true)
    expect(questions).toHaveLength(1)
    expect(questions[0]).toMatchObject({
      questionId: 'est-amount',
      options: [
        { id: 'rail', label: '2200', recommended: true },
        { id: 'zero', label: '0' },
      ],
    })
  })

  it('emits Langfuse tool spans and agent root span for pi-agent tool calls', async () => {
    vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
    vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
    const observer = new ModelObserver({ traceId: 'pi-tool-spans', model: 'deepseek-v4-flash', filePath: false, capturePrompts: true, fetch: fetchMock })
    let step = 0
    const streamFn: StreamFn = () => {
      step += 1
      if (step === 1) return makeStream(assistantToolCall('t1', 'load_skill', { name: 'travel-expense-estimation' }))
      return makeStream(assistantToolCall('t2', 'finish_task', { kind: 'ready_for_submit', message: '完成' }))
    }
    try {
      await runPiAgent({
        modelConfig: { model: testModel, apiKey: 'k', thinkingLevel: 'off', onPayload: (p) => p },
        taskMessage: '用户任务：差旅',
        sessionId: 'pi-spans-session',
        maxTurns: 5,
        skillRegistry: new SkillRegistry(resolve(process.cwd(), 'skills')),
        observer,
        streamFn,
        handlers: {
          getInitialBrowserState: () => ({ pageRevision: 1, elements: [] }),
          executeActions: vi.fn(async () => ({ summary: { status: 'succeeded' } })),
          inspectScope: vi.fn(async () => ({ summary: { status: 'succeeded' } })),
          askUser: vi.fn(async () => ({ summary: { status: 'waiting_user' }, terminate: true })),
          waitPage: vi.fn(async () => ({ summary: { status: 'succeeded' } })),
          finishTask: vi.fn(async () => ({ summary: { status: 'ready_for_submit' }, terminate: true })),
        },
      })
      observer.finish({ input: { mode: 'agent' }, output: { outcome: 'ready_for_submit' } })
      await observer.flush()
      const spans = fetchMock.mock.calls.flatMap(([, init]) =>
        JSON.parse(String((init as RequestInit | undefined)?.body)).resourceSpans[0].scopeSpans[0].spans as Array<{ name: string; attributes: Array<{ key: string; value: { stringValue?: string } }> }>)
      const byName = new Map(spans.map((s) => [s.name, Object.fromEntries(s.attributes.map((a) => [a.key, a.value.stringValue]))]))
      expect(byName.get('maycur-agent-run')?.['langfuse.observation.type']).toBe('agent')
      expect(byName.get('tool.load_skill')?.['langfuse.observation.type']).toBe('tool')
      expect(byName.get('tool.finish_task')?.['langfuse.observation.type']).toBe('tool')
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
