import assert from 'node:assert/strict';
import { JevFillController, createJevControllerState } from '../../../src/server/jev-fill-controller.ts';
import { pageObservationSchema } from '../../../src/shared/page-protocol.ts';

for (const shape of ['editable-open', 'readonly-open', 'option', 'treeitem', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'owned-div', 'tree-branch', 'native-select']) {
  const value = shape === 'tree-branch' ? 'Alpha Project' : 'Alpha';
  const state = createJevControllerState();
  state.material = { version: 1, request: `Set Department to ${value}`,
    values: [{ id: 'v', revision: 1, value, source: 'user-request' }],
    goals: [{ id: 'g', objectRef: 'Header', outcome: `Set Department to ${value}`, dependsOn: [], valueRefs: ['v'],
      fieldIntents: [{ id: 'i', meaning: 'Department', valueRef: 'v' }], hints: [], completion: 'field_state',
      constraints: [{ text: 'Only change Department', source: 'user-request' }] }],
    gaps: [], coverage: [{ requirement: 'Set Department', goalIds: ['g'], gapIds: [] }] };
  state.taskInput = state.material.request; state.planFactsVersion = state.factsVersion;
  let captured;
  const controller = new JevFillController({ state, taskInput: state.taskInput, model: {}, dispatchShape: 'A', evaluate: async request => {
    captured = JSON.parse(JSON.stringify(request.state));
    return { model: 'controlled', usage: { input_tokens: 0, output_tokens: 0 },
      answers: Object.fromEntries(Object.entries(request.questions).map(([key, question]) => {
        const choice = key === 'candidate_feasible' ? 'none' : Object.keys(question.criteria)[0];
        return [key, { type: 'choice', choice, confidence: 1,
          probabilities: Object.fromEntries(Object.keys(question.criteria).map(candidate => [candidate, candidate === choice ? 1 : 0])) }];
      })) };
  } });
  const handle = elementId => ({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementId });
  const opening = shape.endsWith('-open');
  const native = shape === 'native-select';
  const owner = { handle: handle('department'), instanceId: 'department', tagName: native ? 'select' : 'input',
    role: native ? 'select' : 'combobox', accessibleName: 'Department', control: { id: 'department', label: 'Department' }, value: '',
    availableActions: native ? ['select'] : shape === 'editable-open' ? ['click', 'input'] : ['click'],
    state: { expanded: !opening, readOnly: !native && shape !== 'editable-open' },
    ...(native ? { choices: [{ text: value, value, disabled: false }] } : {}) };
  const elements = [owner, ...(!opening && !native ? [{ handle: handle('item'), instanceId: 'item', tagName: 'div',
    role: shape === 'owned-div' ? undefined : shape === 'tree-branch' ? 'treeitem' : shape,
    accessibleName: shape === 'tree-branch' ? 'Alpha' : value, value: shape === 'tree-branch' ? 'Alpha' : value,
    optionFor: 'department', availableActions: ['click'], ...(shape === 'tree-branch' ? { state: { expanded: false } } : {}) }] : [])];
  await controller.next(pageObservationSchema.parse({ page: { runtimeId: 'r', documentId: 'd', observationId: 'o1', pageRevision: 1,
    url: 'https://example.test', title: 'Form' }, state: 'ready', content: 'Form', validationErrors: [], elements }));
  assert.ok(captured, `${shape}: no provider projection`);
  const candidates = Object.values(captured.candidates);
  assert.equal(captured.values[0].value, value);
  if (opening) {
    const click = candidates.find(candidate => candidate.action === 'click');
    assert.ok(click, shape);
    assert.equal(Object.hasOwn(click, 'value'), false);
    assert.equal(click.valueRef, 'v');
    if (shape === 'editable-open') assert.equal(candidates.find(candidate => candidate.action === 'input').value, value);
  } else {
    const selection = candidates.find(candidate => candidate.action === (native ? 'select' : 'click'));
    assert.ok(selection, shape);
    assert.equal(selection.value, value);
    assert.equal(selection.valueRef, 'v');
    assert.equal(selection.expectedValue, value);
  }
  console.log(`PASS ${shape}: projection preserves goal values and correct action value semantics`);
}
