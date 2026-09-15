import { expect, test, type Page } from '@playwright/test'
import type { BaseMessage } from '@langchain/core/messages'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { createAgentServer } from '../../src/server/server.js'
import { ChatOpenAI } from '@langchain/openai'

for (const reverse of [false, true]) test(`keeps completed runtime and bookmark pages isolated (reverse=${reverse})`, async ({ browser, baseURL }) => {
  process.env.DEMO_RUNTIME_AUTH = 'disabled'
  process.env.DEMO_ALLOW_ANY_ORIGIN = '1'
  const calls: string[] = []
  const model = { bindTools: () => ({ invoke: async (messages: BaseMessage[]) => {
    const context = JSON.parse(String(messages.at(-1)?.content))
    const owner = context.agentState.userRequest.includes('OWNER-A') ? 'OWNER-A' : 'OWNER-B'
    calls.push(owner)
    const field = context.browserState.elements.find((e: { name: string }) => e.name === 'Title')
    if (!field) throw new Error('Title not observed')
    const done = field.value === owner
    return { tool_calls: [{ name: 'agent_decision', id: crypto.randomUUID(), args: {
      evaluationPreviousGoal: 'success', memory: owner, nextGoal: done ? '' : 'Fill title',
      kind: done ? 'ready_for_submit' : 'actions', message: done ? '完成' : '',
      target: '',
      questionId: '', question: '', options: [], allowFreeText: false,
      actions: done ? [] : [{ type: 'input', target: field.id, value: owner, direction: '', amount: 0, key: '', reason: 'Fill requested title' }],
    } }] }
  } }) }
  const realModel = process.env.ROUTING_REAL_MODEL === '1'
  const core = createAgentServer({ model: realModel ? new ChatOpenAI({ model: 'deepseek-v4-flash', modelKwargs: { thinking: { type: 'disabled' } } }) : model as never, structuredDecisions: true })
  const host = createServer((_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<input aria-label="Title">') })
  await Promise.all([new Promise<void>((r) => core.listen(0, '127.0.0.1', r)), new Promise<void>((r) => host.listen(0, '127.0.0.1', r))])
  const coreAddress = core.address(), hostAddress = host.address()
  if (!coreAddress || typeof coreAddress === 'string' || !hostAddress || typeof hostAddress === 'string') throw new Error('Missing test ports')
  const pages = [await browser.newPage(), await browser.newPage()]
  const prepare = async (page: Page, external: boolean, owner: string) => {
    await page.goto(external ? `http://127.0.0.1:${hostAddress.port}/` : baseURL!)
    if (!external) await page.evaluate(() => { document.body.innerHTML = '<input aria-label="Title">' })
    await page.addScriptTag({ path: resolve('dist/ai-page-runtime.iife.js') })
    await page.evaluate(({ gatewayUrl, taskInput }) => { window.MaycurAiPageRuntime!.init({ gatewayUrl, defaults: { taskInput } }) }, { gatewayUrl: `ws://127.0.0.1:${coreAddress.port}/runtime`, taskInput: `填写 Title 为 ${owner}，不要提交。` })
    const overlay = page.locator('[data-maycur-ai-runtime]')
    await overlay.getByRole('button', { name: '打开 AI 协作' }).click()
    await overlay.getByLabel('执行模式').selectOption('agent')
    await overlay.getByLabel('模型').selectOption('deepseek-v4-flash')
    await overlay.getByRole('button', { name: '开始执行' }).click()
    await expect(overlay.locator('[data-compact-latest]')).toContainText('填写完成', { timeout: realModel ? 25_000 : 5_000 })
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue(owner)
  }
  try {
    await prepare(pages[0]!, reverse, 'OWNER-A')
    await prepare(pages[1]!, !reverse, 'OWNER-B')
    await expect(pages[0]!.getByLabel('Title', { exact: true })).toHaveValue('OWNER-A')
    if (!realModel) expect(calls).toEqual(['OWNER-A', 'OWNER-A', 'OWNER-B', 'OWNER-B'])
  } finally {
    await Promise.all(pages.map((page) => page.close()))
    await Promise.all([new Promise<void>((r) => core.close(() => r())), new Promise<void>((r) => host.close(() => r()))])
  }
})
