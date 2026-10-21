import { ChatOpenAI } from '@langchain/openai'
import { HumanMessage, SystemMessage } from '@langchain/core/messages'
import { AgentDecisionInvoker } from '../../../src/server/agent-decision-invoker.js'
import { agentModelProvider, systemPrompt } from '../../../src/server/agent.js'

const projection = {
  agentState: { userRequest: '用户任务：把标题填写为季度计划', step: { current: 1, max: 40, remaining: 40 } },
  agentHistory: [],
  browserState: {
    page: { url: 'https://example.invalid/form', title: 'Synthetic form', revision: 1, documentId: 'document-1', observationId: 'observation-1' },
    state: 'ready', content: 'Synthetic form', elements: [{ id: 'e1', role: 'input', name: '标题', value: '', actions: ['input'], source: 'native' }],
  },
}
const messages = [new SystemMessage(systemPrompt), new HumanMessage(JSON.stringify(projection))]
const started = Date.now()
for (const toolChoice of ['auto', 'agent_decision']) {
  const model = new ChatOpenAI({ temperature: 0, maxRetries: 0, ...agentModelProvider('glm-5.3-flashx', true) } as never)
  try {
    const attempt = await new AgentDecisionInvoker(model, undefined, toolChoice).invoke(messages)
    console.log(JSON.stringify({ model: 'glm-5.3-flashx', toolChoice, ok: !attempt.failure, kind: attempt.decision?.kind ?? null,
      actions: attempt.decision?.actions?.length ?? 0, ms: Date.now() - started,
      stage: attempt.failure?.stage ?? null, message: attempt.failure?.message?.slice(0, 200) ?? null,
      issuePaths: attempt.failure?.issuePaths?.slice(0, 6) ?? null,
      rawArgs: attempt.failure?.rawArguments?.slice(0, 200) ?? null }))
  } catch (error) { console.log(JSON.stringify({ model: 'glm-5.3-flashx', toolChoice, ok: false, error: String(error).slice(0, 140) })) }
}
