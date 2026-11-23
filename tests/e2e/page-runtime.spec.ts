import { expect, test } from '@playwright/test'
import type { ElementHandle, PageObservation, RuntimePageAction } from '../../src/shared/protocol.js'

test('observes the real expense form with opaque PageController handles', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '费用报销单' })).toBeVisible()

  const observation = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  expect(observation.elements.length).toBeGreaterThan(0)
  expect(observation.elements.map((element) => element.accessibleName)).toEqual(
    expect.arrayContaining(['报销标题', '添加费用明细']),
  )
  // A wrapping label describes its control; it is not itself an SDK action
  // target. Keeping only the input avoids ambiguous name-based script lookup.
  expect(observation.elements.filter((element) => element.accessibleName === '报销标题')).toEqual([
    expect.objectContaining({ role: 'input', availableActions: expect.arrayContaining(['input']) }),
  ])
  expect(observation.elements.find((element) => element.accessibleName === '法人实体')).toMatchObject({ role: 'select' })
  for (const { handle } of observation.elements) {
    expect(handle.elementId).toMatch(/^handle-\d+$/)
    expect(handle.elementId).not.toMatch(/^element-\d+$/)
  }
})

test('waits for a delayed initial form field before returning observation', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate(async () => {
    document.body.innerHTML = ''
    const container = document.createElement('main')
    document.body.append(container)
    window.setTimeout(() => {
      const input = document.createElement('input')
      input.setAttribute('aria-label', '出差事由')
      container.append(input)
    }, 250)

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  expect(observation.state).toBe('ready')
  expect(observation.elements).toEqual([
    expect.objectContaining({ accessibleName: '出差事由', availableActions: expect.arrayContaining(['input']) }),
  ])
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
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const observation = await runtime.observe() as PageObservation
    const action = observation.elements.find((element) => element.accessibleName === '打开通用操作')
    if (!action) throw new Error('Generic ARIA link was not observed')
    return { handle: action.handle, result: await runtime.execute({ type: 'click', target: action.handle }) }
  })

  expect(result.handle.elementId).toMatch(/^handle-\d+$/)
  expect(result.handle.elementId).not.toMatch(/^element-\d+$/)
  expect(result.result.status).toBe('succeeded')
  await expect.poll(() => page.evaluate(() => document.body.dataset.genericActionClicked)).toBe('true')
})

test('continues from a native dropdown trigger to a portalled ARIA menu item', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const trigger = document.createElement('button')
    trigger.type = 'button'
    trigger.setAttribute('aria-label', '添加费用')
    trigger.textContent = '添加费用'
    trigger.style.cssText = 'position:fixed;left:20px;top:20px;width:120px;height:32px'
    trigger.addEventListener('click', () => {
      trigger.setAttribute('aria-expanded', 'true')
      const menu = document.createElement('ul')
      menu.setAttribute('role', 'menu')
      menu.style.cssText = 'position:fixed;left:20px;top:56px;width:120px;height:64px;z-index:2147480000'
      const item = document.createElement('li')
      item.setAttribute('role', 'menuitem')
      item.setAttribute('aria-label', '新建费用')
      item.textContent = '新建费用'
      item.addEventListener('click', () => { document.body.dataset.newExpenseCreated = 'true' })
      menu.append(item)
      document.body.append(menu)
    })
    document.body.append(trigger)

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const first = await runtime.observe()
    const add = first.elements.find((element) => element.accessibleName === '添加费用')!
    const opened = await runtime.execute({
      type: 'click', target: add.handle,
      expectedEffect: { kind: 'state', target: add.handle, key: 'expanded', equals: true },
    })
    const second = await runtime.observe()
    const sameNamed = second.elements.filter((element) => element.accessibleName === '新建费用')
    const create = sameNamed.find((element) => element.role === 'menuitem')
    if (!create) throw new Error('New expense menu item was not observed')
    const created = await runtime.execute({ type: 'click', target: create.handle })
    return { opened, sameNamed, menuItem: create, menu: second.elements.find(element => element.role === 'menu'), created, createdExpense: document.body.dataset.newExpenseCreated }
  })

  expect(result.opened).toMatchObject({ status: 'succeeded', effect: 'satisfied' })
  expect(result.sameNamed).toHaveLength(1)
  expect(result.menu).toMatchObject({ role: 'menu', handle: result.menuItem.parentHandle })
  expect(result.menu).not.toHaveProperty('accessibleName')
  expect(result.menuItem).toMatchObject({ role: 'menuitem', availableActions: expect.arrayContaining(['click']) })
  expect(result.created).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(result.createdExpense).toBe('true')
})

test('names and operates an icon-only split-button menu trigger independently from its primary action', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = ''
    const group = document.createElement('div')
    group.style.cssText = 'position:fixed;left:20px;top:20px;display:flex;width:124px;height:32px'
    const primary = document.createElement('button')
    primary.textContent = '添加费用'
    primary.style.cssText = 'width:96px;height:32px'
    primary.addEventListener('click', () => { document.body.dataset.primaryExpenseClicked = 'true' })
    const toggle = document.createElement('button')
    toggle.style.cssText = 'width:28px;height:32px'
    toggle.innerHTML = '<svg role="img" width="10" height="10"><path d="M0 0h10v10z"/></svg>'
    toggle.addEventListener('click', () => {
      const menu = document.createElement('ul')
      menu.setAttribute('role', 'menu')
      menu.style.cssText = 'position:fixed;left:20px;top:56px;width:124px;height:40px;z-index:2147480000'
      const item = document.createElement('li')
      item.setAttribute('role', 'menuitem')
      item.textContent = '新建费用'
      item.addEventListener('click', () => { document.body.dataset.newSplitExpenseCreated = 'true' })
      menu.append(item)
      document.body.append(menu)
    })
    group.append(primary, toggle)
    document.body.append(group)

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const first = await runtime.observe()
    const trigger = first.elements.find(element => element.accessibleName === '添加费用菜单')
    if (!trigger) throw new Error('Split-button menu trigger was not named')
    await runtime.execute({ type: 'click', target: trigger.handle })
    const second = await runtime.observe()
    const item = second.elements.find(element => element.accessibleName === '新建费用' && element.role === 'menuitem')
    if (!item) throw new Error('New expense menu item was not observed')
    await runtime.execute({ type: 'click', target: item.handle })
    return {
      names: first.elements.filter(element => element.accessibleName?.startsWith('添加费用')).map(element => element.accessibleName),
      primaryClicked: document.body.dataset.primaryExpenseClicked,
      created: document.body.dataset.newSplitExpenseCreated,
    }
  })

  expect(result.names).toEqual(expect.arrayContaining(['添加费用', '添加费用菜单']))
  expect(result.primaryClicked).toBeUndefined()
  expect(result.created).toBe('true')
})

test('dispatches click after a composite option prevents its mousedown default', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const option = document.createElement('div')
    option.setAttribute('role', 'option')
    option.setAttribute('aria-label', 'Composite choice')
    option.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147480000;width:160px;height:32px'
    option.addEventListener('mousedown', (event) => event.preventDefault())
    option.addEventListener('click', () => { document.body.dataset.compositeChoiceClicked = 'true' })
    document.body.append(option)
  })

  await page.evaluate(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const choice = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Composite choice')
    if (!choice) throw new Error('Composite choice was not observed')
    await runtime.execute({ type: 'click', target: choice.handle })
  })

  await expect.poll(() => page.evaluate(() => document.body.dataset.compositeChoiceClicked)).toBe('true')
})

test('reads native controls from DOM snapshots without leaking password values', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const fixture = document.createElement('section')
    fixture.innerHTML = [
      '<label for="runtime-region">Region</label>',
      '<select id="runtime-region" required><option value="north">North</option><option value="south" disabled>South</option></select>',
      '<label>Customer<select id="nested-customer"><option value="">Choose</option><option value="a">Customer A</option></select></label>',
      '<label><input type="checkbox" checked required> Receive updates</label>',
      '<input aria-label="ARIA required note" aria-required="true">',
      '<button aria-expanded="false">More</button>',
      '<input type="password" aria-label="Access key" value="do-not-leak">',
      '<input type="password" aria-label="Required empty secret" required>',
    ].join('')
    document.body.append(fixture)
  })

  const observation = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  expect(observation.elements.find((element) => element.role === 'select' && element.accessibleName === 'Region')).toMatchObject({
    role: 'select', value: 'north', state: { required: true },
    choices: [{ text: 'North', value: 'north', disabled: false }, { text: 'South', value: 'south', disabled: true }],
  })
  expect(observation.elements.find((element) => element.role === 'select' && element.handle.elementId !== undefined
    && element.choices?.some((choice) => choice.text === 'Customer A'))).toMatchObject({ accessibleName: 'Customer' })
  expect(observation.elements.find((element) => element.role === 'input' && element.accessibleName === 'Receive updates')).toMatchObject({ state: { checked: true, required: true } })
  expect(observation.elements.find((element) => element.accessibleName === 'ARIA required note')).toMatchObject({ value: '', state: { required: true } })
  expect(observation.elements.find((element) => element.role === 'button' && element.accessibleName === 'More')).toMatchObject({ state: { expanded: false } })
  expect(observation.elements.find((element) => element.accessibleName === 'Access key')).toMatchObject({ value: '[redacted]' })
  expect(observation.elements.find((element) => element.accessibleName === 'Required empty secret')).toMatchObject({ value: '', state: { required: true } })
  expect(JSON.stringify(observation)).not.toContain('do-not-leak')
})

test('offers pointer activation instead of synthetic keyboard input for ARIA comboboxes', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const combobox = document.createElement('div')
    combobox.setAttribute('role', 'combobox')
    combobox.setAttribute('aria-label', 'Expense category')
    combobox.setAttribute('aria-expanded', 'false')
    combobox.tabIndex = 0
    combobox.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147480000;width:180px;height:32px'
    document.body.append(combobox)
  })

  const observation = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  const combobox = observation.elements.find((element) => element.accessibleName === 'Expense category')
  expect(combobox?.availableActions).toContain('click')
  expect(combobox?.availableActions).not.toContain('pressKey')
})

test('does not advertise input solely from an ARIA widget role', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<button role="combobox" aria-label="Select only" aria-expanded="false">Choose</button>'
      + '<div role="combobox" tabindex="0" aria-label="Container choice">Choose</div>'
      + '<div role="textbox" tabindex="0" aria-label="Noneditable text">Current</div>'
      + '<input readonly role="combobox" aria-label="Readonly choice" value="Current">'
    const button = document.querySelector('button')!
    button.onclick = () => button.setAttribute('aria-expanded', 'true')
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const before = await runtime.observe()
    const target = before.elements.find(element => element.accessibleName === 'Select only')!
    const clicked = await runtime.execute({ type: 'click', target: target.handle })
    return { before, clicked, expanded: button.getAttribute('aria-expanded') }
  })
  for (const name of ['Select only', 'Container choice', 'Noneditable text', 'Readonly choice']) {
    const element = result.before.elements.find(element => element.accessibleName === name)
    expect(element, name).toBeDefined()
    expect(element!.availableActions, name).not.toContain('input')
  }
  for (const name of ['Select only', 'Container choice', 'Readonly choice']) {
    expect(result.before.elements.find(element => element.accessibleName === name)!.availableActions).toContain('click')
  }
  expect(result.clicked.status).toBe('succeeded')
  expect(result.expanded).toBe('true')
})

test('preserves executable input for native and contenteditable ARIA widgets', async ({ page }) => {
  await page.goto('/')
  const results = await page.evaluate(async () => {
    document.body.innerHTML = '<input role="combobox" aria-label="Editable choice">'
      + '<textarea role="searchbox" aria-label="Editable search"></textarea>'
      + '<div role="textbox" contenteditable="true" aria-label="Editable content"></div>'
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const results = []
    for (const name of ['Editable choice', 'Editable search', 'Editable content']) {
      const observation = await runtime.observe()
      const target = observation.elements.find(element => element.accessibleName === name)!
      const result = await runtime.execute({ type: 'input', target: target.handle, value: 'Written value' })
      const element = document.querySelector(`[aria-label="${name}"]`) as HTMLElement
      results.push({ name, actions: target.availableActions, status: result.status,
        actual: 'value' in element ? element.value : element.textContent })
    }
    return results
  })
  expect(results).toHaveLength(3)
  for (const result of results) {
    expect(result.actions, result.name).toContain('input')
    expect(result.status, result.name).toBe('succeeded')
    expect(result.actual, result.name).toBe('Written value')
  }
})

