# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: agent-active-region.spec.ts >> native installed AntD DatePicker exposes its whole unmodified panel to Agent and applies the selected date
- Location: tests/e2e/agent-active-region.spec.ts:263:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 0

@@ -5,11 +5,10 @@
    "button:Last year",
    "button:Next month",
    "button:Next year",
    "button:Previous month",
    "div:",
-   "div:",
    "td:2026-11-01",
    "td:2026-11-02",
    "td:2026-11-03",
    "td:2026-11-04",
    "td:2026-11-05",
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - heading "Equipment allocation" [level=1] [ref=e2]
  - group "Section A" [ref=e3]:
    - textbox "Background 0-0" [ref=e5]
    - textbox "Background 0-1" [ref=e6]
    - textbox "Background 0-2" [ref=e7]
    - textbox "Background 0-3" [ref=e8]
    - textbox "Background 0-4" [ref=e9]
    - textbox "Background 0-5" [ref=e10]
    - textbox "Background 0-6" [ref=e11]
    - textbox "Background 0-7" [ref=e12]
    - textbox "Background 0-8" [ref=e13]
    - textbox "Background 0-9" [ref=e14]
    - textbox "Background 0-10" [ref=e15]
    - textbox "Background 0-11" [ref=e16]
    - textbox "Background 0-12" [ref=e17]
    - textbox "Background 0-13" [ref=e18]
    - textbox "Background 0-14" [ref=e19]
    - textbox "Background 0-15" [ref=e20]
    - textbox "Background 0-16" [ref=e21]
    - textbox "Background 0-17" [ref=e22]
    - textbox "Background 0-18" [ref=e23]
    - textbox "Background 0-19" [ref=e24]
    - textbox "Background 0-20" [ref=e25]
    - textbox "Background 0-21" [ref=e26]
    - textbox "Background 0-22" [ref=e27]
    - textbox "Background 0-23" [ref=e28]
    - textbox "Background 0-24" [ref=e29]
    - textbox "Background 0-25" [ref=e30]
    - textbox "Background 0-26" [ref=e31]
    - textbox "Background 0-27" [ref=e32]
    - textbox "Background 0-28" [ref=e33]
    - textbox "Background 0-29" [ref=e34]
    - textbox "Background 0-30" [ref=e35]
    - textbox "Background 0-31" [ref=e36]
    - textbox "Background 0-32" [ref=e37]
    - textbox "Background 0-33" [ref=e38]
    - textbox "Background 0-34" [ref=e39]
    - textbox "Background 0-35" [ref=e40]
    - textbox "Background 0-36" [ref=e41]
    - textbox "Background 0-37" [ref=e42]
    - textbox "Background 0-38" [ref=e43]
    - textbox "Background 0-39" [ref=e44]
    - textbox "Background 0-40" [ref=e45]
    - textbox "Background 0-41" [ref=e46]
    - textbox "Background 0-42" [ref=e47]
    - textbox "Background 0-43" [ref=e48]
    - textbox "Background 0-44" [ref=e49]
    - textbox "Background 0-45" [ref=e50]
    - textbox "Background 0-46" [ref=e51]
    - textbox "Background 0-47" [ref=e52]
    - textbox "Background 0-48" [ref=e53]
    - textbox "Background 0-49" [ref=e54]
    - textbox "Background 0-50" [ref=e55]
    - textbox "Background 0-51" [ref=e56]
    - textbox "Background 0-52" [ref=e57]
    - textbox "Background 0-53" [ref=e58]
    - textbox "Background 0-54" [ref=e59]
    - textbox "Background 0-55" [ref=e60]
    - textbox "Background 0-56" [ref=e61]
    - textbox "Background 0-57" [ref=e62]
    - textbox "Background 0-58" [ref=e63]
    - textbox "Background 0-59" [ref=e64]
  - group "Section B" [ref=e65]:
    - textbox "Background 1-0" [ref=e67]
    - textbox "Background 1-1" [ref=e68]
    - textbox "Background 1-2" [ref=e69]
    - textbox "Background 1-3" [ref=e70]
    - textbox "Background 1-4" [ref=e71]
    - textbox "Background 1-5" [ref=e72]
    - textbox "Background 1-6" [ref=e73]
    - textbox "Background 1-7" [ref=e74]
    - textbox "Background 1-8" [ref=e75]
    - textbox "Background 1-9" [ref=e76]
    - textbox "Background 1-10" [ref=e77]
    - textbox "Background 1-11" [ref=e78]
    - textbox "Background 1-12" [ref=e79]
    - textbox "Background 1-13" [ref=e80]
    - textbox "Background 1-14" [ref=e81]
    - textbox "Background 1-15" [ref=e82]
    - textbox "Background 1-16" [ref=e83]
    - textbox "Background 1-17" [ref=e84]
    - textbox "Background 1-18" [ref=e85]
    - textbox "Background 1-19" [ref=e86]
    - textbox "Background 1-20" [ref=e87]
    - textbox "Background 1-21" [ref=e88]
    - textbox "Background 1-22" [ref=e89]
    - textbox "Background 1-23" [ref=e90]
    - textbox "Background 1-24" [ref=e91]
    - textbox "Background 1-25" [ref=e92]
    - textbox "Background 1-26" [ref=e93]
    - textbox "Background 1-27" [ref=e94]
    - textbox "Background 1-28" [ref=e95]
    - textbox "Background 1-29" [ref=e96]
    - textbox "Background 1-30" [ref=e97]
    - textbox "Background 1-31" [ref=e98]
    - textbox "Background 1-32" [ref=e99]
    - textbox "Background 1-33" [ref=e100]
    - textbox "Background 1-34" [ref=e101]
    - textbox "Background 1-35" [ref=e102]
    - textbox "Background 1-36" [ref=e103]
    - textbox "Background 1-37" [ref=e104]
    - textbox "Background 1-38" [ref=e105]
    - textbox "Background 1-39" [ref=e106]
    - textbox "Background 1-40" [ref=e107]
    - textbox "Background 1-41" [ref=e108]
    - textbox "Background 1-42" [ref=e109]
    - textbox "Background 1-43" [ref=e110]
    - textbox "Background 1-44" [ref=e111]
    - textbox "Background 1-45" [ref=e112]
    - textbox "Background 1-46" [ref=e113]
    - textbox "Background 1-47" [ref=e114]
    - textbox "Background 1-48" [ref=e115]
    - textbox "Background 1-49" [ref=e116]
    - textbox "Background 1-50" [ref=e117]
    - textbox "Background 1-51" [ref=e118]
    - textbox "Background 1-52" [ref=e119]
    - textbox "Background 1-53" [ref=e120]
    - textbox "Background 1-54" [ref=e121]
    - textbox "Background 1-55" [ref=e122]
    - textbox "Background 1-56" [ref=e123]
    - textbox "Background 1-57" [ref=e124]
    - textbox "Background 1-58" [ref=e125]
    - textbox "Background 1-59" [ref=e126]
  - textbox "Arrival" [ref=e127]
  - textbox "Departure" [ref=e128]
  - textbox "Existing record" [ref=e129]: 2024-02-03
  - button "Reopen" [ref=e130]
  - textbox "Installed component date" [active] [ref=e134]:
    - /placeholder: Select date
  - generic [ref=e137]:
    - generic [ref=e139]:
      - generic [ref=e140]:
        - button "Last year" [ref=e141] [cursor=pointer]
        - button "Previous month" [ref=e143] [cursor=pointer]
        - generic [ref=e145]:
          - button "Choose a month" [ref=e146] [cursor=pointer]: Nov
          - button "Choose a year" [ref=e147] [cursor=pointer]: "2026"
        - button "Next month" [ref=e148] [cursor=pointer]
        - button "Next year" [ref=e150] [cursor=pointer]
      - table [ref=e153]:
        - rowgroup [ref=e154]:
          - row [ref=e155]:
            - columnheader "Su" [ref=e156]
            - columnheader "Mo" [ref=e157]
            - columnheader "Tu" [ref=e158]
            - columnheader "We" [ref=e159]
            - columnheader "Th" [ref=e160]
            - columnheader "Fr" [ref=e161]
            - columnheader "Sa" [ref=e162]
        - rowgroup [ref=e163]:
          - row [ref=e164]:
            - cell "1" [ref=e165] [cursor=pointer]
            - cell "2" [ref=e167] [cursor=pointer]
            - cell "3" [ref=e169] [cursor=pointer]
            - cell "4" [ref=e171] [cursor=pointer]
            - cell "5" [ref=e173] [cursor=pointer]
            - cell "6" [ref=e175] [cursor=pointer]
            - cell "7" [ref=e177] [cursor=pointer]
          - row [ref=e179]:
            - cell "8" [ref=e180] [cursor=pointer]
            - cell "9" [ref=e182] [cursor=pointer]
            - cell "10" [ref=e184] [cursor=pointer]
            - cell "11" [ref=e186] [cursor=pointer]
            - cell "12" [ref=e188] [cursor=pointer]
            - cell "13" [ref=e190] [cursor=pointer]
            - cell "14" [ref=e192] [cursor=pointer]
          - row [ref=e194]:
            - cell "15" [ref=e195] [cursor=pointer]
            - cell "16" [ref=e197] [cursor=pointer]
            - cell "17" [ref=e199] [cursor=pointer]
            - cell "18" [ref=e201] [cursor=pointer]
            - cell "19" [ref=e203] [cursor=pointer]
            - cell "20" [ref=e205] [cursor=pointer]
            - cell "21" [ref=e207] [cursor=pointer]
          - row [ref=e209]:
            - cell "22" [ref=e210] [cursor=pointer]
            - cell "23" [ref=e212] [cursor=pointer]
            - cell "24" [ref=e214] [cursor=pointer]
            - cell "25" [ref=e216] [cursor=pointer]
            - cell "26" [ref=e218] [cursor=pointer]
            - cell "27" [ref=e220] [cursor=pointer]
            - cell "28" [ref=e222] [cursor=pointer]
          - row [ref=e224]:
            - cell "29" [ref=e225] [cursor=pointer]
            - cell "30" [ref=e227] [cursor=pointer]
            - cell "1" [ref=e229] [cursor=pointer]
            - cell "2" [ref=e231] [cursor=pointer]
            - cell "3" [ref=e233] [cursor=pointer]
            - cell "4" [ref=e235] [cursor=pointer]
            - cell "5" [ref=e237] [cursor=pointer]
          - row [ref=e239]:
            - cell "6" [ref=e240] [cursor=pointer]
            - cell "7" [ref=e242] [cursor=pointer]
            - cell "8" [ref=e244] [cursor=pointer]
            - cell "9" [ref=e246] [cursor=pointer]
            - cell "10" [ref=e248] [cursor=pointer]
            - cell "11" [ref=e250] [cursor=pointer]
            - cell "12" [ref=e252] [cursor=pointer]
    - list [ref=e255]:
      - listitem [ref=e256]: Today
