import { appendFileSync, existsSync, writeFileSync } from 'node:fs'
import { createJevEvaluator } from '../../../src/server/jev-client.js'
import { decideLocalTool } from '../../../src/server/jev-local-dispatch.js'
import { acceptLocalTaskBatch } from '../../../src/server/jev-local-plan.js'
import { pageObservationSchema } from '../../../src/shared/page-protocol.js'
const out = process.argv[2]
if (!out || existsSync(out)) throw new Error('Use a new output path')
const evaluator = createJevEvaluator({ model: 'bocha-jev-v1' })
const summaries = []
for (let repetition = 0; repetition < 3; repetition++) for (const kind of process.argv[3]?.split(',') ?? ['direct', 'ambiguous', 'needs_content']) {
  const observation = pageObservationSchema.parse({ page: { runtimeId: 'probe', documentId: 'd', observationId: 'o', pageRevision: 1, url: 'https://example.test', title: 'References' }, state: 'ready', content: 'References', validationErrors: [],
    elements: [
      { handle: { documentId: 'd', observationId: 'o', pageRevision: 1, elementId: 'group' }, tagName: 'fieldset', availableActions: [], accessibleName: 'Records' },
      ...['First record', 'Second record'].map((row, i) => ({ handle: { documentId: 'd', observationId: 'o', pageRevision: 1, elementId: `field-${i}` }, parentHandle: { documentId: 'd', observationId: 'o', pageRevision: 1, elementId: 'group' }, tagName: 'input', availableActions: ['input'], accessibleName: 'Reference', rowContext: row, value: '' })),
    ] })
  if (kind === 'entry') observation.elements = [{ ...observation.elements[1]!, tagName: 'button', accessibleName: 'Add record', availableActions: ['click'], affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }] }]
  const snapshot = { observation, factsVersion: 1, batchVersion: 1 }
  const task = kind === 'entry' ? { target: 'field-0', intent: 'Open the editor for a new record' } : kind === 'direct'
    ? { target: 'field-1', intent: 'Set the second record reference to 007', value: '007', constraints: ['Leave the first record unchanged'] }
    : kind === 'ambiguous'
      ? { target: 'group', intent: 'Set one record reference to 007; the requested record is not identified', value: '007' }
      : { target: 'field-1', intent: 'Set the second record reference to a value which has not been provided or delegated for generation' }
  const batch = acceptLocalTaskBatch({ tasks: [task] }, snapshot, snapshot, 1)
  try {
    const result = await decideLocalTool({ batch, taskId: batch.tasks[0]!.id, snapshot, current: () => snapshot,
      evaluate: async (request, signal, metadata) => {
        const start = performance.now()
        try {
          const response = await evaluator(request, signal)
          appendFileSync(out, JSON.stringify({ kind, repetition, metadata, request, response, durationMs: performance.now() - start }) + '\n')
          return response
        } catch (error) {
          appendFileSync(out, JSON.stringify({ kind, repetition, metadata, request, error: error instanceof Error ? error.name : 'Unknown', durationMs: performance.now() - start }) + '\n')
          throw error
        }
      } })
    const expected = kind === 'entry' ? result.kind === 'action' && result.action.type === 'click' && result.action.target.elementId === 'field-0' : kind === 'direct' ? result.kind === 'action' && result.action.type === 'input' && result.action.target.elementId === 'field-1' && result.action.value === '007'
      : kind === 'needs_content' ? result.kind === 'tool' && result.tool === 'return_plan'
      : result.kind === 'tool' && ['return_plan', 'observe_local', 'compare_candidates'].includes(result.tool)
    summaries.push({ kind, repetition, result, expected, scope: 'Frozen local input only; no SDK execution or business acceptance' })
  } catch (error) { summaries.push({ kind, repetition, error: error instanceof Error ? error.name : 'Unknown', expected: false }) }
}
writeFileSync(out + '.summary.json', JSON.stringify(summaries, null, 2))
console.log(JSON.stringify(summaries))