test('projects a visible virtual option onto its active combobox and reads the direct host value', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = ''
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:20px;top:20px;width:180px;height:32px'
    host.innerHTML = '<input aria-label="Renamed owner" readonly role="combobox" aria-controls="semantic-choices" aria-expanded="false">'
    const owner = host.querySelector('input')!
    const semantics = document.createElement('div')
    semantics.id = 'semantic-choices'
    semantics.setAttribute('role', 'listbox')
    semantics.hidden = true
    semantics.innerHTML = '<div role="option">Choice Z</div><div role="option">Choice A</div>'
    owner.addEventListener('click', () => {
      owner.setAttribute('aria-expanded', 'true')
      const portal = document.createElement('div')
      portal.id = 'visible-choices'
      portal.setAttribute('role', 'listbox')
      portal.style.cssText = 'position:fixed;left:20px;top:56px;z-index:2147480000;background:white'
      for (const label of ['Choice A', 'Choice Z']) {
        const proxy = document.createElement('div')
        proxy.textContent = label
        proxy.style.cssText = 'width:180px;height:32px;cursor:pointer'
        proxy.addEventListener('click', () => {
          host.title = label
          host.insertBefore(document.createTextNode(label), owner)
          owner.setAttribute('aria-expanded', 'false')
          portal.remove()
        })
        portal.append(proxy)
      }
      document.body.append(portal)
    })
    document.body.append(host, semantics)

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const before = await runtime.observe()
    const control = before.elements.find((element) => element.control?.label === 'Renamed owner')!
    const opening = await runtime.execute({ type: 'click', target: control.handle })
    if (!opening.observation) throw new Error('Opening the combobox returned no settled observation')
    const opened = opening.observation
    const proxies = opened.elements.filter((element) => ['Choice A', 'Choice Z'].includes(element.accessibleName ?? '')
      && element.availableActions?.includes('click'))
    const choice = proxies.find((element) => element.accessibleName === 'Choice Z'
      && element.role === 'option' && element.optionFor === control.control!.id)
    if (!choice) return { control, proxies }
    const selected = await runtime.execute({ type: 'click', target: choice.handle })
    const after = selected.observation ?? await runtime.observe()
    return {
      control,
      proxies,
      selected: { status: selected.status, dispatch: selected.status === 'succeeded' ? selected.dispatch : undefined },
      value: after.elements.find((element) => element.control?.id === control.control!.id)?.control?.value,
    }
  })

  expect(result.proxies).toEqual([
    expect.objectContaining({ accessibleName: 'Choice A', role: 'option', optionFor: result.control.control!.id }),
    expect.objectContaining({ accessibleName: 'Choice Z', role: 'option', optionFor: result.control.control!.id }),
  ])
  expect(result.selected).toEqual({ status: 'succeeded', dispatch: 'sent' })
  expect(result.value).toBe('Choice Z')
})

test('does not infer a combobox value from ancestor titles or sibling text', async ({ page }) => {
  await page.goto('/')
  const values = await page.evaluate(async () => {
    document.body.innerHTML = [
      '<section title="Ancestor value"><div><input aria-label="Ancestor owner" readonly role="combobox"></div></section>',
      '<div><span>Sibling value</span><input aria-label="Sibling owner" readonly role="combobox"></div>',
    ].join('')
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const observation = await (await createPageRuntime()).observe()
    return Object.fromEntries(observation.elements.filter((element) => element.control)
      .map((element) => [element.control!.label, element.control!.value]))
  })

  expect(values).toEqual({ 'Ancestor owner': '', 'Sibling owner': '' })
})

test('leaves duplicate visible virtual options unowned', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<input aria-label="Ambiguous owner" readonly role="combobox" aria-controls="semantic-list" aria-expanded="false"><div id="semantic-list" role="listbox" hidden><div role="option">Same choice</div></div>'
    const owner = document.querySelector('input')!
    owner.addEventListener('click', () => {
      owner.setAttribute('aria-expanded', 'true')
      const portal = document.createElement('div')
      portal.setAttribute('role', 'listbox')
      portal.style.cssText = 'position:fixed;left:20px;top:56px;z-index:2147480000;background:white'
      portal.innerHTML = '<div style="width:120px;height:24px;cursor:pointer">Same choice</div><div style="width:120px;height:24px;cursor:pointer">Same choice</div>'
      document.body.append(portal)
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const before = await runtime.observe()
    const control = before.elements.find((element) => element.control?.label === 'Ambiguous owner')!
    const opening = await runtime.execute({ type: 'click', target: control.handle })
    if (!opening.observation) throw new Error('Opening the combobox returned no settled observation')
    const opened = opening.observation
    return opened.elements.filter((element) => element.accessibleName === 'Same choice'
      && element.availableActions?.includes('click')).map((element) => ({ role: element.role, optionFor: element.optionFor }))
  })

  expect(result).toHaveLength(2)
  expect(result.every((element) => element.optionFor === undefined)).toBe(true)
})

test('selects a native option by its observed choice value using the fresh handle', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const select = document.createElement('select')
    select.setAttribute('aria-label', 'Neutral choice')
    select.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147480000'
    select.innerHTML = '<option value="alpha">Alpha label</option><option value="beta">Beta label</option>'
    let changes = 0
    select.addEventListener('change', () => { changes += 1 })
    document.body.append(select)

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const observation = await runtime.observe()
    const control = observation.elements.find((element) => element.accessibleName === 'Neutral choice')!
    const execution = await runtime.execute({ type: 'select', target: control.handle, value: 'beta' })
    return { choices: control.choices, execution, value: select.value, changes }
  })

  expect(result.choices).toContainEqual({ text: 'Beta label', value: 'beta', disabled: false })
  expect(result.execution).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(result.value).toBe('beta')
  expect(result.changes).toBe(1)
})

test('stops a batch when the first input replaces the next observed node', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const form = document.createElement('div')
    form.innerHTML = '<input aria-label="First field"><input aria-label="Second field">'
    form.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147480000'
    document.body.append(form)
    const first = form.querySelector<HTMLInputElement>('[aria-label="First field"]')!
    first.addEventListener('input', () => {
      const old = form.querySelector<HTMLInputElement>('[aria-label="Second field"]')!
      const replacement = old.cloneNode(true) as HTMLInputElement
      form.replaceChild(replacement, old)
    }, { once: true })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const observation = await runtime.observe()
    const one = observation.elements.find((element) => element.accessibleName === 'First field')!
    const two = observation.elements.find((element) => element.accessibleName === 'Second field')!
    const execution = await runtime.executeBatch([
      { type: 'input', target: one.handle, value: 'first' },
      { type: 'input', target: two.handle, value: 'second' },
    ])
    return { execution, first: first.value, second: form.querySelector<HTMLInputElement>('[aria-label="Second field"]')?.value }
  })

  expect(result.execution.status).toBe('partial')
  expect(result.execution.results).toHaveLength(2)
  expect(result.execution.results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(result.execution.results[1]).toMatchObject({ status: 'stale', dispatch: 'not-sent' })
  expect(result.execution.stoppedAt).toBe(1)
  expect(result.first).toBe('first')
  expect(result.second).toBe('')
})

test('observes composite controls and containers from DOM evidence instead of fixed roles', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const fixture = document.createElement('section')
    fixture.innerHTML = [
      '<div role="listbox" aria-label="Travel choices" tabindex="0" onclick="void 0" style="height: 20px; overflow-y: auto">',
      '  <div role="option" aria-label="Train">Train</div><div role="option" aria-label="Flight">Flight</div><div style="height: 80px"></div>',
      '</div>',
      '<div aria-label="Scrollable evidence" style="height: 20px; overflow-y: auto"><div style="height: 80px"></div></div>',
      '<div aria-label="Clickable card" tabindex="0" onclick="void 0">Card</div>',
      '<button role="combobox" aria-label="Station" aria-controls="station-list" aria-activedescendant="station-a">Station</button>',
      '<div id="station-list" role="listbox" aria-label="Station choices"><div id="station-a" role="option">Shanghai</div></div>',
    ].join('')
    document.body.append(fixture)
    const host = document.createElement('div')
    host.attachShadow({ mode: 'open' }).innerHTML = '<button aria-label="Shadow action">Open</button><span id="shadow-label">Shadow input</span><input aria-labelledby="shadow-label">'
    document.body.append(host)
  })

  const observation = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  const listbox = observation.elements.find((element) => element.accessibleName === 'Travel choices')
  const train = observation.elements.find((element) => element.accessibleName === 'Train')
  expect(listbox).toMatchObject({ tagName: 'div', role: 'listbox', availableActions: expect.arrayContaining(['click', 'scroll', 'focus']) })
  expect(train).toMatchObject({ role: 'option', parentHandle: listbox?.handle, relation: 'contains', availableActions: expect.arrayContaining(['click']) })
  expect(observation.elements.find((element) => element.accessibleName === 'Scrollable evidence')).toMatchObject({ availableActions: ['scroll'] })
  expect(observation.elements.find((element) => element.accessibleName === 'Clickable card')).toMatchObject({ availableActions: expect.arrayContaining(['click', 'focus']) })
  expect(observation.elements.find((element) => element.accessibleName === 'Shadow action')).toMatchObject({ tagName: 'button', availableActions: expect.arrayContaining(['click']) })
  const station = observation.elements.find((element) => element.accessibleName === 'Station')
  expect(station).toMatchObject({ state: { activeDescendant: 'station-a' } })
  expect(observation.elements.find((element) => element.accessibleName === 'Station choices')).toMatchObject({
    parentHandle: station?.handle, relation: 'controls',
  })
  expect(observation.elements.find((element) => element.accessibleName === 'Shadow input')).toMatchObject({ tagName: 'input' })
})

test('observes composed documents with per-action technical evidence and guarded inference', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const fixture = document.createElement('section')
    fixture.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147480000;background:white;padding:8px;width:320px'
    fixture.innerHTML = [
      '<button aria-label="Native action">Run</button>',
      '<div role="option" aria-label="Declared choice" tabindex="0">Choice</div>',
      '<div aria-label="Bounded singleton" style="display:inline-block;border:1px solid currentColor;padding:8px">Open</div>',
      '<div class="button city item" data-action="click" style="width:100%;height:120px">Token-only content</div>',
      '<button aria-label="Background action">Background</button>',
      '<div role="dialog" aria-modal="true"><button aria-label="Dialog action">Inside</button></div>',
    ].join('')
    document.body.append(fixture)

    const host = document.createElement('div')
    host.attachShadow({ mode: 'open' }).innerHTML = '<slot></slot>'
    const slotted = document.createElement('button')
    slotted.setAttribute('aria-label', 'Slotted action')
    host.append(slotted)
    document.body.append(host)

    const frame = document.createElement('iframe')
    document.body.append(frame)
    frame.contentDocument!.body.innerHTML = '<button aria-label="Frame action">Frame</button>'
  })

  const observation = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  const named = (name: string) => observation.elements.find((element) => element.accessibleName === name)
  expect(named('Native action')?.affordances).toContainEqual({
    action: 'click', source: 'native', evidence: expect.arrayContaining([{ kind: 'native-element' }]),
  })
  expect(named('Declared choice')?.affordances).toEqual(expect.arrayContaining([
    { action: 'click', source: 'declared', evidence: expect.arrayContaining([{ kind: 'aria-widget-role' }]) },
    { action: 'pressKey', source: 'declared', evidence: expect.arrayContaining([{ kind: 'aria-widget-role' }]) },
  ]))
  expect(named('Bounded singleton')?.affordances).toContainEqual({
    action: 'click', source: 'inferred', evidence: expect.arrayContaining([
      { kind: 'active-surface' }, { kind: 'hit-test-contained' }, { kind: 'named-local-boundary' },
    ]),
  })
  expect(named('Token-only content')).toBeUndefined()
  expect(named('Background action')).toBeDefined()
  expect(named('Slotted action')).toBeDefined()
  expect(named('Frame action')?.handle.documentId).not.toBe(observation.page.documentId)
})

