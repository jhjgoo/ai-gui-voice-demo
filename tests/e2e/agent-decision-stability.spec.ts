import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import type { BaseMessage } from '@langchain/core/messages'
import { createAgentServer } from '../../src/server/server.js'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })
const runtimeBundle = resolve(process.cwd(), 'dist/ai-page-runtime.iife.js')
const empty = { message: '', target: '', questionId: '', question: '', options: [], allowFreeText: false }
const ready = () => JSON.stringify({ evaluationPreviousGoal: 'success', memory: '已完成', nextGoal: '', kind: 'ready_for_submit', actions: [], ...empty, message: '请检查后提交' })
const waiting = () => JSON.stringify({ evaluationPreviousGoal: 'uncertain', memory: '需要用户确认', nextGoal: '', kind: 'waiting_user', actions: [], ...empty, message: '请检查页面后继续' })
const actions = (ids: string[]) => JSON.stringify({ evaluationPreviousGoal: 'success', memory: '开始处理', nextGoal: '继续', kind: 'actions', ...empty, actions: ids.map((target, i) => ({ type: 'click', target, value: '', direction: '', amount: 0, key: '', reason: `打开字段${i + 1}` })) })
const toolCall = (args: string, id: string) => {
  let value: unknown = args
  try { value = JSON.parse(args) } catch { /* keep malformed provider arguments as a string */ }
  return { tool_calls: [{ name: 'agent_decision', id, args: value }] }
}

const projection = (messages: BaseMessage[]): Record<string, any> => {
  const content = messages.at(-1)?.content
  if (typeof content !== 'string') return {}
  try { return JSON.parse(content) as Record<string, any> } catch { return {} }
}

const startServer = async (responses: unknown[]) => {
  process.env.DEMO_RUNTIME_AUTH = 'disabled'; process.env.DEMO_ALLOW_ANY_ORIGIN = '1'
  let calls = 0
  const model = { bindTools: () => ({ invoke: async (messages: BaseMessage[]) => { calls += 1; const response = responses.shift(); return typeof response === 'function' ? response(messages) : response } }) }
  const server = createAgentServer({ model: model as never, validateBootstrapToken: () => true, toolTimeoutMs: 2_000 })
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('Injected server did not bind')
  return { server, calls: () => calls, gateway: `ws://127.0.0.1:${address.port}/runtime` }
}
const closeServer = (server: ReturnType<typeof createAgentServer>) => new Promise<void>((resolveClose) => server.close(() => resolveClose()))

const initRuntime = async (page: Page, gateway: string, task = '完成字段任务') => {
  await page.goto('/')
  await page.evaluate(() => {
    document.body.innerHTML = '<button id="origin" role="combobox" aria-label="Origin">Origin</button><button id="destination" role="combobox" aria-label="Destination">Destination</button>'
    for (const id of ['origin', 'destination']) document.getElementById(id)!.addEventListener('click', () => { document.body.dataset[`${id}Clicks`] = String(Number(document.body.dataset[`${id}Clicks`] ?? 0) + 1) })
  })
  await page.addScriptTag({ path: runtimeBundle })
  await page.evaluate(({ gatewayUrl, taskInput }) => {
    const target = window as typeof window & { __agentTestRuntime?: { destroy(): void } }
    target.__agentTestRuntime = window.MaycurAiPageRuntime?.init({ gatewayUrl, bootstrapToken: 'test-token', defaults: { taskInput } })
  }, { gatewayUrl: gateway, taskInput: task })
  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click(); await runtime.getByLabel('执行模式').selectOption('agent'); await runtime.getByRole('button', { name: '开始执行' }).click()
  await expect(runtime.locator('[data-maycur-ai-compact="true"]')).toContainText(/填写完成|执行失败|协作未完成|原页面处理后|等待确认信息/, { timeout: 15_000 })
  await runtime.getByRole('button', { name: '展开 AI 协作' }).click()
  return runtime
}
const cleanup = async (page: Page, server: ReturnType<typeof createAgentServer>) => {
  await page.evaluate(() => (window as typeof window & { __agentTestRuntime?: { destroy(): void } }).__agentTestRuntime?.destroy()).catch(() => undefined)
  await closeServer(server)
}

test('runs the AgentCore browser path and splits a dynamic click batch', async ({ page }) => {
  const server = await startServer([(messages: BaseMessage[]) => {
    const elements = (projection(messages).browserState?.elements ?? []) as Array<{ id: string; name?: string }>
    return toolCall(actions(elements.filter((e) => ['Origin', 'Destination'].includes(e.name ?? '')).map((e) => e.id)), 'decision-1')
  }, toolCall(ready(), 'decision-2')])
  try { const runtime = await initRuntime(page, server.gateway); await expect(runtime.getByText('已准备好，请在页面中提交')).toBeVisible({ timeout: 15_000 }); expect(await page.evaluate(() => ({ origin: document.body.dataset.originClicks, destination: document.body.dataset.destinationClicks }))).toEqual({ origin: '1', destination: undefined }); expect(server.calls()).toBe(2) } finally { await cleanup(page, server.server) }
})

test('performs one informed repair and keeps failed or waiting decisions incomplete', async ({ page }) => {
  const malformed = { invalid_tool_calls: [{ name: 'agent_decision', id: 'bad', args: '{"kind":"actions"', error: 'Unexpected end of JSON input' }], additional_kwargs: { tool_calls: [{ id: 'bad', type: 'function', function: { name: 'agent_decision', arguments: '{"kind":"actions"' } }] } }
  const repaired = await startServer([malformed, toolCall(ready(), 'repaired')])
  try { const runtime = await initRuntime(page, repaired.gateway); await expect(runtime.getByText('已准备好，请在页面中提交')).toBeVisible({ timeout: 15_000 }); expect(repaired.calls()).toBe(2) } finally { await cleanup(page, repaired.server) }
  const failed = await startServer([malformed, malformed])
  try { const runtime = await initRuntime(page, failed.gateway); await expect(runtime.getByText('协作未完成').first()).toBeVisible({ timeout: 15_000 }); await expect(runtime.getByText('已准备好，请在页面中提交')).toHaveCount(0); expect(failed.calls()).toBe(2) } finally { await cleanup(page, failed.server) }
})

test('renders waiting_user as incomplete without ready', async ({ page }) => {
  const server = await startServer([toolCall(waiting(), 'waiting')])
  try { const runtime = await initRuntime(page, server.gateway); await expect(runtime.getByText(/等待你处理后继续协作|请在「信息确认」卡片中回复/).first()).toBeVisible({ timeout: 15_000 }); await expect(runtime.getByText('已准备好，请在页面中提交')).toHaveCount(0); expect(server.calls()).toBe(1) } finally { await cleanup(page, server.server) }
})
