import { expect, it } from 'vitest'
import { PageRuntime } from '../src/web/sdk-runtime/PageRuntime.js'

const browserState = (content: string) => ({
  url: 'http://127.0.0.1:5173/',
  title: '费用报销单',
  header: '',
  content,
  footer: '',
})

it('blocks a submit-like click without invoking PageController', async () => {
  const controller = {
    getBrowserState: async () =>
      browserState('<button data-index="1">提交</button>'),
    clickElement: async () => {
      throw new Error('must not click')
    },
    inputText: async () => ({ success: true, message: 'ok' }),
    selectOption: async () => ({ success: true, message: 'ok' }),
    scroll: async () => ({ success: true, message: 'ok' }),
  }
  const runtime = new PageRuntime(controller)
  const observation = await runtime.observe()
  const target = observation.elements.find((item) => item.name === '提交')!

  await expect(runtime.execute({ type: 'click', target: target.handle }))
    .resolves.toMatchObject({ status: 'blocked' })
})

it('maps PageController indexes to opaque handles without leaking the raw index', async () => {
  const controller = {
    getBrowserState: async () => browserState('[12]<button >添加费用明细 />'),
    clickElement: async () => ({ success: true, message: 'ok' }),
    inputText: async () => ({ success: true, message: 'ok' }),
    selectOption: async () => ({ success: true, message: 'ok' }),
    scroll: async () => ({ success: true, message: 'ok' }),
  }
  const observation = await new PageRuntime(controller).observe()
  const [element] = observation.elements

  expect(element).toMatchObject({ name: '添加费用明细' })
  expect(element!.handle.elementId).toBe('handle-1')
  expect(element!.handle.elementId).not.toContain('12')
  expect(JSON.stringify(observation)).not.toContain('"index":12')
})

it('retains PageController indexed links and ARIA buttons as actionable elements', async () => {
  const controller = {
    getBrowserState: async () => browserState([
      '[12]<a role="button" aria-label="打开通用操作">打开</a>',
      '[13]<div role="button" aria-label="展开更多">更多</div>',
    ].join('\n')),
    clickElement: async () => ({ success: true, message: 'ok' }),
    inputText: async () => ({ success: true, message: 'ok' }),
    selectOption: async () => ({ success: true, message: 'ok' }),
    scroll: async () => ({ success: true, message: 'ok' }),
  }

  const observation = await new PageRuntime(controller).observe()

  expect(observation.elements).toEqual(expect.arrayContaining([
    expect.objectContaining({ role: 'button', name: '打开通用操作' }),
    expect.objectContaining({ role: 'button', name: '展开更多' }),
  ]))
})

it('uses adjacent serialized label text as a native field name when attributes are absent', async () => {
  const controller = {
    getBrowserState: async () => browserState('[3]<label>报销标题\n[4]<input />'),
    clickElement: async () => ({ success: true, message: 'ok' }),
    inputText: async () => ({ success: true, message: 'ok' }),
    selectOption: async () => ({ success: true, message: 'ok' }),
    scroll: async () => ({ success: true, message: 'ok' }),
  }

  const observation = await new PageRuntime(controller).observe()

  expect(observation.elements).toContainEqual(expect.objectContaining({ role: 'input', name: '报销标题' }))
})

it('returns stale with a fresh observation for an old handle', async () => {
  const controller = {
    getBrowserState: async () =>
      browserState('<input data-index="1" aria-label="报销标题" />'),
    clickElement: async () => ({ success: true, message: 'ok' }),
    inputText: async () => ({ success: true, message: 'ok' }),
    selectOption: async () => ({ success: true, message: 'ok' }),
    scroll: async () => ({ success: true, message: 'ok' }),
  }
  const runtime = new PageRuntime(controller)
  const first = await runtime.observe()
  await runtime.observe()

  await expect(
    runtime.execute({ type: 'click', target: first.elements[0]!.handle }),
  ).resolves.toMatchObject({ status: 'stale', observation: { page: { pageRevision: 3 } } })
})

it('returns uncertain when a dispatched input rejects', async () => {
  const controller = {
    getBrowserState: async () =>
      browserState('<input data-index="1" aria-label="报销标题" />'),
    clickElement: async () => ({ success: true, message: 'ok' }),
    inputText: async () => {
      throw new Error('write interrupted')
    },
    selectOption: async () => ({ success: true, message: 'ok' }),
    scroll: async () => ({ success: true, message: 'ok' }),
  }
  const runtime = new PageRuntime(controller)
  const observation = await runtime.observe()

  await expect(
    runtime.execute({
      type: 'input',
      target: observation.elements[0]!.handle,
      value: '上海客户交流差旅报销',
    }),
  ).resolves.toEqual({
    status: 'uncertain',
    message: 'write interrupted',
    observation: null,
  })
})

it('returns uncertain without an observation when a dispatched mutation reports failure', async () => {
  const controller = {
    getBrowserState: async () =>
      browserState('<input data-index="1" aria-label="报销标题" />'),
    clickElement: async () => ({ success: true, message: 'ok' }),
    inputText: async () => ({ success: false, message: 'write interrupted' }),
    selectOption: async () => ({ success: true, message: 'ok' }),
    scroll: async () => ({ success: true, message: 'ok' }),
  }
  const runtime = new PageRuntime(controller)
  const observation = await runtime.observe()

  await expect(
    runtime.execute({
      type: 'input',
      target: observation.elements[0]!.handle,
      value: '上海客户交流差旅报销',
    }),
  ).resolves.toEqual({
    status: 'uncertain',
    message: 'write interrupted',
    observation: null,
  })
})