test('computes composed elements and active surfaces once per document for a full runtime observation', async ({ page }) => {
  await page.goto('/')
  const counts = await page.evaluate(async () => {
    const rootAction = document.createElement('button')
    rootAction.setAttribute('aria-label', 'Root action')
    document.body.append(rootAction)
    const frame = document.createElement('iframe')
    document.body.append(frame)
    frame.contentDocument!.body.innerHTML = '<button aria-label="Frame action">Frame</button>'

    const observationModulePath: string = '/src/web/sdk-runtime/DomObservation.ts'
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const [{ DomObservation }, { createPageRuntime }] = await Promise.all([
      import(/* @vite-ignore */ observationModulePath) as Promise<typeof import('../../src/web/sdk-runtime/DomObservation.js')>,
      import(/* @vite-ignore */ runtimeModulePath) as Promise<typeof import('../../src/web/sdk-runtime/PageRuntime.js')>,
    ])
    type InternalObservation = {
      activeSurfaceRoots(document: Document, elements?: HTMLElement[]): HTMLElement[]
      collectComposedElements(document: Document): HTMLElement[]
    }
    const prototype = DomObservation.prototype as unknown as InternalObservation
    const originalActiveSurfaces = prototype.activeSurfaceRoots
    const originalComposedElements = prototype.collectComposedElements
    const activeSurfaceCalls = new Map<Document, number>()
    const composedElementCalls = new Map<Document, number>()
    prototype.activeSurfaceRoots = function (
      this: InstanceType<typeof DomObservation>,
      targetDocument: Document,
      elements?: HTMLElement[],
    ) {
      activeSurfaceCalls.set(targetDocument, (activeSurfaceCalls.get(targetDocument) ?? 0) + 1)
      return originalActiveSurfaces.call(this as unknown as InternalObservation, targetDocument, elements)
    }
    prototype.collectComposedElements = function (
      this: InstanceType<typeof DomObservation>,
      targetDocument: Document,
    ) {
      composedElementCalls.set(targetDocument, (composedElementCalls.get(targetDocument) ?? 0) + 1)
      return originalComposedElements.call(this as unknown as InternalObservation, targetDocument)
    }
    try {
      const runtime = await createPageRuntime()
      await runtime.observe()
      await runtime.observe()
      return {
        activeSurfaces: {
          root: activeSurfaceCalls.get(document) ?? 0,
          frame: activeSurfaceCalls.get(frame.contentDocument!) ?? 0,
        },
        composedElements: {
          root: composedElementCalls.get(document) ?? 0,
          frame: composedElementCalls.get(frame.contentDocument!) ?? 0,
        },
      }
    } finally {
      prototype.activeSurfaceRoots = originalActiveSurfaces
      prototype.collectComposedElements = originalComposedElements
    }
  })

  expect(counts).toEqual({
    activeSurfaces: { root: 2, frame: 2 },
    composedElements: { root: 2, frame: 2 },
  })
})

test('computes an element inferred-click evidence once per runtime observation', async ({ page }) => {
  await page.goto('/')
  const inferenceCalls = await page.evaluate(async () => {
    const target = document.createElement('div')
    target.setAttribute('aria-label', 'Single inference target')
    target.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147480000;width:160px;height:32px;cursor:pointer'
    document.body.append(target)
    const observationModulePath: string = '/src/web/sdk-runtime/DomObservation.ts'
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const [{ DomObservation }, { createPageRuntime }] = await Promise.all([
      import(/* @vite-ignore */ observationModulePath) as Promise<typeof import('../../src/web/sdk-runtime/DomObservation.js')>,
      import(/* @vite-ignore */ runtimeModulePath) as Promise<typeof import('../../src/web/sdk-runtime/PageRuntime.js')>,
    ])
    type InternalObservation = { inferredClickEvidence(element: HTMLElement): unknown }
    const prototype = DomObservation.prototype as unknown as InternalObservation
    const original = prototype.inferredClickEvidence
    let calls = 0
    prototype.inferredClickEvidence = function (
      this: InstanceType<typeof DomObservation>,
      element: HTMLElement,
    ) {
      if (element === target) calls += 1
      return original.call(this as unknown as InternalObservation, element)
    }
    try {
      await (await createPageRuntime()).observe()
      return calls
    } finally {
      prototype.inferredClickEvidence = original
    }
  })

  expect(inferenceCalls).toBe(1)
})

test('lets a local adapter supplement facts on the real element without dispatch access', async ({ page }) => {
  await page.goto('/')
  const adapted = await page.evaluate(async () => {
    const target = document.createElement('div')
    target.textContent = 'Neutral target'
    target.style.cssText = 'position:fixed;left:20px;top:20px;border:1px solid;padding:8px'
    document.body.append(target)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document, undefined, undefined, {
      supplement(element) {
        if (element !== target) return undefined
        return {
          accessibleName: 'Adapted target',
          role: 'treeitem',
          affordances: [{ action: 'pressKey', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
        }
      },
    })
    return (await runtime.observe()).elements.find((element) => element.accessibleName === 'Adapted target')
  })

  expect(adapted).toMatchObject({
    role: 'treeitem',
    availableActions: ['pressKey'],
    affordances: [{ action: 'pressKey', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
  })
})

test('preserves Generic facts after an adapter supplement throws once', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const target = document.createElement('button')
    target.setAttribute('aria-label', 'Generic target')
    target.style.cssText = 'position:fixed;left:20px;top:20px'
    document.body.append(target)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    let calls = 0
    const runtime = await createPageRuntime(document, undefined, undefined, {
      supplement(element) {
        if (element !== target) return undefined
        calls += 1
        throw new Error('supplement failed')
      },
    })
    await runtime.observe()
    const observation = await runtime.observe()
    return { calls, element: observation.elements.find((item) => item.accessibleName === 'Generic target') }
  })

  expect(result.calls).toBe(1)
  expect(result.element).toMatchObject({
    accessibleName: 'Generic target',
    tagName: 'button',
    availableActions: expect.any(Array),
  })
})

test('discovers and clicks plain repeated rows inside a scrollable result container', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const results = document.createElement('div')
    results.setAttribute('aria-label', 'Search results')
    results.style.cssText = 'height: 24px; overflow-y: auto'
    results.innerHTML = '<div>杭州市</div><div>杭州市区</div><div>杭州湾新区</div><div style="height: 80px"></div>'
    results.children[0]!.addEventListener('click', () => { document.body.dataset.selectedSearchResult = 'hangzhou' })
    document.body.prepend(results)
  })

  const result = await page.evaluate(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const observation = await runtime.observe()
    const option = observation.elements.find((element) => element.accessibleName === '杭州市')
    return {
      option,
      click: option ? await runtime.execute({ type: 'click', target: option.handle }) : undefined,
    }
  })

  expect(result.option).toMatchObject({ availableActions: expect.arrayContaining(['click']) })
  expect(result.click).toMatchObject({ status: 'succeeded' })
  await expect.poll(() => page.evaluate(() => document.body.dataset.selectedSearchResult)).toBe('hangzhou')
})

test('uses pointer cursor and repeated siblings without requiring a scroll container', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate<PageObservation>(async () => {
    const fixture = document.createElement('div')
    fixture.style.cssText = 'position:fixed;left:20px;top:20px;z-index:1000'
    fixture.innerHTML = [
      '<div><div style="width:120px;height:24px">First row</div><div style="width:120px;height:24px">Second row</div></div>',
      '<span style="display:block;width:120px;height:24px;cursor:pointer">Pointer target</span>',
      '<p style="display:block;width:120px;height:24px">Plain singleton</p>',
    ].join('')
    document.body.append(fixture)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })
  const named = (name: string) => observation.elements.find((element) => element.accessibleName === name)

  expect(named('First row')?.affordances).toContainEqual({
    action: 'click', source: 'inferred', evidence: expect.arrayContaining([{ kind: 'repeated-sibling-group' }]),
  })
  expect(named('Pointer target')?.affordances).toContainEqual({
    action: 'click', source: 'inferred', evidence: expect.arrayContaining([{ kind: 'pointer-cursor' }]),
  })
  expect(named('Plain singleton')).toBeUndefined()
})

test('suppresses an inferred click wrapper around its unique same-named editable control', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate<PageObservation>(async () => {
    const wrapper = document.createElement('div')
    wrapper.setAttribute('aria-label', 'Neutral editable')
    wrapper.style.cssText = 'position:fixed;left:20px;top:20px;z-index:1000;width:160px;height:32px;cursor:pointer'
    wrapper.innerHTML = '<div aria-label="Neutral editable" contenteditable="true" style="width:160px;height:32px"></div>'
    document.body.append(wrapper)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  const editableCandidates = observation.elements.filter((element) => element.accessibleName === 'Neutral editable')
  expect(editableCandidates).toHaveLength(1)
  expect(editableCandidates[0]).toMatchObject({
    availableActions: expect.arrayContaining(['input', 'focus']),
  })
})

test('suppresses an open-shadow inferred wrapper around its unique same-named editable control', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate<PageObservation>(async () => {
    const wrapper = document.createElement('div')
    wrapper.setAttribute('aria-label', 'Shadow neutral editable')
    wrapper.style.cssText = 'position:fixed;left:20px;top:20px;z-index:1000;width:160px;height:32px;cursor:pointer'
    wrapper.attachShadow({ mode: 'open' }).innerHTML = '<div aria-label="Shadow neutral editable" contenteditable="true" style="width:160px;height:32px"></div>'
    document.body.append(wrapper)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  const editableCandidates = observation.elements.filter((element) => element.accessibleName === 'Shadow neutral editable')
  expect(editableCandidates).toHaveLength(1)
  expect(editableCandidates[0]).toMatchObject({
    availableActions: expect.arrayContaining(['input', 'focus']),
  })
})

test('preserves click wrappers outside the exact editable-descendant suppression boundary', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate<PageObservation>(async () => {
    const fixture = document.createElement('section')
    fixture.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147480000;background:white'
    fixture.innerHTML = [
      '<label aria-label="Native wrapper" style="display:block;width:160px;height:32px">',
      '  <div aria-label="Native wrapper" contenteditable="true" style="width:160px;height:32px"></div>',
      '</label>',
      '<div aria-label="Declared wrapper" onclick="void 0" style="width:160px;height:32px">',
      '  <div aria-label="Declared wrapper" contenteditable="true" style="width:160px;height:32px"></div>',
      '</div>',
      '<div aria-label="Ambiguous wrapper" style="display:flex;width:160px;height:32px;cursor:pointer">',
      '  <div aria-label="Ambiguous wrapper" contenteditable="true" style="width:80px;height:32px"></div>',
      '  <div aria-label="Ambiguous wrapper" contenteditable="true" style="width:80px;height:32px"></div>',
      '</div>',
      '<div aria-label="Nonoverlapping wrapper" style="position:relative;width:160px;height:32px;cursor:pointer">',
      '  <div aria-label="Nonoverlapping wrapper" contenteditable="true" style="position:absolute;left:200px;top:0;width:160px;height:32px"></div>',
      '</div>',
      '<div aria-label="Noncontained wrapper" style="width:160px;height:32px;cursor:pointer"></div>',
      '<div aria-label="Noncontained wrapper" contenteditable="true" style="width:160px;height:32px"></div>',
    ].join('')
    document.body.append(fixture)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })
  const clickOnly = (name: string) => observation.elements.find((element) =>
    element.accessibleName === name && element.availableActions?.length === 1 && element.availableActions[0] === 'click')

  expect(clickOnly('Native wrapper')?.affordances?.[0]?.source).toBe('native')
  expect(clickOnly('Declared wrapper')?.affordances?.[0]?.source).toBe('declared')
  expect(clickOnly('Ambiguous wrapper')?.affordances?.[0]?.source).toBe('inferred')
  expect(clickOnly('Nonoverlapping wrapper')?.affordances?.[0]?.source).toBe('inferred')
  expect(clickOnly('Noncontained wrapper')?.affordances?.[0]?.source).toBe('inferred')
})

test('preserves a partially overlapped inferred wrapper with a delegated click surface', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const wrapper = document.createElement('div')
    wrapper.setAttribute('aria-label', 'Partial delegated wrapper')
    wrapper.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147480000;width:160px;height:32px;cursor:pointer;background:white'
    wrapper.innerHTML = '<div aria-label="Partial delegated wrapper" contenteditable="true" style="position:absolute;left:140px;top:0;width:40px;height:32px"></div>'
    wrapper.addEventListener('click', () => { document.body.dataset.partialDelegatedClick = 'true' })
    document.body.append(wrapper)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const observation = await runtime.observe()
    const clickSurface = observation.elements.find((element) => element.accessibleName === 'Partial delegated wrapper'
      && element.availableActions?.length === 1 && element.availableActions[0] === 'click')
    return {
      clickSurface,
      execution: clickSurface ? await runtime.execute({ type: 'click', target: clickSurface.handle }) : undefined,
      delegated: document.body.dataset.partialDelegatedClick,
    }
  })

  expect(result.clickSurface?.affordances?.[0]?.source).toBe('inferred')
  expect(result.execution).toMatchObject({ status: 'succeeded' })
  expect(result.delegated).toBe('true')
})

