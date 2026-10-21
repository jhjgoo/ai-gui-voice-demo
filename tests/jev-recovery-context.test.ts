import { expect, it } from 'vitest'
import { pageObservationSchema } from '../src/shared/page-protocol.js'
import { projectJevRecoveryPage } from '../src/server/jev-recovery-context.js'

const handle = (elementId: string) => ({ documentId: 'd', observationId: 'o', pageRevision: 1, elementId })
const observation = () => pageObservationSchema.parse({
  page: { runtimeId: 'r', documentId: 'd', observationId: 'o', pageRevision: 1, url: 'https://example.test', title: 'Form' },
  state: 'ready', content: 'irrelevant prose', validationErrors: [], elements: [
    { handle: handle('unrelated'), tagName: 'input', accessibleName: 'Unrelated', availableActions: ['input'] },
    { handle: handle('department'), tagName: 'div', role: 'combobox', accessibleName: 'Department', control: { id: 'c1', label: 'Department', value: '' }, availableActions: ['click'] },
    { handle: handle('market'), tagName: 'div', role: 'option', accessibleName: 'Market', optionFor: 'c1', availableActions: ['click'] },
    { handle: handle('other-market'), tagName: 'div', role: 'option', accessibleName: 'Market', optionFor: 'c2', availableActions: ['click'] },
  ],
})

it('keeps the full observation aliases when narrowing recovery to a control and its owned options', () => {
  const result = projectJevRecoveryPage(observation(), ['department'])
  expect(result.elements.map(e => [e.id, e.name])).toEqual([['e2', 'Department'], ['e3', 'Market']])
  expect('content' in result).toBe(false)
})

it('includes the owner when recovery starts from an option and keeps ambiguous siblings', () => {
  const page = observation()
  page.elements.push({ ...page.elements[2]!, handle: handle('duplicate') })
  expect(projectJevRecoveryPage(page, ['market']).elements.map(e => e.id)).toEqual(['e2', 'e3', 'e5'])
})
