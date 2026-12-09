import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { PageRuntime, type InteractiveElementSnapshot } from '../src/web/sdk-runtime/PageRuntime.js'
import type { RuntimeLogger } from '../src/web/sdk-runtime/RuntimeLogger.js'
import { executePageAdapterPlan, loadPageAdapter } from '../src/web/sdk-runtime/PageAdapter.js'
import type { PageActionResult, PageObservation } from '../src/shared/page-protocol.js'
import type { PageAdapter } from '../src/web/sdk-runtime/PageAdapter.js'

const browserState = (content = 'Readable page context') => ({
  url: 'http://127.0.0.1:5173/', title: 'Sample page', header: '', content, footer: '',
})

const controller = (elements: InteractiveElementSnapshot[], overrides: Record<string, unknown> = {}) => ({
  getBrowserState: async () => browserState(),
  getInteractiveElements: async () => elements,
  clickElement: async () => ({ success: true, message: 'clicked' }),
  inputText: async () => ({ success: true, message: 'updated' }),
  selectOption: async () => ({ success: true, message: 'selected' }),
  scroll: async () => ({ success: true, message: 'scrolled' }),
  ...overrides,
})

const adapterResult = (observation: PageObservation, overrides: Partial<PageActionResult> = {}): PageActionResult => ({
  status: 'succeeded',
  message: 'sent',
  dispatch: 'sent',
  effect: 'not-applicable',
  evidence: [{ kind: 'event-dispatched' }],
  observation,
  ...overrides,
} as PageActionResult)

it('keeps replaced DOM rules out of SameDocumentController', () => {
  const source = readFileSync('src/web/sdk-runtime/PageRuntime.ts', 'utf8')
  const controllerSource = source.split('class SameDocumentController')[1]!.split('export class PageRuntime')[0]!
  const replacedRules = [
    'snapshot', 'activeSurface', 'modalSurface', 'isInteractive', 'collectElements',
    'hasInteractionEvidence', 'availableActionsFor', 'canClick', 'isPlainResultItem',
    'hasRepeatedTextSiblings', 'canFocus', 'isNativeInteractive', 'isNativeClickable',
    'matches', 'scrollStateFor', 'scrollContainerFor', 'parentIndexFor', 'relationFor',
    'idRefs', 'rootFor', 'composedParent', 'composedContains', 'inRuntimeRoot',
    'focusedElement', 'isReadOnly', 'stateFor', 'hasAttribute', 'buttonIsSubmit',
    'semanticFingerprint', 'markerValue',
    'redactedFingerprint', 'dispatchBeforeInput', 'dispatchInputEvents',
    'dispatchClickSequence', 'hitTarget', 'setNativeValue', 'setNativeSelectedIndex',
    'settle', 'elementId',
  ]

  for (const rule of replacedRules) expect(controllerSource).not.toMatch(new RegExp(`private\\s+(?:async\\s+)?${rule}\\s*\\(`))
})

it('builds generic opaque elements exclusively from controller snapshots', async () => {
  const runtime = new PageRuntime(controller([
    { index: 12, tagName: 'select', accessibleName: 'Region', value: 'north', choices: [{ text: 'North', value: 'north', disabled: false }] },
  ], { getBrowserState: async () => browserState('[99]<button>ignored serialized control</button>') }))

  const observation = await runtime.observe()

  expect(observation.elements).toEqual([
    expect.objectContaining({ role: 'select', accessibleName: 'Region', value: 'north', choices: [{ text: 'North', value: 'north', disabled: false }] }),
  ])
  expect(observation.elements[0]!.handle.elementId).toBe('handle-1')
  expect(JSON.stringify(observation)).not.toContain('"index":12')
  expect(observation.content).toContain('ignored serialized control')
  expect(observation.elements).not.toContainEqual(expect.objectContaining({ accessibleName: 'ignored serialized control' }))
})

it('preserves controller interaction regions without changing executable elements', async () => {
  const day = { index: 1, tagName: 'td', role: 'gridcell', accessibleName: '1', availableActions: ['click' as const] }
  const navigation = { index: 2, tagName: 'button', accessibleName: 'Next month', availableActions: ['click' as const] }
  const runtime = new PageRuntime(controller([
    { ...day, interactionRegion: { memberIndexes: [1, 2], context: [{ role: 'heading', name: 'Month' }], evidence: { boundary: 'popover', focusWithin: true } } },
    { ...navigation, interactionRegion: { memberIndexes: [1, 2], context: [{ role: 'heading', name: 'Month' }], evidence: { boundary: 'popover', focusWithin: true } } },
  ]))

  const observation = await runtime.observe()

  expect(observation.interactionRegions).toEqual([{
    id: 'r1',
    members: [observation.elements[0]!.handle, observation.elements[1]!.handle],
    context: [{ role: 'heading', name: 'Month' }],
    evidence: { boundary: 'popover', focusWithin: true },
  }])
  expect(observation.elements).toHaveLength(2)
})