test('settles asynchronous post-action mutations before returning a fresh observation', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const NativeMutationObserver = window.MutationObserver
    let observers = 0
    let disconnects = 0
    class TrackingMutationObserver extends NativeMutationObserver {
      constructor(callback: MutationCallback) {
        super(callback)
        observers += 1
      }

      override disconnect() {
        disconnects += 1
        super.disconnect()
      }
    }
    window.MutationObserver = TrackingMutationObserver
    try {
      const surface = document.createElement('section')
      const save = document.createElement('button')
      save.setAttribute('aria-label', 'Save async item')
      surface.append(save)
      document.body.append(surface)
      save.addEventListener('click', () => {
        save.setAttribute('aria-busy', 'true')
        window.setTimeout(() => {
          surface.remove()
          const next = document.createElement('button')
          next.setAttribute('aria-label', 'Add another async item')
          document.body.append(next)
        }, 100)
      })
      const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
      const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
      const runtime = await createPageRuntime()
      const target = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Save async item')!
      const action = await runtime.execute({ type: 'click', target: target.handle })
      return {
        action,
        observers,
        disconnects,
        hasNext: action.observation?.elements.some((element) => element.accessibleName === 'Add another async item'),
      }
    } finally {
      window.MutationObserver = NativeMutationObserver
    }
  })

  expect(result.action).toMatchObject({ status: 'succeeded' })
  expect(result.hasNext).toBe(true)
  expect(result.observers).toBe(1)
  expect(result.disconnects).toBe(1)
})

test('waits for a delayed mutation while a dispatch-triggered animation is active', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const surface = document.createElement('section')
    const save = document.createElement('button')
    save.setAttribute('aria-label', 'Save delayed item')
    surface.append(save)
    document.body.append(surface)
    save.addEventListener('click', () => {
      save.animate([{ opacity: 1 }, { opacity: 0.9 }], { duration: 160 })
      window.setTimeout(() => {
        surface.remove()
        const next = document.createElement('button')
        next.setAttribute('aria-label', 'Delayed item saved')
        document.body.append(next)
      }, 100)
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const target = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Save delayed item')!
    return runtime.execute({ type: 'click', target: target.handle })
  })

  expect(result.observation?.elements.some((element) => element.accessibleName === 'Save delayed item')).toBe(false)
  expect(result.observation?.elements.some((element) => element.accessibleName === 'Delayed item saved')).toBe(true)
})

test('settles a post-action mutation scheduled across two animation frames', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const trigger = document.createElement('button')
    trigger.setAttribute('aria-label', 'Open deferred surface')
    document.body.append(trigger)
    trigger.addEventListener('click', () => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const settled = document.createElement('button')
        settled.setAttribute('aria-label', 'Deferred surface ready')
        document.body.append(settled)
      }))
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const target = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Open deferred surface')!
    return runtime.execute({ type: 'click', target: target.handle })
  })

  expect(result.observation?.elements.some((element) => element.accessibleName === 'Deferred surface ready')).toBe(true)
})

test('settles asynchronous mutations inside an observed open shadow root', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const host = document.createElement('div')
    const shadow = host.attachShadow({ mode: 'open' })
    shadow.innerHTML = '<button aria-label="Start shadow update">Start</button>'
    document.body.append(host)
    const target = shadow.querySelector('button')!
    target.addEventListener('click', () => {
      target.setAttribute('aria-busy', 'true')
      window.setTimeout(() => { shadow.innerHTML = '<button aria-label="Shadow settled result">Done</button>' }, 100)
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const handle = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Start shadow update')!.handle
    return runtime.execute({ type: 'click', target: handle })
  })

  expect(result).toMatchObject({ status: 'succeeded' })
  expect(result.observation?.elements.some((element) => element.accessibleName === 'Shadow settled result')).toBe(true)
})

test('settles asynchronous mutations inside an observed same-origin frame', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    const frameDocument = frame.contentDocument!
    frameDocument.body.innerHTML = '<button aria-label="Start frame update">Start</button>'
    const target = frameDocument.querySelector('button')!
    target.addEventListener('click', () => {
      target.setAttribute('aria-busy', 'true')
      window.setTimeout(() => { frameDocument.body.innerHTML = '<button aria-label="Frame settled result">Done</button>' }, 100)
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const handle = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Start frame update')!.handle
    return runtime.execute({ type: 'click', target: handle })
  })

  expect(result).toMatchObject({ status: 'succeeded' })
  expect(result.observation?.elements.some((element) => element.accessibleName === 'Frame settled result')).toBe(true)
})

test('caps post-action settling when DOM mutations do not become quiet', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const target = document.createElement('button')
    target.setAttribute('aria-label', 'Start continuous updates')
    document.body.append(target)
    let interval: number | undefined
    target.addEventListener('click', () => {
      target.dataset.tick = '0'
      interval = window.setInterval(() => {
        target.dataset.tick = String(Number(target.dataset.tick ?? '0') + 1)
      }, 10)
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const handle = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Start continuous updates')!.handle
    const startedAt = performance.now()
    const action = await runtime.execute({ type: 'click', target: handle })
    const elapsed = performance.now() - startedAt
    if (interval !== undefined) window.clearInterval(interval)
    return { action, elapsed, ticks: Number(target.dataset.tick ?? '0') }
  })

  expect(result.action).toMatchObject({ status: 'succeeded' })
  expect(result.ticks).toBeGreaterThan(5)
  expect(result.elapsed).toBeGreaterThan(350)
  expect(result.elapsed).toBeLessThan(550)
})

test('returns uncertain when user takeover invalidates the page during post-action settling', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const target = document.createElement('button')
    target.setAttribute('aria-label', 'Start takeover boundary')
    document.body.append(target)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    target.addEventListener('click', () => {
      target.setAttribute('aria-busy', 'true')
      window.setTimeout(() => runtime.invalidateForUserTakeover(target), 25)
      window.setTimeout(() => target.remove(), 100)
    })
    const handle = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Start takeover boundary')!.handle
    return runtime.execute({ type: 'click', target: handle })
  })

  expect(result).toEqual({
    status: 'uncertain',
    message: 'Page changed while the dispatched action was settling',
    observation: null,
  })
})

test('does not wait for future mutations when dispatch produces no DOM mutation', async ({ page }) => {
  await page.goto('/')
  const changedBeforeReturn = await page.evaluate(async () => {
    const target = document.createElement('button')
    target.setAttribute('aria-label', 'Schedule later change')
    document.body.append(target)
    target.addEventListener('click', () => {
      window.setTimeout(() => { target.dataset.lateChange = 'true' }, 100)
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const handle = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Schedule later change')!.handle
    await runtime.execute({ type: 'click', target: handle })
    return target.dataset.lateChange === 'true'
  })

  expect(changedBeforeReturn).toBe(false)
})

test('acts on host controls beneath its own open-shadow runtime overlay', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const fixture = document.createElement('section')
    fixture.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147480000;width:180px;height:100px;background:white'
    fixture.innerHTML = [
      '<select aria-label="Covered host select" style="display:block;width:180px;height:40px">',
      '  <option value="alpha">Alpha</option><option value="beta">Beta</option>',
      '</select>',
      '<input aria-label="Covered host input" style="display:block;width:180px;height:40px;margin-top:20px">',
    ].join('')
    document.body.append(fixture)

    const runtimeRoot = document.createElement('div')
    runtimeRoot.setAttribute('data-maycur-ai-runtime', '')
    runtimeRoot.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147481000;width:180px;height:100px'
    runtimeRoot.attachShadow({ mode: 'open' }).innerHTML = '<div style="width:180px;height:100px;background:rgba(0,0,0,.1)">SDK panel</div>'
    document.body.append(runtimeRoot)

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const first = await runtime.observe()
    const select = first.elements.find((element) => element.accessibleName === 'Covered host select')!
    const selectResult = await runtime.execute({ type: 'select', target: select.handle, value: 'beta' })
    const fresh = selectResult.observation ?? await runtime.observe()
    const input = fresh.elements.find((element) => element.accessibleName === 'Covered host input')!
    const inputResult = await runtime.execute({ type: 'input', target: input.handle, value: 'underlay' })
    return {
      selectResult,
      inputResult,
      selectValue: (fixture.querySelector('select') as HTMLSelectElement).value,
      inputValue: (fixture.querySelector('input') as HTMLInputElement).value,
    }
  })

  expect(result.selectResult).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(result.inputResult).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(result.selectValue).toBe('beta')
  expect(result.inputValue).toBe('underlay')
})

test('does not pierce a marked light-DOM external overlay', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const select = document.createElement('select')
    select.setAttribute('aria-label', 'Externally covered select')
    select.style.cssText = 'position:fixed;left:20px;top:20px;width:180px;height:40px'
    select.innerHTML = '<option value="before">Before</option><option value="after">After</option>'
    const overlay = document.createElement('div')
    overlay.setAttribute('data-maycur-ai-runtime', '')
    overlay.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147481000;width:180px;height:40px;background:rgba(0,0,0,.1)'
    document.body.append(select, overlay)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const target = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Externally covered select')!
    return { action: await runtime.execute({ type: 'select', target: target.handle, value: 'after' }), value: select.value }
  })

  expect(result.action).toMatchObject({
    status: 'rejected', dispatch: 'not-sent', failure: { code: 'ELEMENT_NOT_INTERACTABLE' },
  })
  expect(result.value).toBe('before')
})

test('does not infer clicks for repeated siblings with identical static text', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate<PageObservation>(async () => {
    const fixture = document.createElement('div')
    fixture.style.cssText = 'position:fixed;left:20px;top:20px;z-index:1000'
    fixture.innerHTML = [
      '<div style="width:120px;height:24px">Repeated status</div>',
      '<div style="width:120px;height:24px">  Repeated   status  </div>',
    ].join('')
    document.body.append(fixture)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  expect(observation.elements.some((element) =>
    element.accessibleName === 'Repeated status' && element.availableActions?.includes('click') === true)).toBe(false)
})

test('infers repeated siblings in a same-origin frame without top-realm coupling', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate<PageObservation>(async () => {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    frame.contentDocument!.body.innerHTML = [
      '<div style="width:120px;height:24px">Frame first row</div>',
      '<div style="width:120px;height:24px">Frame second row</div>',
    ].join('')
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  expect(observation.elements.find((element) => element.accessibleName === 'Frame first row')?.affordances).toContainEqual({
    action: 'click', source: 'inferred', evidence: expect.arrayContaining([{ kind: 'repeated-sibling-group' }]),
  })
})

test('inherits same-origin access for about:blank and srcdoc frames and preserves frame relations', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate<PageObservation>(async () => {
    const blank = document.createElement('iframe')
    blank.setAttribute('aria-label', 'Blank frame')
    blank.src = 'about:blank'
    document.body.append(blank)
    blank.contentDocument!.body.innerHTML = '<button aria-label="Blank frame action">Blank</button>'
    const srcdoc = document.createElement('iframe')
    srcdoc.setAttribute('aria-label', 'Srcdoc frame')
    srcdoc.srcdoc = '<button aria-label="Srcdoc frame action">Srcdoc</button>'
    const loaded = new Promise<void>((resolve) => srcdoc.addEventListener('load', () => resolve(), { once: true }))
    document.body.append(srcdoc)
    await loaded
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })
  const named = (name: string) => observation.elements.find((element) => element.accessibleName === name)!

  expect(named('Blank frame')).toBeDefined()
  expect(named('Srcdoc frame')).toBeDefined()
  expect(named('Blank frame')).not.toHaveProperty('unsupportedBoundary')
  expect(named('Srcdoc frame')).not.toHaveProperty('unsupportedBoundary')
  expect(named('Blank frame action')).toMatchObject({ parentHandle: named('Blank frame').handle, relation: 'frame' })
  expect(named('Srcdoc frame action')).toMatchObject({ parentHandle: named('Srcdoc frame').handle, relation: 'frame' })
})

test('reports trusted input from observed same-origin frames and detaches removed frame documents', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const frame = document.createElement('iframe')
    frame.setAttribute('title', 'Editable frame')
    document.body.append(frame)
    frame.contentDocument!.body.innerHTML = '<input aria-label="Frame edit">'

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const detectorModulePath: string = '/src/web/sdk-runtime/UserTakeoverDetector.ts'
    const [{ createPageRuntime }, { UserTakeoverDetector }] = await Promise.all([
      import(/* @vite-ignore */ runtimeModulePath) as Promise<typeof import('../../src/web/sdk-runtime/PageRuntime.js')>,
      import(/* @vite-ignore */ detectorModulePath) as Promise<typeof import('../../src/web/sdk-runtime/UserTakeoverDetector.js')>,
    ])
    const takeovers: Array<{ eventType: string, isTrusted: boolean }> = []
    const detector = new UserTakeoverDetector(document, ({ eventType, isTrusted }) => {
      takeovers.push({ eventType, isTrusted })
    })
    detector.start()
    const runtime = await createPageRuntime(
      document,
      (fn) => detector.withAiAction(fn),
      undefined,
      undefined,
      (documents) => detector.reconcileDocuments(documents),
    )
    await runtime.observe()
    ;(window as unknown as { iframeTakeoverTest: unknown }).iframeTakeoverTest = {
      detector, frame, oldDocument: frame.contentDocument!, runtime, takeovers,
    }
  })

  await page.frameLocator('iframe[title="Editable frame"]').getByLabel('Frame edit').fill('human')
  const takeovers = await page.evaluate(async () => {
    const state = (window as unknown as { iframeTakeoverTest: {
      detector: { stop(): void }
      frame: HTMLIFrameElement
      oldDocument: Document
      runtime: { observe(): Promise<PageObservation> }
      takeovers: Array<{ eventType: string, isTrusted: boolean }>
    } }).iframeTakeoverTest
    state.frame.remove()
    await state.runtime.observe()
    state.oldDocument.querySelector('input')!.dispatchEvent(new Event('input', { bubbles: true }))
    state.detector.stop()
    return state.takeovers
  })

  expect(takeovers).toEqual([{ eventType: 'input', isTrusted: true }])
})

