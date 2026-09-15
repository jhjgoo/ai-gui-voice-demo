import type { PageObservation } from '../../src/shared/protocol.js'

const element = (
  observationId: string,
  pageRevision: number,
  elementId: string,
  accessibleName: string,
  availableActions: Array<'click' | 'input'>,
  value?: string,
): PageObservation['elements'][number] => ({
  handle: { documentId: 'document-redacted', observationId, pageRevision, elementId },
  tagName: availableActions.includes('input') ? 'input' : 'button',
  accessibleName,
  ...(value === undefined ? {} : { value }),
  affordances: availableActions.map((action) => ({
    action,
    source: 'native',
    evidence: [{ kind: action === 'input' ? 'native-editable' : 'native-element' }],
  })),
  availableActions,
})

export const procurementObservation = (rowCount: 1 | 2, revision: number): PageObservation => {
  const observationId = `observation-${revision}`
  const fields = Array.from({ length: rowCount }, (_, index) => element(
    observationId,
    revision,
    `name-${index + 1}`,
    '请输入名称',
    ['click', 'input'],
    '',
  ))
  return {
    page: {
      runtimeId: 'runtime-redacted',
      documentId: 'document-redacted',
      observationId,
      pageRevision: revision,
      url: 'https://example.invalid/purchase/edit',
      title: '采购申请',
    },
    state: 'ready',
    content: `采购明细（${rowCount}）\n添加采购明细`,
    validationErrors: [],
    elements: [
      element(observationId, revision, 'add-detail', '添加采购明细', ['click']),
      ...fields,
    ],
  }
}

export const repeatedAddDecision = (observation: PageObservation, id: string) => ({
  name: 'execute_page_action',
  id,
  args: {
    action: { type: 'click', target: observation.elements[0]!.handle },
    reason: '添加一条采购明细',
  },
})
