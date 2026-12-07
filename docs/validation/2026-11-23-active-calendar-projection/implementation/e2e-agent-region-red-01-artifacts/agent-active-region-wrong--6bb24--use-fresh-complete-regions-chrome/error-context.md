# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: agent-active-region.spec.ts >> wrong-date successful dispatch fails field oracle, correction and cross-month range use fresh complete regions
- Location: tests/e2e/agent-active-region.spec.ts:170:1

# Error details

```
Error: expect(received).toHaveLength(expected)

Expected length: 6
Received length: 2
Received array:  [{"actionSpace": {"budget": {"backgroundBytes": 35442, "byteLimit": 32768, "completePageBytes": 41549, "fallbackReason": "compact-not-smaller", "pageBytes": 41549, "regionBytes": 5944, "targetCount": 48, "targetLimit": 100}, "mode": "complete", "omittedCount": 0, "originalCount": 172, "partial": false, "regions": [{"activation": "active", "candidateCount": 48, "childScopeIds": [Array], "completeness": "complete", "context": [Array], "evidence": [Object], "id": "r1", "inspectable": true, "memberIds": [Array], "role": "div"}], "scopes": [{"actions": [Object], "candidateCount": 60, "id": "s1", "role": "fieldset", "tagName": "fieldset"}, {"actions": [Object], "candidateCount": 60, "id": "s2", "role": "fieldset", "tagName": "fieldset"}, {"actions": [Object], "candidateCount": 6, "id": "s3", "role": "row", "rowContext": "5", "tagName": "div"}, {"actions": [Object], "candidateCount": 7, "id": "s4", "role": "row", "tagName": "div"}, {"actions": [Object], "candidateCount": 7, "id": "s5", "role": "row", "tagName": "div"}, {"actions": [Object], "candidateCount": 7, "id": "s6", "role": "row", "tagName": "div"}, {"actions": [Object], "candidateCount": 7, "id": "s7", "role": "row", "tagName": "div"}, {"actions": [Object], "candidateCount": 7, "id": "s8", "role": "row", "tagName": "div"}], "selectedScopeIds": ["r1"], "shownCount": 172}, "content": "Equipment allocation
Section A
Section B
   Reopen
Selection period 2026-11
GuidanceEarlierLaterChange arrivalDismiss
1
2
3
4
5
6
7
8
9
10
11
12
13
14
15
16
17
18
19
20
21
22
23
24
25
26
27
28
29
30
1
2
3
4
5
6
7
8
9
10
11
12", "elements": [{"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-1", "label": "Background 0-0", "value": ""}, "id": "e1", "inputType": "text", "name": "Background 0-0", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-2", "label": "Background 0-1", "value": ""}, "id": "e2", "inputType": "text", "name": "Background 0-1", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-3", "label": "Background 0-2", "value": ""}, "id": "e3", "inputType": "text", "name": "Background 0-2", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-4", "label": "Background 0-3", "value": ""}, "id": "e4", "inputType": "text", "name": "Background 0-3", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-5", "label": "Background 0-4", "value": ""}, "id": "e5", "inputType": "text", "name": "Background 0-4", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-6", "label": "Background 0-5", "value": ""}, "id": "e6", "inputType": "text", "name": "Background 0-5", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-7", "label": "Background 0-6", "value": ""}, "id": "e7", "inputType": "text", "name": "Background 0-6", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-8", "label": "Background 0-7", "value": ""}, "id": "e8", "inputType": "text", "name": "Background 0-7", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-9", "label": "Background 0-8", "value": ""}, "id": "e9", "inputType": "text", "name": "Background 0-8", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-10", "label": "Background 0-9", "value": ""}, "id": "e10", "inputType": "text", "name": "Background 0-9", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, …], "page": {"documentId": "document-092331c3-e32a-480b-88e7-f9c352578d8a", "observationId": "observation-1", "revision": 1, "temporalContext": {"localDate": "2026-11-23", "timeZone": "Asia/Shanghai"}, "title": "Neutral calendar regression", "url": "http://127.0.0.1:58816/active-calendar-host"}, "state": "ready"}, {"actionSpace": {"budget": {"backgroundBytes": 35462, "byteLimit": 32768, "completePageBytes": 41569, "fallbackReason": "compact-not-smaller", "pageBytes": 41569, "regionBytes": 5944, "targetCount": 48, "targetLimit": 100}, "mode": "complete", "omittedCount": 0, "originalCount": 172, "partial": false, "regions": [{"activation": "active", "candidateCount": 48, "childScopeIds": [Array], "completeness": "complete", "context": [Array], "evidence": [Object], "id": "r1", "inspectable": true, "memberIds": [Array], "role": "div"}], "scopes": [{"actions": [Object], "candidateCount": 60, "id": "s1", "role": "fieldset", "tagName": "fieldset"}, {"actions": [Object], "candidateCount": 60, "id": "s2", "role": "fieldset", "tagName": "fieldset"}, {"actions": [Object], "candidateCount": 6, "id": "s3", "role": "row", "rowContext": "5", "tagName": "div"}, {"actions": [Object], "candidateCount": 7, "id": "s4", "role": "row", "tagName": "div"}, {"actions": [Object], "candidateCount": 7, "id": "s5", "role": "row", "tagName": "div"}, {"actions": [Object], "candidateCount": 7, "id": "s6", "role": "row", "tagName": "div"}, {"actions": [Object], "candidateCount": 7, "id": "s7", "role": "row", "tagName": "div"}, {"actions": [Object], "candidateCount": 7, "id": "s8", "role": "row", "tagName": "div"}], "selectedScopeIds": ["r1"], "shownCount": 172}, "content": "Equipment allocation
Section A
Section B
   Reopen
Selection period 2026-11
GuidanceEarlierLaterChange arrivalDismiss
1
2
3
4
5
6
7
8
9
10
11
12
13
14
15
16
17
18
19
20
21
22
23
24
25
26
27
28
29
30
1
2
3
4
5
6
7
8
9
10
11
12", "elements": [{"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-1", "label": "Background 0-0", "value": ""}, "id": "e1", "inputType": "text", "name": "Background 0-0", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-2", "label": "Background 0-1", "value": ""}, "id": "e2", "inputType": "text", "name": "Background 0-1", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-3", "label": "Background 0-2", "value": ""}, "id": "e3", "inputType": "text", "name": "Background 0-2", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-4", "label": "Background 0-3", "value": ""}, "id": "e4", "inputType": "text", "name": "Background 0-3", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-5", "label": "Background 0-4", "value": ""}, "id": "e5", "inputType": "text", "name": "Background 0-4", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-6", "label": "Background 0-5", "value": ""}, "id": "e6", "inputType": "text", "name": "Background 0-5", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-7", "label": "Background 0-6", "value": ""}, "id": "e7", "inputType": "text", "name": "Background 0-6", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-8", "label": "Background 0-7", "value": ""}, "id": "e8", "inputType": "text", "name": "Background 0-7", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-9", "label": "Background 0-8", "value": ""}, "id": "e9", "inputType": "text", "name": "Background 0-8", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, {"actions": ["click", "input", "focus"], "field": {"groupId": "group-HTML.1.2", "id": "control-10", "label": "Background 0-9", "value": ""}, "id": "e10", "inputType": "text", "name": "Background 0-9", "source": "native", "state": {"disabled": false, "readOnly": false, "required": false}, "value": ""}, …], "page": {"documentId": "document-092331c3-e32a-480b-88e7-f9c352578d8a", "observationId": "observation-2", "revision": 2, "temporalContext": {"localDate": "2026-11-23", "timeZone": "Asia/Shanghai"}, "title": "Neutral calendar regression", "url": "http://127.0.0.1:58816/active-calendar-host"}, "state": "ready"}]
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
  - textbox "Arrival" [ref=e127]: 2026-11-23
  - textbox "Departure" [ref=e128]
  - textbox "Existing record" [ref=e129]: 2024-02-03
  - button "Reopen" [ref=e130]
  - generic [ref=e131]:
    - heading "Selection period 2026-11" [level=2] [ref=e132]
    - generic [ref=e133]:
      - textbox "Search choices" [active] [ref=e134]
      - link "Guidance" [ref=e135] [cursor=pointer]:
        - /url: "#guidance"
      - button "Earlier" [ref=e136]
      - button "Later" [ref=e137]
      - button "Change arrival" [ref=e138]
      - button "Dismiss" [ref=e139]
    - grid "Available choices 1" [ref=e141]:
      - row [ref=e142]:
        - gridcell "1 / 2026-11-01" [ref=e143]: "1"
        - gridcell "1 / 2026-11-02" [ref=e144]: "2"
        - gridcell "1 / 2026-11-03" [ref=e145]: "3"
        - gridcell "1 / 2026-11-04" [ref=e146]: "4"
        - gridcell "1 / 2026-11-05" [disabled] [ref=e147]: "5"
        - gridcell "1 / 2026-11-06" [ref=e148]: "6"
        - gridcell "1 / 2026-11-07" [ref=e149]: "7"
      - row [ref=e150]:
        - gridcell "1 / 2026-11-08" [ref=e151]: "8"
        - gridcell "1 / 2026-11-09" [ref=e152]: "9"
        - gridcell "1 / 2026-11-10" [ref=e153]: "10"
        - gridcell "1 / 2026-11-11" [ref=e154]: "11"
        - gridcell "1 / 2026-11-12" [ref=e155]: "12"
        - gridcell "1 / 2026-11-13" [ref=e156]: "13"
        - gridcell "1 / 2026-11-14" [ref=e157]: "14"
      - row [ref=e158]:
        - gridcell "1 / 2026-11-15" [ref=e159]: "15"
        - gridcell "1 / 2026-11-16" [ref=e160]: "16"
        - gridcell "1 / 2026-11-17" [ref=e161]: "17"
        - gridcell "1 / 2026-11-18" [ref=e162]: "18"
        - gridcell "1 / 2026-11-19" [ref=e163]: "19"
        - gridcell "1 / 2026-11-20" [ref=e164]: "20"
        - gridcell "1 / 2026-11-21" [ref=e165]: "21"
      - row [ref=e166]:
        - gridcell "1 / 2026-11-22" [ref=e167]: "22"
        - gridcell "1 / 2026-11-23" [ref=e168]: "23"
        - gridcell "1 / 2026-11-24" [ref=e169]: "24"
        - gridcell "1 / 2026-11-25" [ref=e170]: "25"
        - gridcell "1 / 2026-11-26" [ref=e171]: "26"
        - gridcell "1 / 2026-11-27" [ref=e172]: "27"
        - gridcell "1 / 2026-11-28" [ref=e173]: "28"
      - row [ref=e174]:
        - gridcell "1 / 2026-11-29" [ref=e175]: "29"
        - gridcell "1 / 2026-11-30" [ref=e176]: "30"
        - gridcell "1 / 2026-12-01" [ref=e177]: "1"
        - gridcell "1 / 2026-12-02" [ref=e178]: "2"
        - gridcell "1 / 2026-12-03" [ref=e179]: "3"
        - gridcell "1 / 2026-12-04" [ref=e180]: "4"
        - gridcell "1 / 2026-12-05" [ref=e181]: "5"
      - row [ref=e182]:
        - gridcell "1 / 2026-12-06" [ref=e183]: "6"
        - gridcell "1 / 2026-12-07" [ref=e184]: "7"
        - gridcell "1 / 2026-12-08" [ref=e185]: "8"
        - gridcell "1 / 2026-12-09" [ref=e186]: "9"
        - gridcell "1 / 2026-12-10" [ref=e187]: "10"
        - gridcell "1 / 2026-12-11" [ref=e188]: "11"
        - gridcell "1 / 2026-12-12" [ref=e189]: "12"
```