test('keeps ARIA IDREF relations inside their originating open ShadowRoot', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const firstHost = document.createElement('div')
    firstHost.attachShadow({ mode: 'open' }).innerHTML = '<button role="combobox" aria-label="First owner" aria-controls="popup">Open</button><div id="popup" role="listbox" aria-label="First popup" style="height:20px"></div>'
    const secondHost = document.createElement('div')
    secondHost.attachShadow({ mode: 'open' }).innerHTML = '<div id="popup" role="listbox" aria-label="Second popup" style="height:20px"></div>'
    document.body.append(firstHost, secondHost)
  })

  const observation = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  const owner = observation.elements.find((element) => element.accessibleName === 'First owner')
  expect(observation.elements.find((element) => element.accessibleName === 'First popup')).toMatchObject({ parentHandle: owner?.handle, relation: 'controls' })
  expect(observation.elements.find((element) => element.accessibleName === 'Second popup')).not.toHaveProperty('parentHandle')
})

test('uses browser-compatible input events and focuses the requested click target', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const input = document.createElement('input')
    input.setAttribute('aria-label', 'Eventful input')
    const events: string[] = []
    for (const type of ['beforeinput', 'input', 'change', 'blur']) input.addEventListener(type, () => events.push(type))
    document.body.append(input)
    const option = document.createElement('div')
    option.setAttribute('role', 'option')
    option.setAttribute('aria-label', 'Focusable option')
    option.tabIndex = 0
    option.innerHTML = '<span>Choose</span>'
    document.body.append(option)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const observation = await runtime.observe()
    const inputHandle = observation.elements.find((element) => element.accessibleName === 'Eventful input')!.handle
    const optionHandle = observation.elements.find((element) => element.accessibleName === 'Focusable option')!.handle
    const inputResult = await runtime.execute({
      type: 'input', target: inputHandle, value: 'after',
      expectedEffect: { kind: 'value', target: inputHandle, equals: 'after' },
    })
    const clickResult = await runtime.execute({ type: 'click', target: (await runtime.observe()).elements.find((element) => element.accessibleName === 'Focusable option')!.handle })
    return { inputResult, clickResult, events, focused: document.activeElement === option }
  })

  expect(result.inputResult).toMatchObject({ status: 'succeeded', effect: 'satisfied' })
  expect(result.events).toEqual(['beforeinput', 'input', 'change', 'blur'])
  expect(result.clickResult).toMatchObject({ status: 'succeeded' })
  expect(result.focused).toBe(true)
})

test('reports trusted user input while an AI action waits for DOM stability', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const target = document.createElement('input')
    target.setAttribute('aria-label', 'AI input')
    target.style.cssText = 'position:fixed;left:20px;top:20px;width:120px;height:24px'
    const manual = document.createElement('input')
    manual.setAttribute('aria-label', 'Manual edit')
    manual.style.cssText = 'position:fixed;left:20px;top:80px;width:120px;height:24px'
    document.body.append(target, manual)

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const detectorModulePath: string = '/src/web/sdk-runtime/UserTakeoverDetector.ts'
    const [{ createPageRuntime }, { UserTakeoverDetector }] = await Promise.all([
      import(/* @vite-ignore */ runtimeModulePath) as Promise<typeof import('../../src/web/sdk-runtime/PageRuntime.js')>,
      import(/* @vite-ignore */ detectorModulePath) as Promise<typeof import('../../src/web/sdk-runtime/UserTakeoverDetector.js')>,
    ])
    const takeovers: Array<{ eventType: string, isTrusted: boolean }> = []
    const detector = new UserTakeoverDetector(document, ({ eventType, isTrusted }) => {
      takeovers.push({ eventType, isTrusted })
    })
    detector.start()
    const runtime = await createPageRuntime(document, (fn) => detector.withAiAction(fn))
    const observed = await runtime.observe()
    const handle = observed.elements.find((element) => element.accessibleName === 'AI input')!.handle

    const nativeRect = target.getBoundingClientRect.bind(target)
    let rectReads = 0
    target.getBoundingClientRect = () => {
      rectReads += 1
      if (rectReads >= 2) document.body.dataset.aiActionPreflight = 'waiting'
      const rect = nativeRect()
      return DOMRect.fromRect({ x: rect.x + rectReads * 3, y: rect.y, width: rect.width, height: rect.height })
    }
    const pending = runtime.execute({ type: 'input', target: handle, value: 'sdk' })
    ;(window as unknown as { aiActionGuardTest: unknown }).aiActionGuardTest = {
      detector, runtime, pending, takeovers, restoreRect: () => { target.getBoundingClientRect = nativeRect },
    }
  })

  await expect.poll(() => page.evaluate(() => document.body.dataset.aiActionPreflight)).toBe('waiting')
  await page.getByLabel('Manual edit').fill('human')
  const result = await page.evaluate(async () => {
    const state = (window as unknown as { aiActionGuardTest: {
      detector: { stop(): void }
      runtime: { observe(): Promise<PageObservation>, execute(action: RuntimePageAction): Promise<unknown> }
      pending: Promise<unknown>
      takeovers: Array<{ eventType: string, isTrusted: boolean }>
      restoreRect(): void
    } }).aiActionGuardTest
    await state.pending
    state.restoreRect()
    const target = (await state.runtime.observe()).elements.find((element) => element.accessibleName === 'AI input')!.handle
    const sdkResult = await state.runtime.execute({ type: 'input', target, value: 'sdk' })
    state.detector.stop()
    return { sdkResult, takeovers: state.takeovers }
  })

  expect(result.sdkResult).toMatchObject({ status: 'succeeded' })
  expect(result.takeovers).toEqual([{ eventType: 'input', isTrusted: true }])
})

test('executes stable DOM primitives once through hit testing and keyboard dispatch', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const fixture = document.createElement('section')
    fixture.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147480000;background:white;padding:12px'
    fixture.innerHTML = [
      '<div role="button" aria-label="Wrapper action" tabindex="0" style="width:140px;height:44px;border:1px solid"><span>Run once</span></div>',
      '<div role="treeitem" aria-label="Expandable node" tabindex="0" aria-expanded="false">Node</div>',
      '<div role="listbox" aria-label="Custom choices" tabindex="0"><div role="option">One</div></div>',
      '<button aria-label="Moving action" style="position:relative">Moving</button>',
    ].join('')
    document.body.append(fixture)
    const wrapper = fixture.querySelector<HTMLElement>('[aria-label="Wrapper action"]')!
    const span = wrapper.querySelector('span')!
    let clicks = 0
    wrapper.addEventListener('click', () => { clicks += 1 })
    const blocker = document.createElement('div')
    blocker.style.cssText = 'position:fixed;left:75px;top:33px;width:30px;height:18px;z-index:2147480001;background:black'
    document.body.append(blocker)
    const node = fixture.querySelector<HTMLElement>('[aria-label="Expandable node"]')!
    const keys: string[] = []
    node.addEventListener('keydown', (event) => {
      keys.push(event.key)
      if (event.key === 'ArrowRight') node.setAttribute('aria-expanded', 'true')
    })
    const moving = fixture.querySelector<HTMLElement>('[aria-label="Moving action"]')!
    let movingClicks = 0
    moving.addEventListener('click', () => { movingClicks += 1 })

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const first = await runtime.observe()
    const byName = (name: string) => first.elements.find((element) => element.accessibleName === name)!
    const wrapperResult = await runtime.execute({ type: 'click', target: byName('Wrapper action').handle })
    const second = wrapperResult.status === 'succeeded' ? wrapperResult.observation : await runtime.observe()
    const nodeHandle = second.elements.find((element) => element.accessibleName === 'Expandable node')!.handle
    const keyResult = await runtime.execute({
      type: 'pressKey', target: nodeHandle, key: 'ArrowRight',
      expectedEffect: { kind: 'state', target: nodeHandle, key: 'expanded', equals: true },
    })
    const third = keyResult.status === 'succeeded' ? keyResult.observation : await runtime.observe()
    const custom = third.elements.find((element) => element.accessibleName === 'Custom choices')!
    const selectResult = await runtime.execute({ type: 'select', target: custom.handle, value: 'One' })
    const fourth = selectResult.observation ?? await runtime.observe()
    const movingHandle = fourth.elements.find((element) => element.accessibleName === 'Moving action')!.handle
    const started = performance.now()
    let offset = 0
    const animate = () => {
      offset += 3
      moving.style.left = `${offset}px`
      if (performance.now() - started < 420) requestAnimationFrame(animate)
    }
    requestAnimationFrame(animate)
    const movingResult = await runtime.execute({ type: 'click', target: movingHandle })
    return { wrapperResult, keyResult, selectResult, movingResult, clicks, keys, movingClicks, hitWasDescendant: span === wrapper.firstElementChild }
  })

  expect(result.wrapperResult).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(result.clicks).toBe(1)
  expect(result.hitWasDescendant).toBe(true)
  expect(result.keyResult).toMatchObject({ status: 'succeeded', dispatch: 'sent', effect: 'satisfied' })
  expect(result.keys).toEqual(['ArrowRight'])
  expect(result.selectResult).toMatchObject({ status: 'rejected', dispatch: 'not-sent', failure: { code: 'ELEMENT_TYPE_MISMATCH' } })
  expect(result.movingResult).toMatchObject({ status: 'blocked', dispatch: 'not-sent', failure: { code: 'ELEMENT_NOT_STABLE' } })
  expect(result.movingClicks).toBe(0)
})

test('allows clicking a readonly input that opens a picker but never advertises text input', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const picker = document.createElement('input')
    picker.readOnly = true
    picker.setAttribute('aria-label', 'Date picker trigger')
    picker.addEventListener('click', () => { document.body.dataset.pickerOpened = 'true' })
    document.body.append(picker)
  })

  const result = await page.evaluate(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const trigger = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Date picker trigger')!
    return { trigger, click: await runtime.execute({ type: 'click', target: trigger.handle }) }
  })

  expect(result.trigger.availableActions).toEqual(expect.arrayContaining(['click', 'focus']))
  expect(result.trigger.availableActions).not.toContain('input')
  expect(result.click).toMatchObject({ status: 'succeeded' })
  await expect.poll(() => page.evaluate(() => document.body.dataset.pickerOpened)).toBe('true')
})

test('opens a non-modal role dialog without guessing a surface effect', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const open = document.createElement('button')
    open.type = 'button'
    open.setAttribute('aria-label', 'Open generic dialog')
    open.addEventListener('click', () => {
      const dialog = document.createElement('div')
      dialog.setAttribute('role', 'dialog')
      dialog.textContent = 'Generic dialog content'
      document.body.append(dialog)
    })
    document.body.append(open)
  })

  const result = await page.evaluate(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const open = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Open generic dialog')!
    return runtime.execute({ type: 'click', target: open.handle })
  })

  expect(result.status).toBe('succeeded')
  if (result.status !== 'succeeded') throw new Error(result.message)
  expect(result.observation.content).toContain('Generic dialog content')
})

test('keeps a portal picker available beside a non-modal role dialog', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.textContent = 'Travel dialog'
    const picker = document.createElement('input')
    picker.setAttribute('aria-label', 'Departure city')
    dialog.append(picker)

    const popup = document.createElement('div')
    popup.setAttribute('role', 'listbox')
    popup.setAttribute('aria-label', 'City results')
    popup.innerHTML = '<div role="option">杭州市</div>'
    document.body.append(dialog, popup)
  })

  const observation = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  expect(observation.elements.find((element) => element.accessibleName === '杭州市')).toMatchObject({
    role: 'option',
    availableActions: expect.arrayContaining(['click']),
  })
})

