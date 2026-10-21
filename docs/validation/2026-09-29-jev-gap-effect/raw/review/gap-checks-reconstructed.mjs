// Reconstructed from prior successful heredoc probes; not the original script/stdout.
// This file was saved without re-running the gap checks in the final archival turn.
import assert from 'node:assert/strict';
import { JevFillController, createJevControllerState } from '../../../src/server/jev-fill-controller.ts';
import { WorkspaceJournal } from '../../../src/server/workspace-journal.ts';
import { pageObservationSchema } from '../../../src/shared/page-protocol.ts';

function setup(mode, global = false, dependent = false, owner = 'none') {
  const state = createJevControllerState();
  state.material = {
    version: 1, request: 'Set Amount to 553 and Name to Acme',
    values: [
      { id: 'v1', revision: 1, value: '553', source: 'user' },
      { id: 'v2', revision: 1, value: 'Acme', source: 'user' },
    ],
    goals: [
      { id: 'g1', objectRef: 'Invoice1', outcome: 'Set Amount', dependsOn: [], valueRefs: ['v1'],
        completion: 'field_state', hints: [], fieldIntents: [{ id: 'i1', meaning: 'Amount', valueRef: 'v1' }] },
      { id: 'g2', objectRef: 'Invoice2', outcome: 'Set Name', dependsOn: dependent ? ['g1'] : [], valueRefs: ['v2'],
        completion: 'field_state', hints: [], fieldIntents: [{ id: 'i2', meaning: 'Name', valueRef: 'v2' }] },
    ],
    gaps: [{ id: 'gap', goalIds: global ? [] : ['g1'], kind: 'page_evidence', detail: 'Amount field is not visible' }],
    coverage: [{ requirement: 'Set fields', goalIds: ['g1', 'g2'], gapIds: ['gap'] }],
  };
  state.taskInput = state.material.request;
  state.planFactsVersion = state.factsVersion;
  let objectJournal;
  if (owner !== 'none') {
    objectJournal = new WorkspaceJournal({ workspaceId: 'w' });
    objectJournal.startRun({ taskId: 't', sessionId: 's' });
    objectJournal.recordObservation({ documentId: 'd', observationId: 'old', pageRevision: 1, elementCount: 1 });
    objectJournal.recordObjectBinding({ materialVersion: 1, goalId: 'g1', objectRef: 'Invoice1',
      ownerIdentity: 'old-owner', ownerContext: 'Invoice1', anchors: ['553'] });
  }
  const controller = new JevFillController({
    state, objectJournal, dispatchShape: mode.startsWith('B') ? 'B' : 'A', taskInput: state.taskInput, model: {},
    evaluate: async request => {
      const input = Object.entries(request.state.candidates)
        .find(([, candidate]) => candidate.action === 'input' && candidate.value === 'Acme')?.[0];
      const answers = Object.fromEntries(Object.entries(request.questions).map(([key, question]) => {
        let choice;
        if (input) choice = key === 'operation_capability' ? 'input' : input;
        else if (key === 'operation_capability') choice = mode === 'B-target' ? 'click' : 'none';
        else choice = Object.hasOwn(question.criteria, 'none') ? 'none' : Object.keys(question.criteria)[0];
        return [key, { type: 'choice', choice, confidence: 1,
          probabilities: Object.fromEntries(Object.keys(question.criteria).map(candidate => [candidate, candidate === choice ? 1 : 0])) }];
      }));
      return { model: 'controlled', usage: { input_tokens: 0, output_tokens: 0 }, answers };
    },
  });
  return { controller, state };
}

function observation(mode, revision = 1, value = '', owner = 'none') {
  const handle = elementId => ({ documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId });
  return pageObservationSchema.parse({
    page: { runtimeId: 'r', documentId: 'd', observationId: `o${revision}`, pageRevision: revision,
      url: 'https://example.test', title: 'Form' },
    state: 'ready', content: 'Form', validationErrors: [],
    elements: [
      { handle: handle('name'), instanceId: 'name', tagName: 'input', availableActions: ['input'], accessibleName: 'Name', value },
      ...(mode === 'empty' ? [] : [{ handle: handle('button'), instanceId: 'button', tagName: 'button',
        availableActions: ['click'], accessibleName: 'Help' }]),
      ...(owner === 'ambiguous' ? [0, 1].map(index => ({ handle: handle(`row${index}`), instanceId: `row${index}`,
        tagName: 'section', role: 'group', availableActions: [], accessibleName: 'Invoice1' })) : []),
    ],
  });
}

for (const mode of ['empty', 'A', 'B-op', 'B-target']) {
  for (const global of [false, true]) {
    for (const dependent of [false, true]) {
      const { controller, state } = setup(mode, global, dependent);
      const first = await controller.next(observation(mode));
      assert.equal(first.kind === 'actions', !dependent, JSON.stringify({ mode, global, dependent, first }));
      assert.equal(state.resolvedGaps.has('gap'), false);
      if (!dependent) {
        assert.equal(first.operationId, 'g2');
        controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
        const next = await controller.next(observation(mode, 2, 'Acme'));
        assert.notEqual(next.kind, 'complete');
        assert.equal(state.completed.has('g1'), false);
        assert.equal(state.completed.has('g2'), true);
      }
      console.log(JSON.stringify({ mode, global, dependent, passed: true }));
    }
  }
}

for (const owner of ['missing', 'ambiguous']) {
  for (const dependent of [false, true]) {
    const { controller, state } = setup('empty', false, dependent, owner);
    const expectedReason = owner === 'ambiguous' ? 'STALE_BINDING' : 'MISSING_SURFACE';
    const first = await controller.next(observation('empty', 1, '', owner));
    if (dependent) {
      assert.equal(first.kind, 'need_patch');
      assert.equal(first.stop.reason, expectedReason);
    } else {
      assert.equal(first.kind, 'actions');
      assert.equal(first.operationId, 'g2');
      controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
      const next = await controller.next(observation('empty', 2, 'Acme', owner));
      assert.equal(next.kind, 'need_patch');
      assert.equal(next.stop.reason, expectedReason);
      assert.equal(state.completed.has('g1'), false);
      assert.equal(state.completed.has('g2'), true);
    }
    assert.equal(state.resolvedGaps.has('gap'), false);
    console.log(JSON.stringify({ owner, dependent, passed: true }));
  }
}