# Test source

```ts
  28  |     value: '', direction: '', amount: 0, reason: 'Select the current observed target requested by the task' })
  29  | }
  30  | 
  31  | const oracle = (page: Page) => page.evaluate(() => window.calendarModule.readCalendarOracle())
  32  | const observe = (page: Page) => page.evaluate(() => window.calendarRuntime.observe())
  33  | 
  34  | async function mount(page: Page, options: CalendarModule.CalendarOptions, alternateHost = false) {
  35  |   const url = new URL('/active-calendar-host', process.env.PLAYWRIGHT_WEB_ORIGIN!)
  36  |   if (alternateHost) url.hostname = 'localhost'
  37  |   await page.route('**/active-calendar-host', route => route.fulfill({
  38  |     contentType: 'text/html', body: '<!doctype html><html><head><title>Neutral calendar regression</title></head><body></body></html>',
  39  |   }))
  40  |   await page.goto(url.href)
  41  |   await page.evaluate(async config => {
  42  |     const path = '/tests/e2e/fixtures/active-calendar.ts'
  43  |     window.calendarModule = await import(/* @vite-ignore */ path)
  44  |     window.calendarFixture = window.calendarModule.mountCalendar(config)
  45  |     window.calendarRuntime = await window.calendarModule.createFixtureRuntime()
  46  |   }, options)
  47  | }
  48  | 
  49  | function assertRegion(view: AgentPageProjection, current: PageObservation, expected: Awaited<ReturnType<typeof oracle>>) {
  50  |   const regions = view.actionSpace?.regions ?? []
  51  |   expect(regions, 'One complete current calendar boundary must reach the model').toHaveLength(1)
  52  |   const region = regions[0]!
  53  |   expect(region.completeness).toBe('complete')
  54  |   const projectedById = new Map(view.elements.map(element => [element.id, element]))
  55  |   expect(region.memberIds.map(id => projectedById.get(id)?.name).sort()).toEqual(expected.targets)
  56  |   const rawRegion = current.interactionRegions?.[0]
  57  |   expect(rawRegion, 'Real SDK must report the current boundary').toBeDefined()
  58  |   const elementsByHandle = new Map(current.elements.map(element => [JSON.stringify(element.handle), element]))
  59  |   expect(rawRegion!.members.map(handle => elementsByHandle.get(JSON.stringify(handle))?.accessibleName).sort()).toEqual(expected.targets)
  60  |   for (const date of expected.dates) {
  61  |     if (date.disabled) {
  62  |       expect(region.context).toEqual(expect.arrayContaining([expect.objectContaining({ name: date.name, state: expect.objectContaining({ disabled: true }) })]))
  63  |       expect(view.elements.some(element => element.name === date.name)).toBe(false)
  64  |     } else {
  65  |       expect(view.elements).toEqual(expect.arrayContaining([expect.objectContaining({ name: date.name, actions: expect.arrayContaining(['click']) })]))
  66  |     }
  67  |   }
  68  |   for (const heading of expected.headings) expect(JSON.stringify(region.context)).toContain(heading)
  69  |   for (const member of rawRegion!.members) {
  70  |     expect(member.observationId).toBe(current.page.observationId)
  71  |     expect(member.pageRevision).toBe(current.page.pageRevision)
  72  |   }
  73  | }
  74  | 
  75  | type Step = (view: AgentPageProjection, current: PageObservation, results: PageActionResult[]) => Promise<AgentDecisionWire>
  76  | 
  77  | async function runAgent(page: Page, taskInput: string, steps: Step[], variant = 'baseline') {
  78  |   const priorFlag = process.env.AGENT_ACTIVE_REGION_PROJECTION
  79  |   const priorVariant = process.env.AGENT_CONTEXT_PROJECTION_VARIANT
  80  |   process.env.AGENT_ACTIVE_REGION_PROJECTION = 'enabled'
  81  |   process.env.AGENT_CONTEXT_PROJECTION_VARIANT = variant
  82  |   const results: PageActionResult[] = []
  83  |   const requests: RuntimePageAction[] = []
  84  |   const observations: PageObservation[] = []
  85  |   const failures: unknown[] = []
  86  |   const views: AgentPageProjection[] = []
  87  |   const core = new AgentCore({
  88  |     toolTimeoutMs: 5_000, maxSteps: 20, structuredDecisions: true,
  89  |     model: { bindTools: () => ({ invoke: async (messages: BaseMessage[]) => {
  90  |       const content = messages.at(-1)?.content
  91  |       if (typeof content !== 'string') throw new Error('Expected structured Agent context')
  92  |       const parsed = JSON.parse(content) as { browserState: AgentPageProjection }
  93  |       const current = observations.at(-1)!
  94  |       const step = steps[views.length]
  95  |       views.push(parsed.browserState)
  96  |       try {
  97  |         expect(step, 'No unexpected repair, repeated decision, or additional action').toBeDefined()
  98  |         const args = agentDecisionWireSchema.parse(await step!(parsed.browserState, current, results))
  99  |         return { tool_calls: [{ name: 'agent_decision', id: `calendar-${views.length}`, args }] }
  100 |       } catch (error) {
  101 |         failures.push(error)
  102 |         return { tool_calls: [{ name: 'agent_decision', id: `stop-${views.length}`, args: decision() }] }
  103 |       }
  104 |     } }) } as never,
  105 |   })
  106 |   let context: RunContext
  107 |   context = core.createRun(`calendar-${Date.now()}`, event => {
  108 |     if (event.type !== 'tool.request') return
  109 |     const message = event.message
  110 |     void (async () => {
  111 |       const envelope = { protocolVersion: 1, sessionId: message.sessionId, requestId: message.requestId }
  112 |       if (message.type === 'page.observe.request') {
  113 |         const current = pageObservationSchema.parse(await observe(page))
  114 |         observations.push(current)
  115 |         expect(context.gateway.resolve({ ...envelope, type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: current } } })).toBe(true)
  116 |       } else if (message.type === 'page.execute.request') {
  117 |         requests.push(message.payload.action)
  118 |         const result = await page.evaluate(action => window.calendarRuntime.execute(action), message.payload.action)
  119 |         results.push(result)
  120 |         if (result.observation) observations.push(result.observation)
  121 |         expect(context.gateway.resolve({ ...envelope, type: 'page.execute.result', payload: { result } })).toBe(true)
  122 |       } else throw new Error(`Unexpected runtime command ${message.type}`)
  123 |     })().catch(error => failures.push(error))
  124 |   }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false, gateEnabled: false }, taskInput)
  125 |   try {
  126 |     await core.run(context)
  127 |     if (failures.length) throw failures[0]
> 128 |     expect(views).toHaveLength(steps.length)
      |                   ^ Error: expect(received).toHaveLength(expected)
  129 |     return { context, results, requests, observations, views }
  130 |   } finally {
  131 |     if (priorFlag === undefined) delete process.env.AGENT_ACTIVE_REGION_PROJECTION
  132 |     else process.env.AGENT_ACTIVE_REGION_PROJECTION = priorFlag
  133 |     if (priorVariant === undefined) delete process.env.AGENT_CONTEXT_PROJECTION_VARIANT
  134 |     else process.env.AGENT_CONTEXT_PROJECTION_VARIANT = priorVariant
  135 |   }
  136 | }
  137 | 
  138 | for (const shape of ['portal', 'dual', 'inline', 'dialog'] as const) {
  139 |   for (const language of ['en', 'zh'] as const) {
  140 |     test(`first Agent input retains all executable ${shape} targets with 120 background controls (${language})`, async ({ page }) => {
  141 |       await mount(page, { shape, language }, language === 'zh')
  142 |       const expected = await oracle(page)
  143 |       expect(expected.background).toBe(120)
  144 |       expect(expected.dates).toHaveLength(shape === 'dual' ? 84 : 42)
  145 |       const labels = await page.evaluate(language => window.calendarModule.labelsFor(language), language)
  146 |       const run = await runAgent(page, 'Choose arrival 2026-11-25 and leave the existing record unchanged.', [
  147 |         async (view, current) => {
  148 |           assertRegion(view, current, expected)
  149 |           expect(current.elements.filter(element => element.accessibleName?.startsWith('Background '))).toHaveLength(120)
  150 |           expect(view.elements.filter(element => element.name?.startsWith('Background '))).toHaveLength(0)
  151 |           expect(view.elements.find(element => element.name === `${labels.grid} 1`)?.actions).toContain('pressKey')
  152 |           expect(view.elements.find(element => element.name === labels.lookup)?.actions).toContain('input')
  153 |           expect(view.elements.find(element => element.name === labels.help)?.actions).toContain('click')
  154 |           return selectAction(view, '1 / 2026-11-25')
  155 |         },
  156 |         async (view, current, results) => {
  157 |           assertRegion(view, current, await oracle(page))
  158 |           expect(results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  159 |           expect((await oracle(page)).fields).toEqual({ start: '2026-11-25', end: '', unrelated: '2024-02-03' })
  160 |           return decision()
  161 |         },
  162 |       ])
  163 |       expect(run.context.outcome).toBe('ready_for_submit')
  164 |       expect(run.requests).toHaveLength(1)
  165 |       expect(run.observations[0]!.page.observationId).not.toBe(run.observations.at(-1)!.page.observationId)
  166 |     })
  167 |   }
  168 | }
  169 | 
  170 | test('wrong-date successful dispatch fails field oracle, correction and cross-month range use fresh complete regions', async ({ page }) => {
  171 |   await mount(page, { shape: 'portal', language: 'en' })
  172 |   const compareGoal = (actual: Awaited<ReturnType<typeof oracle>>) => actual.fields.start === '2026-11-25' && actual.fields.end === '2026-12-25'
  173 |   const run = await runAgent(page, 'Set Arrival to 2026-11-25 and Departure to 2026-12-25. Correct any wrong date and retain the existing record.', [
  174 |     async (view, current) => {
  175 |       assertRegion(view, current, await oracle(page))
  176 |       return selectAction(view, '1 / 2026-11-23')
  177 |     },
  178 |     async (view, current, results) => {
  179 |       expect(results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  180 |       const actual = await oracle(page)
  181 |       expect(actual.fields.start).toBe('2026-11-23')
  182 |       expect(compareGoal(actual), 'SDK success must not satisfy the requested date oracle').toBe(false)
  183 |       assertRegion(view, current, actual)
  184 |       return selectAction(view, 'Change arrival')
  185 |     },
  186 |     async (view, current) => {
  187 |       assertRegion(view, current, await oracle(page))
  188 |       return selectAction(view, '1 / 2026-11-25')
  189 |     },
  190 |     async (view, current) => {
  191 |       expect((await oracle(page)).fields.start).toBe('2026-11-25')
  192 |       assertRegion(view, current, await oracle(page))
  193 |       return selectAction(view, 'Later')
  194 |     },
  195 |     async (view, current) => {
  196 |       assertRegion(view, current, await oracle(page))
  197 |       expect(view.elements.some(element => element.name === '1 / 2026-11-25')).toBe(false)
  198 |       return selectAction(view, '1 / 2026-12-25')
  199 |     },
  200 |     async (view, current) => {
  201 |       assertRegion(view, current, await oracle(page))
  202 |       expect(compareGoal(await oracle(page))).toBe(true)
  203 |       return decision()
  204 |     },
  205 |   ])
  206 |   expect(run.results.every(result => result.status === 'succeeded' && result.dispatch === 'sent')).toBe(true)
  207 |   expect(run.context.outcome).toBe('ready_for_submit')
  208 |   expect((await oracle(page)).fields.unrelated).toBe('2024-02-03')
  209 |   expect(await page.evaluate(() => window.calendarFixture.events.filter(event => event.kind === 'start' || event.kind === 'end').map(({ kind, value }) => ({ kind, value })))).toEqual([
  210 |     { kind: 'start', value: '2026-11-23' }, { kind: 'start', value: '2026-11-25' }, { kind: 'end', value: '2026-12-25' },
  211 |   ])
  212 | })
  213 | 
  214 | test('Agent closes and reopens the region; stale SDK handles after reopen and takeover dispatch nothing', async ({ page }) => {
  215 |   await mount(page, { shape: 'portal', language: 'en' })
  216 |   let oldAction: RuntimePageAction
  217 |   const run = await runAgent(page, 'Close and reopen the picker, then select Arrival 2026-11-25.', [
  218 |     async (view, current) => {
  219 |       oldAction = { type: 'click', target: current.elements.find(element => element.accessibleName === '1 / 2026-11-25')!.handle }
  220 |       return selectAction(view, 'Dismiss')
  221 |     },
  222 |     async (view, current) => {
  223 |       expect(current.interactionRegions ?? []).toEqual([])
  224 |       expect(view.elements.some(element => element.name === '1 / 2026-11-25')).toBe(false)
  225 |       return selectAction(view, 'Reopen')
  226 |     },
  227 |     async (view, current) => {
  228 |       assertRegion(view, current, await oracle(page))
```