it('preserves native input types for action-value compatibility', async () => {
  const observation = await new PageRuntime(controller([
    { index: 1, tagName: 'input', type: 'number', accessibleName: '金额', value: '' },
  ])).observe()

  expect(observation.elements[0]).toMatchObject({ tagName: 'input', inputType: 'number', accessibleName: '金额' })
})

it('rebuilds region roots, owners and deduplicated members using only fresh handles', async () => {
  const runtime = new PageRuntime(controller([
    { index: 4, tagName: 'button', availableActions: ['click'] },
    {
      index: 8, tagName: 'div', role: 'grid', availableActions: ['pressKey'],
      interactionRegion: {
        rootIndex: 8, ownerIndex: 4, role: 'grid', name: 'Options',
        memberIndexes: [8, 9, 9], context: [],
        evidence: { boundary: 'semantic', expandedOwnerIndex: 4 },
      },
    },
    { index: 9, tagName: 'button', availableActions: ['click'] },
  ]))
  const first = await runtime.observe()
  const next = await runtime.observe()
  expect(next.interactionRegions).toEqual([{
    id: 'r1', role: 'grid', name: 'Options',
    root: next.elements[1]!.handle, owner: next.elements[0]!.handle,
    members: [next.elements[1]!.handle, next.elements[2]!.handle],
    context: [], evidence: { boundary: 'semantic', expandedOwner: next.elements[0]!.handle },
  }])
  expect(next.interactionRegions![0]!.members).not.toEqual(first.interactionRegions![0]!.members)
  expect(next.elements.map(element => element.handle.elementId)).toEqual(['handle-4', 'handle-5', 'handle-6'])
})

it('does not turn incomplete controller region references into a smaller complete region', async () => {
  const current = await new PageRuntime(controller([{
    index: 1, tagName: 'button', availableActions: ['click'],
    interactionRegion: { memberIndexes: [1, 99], context: [], evidence: { boundary: 'semantic' } },
  }])).observe()
  expect(current.elements).toHaveLength(1)
  expect(current.interactionRegions).toBeUndefined()
})

it('re-observes after initial content arrives instead of returning an empty page immediately', async () => {
  const delayedElements: InteractiveElementSnapshot[] = []
  const runtime = new PageRuntime(controller([], {
    getInteractiveElements: async () => delayedElements,
    waitForInitialContent: async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      delayedElements.push({ index: 1, tagName: 'input', accessibleName: '出差事由' })
      return true
    },
  }))

  const observation = await runtime.observe()

  expect(observation.state).toBe('ready')
  expect(observation.elements).toEqual([
    expect.objectContaining({ accessibleName: '出差事由' }),
  ])
})

it('marks an still-empty initial page as loading after the bounded wait', async () => {
  const runtime = new PageRuntime(controller([], {
    waitForInitialContent: async () => false,
  }))

  await expect(runtime.observe()).resolves.toMatchObject({
    state: 'loading',
    elements: [],
  })
})

it('reports the browser-local date and time zone with each observation', async () => {
  const observation = await new PageRuntime(controller([])).observe()

  expect(observation.page.temporalContext).toEqual({
    localDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    weekday: expect.stringMatching(/^星期[一二三四五六日天]$/),
  })
})

it('preserves standard state from the controller snapshot', async () => {
  const observation = await new PageRuntime(controller([
    { index: 2, tagName: 'input', role: 'checkbox', accessibleName: 'Receive updates', state: { checked: true, required: true } },
    { index: 3, tagName: 'button', accessibleName: 'More', state: { expanded: false } },
  ])).observe()

  expect(observation.elements).toEqual(expect.arrayContaining([
    expect.objectContaining({ accessibleName: 'Receive updates', state: { checked: true, required: true } }),
    expect.objectContaining({ accessibleName: 'More', state: { expanded: false } }),
  ]))
})

it('labels legacy controller actions as low-confidence compatibility evidence', async () => {
  const observation = await new PageRuntime(controller([{
    index: 1, tagName: 'button', accessibleName: 'Legacy action', availableActions: ['click', 'focus'],
  }])).observe()

  expect(observation.elements[0]!.affordances).toEqual([
    { action: 'click', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
    { action: 'focus', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
  ])
})

it('does not infer authorization from a submit type', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'button', accessibleName: 'Submit', type: 'submit' }], { clickElement }))
  const observation = await runtime.observe()

  await expect(runtime.execute({ type: 'click', target: observation.elements[0]!.handle })).resolves.toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(clickElement).toHaveBeenCalledOnce()
})

it('offers one-shot authorization for an explicitly marked control and consumes it once', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'button', accessibleName: 'Submit', type: 'submit', requiresUserAuthorization: true }], { clickElement }))
  const observation = await runtime.observe()
  const action = { type: 'click' as const, target: observation.elements[0]!.handle }

  const authorization = await runtime.execute(action)
  expect(authorization).toMatchObject({
    status: 'authorization_required',
    authorization: {
      target: { elementId: action.target.elementId, accessibleName: 'Submit' },
      actionType: 'click',
      pageRevision: observation.page.pageRevision,
    },
  })
  const authorizationId = (authorization as any).authorization.authorizationId as string

  await expect(runtime.executeAuthorized(action, authorizationId)).resolves.toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(clickElement).toHaveBeenCalledOnce()
  await expect(runtime.executeAuthorized(action, authorizationId)).resolves.toMatchObject({ status: 'stale' })
})

