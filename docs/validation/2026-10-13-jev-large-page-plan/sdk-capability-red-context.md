# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: page-runtime.spec.ts >> does not advertise input solely from an ARIA widget role
- Location: tests/e2e/page-runtime.spec.ts:267:1

# Error details

```
Error: Select only

expect(received).not.toContain(expected) // indexOf

Expected value: not "input"
Received array:     ["click", "focus", "input"]
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - combobox "Select only" [expanded] [active] [ref=e2]: Choose
  - combobox "Container choice" [ref=e3]: Choose
  - textbox "Noneditable text" [ref=e4]
  - combobox "Readonly choice" [ref=e5]: Current
```

# Test source

```ts
  187 |     option.setAttribute('role', 'option')
  188 |     option.setAttribute('aria-label', 'Composite choice')
  189 |     option.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147480000;width:160px;height:32px'
  190 |     option.addEventListener('mousedown', (event) => event.preventDefault())
  191 |     option.addEventListener('click', () => { document.body.dataset.compositeChoiceClicked = 'true' })
  192 |     document.body.append(option)
  193 |   })
  194 | 
  195 |   await page.evaluate(async () => {
  196 |     const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
  197 |     const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
  198 |     const runtime = await createPageRuntime()
  199 |     const choice = (await runtime.observe()).elements.find((element) => element.accessibleName === 'Composite choice')
  200 |     if (!choice) throw new Error('Composite choice was not observed')
  201 |     await runtime.execute({ type: 'click', target: choice.handle })
  202 |   })
  203 | 
  204 |   await expect.poll(() => page.evaluate(() => document.body.dataset.compositeChoiceClicked)).toBe('true')
  205 | })
  206 | 
  207 | test('reads native controls from DOM snapshots without leaking password values', async ({ page }) => {
  208 |   await page.goto('/')
  209 |   await page.evaluate(() => {
  210 |     const fixture = document.createElement('section')
  211 |     fixture.innerHTML = [
  212 |       '<label for="runtime-region">Region</label>',
  213 |       '<select id="runtime-region" required><option value="north">North</option><option value="south" disabled>South</option></select>',
  214 |       '<label>Customer<select id="nested-customer"><option value="">Choose</option><option value="a">Customer A</option></select></label>',
  215 |       '<label><input type="checkbox" checked required> Receive updates</label>',
  216 |       '<input aria-label="ARIA required note" aria-required="true">',
  217 |       '<button aria-expanded="false">More</button>',
  218 |       '<input type="password" aria-label="Access key" value="do-not-leak">',
  219 |       '<input type="password" aria-label="Required empty secret" required>',
  220 |     ].join('')
  221 |     document.body.append(fixture)
  222 |   })
  223 | 
  224 |   const observation = await page.evaluate<PageObservation>(async () => {
  225 |     const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
  226 |     const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
  227 |     return (await createPageRuntime()).observe()
  228 |   })
  229 | 
  230 |   expect(observation.elements.find((element) => element.role === 'select' && element.accessibleName === 'Region')).toMatchObject({
  231 |     role: 'select', value: 'north', state: { required: true },
  232 |     choices: [{ text: 'North', value: 'north', disabled: false }, { text: 'South', value: 'south', disabled: true }],
  233 |   })
  234 |   expect(observation.elements.find((element) => element.role === 'select' && element.handle.elementId !== undefined
  235 |     && element.choices?.some((choice) => choice.text === 'Customer A'))).toMatchObject({ accessibleName: 'Customer' })
  236 |   expect(observation.elements.find((element) => element.role === 'input' && element.accessibleName === 'Receive updates')).toMatchObject({ state: { checked: true, required: true } })
  237 |   expect(observation.elements.find((element) => element.accessibleName === 'ARIA required note')).toMatchObject({ value: '', state: { required: true } })
  238 |   expect(observation.elements.find((element) => element.role === 'button' && element.accessibleName === 'More')).toMatchObject({ state: { expanded: false } })
  239 |   expect(observation.elements.find((element) => element.accessibleName === 'Access key')).toMatchObject({ value: '[redacted]' })
  240 |   expect(observation.elements.find((element) => element.accessibleName === 'Required empty secret')).toMatchObject({ value: '', state: { required: true } })
  241 |   expect(JSON.stringify(observation)).not.toContain('do-not-leak')
  242 | })
  243 | 
  244 | test('offers pointer activation instead of synthetic keyboard input for ARIA comboboxes', async ({ page }) => {
  245 |   await page.goto('/')
  246 |   await page.evaluate(() => {
  247 |     const combobox = document.createElement('div')
  248 |     combobox.setAttribute('role', 'combobox')
  249 |     combobox.setAttribute('aria-label', 'Expense category')
  250 |     combobox.setAttribute('aria-expanded', 'false')
  251 |     combobox.tabIndex = 0
  252 |     combobox.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147480000;width:180px;height:32px'
  253 |     document.body.append(combobox)
  254 |   })
  255 | 
  256 |   const observation = await page.evaluate<PageObservation>(async () => {
  257 |     const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
  258 |     const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
  259 |     return (await createPageRuntime()).observe()
  260 |   })
  261 | 
  262 |   const combobox = observation.elements.find((element) => element.accessibleName === 'Expense category')
  263 |   expect(combobox?.availableActions).toContain('click')
  264 |   expect(combobox?.availableActions).not.toContain('pressKey')
  265 | })
  266 | 
  267 | test('does not advertise input solely from an ARIA widget role', async ({ page }) => {
  268 |   await page.goto('/')
  269 |   const result = await page.evaluate(async () => {
  270 |     document.body.innerHTML = '<button role="combobox" aria-label="Select only" aria-expanded="false">Choose</button>'
  271 |       + '<div role="combobox" tabindex="0" aria-label="Container choice">Choose</div>'
  272 |       + '<div role="textbox" tabindex="0" aria-label="Noneditable text">Current</div>'
  273 |       + '<input readonly role="combobox" aria-label="Readonly choice" value="Current">'
  274 |     const button = document.querySelector('button')!
  275 |     button.onclick = () => button.setAttribute('aria-expanded', 'true')
  276 |     const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
  277 |     const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
  278 |     const runtime = await createPageRuntime()
  279 |     const before = await runtime.observe()
  280 |     const target = before.elements.find(element => element.accessibleName === 'Select only')!
  281 |     const clicked = await runtime.execute({ type: 'click', target: target.handle })
  282 |     return { before, clicked, expanded: button.getAttribute('aria-expanded') }
  283 |   })
  284 |   for (const name of ['Select only', 'Container choice', 'Noneditable text', 'Readonly choice']) {
  285 |     const element = result.before.elements.find(element => element.accessibleName === name)
  286 |     expect(element, name).toBeDefined()
> 287 |     expect(element!.availableActions, name).not.toContain('input')
      |                                                 ^ Error: Select only
  288 |   }
  289 |   for (const name of ['Select only', 'Container choice', 'Readonly choice']) {
  290 |     expect(result.before.elements.find(element => element.accessibleName === name)!.availableActions).toContain('click')
  291 |   }
  292 |   expect(result.clicked.status).toBe('succeeded')
  293 |   expect(result.expanded).toBe('true')
  294 | })
  295 | 
  296 | test('preserves executable input for native and contenteditable ARIA widgets', async ({ page }) => {
  297 |   await page.goto('/')
  298 |   const results = await page.evaluate(async () => {
  299 |     document.body.innerHTML = '<input role="combobox" aria-label="Editable choice">'
  300 |       + '<textarea role="searchbox" aria-label="Editable search"></textarea>'
  301 |       + '<div role="textbox" contenteditable="true" aria-label="Editable content"></div>'
  302 |     const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
  303 |     const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
  304 |     const runtime = await createPageRuntime()
  305 |     const results = []
  306 |     for (const name of ['Editable choice', 'Editable search', 'Editable content']) {
  307 |       const observation = await runtime.observe()
  308 |       const target = observation.elements.find(element => element.accessibleName === name)!
  309 |       const result = await runtime.execute({ type: 'input', target: target.handle, value: 'Written value' })
  310 |       const element = document.querySelector(`[aria-label="${name}"]`) as HTMLElement
  311 |       results.push({ name, actions: target.availableActions, status: result.status,
  312 |         actual: 'value' in element ? element.value : element.textContent })
  313 |     }
  314 |     return results
  315 |   })
  316 |   expect(results).toHaveLength(3)
  317 |   for (const result of results) {
  318 |     expect(result.actions, result.name).toContain('input')
  319 |     expect(result.status, result.name).toBe('succeeded')
  320 |     expect(result.actual, result.name).toBe('Written value')
  321 |   }
  322 | })
  323 | 
  324 | test('projects a visible virtual option onto its active combobox and reads the direct host value', async ({ page }) => {
  325 |   await page.goto('/')
  326 |   const result = await page.evaluate(async () => {
  327 |     document.body.innerHTML = ''
  328 |     const host = document.createElement('div')
  329 |     host.style.cssText = 'position:fixed;left:20px;top:20px;width:180px;height:32px'
  330 |     host.innerHTML = '<input aria-label="Renamed owner" readonly role="combobox" aria-controls="semantic-choices" aria-expanded="false">'
  331 |     const owner = host.querySelector('input')!
  332 |     const semantics = document.createElement('div')
  333 |     semantics.id = 'semantic-choices'
  334 |     semantics.setAttribute('role', 'listbox')
  335 |     semantics.hidden = true
  336 |     semantics.innerHTML = '<div role="option">Choice Z</div><div role="option">Choice A</div>'
  337 |     owner.addEventListener('click', () => {
  338 |       owner.setAttribute('aria-expanded', 'true')
  339 |       const portal = document.createElement('div')
  340 |       portal.id = 'visible-choices'
  341 |       portal.setAttribute('role', 'listbox')
  342 |       portal.style.cssText = 'position:fixed;left:20px;top:56px;z-index:2147480000;background:white'
  343 |       for (const label of ['Choice A', 'Choice Z']) {
  344 |         const proxy = document.createElement('div')
  345 |         proxy.textContent = label
  346 |         proxy.style.cssText = 'width:180px;height:32px;cursor:pointer'
  347 |         proxy.addEventListener('click', () => {
  348 |           host.title = label
  349 |           host.insertBefore(document.createTextNode(label), owner)
  350 |           owner.setAttribute('aria-expanded', 'false')
  351 |           portal.remove()
  352 |         })
  353 |         portal.append(proxy)
  354 |       }
  355 |       document.body.append(portal)
  356 |     })
  357 |     document.body.append(host, semantics)
  358 | 
  359 |     const runtimeModulePath: string = '/src/web/sdk-runtime/PageRuntime.js'
  360 |     const { createPageRuntime } = await import(/* @vite-ignore */ runtimeModulePath) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
  361 |     const runtime = await createPageRuntime()
  362 |     const before = await runtime.observe()
  363 |     const control = before.elements.find((element) => element.control?.label === 'Renamed owner')!
  364 |     const opening = await runtime.execute({ type: 'click', target: control.handle })
  365 |     if (!opening.observation) throw new Error('Opening the combobox returned no settled observation')
  366 |     const opened = opening.observation
  367 |     const proxies = opened.elements.filter((element) => ['Choice A', 'Choice Z'].includes(element.accessibleName ?? '')
  368 |       && element.availableActions?.includes('click'))
  369 |     const choice = proxies.find((element) => element.accessibleName === 'Choice Z'
  370 |       && element.role === 'option' && element.optionFor === control.control!.id)
  371 |     if (!choice) return { control, proxies }
  372 |     const selected = await runtime.execute({ type: 'click', target: choice.handle })
  373 |     const after = selected.observation ?? await runtime.observe()
  374 |     return {
  375 |       control,
  376 |       proxies,
  377 |       selected: { status: selected.status, dispatch: selected.status === 'succeeded' ? selected.dispatch : undefined },
  378 |       value: after.elements.find((element) => element.control?.id === control.control!.id)?.control?.value,
  379 |     }
  380 |   })
  381 | 
  382 |   expect(result.proxies).toEqual([
  383 |     expect.objectContaining({ accessibleName: 'Choice A', role: 'option', optionFor: result.control.control!.id }),
  384 |     expect.objectContaining({ accessibleName: 'Choice Z', role: 'option', optionFor: result.control.control!.id }),
  385 |   ])
  386 |   expect(result.selected).toEqual({ status: 'succeeded', dispatch: 'sent' })
  387 |   expect(result.value).toBe('Choice Z')
```