test('focuses elements and verifies target-container scrolling from DOM facts', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const focusable = document.createElement('input')
    focusable.setAttribute('aria-label', 'Focus target')
    const panel = document.createElement('div')
    panel.setAttribute('aria-label', 'Scrollable target')
    panel.style.cssText = 'height: 20px; overflow-y: auto'
    panel.innerHTML = '<div style="height: 100px"></div>'
    document.body.append(focusable, panel)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const observation = await runtime.observe()
    const focus = observation.elements.find((element) => element.accessibleName === 'Focus target')!
    const focusResult = await runtime.execute({ type: 'focus', target: focus.handle })
    const scroll = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Scrollable target')!
    const scrollResult = await runtime.execute({
      type: 'scroll', target: scroll.handle, direction: 'down', amount: 30,
      expectedEffect: { kind: 'scroll', target: scroll.handle, moved: 'y' },
    })
    return { focusResult, scrollResult, focused: document.activeElement === focusable, scrollTop: panel.scrollTop }
  })

  expect(result.focusResult).toMatchObject({ status: 'succeeded' })
  expect(result.focused).toBe(true)
  expect(result.scrollResult).toMatchObject({ status: 'succeeded', effect: 'satisfied' })
  expect(result.scrollTop).toBeGreaterThan(0)
})

test('rejects unavailable and mismatched DOM actions with a refreshed observation', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const fixture = document.createElement('section')
    fixture.innerHTML = '<select aria-label="Region"><option value="north">North</option></select><select aria-label="Duplicate"><option value="same">First label</option><option value="same">Second label</option></select><button aria-label="Open">Open</button><input aria-label="Locked value" value="before"><input aria-label="Read only" readonly value="before">'
    fixture.querySelector('input')!.addEventListener('input', (event) => { (event.currentTarget as HTMLInputElement).value = 'before' })
    document.body.append(fixture)
  })

  const result = await page.evaluate(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const select = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Region')!
    const unavailable = await runtime.execute({ type: 'select', target: select.handle, value: 'Missing' })
    const button = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Open')!
    const mismatch = await runtime.execute({ type: 'input', target: button.handle, value: 'x' })
    const input = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Locked value')!
    const readback = await runtime.execute({ type: 'input', target: input.handle, value: 'after' })
    const readOnly = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Read only')!
    const readonly = await runtime.execute({ type: 'input', target: readOnly.handle, value: 'after' })
    const duplicate = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Duplicate')!
    const duplicateResult = await runtime.execute({ type: 'select', target: duplicate.handle, value: 'Second label' })
    return {
      unavailable,
      mismatch,
      readback,
      readonly,
      duplicate: { result: duplicateResult, selectedText: (document.querySelector('[aria-label="Duplicate"]') as HTMLSelectElement).selectedOptions[0]!.text },
    }
  })

  expect(result.unavailable).toMatchObject({ status: 'rejected', failure: { code: 'OPTION_NOT_AVAILABLE' }, observation: { page: { pageRevision: 2 } } })
  expect(result.mismatch).toMatchObject({ status: 'rejected', failure: { code: 'ELEMENT_TYPE_MISMATCH' } })
  expect(result.readback).toMatchObject({ status: 'succeeded', dispatch: 'sent', effect: 'not-applicable' })
  expect(result.readonly).toMatchObject({ status: 'rejected', failure: { code: 'ELEMENT_NOT_INTERACTABLE' } })
  expect(result.duplicate).toMatchObject({ result: { status: 'succeeded' }, selectedText: 'Second label' })
})

test('leaves the background available for a modeless dialog but hides it for a modal surface', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const background = document.createElement('button')
    background.setAttribute('aria-label', 'Background action')
    document.body.append(background)
    const dialog = document.createElement('dialog')
    dialog.innerHTML = '<button aria-label="Foreground action">Continue</button>'
    document.body.append(dialog)
    dialog.open = true
  })

  const modeless = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  expect(modeless.elements.map((element) => element.accessibleName)).toContain('Background action')

  await page.evaluate(() => {
    const dialog = document.querySelector('dialog')!
    dialog.close()
    dialog.showModal()
  })
  const modal = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })

  expect(modal.elements.map((element) => element.accessibleName)).toContain('Foreground action')
  expect(modal.elements.map((element) => element.accessibleName)).not.toContain('Background action')
})

test('orders a blocking custom dialog and its higher portal above the background', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const background = document.createElement('button')
    background.setAttribute('aria-label', 'Covered background action')
    const overlay = document.createElement('div')
    overlay.style.cssText = 'position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.35)'
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    dialog.style.cssText = 'position:absolute;left:80px;top:80px;width:260px;height:160px;background:white'
    dialog.innerHTML = '<button aria-label="Custom foreground action">Continue</button>'
    overlay.append(dialog)
    const portal = document.createElement('div')
    portal.setAttribute('role', 'listbox')
    portal.setAttribute('aria-label', 'Portal choices')
    portal.style.cssText = 'position:fixed;left:100px;top:120px;z-index:1001;background:white'
    portal.innerHTML = '<div role="option" aria-label="Portal option">Choice</div>'
    document.body.append(background, overlay, portal)
  })

  const observation = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })
  const names = observation.elements.map((element) => element.accessibleName)

  expect(names).toContain('Custom foreground action')
  expect(names).toContain('Portal option')
  expect(names).not.toContain('Covered background action')
})

test('treats a full-viewport overlay sibling as evidence that an aria-modal dialog blocks the background', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const background = document.createElement('button')
    background.setAttribute('aria-label', 'Sibling-covered background')
    const overlay = document.createElement('div')
    overlay.style.cssText = 'position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.35)'
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    dialog.style.cssText = 'position:fixed;left:80px;top:80px;width:260px;height:160px;z-index:1001;background:white'
    dialog.innerHTML = '<button aria-label="Sibling dialog action">Continue</button>'
    document.body.append(background, overlay, dialog)
  })

  const observation = await page.evaluate<PageObservation>(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    return (await createPageRuntime()).observe()
  })
  const names = observation.elements.map((element) => element.accessibleName)

  expect(names).toContain('Sibling dialog action')
  expect(names).not.toContain('Sibling-covered background')
})

test('rejects targetless keyboard input when the active element is behind the current modal surface', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const background = document.createElement('button')
    background.textContent = 'Background key target'
    let keydowns = 0
    background.addEventListener('keydown', () => { keydowns += 1 })
    document.body.append(background)
    background.focus()
    const overlay = document.createElement('div')
    overlay.style.cssText = 'position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.35)'
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    dialog.style.cssText = 'position:fixed;left:80px;top:80px;width:260px;height:160px;z-index:1001;background:white'
    dialog.innerHTML = '<button>Foreground key target</button>'
    document.body.append(overlay, dialog)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    await runtime.observe()
    return { action: await runtime.execute({ type: 'pressKey', key: 'Enter' }), keydowns }
  })

  expect(result.action).toMatchObject({
    status: 'rejected', dispatch: 'not-sent', failure: { code: 'ELEMENT_NOT_INTERACTABLE' },
  })
  expect(result.keydowns).toBe(0)
})

test('does not patch host prototypes or fabricate visibility for a pre-existing closed shadow root', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const attachShadow = Element.prototype.attachShadow
    const closedHost = document.createElement('closed-widget')
    closedHost.setAttribute('aria-label', 'Closed widget')
    closedHost.attachShadow({ mode: 'closed' }).innerHTML = '<button>Hidden action</button>'
    document.body.append(closedHost)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-label', 'External frame')
    frame.src = 'https://cross-origin.invalid/'
    document.body.append(frame)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const observation = await runtime.observe()
    const external = observation.elements.find((element) => element.accessibleName === 'External frame')!
    return {
      attachShadowUnchanged: Element.prototype.attachShadow === attachShadow,
      closedHostObserved: observation.elements.some((element) => element.accessibleName === 'Closed widget'),
      hiddenActionObserved: observation.elements.some((element) => element.accessibleName === 'Hidden action'),
      external,
      externalResult: await runtime.execute({ type: 'click', target: external.handle }),
    }
  })

  expect(result).toMatchObject({ attachShadowUnchanged: true, closedHostObserved: false, hiddenActionObserved: false })
  expect(result.external).toMatchObject({
    unsupportedBoundary: { code: 'CROSS_ORIGIN_FRAME' }, affordances: [], availableActions: [],
  })
  expect(result.externalResult).toMatchObject({ status: 'unsupported', failure: { code: 'CROSS_ORIGIN_FRAME' } })
})

test('blocks image-submit inputs before they can submit a form', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const form = document.createElement('form')
    form.innerHTML = '<input type="image" aria-label="Submit image" style="width:40px;height:20px">'
    form.addEventListener('submit', (event) => { event.preventDefault(); document.body.dataset.submitted = 'true' })
    document.body.append(form)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const image = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Submit image')!
    return { action: await runtime.execute({ type: 'click', target: image.handle }), submitted: document.body.dataset.submitted }
  })

  expect(result.action).toMatchObject({ status: 'blocked' })
  expect(result.submitted).toBeUndefined()
})

test('allows explicit non-submit buttons inside a form', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const form = document.createElement('form')
    form.innerHTML = '<button type="button" aria-label="Keep editing">Keep editing</button><button type="reset" aria-label="Clear form">Clear form</button>'
    document.body.append(form)
  })

  const result = await page.evaluate(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const button = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Keep editing')!
    return runtime.execute({ type: 'click', target: button.handle })
  })

  expect(result).toMatchObject({ status: 'succeeded' })
})

test('stales an observed handle when its action semantics change before dispatch', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const button = document.createElement('button')
    button.type = 'button'
    button.setAttribute('aria-label', 'Neutral action')
    button.addEventListener('click', () => { document.body.dataset.semanticClick = 'true' })
    document.body.append(button)
  })

  const result = await page.evaluate(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const button = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Neutral action')!
    document.querySelector('[aria-label="Neutral action"]')!.setAttribute('aria-label', 'Delete item')
    return runtime.execute({ type: 'click', target: button.handle })
  })

  expect(result).toMatchObject({ status: 'stale' })
  await expect.poll(() => page.evaluate(() => document.body.dataset.semanticClick)).toBeUndefined()
})

test('rejects a cancelled pointer sequence before calling click and preserves normal event order', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const cancelled = document.createElement('button')
    cancelled.type = 'button'
    cancelled.setAttribute('aria-label', 'Cancelled action')
    cancelled.addEventListener('pointerdown', (event) => event.preventDefault())
    cancelled.addEventListener('click', () => { document.body.dataset.cancelledClick = 'true' })
    document.body.append(cancelled)
    const normal = document.createElement('button')
    normal.type = 'button'
    normal.setAttribute('aria-label', 'Normal action')
    const order: string[] = []
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) normal.addEventListener(type, () => order.push(type))
    document.body.append(normal)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const cancelledHandle = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Cancelled action')!
    const cancelledResult = await runtime.execute({ type: 'click', target: cancelledHandle.handle })
    const normalHandle = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Normal action')!
    const normalResult = await runtime.execute({ type: 'click', target: normalHandle.handle })
    return { cancelledResult, normalResult, order, cancelledClick: document.body.dataset.cancelledClick }
  })

  expect(result.cancelledResult).toMatchObject({ status: 'succeeded', dispatch: 'sent', effect: 'not-observed' })
  expect(result.cancelledClick).toBeUndefined()
  expect(result.normalResult).toMatchObject({ status: 'succeeded' })
  expect(result.order).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
})

test('dispatches a composed click through an SVG descendant without requiring SVGElement.click', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const target = document.createElement('div')
    target.setAttribute('aria-label', 'SVG composed action')
    target.style.cssText = 'position:fixed;left:20px;top:20px;width:120px;height:40px;border:1px solid'
    target.innerHTML = '<svg width="120" height="40" viewBox="0 0 120 40"><rect width="120" height="40"></rect></svg>'
    target.addEventListener('click', () => { document.body.dataset.svgClicked = 'true' })
    document.body.append(target)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const observed = (await runtime.observe()).elements.find((element) => element.accessibleName === 'SVG composed action')!
    return { action: await runtime.execute({ type: 'click', target: observed.handle }), clicked: document.body.dataset.svgClicked }
  })

  expect(result.action).toMatchObject({ status: 'succeeded', dispatch: 'sent', effect: 'not-observed' })
  expect(result.clicked).toBe('true')
})

test('rejects a click when an external overlay covers the observed target', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const button = document.createElement('button')
    button.type = 'button'
    button.setAttribute('aria-label', 'Covered action')
    button.addEventListener('click', () => { document.body.dataset.coveredClick = 'true' })
    const overlay = document.createElement('div')
    document.body.append(button, overlay)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const target = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Covered action')!
    document.elementFromPoint = () => overlay
    return { action: await runtime.execute({ type: 'click', target: target.handle }), clicked: document.body.dataset.coveredClick }
  })

  expect(result.action).toMatchObject({ status: 'rejected', failure: { code: 'ELEMENT_NOT_INTERACTABLE' } })
  expect(result.clicked).toBeUndefined()
})

