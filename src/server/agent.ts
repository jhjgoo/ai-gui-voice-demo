import { ChatOpenAI } from '@langchain/openai'
import { createAgent, tool } from 'langchain'
import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { z } from 'zod'
import {
  pageActionSchema,
  type FormSession,
  type PageAction,
  type PageActionResult,
  type PageObservation,
  type ToolMessage,
} from '../shared/protocol.js'
import { ClientToolGateway, type ToolCommand, type ToolResult } from './tool-gateway.js'

export const MAX_AGENT_STEPS = 40

export type AgentEvent =
  | { type: 'task.started'; sessionId: string }
  | { type: 'tool.request'; message: ToolMessage }
  | { type: 'tool.result'; message: ToolMessage }
  | { type: 'task.ready_for_submit'; sessionId: string }
  | { type: 'task.failed'; sessionId: string; message: string }

export interface RunContext {
  session: FormSession
  gateway: ClientToolGateway
  emit: (event: AgentEvent) => void
  steps: number
  terminal: boolean
}

export type AgentCoreOptions = {
  mode?: 'model' | 'scripted'
  model?: BaseChatModel
  toolTimeoutMs?: number
  maxSteps?: number
}

const systemPrompt = `你是费用报销单的页面协作 Agent。必须先观察页面，再定位元素。
先填主表；每条费用明细必须依次打开 Modal、填写、保存后才处理下一条。
绝不能提交、审批、付款、删除或发送。遇到 stale 必须重新观察；遇到 uncertain 必须停止。
当所有信息已经在页面回读确认后，结束本次任务，等待用户原生提交。`

class TerminalAgentError extends Error {}

const actionSchema = z.object({ action: pageActionSchema })

const resultText = (result: unknown) => JSON.stringify(result)

const currentObservation = (result: { status: string; observation: PageObservation | null }) => {
  if (!result.observation) throw new TerminalAgentError('页面未返回可继续执行的观察结果')
  return result.observation
}

const elementFor = (observation: PageObservation, fieldCode: string, name: string) => {
  const element = observation.elements.find((item) => item.fieldBinding?.fieldCode === fieldCode)
    ?? observation.elements.find((item) => item.name === name)
  if (!element) throw new TerminalAgentError(`页面中找不到 ${name}`)
  return element
}

export class AgentCore {
  constructor(private readonly options: AgentCoreOptions = {}) {}

  createRun(session: FormSession, emit: (event: AgentEvent) => void): RunContext {
    return {
      session,
      emit,
      gateway: new ClientToolGateway(this.options.toolTimeoutMs),
      steps: 0,
      terminal: false,
    }
  }

  async run(context: RunContext): Promise<void> {
    context.emit({ type: 'task.started', sessionId: context.session.sessionId })
    try {
      if (this.mode() === 'scripted') await this.runScripted(context)
      else await this.runLangChain(context)

      if (!context.terminal) {
        context.terminal = true
        context.emit({ type: 'task.ready_for_submit', sessionId: context.session.sessionId })
      }
    } catch (error) {
      if (!context.terminal) {
        context.terminal = true
        context.emit({
          type: 'task.failed',
          sessionId: context.session.sessionId,
          message: error instanceof Error ? error.message : 'Agent execution failed',
        })
      }
    }
  }

  private mode(): 'model' | 'scripted' {
    if (!this.options.mode && process.env.DEMO_MODEL === 'scripted') {
      if (process.env.NODE_ENV !== 'test') {
        throw new TerminalAgentError('DEMO_MODEL=scripted 仅允许在 NODE_ENV=test 下使用')
      }
      return 'scripted'
    }
    return this.options.mode ?? 'model'
  }

  private emitNext(context: RunContext): void {
    const [message] = context.gateway.drain(context.session.sessionId)
    if (message) context.emit({ type: 'tool.request', message })
  }

  private maxSteps(): number {
    return this.options.maxSteps ?? MAX_AGENT_STEPS
  }

  private async request(
    context: RunContext,
    command: ToolCommand,
    priority = false,
  ): Promise<ToolResult> {
    if (context.terminal) throw new TerminalAgentError('本次执行已经结束')
    context.steps += 1
    if (context.steps > this.maxSteps()) this.fail(context, `超过最大执行步数 ${this.maxSteps()}`)

    const pending = context.gateway.request(context.session.sessionId, command, priority)
    this.emitNext(context)
    let result
    try {
      result = await pending
    } catch (error) {
      this.fail(context, error instanceof Error ? error.message : '页面工具调用超时')
    }
    if (command.type === 'page.observe.request' && result.status === 'failed') this.fail(context, result.message)
    if (command.type === 'page.execute.request' && result.status === 'uncertain') this.fail(context, result.message)
    if (command.type === 'page.execute.request' && result.status === 'blocked') this.ready(context)
    if (command.type === 'page.execute.request' && result.status === 'stale') {
      const observation = await this.request(context, {
        type: 'page.observe.request', payload: {},
      }, true)
      if (observation.status !== 'succeeded') this.fail(context, observation.message)
      return { ...result, observation: observation.observation }
    }
    if (!context.terminal) this.emitNext(context)
    return result
  }

