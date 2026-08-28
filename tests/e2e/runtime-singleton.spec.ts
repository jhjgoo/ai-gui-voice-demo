import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

const runtimeBundle = resolve(process.cwd(), 'dist/ai-page-runtime.iife.js')
const agentCoreUrl = process.env.PLAYWRIGHT_AGENT_CORE_URL!

test('re-evaluating the IIFE bundle reuses the document runtime and clears it on destroy', async ({ page }) => {
  await page.goto('/')
  await page.addScriptTag({ path: runtimeBundle })
  await page.evaluate((gatewayUrl) => {
    ;(window as unknown as { firstRuntimeHandle: unknown }).firstRuntimeHandle = window.MaycurAiPageRuntime!.init({ gatewayUrl })
  }, agentCoreUrl.replace('http', 'ws') + '/runtime')

  await page.addScriptTag({ path: runtimeBundle })
  const result = await page.evaluate((gatewayUrl) => {
    const first = (window as unknown as { firstRuntimeHandle: { destroy(): void } }).firstRuntimeHandle
    const second = window.MaycurAiPageRuntime!.init({ gatewayUrl })
    const reused = {
      sameHandle: second === first,
      roots: document.querySelectorAll('[data-maycur-ai-runtime="true"]').length,
    }
    second.destroy()
    const later = window.MaycurAiPageRuntime!.init({ gatewayUrl })
    const reinjected = {
      freshHandle: later !== first,
      roots: document.querySelectorAll('[data-maycur-ai-runtime="true"]').length,
    }
    later.destroy()
    first.destroy()
    return { reused, reinjected }
  }, agentCoreUrl.replace('http', 'ws') + '/runtime')

  expect(result.reused).toEqual({ sameHandle: true, roots: 1 })
  expect(result.reinjected).toEqual({ freshHandle: true, roots: 1 })
})
