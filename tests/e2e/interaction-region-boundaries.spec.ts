import { expect, test, type Page } from '@playwright/test'
import type { PageObservation } from '../../src/shared/page-protocol.js'

const observe = async (page: Page): Promise<PageObservation> => page.evaluate(async () => {
  const modulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
  const { createPageRuntime } = await import(/* @vite-ignore */ modulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
  const runtime = await createPageRuntime()
  return runtime.observe()
})

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.setContent('<style>div,td {min-height:20px} [role=gridcell]{width:40px;height:24px}</style>')
})

test('preserves every existing action and static disabled context in a positioned region', async ({ page }) => {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <section style="position:absolute;top:20px;left:20px">
        <span>November 2027</span>
        <input aria-label="Lookup" value="ready">
        <input aria-label="Protected" type="password" disabled value="private-region-value">
        <a href="#previous">Back</a>
        <div role="grid" aria-label="Choices" tabindex="0">
          <div role="gridcell" tabindex="0">One</div>
          <div role="gridcell" aria-disabled="true">Unavailable</div>
        </div>
        <span hidden>Secret hidden month</span>
      </section>`)
    document.querySelector('input')!.focus()
  })
  const current = await observe(page)
  expect(current.elements.some(element => element.accessibleName === 'Unavailable')).toBe(false)
  expect(current.interactionRegions).toHaveLength(1)
  const region = current.interactionRegions![0]!
  expect(region.evidence).toMatchObject({ boundary: 'positioned', focusWithin: true })
  expect(region.context).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'November 2027' }),
    expect.objectContaining({ name: 'Unavailable', state: { disabled: true } }),
  ]))
  expect(region.context.some(item => item.name.includes('Secret hidden'))).toBe(false)
  expect(JSON.stringify(current)).not.toContain('private-region-value')
  const memberIds = new Set(region.members.map(handle => handle.elementId))
  expect(current.elements.filter(element => memberIds.has(element.handle.elementId)).map(element => element.accessibleName))
    .toEqual(expect.arrayContaining(['Lookup', 'Back', 'Choices', 'One']))
})

test('keeps inline grids semantic and does not cross a form or labelled-by relation', async ({ page }) => {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <section style="position:fixed"><h2 id="external">External</h2>
        <form><div role="grid" aria-labelledby="external" tabindex="0"><button type="button">Inside</button></div></form>
        <button type="button">Outside</button>
      </section>`)
    document.querySelector<HTMLButtonElement>('button')!.focus()
  })
  const current = await observe(page)
  const region = current.interactionRegions![0]!
  expect(region.evidence.boundary).toBe('semantic')
  const memberIds = new Set(region.members.map(handle => handle.elementId))
  expect(current.elements.filter(element => memberIds.has(element.handle.elementId)).map(element => element.accessibleName))
    .not.toContain('Outside')
  expect(region.context.some(item => item.name === 'External')).toBe(false)
})

test('does not choose an owner when only one of two explicit owners is expanded', async ({ page }) => {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <button type="button" aria-controls="choices" aria-expanded="true">Same label</button>
      <button type="button" aria-controls="choices" aria-expanded="false">Same label</button>
      <div id="choices" role="grid"><button type="button">Inside</button></div>`)
  })
  const region = (await observe(page)).interactionRegions![0]!
  expect(region.owner).toBeUndefined()
  expect(region.evidence.expandedOwner).toBeUndefined()
})

test('records a unique explicit owner and the real focused element in an open shadow root', async ({ page }) => {
  await page.evaluate(() => {
    const host = document.createElement('section')
    document.body.append(host)
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = `<button type="button" aria-controls="choices" aria-expanded="true">Open</button>
      <div role="grid" id="choices"><button type="button">Choose</button></div>`
    root.querySelectorAll('button')[1]!.focus()
  })
  const current = await observe(page)
  const region = current.interactionRegions![0]!
  expect(region.evidence.focusWithin).toBe(true)
  expect(region.owner).toEqual(current.elements.find(element => element.accessibleName === 'Open')!.handle)
  expect(region.evidence.expandedOwner).toEqual(region.owner)
})

test('keeps nested popovers independent and excludes inert and hidden descendants', async ({ page }) => {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <div popover="manual" id="outer">
        <button type="button">Outer</button>
        <div inert><button type="button">Inert</button></div>
        <div hidden><button type="button">Hidden</button></div>
        <div popover="manual" id="inner"><button type="button">Inner</button></div>
      </div>`)
    document.getElementById('outer')!.showPopover()
    document.getElementById('inner')!.showPopover()
  })
  const current = await observe(page)
  expect(current.interactionRegions).toHaveLength(2)
  const memberNames = current.interactionRegions!.map(region => {
    const memberIds = new Set(region.members.map(handle => handle.elementId))
    return current.elements.filter(element => memberIds.has(element.handle.elementId)).map(element => element.accessibleName)
  })
  expect(memberNames).toEqual([['Outer'], ['Inner']])
  expect(current.interactionRegions!.every(region => region.evidence.popoverOpen)).toBe(true)
})