  private fail(context: RunContext, message: string): never {
    if (!context.terminal) {
      context.terminal = true
      context.gateway.abort(context.session.sessionId, new TerminalAgentError(message))
      context.emit({ type: 'task.failed', sessionId: context.session.sessionId, message })
    }
    throw new TerminalAgentError(message)
  }

  private ready(context: RunContext): void {
    if (!context.terminal) {
      context.terminal = true
      context.gateway.abort(context.session.sessionId, new TerminalAgentError('本次执行已经结束'))
      context.emit({ type: 'task.ready_for_submit', sessionId: context.session.sessionId })
    }
  }

  private async observe(context: RunContext) {
    const result = await this.request(context, { type: 'page.observe.request', payload: {} })
    if (result.status !== 'succeeded') throw new TerminalAgentError(result.message)
    return result.observation
  }

  private execute(context: RunContext, action: PageAction): Promise<PageActionResult> {
    return this.request(context, { type: 'page.execute.request', payload: { action } }) as Promise<PageActionResult>
  }

  private async runScripted(context: RunContext): Promise<void> {
    let observation = await this.observe(context)
    const perform = async (
      fieldCode: string,
      name: string,
      type: 'click' | 'input' | 'select',
      value?: string,
    ) => {
      const runAction = async () => this.execute(context, type === 'click'
        ? { type, target: elementFor(observation, fieldCode, name).handle }
        : { type, target: elementFor(observation, fieldCode, name).handle, value: value! })
      let result = await runAction()
      if (result.status === 'stale') {
        observation = await this.observe(context)
        result = await runAction()
      }
      if (result.status === 'uncertain') throw new TerminalAgentError(result.message)
      if (result.status === 'blocked') return result
      if (result.status !== 'succeeded') throw new TerminalAgentError(result.message)
      observation = currentObservation(result)
      return result
    }

    const mainFields: Array<[string, string, 'input' | 'select']> = [
      ['expense_title', '报销标题', 'input'],
      ['legal_entity', '法人实体', 'select'],
      ['expense_department', '费用承担部门', 'select'],
      ['project', '项目', 'select'],
      ['currency', '币种', 'select'],
    ]
    for (const [fieldCode, name, type] of mainFields) {
      const value = context.session.fields.find((field) => field.fieldCode === fieldCode)?.value
      if (typeof value !== 'string') throw new TerminalAgentError(`缺少 ${fieldCode} 的字符串值`)
      await perform(fieldCode, name, type, value)
    }

    const details = context.session.subforms.find((item) => item.subformCode === 'expense_details')?.rows ?? []
    for (const detail of details) {
      await perform('add_detail', '添加费用明细', 'click')
      for (const [fieldCode, name, type] of [
        ['expense_type', '类型', 'select'],
        ['expense_date', '日期', 'input'],
        ['amount', '金额', 'input'],
        ['description', '说明', 'input'],
      ] as const) {
        const value = detail.fields.find((field) => field.fieldCode === fieldCode)?.value
        if (typeof value !== 'string' && typeof value !== 'number') throw new TerminalAgentError(`缺少 ${fieldCode} 的值`)
        await perform(fieldCode, name, type, String(value))
      }
      await perform('save_detail', '保存明细', 'click')
    }

    // Test-only scripted mode deliberately probes the runtime's Safety Gateway.
    const submit = await perform('submit', '提交报销单', 'click')
    if (submit?.status !== 'blocked') throw new TerminalAgentError('提交安全拦截未生效')
  }

  private async runLangChain(context: RunContext): Promise<void> {
    const observePage = tool(async () => resultText(await this.request(context, {
      type: 'page.observe.request', payload: {},
    })), {
      name: 'observe_page',
      description: '观察当前页面，并返回当前可用元素及其临时句柄。',
      schema: z.object({}).strict(),
    })
    const executePageAction = tool(async ({ action }) => resultText(await this.request(context, {
      type: 'page.execute.request', payload: { action },
    })), {
      name: 'execute_page_action',
      description: '执行一个页面原子动作。每次动作后都会返回新的页面观察结果。',
      schema: actionSchema,
    })
    const agent = createAgent({
      model: this.model(),
      tools: [observePage, executePageAction],
      systemPrompt,
    })
    await agent.invoke({
      messages: [{ role: 'user', content: `执行已确认的 FormSession：${JSON.stringify(context.session)}` }],
    }, { recursionLimit: this.maxSteps() * 3 })
  }

  private model(): BaseChatModel {
    if (this.options.model) return this.options.model
    const apiKey = process.env.OPENAI_API_KEY
    const model = process.env.OPENAI_MODEL
    if (!apiKey || !model) throw new TerminalAgentError('需要同时设置 OPENAI_API_KEY 和 OPENAI_MODEL')
    return new ChatOpenAI({ apiKey, model })
  }
}