```

# Test source

```ts
  208 |       expect(compareGoal(await oracle(page))).toBe(true)
  209 |       return decision()
  210 |     },
  211 |   ])
  212 |   expect(run.results.every(result => result.status === 'succeeded' && result.dispatch === 'sent')).toBe(true)
  213 |   expect(run.context.outcome).toBe('ready_for_submit')
  214 |   expect((await oracle(page)).fields.unrelated).toBe('2024-02-03')
  215 |   expect(await page.evaluate(() => window.calendarFixture.events.filter(event => event.kind === 'start' || event.kind === 'end').map(({ kind, value }) => ({ kind, value })))).toEqual([
  216 |     { kind: 'start', value: '2026-11-23' }, { kind: 'start', value: '2026-11-25' }, { kind: 'end', value: '2026-12-25' },
  217 |   ])
  218 | })
  219 | 
  220 | test('Agent closes and reopens the region; stale SDK handles after reopen and takeover dispatch nothing', async ({ page }) => {
  221 |   await mount(page, { shape: 'portal', language: 'en' })
  222 |   let oldAction: RuntimePageAction
  223 |   const run = await runAgent(page, 'Close and reopen the picker, then select Arrival 2026-11-25.', [
  224 |     async (view, current) => {
  225 |       oldAction = { type: 'click', target: current.elements.find(element => element.accessibleName === '1 / 2026-11-25')!.handle }
  226 |       return selectAction(view, 'Dismiss')
  227 |     },
  228 |     async (view, current) => {
  229 |       expect(current.interactionRegions ?? []).toEqual([])
  230 |       expect(view.elements.some(element => element.name === '1 / 2026-11-25')).toBe(false)
  231 |       return selectAction(view, 'Reopen')
  232 |     },
  233 |     async (view, current) => {
  234 |       assertRegion(view, current, await oracle(page))
  235 |       const before = await page.evaluate(() => window.calendarFixture.events.length)
  236 |       const stale = await page.evaluate(action => window.calendarRuntime.execute(action), oldAction)
  237 |       expect(stale).toMatchObject({ status: 'stale', dispatch: 'not-sent' })
  238 |       expect(await page.evaluate(() => window.calendarFixture.events.length)).toBe(before)
  239 |       return { ...decision(), kind: 'waiting_user', message: 'Pause after verifying the obsolete handle was rejected' }
  240 |     },
  241 |   ])
  242 |   expect(run.requests).toHaveLength(2)
  243 |   const current = await observe(page)
  244 |   const action: RuntimePageAction = { type: 'click', target: current.elements.find(element => element.accessibleName === '1 / 2026-11-25')!.handle }
  245 |   await page.getByLabel('Search choices').fill('manual takeover')
  246 |   const before = await page.evaluate(() => window.calendarFixture.events.length)
  247 |   const takeover = await page.evaluate(action => window.calendarRuntime.execute(action), action)
  248 |   expect(takeover).toMatchObject({ status: 'stale', dispatch: 'not-sent' })
  249 |   expect(await page.evaluate(() => window.calendarFixture.events.length)).toBe(before)
  250 |   const resumed = await runAgent(page, 'Select Arrival 2026-11-25 using the current page.', [
  251 |     async (view, current) => {
  252 |       assertRegion(view, current, await oracle(page))
  253 |       return selectAction(view, '1 / 2026-11-25')
  254 |     },
  255 |     async () => {
  256 |       expect((await oracle(page)).fields.start).toBe('2026-11-25')
  257 |       return decision()
  258 |     },
  259 |   ])
  260 |   expect(resumed.context.outcome).toBe('ready_for_submit')
  261 | })
  262 | 
  263 | test('native installed AntD DatePicker exposes its whole unmodified panel to Agent and applies the selected date', async ({ page }, testInfo) => {
  264 |   await mount(page, { shape: 'portal', language: 'en' })
  265 |   await page.evaluate(() => window.calendarModule.mountAntd())
  266 |   await expect(page.locator('td[title="2026-11-25"]')).toBeVisible()
  267 |   await page.getByLabel('Installed component date').focus()
  268 |   const dom = await page.locator('td[title="2026-11-25"]').evaluate(cell => {
  269 |     const table = cell.closest('table')!
  270 |     const ancestorRoles: Array<{ tag: string; role: string | null; position: string; popover: string | null }> = []
  271 |     let boundary: Element | undefined
  272 |     for (let parent: Element | null = table; parent && parent !== document.body; parent = parent.parentElement) {
  273 |       ancestorRoles.push({ tag: parent.tagName, role: parent.getAttribute('role'), position: getComputedStyle(parent).position, popover: parent.getAttribute('popover') })
  274 |       if (!boundary && ['absolute', 'fixed'].includes(getComputedStyle(parent).position)) boundary = parent
  275 |     }
  276 |     return { tableRole: table.getAttribute('role'),
  277 |       dates: [...table.querySelectorAll('td[title]')].map(element => element.getAttribute('title')!), ancestorRoles,
  278 |       targets: [...(boundary?.querySelectorAll<HTMLElement>('td[title],th,button,a,[tabindex]') ?? [])]
  279 |         .filter(element => element.checkVisibility({ checkVisibilityCSS: true }))
  280 |         .filter(element => {
  281 |           const interactive = 'button,a,input,select,textarea,[role],[tabindex],td[title],th'
  282 |           return element.matches(interactive)
  283 |             || [...element.querySelectorAll<HTMLElement>(interactive)].some(child => getComputedStyle(child).position !== 'fixed')
  284 |         })
  285 |         .map(element => ({
  286 |           tag: element.tagName.toLowerCase(),
  287 |           name: element.getAttribute('aria-label') || element.getAttribute('title')
  288 |             || (element.matches('[tabindex]') && element.querySelector('table') ? '' : element.textContent?.trim() ?? ''),
  289 |         })),
  290 |     }
  291 |   })
  292 |   const initial = await observe(page)
  293 |   const path = testInfo.outputPath('antd-dom-and-observation.json')
  294 |   await writeFile(path, JSON.stringify({ dom, observation: initial }, null, 2), { flag: 'wx' })
  295 |   await testInfo.attach('antd-dom-and-observation', { path, contentType: 'application/json' })
  296 |   expect(dom.dates).toHaveLength(42)
  297 |   const run = await runAgent(page, 'Set Installed component date to 2026-11-25.', [
  298 |     async (view, current) => {
  299 |       const region = view.actionSpace?.regions?.find(entry => entry.completeness === 'complete')
  300 |       expect(region, 'Installed component must be complete in the first decision').toBeDefined()
  301 |       const sourceRegion = current.interactionRegions?.find(entry => entry.members.some(handle =>
  302 |         current.elements.find(element => element.handle.elementId === handle.elementId)?.accessibleName === '2026-11-25'))
  303 |       expect(sourceRegion, 'Unmodified installed component requires a generic observable boundary').toBeDefined()
  304 |       const observedByHandle = new Map(current.elements.map(element => [JSON.stringify(element.handle), element]))
  305 |       const members = sourceRegion!.members.map(handle => observedByHandle.get(JSON.stringify(handle))!)
  306 |       const describe = (entry: { tag: string; name: string }) => `${entry.tag}:${entry.name}`
  307 |       expect(members.map(element => describe({ tag: element.tagName, name: element.accessibleName ?? '' })).sort())
> 308 |         .toEqual(dom.targets.map(describe).sort())
      |          ^ Error: expect(received).toEqual(expected) // deep equality
  309 |       const projectedById = new Map(view.elements.map(element => [element.id, element]))
  310 |       expect(region!.memberIds.map(id => projectedById.get(id)?.name ?? '').sort()).toEqual(dom.targets.map(element => element.name).sort())
  311 |       const actualDates = current.elements.filter(element => dom.dates.includes(element.accessibleName ?? ''))
  312 |       expect(actualDates.map(element => element.accessibleName).sort()).toEqual([...dom.dates].sort())
  313 |       for (const date of dom.dates) expect(view.elements.some(element => element.name === date)).toBe(true)
  314 |       return selectAction(view, '2026-11-25')
  315 |     },
  316 |     async () => {
  317 |       await expect(page.getByLabel('Installed component date')).toHaveValue('2026-11-25')
  318 |       expect((await oracle(page)).fields.start).toBe('2026-11-25')
  319 |       return decision()
  320 |     },
  321 |   ])
  322 |   expect(run.results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  323 | })
  324 | 
  325 | test('browser observation preserves shared execution identity and disabled projection switch semantics', async ({ page }) => {
  326 |   await mount(page, { shape: 'dual', language: 'en' })
  327 |   const current = await observe(page)
  328 |   const { interactionRegions: _regions, ...legacy } = current
  329 |   const identity = (value: PageObservation) => {
  330 |     const index = buildPageActionIndex(value)
  331 |     return index.targets.map(target => ({
  332 |       id: target.id, actions: target.actions, handle: target.element.handle, identity: index.objectIdentity(target.element),
  333 |     }))
  334 |   }
  335 |   expect(identity(current)).toEqual(identity(legacy))
  336 |   expect(projectAgentPageObservation(current, [], 'bounded', false)).toEqual(projectAgentPageObservation(legacy, [], 'bounded', false))
  337 |   expect(pageObservationSchema.safeParse(legacy).success).toBe(true)
  338 |   for (const variant of ['baseline', 'candidate']) {
  339 |     const run = await runAgent(page, 'Observe the entire available date region without changing any values.', [
  340 |       async (view, observation) => {
  341 |         assertRegion(view, observation, await oracle(page))
  342 |         return decision()
  343 |       },
  344 |     ], variant)
  345 |     expect(run.requests).toHaveLength(0)
  346 |   }
  347 | })
  348 | 
```