test('revalidates event reachability for input select focus and keyboard actions', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const input = document.createElement('input')
    input.setAttribute('aria-label', 'Covered input')
    const select = document.createElement('select')
    select.setAttribute('aria-label', 'Covered select')
    select.innerHTML = '<option>Before</option><option>After</option>'
    const focus = document.createElement('button')
    focus.type = 'button'
    focus.setAttribute('aria-label', 'Covered focus')
    const key = document.createElement('div')
    key.setAttribute('role', 'button')
    key.setAttribute('aria-label', 'Covered key')
    key.tabIndex = 0
    key.textContent = 'Key target'
    let keydowns = 0
    key.addEventListener('keydown', () => { keydowns += 1 })
    const overlay = document.createElement('div')
    document.body.append(input, select, focus, key, overlay)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const original = document.elementFromPoint.bind(document)
    const executeCovered = async (name: string, action: (target: ElementHandle) => RuntimePageAction) => {
      document.elementFromPoint = original
      const target = (await runtime.observe()).elements.find((element) => element.accessibleName === name)!
      document.elementFromPoint = () => overlay
      return runtime.execute(action(target.handle))
    }
    const results = {
      input: await executeCovered('Covered input', (target) => ({ type: 'input', target, value: 'After' })),
      select: await executeCovered('Covered select', (target) => ({ type: 'select', target, value: 'After' })),
      focus: await executeCovered('Covered focus', (target) => ({ type: 'focus', target })),
      key: await executeCovered('Covered key', (target) => ({ type: 'pressKey', target, key: 'Enter' })),
    }
    document.elementFromPoint = original
    return { results, inputValue: input.value, selected: select.selectedOptions[0]?.text, focused: document.activeElement === focus, keydowns }
  })

  for (const action of Object.values(result.results)) {
    expect(action).toMatchObject({ status: 'rejected', dispatch: 'not-sent', failure: { code: 'ELEMENT_NOT_INTERACTABLE' } })
  }
  expect(result).toMatchObject({ inputValue: '', selected: 'Before', focused: false, keydowns: 0 })
})

test('recursively descends open shadow roots during action hit testing', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:20px;top:20px'
    const shadow = host.attachShadow({ mode: 'open' })
    shadow.innerHTML = '<input aria-label="Shadow editable" style="width:160px;height:32px">'
    document.body.append(host)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const target = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Shadow editable')!
    const input = shadow.querySelector('input') as HTMLInputElement
    document.elementFromPoint = () => host
    shadow.elementFromPoint = () => input
    const action = await runtime.execute({ type: 'input', target: target.handle, value: 'inside' })
    return { action, value: input.value }
  })

  expect(result.action).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(result.value).toBe('inside')
})

test('observes without modifying the host root or iframe boundary', async ({ page }) => {
  await page.goto('/')
  const boundary = () => page.evaluate(() => ({
    rootAttributes: [...document.getElementById('root')!.attributes].map(({ name, value }) => [name, value]),
    iframes: [...document.querySelectorAll('iframe')].map((iframe) => ({
      attributes: [...iframe.attributes].map(({ name, value }) => [name, value]),
      childCount: iframe.contentDocument?.documentElement.childElementCount,
    })),
  }))
  const before = await boundary()

  await page.evaluate(async () => {
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const entryModulePath: string = '/src/web/sdk-runtime/iife-entry.ts'
    const { init } = await import(/* @vite-ignore */ entryModulePath)
    init({ gatewayUrl: 'ws://gateway.test/runtime', bootstrapToken: 'token-1' }).destroy()
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath)
    await (await createPageRuntime()).observe()
  })

  await expect(boundary()).resolves.toEqual(before)
})

test('uses one pointer fallback after a click preflight has not dispatched', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const trigger = document.createElement('div')
    trigger.setAttribute('role', 'button')
    trigger.setAttribute('aria-label', 'Fallback trigger')
    trigger.style.cssText = 'position:fixed;left:20px;top:20px;width:160px;height:40px'
    const child = document.createElement('span')
    trigger.append(child)
    const order: string[] = []
    for (const type of ['pointerover', 'pointerenter', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      child.addEventListener(type, () => order.push(type))
    }
    child.addEventListener('click', () => trigger.setAttribute('aria-expanded', 'true'))
    document.body.append(trigger)

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const target = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Fallback trigger')!
    const original = document.elementFromPoint.bind(document)
    let misses = 5
    document.elementFromPoint = ((x: number, y: number) => misses-- > 0 ? null : child) as typeof document.elementFromPoint
    try {
      return { action: await runtime.execute({
        type: 'click', target: target.handle,
        expectedEffect: { kind: 'state', target: target.handle, key: 'expanded', equals: true },
      }), order }
    } finally {
      document.elementFromPoint = original
    }
  })

  expect(result.action).toMatchObject({
    status: 'succeeded', dispatch: 'sent', effect: 'satisfied',
    execution: { strategy: 'fallback', attempts: 2 },
  })
  expect(result.order).toEqual(['pointerover', 'pointerenter', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
})

test('does not replay a dispatched click only because its effect is not observed', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const button = document.createElement('button')
    button.setAttribute('aria-label', 'Unconfirmed trigger')
    button.style.cssText = 'position:fixed;left:20px;top:20px'
    let clickCount = 0
    button.addEventListener('click', () => { clickCount += 1 })
    document.body.append(button)
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime()
    const target = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Unconfirmed trigger')!
    return {
      action: await runtime.execute({
        type: 'click', target: target.handle,
        expectedEffect: { kind: 'state', target: target.handle, key: 'expanded', equals: true },
      }),
      clickCount,
    }
  })

  expect(result).toMatchObject({
    clickCount: 1,
    action: {
      status: 'succeeded', dispatch: 'sent', effect: 'not-observed',
      execution: { strategy: 'primary', attempts: 1 },
    },
  })
})

test('uses the nearest scrollable ancestor as one scroll fallback', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const outer = document.createElement('div')
    outer.style.cssText = 'position:fixed;left:20px;top:20px;width:200px;height:80px;overflow:auto'
    const inner = document.createElement('div')
    inner.style.cssText = 'height:160px;overflow:auto'
    const target = document.createElement('div')
    target.setAttribute('aria-label', 'Scrollable content')
    target.setAttribute('role', 'button')
    target.style.cssText = 'height:320px;width:160px'
    target.scrollIntoView = () => {}
    inner.append(target)
    outer.append(inner)
    document.body.append(outer)

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document, undefined, undefined, {
      supplement(element) {
        return element === target
          ? { accessibleName: 'Scrollable content', affordances: [{ action: 'scroll', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }] }
          : undefined
      },
    })
    const observedTarget = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Scrollable content')!
    const action = await runtime.execute({ type: 'scroll', target: observedTarget.handle, direction: 'down', amount: 24 })
    return { action, outerTop: outer.scrollTop, innerTop: inner.scrollTop }
  })

  expect(result.action).toMatchObject({ status: 'succeeded', execution: { strategy: 'fallback', attempts: 2 } })
  expect(result.outerTop).toBe(0)
  expect(result.innerTop).toBeGreaterThan(0)
})

test('preserves composite field identity across replacement', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<div id="pair"><input role="combobox" placeholder="Origin"><input role="combobox" placeholder="Destination"></div>'
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const first = await runtime.observe()
    const origin = first.elements.find((element) => element.control?.label === 'Origin')!
    const destination = first.elements.find((element) => element.control?.label === 'Destination')!
    const oldNode = document.querySelector('#pair input')!
    const replacement = document.createElement('input')
    replacement.setAttribute('role', 'combobox')
    replacement.value = 'Selected value'
    replacement.setAttribute('aria-label', 'Selected value')
    oldNode.replaceWith(replacement)
    const second = await runtime.observe()
    return { before: origin.control!, other: destination.control!, replaced: !oldNode.isConnected,
      after: second.elements.find((element) => element.control?.id === origin.control?.id)?.control }
  })
  expect(result.replaced).toBe(true)
  expect(result.before.id).not.toBe(result.other.id)
  expect(result.after).toMatchObject({ id: result.before.id, label: 'Origin', value: 'Selected value', groupId: expect.any(String) })
})

test('assigns active control owner to visible repeated-sibling options without aria-controls', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<input role="combobox" aria-label="Field" aria-expanded="false">'
    const trigger = document.querySelector('input')!
    trigger.onclick = () => {
      trigger.setAttribute('aria-expanded', 'true')
      const surface = document.createElement('div')
      surface.setAttribute('role', 'listbox')
      surface.id = 'surface'
      surface.innerHTML = '<div role="option">One</div><div role="option">Two</div>'
      document.body.append(surface)
    }
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const first = await runtime.observe()
    const field = first.elements.find((element) => element.control)!
    const execution = await runtime.execute({ type: 'click', target: field.handle })
    const options = execution.observation!.elements.filter((element) => element.role === 'option').map((element) => element.optionFor)
    const later = await runtime.observe()
    return { status: execution.status, options, controlId: field.control!.id,
      laterOptions: later.elements.filter((element) => element.role === 'option').map((element) => element.optionFor) }
  })
  expect(result.status).toBe('succeeded')
  expect(result.controlId).not.toBe('')
  expect(result.options).toEqual([result.controlId, result.controlId])
  expect(result.laterOptions).toEqual([undefined, undefined])
})

test('does not assign unrelated dialog or tooltip options to active control', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<input role="combobox" aria-label="Field"><div><div role="option">Existing one</div><div role="option">Existing two</div></div>'
    document.querySelector('input')!.onclick = () => {
      const unrelated = document.createElement('div')
      unrelated.innerHTML = '<div role="dialog"><div role="option">Noise one</div><div role="option">Noise two</div></div><div role="tooltip"><div role="option">Tip one</div><div role="option">Tip two</div></div>'
      document.body.append(unrelated)
    }
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const first = await runtime.observe()
    const field = first.elements.find((element) => element.control)!
    const execution = await runtime.execute({ type: 'click', target: field.handle })
    return { status: execution.status, options: execution.observation!.elements.filter((element) => element.role === 'option').map((element) => element.optionFor) }
  })
  expect(result.status).toBe('succeeded')
  expect(result.options).toEqual(Array(6).fill(undefined))
})

test('assigns owner to an asynchronously remounted calendar gridcell through a unique active trigger', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<div role="dialog" id="range-dialog"><input readonly placeholder="请选择开始时间"><input readonly placeholder="请选择结束时间"></div>'
    const dialog = document.querySelector('#range-dialog')!
    const [start, end] = [...dialog.querySelectorAll('input')] as [HTMLInputElement, HTMLInputElement]
    let activeLabel = ''
    let grid: HTMLElement | undefined

    const renderCalendar = (label: string) => {
      activeLabel = label
      grid?.remove()
      grid = document.createElement('div')
      grid.setAttribute('role', 'grid')
      const popupInput = document.createElement('input')
      popupInput.placeholder = label
      grid.append(popupInput)
      for (const day of ['11', '12']) {
        const cell = document.createElement('div')
        cell.setAttribute('role', 'gridcell')
        cell.textContent = day
        cell.addEventListener('click', () => window.setTimeout(() => {
          if (activeLabel === '请选择开始时间') {
            start.value = '2026-09-11'
            renderCalendar('请选择结束时间')
          } else {
            end.value = '2026-09-11'
            grid?.remove()
            grid = undefined
          }
        }))
        grid.append(cell)
      }
      document.body.append(grid)
      popupInput.focus()
    }
    start.addEventListener('click', () => window.setTimeout(() => renderCalendar('请选择开始时间')))
    end.addEventListener('click', () => window.setTimeout(() => renderCalendar('请选择结束时间')))

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const initial = await runtime.observe()
    const startTrigger = initial.elements.find((element) => element.control?.label === '请选择开始时间')!
    const endTrigger = initial.elements.find((element) => element.control?.label === '请选择结束时间')!
    const opened = await runtime.execute({ type: 'click', target: startTrigger.handle })
    const firstGrid = opened.observation!.elements.find((element) => element.role === 'grid')!
    const firstCell = opened.observation!.elements.find((element) => element.role === 'gridcell' && element.accessibleName === '11')!
    const afterStart = await runtime.execute({ type: 'click', target: firstCell.handle })
    const secondGrid = afterStart.observation!.elements.find((element) => element.role === 'grid')!
    const secondCell = afterStart.observation!.elements.find((element) => element.role === 'gridcell' && element.accessibleName === '11')!
    const activeAfterStart = document.activeElement instanceof HTMLElement
      ? { tag: document.activeElement.tagName.toLowerCase(), label: document.activeElement.getAttribute('placeholder'), readOnly: (document.activeElement as HTMLInputElement).readOnly }
      : null
    const afterEnd = await runtime.execute({ type: 'click', target: secondCell.handle })
    return {
      opened: opened.status,
      afterStart: afterStart.status,
      afterEnd: afterEnd.status,
      firstOwner: firstCell.optionFor,
      secondOwner: secondCell.optionFor,
      firstGrid: firstGrid.handle.elementId,
      secondGrid: secondGrid.handle.elementId,
      startValue: start.value,
      endValue: end.value,
      calendarOpen: Boolean(grid?.isConnected),
      activeAfterStart,
      startControlId: startTrigger.control!.id,
      endControlId: endTrigger.control!.id,
    }
  })

  expect(result).toMatchObject({
    opened: 'succeeded', afterStart: 'succeeded', afterEnd: 'succeeded',
    startValue: '2026-09-11', endValue: '2026-09-11', calendarOpen: false,
  })
  expect(result.firstOwner).toBe(result.startControlId)
  expect(result.secondOwner).toBe(result.endControlId)
  expect(result.activeAfterStart).toEqual({ tag: 'input', label: '请选择结束时间', readOnly: false })
  expect(result.firstGrid).not.toBe(result.secondGrid)
})

