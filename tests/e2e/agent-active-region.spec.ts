import { expect, test, type Page } from '@playwright/test'
import type { BaseMessage } from '@langchain/core/messages'
import { AgentCore, type RunContext } from '../../src/server/agent.js'
import { agentDecisionWireSchema, type AgentDecisionWire } from '../../src/shared/agent-decision.js'
import { pageObservationSchema, type PageActionResult, type PageObservation, type RuntimePageAction } from '../../src/shared/page-protocol.js'
import { projectAgentPageObservation, type AgentPageProjection } from '../../src/server/model-projection.js'
import { buildPageActionIndex } from '../../src/server/page-action-index.js'
import type * as CalendarModule from './fixtures/active-calendar.js'
import { writeFile } from 'node:fs/promises'

declare global {
  interface Window {
    calendarModule: typeof CalendarModule
    calendarFixture: ReturnType<typeof CalendarModule.mountCalendar>
    calendarRuntime: Awaited<ReturnType<typeof CalendarModule.createFixtureRuntime>>
  }
}

const decision = (action?: AgentDecisionWire['actions'][number]): AgentDecisionWire => ({
  evaluationPreviousGoal: 'success', memory: 'Use current page facts', nextGoal: action ? 'Continue' : '',
  kind: action ? 'actions' : 'ready_for_submit', message: action ? '' : 'Requested fields read back correctly',
  actions: action ? [action] : [], scopeIds: [], target: '', questionId: '', question: '', options: [], allowFreeText: false,
})

const selectAction = (view: AgentPageProjection, name: string, type: 'click' | 'pressKey' = 'click') => {
  const matches = view.elements.filter(element => element.name === name && element.actions.includes(type))
  expect(matches, `Current projected ${type} target "${name}"`).toHaveLength(1)
  return decision({ type, target: matches[0]!.id, key: type === 'pressKey' ? 'ArrowRight' : '',
    value: '', direction: '', amount: 0, reason: 'Select the current observed target requested by the task' })
}

const oracle = (page: Page) => page.evaluate(() => window.calendarModule.readCalendarOracle())
const observe = (page: Page) => page.evaluate(() => window.calendarRuntime.observe())

async function mount(page: Page, options: CalendarModule.CalendarOptions, alternateHost = false) {
  const url = new URL('/active-calendar-host', process.env.PLAYWRIGHT_WEB_ORIGIN!)
  if (alternateHost) url.hostname = 'localhost'
  await page.route('**/active-calendar-host', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><html><head><title>Neutral calendar regression</title></head><body></body></html>',
  }))
  await page.goto(url.href)
  await page.evaluate(async config => {
    const path = '/tests/e2e/fixtures/active-calendar.ts'
    window.calendarModule = await import(/* @vite-ignore */ path)
    window.calendarFixture = window.calendarModule.mountCalendar(config)
    window.calendarRuntime = await window.calendarModule.createFixtureRuntime()
  }, options)
}

function assertRegion(view: AgentPageProjection, current: PageObservation, expected: Awaited<ReturnType<typeof oracle>>) {
  const regions = view.actionSpace?.regions ?? []
  expect(regions, 'One complete current calendar boundary must reach the model').toHaveLength(1)
  const region = regions[0]!
  expect(region.completeness).toBe('complete')
  const projectedById = new Map(view.elements.map(element => [element.id, element]))
  expect(region.memberIds.map(id => projectedById.get(id)?.name).sort()).toEqual(expected.targets)
  const rawRegion = current.interactionRegions?.[0]
  expect(rawRegion, 'Real SDK must report the current boundary').toBeDefined()
  const elementsByHandle = new Map(current.elements.map(element => [JSON.stringify(element.handle), element]))
  expect(rawRegion!.members.map(handle => elementsByHandle.get(JSON.stringify(handle))?.accessibleName).sort()).toEqual(expected.targets)
  for (const date of expected.dates) {
    if (date.disabled) {
      expect(region.context).toEqual(expect.arrayContaining([expect.objectContaining({ name: date.name, state: expect.objectContaining({ disabled: true }) })]))
      expect(view.elements.some(element => element.name === date.name)).toBe(false)
    } else {
      expect(view.elements).toEqual(expect.arrayContaining([expect.objectContaining({ name: date.name, actions: expect.arrayContaining(['click']) })]))
    }
  }
  for (const heading of expected.headings) expect(JSON.stringify(region.context)).toContain(heading)
  for (const member of rawRegion!.members) {
    expect(member.observationId).toBe(current.page.observationId)
    expect(member.pageRevision).toBe(current.page.pageRevision)
  }
}