it('prepares a one-shot authorization for any valid action without dispatching it', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'button', accessibleName: 'Continue', availableActions: ['click'] }], { clickElement }))
  const observation = await runtime.observe()
  const action = { type: 'click' as const, target: observation.elements[0]!.handle }

  const prepared = await runtime.prepareAuthorization(action)
  expect(clickElement).not.toHaveBeenCalled()
  expect(prepared).toMatchObject({ status: 'authorization_required', authorization: { actionType: 'click' } })
  if (prepared.status !== 'authorization_required') throw Error('expected authorization')
  await expect(runtime.executeAuthorized(action, prepared.authorization.authorizationId)).resolves.toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  await runtime.executeAuthorized(action, prepared.authorization.authorizationId)
  expect(clickElement).toHaveBeenCalledTimes(1)
})

it('requires authorization when Enter targets an explicitly marked control', async () => {
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'button', accessibleName: 'Submit', type: 'submit', availableActions: ['click', 'pressKey'], requiresUserAuthorization: true }]))
  const observation = await runtime.observe()
  await expect(runtime.execute({ type: 'pressKey', target: observation.elements[0]!.handle, key: 'Enter' }))
    .resolves.toMatchObject({ status: 'authorization_required', authorization: { actionType: 'pressKey' } })
})

it('honors an adapter-provided authorization marker without matching business labels', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'button', accessibleName: 'Approve request', availableActions: ['click'], requiresUserAuthorization: true }], { clickElement }))
  const observation = await runtime.observe()

  await expect(runtime.execute({ type: 'click', target: observation.elements[0]!.handle }))
    .resolves.toMatchObject({ status: 'authorization_required', authorization: { target: { accessibleName: 'Approve request' } } })
  expect(clickElement).not.toHaveBeenCalled()
})

it('blocks a neutral-label file input without invoking the PageController', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'input', accessibleName: 'Attachment', type: 'file' }], { clickElement }))
  const observation = await runtime.observe()

  await expect(runtime.execute({ type: 'click', target: observation.elements[0]!.handle })).resolves.toMatchObject({ status: 'blocked' })
  expect(clickElement).not.toHaveBeenCalled()
})

it('returns stale with a fresh observation for an old handle', async () => {
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'input', accessibleName: 'Title' }]))
  const first = await runtime.observe()
  await runtime.observe()

  await expect(runtime.execute({ type: 'click', target: first.elements[0]!.handle })).resolves.toMatchObject({ status: 'stale', observation: { page: { pageRevision: 3 } } })
})

it('invalidates every observed handle immediately when the user takes over', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  const runtime = new PageRuntime(controller([{ index: 7, tagName: 'input', accessibleName: 'Title' }], { clickElement }))
  const observation = await runtime.observe()

  const takeover = runtime.invalidateForUserTakeover()

  expect(takeover).toMatchObject({ pageRevision: observation.page.pageRevision + 1, target: { elementId: expect.any(String) } })
  await expect(runtime.execute({ type: 'click', target: observation.elements[0]!.handle })).resolves.toMatchObject({ status: 'stale' })
  expect(clickElement).not.toHaveBeenCalled()
})

it('retains the observed accessible name for a user-edited current host field', async () => {
  const hostField = {} as EventTarget
  const runtime = new PageRuntime(controller([{ index: 7, tagName: 'input', accessibleName: 'Title' }], {
    getElementIndex: (target: EventTarget | null) => target === hostField ? 7 : undefined,
  }))
  const observation = await runtime.observe()

  expect(runtime.invalidateForUserTakeover(hostField).target).toEqual({ elementId: observation.elements[0]!.handle.elementId, name: 'Title' })
})

it('highlights only a current opaque handle', async () => {
  const highlightElement = vi.fn(async () => ({ success: true, message: 'Field highlighted' }))
  const runtime = new PageRuntime(controller([{ index: 4, tagName: 'select', accessibleName: 'Region' }], { highlightElement }))
  const first = await runtime.observe()

  await expect(runtime.highlight(first.elements[0]!.handle)).resolves.toMatchObject({ status: 'succeeded' })
  expect(highlightElement).toHaveBeenCalledWith(4)
  await runtime.observe()
  await expect(runtime.highlight(first.elements[0]!.handle)).resolves.toMatchObject({ status: 'stale' })
})