test('drops a previous gridcell owner when an asynchronous remount has no uniquely matched trigger', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<div role="dialog" id="range-dialog"><input readonly placeholder="请选择开始时间"><input readonly placeholder="请选择结束时间"></div>'
    const dialog = document.querySelector('#range-dialog')!
    const [start] = [...dialog.querySelectorAll('input')] as [HTMLInputElement, HTMLInputElement]
    let grid: HTMLElement | undefined

    const renderCalendar = (label: string, focus: boolean) => {
      grid?.remove()
      grid = document.createElement('div')
      grid.setAttribute('role', 'grid')
      const popupInput = document.createElement('input')
      popupInput.placeholder = label
      grid.append(popupInput)
      for (const day of ['11', '12']) {
        const cell = document.createElement('div')
        cell.setAttribute('role', 'gridcell')
        cell.textContent = day
        cell.addEventListener('click', () => window.setTimeout(() => {
          start.value = '2026-09-11'
          renderCalendar('未知时间', true)
        }))
        grid.append(cell)
      }
      document.body.append(grid)
      if (focus) popupInput.focus()
    }
    start.addEventListener('click', () => window.setTimeout(() => renderCalendar('请选择开始时间', true)))

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const initial = await runtime.observe()
    const opened = await runtime.execute({
      type: 'click',
      target: initial.elements.find((element) => element.control?.label === '请选择开始时间')!.handle,
    })
    const firstCell = opened.observation!.elements.find((element) => element.role === 'gridcell' && element.accessibleName === '11')!
    const afterStart = await runtime.execute({ type: 'click', target: firstCell.handle })
    return afterStart.observation!.elements.find((element) => element.role === 'gridcell' && element.accessibleName === '11')?.optionFor
  })

  expect(result).toBeUndefined()
})

test('consumes an inferred popup owner only in the observation after its triggering action', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<div role="dialog" id="range-dialog"><input readonly placeholder="请选择开始时间"></div>'
    const start = document.querySelector('input')!
    start.addEventListener('click', () => window.setTimeout(() => {
      const grid = document.createElement('div')
      grid.setAttribute('role', 'grid')
      grid.innerHTML = '<input placeholder="请选择开始时间"><div role="gridcell">11</div><div role="gridcell">12</div>'
      document.body.append(grid)
      grid.querySelector('input')!.focus()
    }))

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const initial = await runtime.observe()
    const opened = await runtime.execute({ type: 'click', target: initial.elements.find((element) => element.control)!.handle })
    const repeated = await runtime.observe()
    return {
      first: opened.observation!.elements.find((element) => element.role === 'gridcell')?.optionFor,
      second: repeated.elements.find((element) => element.role === 'gridcell')?.optionFor,
    }
  })

  expect(result.first).toBeTruthy()
  expect(result.second).toBeUndefined()
})

test('restores the clicked editable owner when settled popup inference is no longer valid', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = [
      '<div role="dialog" id="owner-dialog">',
      '<input role="combobox" aria-expanded="true" aria-label="Same">',
      '<input readonly aria-label="Same">',
      '</div>',
    ].join('')
    const direct = document.querySelector<HTMLInputElement>('[role="combobox"]')!
    direct.addEventListener('click', () => {
      const listbox = document.createElement('div')
      listbox.setAttribute('role', 'listbox')
      const popupInput = document.createElement('input')
      popupInput.setAttribute('aria-label', 'Same')
      listbox.append(popupInput)
      document.body.append(listbox)
      popupInput.focus()
      window.setTimeout(() => {
        popupInput.remove()
        listbox.innerHTML = '<div role="option">One</div><div role="option">Two</div>'
        listbox.querySelector<HTMLElement>('[role="option"]')!.focus()
      })
    })

    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const initial = await runtime.observe()
    const directControl = initial.elements.find((element) => element.role === 'combobox')!
    const opened = await runtime.execute({ type: 'click', target: directControl.handle })
    return {
      directControlId: directControl.control!.id,
      optionOwner: opened.observation!.elements.find((element) => element.role === 'option')?.optionFor,
    }
  })

  expect(result.optionOwner).toBe(result.directControlId)
})

test('does not assign a gridcell owner when the active trigger label is ambiguous', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<div role="dialog" id="ambiguous"><input readonly placeholder="Same"><input readonly placeholder="Same"></div>'
    const dialog = document.querySelector('#ambiguous')!
    const trigger = dialog.querySelector('input')!
    trigger.addEventListener('click', () => {
      const grid = document.createElement('div')
      grid.setAttribute('role', 'grid')
      grid.innerHTML = '<input placeholder="Same"><div role="gridcell">11</div><div role="gridcell">12</div>'
      document.body.append(grid)
      grid.querySelector('input')!.focus()
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const initial = await runtime.observe()
    const observed = initial.elements.find((element) => element.control?.label === 'Same')!
    const opened = await runtime.execute({ type: 'click', target: observed.handle })
    return opened.observation!.elements.filter((element) => element.role === 'gridcell').map((element) => element.optionFor)
  })
  expect(result).toEqual([undefined, undefined])
})

test('does not bind a popup input to a same-named trigger behind another active surface', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const background = document.createElement('input')
    background.readOnly = true
    background.placeholder = 'Same'
    document.body.append(background)
    const dialog = document.createElement('dialog')
    dialog.innerHTML = '<input readonly placeholder="Other">'
    document.body.append(dialog)
    dialog.showModal()
    const trigger = dialog.querySelector('input')!
    trigger.addEventListener('click', () => {
      const grid = document.createElement('div')
      grid.setAttribute('role', 'grid')
      grid.innerHTML = '<input placeholder="Same"><div role="gridcell">11</div><div role="gridcell">12</div>'
      document.body.append(grid)
      grid.querySelector('input')!.focus()
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const initial = await runtime.observe()
    const observed = initial.elements.find((element) => element.control?.label === 'Other')!
    const opened = await runtime.execute({ type: 'click', target: observed.handle })
    return opened.observation!.elements.filter((element) => element.role === 'gridcell').map((element) => element.optionFor)
  })
  expect(result).toEqual([undefined, undefined])
})

test('does not treat a non-editable combobox as an active popup trigger', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<div role="combobox" aria-label="Same" tabindex="0" style="display:block;width:100px;height:24px"></div>'
    const trigger = document.querySelector('[role="combobox"]')!
    trigger.addEventListener('click', () => {
      const grid = document.createElement('div')
      grid.setAttribute('role', 'grid')
      grid.innerHTML = '<div role="gridcell">11</div><div role="gridcell">12</div>'
      document.body.append(grid)
      ;(trigger as HTMLElement).focus()
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const initial = await runtime.observe()
    const observed = initial.elements.find((element) => element.control?.label === 'Same')
    if (!observed) throw new Error('Non-editable combobox was not observed as a control')
    const opened = await runtime.execute({ type: 'click', target: observed.handle })
    return opened.observation!.elements.filter((element) => element.role === 'gridcell').map((element) => element.optionFor)
  })
  expect(result).toEqual([undefined, undefined])
})

test('does not bind an unscoped popup to a same-named trigger inside a dialog', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<input readonly placeholder="Other" style="display:block;width:100px;height:24px"><div role="dialog" id="background"><input readonly placeholder="Same"></div>'
    const trigger = document.querySelector('input[placeholder="Other"]')!
    trigger.addEventListener('click', () => {
      const grid = document.createElement('div')
      grid.setAttribute('role', 'grid')
      grid.innerHTML = '<input placeholder="Same"><div role="gridcell">11</div><div role="gridcell">12</div>'
      document.body.append(grid)
      grid.querySelector('input')!.focus()
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const initial = await runtime.observe()
    const observed = initial.elements.find((element) => element.control?.label === 'Other')!
    const opened = await runtime.execute({ type: 'click', target: observed.handle })
    return opened.observation!.elements.filter((element) => element.role === 'gridcell').map((element) => element.optionFor)
  })
  expect(result).toEqual([undefined, undefined])
})

test('does not assign a gridcell owner without an active temporary editable input', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<input readonly placeholder="Same" aria-expanded="true" style="display:block;width:100px;height:24px">'
    const trigger = document.querySelector('input')!
    trigger.addEventListener('click', () => {
      const grid = document.createElement('div')
      grid.setAttribute('role', 'grid')
      grid.innerHTML = '<div role="gridcell">11</div><div role="gridcell">12</div>'
      document.body.append(grid)
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const initial = await runtime.observe()
    const observed = initial.elements.find((element) => element.control?.label === 'Same')!
    const opened = await runtime.execute({ type: 'click', target: observed.handle })
    return opened.observation!.elements.filter((element) => element.role === 'gridcell').map((element) => element.optionFor)
  })
  expect(result).toEqual([undefined, undefined])
})

test('does not treat a non-editable textbox role as an active popup trigger', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<div role="textbox" aria-label="Same" tabindex="0" style="display:block;width:100px;height:24px"></div><input readonly placeholder="Same" style="display:block;width:100px;height:24px">'
    const trigger = document.querySelector('[role="textbox"]')!
    trigger.addEventListener('click', () => {
      const grid = document.createElement('div')
      grid.setAttribute('role', 'grid')
      grid.innerHTML = '<div role="gridcell">11</div><div role="gridcell">12</div>'
      document.body.append(grid)
      ;(trigger as HTMLElement).focus()
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const initial = await runtime.observe()
    const observed = initial.elements.find((element) => element.role === 'textbox' && element.control?.label === 'Same')!
    const opened = await runtime.execute({ type: 'click', target: observed.handle })
    return opened.observation!.elements.filter((element) => element.role === 'gridcell').map((element) => element.optionFor)
  })
  expect(result).toEqual([undefined, undefined])
})

test('assigns owner only to the overlay containing the active popup input', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<div role="dialog" id="source"><input readonly placeholder="Same" style="display:block;width:100px;height:24px"></div>'
    const trigger = document.querySelector('#source input')!
    trigger.addEventListener('click', () => {
      const activeGrid = document.createElement('div')
      activeGrid.setAttribute('role', 'grid')
      activeGrid.setAttribute('aria-label', 'Active grid')
      activeGrid.innerHTML = '<input placeholder="Same"><div role="gridcell">11</div><div role="gridcell">12</div>'
      const otherGrid = document.createElement('div')
      otherGrid.setAttribute('role', 'grid')
      otherGrid.setAttribute('aria-label', 'Other grid')
      otherGrid.innerHTML = '<div role="gridcell">11</div><div role="gridcell">12</div>'
      document.body.append(activeGrid, otherGrid)
      activeGrid.querySelector('input')!.focus()
    })
    const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    const runtime = await createPageRuntime(document)
    const initial = await runtime.observe()
    const observed = initial.elements.find((element) => element.control?.label === 'Same')!
    const opened = await runtime.execute({ type: 'click', target: observed.handle })
    const grids = opened.observation!.elements.filter((element) => element.role === 'grid')
    return grids.map((grid) => ({ name: grid.accessibleName, ownerCount: opened.observation!.elements.filter((element) => element.role === 'gridcell' && element.parentHandle?.elementId === grid.handle.elementId && element.optionFor).length }))
  })
  expect(result).toEqual([
    { name: 'Active grid', ownerCount: 2 },
    { name: 'Other grid', ownerCount: 0 },
  ])
})