test('uses the focused document and never joins a parent region to a same-origin frame', async ({ page }) => {
  await page.evaluate(async () => {
    document.body.insertAdjacentHTML('beforeend', '<div role="grid"><button type="button">Parent</button></div>')
    const frame = document.createElement('iframe')
    const loaded = new Promise<void>(resolve => frame.addEventListener('load', () => resolve(), { once: true }))
    frame.srcdoc = '<div role="grid"><button type="button">Child</button></div>'
    document.body.append(frame)
    await loaded
    frame.contentDocument!.querySelector('button')!.focus()
  })
  const current = await observe(page)
  const child = current.elements.find(element => element.accessibleName === 'Child')!
  const region = current.interactionRegions!.find(region => region.members.some(handle => handle.elementId === child.handle.elementId))!
  expect(region.evidence.focusWithin).toBe(true)
  expect(new Set(region.members.map(handle => handle.documentId)).size).toBe(1)
})

test('retains one semantic popup around positioned panels and outside navigation', async ({ page }) => {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <dialog style="width:600px;height:300px">
        <h2>Two months</h2><button type="button">Next</button>
        <section style="position:absolute;top:100px"><div role="grid"><button type="button">Left date</button></div></section>
        <section style="position:absolute;top:100px;left:300px"><div role="grid"><button type="button">Right date</button></div></section>
      </dialog>`)
    document.querySelector('dialog')!.showModal()
  })
  const current = await observe(page)
  expect(current.interactionRegions).toHaveLength(1)
  const region = current.interactionRegions![0]!
  const ids = new Set(region.members.map(handle => handle.elementId))
  expect(current.elements.filter(element => ids.has(element.handle.elementId)).map(element => element.accessibleName))
    .toEqual(expect.arrayContaining(['Next', 'Left date', 'Right date']))
  expect(region.context).toContainEqual(expect.objectContaining({ name: 'Two months' }))
})

test('only reads rendered composed text inside context headings and slots', async ({ page }) => {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <div role="dialog"><h2>November <span style="display:none">HIDDEN_CONTEXT</span></h2>
        <section id="shadow">UNSLOTTED_CONTEXT</section><div role="grid"><button type="button">Pick</button></div>
      </div>`)
    const host = document.getElementById('shadow')!
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = '<h3>Visible heading</h3><slot name="status">INACTIVE_FALLBACK</slot>'
    const assigned = document.createElement('span')
    assigned.slot = 'status'
    assigned.textContent = 'Visible status'
    host.append(assigned)
    const textHost = document.createElement('div')
    host.parentElement!.append(textHost)
    textHost.attachShadow({ mode: 'open' }).innerHTML = '<slot></slot>'
    textHost.append(document.createTextNode('Visible assigned text'))
  })
  const context = (await observe(page)).interactionRegions!.flatMap(region => region.context)
  expect(context.map(item => item.name)).toEqual(expect.arrayContaining(['November', 'Visible heading', 'Visible status', 'Visible assigned text']))
  expect(JSON.stringify(context)).not.toMatch(/HIDDEN_CONTEXT|UNSLOTTED_CONTEXT|INACTIVE_FALLBACK/)
})

test('retains disabled select values and composite state without creating actions', async ({ page }) => {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <div role="dialog">
        <select disabled aria-label="Month"><option value="2027-10">October</option><option selected value="2027-11">November</option></select>
        <div role="listbox" aria-label="Unavailable options" aria-disabled="true" aria-activedescendant="option2">
          <div role="option" id="option2" aria-disabled="true" aria-selected="true">Two</div>
        </div><div role="grid"><button type="button">Pick</button></div>
      </div>`)
  })
  const current = await observe(page)
  expect(current.interactionRegions![0]!.context).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'Month', value: '2027-11', state: expect.objectContaining({ disabled: true }) }),
    expect.objectContaining({ name: 'Unavailable options', state: expect.objectContaining({ activeDescendant: 'option2' }) }),
  ]))
  expect(current.elements.some(element => element.accessibleName === 'Month')).toBe(false)
})

test('keeps disabled child state and visible label associations in readonly context', async ({ page }) => {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <div role="dialog">
        <label for="locked">Locked field</label><input id="locked" disabled value="retained">
        <span id="readonly-label">Read-only labelled value</span><input aria-labelledby="readonly-label" disabled value="known">
        <table><tbody><tr><td><button type="button" disabled>Unavailable date</button></td></tr></tbody></table>
        <div role="grid"><button type="button">Pick</button></div>
      </div>`)
  })
  const context = (await observe(page)).interactionRegions!.flatMap(region => region.context)
  expect(context).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'Unavailable date', state: expect.objectContaining({ disabled: true }) }),
    expect.objectContaining({ name: 'Locked field', value: 'retained', state: expect.objectContaining({ disabled: true }) }),
    expect.objectContaining({ name: 'Read-only labelled value', value: 'known', state: expect.objectContaining({ disabled: true }) }),
  ]))
})

test('does not promote a full-viewport positioned layout shell into a popup interaction region', async ({ page }) => {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `
      <div style="position:fixed;inset:0">
        <input aria-label="Page title">
        <button type="button">Save page</button>
        <table><tbody><tr><td><button type="button">Row action</button></td></tr></tbody></table>
      </div>`)
  })
  const current = await observe(page)
  expect(current.interactionRegions).toHaveLength(1)
  const region = current.interactionRegions![0]!
  expect(region.evidence.boundary).toBe('semantic')
  const memberIds = new Set(region.members.map(handle => handle.elementId))
  const memberNames = current.elements.filter(element => memberIds.has(element.handle.elementId)).map(element => element.accessibleName)
  expect(memberNames).toEqual(['Row action'])
})