it('returns target geometry and scrolls only when requested', async () => {
  const scrollElementIntoView = vi.fn(async () => true)
  const targetRect = { top: 40, left: 240, width: 160, height: 32 }
  const runtime = new PageRuntime(controller(
    [{ index: 4, tagName: 'input', accessibleName: '项目', availableActions: ['input'] }],
    {
      scrollElementIntoView,
      getElementRect: async () => targetRect,
    },
  ))
  const observation = await runtime.observe()

  await expect(runtime.getTargetRect(observation.elements[0]!.handle, { scrollIntoView: false }))
    .resolves.toEqual({ status: 'succeeded', message: 'Target geometry resolved', rect: targetRect })
  await expect(runtime.getTargetRect(observation.elements[0]!.handle))
    .resolves.toMatchObject({ status: 'succeeded' })
  expect(scrollElementIntoView).toHaveBeenCalledTimes(1)
})

it('reports stale geometry for an old question target without invoking the controller', async () => {
  const getElementRect = vi.fn(async () => ({ top: 0, left: 0, width: 10, height: 10 }))
  const runtime = new PageRuntime(controller(
    [{ index: 4, tagName: 'input', accessibleName: '项目', availableActions: ['input'] }],
    { getElementRect },
  ))
  const first = await runtime.observe()
  await runtime.observe()

  await expect(runtime.getTargetRect(first.elements[0]!.handle)).resolves.toMatchObject({ status: 'stale' })
  expect(getElementRect).not.toHaveBeenCalled()
})

it('returns a rejected fresh observation when a select option is unavailable', async () => {
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'select', accessibleName: 'Region' }], {
    selectOption: async () => ({ success: false, message: 'Option is not available', failure: { code: 'OPTION_NOT_AVAILABLE' as const } }),
  }))
  const observation = await runtime.observe()

  await expect(runtime.execute({ type: 'select', target: observation.elements[0]!.handle, value: 'Unknown' }))
    .resolves.toMatchObject({ status: 'rejected', failure: { code: 'OPTION_NOT_AVAILABLE' }, observation: { page: { pageRevision: 2 } } })
})

it('logs generic observation and rejected-action evidence when debugging', async () => {
  const logger: RuntimeLogger = { debugEnabled: () => true, debug: vi.fn(), error: vi.fn() }
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'select', accessibleName: 'Region' }], {
    getElementDebugInfo: async () => ({ tagName: 'select', outerHTML: '<select><option>North</option></select>' }),
    selectOption: async () => ({ success: false, message: 'Option is not available', failure: { code: 'OPTION_NOT_AVAILABLE' as const } }),
  }), (fn) => fn(), logger)

  const observation = await runtime.observe()
  const result = await runtime.execute({ type: 'select', target: observation.elements[0]!.handle, value: 'Unknown' })

  expect(logger.debug).toHaveBeenCalledWith('page.observe', {})
  expect(logger.error).toHaveBeenCalledWith('page.execute.rejected', expect.objectContaining({
    action: { type: 'select', target: observation.elements[0]!.handle },
    evidence: { tagName: 'select' },
    result: expect.objectContaining({ status: 'rejected', failure: { code: 'OPTION_NOT_AVAILABLE' } }),
  }))
})

it('adds phase timing to a completed action only when Runtime debug is enabled', async () => {
  const logger: RuntimeLogger = { debugEnabled: () => true, debug: vi.fn(), error: vi.fn() }
  const runtime = new PageRuntime(controller([{
    index: 1, tagName: 'button', accessibleName: 'Open picker', availableActions: ['click'],
  }]), (fn) => fn(), logger)
  const observation = await runtime.observe()

  await expect(runtime.execute({ type: 'click', target: observation.elements[0]!.handle }))
    .resolves.toMatchObject({ status: 'succeeded' })

  expect(logger.debug).toHaveBeenCalledWith('page.execute.succeeded', expect.objectContaining({
    timing: {
      dispatchMs: expect.any(Number),
      settleMs: expect.any(Number),
      observeMs: expect.any(Number),
      effectCheckMs: expect.any(Number),
      totalMs: expect.any(Number),
    },
  }))
})

it('returns a rejected result for an action type mismatch', async () => {
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'button', accessibleName: 'Open' }], {
    inputText: async () => ({ success: false, message: 'Element does not accept text', failure: { code: 'ELEMENT_TYPE_MISMATCH' as const } }),
  }))
  const observation = await runtime.observe()

  await expect(runtime.execute({ type: 'input', target: observation.elements[0]!.handle, value: 'x' }))
    .resolves.toMatchObject({ status: 'rejected', failure: { code: 'ELEMENT_TYPE_MISMATCH' } })
})

it('rejects an action not declared by the current DOM evidence', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  const runtime = new PageRuntime(controller([{
    index: 1, tagName: 'div', role: 'listbox', accessibleName: 'Choices', availableActions: ['scroll'],
  }], { clickElement }))
  const observation = await runtime.observe()

  await expect(runtime.execute({ type: 'click', target: observation.elements[0]!.handle }))
    .resolves.toMatchObject({ status: 'rejected', failure: { code: 'ELEMENT_NOT_INTERACTABLE' } })
  expect(clickElement).not.toHaveBeenCalled()
})

