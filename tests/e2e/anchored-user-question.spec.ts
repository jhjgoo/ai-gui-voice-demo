import { expect, test, type Page } from '@playwright/test'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import type { BaseMessage } from '@langchain/core/messages'
import { createAgentServer } from '../../src/server/server.js'

type StructuredContext = {
  browserState: {
    elements: Array<{ id: string, name?: string }>
  }
}

type DecisionFactory = (context: StructuredContext, callIndex: number) => Record<string, unknown> & { kind: string }

type Fixture = {
  core: ReturnType<typeof createAgentServer>
  host: ReturnType<typeof createServer>
  gatewayUrl: string
  runtime: ReturnType<Page['locator']>
  close: () => Promise<void>
}

const decision = (overrides: Record<string, unknown> & { kind: string }) => ({
  evaluationPreviousGoal: 'success',
  memory: '项目归属需要用户确认',
  nextGoal: '',
  message: '',
  actions: [],
  target: '',
  questionId: '',
  question: '',
  options: [],
  allowFreeText: false,
  ...overrides,
})

const hostPage = (targetStyle: string, focusTrap = false) => `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<body>
  <main id="host-modal" ${focusTrap ? 'role="dialog" aria-modal="true"' : ''} style="width:760px;padding:40px">
    <label>
      项目
      <input aria-label="项目" value="上海客户交流" style="display:block;${targetStyle}">
    </label>
  </main>
  <button type="submit" form="none" aria-label="提交报销单" data-requires-user-authorization="true">提交报销单</button>
  ${focusTrap ? `<script>
    document.addEventListener('focusin', (event) => {
      const modal = document.getElementById('host-modal')
      if (modal && !modal.contains(event.target)) modal.querySelector('input').focus()
    }, true)
  </script>` : ''}
</body>
</html>`

const startFixture = async (
  page: Page,
  targetStyle: string,
  decide: DecisionFactory,
  focusTrap = false,
): Promise<Fixture> => {
  process.env.DEMO_RUNTIME_AUTH = 'disabled'
  process.env.DEMO_ALLOW_ANY_ORIGIN = '1'
  const calls: unknown[] = []
  const model = {
    bindTools: () => ({
      invoke: async (messages: BaseMessage[]) => {
        const context = JSON.parse(String(messages.at(-1)?.content)) as StructuredContext
        const result = decide(context, calls.length + 1)
        calls.push(result)
        return {
          tool_calls: [{
            name: 'agent_decision',
            id: `decision-${calls.length}`,
            args: result,
          }],
        }
      },
    }),
  }
  const core = createAgentServer({ model: model as never, structuredDecisions: true })
  const host = createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html; charset=utf-8')
    response.end(hostPage(targetStyle, focusTrap))
  })
  await Promise.all([
    new Promise<void>((done) => core.listen(0, '127.0.0.1', done)),
    new Promise<void>((done) => host.listen(0, '127.0.0.1', done)),
  ])
  const coreAddress = core.address()
  const hostAddress = host.address()
  if (!coreAddress || typeof coreAddress === 'string' || !hostAddress || typeof hostAddress === 'string') {
    throw new Error('Could not allocate deterministic fixture ports')
  }

  await page.goto(`http://127.0.0.1:${hostAddress.port}/`)
  await page.addScriptTag({ path: resolve(process.cwd(), 'dist/ai-page-runtime.iife.js') })
  await page.evaluate((gatewayUrl) => {
    window.MaycurAiPageRuntime!.init({
      gatewayUrl,
      bootstrapToken: 'demo-bootstrap-token-for-e2e-tests',
      platformAdapter: { load: async () => ({
        supplement: (element: Element) => element.hasAttribute('data-requires-user-authorization')
          ? { requiresUserAuthorization: true }
          : undefined,
      }) },
      defaults: { taskInput: '协助确认这笔差旅费归属，完成后停止。' },
    })
  }, `ws://127.0.0.1:${coreAddress.port}/runtime`)
  const runtime = page.locator('[data-maycur-ai-runtime="true"]')
  await runtime.getByRole('button', { name: '打开 AI 协作' }).click()
  await runtime.getByLabel('执行模式').selectOption('agent')
  await runtime.getByRole('button', { name: '开始执行' }).click()

  return {
    core,
    host,
    gatewayUrl: `ws://127.0.0.1:${coreAddress.port}/runtime`,
    runtime,
    close: async () => {
      await page.close()
      await Promise.all([
        new Promise<void>((done) => core.close(() => done())),
        new Promise<void>((done) => host.close(() => done())),
      ])
    },
  }
}