type Step = (view: AgentPageProjection, current: PageObservation, results: PageActionResult[]) => Promise<AgentDecisionWire>

async function runAgent(page: Page, taskInput: string, steps: Step[], variant = 'baseline') {
  const priorFlag = process.env.AGENT_ACTIVE_REGION_PROJECTION
  const priorVariant = process.env.AGENT_CONTEXT_PROJECTION_VARIANT
  process.env.AGENT_ACTIVE_REGION_PROJECTION = 'enabled'
  process.env.AGENT_CONTEXT_PROJECTION_VARIANT = variant
  const results: PageActionResult[] = []
  const requests: RuntimePageAction[] = []
  const observations: PageObservation[] = []
  const failures: unknown[] = []
  const views: AgentPageProjection[] = []
  const activities: string[] = []
  const core = new AgentCore({
    toolTimeoutMs: 5_000, maxSteps: 20, structuredDecisions: true,
    model: { bindTools: () => ({ invoke: async (messages: BaseMessage[]) => {
      const content = messages.at(-1)?.content
      if (typeof content !== 'string') throw new Error('Expected structured Agent context')
      const parsed = JSON.parse(content) as { browserState: AgentPageProjection }
      const current = observations.at(-1)!
      const step = steps[views.length]
      views.push(parsed.browserState)
      try {
        expect(step, 'No unexpected repair, repeated decision, or additional action').toBeDefined()
        const args = agentDecisionWireSchema.parse(await step!(parsed.browserState, current, results))
        return { tool_calls: [{ name: 'agent_decision', id: `calendar-${views.length}`, args }] }
      } catch (error) {
        failures.push(error)
        return { tool_calls: [{ name: 'agent_decision', id: `stop-${views.length}`, args: decision() }] }
      }
    } }) } as never,
  })
  let context: RunContext
  context = core.createRun(`calendar-${Date.now()}`, event => {
    if (event.type !== 'tool.request') return
    const message = event.message
    void (async () => {
      const envelope = { protocolVersion: 1, sessionId: message.sessionId, requestId: message.requestId }
      if (message.type === 'page.observe.request') {
        const current = pageObservationSchema.parse(await observe(page))
        observations.push(current)
        expect(context.gateway.resolve({ ...envelope, type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: current } } })).toBe(true)
      } else if (message.type === 'page.execute.request') {
        requests.push(message.payload.action)
        const result = await page.evaluate(action => window.calendarRuntime.execute(action), message.payload.action)
        results.push(result)
        if (result.observation) observations.push(result.observation)
        expect(context.gateway.resolve({ ...envelope, type: 'page.execute.result', payload: { result } })).toBe(true)
      } else throw new Error(`Unexpected runtime command ${message.type}`)
    })().catch(error => failures.push(error))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false, gateEnabled: false }, taskInput, text => activities.push(text))
  try {
    await core.run(context)
    if (failures.length) throw failures[0]
    expect(views.length, JSON.stringify({ activities, results: results.map(result => ({ status: result.status, message: result.message })) })).toBe(steps.length)
    return { context, results, requests, observations, views }
  } finally {
    const path = test.info().outputPath(`agent-chain-${context.session.sessionId}.json`)
    await writeFile(path, JSON.stringify({ taskInput, variant, activities, views, requests, results, observations,
      failures: failures.map(error => error instanceof Error ? error.message : String(error)) }, null, 2), { flag: 'wx' })
    await test.info().attach('agent-chain', { path, contentType: 'application/json' })
    if (priorFlag === undefined) delete process.env.AGENT_ACTIVE_REGION_PROJECTION
    else process.env.AGENT_ACTIVE_REGION_PROJECTION = priorFlag
    if (priorVariant === undefined) delete process.env.AGENT_CONTEXT_PROJECTION_VARIANT
    else process.env.AGENT_CONTEXT_PROJECTION_VARIANT = priorVariant
  }
}