it('keeps a completed action successful when its generic expected effect is not observed', async () => {
  const runtime = new PageRuntime(controller([{
    index: 1, tagName: 'input', accessibleName: 'Title', value: 'before', availableActions: ['input', 'focus'],
  }]))
  const observation = await runtime.observe()
  const target = observation.elements[0]!.handle

  await expect(runtime.execute({
    type: 'input', target, value: 'after',
    expectedEffect: { kind: 'value', target, equals: 'after' },
  })).resolves.toMatchObject({ status: 'succeeded', effect: 'not-observed' })
})

it('routes declared pressKey affordances and returns explicit dispatch facts', async () => {
  const pressKeyElement = vi.fn(async () => ({ success: true, message: 'key sent' }))
  const runtime = new PageRuntime(controller([{
    index: 1,
    tagName: 'div',
    role: 'treeitem',
    accessibleName: 'Expandable node',
    affordances: [{ action: 'pressKey', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
  }], { pressKeyElement }))
  const target = (await runtime.observe()).elements[0]!.handle

  await expect(runtime.execute({ type: 'pressKey', target, key: 'ArrowRight' })).resolves.toMatchObject({
    status: 'succeeded',
    dispatch: 'sent',
    effect: 'not-applicable',
    evidence: expect.arrayContaining([{ kind: 'event-dispatched' }]),
  })
  expect(pressKeyElement).toHaveBeenCalledWith(1, 'ArrowRight')
})

it('marks preflight rejection as not sent with a fresh observation', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  const runtime = new PageRuntime(controller([{
    index: 1,
    tagName: 'div',
    role: 'listbox',
    accessibleName: 'Choices',
    affordances: [{ action: 'pressKey', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
  }], { clickElement }))
  const target = (await runtime.observe()).elements[0]!.handle

  await expect(runtime.execute({ type: 'click', target })).resolves.toMatchObject({
    status: 'rejected',
    dispatch: 'not-sent',
    effect: 'not-applicable',
    evidence: expect.arrayContaining([{ kind: 'preflight-rejected' }]),
    observation: { page: { pageRevision: 2 } },
  })
  expect(clickElement).not.toHaveBeenCalled()
})

it('marks an observed generic expected effect as satisfied', async () => {
  let reads = 0
  const runtime = new PageRuntime(controller([], {
    getInteractiveElements: async () => [{
      index: 1, tagName: 'input', accessibleName: 'Title', value: reads++ === 0 ? 'before' : 'after', availableActions: ['input', 'focus'],
    }],
  }))
  const observation = await runtime.observe()
  const target = observation.elements[0]!.handle

  await expect(runtime.execute({
    type: 'input', target, value: 'after',
    expectedEffect: { kind: 'value', target, equals: 'after' },
  })).resolves.toMatchObject({ status: 'succeeded', effect: 'satisfied' })
})

it('does not dispatch an input when the current page value already satisfies it', async () => {
  const inputText = vi.fn(async () => ({ success: true, message: 'updated' }))
  const runtime = new PageRuntime(controller([{
    index: 1, tagName: 'input', accessibleName: 'Title', value: 'already there', availableActions: ['input', 'focus'],
  }], { inputText }))
  const target = (await runtime.observe()).elements[0]!.handle

  await expect(runtime.execute({ type: 'input', target, value: 'already there' })).resolves.toMatchObject({
    status: 'succeeded', dispatch: 'not-sent', effect: 'satisfied', evidence: [{ kind: 'already-satisfied' }],
  })
  expect(inputText).not.toHaveBeenCalled()
})

it('matches expected effects by stable logical identity after controller indices reorder', async () => {
  let reads = 0
  const runtime = new PageRuntime(controller([], {
    getInteractiveElements: async () => reads++ === 0
      ? [
        { index: 1, tagName: 'input', accessibleName: 'Title', value: 'before', availableActions: ['input', 'focus'] },
        { index: 2, tagName: 'input', accessibleName: 'Other', value: 'before', availableActions: ['input', 'focus'] },
      ]
      : [
        { index: 1, tagName: 'input', accessibleName: 'Other', value: 'before', availableActions: ['input', 'focus'] },
        { index: 2, tagName: 'input', accessibleName: 'Title', value: 'after', availableActions: ['input', 'focus'] },
      ],
  }))
  const first = await runtime.observe()
  const target = first.elements.find((element) => element.accessibleName === 'Title')!.handle

  await expect(runtime.execute({
    type: 'input', target, value: 'after',
    expectedEffect: { kind: 'value', target, equals: 'after' },
  })).resolves.toMatchObject({ status: 'succeeded', effect: 'satisfied' })
})

it('reports an unobserved scroll effect without rejecting the completed scroll', async () => {
  let reads = 0
  const runtime = new PageRuntime(controller([], {
    getInteractiveElements: async () => {
      const moved = reads++ > 0
      return [
        { index: 1, tagName: 'div', accessibleName: 'Moved panel', availableActions: ['scroll'], scroll: { x: false, y: true, atStart: !moved, atEnd: false } },
        { index: 2, tagName: 'div', accessibleName: 'Unchanged panel', availableActions: ['scroll'], scroll: { x: false, y: true, atStart: true, atEnd: false } },
      ]
    },
  }))
  const observation = await runtime.observe()
  const moved = observation.elements[0]!.handle
  const unchanged = observation.elements[1]!.handle

  await expect(runtime.execute({
    type: 'scroll', target: moved, direction: 'down', amount: 40,
    expectedEffect: { kind: 'scroll', target: unchanged, moved: 'y' },
  })).resolves.toMatchObject({ status: 'succeeded', effect: 'not-observed' })
})

it('preserves sent dispatch when input readback does not match', async () => {
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'input', accessibleName: 'Title' }], {
    inputText: async () => ({
      success: false,
      message: 'Value dispatch completed but readback did not match',
      dispatch: 'sent' as const,
      effect: 'not-observed' as const,
      evidence: [{ kind: 'event-dispatched' as const }, { kind: 'effect-not-observed' as const }],
    }),
  }))
  const observation = await runtime.observe()

  await expect(runtime.execute({ type: 'input', target: observation.elements[0]!.handle, value: 'x' }))
    .resolves.toMatchObject({
      status: 'succeeded',
      dispatch: 'sent',
      effect: 'not-observed',
      evidence: expect.arrayContaining([{ kind: 'event-dispatched' }, { kind: 'effect-not-observed' }]),
    })
})

