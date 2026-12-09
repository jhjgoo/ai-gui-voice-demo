import { describe, expect, it } from 'vitest'
import { evaluateSemanticProgress, semanticIntentFor } from '../src/server/semantic-action-progress.js'
import type { PageObservation } from '../src/shared/protocol.js'

const obs = (value: string, expanded = false, options: string[] = [], optionRole: 'option' | 'gridcell' = 'option'): PageObservation => ({
  page: { runtimeId:'r', documentId:'d', observationId:Math.random().toString(), pageRevision:1, url:'https://example.com', title:'' }, state:'ready', content:'', validationErrors:[],
  elements: [{ handle:{documentId:'d',observationId:'o',pageRevision:1,elementId:'city'}, tagName:'input', role:'combobox', accessibleName:'城市', control:{id:'city',label:'城市',value}, state:{expanded}, availableActions:['click','input','select'] }, ...options.map((name,i)=>({handle:{documentId:'d',observationId:'o',pageRevision:1,elementId:'o'+i},tagName:'div',role:optionRole,accessibleName:name,optionFor:'city',availableActions:['click']}))] as any
})

describe('semantic action progress', () => {
  it('requires owned control value change', () => {
    const before = obs('')
    const action = { type:'select', target: before.elements[0]!.handle, value:'杭州市' } as any
    expect(evaluateSemanticProgress(semanticIntentFor(action,before), before, obs(''))).toBe('unchanged')
    expect(evaluateSemanticProgress(semanticIntentFor(action,before), before, obs('杭州市'))).toBe('changed')
  })
  it('recognizes opening and owned options', () => {
    const before = obs('', false)
    const action = {type:'click',target:before.elements[0]!.handle} as any
    expect(evaluateSemanticProgress(semanticIntentFor(action,before), before, obs('', true))).toBe('changed')
    expect(evaluateSemanticProgress(semanticIntentFor(action,before), before, obs('', false, ['杭州市']))).toBe('changed')
  })

  it('recognizes an owned date gridcell as a field value choice', () => {
    const before = obs('', false, ['11'], 'gridcell')
    const action = { type:'click', target: before.elements[1]!.handle } as any
    const after = obs('11', false, [], 'gridcell')
    after.elements[0]!.control!.id = 'city'
    expect(semanticIntentFor(action, before)).toMatchObject({ kind: 'owned-option', controlId: 'city', value: '11' })
    expect(evaluateSemanticProgress(semanticIntentFor(action, before), before, after)).toBe('changed')
  })

  it('recognizes visible page feedback after a generic click without trusting revision churn', () => {
    const before = obs('')
    before.elements[0]!.role = 'button'
    before.elements[0]!.tagName = 'button'
    before.elements[0]!.accessibleName = '确认金额'
    before.elements[0]!.control = undefined
    before.content = '确认金额\n未确认'
    const action = { type: 'click', target: before.elements[0]!.handle } as any
    const unchanged = structuredClone(before)
    unchanged.page.pageRevision += 1
    unchanged.page.observationId = 'next'
    const confirmed = structuredClone(unchanged)
    confirmed.content = '确认金额\n已确认'

    expect(evaluateSemanticProgress(semanticIntentFor(action, before), before, unchanged)).toBe('unchanged')
    expect(evaluateSemanticProgress(semanticIntentFor(action, before), before, confirmed)).toBe('changed')
  })

  it('recognizes popup content change when opening a custom combobox without aria-expanded or controlId', () => {
    const before = obs('')
    before.elements[0]!.control = undefined
    before.elements[0]!.accessibleName = '起止城市 - 出发地'
    before.content = '新建行程\n起止城市\n出发地\n目的地'
    const action = { type: 'click', target: before.elements[0]!.handle } as any
    const unchanged = structuredClone(before)
    unchanged.page.pageRevision += 1
    const opened = structuredClone(unchanged)
    opened.content = '新建行程\n起止城市\n热门城市\n杭州市\n上海市\n北京市'

    expect(evaluateSemanticProgress(semanticIntentFor(action, before), before, unchanged)).toBe('unchanged')
    expect(evaluateSemanticProgress(semanticIntentFor(action, before), before, opened)).toBe('changed')
  })
})
