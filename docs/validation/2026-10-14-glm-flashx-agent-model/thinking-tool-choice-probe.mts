// Real-provider probe: DeepSeek rejects a forced named tool_choice while thinking is enabled.
// Runs the production AgentDecisionInvoker so the wiring, not just the endpoint, is exercised.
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

const run = async (label: string, model: ChatOpenAI, toolChoice: string) => {
  try {
    const attempt = await new AgentDecisionInvoker(model, undefined, toolChoice).invoke(messages)
    console.log(JSON.stringify({ label, ok: !attempt.failure, stage: attempt.failure?.stage ?? null,
      kind: attempt.decision?.kind ?? null, actions: attempt.decision?.actions?.length ?? 0 }))
  } catch (error) {
    console.log(JSON.stringify({ label, ok: false, error: String(error).slice(0, 160) }))
  }
}

for (const [modelId, thinking] of [['deepseek-v4-flash', true], ['deepseek-v4-pro', true]] as const) {
  const forced = new ChatOpenAI({ temperature: 0, maxRetries: 0, ...agentModelProvider(modelId, thinking), modelKwargs: { ...(agentModelProvider(modelId, thinking).modelKwargs), thinking: { type: 'enabled' } } } as never)
  await run(`${modelId} thinking+forced`, forced, 'agent_decision')
  const auto = new ChatOpenAI({ temperature: 0, maxRetries: 0, ...agentModelProvider(modelId, thinking) } as never)
  await run(`${modelId} thinking+auto`, auto, 'auto')
}