it('returns unsupported with a fresh observation when a legacy controller throws before reporting dispatch', async () => {
  const runtime = new PageRuntime(controller([{ index: 1, tagName: 'input', accessibleName: 'Title' }], {
    inputText: async () => { throw new Error('write interrupted') },
  }))
  const observation = await runtime.observe()

  await expect(runtime.execute({ type: 'input', target: observation.elements[0]!.handle, value: 'x' }))
    .resolves.toMatchObject({
      status: 'unsupported',
      dispatch: 'not-sent',
      effect: 'not-applicable',
      failure: { code: 'DOCUMENT_UNAVAILABLE' },
      observation: { page: { pageRevision: 2 } },
    })
})

it('completes post-action settlement cleanup when dispatch throws', async () => {
  const settle = vi.fn(async () => {})
  const runtime = new PageRuntime(controller([{
    index: 1, tagName: 'button', accessibleName: 'Throwing action', availableActions: ['click'],
  }], {
    beginPostActionSettle: () => settle,
    clickElement: async () => { throw new Error('dispatch interrupted') },
  }))
  const target = (await runtime.observe()).elements[0]!.handle

  await expect(runtime.execute({ type: 'click', target })).resolves.toMatchObject({ status: 'unsupported' })
  expect(settle).toHaveBeenCalledOnce()
})

it('does not let settlement failure hide a completed dispatch', async () => {
  const runtime = new PageRuntime(controller([{
    index: 1, tagName: 'button', accessibleName: 'Settled action', availableActions: ['click'],
  }], {
    beginPostActionSettle: () => async () => { throw new Error('settlement unavailable') },
  }))
  const target = (await runtime.observe()).elements[0]!.handle

  await expect(runtime.execute({ type: 'click', target })).resolves.toMatchObject({
    status: 'succeeded', dispatch: 'sent',
  })
})

it('replans every adapter primitive from the fresh Core observation', async () => {
  const first = await new PageRuntime(controller([{
    index: 1, tagName: 'button', accessibleName: 'First', availableActions: ['click'],
  }])).observe()
  const second = { ...first, page: { ...first.page, observationId: 'observation-2', pageRevision: 2 } }
  second.elements = first.elements.map((element) => ({
    ...element,
    handle: { ...element.handle, observationId: 'observation-2', pageRevision: 2, elementId: 'second-handle' },
    accessibleName: 'Second',
  }))
  const execute = vi.fn(async (action) => action.target?.observationId === first.page.observationId
    ? adapterResult(second)
    : adapterResult({ ...second, page: { ...second.page, observationId: 'observation-3', pageRevision: 3 } }))

  const result = await executePageAdapterPlan({ observe: async () => first, execute }, [
    (observation) => ({ type: 'click', target: observation.elements[0]!.handle }),
    (observation) => ({ type: 'click', target: observation.elements[0]!.handle }),
  ])

  expect(result.handled).toBe(true)
  expect(execute).toHaveBeenNthCalledWith(1, expect.objectContaining({ target: expect.objectContaining({ observationId: 'observation-1' }) }))
  expect(execute).toHaveBeenNthCalledWith(2, expect.objectContaining({ target: expect.objectContaining({ observationId: 'observation-2' }) }))
})

it('never invokes generic fallback after an adapter primitive was dispatched', async () => {
  const observation = await new PageRuntime(controller([{
    index: 1, tagName: 'button', accessibleName: 'Action', availableActions: ['click'],
  }])).observe()
  const rejected: PageActionResult = {
    status: 'rejected', message: 'no longer available', failure: { code: 'ELEMENT_NOT_INTERACTABLE' },
    dispatch: 'not-sent', effect: 'not-applicable', evidence: [{ kind: 'preflight-rejected' }], observation,
  }
  const execute = vi.fn()
    .mockResolvedValueOnce(adapterResult(observation))
    .mockResolvedValueOnce(rejected)
  const fallback = vi.fn(async () => adapterResult(observation))

  const result = await executePageAdapterPlan({ observe: async () => observation, execute }, [
    (current) => ({ type: 'click', target: current.elements[0]!.handle }),
    (current) => ({ type: 'click', target: current.elements[0]!.handle }),
  ], fallback)

  expect(result).toMatchObject({ handled: true, result: { status: 'rejected' } })
  expect(fallback).not.toHaveBeenCalled()
})