for (const shape of ['portal', 'dual', 'inline', 'dialog'] as const) {
  for (const language of ['en', 'zh'] as const) {
    test(`first Agent input retains all executable ${shape} targets with 120 background controls (${language})`, async ({ page }) => {
      await mount(page, { shape, language }, language === 'zh')
      const expected = await oracle(page)
      expect(expected.background).toBe(120)
      expect(expected.dates).toHaveLength(shape === 'dual' ? 84 : 42)
      const labels = await page.evaluate(language => window.calendarModule.labelsFor(language), language)
      const run = await runAgent(page, 'Choose arrival 2026-11-25 and leave the existing record unchanged.', [
        async (view, current) => {
          assertRegion(view, current, expected)
          expect(current.elements.filter(element => element.accessibleName?.startsWith('Background '))).toHaveLength(120)
          expect(view.elements.filter(element => element.name?.startsWith('Background '))).toHaveLength(0)
          expect(view.elements.find(element => element.name === `${labels.grid} 1`)?.actions).toContain('pressKey')
          expect(view.elements.find(element => element.name === labels.lookup)?.actions).toContain('input')
          expect(view.elements.find(element => element.name === labels.help)?.actions).toContain('click')
          return selectAction(view, '1 / 2026-11-25')
        },
        async (view, current, results) => {
          assertRegion(view, current, await oracle(page))
          expect(results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
          expect((await oracle(page)).fields).toEqual({ start: '2026-11-25', end: '', unrelated: '2024-02-03' })
          return decision()
        },
      ])
      expect(run.context.outcome).toBe('ready_for_submit')
      expect(run.requests).toHaveLength(1)
      expect(run.observations[0]!.page.observationId).not.toBe(run.observations.at(-1)!.page.observationId)
    })
  }
}

test('wrong-date successful dispatch fails field oracle, correction and cross-month range use fresh complete regions', async ({ page }) => {
  await mount(page, { shape: 'portal', language: 'en' })
  const compareGoal = (actual: Awaited<ReturnType<typeof oracle>>) => actual.fields.start === '2026-11-25' && actual.fields.end === '2026-12-25'
  const run = await runAgent(page, 'Set Arrival to 2026-11-25 and Departure to 2026-12-25. Correct any wrong date and retain the existing record.', [
    async (view, current) => {
      assertRegion(view, current, await oracle(page))
      return selectAction(view, '1 / 2026-11-23')
    },
    async (view, current, results) => {
      expect(results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
      const actual = await oracle(page)
      expect(actual.fields.start).toBe('2026-11-23')
      expect(compareGoal(actual), 'SDK success must not satisfy the requested date oracle').toBe(false)
      assertRegion(view, current, actual)
      return selectAction(view, 'Change arrival')
    },
    async (view, current) => {
      assertRegion(view, current, await oracle(page))
      return selectAction(view, '1 / 2026-11-25')
    },
    async (view, current) => {
      expect((await oracle(page)).fields.start).toBe('2026-11-25')
      assertRegion(view, current, await oracle(page))
      return selectAction(view, 'Later')
    },
    async (view, current) => {
      assertRegion(view, current, await oracle(page))
      expect(view.elements.some(element => element.name === '1 / 2026-11-25')).toBe(false)
      return selectAction(view, '1 / 2026-12-25')
    },
    async (view, current) => {
      assertRegion(view, current, await oracle(page))
      expect(compareGoal(await oracle(page))).toBe(true)
      return decision()
    },
  ])
  expect(run.results.every(result => result.status === 'succeeded' && result.dispatch === 'sent')).toBe(true)
  expect(run.context.outcome).toBe('ready_for_submit')
  expect((await oracle(page)).fields.unrelated).toBe('2024-02-03')
  expect(await page.evaluate(() => window.calendarFixture.events.filter(event => event.kind === 'start' || event.kind === 'end').map(({ kind, value }) => ({ kind, value })))).toEqual([
    { kind: 'start', value: '2026-11-23' }, { kind: 'start', value: '2026-11-25' }, { kind: 'end', value: '2026-12-25' },
  ])
})

test('Agent closes and reopens the region; stale SDK handles after reopen and takeover dispatch nothing', async ({ page }) => {
  await mount(page, { shape: 'portal', language: 'en' })
  let oldAction: RuntimePageAction
  const run = await runAgent(page, 'Close and reopen the picker, then select Arrival 2026-11-25.', [
    async (view, current) => {
      oldAction = { type: 'click', target: current.elements.find(element => element.accessibleName === '1 / 2026-11-25')!.handle }
      return selectAction(view, 'Dismiss')
    },
    async (view, current) => {
      expect(current.interactionRegions ?? []).toEqual([])
      expect(view.elements.some(element => element.name === '1 / 2026-11-25')).toBe(false)
      return selectAction(view, 'Reopen')
    },
    async (view, current) => {
      assertRegion(view, current, await oracle(page))
      const before = await page.evaluate(() => window.calendarFixture.events.length)
      const stale = await page.evaluate(action => window.calendarRuntime.execute(action), oldAction)
      expect(stale).toMatchObject({ status: 'stale', dispatch: 'not-sent' })
      expect(await page.evaluate(() => window.calendarFixture.events.length)).toBe(before)
      return { ...decision(), kind: 'waiting_user', message: 'Pause after verifying the obsolete handle was rejected' }
    },
  ])
  expect(run.requests).toHaveLength(2)
  const current = await observe(page)
  const action: RuntimePageAction = { type: 'click', target: current.elements.find(element => element.accessibleName === '1 / 2026-11-25')!.handle }
  await page.getByLabel('Search choices').fill('manual takeover')
  const before = await page.evaluate(() => window.calendarFixture.events.length)
  const takeover = await page.evaluate(action => window.calendarRuntime.execute(action), action)
  expect(takeover).toMatchObject({ status: 'stale', dispatch: 'not-sent' })
  expect(await page.evaluate(() => window.calendarFixture.events.length)).toBe(before)
  const resumed = await runAgent(page, 'Select Arrival 2026-11-25 using the current page.', [
    async (view, current) => {
      assertRegion(view, current, await oracle(page))
      return selectAction(view, '1 / 2026-11-25')
    },
    async () => {
      expect((await oracle(page)).fields.start).toBe('2026-11-25')
      return decision()
    },
  ])
  expect(resumed.context.outcome).toBe('ready_for_submit')
})

test('native installed AntD DatePicker exposes its whole unmodified panel to Agent and applies the selected date', async ({ page }, testInfo) => {
  await mount(page, { shape: 'portal', language: 'en' })
  await page.evaluate(() => window.calendarModule.mountAntd())
  await expect(page.locator('td[title="2026-11-25"]')).toBeVisible()
  await page.getByLabel('Installed component date').focus()
  const dom = await page.locator('td[title="2026-11-25"]').evaluate(cell => {
    const table = cell.closest('table')!
    const ancestorRoles: Array<{ tag: string; role: string | null; position: string; popover: string | null }> = []
    let boundary: Element | undefined
    for (let parent: Element | null = table; parent && parent !== document.body; parent = parent.parentElement) {
      ancestorRoles.push({ tag: parent.tagName, role: parent.getAttribute('role'), position: getComputedStyle(parent).position, popover: parent.getAttribute('popover') })
      if (!boundary && ['absolute', 'fixed'].includes(getComputedStyle(parent).position)) boundary = parent
    }
    return { tableRole: table.getAttribute('role'),
      dates: [...table.querySelectorAll('td[title]')].map(element => element.getAttribute('title')!), ancestorRoles,
      targets: [...(boundary?.querySelectorAll<HTMLElement>('td[title],button:not(:disabled)') ?? [])]
        .filter(element => element.checkVisibility({ checkVisibilityCSS: true }))
        .map(element => ({
          tag: element.tagName.toLowerCase(),
          name: element.getAttribute('aria-label') || element.getAttribute('title')
            || element.textContent?.trim() || '',
        })),
    }
  })
  const initial = await observe(page)
  const path = testInfo.outputPath('antd-dom-and-observation.json')
  await writeFile(path, JSON.stringify({ dom, observation: initial }, null, 2), { flag: 'wx' })
  await testInfo.attach('antd-dom-and-observation', { path, contentType: 'application/json' })
  expect(dom.dates).toHaveLength(42)
  const run = await runAgent(page, 'Set Installed component date to 2026-11-25.', [
    async (view, current) => {
      const region = view.actionSpace?.regions?.find(entry => entry.completeness === 'complete')
      expect(region, 'Installed component must be complete in the first decision').toBeDefined()
      const sourceRegion = current.interactionRegions?.find(entry => entry.members.some(handle =>
        current.elements.find(element => element.handle.elementId === handle.elementId)?.accessibleName === '2026-11-25'))
      expect(sourceRegion, 'Unmodified installed component requires a generic observable boundary').toBeDefined()
      const observedByHandle = new Map(current.elements.map(element => [JSON.stringify(element.handle), element]))
      const members = sourceRegion!.members.map(handle => observedByHandle.get(JSON.stringify(handle))!)
      const describe = (entry: { tag: string; name: string }) => `${entry.tag}:${entry.name}`
      expect(members.filter(element => element.tagName === 'td' || element.tagName === 'button')
        .map(element => describe({ tag: element.tagName, name: element.accessibleName ?? '' })).sort())
        .toEqual(dom.targets.map(describe).sort())
      const projectedById = new Map(view.elements.map(element => [element.id, element]))
      expect(region!.memberIds.map(id => projectedById.get(id)?.name ?? ''))
        .toEqual(expect.arrayContaining(dom.targets.map(element => element.name)))
      const actualDates = current.elements.filter(element => dom.dates.includes(element.accessibleName ?? ''))
      expect(actualDates.map(element => element.accessibleName).sort()).toEqual([...dom.dates].sort())
      for (const date of dom.dates) expect(view.elements.some(element => element.name === date)).toBe(true)
      return selectAction(view, '2026-11-25')
    },
    async () => {
      await expect(page.getByLabel('Installed component date')).toHaveValue('2026-11-25')
      expect((await oracle(page)).fields.start).toBe('2026-11-25')
      return decision()
    },
  ])
  expect(run.results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
})

test('browser observation preserves shared execution identity and disabled projection switch semantics', async ({ page }) => {
  await mount(page, { shape: 'dual', language: 'en' })
  const current = await observe(page)
  const { interactionRegions: _regions, ...legacy } = current
  const identity = (value: PageObservation) => {
    const index = buildPageActionIndex(value)
    return index.targets.map(target => ({
      id: target.id, actions: target.actions, handle: target.element.handle, identity: index.objectIdentity(target.element),
    }))
  }
  expect(identity(current)).toEqual(identity(legacy))
  expect(projectAgentPageObservation(current, [], 'bounded', false)).toEqual(projectAgentPageObservation(legacy, [], 'bounded', false))
  expect(pageObservationSchema.safeParse(legacy).success).toBe(true)
  for (const variant of ['baseline', 'candidate']) {
    const run = await runAgent(page, 'Observe the entire available date region without changing any values.', [
      async (view, observation) => {
        assertRegion(view, observation, await oracle(page))
        return decision()
      },
    ], variant)
    expect(run.requests).toHaveLength(0)
  }
})
