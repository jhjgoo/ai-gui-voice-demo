import { expect, test } from '@playwright/test'
import type { PageObservation } from '../../src/shared/protocol.js'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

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
  for (const { handle } of observation.elements) {
    expect(handle.elementId).toMatch(/^handle-\d+$/)
    expect(handle.elementId).not.toMatch(/^element-\d+$/)
  }
})