it('never replays generic fallback after an adapter result has uncertain dispatch', async () => {
  const observation = await new PageRuntime(controller([{
    index: 1, tagName: 'button', accessibleName: 'Action', availableActions: ['click'],
  }])).observe()
  const execute = vi.fn(async () => ({
    status: 'uncertain' as const,
    message: 'Dispatch state is unknown',
    observation: null,
  }))
  const fallback = vi.fn(async () => adapterResult(observation))

  const result = await executePageAdapterPlan({ observe: async () => observation, execute }, [
    (current) => ({ type: 'click', target: current.elements[0]!.handle }),
  ], fallback)

  expect(result).toMatchObject({ handled: true, result: { status: 'uncertain' } })
  expect(fallback).not.toHaveBeenCalled()
})

it('executes a production adapter plan with fresh observations between Core primitives', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  const plan = vi.fn<NonNullable<PageAdapter['plan']>>(() => [
    (current) => ({ type: 'click', target: current.elements[0]!.handle }),
    (current) => ({ type: 'click', target: current.elements[0]!.handle }),
  ])
  const runtime = new PageRuntime(controller([{
    index: 1, tagName: 'button', accessibleName: 'Logical action', availableActions: ['click'],
  }], { clickElement }), undefined, undefined, { plan })
  const first = await runtime.observe()

  const result = await runtime.execute({ type: 'click', target: first.elements[0]!.handle })

  expect(plan).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'click', target: first.elements[0]!.handle }),
    first,
  )
  expect(clickElement).toHaveBeenCalledTimes(2)
  expect(result).toMatchObject({ status: 'succeeded', observation: { page: { pageRevision: 3 } } })
})

it('does not replay the generic action after a production adapter primitive dispatches', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'generic clicked' }))
  const focusElement = vi.fn(async () => ({ success: true, message: 'adapter focused' }))
  const adapter: PageAdapter = {
    plan: () => [
      (current) => ({ type: 'focus', target: current.elements[0]!.handle }),
      () => undefined,
    ],
  }
  const runtime = new PageRuntime(controller([{
    index: 1, tagName: 'button', accessibleName: 'Logical action', availableActions: ['click', 'focus'],
  }], { clickElement, focusElement }), undefined, undefined, adapter)
  const first = await runtime.observe()

  await expect(runtime.execute({ type: 'click', target: first.elements[0]!.handle }))
    .resolves.toMatchObject({ status: 'succeeded', dispatch: 'sent' })

  expect(focusElement).toHaveBeenCalledOnce()
  expect(clickElement).not.toHaveBeenCalled()
})

