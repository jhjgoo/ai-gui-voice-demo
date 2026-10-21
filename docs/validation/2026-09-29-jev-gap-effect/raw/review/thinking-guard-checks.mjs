import assert from 'node:assert/strict';
import { JevFillController, createJevControllerState } from '../../../src/server/jev-fill-controller.ts';
import { pageObservationSchema } from '../../../src/shared/page-protocol.ts';

const material = {
  version: 1, request: 'Set Amount to 553', values: [{ id: 'v', revision: 1, value: '553', source: 'user-request' }],
  goals: [{ id: 'g', objectRef: 'Invoice', outcome: 'Set Amount', dependsOn: [], valueRefs: ['v'],
    fieldIntents: [{ id: 'i', meaning: 'Amount', valueRef: 'v' }], hints: [], completion: 'field_state' }],
  gaps: [], coverage: [{ requirement: 'Set Amount', goalIds: ['g'], gapIds: [] }],
};
const patch = { baseVersion: 1, values: [{ ...material.values[0], revision: 2, value: '700' }],
  goals: [], gaps: [], resolvedGapIds: [] };
const observation = pageObservationSchema.parse({
  page: { runtimeId: 'r', documentId: 'd', observationId: 'o1', pageRevision: 1, url: 'https://example.test', title: 'Form' },
  state: 'ready', content: 'Form', validationErrors: [],
  elements: [{ handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'amount' },
    tagName: 'input', accessibleName: 'Amount', value: '', availableActions: ['input'] }],
});
const response = (kind, name, args) => ({ tool_calls: kind === 'none' ? []
  : kind === 'multiple' ? [{ name, args }, { name, args }]
    : [{ name: kind === 'wrong' ? 'unrelated_tool' : name, args: kind === 'invalid' ? {} : args }] });

function setup(invoke, withMaterial = false, signal) {
  const state = createJevControllerState();
  if (withMaterial) state.material = structuredClone(material);
  state.taskInput = material.request;
  if (withMaterial) state.planFactsVersion = state.factsVersion;
  const bindings = [];
  const controller = new JevFillController({ state, thinking: true, taskInput: material.request, signal,
    model: { bindTools: (tools, options) => { bindings.push(options.tool_choice); assert.equal(options.tool_choice, 'auto'); return { invoke }; } },
    evaluate: async () => { throw Error('Unexpected execution/Dispatch from invalid PLAN'); },
  });
  return { state, controller, bindings };
}

for (const kind of ['none', 'wrong', 'multiple', 'invalid']) {
  const { state, controller, bindings } = setup(async () => response(kind, 'fill_plan', material));
  const result = await controller.next(observation);
  assert.equal(result.kind, 'fallback');
  assert.equal(result.reasonCode, 'PLAN_INVALID');
  assert.equal(state.material, undefined);
  assert.equal(bindings.length, 2);
  console.log(`PASS initial ${kind}: two bounded auto attempts; no material/execution`);
}
for (const kind of ['none', 'wrong', 'multiple', 'invalid']) {
  const { state, controller, bindings } = setup(async () => response(kind, 'fill_plan_patch', patch), true);
  const previous = state.material;
  await assert.rejects(controller.patchMaterial(observation, 'USER_ANSWER', 'Set amount to 700'), /PLAN_PATCH_INVALID/);
  assert.equal(state.material, previous);
  assert.equal(bindings.length, 2);
  console.log(`PASS patch ${kind}: two bounded auto attempts; material unchanged`);
}
for (const phase of ['initial', 'patch']) {
  const abort = new AbortController();
  const { state, controller } = setup(async () => {
    abort.abort();
    return response('valid', phase === 'initial' ? 'fill_plan' : 'fill_plan_patch', phase === 'initial' ? material : patch);
  }, phase === 'patch', abort.signal);
  const previous = state.material;
  await assert.rejects(phase === 'initial' ? controller.next(observation)
    : controller.patchMaterial(observation, 'USER_ANSWER', 'Set amount to 700'), { name: 'AbortError' });
  assert.equal(state.material, previous);
  console.log(`PASS ${phase} cancelled successful response: AbortError; material unchanged`);
}
for (const change of ['material', 'answer']) {
  let state;
  const run = setup(async () => {
    if (change === 'material') state.material = { ...state.material, version: 2 };
    else state.pendingAnswer = { questionId: 'new-answer', value: '800' };
    return response('valid', 'fill_plan_patch', patch);
  }, true);
  state = run.state;
  await assert.rejects(run.controller.patchMaterial(observation, 'USER_ANSWER', 'Set amount to 700'), /PLAN_PATCH_STALE/);
  assert.equal(state.material.values[0].value, '553');
  console.log(`PASS patch stale ${change}: PLAN_PATCH_STALE; late value not applied`);
}