const askThenFinish: DecisionFactory = (context, callIndex) => {
  const target = context.browserState.elements.find((element) => element.name === '项目')
  if (!target) throw new Error('Project field alias is unavailable')
  return callIndex === 1
    ? decision({
      kind: 'ask_user',
      target: target.id,
      questionId: 'project',
      question: '这笔差旅费应归属哪个项目？',
      options: [
        { id: 'shanghai', label: '上海客户交流', description: '客户、城市和费用类型与最近 3 笔一致', recommended: true },
        { id: 'beijing', label: '北京客户交流', description: '', recommended: false },
      ],
      allowFreeText: true,
    })
    : decision({ kind: 'ready_for_submit', message: '已按回答继续' })
}

const clickSubmitThenFinish: DecisionFactory = (context, callIndex) => {
  const target = context.browserState.elements.find((element) => element.name === '提交报销单')
  if (!target) throw new Error('Submit button alias is unavailable')
  return callIndex === 1
    ? decision({
      kind: 'actions',
      actions: [{
        type: 'click',
        target: target.id,
        value: '',
        direction: '',
        amount: 0,
        key: '',
        reason: '提交当前报销单',
      }],
    })
    : decision({ kind: 'ready_for_submit', message: '已按你的选择保留当前内容' })
}

const askOpenQuestionThenFinish: DecisionFactory = (context, callIndex) => {
  const target = context.browserState.elements.find((element) => element.name === '项目')
  if (!target) throw new Error('Project field alias is unavailable')
  return callIndex === 1
    ? decision({
      kind: 'ask_user', target: target.id, questionId: 'expense-values',
      question: '请补充费用日期和金额', options: [{ id: 'default-today', label: '按今日日期填写', description: '默认使用当前页面日期', recommended: true }], allowFreeText: true,
    })
    : decision({ kind: 'ready_for_submit', message: '已收到补充信息' })
}

test('anchors a structured question beside its host field and keeps the workbench independent', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const fixture = await startFixture(page, 'width:160px;height:32px', askThenFinish)
  try {
    const layer = page.locator('[data-maycur-ai-question-layer="true"]')
    const workbench = page.locator('[data-maycur-ai-compact="true"]')
    await expect(layer).toHaveAttribute('data-placement', 'right')
    await expect(layer).toHaveAttribute('data-purpose', 'input')
    await expect(layer.getByText('这笔差旅费应归属哪个项目？')).toBeVisible()
    await expect(layer).toContainText('客户、城市和费用类型')

    const layerBox = await layer.boundingBox()
    const targetBox = await page.locator('input[aria-label="项目"]').boundingBox()
    expect(layerBox).toBeDefined()
    expect(targetBox).toBeDefined()
    expect(layerBox!.x).toBeGreaterThan(targetBox!.x + targetBox!.width)
    expect(layerBox!.y).toBeLessThan(targetBox!.y + targetBox!.height)
    await expect(workbench).toContainText('AI · 等待你处理')
    await expect(workbench).not.toContainText('这笔差旅费应归属哪个项目？')
    await expect(workbench).not.toContainText('上海客户交流')
    await expect(await layer.textContent()).not.toMatch(/按 A|推荐不是默认|低风险/)

    await layer.getByRole('button', { name: /上海客户交流/ }).click()
    await expect(layer).toHaveCount(0)
    await expect(workbench).toContainText(/协作进行中|正在继续|填写已完成/)
    await fixture.runtime.getByRole('button', { name: '展开 AI 协作', exact: true }).click()
    expect(errors).toEqual([])
  } finally {
    await fixture.close()
  }
})

test('keeps free-text input focused and editable inside a host modal focus trap', async ({ page }) => {
  const fixture = await startFixture(page, 'width:160px;height:32px', askOpenQuestionThenFinish, true)
  try {
    await page.getByRole('button', { name: '补充其他答案' }).click()
    const textarea = page.locator('[data-maycur-ai-question-input="true"]')
    await expect(textarea).toBeFocused()
    await textarea.fill('高铁票 2026-09-10 553元；工作餐 2026-09-10 480元')
    await expect(textarea).toHaveValue('高铁票 2026-09-10 553元；工作餐 2026-09-10 480元')
    await expect(page.locator('input[aria-label="项目"]')).not.toBeFocused()
  } finally {
    await fixture.close()
  }
})