it('uses the shared adapter plan for batch actions and stops at the failed zero-based index', async () => {
  const adapterClicks = vi.fn(async (index: number) => index === 2
    ? { success: false, message: 'second failed', failure: { code: 'ELEMENT_NOT_INTERACTABLE' as const } }
    : { success: true, message: 'clicked' })
  const runtime = new PageRuntime(controller([
    { index: 1, tagName: 'button', accessibleName: 'First', availableActions: ['click'] },
    { index: 2, tagName: 'button', accessibleName: 'Second', availableActions: ['click'] },
  ], { clickElement: adapterClicks }), undefined, undefined, {
    plan: (action) => [() => action],
  })
  const second = await runtime.observe()

  const result = await runtime.executeBatch([
    { type: 'click', target: second.elements[0]!.handle },
    { type: 'click', target: second.elements[1]!.handle },
  ])

  expect(result).toMatchObject({ status: 'partial', stoppedAt: 1 })
  expect(result.results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(result.results[1]).toMatchObject({ status: 'stale', dispatch: 'not-sent' })
})

it('keeps a final observation failure from claiming a completed batch succeeded', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  const runtime = new PageRuntime(controller([
    { index: 1, tagName: 'button', accessibleName: 'First', availableActions: ['click'] },
    { index: 2, tagName: 'button', accessibleName: 'Second', availableActions: ['click'] },
  ], { clickElement }))
  const observation = await runtime.observe()
  const originalObserve = runtime.observe.bind(runtime)
  vi.spyOn(runtime, 'observe').mockImplementation(async () => {
    if (!clickElement.mock.calls.length) return originalObserve()
    throw new Error('final readback failed')
  })

  const result = await runtime.executeBatch([
    { type: 'click', target: observation.elements[0]!.handle },
    { type: 'click', target: observation.elements[1]!.handle },
  ])

  expect(result).toMatchObject({ status: 'partial', observation: null, stoppedAt: 1 })
  expect(result.results).toHaveLength(2)
  expect(result.results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(result.results[1]).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
})

it('stops a batch at the next unattempted action after a succeeded not-sent result', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  const runtime = new PageRuntime(controller([
    { index: 1, tagName: 'button', accessibleName: 'First', availableActions: ['click'] },
    { index: 2, tagName: 'button', accessibleName: 'Second', availableActions: ['click'] },
    { index: 3, tagName: 'button', accessibleName: 'Third', availableActions: ['click'] },
  ]))
  const observation = await runtime.observe()
  const originalExecute = runtime.execute.bind(runtime)
  runtime.execute = vi.fn(async (action) => action.target === observation.elements[1]!.handle
    ? {
      status: 'succeeded' as const, message: 'already satisfied', dispatch: 'not-sent' as const,
      effect: 'satisfied' as const, evidence: [], observation,
    }
    : originalExecute(action as never))

  const result = await runtime.executeBatch([
    { type: 'click', target: observation.elements[0]!.handle },
    { type: 'click', target: observation.elements[1]!.handle },
    { type: 'click', target: observation.elements[2]!.handle },
  ])

  expect(result).toMatchObject({ status: 'partial', stoppedAt: 2 })
  expect(result.results).toHaveLength(2)
  expect(result.results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(result.results[1]).toMatchObject({ status: 'succeeded', dispatch: 'not-sent' })
  expect(runtime.execute).toHaveBeenCalledTimes(2)
})

it('falls back generically only when adapter planning fails before dispatch', async () => {
  const clickElement = vi.fn(async () => ({ success: true, message: 'generic clicked' }))
  let calls = 0
  const runtime = new PageRuntime(controller([
    { index: 1, tagName: 'button', accessibleName: 'Logical', availableActions: ['click'] },
  ], { clickElement }), undefined, undefined, {
    plan: () => {
      calls += 1
      throw new Error('plan failed')
    },
  })
  const observation = await runtime.observe()

  await expect(runtime.execute({ type: 'click', target: observation.elements[0]!.handle }))
    .resolves.toMatchObject({ status: 'succeeded', dispatch: 'sent' })
  expect(calls).toBe(1)
  expect(clickElement).toHaveBeenCalledOnce()
})

it('isolates adapter loading failure to the current document', async () => {
  const firstDocument = {} as Document
  const secondDocument = {} as Document
  const adapter = { supplement: () => ({ accessibleName: 'Adapted' }) }
  const load = vi.fn()
    .mockRejectedValueOnce(new Error('adapter unavailable'))
    .mockResolvedValueOnce(adapter)

  await expect(loadPageAdapter(firstDocument, load)).resolves.toBeUndefined()
  await expect(loadPageAdapter(firstDocument, load)).resolves.toBeUndefined()
  await expect(loadPageAdapter(secondDocument, load)).resolves.toBe(adapter)
  expect(load).toHaveBeenCalledTimes(2)
})

it('rejects adapters declaring an incompatible manifest apiVersion and logs unavailable status', async () => {
  const doc = {} as Document
  const debug = vi.fn()
  const logger: RuntimeLogger = { debug, error: vi.fn() }
  const incompatible = {
    manifest: { id: 'maycur-web', version: '2.0.0', apiVersion: 2 },
    observePage: () => ({ matched: true }),
  } as unknown as PageAdapter

  await expect(loadPageAdapter(doc, async () => incompatible, logger)).resolves.toBeUndefined()
  expect(debug).toHaveBeenCalledWith('adapter.status', { status: 'unavailable', reason: 'incompatible_api_version' })
})

it('merges adapter pageSupplement loading state and deduplicated validation errors, and skips plan when unmatched', async () => {
  const plan = vi.fn(() => [])
  const adapter: PageAdapter = {
    manifest: { id: 'maycur-web', version: '0.1.0', apiVersion: 1 },
    plan,
  }
  const clickElement = vi.fn(async () => ({ success: true, message: 'clicked' }))
  let supplement: { matched: boolean; state?: 'loading' | 'blocked'; validationErrors?: Array<{ message: string }> } = {
    matched: true,
    state: 'loading',
    validationErrors: [{ message: '请选择部门' }, { message: '请选择部门' }, { message: '请填写金额' }],
  }
  const runtime = new PageRuntime(controller([
    { index: 0, tagName: 'button', role: 'button', accessibleName: '提交' },
  ], {
    clickElement,
    getPageSupplement: () => supplement,
  }), undefined, undefined, adapter)

  const loadingObs = await runtime.observe()
  expect(loadingObs.state).toBe('loading')
  expect(loadingObs.validationErrors).toEqual([{ message: '请选择部门' }, { message: '请填写金额' }])

  supplement = { matched: false }
  const unmatchedObs = await runtime.observe()
  expect(unmatchedObs.state).toBe('ready')
  expect(unmatchedObs.validationErrors).toEqual([])
  await runtime.execute({ type: 'click', target: unmatchedObs.elements[0]!.handle })
  expect(plan).not.toHaveBeenCalled()
  expect(clickElement).toHaveBeenCalledOnce()
})
