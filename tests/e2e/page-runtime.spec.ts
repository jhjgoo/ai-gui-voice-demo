import { expect, test } from '@playwright/test'
import type { PageObservation } from '../../src/shared/protocol.js'

test('observes the real expense form with opaque PageController handles', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '费用报销单' })).toBeVisible()

  const observation = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath)
    return (await createPageRuntime()).observe()
  })

  expect(observation.elements.length).toBeGreaterThan(0)
  expect(observation.elements.map((element) => element.name)).toEqual(
    expect.arrayContaining(['报销标题', '添加费用明细']),
  )
  expect(observation.elements.find((element) => element.name === '报销标题')).toMatchObject({ role: 'input' })
  expect(observation.elements.find((element) => element.name === '法人实体')).toMatchObject({ role: 'select' })
  for (const { handle } of observation.elements) {
    expect(handle.elementId).toMatch(/^handle-\d+$/)
    expect(handle.elementId).not.toMatch(/^element-\d+$/)
  }
})

test('observes and clicks a generic ARIA link with an opaque handle', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const action = document.createElement('a')
    action.href = '#generic-action'
    action.setAttribute('role', 'button')
    action.setAttribute('aria-label', '打开通用操作')
    action.textContent = '打开'
    action.addEventListener('click', (event) => {
      event.preventDefault()
      document.body.dataset.genericActionClicked = 'true'
    })
    document.body.append(action)
  })

  const result = await page.evaluate(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath)
    const runtime = await createPageRuntime()
    const observation = await runtime.observe() as PageObservation
    const action = observation.elements.find((element) => element.name === '打开通用操作')
    if (!action) throw new Error('Generic ARIA link was not observed')
    return { handle: action.handle, result: await runtime.execute({ type: 'click', target: action.handle }) }
  })

  expect(result.handle.elementId).toMatch(/^handle-\d+$/)
  expect(result.handle.elementId).not.toMatch(/^element-\d+$/)
  expect(result.result.status).toBe('succeeded')
  await expect.poll(() => page.evaluate(() => document.body.dataset.genericActionClicked)).toBe('true')
})