for (const placement of ['right', 'left', 'below'] as const) {
  test(`uses adaptive desktop placement: ${placement}`, async ({ page }) => {
    const styles = {
      right: 'width:160px;height:32px',
      left: 'width:160px;height:32px;margin-left:540px',
      below: 'width:360px;height:32px;margin-left:90px',
    }
    await page.setViewportSize(placement === 'below' ? { width: 560, height: 620 } : { width: 800, height: 600 })
    const fixture = await startFixture(page, styles[placement], askThenFinish)
    try {
      const layer = page.locator('[data-maycur-ai-question-layer="true"]')
      await expect(layer).toHaveAttribute('data-placement', placement)
      const layerBox = await layer.boundingBox()
      const targetBox = await page.locator('input[aria-label="项目"]').boundingBox()
      expect(layerBox).toBeDefined()
      expect(targetBox).toBeDefined()
      if (placement === 'right') expect(layerBox!.x).toBeGreaterThan(targetBox!.x + targetBox!.width)
      if (placement === 'left') expect(layerBox!.x + layerBox!.width).toBeLessThan(targetBox!.x)
      if (placement === 'below') expect(layerBox!.y).toBeGreaterThan(targetBox!.y + targetBox!.height)
    } finally {
      await fixture.close()
    }
  })
}

test('places the mobile question sheet above the compact workbench', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fixture = await startFixture(page, 'width:200px;height:32px', askThenFinish)
  try {
    const layer = page.locator('[data-maycur-ai-question-layer="true"]')
    const workbench = page.locator('[data-maycur-ai-compact="true"]')
    await expect(layer).toHaveAttribute('data-placement', 'viewport-bottom')
    const layerBox = await layer.boundingBox()
    const workbenchBox = await workbench.boundingBox()
    expect(layerBox).toBeDefined()
    expect(workbenchBox).toBeDefined()
    expect(layerBox!.y + layerBox!.height).toBeLessThan(workbenchBox!.y)
  } finally {
    await fixture.close()
  }
})

test('falls back to an independent viewport prompt when the anchored target becomes stale', async ({ page }) => {
  const fixture = await startFixture(page, 'width:160px;height:32px', askThenFinish)
  try {
    const layer = page.locator('[data-maycur-ai-question-layer="true"]')
    await expect(layer).toHaveAttribute('data-placement', 'right')
    await page.evaluate(() => {
      const target = document.querySelector('input[aria-label="项目"]')!
      const replacement = target.cloneNode() as HTMLInputElement
      replacement.value = '替换后的项目'
      target.replaceWith(replacement)
      window.dispatchEvent(new Event('resize'))
    })
    await expect(layer).toHaveAttribute('data-placement', 'viewport-bottom')
    await expect(page.locator('[data-maycur-ai-compact="true"]')).toBeVisible()
    await expect(page.locator('[data-maycur-ai-compact="true"]')).not.toContainText('这笔差旅费应归属哪个项目？')
  } finally {
    await fixture.close()
  }
})

test('anchors real submit authorization beside the action target', async ({ page }) => {
  const answers: Array<Record<string, unknown>> = []
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('websocket', (socket) => {
    if (!new URL(socket.url()).pathname.endsWith('/runtime')) return
    socket.on('framesent', (event) => {
      if (typeof event.payload !== 'string') return
      const frame = JSON.parse(event.payload) as Record<string, unknown>
      if (frame.type === 'user.answer') answers.push(frame)
    })
  })
  const fixture = await startFixture(page, 'width:160px;height:32px', clickSubmitThenFinish)
  try {
    const authorizationLayer = page.locator('[data-maycur-ai-question-layer="true"]')
    await expect(authorizationLayer).toHaveAttribute('data-purpose', 'action_authorization')
    await expect(authorizationLayer).toHaveAttribute('data-placement', /^(right|left|below|viewport-bottom)$/)
    await expect(authorizationLayer.getByText('是否点击「提交报销单」？')).toBeVisible()
    await expect(authorizationLayer.getByRole('button', { name: /暂不执行/ })).toBeVisible()
    await expect(authorizationLayer.getByRole('button', { name: /确认执行/ })).toBeVisible()
    await expect(authorizationLayer).not.toContainText('低风险')

    await authorizationLayer.getByRole('button', { name: /暂不执行/ }).click()
    await expect.poll(() => answers.length).toBe(1)
    expect(answers[0]).toMatchObject({
      source: 'option',
      optionId: 'cancel',
      value: '暂不执行',
    })
    await expect(authorizationLayer).toHaveCount(0)
    await expect(page.locator('[data-maycur-ai-compact="true"]')).not.toContainText('暂不执行')
    await expect(page.locator('[data-maycur-ai-compact="true"]')).not.toContainText('确认执行')
    expect(errors).toEqual([])
  } finally {
    await fixture.close()
  }
})
