import { expect, it, vi } from 'vitest';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { JevFillController, createJevControllerState, type JevDiagnostic, type JevDecisionMetadata } from '../src/server/jev-fill-controller.js';
import { pageObservationSchema } from '../src/shared/page-protocol.js';
import type { JevRequest, JevResponse } from '../src/server/jev-client.js';
import { JevActionGate } from '../src/server/jev-action-gate.js';
import { buildPageActionIndex } from '../src/server/page-action-index.js';
import { WorkspaceJournal } from '../src/server/workspace-journal.js';
import { validateTaskMaterial, type TaskMaterial } from '../src/server/task-material.js';
const slot = (id: string, value: string, dependsOn: string[] = []) => ({ id, semanticName: id, scope: '', value, dependsOn });
it('exposes the local tool route through the controller without invoking the legacy planner', async () => {
    const { acceptLocalTaskBatch } = await import('../src/server/jev-local-plan.js');
    const observation = page(1, [{ accessibleName: 'Reference', value: '' }]);
    const state = createJevControllerState();
    const invoke = vi.fn();
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (key, criteria, question) => key === 'tool' ? 'execute_action' : key === 'arguments' ? 'true' : question?.type === 'noul' ? (Object.hasOwn(criteria, 'true') ? 'true' : Object.keys(criteria)[0]!) : Object.keys(criteria)[0]!));
    const controller = new JevFillController({ taskInput: 'Set reference 007', state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel, evaluate });
    const snapshot = { observation, factsVersion: state.factsVersion, batchVersion: 1 };
    const batch = acceptLocalTaskBatch({ tasks: [{ target: 'e0', intent: 'Set reference', value: '007' }] }, snapshot, snapshot, 1);
    const outcome = await controller.nextLocalTask(batch, batch.tasks[0]!.id, observation, () => snapshot);
    expect(outcome).toMatchObject({ kind: 'action', action: { type: 'input', value: '007', target: observation.elements[0]!.handle } });
    expect(invoke).not.toHaveBeenCalled();
    expect(evaluate).toHaveBeenCalledTimes(2);
    expect(evaluate.mock.calls.map(call => (call as unknown[])[2])).toEqual([
        { decisionStage: 'tool_route', taskRevision: 1, goalId: batch.tasks[0]!.id },
        { decisionStage: 'tool_arguments', taskRevision: 1, goalId: batch.tasks[0]!.id },
    ]);
});
const page = (revision: number, elements: object[], state = 'ready') => pageObservationSchema.parse({ page: { runtimeId: 'r', documentId: 'd', observationId: `o${revision}`, pageRevision: revision, url: 'https://example.com', title: 'Form' }, state, content: 'Form', validationErrors: [], elements: elements.map((e, i) => ({ handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: `e${i}` }, tagName: 'input', availableActions: ['input'], ...e })) });
const choiceAnswer = (choice: string, probabilities: Record<string, number>) => ({
    type: 'choice' as const,
    choice,
    confidence: probabilities[choice] ?? 0,
    probabilities,
});
const oneHot = (criteria: Record<string, string>, choice: string) =>
    Object.fromEntries(Object.keys(criteria).map(key => [key, key === choice ? 1 : 0]));
const confident = (criteria: Record<string, string>, choice: string) => {
    const alternatives = Object.keys(criteria).filter(key => key !== choice);
    if (!alternatives.length) return { [choice]: 1 };
    const remainder = .05 / alternatives.length;
    return Object.fromEntries(Object.keys(criteria).map(key => [key, key === choice ? .95 : remainder]));
};
const candidateCriteria = (request: JevRequest, criteria: Record<string, string>) => {
    const candidates = (request.state as { candidates?: Record<string, unknown> }).candidates;
    return Object.fromEntries(Object.entries(criteria).map(([choice, description]) =>
        [choice, candidates?.[choice] ? JSON.stringify(candidates[choice]) : description]));
};
const result = (request: JevRequest, choose: (key: string, criteria: Record<string, string>, question?: JevRequest['questions'][string]) => string, status: 'done' | 'continue' | 'uncertain' = 'continue'): JevResponse => ({
    model: 'jev-1.13.0', usage: { input_tokens: 30, output_tokens: 2 },
    answers: Object.fromEntries(Object.entries(request.questions).map(([key, question]) => {
        let selected = key === 'goal_state' ? status : choose(key, candidateCriteria(request, key.startsWith('feasible_')
            ? Object.fromEntries(Object.keys((request.state as any).candidates ?? {}).map(id => [id, 'candidate'])) : question.criteria!));
        if (key.startsWith('feasible_') && !['yes', 'no'].includes(selected)) {
            // Existing scenario selectors describe which action is relevant; translate that
            // fixture intent to each independent binary answer, not the product decision.
            const facts = (request.state as any).candidates ?? {};
            const preferred = choose('candidate_feasible', candidateCriteria(request,
                Object.fromEntries([...Object.keys(facts).map(id => [id, 'candidate']), ['none', 'No relevant action']])));
            selected = preferred === key.slice('feasible_'.length) ? 'yes' : 'no';
        }
        if (question.type === 'noul') {
            if (key === 'arguments' && Object.hasOwn(question.criteria ?? {}, 'action')) return [key, { type: 'noul', noul: selected === 'true' ? .99 : .01 }];
            return [key, { type: 'noul', noul: Object.hasOwn(question.criteria ?? {}, selected) ? (selected === 'true' ? .99 : .01) : .5 }];
        }
        return [key, choiceAnswer(selected, confident(question.criteria!, selected))];
    })),
});
const navPlanner = () => atomicPlanner([{ ...operation('Open', 'open_section'), expected: { kind: 'section_visible', semanticName: 'Details section' } }]);
const planner = (slots: ReturnType<typeof slot>[]) => { const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: { goal: 'Fill form', slots, unresolved: [] } }] }); return { invoke, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel }; };
const materialPlanner = () => {
    const material = {
        version: 1,
        request: '创建两条费用，金额分别为 553 和 480',
        values: [
            { id: 'v-first', revision: 1, value: '553', source: 'user' },
            { id: 'v-second', revision: 1, value: '480', source: 'user' },
        ],
        goals: [
            { id: 'g-first', outcome: '第一条费用已创建且金额为 553', objectRef: '第一条费用', dependsOn: [], valueRefs: ['v-first'], fieldIntents: [{ id: 'intent-first', meaning: '金额', valueRef: 'v-first' }], hints: ['费用', '金额'] },
            { id: 'g-second', outcome: '第二条费用已创建且金额为 480', objectRef: '第二条费用', dependsOn: ['g-first'], valueRefs: ['v-second'], fieldIntents: [{ id: 'intent-second', meaning: '金额', valueRef: 'v-second' }], hints: ['费用', '金额'] },
        ],
        gaps: [],
        coverage: [
            { requirement: '创建第一条费用', goalIds: ['g-first'], gapIds: [] },
            { requirement: '创建第二条费用', goalIds: ['g-second'], gapIds: [] },
        ],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    return { invoke, material, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel };
};

it('returns unlinked coverage to PLAN with the original requirement instead of silently deleting it', async () => {
    const p = materialPlanner();
    p.material.coverage.push({ requirement: 'Create a third independent record', goalIds: [], gapIds: [] });
    const evaluate = vi.fn();
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: p.material.request });
    const decision = await controller.next(page(1, [{ tagName: 'button', accessibleName: 'New', availableActions: ['click'] }]));
    expect(decision).toMatchObject({ kind: 'fallback', reasonCode: 'PLAN_INVALID', stop: { kind: 'need_plan' } });
    expect(evaluate).not.toHaveBeenCalled();
    expect(p.invoke).toHaveBeenCalledTimes(2);
    const payload = JSON.parse(String(p.invoke.mock.calls[1]![0][1].content));
    expect(payload.invalidDraft.coverage.at(-1).requirement).toBe('Create a third independent record');
    expect(payload.validationIssues).toContainEqual(expect.objectContaining({ code: 'UNCOVERED_REQUIREMENT', path: 'coverage.2' }));
});

it('asks PLAN to return neutral field intents without embedding business case examples', async () => {
    const material = {
        version: 1,
        request: 'Set Region to North',
        values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
        goals: [{
            id: 'g-region', outcome: 'Region is North', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-region'], hints: [],
            fieldIntents: [{ id: 'intent-region', meaning: 'region', valueRef: 'v-region' }],
        }],
        gaps: [],
        coverage: [{ requirement: 'Set Region to North', goalIds: ['g-region'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const controller = new JevFillController({
        state,
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => result(request, () => 'c0'),
        taskInput: material.request,
    });

    await controller.next(page(1, [{ accessibleName: 'Region', value: '' }]));

    const prompt = String(invoke.mock.calls[0]![0][0].content);
    expect(prompt).toContain('fieldIntents');
    expect(prompt).not.toMatch(/553|480|高铁|工作餐|法人|费用/);
});

it('returns a material intent gap instead of guessing a field binding from hints', async () => {
    const p = materialPlanner();
    p.material.goals = p.material.goals.map(({ fieldIntents: _fieldIntents, ...goal }) => goal) as typeof p.material.goals;
    const controller = new JevFillController({
        model: p.model,
        evaluate: vi.fn(async request => result(request, () => 'c0')),
        taskInput: p.material.request,
    });

    await expect(controller.next(page(1, [{ accessibleName: '金额', value: '' }])))
        .resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'MATERIAL_INTENT_MISSING' });
});

it('does not expand a mismatched field intent onto the sole writable candidate', async () => {
    const material = {
        version: 1, request: 'Set Region to North',
        values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
        goals: [{
            id: 'g-region', outcome: 'Amount shows North', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-region'], fieldIntents: [{ id: 'intent-region', meaning: 'Region', valueRef: 'v-region' }],
            hints: ['Amount North'],
        }],
        gaps: [], coverage: [{ requirement: 'Set Region to North', goalIds: ['g-region'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async request => result(request, () => 'c0'));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await expect(controller.next(page(1, [{ accessibleName: 'Amount', value: '' }])))
        .resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'NO_CANDIDATE' });
    expect(evaluate).not.toHaveBeenCalled();
});

it('does not deterministically choose an exact option owned by a field that contradicts fieldIntents', async () => {
    const material = {
        version: 1, request: 'Set Region to North',
        values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
        goals: [{
            id: 'g-region', outcome: 'Amount shows North', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-region'], fieldIntents: [{ id: 'intent-region', meaning: 'Region', valueRef: 'v-region' }],
            hints: ['Amount North'],
        }],
        gaps: [], coverage: [{ requirement: 'Set Region to North', goalIds: ['g-region'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => result(request, (_key, criteria) => Object.entries(criteria)
            .find(([, raw]) => JSON.parse(raw).label === 'North')?.[0] ?? 'c0'), taskInput: material.request,
    });
    const owner = { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'amount' };

    await expect(controller.next(page(1, [
        { handle: owner, role: 'combobox', accessibleName: 'Amount', value: '', state: { readOnly: true, expanded: true }, control: { id: 'amount', label: 'Amount', value: '' }, availableActions: ['click'] },
        { role: 'option', accessibleName: 'North', optionFor: 'amount', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'NO_CANDIDATE' });
});

it('does not let a sole gated click bypass a contradictory value-bearing field intent', async () => {
    const material = {
        version: 1, request: 'Set Region to North',
        values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
        goals: [{
            id: 'g-region', outcome: 'Amount control advances Region to North', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-region'], fieldIntents: [{ id: 'intent-region', meaning: 'Region', valueRef: 'v-region' }],
            hints: ['Amount'],
        }],
        gaps: [], coverage: [{ requirement: 'Set Region to North', goalIds: ['g-region'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) =>
        Object.keys(criteria).find(id => id.startsWith('c')) ?? 'no_match'));
    const gateEvaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 12, output_tokens: 1 },
        answers: Object.fromEntries(Object.entries(request.questions).map(([id]) => [id, choiceAnswer(
            id === 'repeat_judgment' ? 'needed' : 'ordinary',
            id === 'repeat_judgment' ? { needed: 1, redundant: 0, uncertain: 0 } : { ordinary: 1, authorization_needed: 0, uncertain: 0 },
        )])),
    }));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
        actionGate: new JevActionGate({ evaluate: gateEvaluate }),
    });

    await expect(controller.next(page(1, [
        { tagName: 'button', accessibleName: 'Amount', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'actions', decisionOrigin: 'jev' });
    expect(gateEvaluate).toHaveBeenCalledOnce();
});

it('does not use outcome or hints to accept readback from a field that contradicts fieldIntents', async () => {
    const material = {
        version: 1, request: 'Set Region to North',
        values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
        goals: [{
            id: 'g-region', outcome: 'Amount shows North', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-region'], fieldIntents: [{ id: 'intent-region', meaning: 'Region', valueRef: 'v-region' }],
            hints: ['Amount North'], completion: 'field_state' as const,
        }],
        gaps: [], coverage: [{ requirement: 'Set Region to North', goalIds: ['g-region'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const controller = new JevFillController({
        state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => result(request, () => 'c0'), taskInput: material.request,
    });

    const decision = await controller.next(page(1, [{ accessibleName: 'Amount', value: 'North' }]));

    expect(state.completed.has('g-region')).toBe(false);
    expect(decision).not.toMatchObject({ kind: 'fallback', reasonCode: 'FINAL_REVIEW' });
});

it('does not pretend a value hidden only in prose is an observed action-only completion', async () => {
    const material = {
        version: 1, request: 'Set Code', values: [],
        goals: [{
            id: 'g-code', outcome: 'Code is Zeta', objectRef: 'Code', dependsOn: [],
            valueRefs: [], fieldIntents: [], hints: ['Code uses Zeta'],
        }],
        gaps: [], coverage: [{ requirement: 'Set Code', goalIds: ['g-code'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const controller = new JevFillController({
        state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => result(request, () => 'c0', 'done'), taskInput: material.request,
    });

    const decision = await controller.next(page(1, [{ accessibleName: 'Code', value: 'Zeta' }]));

    expect(state.completed.has('g-code')).toBe(false);
    expect(decision.kind).not.toBe('complete');
});

it.each([
    ['rejected', { status: 'rejected' }],
    ['not-observed', { status: 'succeeded', effect: 'not-observed' }],
] as const)('does not complete an action-only goal after a %s effect merely because revision advanced and JEV says done', async (_case, actionResult) => {
    const material = {
        version: 1, request: 'Confirm the dialog', values: [],
        goals: [{
            id: 'g-confirm', outcome: 'Dialog is confirmed', objectRef: 'dialog', dependsOn: [],
            valueRefs: [], fieldIntents: [], hints: [],
        }],
        gaps: [], coverage: [{ requirement: 'Confirm the dialog', goalIds: ['g-confirm'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    let statusChecks = 0;
    const evaluate = vi.fn(async (request: JevRequest) => {
        if (request.questions.goal_state) {
            statusChecks++;
            return result(request, () => 'c0', statusChecks === 1 ? 'continue' : 'done');
        }
        return result(request, (_key, criteria) => Object.keys(criteria).find(id => id.startsWith('c')) ?? 'no_match');
    });
    const controller = new JevFillController({
        state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        { tagName: 'button', accessibleName: 'Confirm', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'actions', operationId: 'g-confirm' });
    controller.noteActionResult(actionResult);
    const decision = await controller.next(page(2, [
        { tagName: 'button', accessibleName: 'Confirm', availableActions: ['click'] },
    ]));

    expect(state.completed.has('g-confirm')).toBe(false);
    expect(decision).toMatchObject({ kind: 'need_patch', reasonCode: 'POSTCONDITION_NOT_OBSERVED' });
    expect(evaluate).toHaveBeenCalledTimes(1);
});

it('does not complete a plain click when no observable postcondition can be generated', async () => {
    const material = {
        version: 1, request: 'Confirm the dialog', values: [],
        goals: [{
            id: 'g-confirm', outcome: 'Dialog is confirmed', objectRef: 'dialog', dependsOn: [],
            valueRefs: [], fieldIntents: [], hints: [],
        }],
        gaps: [], coverage: [{ requirement: 'Confirm the dialog', goalIds: ['g-confirm'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) =>
        Object.keys(criteria).find(id => id.startsWith('c')) ?? 'no_match'));
    const controller = new JevFillController({
        state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await controller.next(page(1, [{ tagName: 'button', accessibleName: 'Confirm', availableActions: ['click'] }]));
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });

    expect(state.goalDispatches.get('g-confirm')).toMatchObject({ resultStatus: 'succeeded', effect: 'satisfied' });
    expect(state.completed.has('g-confirm')).toBe(false);
    await expect(controller.next(page(2, [
        { tagName: 'button', accessibleName: 'Confirm', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'POSTCONDITION_NOT_OBSERVED' });
    expect(state.completed.has('g-confirm')).toBe(false);
});

it('completes a stateful click only after its expected effect is visible in a fresh observation', async () => {
    const material = {
        version: 1, request: 'Enable notifications', values: [],
        goals: [{ id: 'g-enable', outcome: 'Notifications are enabled', objectRef: 'Notifications', dependsOn: [], valueRefs: [], fieldIntents: [], hints: [] }],
        gaps: [], coverage: [{ requirement: 'Enable notifications', goalIds: ['g-enable'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, () => 'c0'));
    const controller = new JevFillController({ state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel, evaluate, taskInput: material.request });

    const dispatched = await controller.next(page(1, [{ tagName: 'button', role: 'checkbox', accessibleName: 'Notifications', state: { checked: false }, availableActions: ['click'] }]));
    expect(dispatched).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'click', expectedEffect: { kind: 'state', key: 'checked', equals: true } } }] });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(2, [{ tagName: 'button', role: 'checkbox', accessibleName: 'Notifications', state: { checked: true }, availableActions: ['click'] }])))
        .resolves.toMatchObject({ kind: 'complete' });
});

it('asks applicability without ranking a unique supported action without a goal-state precondition', async () => {
    const p = materialPlanner();
    const requests: JevRequest[] = [];
    const evaluate = vi.fn(async (request: JevRequest) => {
        requests.push(request);
        return result(request, () => 'c0');
    });
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: p.material.request });

    await expect(controller.next(page(1, [
        { tagName: 'button', accessibleName: '新建费用', availableActions: ['click'] },
        { tagName: 'button', accessibleName: '查看费用', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'actions', decisionOrigin: 'jev' });
    expect(requests.map(r => Object.keys(r.questions))).toEqual([['feasible_c0', 'feasible_c1']]);
    expect(Object.keys(requests[0]!.questions.feasible_c0!.criteria!)).toEqual(['yes', 'no']);
    expect(requests[0]!.questions).not.toHaveProperty('goal_state');
    expect(requests[0]!.state).not.toHaveProperty('elements');
    expect(requests[0]!.state).not.toHaveProperty('nodes');
});

it.each(['yes', 'no'])('asks binary applicability for a sole field candidate and honors %s', async answer => {
    const material: TaskMaterial = {
        version: 1, request: 'Create two entries with descriptions and amounts',
        values: [
            { id: 'description', revision: 1, value: 'Component A', source: 'user-request' },
            { id: 'amount', revision: 1, value: '37', source: 'user-request' },
        ],
        goals: ['first', 'second'].map(id => ({ id, outcome: `Create ${id} entry`, objectRef: `${id} entry`,
            dependsOn: [], valueRefs: ['description', 'amount'], hints: [], completion: 'object_state',
            fieldIntents: [{ id: `${id}_description`, meaning: 'Description', valueRef: 'description' },
                { id: `${id}_amount`, meaning: 'Amount', valueRef: 'amount' }],
        })),
        gaps: [], coverage: [{ requirement: 'Both entries', goalIds: ['first', 'second'], gapIds: [] }],
    };
    const requests: JevRequest[] = [];
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{ name: 'fill_plan', args: material }] }) }) } as unknown as BaseChatModel,
        taskInput: material.request,
        evaluate: async request => {
            requests.push(request);
            return {
                model: 'bocha-jev-v1', usage: { input_tokens: 1, output_tokens: 0 },
                answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
                    const choice = Object.hasOwn(question.criteria!, 'yes') ? answer : Object.keys(question.criteria!)[0]!;
                    return [id, choiceAnswer(choice, confident(question.criteria!, choice))];
                })),
            };
        },
    });
    const decision = await controller.next(page(1, [{ accessibleName: 'Amount', inputType: 'number', value: '' }]));
    expect(requests.length).toBeGreaterThan(0);
    for (const request of requests) for (const question of Object.values(request.questions))
        expect(Object.keys(question.criteria!)).toEqual(['yes', 'no']);
    expect(decision.kind === 'actions').toBe(answer === 'yes');
});

it('dispatches uniquely bound intents in stable plan order without calling JEV', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set Legal Entity, Department, and Project',
        values: [
            { id: 'v-entity', revision: 1, value: 'Org B', source: 'user-request' },
            { id: 'v-department', revision: 1, value: 'Sales', source: 'user-request' },
            { id: 'v-project', revision: 1, value: 'Project A', source: 'user-request' },
        ],
        goals: [{
            id: 'g-profile', outcome: 'Profile fields match the request', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-entity', 'v-department', 'v-project'], hints: [],
            fieldIntents: [
                { id: 'i-entity', meaning: 'Legal Entity', valueRef: 'v-entity' },
                { id: 'i-department', meaning: 'Department', valueRef: 'v-department' },
                { id: 'i-project', meaning: 'Project selector', valueRef: 'v-project' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Update profile fields', goalIds: ['g-profile'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const diagnostics: JevDiagnostic[] = [];
    const evaluate = vi.fn(async (): Promise<JevResponse> => { throw new Error('JEV must not be called'); });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
        onDiagnostic: diagnostic => diagnostics.push(diagnostic),
    });

    const first = await controller.next(page(1, [
        { accessibleName: 'Project', value: 'Project B' },
        { accessibleName: 'Legal Entity', value: 'Org A' },
        { accessibleName: 'Department', value: 'Engineering' },
        { tagName: 'button', accessibleName: 'Open unrelated area', availableActions: ['click'] },
    ]));

    expect(first).toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', target: { elementId: 'e1' }, value: 'Org B' } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    const second = await controller.next(page(2, [
        { accessibleName: 'Project', value: 'Project B' },
        { accessibleName: 'Legal Entity', value: 'Org B' },
        { accessibleName: 'Department', value: 'Engineering' },
        { tagName: 'button', accessibleName: 'Open unrelated area', availableActions: ['click'] },
    ]));
    expect(second).toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', target: { elementId: 'e2' }, value: 'Sales' } }],
    });
    expect(evaluate).not.toHaveBeenCalled();
    expect(diagnostics.some(({ event }) => event === 'jev.decide.started' || event === 'jev.decide.completed')).toBe(false);
    expect(diagnostics.filter(({ event }) => event === 'jev.selection').map(diagnostic => diagnostic.output))
        .toEqual([
            { selections: [expect.objectContaining({ status: 'bound', decisionOrigin: 'code' })] },
            { selections: [expect.objectContaining({ status: 'bound', decisionOrigin: 'code' })] },
        ]);
});

it('dispatches the next unique plan intent despite unrelated custom-combobox clicks', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set the expense header fields',
        values: [
            { id: 'v-title', revision: 1, value: 'Client visit', source: 'user-request' },
            { id: 'v-entity', revision: 1, value: 'Org B', source: 'user-request' },
            { id: 'v-department', revision: 1, value: 'Sales', source: 'user-request' },
            { id: 'v-project', revision: 1, value: 'Project A', source: 'user-request' },
            { id: 'v-currency', revision: 1, value: 'CNY', source: 'user-request' },
        ],
        goals: [{
            id: 'g-header', outcome: 'Expense header matches the request', objectRef: 'Expense header',
            dependsOn: [], valueRefs: ['v-title', 'v-entity', 'v-department', 'v-project', 'v-currency'],
            completion: 'field_state', hints: [],
            fieldIntents: [
                { id: 'i-title', meaning: 'Title', valueRef: 'v-title' },
                { id: 'i-entity', meaning: 'Legal Entity', valueRef: 'v-entity' },
                { id: 'i-department', meaning: 'Department', valueRef: 'v-department' },
                { id: 'i-project', meaning: 'Project selector', valueRef: 'v-project' },
                { id: 'i-currency', meaning: 'Currency', valueRef: 'v-currency' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Set expense header', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (): Promise<JevResponse> => { throw new Error('JEV must not be called'); });
    const gateEvaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 12, output_tokens: 1 },
        answers: Object.fromEntries(Object.entries(request.questions).map(([id]) => [id, choiceAnswer(
            id === 'repeat_judgment' ? 'needed' : 'ordinary',
            id === 'repeat_judgment' ? { needed: 1, redundant: 0, uncertain: 0 } : { ordinary: 1, authorization_needed: 0, uncertain: 0 },
        )])),
    }));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
        actionGate: new JevActionGate({ evaluate: gateEvaluate }),
    });
    const controls = (title: string) => [
        { tagName: 'input', accessibleName: 'Title', value: title, availableActions: ['input'] },
        ...[
            ['Legal Entity', 'Org A'], ['Department', 'Engineering'],
            ['Project', 'Project B'], ['Currency', 'USD'],
        ].flatMap(([label, value]) => [
            { tagName: 'input', role: 'combobox', accessibleName: label, value,
                state: { readOnly: true, expanded: false }, availableActions: ['click'] },
            { tagName: 'img', accessibleName: label, availableActions: ['click'] },
        ]),
        { tagName: 'a', accessibleName: 'Expense header', availableActions: ['click'] },
    ];

    await expect(controller.next(page(1, controls('')))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', target: { elementId: 'e0' }, value: 'Client visit' } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(2, controls('Client visit')))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'e1' } } }],
    });
    expect(evaluate).not.toHaveBeenCalled();
    expect(gateEvaluate).toHaveBeenCalledTimes(1);
});

it('does not mechanically dispatch an intent that matches multiple custom-combobox targets', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set the legal entity',
        values: [{ id: 'v-entity', revision: 1, value: 'Org B', source: 'user-request' }],
        goals: [{
            id: 'g-header', outcome: 'Legal entity matches the request', objectRef: 'Expense header',
            dependsOn: [], valueRefs: ['v-entity'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-entity', meaning: 'Legal Entity', valueRef: 'v-entity' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set legal entity', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.keys(criteria)[0]!));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    const decision = await controller.next(page(1, [
        { tagName: 'input', role: 'combobox', accessibleName: 'Legal Entity', value: 'Org A',
            state: { readOnly: true, expanded: false }, availableActions: ['click'] },
        { tagName: 'input', role: 'combobox', accessibleName: 'Legal Entity', value: 'Org C',
            state: { readOnly: true, expanded: false }, availableActions: ['click'] },
        { tagName: 'img', accessibleName: 'Legal Entity', availableActions: ['click'] },
    ]));

    expect(decision).toMatchObject({ kind: 'actions', decisionOrigin: 'jev' });
    expect(evaluate).toHaveBeenCalledOnce();
});

it('keeps duplicate exact owned options distinct and out of the mechanical fast path', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set the department',
        values: [{ id: 'v-department', revision: 1, value: 'Sales', source: 'user-request' }],
        goals: [{
            id: 'g-header', outcome: 'Department matches the request', objectRef: 'Expense header',
            dependsOn: [], valueRefs: ['v-department'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-department', meaning: 'Department', valueRef: 'v-department' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set department', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    let request: JevRequest | undefined;
    const evaluate = vi.fn(async (input: JevRequest) => {
        request = structuredClone(input);
        return result(input, (key, criteria) => key === 'candidate_feasible' ? 'none' : Object.keys(criteria)[0]!);
    });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    const decision = await controller.next(page(1, [
        { tagName: 'input', role: 'combobox', accessibleName: 'Department', value: '',
            control: { id: 'department', label: 'Department', value: '' },
            state: { readOnly: true, expanded: true }, availableActions: ['click'] },
        { tagName: 'div', role: 'option', accessibleName: 'Sales', value: 'Sales', optionFor: 'department',
            instanceId: 'sales-option-1', availableActions: ['click'] },
        { tagName: 'div', role: 'option', accessibleName: 'Sales', value: 'Sales', optionFor: 'department',
            instanceId: 'sales-option-2', availableActions: ['click'] },
    ]));

    expect(decision).not.toMatchObject({ kind: 'actions', decisionOrigin: 'code' });
    expect(Object.keys((request!.state as any).candidates)).toHaveLength(2);
    expect(Object.keys(request!.questions)).toEqual(['feasible_c0', 'feasible_c1']);
});

it('does not hide a duplicate exact option beyond the current JEV candidate page', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set the department',
        values: [{ id: 'v-department', revision: 1, value: 'Sales', source: 'user-request' }],
        goals: [{
            id: 'g-header', outcome: 'Department matches the request', objectRef: 'Header',
            dependsOn: [], valueRefs: ['v-department'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-department', meaning: 'Department', valueRef: 'v-department' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set department', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (questionId, criteria) =>
        questionId === 'candidate_feasible' ? 'none' : Object.keys(criteria).find(key => key.startsWith('c'))!));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    const decision = await controller.next(page(1, [
        { role: 'combobox', accessibleName: 'Department', value: '',
            control: { id: 'department', label: 'Department', value: '' },
            state: { readOnly: true, expanded: true }, availableActions: ['click'] },
        { tagName: 'div', role: 'option', accessibleName: 'Sales', value: 'Sales', optionFor: 'department',
            instanceId: 'sales-option-first', availableActions: ['click'] },
        ...Array.from({ length: 250 }, (_, index) => ({
            tagName: 'button', accessibleName: 'Header', instanceId: `header-action-${index}`, availableActions: ['click'],
        })),
        { tagName: 'div', role: 'option', accessibleName: 'Sales', value: 'Sales', optionFor: 'department',
            instanceId: 'sales-option-last', availableActions: ['click'] },
    ]));

    expect(decision).not.toMatchObject({ kind: 'actions', decisionOrigin: 'code' });
    expect(evaluate).toHaveBeenCalled();
});

it('reads a prefilled earlier intent from the background before dispatching one exact portal option', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set title and department',
        values: [
            { id: 'v-title', revision: 1, value: 'Client visit', source: 'user-request' },
            { id: 'v-department', revision: 1, value: 'Finance', source: 'user-request' },
        ],
        goals: [{
            id: 'g-header', outcome: 'Header matches the request', objectRef: 'Header',
            dependsOn: [], valueRefs: ['v-title', 'v-department'], completion: 'field_state', hints: [],
            fieldIntents: [
                { id: 'i-title', meaning: 'Title', valueRef: 'v-title' },
                { id: 'i-department', meaning: 'Department', valueRef: 'v-department' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Set header', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (): Promise<JevResponse> => { throw new Error('JEV must not be called'); });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    const decision = await controller.next(page(1, [
        { accessibleName: 'Title', value: 'Client visit', parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'header' } },
        { role: 'combobox', accessibleName: 'Department', value: '',
            control: { id: 'department', label: 'Department', value: '' },
            state: { readOnly: true, expanded: true }, availableActions: ['click'] },
        { tagName: 'div', role: 'listbox', accessibleName: 'Department choices', availableActions: [] },
        { tagName: 'div', role: 'option', accessibleName: 'Finance', value: 'Finance', optionFor: 'department',
            parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'e2' },
            availableActions: ['click'] },
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'header' }, tagName: 'form', accessibleName: 'Header', availableActions: [] },
    ]));

    expect(decision).toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'e3' } } }],
    });
    expect(evaluate).not.toHaveBeenCalled();
});

it('keeps the A-only intent fast path behind Action Gate authorization', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set department',
        values: [{ id: 'v-department', revision: 1, value: 'Finance', source: 'user-request' }],
        goals: [{
            id: 'g-header', outcome: 'Department matches', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-department'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-department', meaning: 'Department', valueRef: 'v-department' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set department', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (): Promise<JevResponse> => { throw new Error('Dispatch JEV must not be called'); });
    const gateEvaluate = vi.fn(async (): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 12, output_tokens: 1 },
        answers: {
            repeat_judgment: choiceAnswer('needed', { needed: 1, redundant: 0, uncertain: 0 }),
            risk_judgment: choiceAnswer('authorization_needed', { ordinary: 0, authorization_needed: 1, uncertain: 0 }),
        },
    }));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
        actionGate: new JevActionGate({ evaluate: gateEvaluate }),
    });

    await expect(controller.next(page(1, [
        { role: 'combobox', accessibleName: 'Department', value: '',
            state: { readOnly: true, expanded: false }, availableActions: ['click'] },
        { tagName: 'a', accessibleName: 'Unrelated navigation', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'authorize', operationId: 'g-header' });
    expect(evaluate).not.toHaveBeenCalled();
    expect(gateEvaluate).toHaveBeenCalledOnce();
});

it('does not use the intent fast path for dispatch shape B', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set department',
        values: [{ id: 'v-department', revision: 1, value: 'Finance', source: 'user-request' }],
        goals: [{
            id: 'g-header', outcome: 'Department matches', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-department'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-department', meaning: 'Department', valueRef: 'v-department' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set department', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (questionId, criteria) =>
        questionId === 'operation_capability' ? 'click' : Object.keys(criteria).find(key => key.startsWith('c'))!));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request, dispatchShape: 'B',
    });

    await expect(controller.next(page(1, [
        { role: 'combobox', accessibleName: 'Department', value: '',
            state: { readOnly: true, expanded: false }, availableActions: ['click'] },
        { tagName: 'a', accessibleName: 'Unrelated navigation', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'actions', decisionOrigin: 'jev' });
    expect(evaluate).toHaveBeenCalledTimes(2);
});

it('keeps feasibility when distinct intents target the same sent control', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set the profile name',
        values: [
            { id: 'v-short', revision: 1, value: 'Alice', source: 'user-request' },
            { id: 'v-long', revision: 1, value: 'Bob', source: 'user-request' },
        ],
        goals: [{
            id: 'g-profile', outcome: 'Profile name is set', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-short', 'v-long'], hints: [],
            fieldIntents: [
                { id: 'i-short', meaning: 'Name', valueRef: 'v-short' },
                { id: 'i-long', meaning: 'Profile Name', valueRef: 'v-long' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Set profile name', goalIds: ['g-profile'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    let request: JevRequest | undefined;
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async input => {
            request = structuredClone(input);
            return result(input, () => 'c0');
        },
        taskInput: material.request,
    });

    await controller.next(page(1, [{ accessibleName: 'Name', value: '' }]));

    expect(Object.keys(request!.questions)).toEqual(['feasible_c0', 'feasible_c1']);
});

it('keeps A and B initial evidence identical while asking separate decision stages', async () => {
    const material: TaskMaterial = {
        version: 1,
        request: 'Fill Name, choose Department, then Save',
        values: [
            { id: 'v-name', revision: 1, value: 'Alice', source: 'user-request' },
            { id: 'v-profile-name', revision: 1, value: 'Alicia', source: 'user-request' },
            { id: 'v-department', revision: 1, value: 'Finance', source: 'user-request' },
        ],
        goals: [{
            id: 'g-profile', outcome: 'Profile is filled and saved', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-name', 'v-profile-name', 'v-department'], hints: ['Save'],
            fieldIntents: [
                { id: 'i-name', meaning: 'Name', valueRef: 'v-name' },
                { id: 'i-profile-name', meaning: 'Profile Name', valueRef: 'v-profile-name' },
                { id: 'i-department', meaning: 'Department', valueRef: 'v-department' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Update profile', goalIds: ['g-profile'], gapIds: [] }],
    };
    const observation = page(1, [
        { accessibleName: 'Name', value: '' },
        { tagName: 'select', accessibleName: 'Department', value: '', availableActions: ['select'], choices: [{ value: 'Finance', text: 'Finance', disabled: false }] },
        { tagName: 'button', accessibleName: 'Save', availableActions: ['click'] },
    ]);
    const requests = new Map<'A' | 'B', JevRequest>();
    const decisions = new Map<'A' | 'B', Awaited<ReturnType<JevFillController['next']>>>();

    for (const dispatchShape of ['A', 'B'] as const) {
        const state = createJevControllerState();
        state.material = structuredClone(material);
        state.taskInput = material.request;
        state.planFactsVersion = state.factsVersion;
        const evaluate = vi.fn(async (request: JevRequest) => {
            if (!requests.has(dispatchShape)) requests.set(dispatchShape, structuredClone(request));
            return result(request, (questionId, criteria) => {
                if (questionId === 'operation_capability') return 'input';
                if (questionId === 'target_input') return Object.keys(criteria).find(key => key.startsWith('c'))!;
                if (questionId.startsWith('target_')) return 'none';
                return Object.entries(criteria).find(([, raw]) => raw.includes('"action":"input"'))?.[0] ?? Object.keys(criteria)[0]!;
            });
        });
        const controller = new JevFillController({ state, model: materialPlanner().model, evaluate, taskInput: material.request, dispatchShape });
        decisions.set(dispatchShape, await controller.next(observation));
    }

    const requestA = requests.get('A')!;
    const requestB = requests.get('B')!;
    expect(Object.keys(requestA.questions).every(id => id.startsWith('feasible_'))).toBe(true);
    expect(Object.keys(requestB.questions)).toEqual(['operation_capability']);
    const normalizeState = (request: JevRequest) => {
        const state = request.state as Record<string, unknown> & { projection: Record<string, unknown> };
        return { ...state, projection: { ...state.projection, inputBytes: 0 } };
    };
    expect(normalizeState(requestB)).toEqual(normalizeState(requestA));
    expect(decisions.get('A')).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'input', value: 'Alice' } }] });
    expect(decisions.get('B')).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'input', value: 'Alice' } }] });
});

it('B requests capability first and only then requests its target', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = {
        ...p.material,
        request: 'Set Name to Alice or open Save when appropriate',
        values: [{ id: 'v-name', revision: 1, value: 'Alice', source: 'user-request' }],
        goals: [{
            id: 'g-profile', outcome: 'Profile has name Alice', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-name'], hints: ['Save'], fieldIntents: [{ id: 'i-name', meaning: 'Name', valueRef: 'v-name' }],
        }],
        coverage: [{ requirement: 'Update profile', goalIds: ['g-profile'], gapIds: [] }],
    };
    state.taskInput = state.material.request;
    state.planFactsVersion = state.factsVersion;
    const evaluate = vi.fn(async (request: JevRequest) => {
        expect(Object.keys(request.questions)).toEqual([request.questions.operation_capability ? 'operation_capability' : 'target_input']);
        return result(request, (key, criteria) => key === 'operation_capability' ? 'input' : Object.keys(criteria).find(id => id.startsWith('c'))!);
    });
    const controller = new JevFillController({ state, model: p.model, evaluate, taskInput: state.material.request, dispatchShape: 'B' });

    await expect(controller.next(page(1, [
        { accessibleName: 'Name', value: '' },
        { tagName: 'button', accessibleName: 'Save', availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'actions', actions: [{ action: { type: 'input', target: { elementId: 'e0' }, value: 'Alice' } }],
    });
});

it.each([
    ['readonly dropdown opener', [
        { role: 'combobox', accessibleName: 'Department', value: '', control: { id: 'department', label: 'Department', value: '' }, state: { readOnly: true, expanded: false }, availableActions: ['click'] },
    ], 'e0'],
    ['owned menu item', [
        { role: 'combobox', accessibleName: 'Department', value: '', control: { id: 'department', label: 'Department', value: '' }, state: { readOnly: true, expanded: true }, availableActions: ['click'] },
        { tagName: 'li', role: 'menuitem', accessibleName: 'Finance', optionFor: 'department', availableActions: ['click'] },
    ], 'e1'],
] as const)('B dispatches the selected click target for a %s', async (_case, elements, expectedElementId) => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = {
        ...p.material,
        request: 'Choose Department Finance',
        values: [{ id: 'v-department', revision: 1, value: 'Finance', source: 'user-request' }],
        goals: [{
            id: 'g-department', outcome: 'Department is Finance', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-department'], hints: [], fieldIntents: [{ id: 'i-department', meaning: 'Department', valueRef: 'v-department' }],
        }],
        coverage: [{ requirement: 'Choose Department', goalIds: ['g-department'], gapIds: [] }],
    };
    state.taskInput = state.material.request;
    state.planFactsVersion = state.factsVersion;
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (questionId, criteria) =>
        questionId === 'operation_capability' ? 'click' : Object.keys(criteria).find(key => key.startsWith('c'))!));
    const controller = new JevFillController({ state, model: p.model, evaluate, taskInput: state.material.request, dispatchShape: 'B' });

    await expect(controller.next(page(1, [...elements]))).resolves.toMatchObject({
        kind: 'actions', actions: [{ action: { type: 'click', target: { elementId: expectedElementId } } }],
    });
    expect(evaluate.mock.calls.map(([r]) => Object.keys(r.questions))).toEqual([['operation_capability'], ['target_click']]);
});

it('B rejects a close target probability and records shape, questions, input tokens and latency', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = {
        ...p.material,
        request: 'Set Name Alice',
        values: [{ id: 'v-name', revision: 1, value: 'Alice', source: 'user-request' }],
        goals: [{
            id: 'g-name', outcome: 'Name is Alice', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-name'], hints: [], fieldIntents: [{ id: 'i-name', meaning: 'Name', valueRef: 'v-name' }],
        }],
        coverage: [{ requirement: 'Set Name', goalIds: ['g-name'], gapIds: [] }],
    };
    state.taskInput = state.material.request;
    state.planFactsVersion = state.factsVersion;
    const diagnostics: JevDiagnostic[] = [];
    const evaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => {
        if (request.questions.operation_capability) return result(request, () => 'input');
        const choice = Object.keys(request.questions.target_input!.criteria!).find(key => key.startsWith('c'))!;
        return { model: 'jev-1.13.0', usage: { input_tokens: 47, output_tokens: 3 }, answers: {
            target_input: choiceAnswer(choice, { [choice]: .55, none: .45 }),
        } };
    });
    const controller = new JevFillController({
        state, model: p.model, evaluate, taskInput: state.material.request, dispatchShape: 'B',
        onDiagnostic: diagnostic => diagnostics.push(diagnostic),
    });

    await expect(controller.next(page(1, [{ accessibleName: 'Name', value: '' }]))).resolves.toMatchObject({
        kind: 'fallback', reasonCode: 'LOW_CONFIDENCE',
    });
    expect(diagnostics).toContainEqual(expect.objectContaining({
        event: 'jev.decide.completed',
        details: expect.objectContaining({ dispatchShape: 'B', questionCount: 1, inputTokens: 47, providerDurationMs: expect.any(Number) }),
    }));
});

it('adopts the selected complete action when choices are close but applicability is independently strong', async () => {
    const p = materialPlanner();
    const evaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 30, output_tokens: 2 },
        answers: request.questions.next_action ? {
            next_action: choiceAnswer('c0', { c0: .55, c1: .45 }),
        } : Object.fromEntries(Object.keys(request.questions).map(id => [id, choiceAnswer('yes', { yes: .95, no: .05 })])),
    }));
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: p.material.request });

    await expect(controller.next(page(1, [
        { tagName: 'button', accessibleName: '新建费用', availableActions: ['click'] },
        { tagName: 'button', accessibleName: '查看费用', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'actions', actions: [{ action: { target: { elementId: 'e0' } } }] });
});

it.each([
    ['low applicability confidence', {
        next_action: choiceAnswer('c0', { c0: .9, c1: .1 }),
        candidate_feasible: choiceAnswer('c0', { c0: .6, c1: .25, none: .15 }),
    }, 'fallback'],
    ['applicability denied', {
        next_action: choiceAnswer('c0', { c0: .9, c1: .1 }),
        candidate_feasible: choiceAnswer('none', { c0: .03, c1: .02, none: .95 }),
    }, 'need_patch'],
    ['applicability missing', {
        next_action: choiceAnswer('c0', { c0: .9, c1: .1 }),
    }, 'fallback'],
] as const)('does not dispatch when %s', async (_case, answers, expectedKind) => {
    const p = materialPlanner();
    const evaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 30, output_tokens: 2 }, answers: _case === 'applicability missing' ? {} : Object.fromEntries(Object.keys(request.questions).map(id => [id,
            _case === 'applicability denied' ? choiceAnswer('no', { no: .95, yes: .05 }) : choiceAnswer('yes', { yes: .6, no: .4 })])),
    }));
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: p.material.request });

    await expect(controller.next(page(1, [
        { tagName: 'button', accessibleName: '新建费用', availableActions: ['click'] },
        { tagName: 'button', accessibleName: '查看费用', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: expectedKind });
});

it('does not accept a ranked candidate that failed its own applicability', async () => {
    const p = materialPlanner();
    const evaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 30, output_tokens: 2 }, answers: request.questions.next_action ? { next_action: choiceAnswer('c0', { c0: 1 }) } : Object.fromEntries(Object.keys(request.questions).map(id => [id,
            id === 'feasible_c0' ? choiceAnswer('no', { no: .95, yes: .05 }) : choiceAnswer('yes', { yes: .95, no: .05 })])),
    }));
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: p.material.request });

    await expect(controller.next(page(1, [
        { tagName: 'button', accessibleName: '新建费用', availableActions: ['click'] },
        { tagName: 'button', accessibleName: '查看费用', availableActions: ['click'] },
        { tagName: 'button', accessibleName: '编辑费用', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'fallback', reasonCode: 'PROVIDER_MALFORMED_RESPONSE' });
});

it('classifies low dispatch confidence without handing execution to ReAct', async () => {
    const p = materialPlanner();
    const evaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 30, output_tokens: 2 }, answers: Object.fromEntries(Object.keys(request.questions).map(id => [id, choiceAnswer('yes', { yes: .6, no: .4 })])),
    }));
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: p.material.request });

    await expect(controller.next(page(1, [
        { tagName: 'button', accessibleName: '新建费用', availableActions: ['click'] },
        { tagName: 'button', accessibleName: '查看费用', availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'fallback',
        stop: { kind: 'need_observation', reason: 'LOW_CONFIDENCE' },
    });
});

it('classifies material and missing-surface stops for their own recovery loops', async () => {
    const missingIntent = materialPlanner();
    missingIntent.material.goals = missingIntent.material.goals.map(({ fieldIntents: _ignored, ...goal }) => goal) as typeof missingIntent.material.goals;
    const materialController = new JevFillController({
        model: missingIntent.model,
        evaluate: vi.fn(async request => result(request, () => 'c0')),
        taskInput: missingIntent.material.request,
    });
    await expect(materialController.next(page(1, [{ accessibleName: '金额', value: '' }]))).resolves.toMatchObject({
        stop: { kind: 'need_material', goalId: 'g-first', missing: ['MATERIAL_INTENT_MISSING'] },
    });

    const missingSurface = materialPlanner();
    const surfaceController = new JevFillController({
        model: missingSurface.model,
        evaluate: vi.fn(async request => result(request, () => 'c0')),
        taskInput: missingSurface.material.request,
    });
    await expect(surfaceController.next(page(1, []))).resolves.toMatchObject({
        stop: { kind: 'need_observation', reason: 'MISSING_SURFACE' },
    });
});

it('bounds repeated missing-surface observation requests and resets when evidence changes', async () => {
    const p = materialPlanner();
    const material: TaskMaterial = structuredClone(p.material);
    material.gaps.push({
        id: 'gap-surface', goalIds: ['g-first'], kind: 'page_evidence', detail: 'Required surface is not visible',
    });
    material.coverage[0]!.gapIds.push('gap-surface');
    const state = createJevControllerState();
    state.material = material;
    state.taskInput = material.request;
    state.planFactsVersion = state.factsVersion;
    const controller = new JevFillController({
        state, model: p.model, evaluate: vi.fn(), taskInput: material.request,
    });

    const unchanged = (revision: number) => page(revision, [
        { tagName: 'input', accessibleName: 'Stable live evidence', value: '', availableActions: ['input'] },
    ]);
    await expect(controller.next(unchanged(1))).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'MISSING_SURFACE',
        stop: { kind: 'need_observation', reason: 'MISSING_SURFACE' },
    });
    await expect(controller.next(unchanged(2))).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'MISSING_SURFACE_STALLED',
        stop: { kind: 'protocol_error', reason: 'MISSING_SURFACE_STALLED' },
    });
    await expect(controller.next(page(3, [
        { tagName: 'input', accessibleName: 'Changed live evidence', value: '', availableActions: ['input'] },
    ]))).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'MISSING_SURFACE',
        stop: { kind: 'need_observation', reason: 'MISSING_SURFACE' },
    });
});

it.each([
    ['plan', 'need_material'],
    ['generated_value', 'need_material'],
    ['page_evidence', 'need_observation'],
] as const)('routes a %s gap by its source instead of asking the user', async (kind, stopKind) => {
    const p = materialPlanner();
    const material: TaskMaterial = structuredClone(p.material);
    material.gaps.push({
        id: `gap-${kind}`, goalIds: ['g-first'], kind, detail: `${kind} gap`,
        question: { text: 'This question must not be shown to the user', options: [{ id: 'known', label: 'Known value' }] },
    });
    material.coverage[0]!.gapIds.push(`gap-${kind}`);
    const state = createJevControllerState();
    state.material = material;
    state.taskInput = material.request;
    state.planFactsVersion = state.factsVersion;
    const controller = new JevFillController({
        state, model: p.model, evaluate: vi.fn(async request => result(request, () => 'c0')),
        taskInput: material.request,
    });

    const decision = await controller.next(page(1, [{ accessibleName: '金额', value: '' }]));

    expect(decision.kind).not.toBe('ask_user');
    expect(decision).toMatchObject(stopKind === 'need_material'
        ? { kind: 'need_patch', reasonCode: 'MATERIAL_GAP', stop: { kind: 'need_material' } }
        : { kind: 'actions', actions: [{ action: { type: 'input', value: '553' } }] });
});

it('keeps user-fact question choices when asking the user', async () => {
    const p = materialPlanner();
    const material: TaskMaterial = structuredClone(p.material);
    material.gaps.push({
        id: 'gap-user-fact', goalIds: ['g-first'], kind: 'user_fact', detail: 'Need a user choice',
        question: { text: 'Which amount?', options: [{ id: 'first', label: 'Use 553' }] },
    });
    material.coverage[0]!.gapIds.push('gap-user-fact');
    const state = createJevControllerState();
    state.material = material;
    state.taskInput = material.request;
    state.planFactsVersion = state.factsVersion;
    const controller = new JevFillController({ state, model: p.model, evaluate: vi.fn(), taskInput: material.request });

    await expect(controller.next(page(1, [{ accessibleName: '金额', value: '' }]))).resolves.toMatchObject({
        kind: 'ask_user', questionId: 'gap-user-fact', question: 'Which amount?',
        options: [{ id: 'first', label: 'Use 553' }], allowFreeText: false,
    });
});

it('reconciles sent-unknown before retrying and only redispatches when the effect is absent', async () => {
    const make = () => {
        const material: TaskMaterial = {
            version: 1, request: 'Set Region to North',
            values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
            goals: [{
                id: 'g-region', outcome: 'Region is North', objectRef: 'profile', dependsOn: [],
                valueRefs: ['v-region'], completion: 'field_state', hints: [],
                fieldIntents: [{ id: 'intent-region', meaning: 'Region', valueRef: 'v-region' }],
            }],
            gaps: [], coverage: [{ requirement: 'Set Region to North', goalIds: ['g-region'], gapIds: [] }],
        };
        const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
        return new JevFillController({
            model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
            evaluate: async request => result(request, () => 'c0'), taskInput: material.request,
        });
    };

    const occurred = make();
    expect((await occurred.next(page(1, [{ accessibleName: 'Region', value: '' }]))).kind).toBe('actions');
    occurred.noteActionResult({ status: 'uncertain', effect: 'not-observed' });
    const reconciled = await occurred.next(page(2, [{ accessibleName: 'Region', value: 'North' }]));
    expect(reconciled.kind).not.toBe('actions');

    const absent = make();
    expect((await absent.next(page(1, [{ accessibleName: 'Region', value: '' }]))).kind).toBe('actions');
    absent.noteActionResult({ status: 'uncertain', effect: 'not-observed' });
    expect(await absent.next(page(2, [{ accessibleName: 'Region', value: '' }]))).toMatchObject({ kind: 'actions' });
});

it.each(['changed', 'unchanged', 'next-action', 'remounted', 'intervening', 'retry-remounted', 'other-owner', 'owner-readback-changed', 'different-ancestor', 'target-label-changed', 'remounted-owner'] as const)(
    'does not replay an unresolved structural action after %s readback', async variant => {
        const state = createJevControllerState();
        state.material = validateTaskMaterial({ version: 1, request: 'Start a new entry', values: [],
            goals: [{ id: 'entry', outcome: 'A new entry is created', objectRef: 'new entry',
                dependsOn: [], valueRefs: [], hints: [], completion: 'object_state' }],
            gaps: [], coverage: [{ requirement: 'Create one entry', goalIds: ['entry'], gapIds: [] }],
        });
        state.taskInput = state.material.request; state.planFactsVersion = 0;
        let controller = new JevFillController({ state, model: {} as BaseChatModel, taskInput: state.material.request,
            evaluate: async request => result(request, key => key === 'readback_matches_goal' ? 'no' : 'c0'),
        });
        const before = page(1, [{ instanceId: 'create', tagName: 'button', accessibleName: 'Create entry', availableActions: ['click'] }]);
        if (['other-owner', 'owner-readback-changed', 'different-ancestor', 'remounted-owner'].includes(variant)) {
            before.elements[0]!.parentHandle = { ...before.elements[0]!.handle, elementId: 'owner' };
            before.elements.push({ handle: before.elements[0]!.parentHandle, tagName: 'form', role: 'form', accessibleName: 'Workspace A', availableActions: [] });
        }
        if (['owner-readback-changed', 'different-ancestor', 'remounted-owner'].includes(variant)) {
            const section = { ...before.elements[0]!.handle, elementId: 'section' };
            before.elements.push({ handle: section, instanceId: 'section-a', parentHandle: before.elements[0]!.parentHandle,
                tagName: 'section', accessibleName: 'Details', rowContext: 'Items 0', availableActions: [] });
            before.elements[0]!.parentHandle = section;
        }
        before.content = 'Entries: 0';
        expect((await controller.next(before)).kind).toBe('actions');
        controller.noteActionResult({ status: 'uncertain' });
        if (variant === 'retry-remounted') {
            state.retryRequested = true;
            controller = new JevFillController({ state, model: {} as BaseChatModel, taskInput: state.taskInput,
                evaluate: async request => result(request, key => key === 'readback_matches_goal' ? 'no' : 'c0') });
        }
        if (variant === 'intervening') {
            const between = page(2, [{ instanceId: 'edit', tagName: 'button', accessibleName: 'Edit details', availableActions: ['click'] }]);
            between.content = 'Entries: 1';
            expect((await controller.next(between)).kind).toBe('actions');
            controller.noteActionResult({ status: 'succeeded', effect: 'not-observed' });
        }
        const after = page(3, [{ instanceId: variant === 'next-action' ? 'edit' : variant.includes('remounted') ? 'new-create' : 'create', tagName: 'button',
            accessibleName: variant === 'next-action' ? 'Edit details' : variant === 'target-label-changed' ? 'Create another entry' : 'Create entry', availableActions: ['click'] }]);
        if (['other-owner', 'owner-readback-changed', 'different-ancestor', 'remounted-owner'].includes(variant)) {
            after.elements[0]!.parentHandle = { ...after.elements[0]!.handle, elementId: 'owner' };
            after.elements.push({ handle: after.elements[0]!.parentHandle, tagName: 'form', role: 'form', accessibleName: ['owner-readback-changed', 'remounted-owner'].includes(variant) ? 'Workspace A' : 'Workspace B', availableActions: [] });
        }
        if (['owner-readback-changed', 'different-ancestor', 'remounted-owner'].includes(variant)) {
            const section = { ...after.elements[0]!.handle, elementId: 'section' };
            after.elements.push({ handle: section, instanceId: ['different-ancestor', 'remounted-owner'].includes(variant) ? 'section-b' : 'section-a',
                parentHandle: after.elements[0]!.parentHandle, tagName: 'section', accessibleName: 'Details', rowContext: 'Items 1', availableActions: [] });
            after.elements[0]!.parentHandle = section;
        }
        after.content = variant === 'unchanged' ? before.content : 'Entries: 1 updated';
        const decision = await controller.next(after);
        if (variant === 'next-action' || variant === 'other-owner' || variant === 'different-ancestor') {
            expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'click' } }] });
        } else {
            expect(decision).toMatchObject({ kind: 'need_patch', reasonCode: 'RESULT_UNKNOWN', stop: { kind: 'need_observation' } });
        }
        expect(state.completed.has('entry')).toBe(false);
    },
);

it('reobserves a stale material dispatch before allowing a fresh request', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set Region to North',
        values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
        goals: [{
            id: 'g-region', outcome: 'Region is North', objectRef: 'profile', dependsOn: [],
            valueRefs: ['v-region'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'intent-region', meaning: 'Region', valueRef: 'v-region' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set Region to North', goalIds: ['g-region'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => result(request, () => 'c0'), taskInput: material.request,
    });

    expect((await controller.next(page(1, [{ accessibleName: 'Region', value: '' }]))).kind).toBe('actions');
    controller.noteActionResult({ status: 'stale', effect: 'not-observed' });
    await expect(controller.next(page(2, [{ accessibleName: 'Region', value: '' }]))).resolves.toMatchObject({
        stop: { kind: 'need_observation', reason: 'STALE_BINDING' },
    });
    await expect(controller.next(page(3, [{ accessibleName: 'Region', value: '' }]))).resolves.toMatchObject({ kind: 'actions' });
});

it('offers only intent-coupled target-value actions instead of a field-value cross product', async () => {
    const material = {
        version: 1, request: 'Set the record name and amount',
        values: [
            { id: 'v-name', revision: 1, value: 'Train', source: 'user-request' },
            { id: 'v-amount', revision: 1, value: '553', source: 'user-request' },
        ],
        goals: [{
            id: 'g-record', outcome: 'The record name is Train and amount is 553', objectRef: 'record',
            dependsOn: [], valueRefs: ['v-name', 'v-amount'], fieldIntents: [
                { id: 'intent-name', meaning: 'Name', valueRef: 'v-name' },
                { id: 'intent-amount', meaning: 'Amount', valueRef: 'v-amount' },
            ], hints: [],
        }],
        gaps: [], coverage: [{ requirement: 'Set the record', goalIds: ['g-record'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn();
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        { accessibleName: 'Name', value: '' },
        { accessibleName: 'Amount', inputType: 'number', value: '' },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', target: { elementId: 'e0' }, value: 'Train' } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(2, [
        { accessibleName: 'Name', value: 'Train' },
        { accessibleName: 'Amount', inputType: 'number', value: '' },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', target: { elementId: 'e1' }, value: '553' } }],
    });
    expect(evaluate).not.toHaveBeenCalled();
});

it('offers explicit intent actions for prefilled native fields without including unrelated fields', async () => {
    const material = {
        version: 1, request: 'Set Region to North and Name to New',
        values: [
            { id: 'v-region', revision: 1, value: 'North', source: 'user-request' },
            { id: 'v-name', revision: 1, value: 'New', source: 'user-request' },
        ],
        goals: [{
            id: 'g-profile', outcome: 'Region is North and Name is New', objectRef: 'profile',
            dependsOn: [], valueRefs: ['v-region', 'v-name'], fieldIntents: [
                { id: 'intent-region', meaning: 'Region', valueRef: 'v-region' },
                { id: 'intent-name', meaning: 'Name', valueRef: 'v-name' },
            ], hints: [],
        }],
        gaps: [], coverage: [{ requirement: 'Update profile', goalIds: ['g-profile'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn();
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate,
        taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        {
            tagName: 'select', accessibleName: 'Region', value: 'South', availableActions: ['select'],
            choices: [{ value: 'South', text: 'South', disabled: false }, { value: 'North', text: 'North', disabled: false }],
        },
        { accessibleName: 'Name', value: 'Old' },
        { accessibleName: 'Notes', value: 'Untouched' },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'select', target: { elementId: 'e0' }, value: 'North' } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(2, [
        {
            tagName: 'select', accessibleName: 'Region', value: 'North', availableActions: ['select'],
            choices: [{ value: 'South', text: 'South', disabled: false }, { value: 'North', text: 'North', disabled: false }],
        },
        { accessibleName: 'Name', value: 'Old' },
        { accessibleName: 'Notes', value: 'Untouched' },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', target: { elementId: 'e1' }, value: 'New' } }],
    });
    expect(evaluate).not.toHaveBeenCalled();
});

it('couples a portal option to its readonly owner, prepared value, and observable readback', async () => {
    const material = {
        version: 1, request: 'Set department to Finance',
        values: [{ id: 'v-department', revision: 1, value: 'Finance', source: 'user-request' }],
        goals: [{ id: 'g-department', outcome: 'Department is Finance', objectRef: 'profile', dependsOn: [], valueRefs: ['v-department'],
            fieldIntents: [{ id: 'intent-department', meaning: 'Department', valueRef: 'v-department' }], hints: [], completion: 'field_state' as const }],
        gaps: [], coverage: [{ requirement: 'Set department', goalIds: ['g-department'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn();
    const controller = new JevFillController({ state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel, evaluate, taskInput: material.request });
    const owner = (revision: number, value: string, expanded: boolean) => ({
        handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'department' },
        instanceId: 'department-instance', tagName: 'input', role: 'combobox', accessibleName: 'Department', value,
        state: { readOnly: true, expanded }, control: { id: 'department', label: 'Department' }, availableActions: ['click'],
    });

    const dispatched = await controller.next(page(1, [
        owner(1, '', true),
        { tagName: 'div', role: 'option', accessibleName: 'Sales', optionFor: 'department', availableActions: ['click'] },
        { tagName: 'div', role: 'option', accessibleName: 'Finance', optionFor: 'department', availableActions: ['click'] },
    ]));

    expect(dispatched).toMatchObject({ kind: 'actions', decisionOrigin: 'code', actions: [{ action: {
        type: 'click', target: { elementId: 'e2' }, expectedEffect: { kind: 'value', target: { elementId: 'department' }, equals: 'Finance' },
    } }] });
    expect(evaluate).not.toHaveBeenCalled();
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(2, [owner(2, 'Finance', false)]))).resolves.toMatchObject({ kind: 'complete' });
});

it('opens one relevant hierarchical option branch before selecting the exact prepared leaf', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set one hierarchical field',
        values: [{ id: 'v-choice', revision: 1, value: 'Alpha Delivery Project', source: 'user-request' }],
        goals: [{
            id: 'g-choice', outcome: 'The hierarchical field matches', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-choice'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-choice', meaning: 'Project', valueRef: 'v-choice' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set hierarchical field', goalIds: ['g-choice'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (): Promise<JevResponse> => { throw new Error('JEV must not be called'); });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });
    const owner = (revision: number) => ({
        handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'project' },
        instanceId: 'project-instance', role: 'combobox', accessibleName: 'Project', value: '',
        control: { id: 'project', label: 'Project', value: '' },
        state: { readOnly: true, expanded: true }, availableActions: ['click'],
    });

    await expect(controller.next(page(1, [
        owner(1),
        { tagName: 'div', role: 'listbox', accessibleName: 'Project choices', availableActions: [] },
        { tagName: 'div', role: 'menuitem', accessibleName: 'Alpha', value: 'Alpha', optionFor: 'project',
            state: { expanded: false }, availableActions: ['click'] },
        { tagName: 'div', role: 'menuitem', accessibleName: 'Gamma', value: 'Gamma', optionFor: 'project',
            state: { expanded: false }, availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'e2' } } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(2, [
        owner(2),
        { tagName: 'div', role: 'listbox', accessibleName: 'Project choices', availableActions: [] },
        { tagName: 'div', role: 'option', accessibleName: 'Alpha Delivery Project', value: 'Alpha Delivery Project',
            optionFor: 'project', availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'e2' } } }],
    });
    expect(evaluate).not.toHaveBeenCalled();
});

it('uses JEV for a relevant owned menu branch when the live protocol has no expanded state', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set one hierarchical field',
        values: [{ id: 'v-choice', revision: 1, value: 'Alpha Delivery Project', source: 'user-request' }],
        goals: [{
            id: 'g-choice', outcome: 'The hierarchical field matches', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-choice'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-choice', meaning: 'Project', valueRef: 'v-choice' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set hierarchical field', goalIds: ['g-choice'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_questionId, criteria) =>
        Object.keys(criteria).find(key => key.startsWith('c')) ?? 'none'));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });
    const owner = (revision: number) => ({
        handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'project' },
        instanceId: 'project-instance', role: 'combobox', accessibleName: 'Project', value: '',
        control: { id: 'project', label: 'Project', value: '' },
        state: { readOnly: true, expanded: true }, availableActions: ['click'],
    });

    await expect(controller.next(page(1, [
        owner(1),
        { tagName: 'li', role: 'menuitemcheckbox', accessibleName: 'Alpha', value: 'Alpha',
            optionFor: 'project', state: { checked: false }, availableActions: ['click'] },
        { tagName: 'li', role: 'menuitemcheckbox', accessibleName: 'Gamma', value: 'Gamma',
            optionFor: 'project', state: { checked: false }, availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'jev',
        actions: [{ action: { type: 'click', target: { elementId: 'e1' } } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(2, [
        owner(2),
        { tagName: 'li', role: 'menuitemcheckbox', accessibleName: 'Alpha Delivery Project',
            value: 'Alpha Delivery Project', optionFor: 'project', state: { checked: false }, availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'e1' } } }],
    });
    expect(evaluate).toHaveBeenCalledOnce();
});

it('accepts an exact owned menu leaf from the final segment of a fresh hierarchical owner value', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set project and currency',
        values: [
            { id: 'v-project', revision: 1, value: 'Alpha Delivery Project', source: 'user-request' },
            { id: 'v-currency', revision: 1, value: 'CNY', source: 'user-request' },
        ],
        goals: [{
            id: 'g-header', outcome: 'Project and currency match', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-project', 'v-currency'], completion: 'field_state', hints: [],
            fieldIntents: [
                { id: 'i-project', meaning: 'Project selector', valueRef: 'v-project' },
                { id: 'i-currency', meaning: 'Currency', valueRef: 'v-currency' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Set header', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (): Promise<JevResponse> => { throw new Error('JEV must not be called'); });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });
    const project = (revision: number, value: string, expanded: boolean) => ({
        handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'project' },
        instanceId: 'project-instance', role: 'combobox', accessibleName: 'Project', value,
        control: { id: 'project', label: 'Project', value }, state: { readOnly: true, expanded }, availableActions: ['click'],
    });
    const currency = (value = '') => ({
        tagName: 'select', accessibleName: 'Currency', value, availableActions: ['select'],
        choices: [{ text: 'CNY', value: 'CNY', disabled: false }],
    });

    await expect(controller.next(page(1, [
        project(1, '', true),
        { tagName: 'li', role: 'menuitemcheckbox', accessibleName: 'Alpha Delivery Project',
            value: 'Alpha Delivery Project', optionFor: 'project', state: { checked: false }, availableActions: ['click'] },
        currency(),
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'e1' } } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'not-observed' });

    await expect(controller.next(page(2, [
        project(2, 'Alpha / Alpha Delivery Project', false), currency(),
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'select', target: { elementId: 'e1' }, value: 'CNY' } }],
    });
    expect(evaluate).not.toHaveBeenCalled();
});

it('accepts an exact owned menu leaf from a fresh exact owner value', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set department',
        values: [{ id: 'v-department', revision: 1, value: 'Presales', source: 'user-request' }],
        goals: [{
            id: 'g-department', outcome: 'Department matches', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-department'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-department', meaning: 'Department', valueRef: 'v-department' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set department', goalIds: ['g-department'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: material.request,
    });
    const owner = (revision: number, value: string, expanded: boolean) => ({
        handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'department' },
        instanceId: 'department-instance', role: 'combobox', accessibleName: 'Department', value,
        control: { id: 'department', label: 'Department', value }, state: { readOnly: true, expanded }, availableActions: ['click'],
    });

    await expect(controller.next(page(1, [
        owner(1, '', true),
        { tagName: 'li', role: 'menuitemcheckbox', accessibleName: 'Presales', value: 'Presales',
            optionFor: 'department', state: { checked: false }, availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'e1' } } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'not-observed' });
    await expect(controller.next(page(2, [owner(2, 'Presales', false)])))
        .resolves.toMatchObject({ kind: 'complete' });
});

it('completes a single-intent goal in the same fresh hierarchical readback turn', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set project',
        values: [{ id: 'v-project', revision: 1, value: 'Alpha Project', source: 'user-request' }],
        goals: [{
            id: 'g-project', outcome: 'Project matches', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-project'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-project', meaning: 'Project', valueRef: 'v-project' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set project', goalIds: ['g-project'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (): Promise<JevResponse> => { throw new Error('JEV must not be called'); });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });
    const owner = (revision: number, value: string, expanded: boolean) => ({
        handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'project' },
        instanceId: 'project-instance', role: 'combobox', accessibleName: 'Project', value,
        control: { id: 'project', label: 'Project', value }, state: { readOnly: true, expanded }, availableActions: ['click'],
    });
    await expect(controller.next(page(1, [
        owner(1, '', true),
        { tagName: 'li', role: 'menuitemcheckbox', accessibleName: 'Choice', value: 'Alpha Project',
            optionFor: 'project', state: { checked: false }, availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'actions', decisionOrigin: 'code' });
    controller.noteActionResult({ status: 'succeeded', effect: 'not-observed' });

    await expect(controller.next(page(2, [owner(2, 'Alpha / Alpha Project', false)])))
        .resolves.toMatchObject({ kind: 'complete' });
    expect(evaluate).not.toHaveBeenCalled();
});

it('does not accept a plain suffix as hierarchical exact-leaf readback', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set project',
        values: [{ id: 'v-project', revision: 1, value: 'Alpha Delivery Project', source: 'user-request' }],
        goals: [{
            id: 'g-project', outcome: 'Project matches', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-project'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-project', meaning: 'Project selector', valueRef: 'v-project' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set project', goalIds: ['g-project'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: material.request,
    });
    const project = (revision: number, value: string, expanded: boolean) => ({
        handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'project' },
        instanceId: 'project-instance', role: 'combobox', accessibleName: 'Project', value,
        control: { id: 'project', label: 'Project', value }, state: { readOnly: true, expanded }, availableActions: ['click'],
    });

    expect((await controller.next(page(1, [
        project(1, '', true),
        { tagName: 'li', role: 'menuitem', accessibleName: 'Alpha Delivery Project',
            value: 'Alpha Delivery Project', optionFor: 'project', availableActions: ['click'] },
    ]))).kind).toBe('actions');
    controller.noteActionResult({ status: 'succeeded', effect: 'not-observed' });
    await expect(controller.next(page(2, [
        project(2, 'Another Alpha Delivery Project', false),
    ]))).resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'POSTCONDITION_NOT_OBSERVED' });
});

it('gates a hierarchical branch and its later exact leaf as different semantic actions', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set one hierarchical field',
        values: [{ id: 'v-choice', revision: 1, value: 'Alpha Delivery Project', source: 'user-request' }],
        goals: [{
            id: 'g-choice', outcome: 'The hierarchical field matches', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-choice'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-choice', meaning: 'Project', valueRef: 'v-choice' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set hierarchical field', goalIds: ['g-choice'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (): Promise<JevResponse> => { throw new Error('dispatch JEV must not be called'); });
    const gateEvaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 12, output_tokens: 1 },
        answers: Object.fromEntries(Object.entries(request.questions).map(([id]) => [id, choiceAnswer(
            id === 'repeat_judgment' ? 'needed' : 'ordinary',
            id === 'repeat_judgment' ? { needed: 1, redundant: 0, uncertain: 0 } : { ordinary: 1, authorization_needed: 0, uncertain: 0 },
        )])),
    }));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request, actionGate: new JevActionGate({ evaluate: gateEvaluate }),
    });
    const owner = (revision: number) => ({
        handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'project' },
        instanceId: 'project-instance', role: 'combobox', accessibleName: 'Project', value: '',
        control: { id: 'project', label: 'Project', value: '' },
        state: { readOnly: true, expanded: true }, availableActions: ['click'],
    });

    await expect(controller.next(page(1, [owner(1), {
        tagName: 'li', role: 'menuitem', accessibleName: 'Alpha', value: 'Alpha', optionFor: 'project',
        state: { expanded: false }, availableActions: ['click'],
    }]))).resolves.toMatchObject({ kind: 'actions', decisionOrigin: 'code' });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(2, [owner(2), {
        tagName: 'li', role: 'option', accessibleName: 'Alpha Delivery Project', value: 'Alpha Delivery Project',
        optionFor: 'project', availableActions: ['click'],
    }]))).resolves.toMatchObject({ kind: 'actions', decisionOrigin: 'code' });

    expect(gateEvaluate).toHaveBeenCalledTimes(2);
    expect(gateEvaluate.mock.calls.map(([request]) =>
        (request.state as { previousExecution: unknown }).previousExecution)).toEqual([
        { dispatch: 'not-sent', effect: 'not-applicable', hasReadback: true },
        { dispatch: 'not-sent', effect: 'not-applicable', hasReadback: true },
    ]);
});

it('does not bind an owned hierarchical option when optionFor matches duplicate control ids', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set one hierarchical field',
        values: [{ id: 'v-choice', revision: 1, value: 'Alpha Delivery Project', source: 'user-request' }],
        goals: [{
            id: 'g-choice', outcome: 'The hierarchical field matches', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-choice'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-choice', meaning: 'Project', valueRef: 'v-choice' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set hierarchical field', goalIds: ['g-choice'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn();
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        { instanceId: 'project-primary', role: 'combobox', accessibleName: 'Project', value: '',
            control: { id: 'project', label: 'Project', value: '' }, state: { readOnly: true, expanded: true }, availableActions: ['click'] },
        { instanceId: 'project-secondary', role: 'combobox', accessibleName: 'Department', value: '',
            control: { id: 'project', label: 'Department', value: '' }, state: { readOnly: true, expanded: false }, availableActions: ['click'] },
        { tagName: 'li', role: 'menuitem', accessibleName: 'Alpha', value: 'Alpha', optionFor: 'project',
            state: { expanded: false }, availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'NO_CANDIDATE' });
    expect(evaluate).not.toHaveBeenCalled();
});

it('asks JEV to choose among multiple relevant hierarchical branches only', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set one hierarchical field',
        values: [{ id: 'v-choice', revision: 1, value: 'Alpha Beta Project', source: 'user-request' }],
        goals: [{
            id: 'g-choice', outcome: 'The hierarchical field matches', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-choice'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-choice', meaning: 'Project', valueRef: 'v-choice' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set hierarchical field', goalIds: ['g-choice'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    let request: JevRequest | undefined;
    const evaluate = vi.fn(async (input: JevRequest) => {
        request = structuredClone(input);
        return result(input, (_questionId, criteria) => Object.entries(criteria)
            .find(([, raw]) => raw !== 'No shown candidate safely applies to this goal'
                && JSON.parse(raw).label === 'Alpha Beta')?.[0] ?? 'none');
    });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        { role: 'combobox', accessibleName: 'Project', value: '',
            control: { id: 'project', label: 'Project', value: '' },
            state: { readOnly: true, expanded: true }, availableActions: ['click'] },
        { tagName: 'div', role: 'menuitem', accessibleName: 'Alpha', value: 'Alpha', optionFor: 'project',
            state: { expanded: false }, availableActions: ['click'] },
        { tagName: 'div', role: 'menuitem', accessibleName: 'Alpha Beta', value: 'Alpha Beta', optionFor: 'project',
            state: { expanded: false }, availableActions: ['click'] },
        { tagName: 'div', role: 'menuitem', accessibleName: 'Gamma', value: 'Gamma', optionFor: 'project',
            state: { expanded: false }, availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'jev',
        actions: [{ action: { type: 'click', target: { elementId: 'e2' } } }],
    });
    const labels = Object.values((request!.state as any).candidates).map((c: any) => c.label);
    expect(labels).toEqual(['Alpha', 'Alpha Beta']);
});

it('does not navigate an unrelated expandable hierarchical branch', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set one hierarchical field',
        values: [{ id: 'v-choice', revision: 1, value: 'Alpha Delivery Project', source: 'user-request' }],
        goals: [{
            id: 'g-choice', outcome: 'The hierarchical field matches', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-choice'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-choice', meaning: 'Project', valueRef: 'v-choice' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set hierarchical field', goalIds: ['g-choice'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn();
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        { role: 'combobox', accessibleName: 'Project', value: '',
            control: { id: 'project', label: 'Project', value: '' },
            state: { readOnly: true, expanded: true }, availableActions: ['click'] },
        { tagName: 'div', role: 'menuitem', accessibleName: 'Gamma', value: 'Gamma', optionFor: 'project',
            state: { expanded: false }, availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'NO_CANDIDATE' });
    expect(evaluate).not.toHaveBeenCalled();
});

it('keeps an exact active portal option attached to its journal-bound form control', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set title and department',
        values: [
            { id: 'v-title', revision: 1, value: 'Client visit', source: 'user-request' },
            { id: 'v-department', revision: 1, value: 'Finance', source: 'user-request' },
        ],
        goals: [{
            id: 'g-header', outcome: 'Header matches the request', objectRef: 'Header',
            dependsOn: [], valueRefs: ['v-title', 'v-department'], completion: 'field_state', hints: [],
            fieldIntents: [
                { id: 'i-title', meaning: 'Title', valueRef: 'v-title' },
                { id: 'i-department', meaning: 'Department', valueRef: 'v-department' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Set header', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (): Promise<JevResponse> => { throw new Error('JEV must not be called'); });
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'portal-run' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 3 });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, objectJournal: journal, taskInput: material.request,
    });
    const handle = (revision: number, elementId: string) => ({
        documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId,
    });
    const header = (revision: number) => ({
        handle: handle(revision, 'header-form'), instanceId: 'header-form-instance',
        tagName: 'form', role: 'form', accessibleName: 'Header', availableActions: [],
    });
    const title = (revision: number) => ({
        handle: handle(revision, 'title'), instanceId: 'title-instance', parentHandle: handle(revision, 'header-form'),
        accessibleName: 'Title', value: 'Client visit', availableActions: ['input'],
    });
    const department = (revision: number, expanded: boolean) => ({
        handle: handle(revision, 'department'), instanceId: 'department-instance', parentHandle: handle(revision, 'header-form'),
        role: 'combobox', accessibleName: 'Department', value: '',
        control: { id: 'department', label: 'Department', value: '' },
        state: { readOnly: true, expanded }, availableActions: ['click'],
    });

    await expect(controller.next(page(1, [header(1), title(1), department(1, false)]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'department' } } }],
    });
    expect(journal.objectBinding('g-header')).toBeDefined();
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    journal.recordObservation({ documentId: 'd', observationId: 'o2', pageRevision: 2, elementCount: 6 });

    await expect(controller.next(page(2, [
        header(2), title(2), department(2, true),
        { handle: handle(2, 'department-listbox'), instanceId: 'department-listbox-instance',
            tagName: 'div', role: 'listbox', accessibleName: 'Department choices', availableActions: [] },
        { handle: handle(2, 'finance-option'), instanceId: 'finance-option-instance',
            parentHandle: handle(2, 'department-listbox'), tagName: 'div', role: 'option',
            accessibleName: 'Finance', value: 'Finance', optionFor: 'department', availableActions: ['click'] },
        { handle: handle(2, 'unrelated-option'), instanceId: 'unrelated-option-instance',
            parentHandle: handle(2, 'department-listbox'), tagName: 'div', role: 'option',
            accessibleName: 'Finance', value: 'Finance', optionFor: 'other-control', availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'finance-option' } } }],
    });
    expect(evaluate).not.toHaveBeenCalled();
});

it('rebinds a dynamic form by stable owner instance before ambiguous mutable text fallbacks', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set header fields',
        values: [
            { id: 'v-title', revision: 1, value: 'Client visit', source: 'user-request' },
            { id: 'v-legal', revision: 1, value: 'Acme China', source: 'user-request' },
            { id: 'v-department', revision: 1, value: 'Sales', source: 'user-request' },
        ],
        goals: [{
            id: 'g-header', outcome: 'Header fields match', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-title', 'v-legal', 'v-department'], completion: 'field_state', hints: [],
            fieldIntents: [
                { id: 'i-title', meaning: 'Title', valueRef: 'v-title' },
                { id: 'i-legal', meaning: 'Legal Entity', valueRef: 'v-legal' },
                { id: 'i-department', meaning: 'Department', valueRef: 'v-department' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Set header', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (): Promise<JevResponse> => { throw new Error('JEV must not be called'); });
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'dynamic-owner' });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, objectJournal: journal, taskInput: material.request,
    });
    const handle = (revision: number, elementId: string) => ({
        documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId,
    });
    const form = (revision: number, accessibleName: string, instanceId = 'header-form-instance') => ({
        handle: handle(revision, instanceId), instanceId, tagName: 'form', role: 'form',
        accessibleName, availableActions: [],
    });
    const title = (revision: number, formId = 'header-form-instance') => ({
        handle: handle(revision, 'title'), parentHandle: handle(revision, formId),
        accessibleName: 'Title', value: 'Client visit', availableActions: ['input'],
    });
    const combo = (revision: number, id: string, label: string, value: string, expanded: boolean, formId = 'header-form-instance') => ({
        handle: handle(revision, id), parentHandle: handle(revision, formId), instanceId: `${id}-instance`,
        role: 'combobox', accessibleName: label, value, control: { id, label, value },
        state: { readOnly: true, expanded }, availableActions: ['click'],
    });

    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 4 });
    await expect(controller.next(page(1, [
        form(1, 'Header'), title(1), combo(1, 'legal', 'Legal Entity', '', false), combo(1, 'department', 'Department', '', false),
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'legal' } } }],
    });
    expect(journal.objectBinding('g-header')).toMatchObject({ ownerIdentity: expect.any(String) });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });

    journal.recordObservation({ documentId: 'd', observationId: 'o2', pageRevision: 2, elementCount: 5 });
    await expect(controller.next(page(2, [
        form(2, 'Header'), title(2), combo(2, 'legal', 'Legal Entity', '', true), combo(2, 'department', 'Department', '', false),
        { handle: handle(2, 'acme-option'), tagName: 'li', role: 'option', accessibleName: 'Acme China',
            value: 'Acme China', optionFor: 'legal', availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'acme-option' } } }],
    });
    controller.noteActionResult({ status: 'stale', effect: 'not-observed' });

    const changed = (revision: number) => page(revision, [
        form(revision, 'Header Acme China'), title(revision),
        combo(revision, 'legal-remounted', 'Legal Entity', 'Acme China', false),
        combo(revision, 'department', 'Department', '', false),
        form(revision, 'Header', 'other-form-instance'),
        { handle: handle(revision, 'other-copy'), parentHandle: handle(revision, 'other-form-instance'),
            tagName: 'div', accessibleName: 'Header copy', availableActions: [] },
    ]);
    journal.recordObservation({ documentId: 'd', observationId: 'o3', pageRevision: 3, elementCount: 6 });
    await expect(controller.next(changed(3))).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'STALE_BINDING', stop: { kind: 'need_observation' },
    });
    journal.recordObservation({ documentId: 'd', observationId: 'o4', pageRevision: 4, elementCount: 6 });
    await expect(controller.next(changed(4))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'department' } } }],
    });
    expect(evaluate).not.toHaveBeenCalled();
});

it.each([undefined, 'stable-owner-instance'])('never rebinds object evidence across documents (instance=%s)', async ownerInstanceId => {
    const material: TaskMaterial = {
        version: 1, request: 'Set region',
        values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
        goals: [{
            id: 'g-region', outcome: 'First row region is North', objectRef: 'First row', dependsOn: [],
            valueRefs: ['v-region'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-region', meaning: 'Region', valueRef: 'v-region' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set region', goalIds: ['g-region'], gapIds: [] }],
    };
    const state = createJevControllerState();
    state.material = material;
    state.taskInput = material.request;
    state.planFactsVersion = state.factsVersion;
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'cross-document' });
    journal.recordObservation({ documentId: 'd1', observationId: 'old', pageRevision: 1, elementCount: 1 });
    journal.recordObjectBinding({
        materialVersion: 1, goalId: 'g-region', objectRef: 'First row', ownerIdentity: 'old-owner',
        ...(ownerInstanceId ? { ownerInstanceId } : {}), ownerContext: 'First row', anchors: ['North'],
    });
    const controller = new JevFillController({
        state, objectJournal: journal,
        model: { bindTools: () => ({ invoke: vi.fn() }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: material.request,
    });
    const observation = page(2, [
        { instanceId: ownerInstanceId, tagName: 'section', role: 'row', accessibleName: 'First row', rowContext: 'First row' },
        { parentHandle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'e0' }, accessibleName: 'Region', value: '' },
        { parentHandle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'e0' }, tagName: 'div', accessibleName: 'North', availableActions: [] },
    ]);
    observation.page.documentId = 'd2';
    observation.elements.forEach(element => {
        element.handle.documentId = 'd2';
        if (element.parentHandle) element.parentHandle.documentId = 'd2';
    });

    await expect(controller.next(observation)).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'OBJECT_BINDING_MISSING',
    });
});

it('does not treat a reused owner instance as the previously bound logical object', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set first row region',
        values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
        goals: [{
            id: 'g-region', outcome: 'First row region is North', objectRef: 'First row', dependsOn: [],
            valueRefs: ['v-region'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-region', meaning: 'Region', valueRef: 'v-region' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set first row region', goalIds: ['g-region'], gapIds: [] }],
    };
    const state = createJevControllerState();
    state.material = material;
    state.taskInput = material.request;
    state.planFactsVersion = state.factsVersion;
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'reused-owner' });
    journal.recordObservation({ documentId: 'd', observationId: 'old', pageRevision: 1, elementCount: 1 });
    journal.recordObjectBinding({
        materialVersion: 1, goalId: 'g-region', objectRef: 'First row', ownerIdentity: 'old-owner',
        ownerInstanceId: 'virtual-row', ownerContext: 'First row', anchors: ['North'],
    });
    const controller = new JevFillController({
        state, objectJournal: journal,
        model: { bindTools: () => ({ invoke: vi.fn() }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: material.request,
    });

    await expect(controller.next(page(2, [
        { instanceId: 'virtual-row', tagName: 'section', role: 'row', accessibleName: 'Second row', rowContext: 'Second row' },
        { parentHandle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'e0' }, accessibleName: 'Region', value: '' },
    ]))).resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'OBJECT_BINDING_MISSING' });
});

it('does not let a generic container label validate a reused object owner', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set first expense region',
        values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
        goals: [{
            id: 'g-region', outcome: 'First expense region is North', objectRef: 'First expense', dependsOn: [],
            valueRefs: ['v-region'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-region', meaning: 'Region', valueRef: 'v-region' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set first expense region', goalIds: ['g-region'], gapIds: [] }],
    };
    const state = createJevControllerState();
    state.material = material;
    state.taskInput = material.request;
    state.planFactsVersion = state.factsVersion;
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'generic-owner' });
    journal.recordObservation({ documentId: 'd', observationId: 'old', pageRevision: 1, elementCount: 1 });
    const current = page(2, [
        { instanceId: 'form-1', tagName: 'form', role: 'form', accessibleName: 'Form', rowContext: 'Second expense South' },
        { parentHandle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'e0' }, accessibleName: 'Region', value: '' },
    ]);
    journal.recordObjectBinding({
        materialVersion: 1, goalId: 'g-region', objectRef: 'First expense',
        ownerIdentity: JSON.stringify(['d', 'form-1', null, 'Form', null, [], 'form', 'form', null, null, null]),
        ownerInstanceId: 'form-1', ownerContext: 'Form', anchors: ['North'],
    });
    const controller = new JevFillController({
        state, objectJournal: journal,
        model: { bindTools: () => ({ invoke: vi.fn() }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: material.request,
    });

    await expect(controller.next(current)).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'OBJECT_BINDING_MISSING',
    });
});

it.each([
    ['20', 'Second expense amount 120'],
    ['US', 'Second expense Status'],
])('does not rebind anchor %s from a longer token in a reused owner', async (expected, currentText) => {
    const material: TaskMaterial = {
        version: 1, request: `Set the first expense value to ${expected}`,
        values: [{ id: 'v-value', revision: 1, value: expected, source: 'user-request' }],
        goals: [{
            id: 'g-value', outcome: 'First expense value matches', objectRef: 'First expense', dependsOn: [],
            valueRefs: ['v-value'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-value', meaning: 'Value', valueRef: 'v-value' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set first expense value', goalIds: ['g-value'], gapIds: [] }],
    };
    const state = createJevControllerState();
    state.material = material;
    state.taskInput = material.request;
    state.planFactsVersion = state.factsVersion;
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: `longer-anchor-${expected}` });
    journal.recordObservation({ documentId: 'd', observationId: 'old', pageRevision: 1, elementCount: 1 });
    const current = page(2, [
        { instanceId: 'form-1', tagName: 'form', role: 'form', accessibleName: 'Form', rowContext: currentText },
        { parentHandle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'e0' },
            accessibleName: 'Value', value: '' },
    ]);
    journal.recordObjectBinding({
        materialVersion: 1, goalId: 'g-value', objectRef: 'First expense',
        ownerIdentity: JSON.stringify(['d', 'form-1', null, 'Form', null, [], 'form', 'form', null, null, null]),
        ownerInstanceId: 'form-1', ownerContext: 'Form', anchors: [expected],
    });
    const controller = new JevFillController({
        state, objectJournal: journal,
        model: { bindTools: () => ({ invoke: vi.fn() }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: material.request,
    });

    await expect(controller.next(current)).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'OBJECT_BINDING_MISSING',
    });
});

it('replays objectRef with the same punctuation-insensitive semantics used to record it', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set header region',
        values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
        goals: [{
            id: 'g-header', outcome: 'Header region is North', objectRef: 'Header Info', dependsOn: [],
            valueRefs: ['v-region'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-region', meaning: 'Region', valueRef: 'v-region' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set header region', goalIds: ['g-header'], gapIds: [] }],
    };
    const state = createJevControllerState();
    state.material = material;
    state.taskInput = material.request;
    state.planFactsVersion = state.factsVersion;
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'normalized-object-ref' });
    journal.recordObservation({ documentId: 'd', observationId: 'old', pageRevision: 1, elementCount: 1 });
    journal.recordObjectBinding({
        materialVersion: 1, goalId: 'g-header', objectRef: 'Header Info', ownerIdentity: 'old-owner',
        ownerInstanceId: 'header-instance', ownerContext: 'Header Info', anchors: ['Header Info'],
    });
    const controller = new JevFillController({
        state, objectJournal: journal,
        model: { bindTools: () => ({ invoke: vi.fn() }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: material.request,
    });

    await expect(controller.next(page(2, [
        { instanceId: 'header-instance', tagName: 'form', role: 'form', accessibleName: 'HeaderInfo' },
        { parentHandle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'e0' },
            accessibleName: 'Region', value: '' },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', target: { elementId: 'e1' }, value: 'North' } }],
    });
});

it('does not bind a multi-field goal to one top-level readonly combobox', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set header fields',
        values: [
            { id: 'v-title', revision: 1, value: 'Visit', source: 'user-request' },
            { id: 'v-legal', revision: 1, value: 'Acme', source: 'user-request' },
            { id: 'v-department', revision: 1, value: 'Sales', source: 'user-request' },
        ],
        goals: [{
            id: 'g-header', outcome: 'Header fields match', objectRef: 'Header', dependsOn: [],
            valueRefs: ['v-title', 'v-legal', 'v-department'], completion: 'field_state', hints: [],
            fieldIntents: [
                { id: 'i-title', meaning: 'Title', valueRef: 'v-title' },
                { id: 'i-legal', meaning: 'Legal Entity', valueRef: 'v-legal' },
                { id: 'i-department', meaning: 'Department', valueRef: 'v-department' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Set header', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'top-level-fields' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 3 });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), objectJournal: journal, taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        { accessibleName: 'Title', value: 'Visit', parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'header' } },
        { role: 'combobox', accessibleName: 'Legal Entity', value: '',
            control: { id: 'legal', label: 'Legal Entity', value: '' }, state: { readOnly: true, expanded: false }, availableActions: ['click'] },
        { role: 'combobox', accessibleName: 'Department', value: '',
            control: { id: 'department', label: 'Department', value: '' }, state: { readOnly: true, expanded: false }, availableActions: ['click'] },
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'header' }, tagName: 'form', accessibleName: 'Header', availableActions: [] },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'click', target: { elementId: 'e1' } } }],
    });
    expect(journal.objectBinding('g-header')).toBeUndefined();
});

it('keeps background bound fields out when an inner bound surface is active', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set title and department',
        values: [
            { id: 'v-title', revision: 1, value: 'Client visit', source: 'user-request' },
            { id: 'v-department', revision: 1, value: 'Finance', source: 'user-request' },
        ],
        goals: [{
            id: 'g-header', outcome: 'Header matches the request', objectRef: 'Header',
            dependsOn: [], valueRefs: ['v-title', 'v-department'], completion: 'field_state', hints: [],
            fieldIntents: [
                { id: 'i-title', meaning: 'Title', valueRef: 'v-title' },
                { id: 'i-department', meaning: 'Department', valueRef: 'v-department' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Set header', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    let dispatchRequest: JevRequest | undefined;
    const evaluate = vi.fn(async (request: JevRequest) => {
        dispatchRequest = structuredClone(request);
        return result(request, (_questionId, criteria) => Object.keys(criteria).find(key => key.startsWith('c'))!);
    });
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'inner-surface-run' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 3 });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, objectJournal: journal, taskInput: material.request,
    });
    const handle = (revision: number, elementId: string) => ({
        documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId,
    });
    const form = (revision: number) => ({
        handle: handle(revision, 'header-form'), instanceId: 'header-form-instance',
        tagName: 'form', role: 'form', accessibleName: 'Header', availableActions: [],
    });
    const field = (revision: number, id: string, label: string, value: string) => ({
        handle: handle(revision, id), instanceId: `${id}-instance`, parentHandle: handle(revision, 'header-form'),
        accessibleName: label, value, availableActions: ['input'],
    });

    await expect(controller.next(page(1, [
        form(1), field(1, 'title', 'Title', ''), field(1, 'department', 'Department', ''),
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', target: { elementId: 'title' }, value: 'Client visit' } }],
    });
    expect(journal.objectBinding('g-header')).toBeDefined();
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    journal.recordObservation({ documentId: 'd', observationId: 'o2', pageRevision: 2, elementCount: 5 });

    await expect(controller.next(page(2, [
        form(2), field(2, 'title', 'Title', 'Client visit'), field(2, 'department', 'Department', ''),
        { handle: handle(2, 'inner-listbox'), instanceId: 'inner-listbox-instance',
            parentHandle: handle(2, 'header-form'), tagName: 'div', role: 'listbox',
            accessibleName: 'Temporary choices', availableActions: [] },
        { handle: handle(2, 'local-action'), instanceId: 'local-action-instance',
            parentHandle: handle(2, 'inner-listbox'), tagName: 'button', accessibleName: 'Continue',
            availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'jev',
        actions: [{ action: { type: 'click', target: { elementId: 'local-action' } } }],
    });
    const criteria = Object.values((dispatchRequest!.state as any).candidates).map(c => JSON.stringify(c));
    expect(criteria.some(raw => JSON.parse(raw).label === 'Department')).toBe(false);
});

it('offers same-name field alternatives to JEV without authorizing an ambiguous write', async () => {
    const material = {
        version: 1, request: 'Set the second row amount to 553',
        values: [{ id: 'v-amount', revision: 1, value: '553', source: 'user-request' }],
        goals: [{
            id: 'g-amount', outcome: 'Second row amount is 553', objectRef: 'Second row', dependsOn: [],
            valueRefs: ['v-amount'], fieldIntents: [{ id: 'intent-amount', meaning: 'Amount', valueRef: 'v-amount' }], hints: [],
        }],
        gaps: [], coverage: [{ requirement: 'Set amount', goalIds: ['g-amount'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, key => key === 'candidate_feasible' ? 'none' : 'c0'));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        { accessibleName: 'Amount', inputType: 'number', value: '' },
        { accessibleName: 'Amount', inputType: 'number', value: '' },
    ]))).resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'NO_CANDIDATE' });
    expect(evaluate).toHaveBeenCalled();
    const candidates = (evaluate.mock.calls[0]![0].state as any).candidates;
    expect(Object.values(candidates)).toHaveLength(2);
    expect(Object.values(candidates).every((candidate: any) => candidate.action === 'input')).toBe(true);
});

it('does not complete a goal from the right value on the wrong object', async () => {
    const material = {
        version: 1, request: 'Set the second row amount to 553',
        values: [{ id: 'v-amount', revision: 1, value: '553', source: 'user-request' }],
        goals: [{
            id: 'g-second', outcome: 'The second row amount is 553', objectRef: 'Second row',
            dependsOn: [], valueRefs: ['v-amount'],
            fieldIntents: [{ id: 'intent-amount', meaning: 'Amount', valueRef: 'v-amount' }],
            hints: [], completion: 'field_state' as const,
        }],
        gaps: [], coverage: [{ requirement: 'Set second row amount', goalIds: ['g-second'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) =>
        Object.entries(criteria).find(([, raw]) => JSON.parse(raw).ownerContext === 'Second row')?.[0] ?? 'c0'));
    const controller = new JevFillController({
        state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });
    const row = (id: string, label: string, amount: string) => [
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: `row-${id}` }, instanceId: `row-instance-${id}`, tagName: 'section', role: 'row', rowContext: label, availableActions: [] },
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: `amount-${id}` }, instanceId: `amount-instance-${id}`, parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: `row-${id}` }, accessibleName: 'Amount', inputType: 'number', value: amount },
    ];

    const decision = await controller.next(page(1, [...row('first', 'First row', '553'), ...row('second', 'Second row', '')]));

    expect(state.completed.has('g-second')).toBe(false);
    expect(decision).toMatchObject({
        kind: 'actions', actions: [{ action: { type: 'input', target: { elementId: 'amount-second' }, value: '553' } }],
    });
});

it('completes a field-state goal when one unique prefilled field belongs to an unlabeled top-level form', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set Legal Entity and Currency',
        values: [
            { id: 'v-entity', revision: 1, value: 'Org B', source: 'user-request' },
            { id: 'v-currency', revision: 1, value: 'CNY', source: 'page-default' },
        ],
        goals: [{
            id: 'g-header', outcome: 'Header fields match the request', objectRef: 'reimbursement header',
            dependsOn: [], valueRefs: ['v-entity', 'v-currency'], completion: 'field_state', hints: [],
            fieldIntents: [
                { id: 'i-entity', meaning: 'Legal Entity', valueRef: 'v-entity' },
                { id: 'i-currency', meaning: 'Currency', valueRef: 'v-currency' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Set header fields', goalIds: ['g-header'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (): Promise<JevResponse> => { throw new Error('JEV must not be called'); });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });
    const observation = (revision: number, entity: string) => {
        const formHandle = { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'form' };
        return page(revision, [
            { handle: formHandle, instanceId: 'header-form', tagName: 'form', role: 'form', availableActions: [] },
            { instanceId: 'legal-entity', parentHandle: formHandle, accessibleName: 'Legal Entity', value: entity },
            { instanceId: 'currency', parentHandle: formHandle, accessibleName: 'Currency', value: 'CNY' },
            { tagName: 'button', accessibleName: 'Unrelated next action', availableActions: ['click'] },
        ]);
    };

    await expect(controller.next(observation(1, 'Org A'))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', value: 'Org B' } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(observation(2, 'Org B'))).resolves.toMatchObject({ kind: 'complete' });
    expect(evaluate).not.toHaveBeenCalled();
});

it('does not complete an explicit object-state goal from matching field values alone', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Create a saved record with amount 553',
        values: [{ id: 'v-amount', revision: 1, value: '553', source: 'user-request' }],
        goals: [{
            id: 'g-record', outcome: 'A saved record exists with amount 553', objectRef: 'saved record',
            dependsOn: [], valueRefs: ['v-amount'], completion: 'object_state', hints: [],
            fieldIntents: [{ id: 'i-amount', meaning: 'Amount', valueRef: 'v-amount' }],
        }],
        gaps: [], coverage: [{ requirement: 'Create saved record', goalIds: ['g-record'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn();
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    const decision = await controller.next(page(1, [{ accessibleName: 'Amount', value: '553' }]));

    expect(decision.kind).not.toBe('complete');
    expect(evaluate).not.toHaveBeenCalled();
});

it('does not treat an editable semantic form as saved object-state evidence when Save is outside it', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Create a saved record with amount 553',
        values: [{ id: 'v-amount', revision: 1, value: '553', source: 'user-request' }],
        goals: [{
            id: 'g-record', outcome: 'A saved record exists with amount 553', objectRef: 'Saved record',
            dependsOn: [], valueRefs: ['v-amount'], completion: 'object_state', hints: ['Save'],
            fieldIntents: [{ id: 'i-amount', meaning: 'Amount', valueRef: 'v-amount' }],
        }],
        gaps: [], coverage: [{ requirement: 'Create saved record', goalIds: ['g-record'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.entries(criteria)
        .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === 'Save')?.[0] ?? 'none'));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });
    const formHandle = { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'record-form' };

    const decision = await controller.next(page(1, [
        {
            handle: formHandle, tagName: 'form', role: 'form', accessibleName: 'Saved record',
            control: { id: 'record-form', label: 'Saved record' }, availableActions: [],
        },
        { parentHandle: formHandle, accessibleName: 'Amount', value: '553' },
        { tagName: 'button', accessibleName: 'Save', availableActions: ['click'] },
    ]));

    expect(decision).toMatchObject({
        kind: 'actions', decisionOrigin: 'jev', actions: [{ action: { type: 'click', target: { elementId: 'e2' } } }],
    });
    expect(evaluate).toHaveBeenCalledOnce();
});

it.each(['unchanged', 'remounted', 'label-changed', 'stale-retry'])('does not complete a new object by closing its editor onto a %s matching summary', async variation => {
    const state = createJevControllerState();
    const material: TaskMaterial = {
        version: 1, request: 'Create a new record',
        values: [{ id: 'name', revision: 1, value: 'Project Delta', source: 'user-request' },
            { id: 'amount', revision: 1, value: '72', source: 'user-request' }],
        goals: [{ id: 'new', objectRef: 'new record', outcome: 'A new record exists', completion: 'object_state',
            valueRefs: ['name', 'amount'], dependsOn: [], hints: [], fieldIntents: [
                { id: 'name', meaning: 'Name', valueRef: 'name' }, { id: 'amount', meaning: 'Amount', valueRef: 'amount' },
            ] }], gaps: [], coverage: [{ requirement: 'Create a new record', goalIds: ['new'], gapIds: [] }],
    };
    const summary = { tagName: 'li', accessibleName: 'Project Delta 72', instanceId: 'old-row', availableActions: ['click'],
        affordances: [{ action: 'click', source: 'inferred', evidence: [{ kind: 'repeated-sibling-group' }] }] };
    const before = page(1, [
        { tagName: 'div', role: 'dialog', accessibleName: 'Editor', instanceId: 'editor', availableActions: [] },
        { accessibleName: 'Name', value: 'Project Delta', parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'e0' } },
        { accessibleName: 'Amount', value: '72', parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'e0' } },
        { tagName: 'button', accessibleName: 'Cancel', parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'e0' }, availableActions: ['click'] },
        summary,
    ]);
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'new-object', sessionId: 'cancel' });
    journal.recordObservation({ ...before.page, elementCount: before.elements.length });
    journal.recordObjectBinding({ materialVersion: 1, goalId: 'new', objectRef: 'new record',
        ownerIdentity: 'editor', ownerInstanceId: 'editor', ownerContext: 'Editor', anchors: ['Project Delta', '72'] });
    const controller = new JevFillController({ state, objectJournal: journal,
        model: { bindTools: () => ({ invoke: async () => ({ tool_calls: [{ name: 'fill_plan', args: material }] }) }) } as unknown as BaseChatModel,
        taskInput: material.request, evaluate: async request => result(request, (_key, criteria) =>
            Object.entries(criteria).find(([key, raw]) => key.startsWith('c') && JSON.parse(raw).label === 'Cancel')?.[0]
                ?? Object.keys(criteria)[0]!),
    });
    expect((await controller.next(before)).kind).toBe('actions');
    if (variation === 'stale-retry') {
        controller.noteActionResult({ status: 'stale' });
        const retry = page(2, before.elements.slice(0, 4));
        journal.recordObservation({ ...retry.page, elementCount: retry.elements.length });
        await controller.next(retry);
        expect((await controller.next(retry)).kind).toBe('actions');
    }
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    const after = page(3, [{ ...summary,
        ...(variation === 'remounted' ? { instanceId: 'remounted-row' } : {}),
        ...(variation === 'label-changed' ? { accessibleName: 'Project Delta 72 updated' } : {}),
    }]);
    after.content = 'Project Delta 72';
    journal.recordObservation({ ...after.page, elementCount: after.elements.length });
    expect((await controller.next(after)).kind).not.toBe('complete');
    expect(state.completed.has('new')).toBe(false);
});

it('accepts all exact content values after a verified fresh object-state click without requiring objectRef text', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Create the requested detail',
        values: [
            { id: 'v-type', revision: 1, value: 'Train', source: 'user-request' },
            { id: 'v-date', revision: 1, value: '2026-09-25', source: 'user-request' },
            { id: 'v-amount', revision: 1, value: '320', source: 'user-request' },
            { id: 'v-note', revision: 1, value: 'Client visit', source: 'user-request' },
        ],
        goals: [{
            id: 'g-detail', outcome: 'The requested detail exists', objectRef: 'submitted line item',
            dependsOn: [], valueRefs: ['v-type', 'v-date', 'v-amount', 'v-note'], completion: 'object_state', hints: ['Save'],
            fieldIntents: [
                { id: 'i-type', meaning: 'Type', valueRef: 'v-type' },
                { id: 'i-date', meaning: 'Date', valueRef: 'v-date' },
                { id: 'i-amount', meaning: 'Amount', valueRef: 'v-amount' },
                { id: 'i-note', meaning: 'Note', valueRef: 'v-note' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Create detail', goalIds: ['g-detail'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => {
        if (evaluate.mock.calls.length > 1) throw new Error('JEV must not be called after verified readback');
        return result(request, (_key, criteria) => Object.entries(criteria)
            .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === 'Save')?.[0] ?? 'none');
    });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        { tagName: 'button', accessibleName: 'Save', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'actions', actions: [{ action: { type: 'click' } }] });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    const saved = page(2, [{ tagName: 'button', accessibleName: 'Continue', availableActions: ['click'] }]);
    saved.content = 'Details: Train · 2026-09-25 · 320 · Client visit';

    await expect(controller.next(saved)).resolves.toMatchObject({ kind: 'complete' });
    expect(evaluate).toHaveBeenCalledOnce();
});

it.each([
    { name: 'a longer numeric token', expected: '20', label: 'Continue', content: 'Saved amount 120', summary: 'submitted line item amount 120' },
    { name: 'an action label containing the value', expected: '20', label: 'Pay 20', content: 'Pay 20', summary: undefined },
    { name: 'a leading-decimal suffix', expected: '.20', label: 'Continue', content: 'Saved amount 1.20', summary: 'submitted line item amount 1.20' },
    { name: 'punctuation embedded in a date', expected: '/', label: 'Continue', content: 'Saved date 9/25', summary: 'submitted line item date 9/25' },
])('does not treat $name as an exact post-action content value', async ({ expected, label, content, summary }) => {
    const material: TaskMaterial = {
        version: 1, request: 'Create the requested detail',
        values: [{ id: 'v-amount', revision: 1, value: expected, source: 'user-request' }],
        goals: [{
            id: 'g-detail', outcome: 'The requested detail exists', objectRef: 'submitted line item',
            dependsOn: [], valueRefs: ['v-amount'], completion: 'object_state', hints: ['Save'],
            fieldIntents: [{ id: 'i-amount', meaning: 'Amount', valueRef: 'v-amount' }],
        }],
        gaps: [], coverage: [{ requirement: 'Create detail', goalIds: ['g-detail'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) =>
        Object.entries(criteria).find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === 'Save')?.[0]
            ?? Object.keys(criteria)[0]!));
    const state = createJevControllerState();
    const controller = new JevFillController({
        state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        { tagName: 'button', accessibleName: 'Save', availableActions: ['click'] },
    ]))).resolves.toMatchObject({ kind: 'actions', actions: [{ action: { type: 'click' } }] });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    const saved = page(2, [
        ...(summary ? [{ tagName: 'div', accessibleName: summary, availableActions: [] as string[] }] : []),
        { tagName: 'button', accessibleName: label, availableActions: ['click'] },
    ]);
    saved.content = content;

    const decision = await controller.next(saved);

    expect(state.completed.has('g-detail')).toBe(false);
    expect(decision.kind).not.toBe('complete');
});

it('does not complete object state from a localized value in the wrong object', async () => {
    const material = {
        version: 1, request: 'Set the second row amount to 553',
        values: [{ id: 'v-amount', revision: 1, value: '553', source: 'user-request' }],
        goals: [{ id: 'g-second', outcome: 'Second row is ready', objectRef: 'Second row', dependsOn: [], valueRefs: ['v-amount'],
            fieldIntents: [{ id: 'intent-amount', meaning: 'Amount', valueRef: 'v-amount' }], hints: [], completion: 'object_state' as const }],
        gaps: [], coverage: [{ requirement: 'Set second row amount', goalIds: ['g-second'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => {
        const choice = Object.keys(request.questions.next_action!.criteria!)[0]!;
        return { model: 'jev-1.13.0', usage: { input_tokens: 30, output_tokens: 2 }, answers: {
            next_action: choiceAnswer(choice, oneHot(request.questions.next_action!.criteria!, choice)),
            candidate_feasible: choiceAnswer(choice, oneHot(request.questions.candidate_feasible!.criteria!, choice)),
        } };
    });
    const controller = new JevFillController({
        state,
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });
    const row = (id: string, label: string, amount: string) => [
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: `row-${id}` }, instanceId: `row-instance-${id}`, tagName: 'section', role: 'row', rowContext: label, availableActions: [] },
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: `amount-${id}` }, instanceId: `amount-instance-${id}`, parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: `row-${id}` }, accessibleName: 'Amount', inputType: 'number', value: amount, state: { readOnly: true }, availableActions: [] },
    ];

    const decision = await controller.next(page(1, [...row('first', 'First row', '553'), ...row('second', 'Second row', '')]));

    expect(state.completed.has('g-second')).toBe(false);
    expect(decision.kind).not.toBe('complete');
    if (decision.kind === 'actions') expect(decision.actions[0]!.action.target).not.toMatchObject({ elementId: 'amount-first' });
});

it('does not complete intent readback from the only structural scope when objectRef does not match', async () => {
    const material = {
        version: 1, request: 'Set the second row amount to 553',
        values: [{ id: 'v-amount', revision: 1, value: '553', source: 'user-request' }],
        goals: [{ id: 'g-second', outcome: 'The second row amount is 553', objectRef: 'Second row', dependsOn: [], valueRefs: ['v-amount'],
            fieldIntents: [{ id: 'intent-amount', meaning: 'Amount', valueRef: 'v-amount' }], hints: [], completion: 'field_state' as const }],
        gaps: [], coverage: [{ requirement: 'Set the second row amount', goalIds: ['g-second'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const controller = new JevFillController({ state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => result(request, () => 'none'), taskInput: material.request });
    const observation = page(1, [
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'row-first' }, tagName: 'section', role: 'row', rowContext: 'First row', availableActions: [] },
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'amount-first' }, parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'row-first' }, accessibleName: 'Amount', value: '553', state: { readOnly: true }, availableActions: [] },
    ]);

    const decision = await controller.next(observation);

    expect(state.completed.has('g-second')).toBe(false);
    expect(decision.kind).not.toBe('complete');
});

it('treats a structural owner control label as object identity during field readback', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Set the second row amount to 553',
        values: [{ id: 'v-amount', revision: 1, value: '553', source: 'user-request' }],
        goals: [{
            id: 'g-second', outcome: 'The second row amount is 553', objectRef: 'Second row', dependsOn: [],
            valueRefs: ['v-amount'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'intent-amount', meaning: 'Amount', valueRef: 'v-amount' }],
        }],
        gaps: [], coverage: [{ requirement: 'Set second row amount', goalIds: ['g-second'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn();
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });
    const ownerHandle = { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'first-row' };

    const decision = await controller.next(page(1, [
        { handle: ownerHandle, tagName: 'section', role: 'group', control: { id: 'first-row', label: 'First row' }, availableActions: [] },
        { parentHandle: ownerHandle, accessibleName: 'Amount', value: '553' },
    ]));

    expect(decision.kind).not.toBe('complete');
    expect(evaluate).not.toHaveBeenCalled();
});

it('does not complete from page content that has the value but not the requested object', async () => {
    const material = {
        version: 1, request: 'Create the second row with amount 553',
        values: [{ id: 'v-amount', revision: 1, value: '553', source: 'user-request' }],
        goals: [{ id: 'g-second', outcome: 'The second row exists with amount 553', objectRef: 'Second row', dependsOn: [], valueRefs: ['v-amount'],
            fieldIntents: [{ id: 'intent-amount', meaning: 'Amount', valueRef: 'v-amount' }], hints: [] }],
        gaps: [], coverage: [{ requirement: 'Create the second row', goalIds: ['g-second'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const controller = new JevFillController({ state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => result(request, () => 'none'), taskInput: material.request });
    const observation = page(1, [{ tagName: 'button', accessibleName: 'Create row', availableActions: ['click'] }]);
    observation.content = 'First row amount 553';

    const decision = await controller.next(observation);

    expect(state.completed.has('g-second')).toBe(false);
    expect(decision.kind).not.toBe('complete');
});

it('requires a newer SDK observation before accepting post-action completion evidence', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) =>
        Object.entries(criteria).find(([, raw]) => JSON.parse(raw).label === '新建费用')?.[0] ?? 'c0'));
    const controller = new JevFillController({ state, model: p.model, evaluate, taskInput: p.material.request });
    await controller.next(page(1, [{ tagName: 'button', accessibleName: '新建费用', availableActions: ['click'] }]));
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    const stale = page(1, [
        { tagName: 'div', accessibleName: '第一条费用 金额 553', availableActions: [] },
        { tagName: 'button', accessibleName: '新建费用', availableActions: ['click'] },
    ]);
    stale.content = '第一条费用 金额 553';

    await controller.next(stale);

    expect(state.completed.has('g-first')).toBe(false);
});

it('reuses a semantic intent binding after reorder with the latest handle but rebinds after remount', async () => {
    const material = {
        version: 1, request: 'Set the second row amount to 553',
        values: [{ id: 'v-amount', revision: 1, value: '553', source: 'user-request' }],
        goals: [{ id: 'g-second', outcome: 'The second row amount is 553', objectRef: 'Second row', dependsOn: [], valueRefs: ['v-amount'],
            fieldIntents: [{ id: 'intent-amount', meaning: 'Amount', valueRef: 'v-amount' }], hints: [] }],
        gaps: [], coverage: [{ requirement: 'Set second row amount', goalIds: ['g-second'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) =>
        Object.entries(criteria).find(([, raw]) => JSON.parse(raw).ownerContext === 'Second row')?.[0] ?? 'c0'));
    const controller = new JevFillController({ state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel, evaluate, taskInput: material.request });
    const observation = (revision: number, secondTarget: string, secondInstance = 'amount-instance-second', firstValue = '') => page(revision, [
        { handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'row-second-new' }, instanceId: 'row-instance-second', tagName: 'section', role: 'row', rowContext: 'Second row', availableActions: [] },
        { handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: secondTarget }, instanceId: secondInstance, parentHandle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'row-second-new' }, accessibleName: 'Amount', inputType: 'number', value: '' },
        { handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'row-first-new' }, instanceId: 'row-instance-first', tagName: 'section', role: 'row', rowContext: 'First row', availableActions: [] },
        { handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'amount-first-new' }, instanceId: 'amount-instance-first', parentHandle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'row-first-new' }, accessibleName: 'Amount', inputType: 'number', value: firstValue },
    ]);

    await controller.next(observation(1, 'amount-second-old'));
    expect(state.intentBindings.size).toBe(1);
    // Isolate semantic rebinding from post-action verification. The preceding
    // dispatch exists only to establish the binding used by this test.
    state.goalDispatches.clear();
    state.materialAttempts.clear();
    const rebound = await new JevFillController({ state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel, evaluate, taskInput: material.request })
        .next(observation(2, 'amount-second-latest'));
    expect(rebound).toMatchObject({ kind: 'actions', decisionOrigin: 'code', actions: [{ action: { target: { elementId: 'amount-second-latest' } } }] });
    state.goalDispatches.clear();
    state.materialAttempts.clear();
    const callsBeforeRemount = evaluate.mock.calls.length;
    const remounted = await new JevFillController({ state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel, evaluate, taskInput: material.request })
        .next(observation(3, 'amount-second-remounted', 'amount-instance-remounted', '553'));
    expect(evaluate.mock.calls.length).toBe(callsBeforeRemount);
    expect(remounted).toMatchObject({ kind: 'actions', decisionOrigin: 'code', actions: [{ action: { target: { elementId: 'amount-second-remounted' } } }] });
    expect(state.completed.has('g-second')).toBe(false);
    expect([...state.intentBindings.values()][0]).toMatchObject({ targetIdentity: expect.stringContaining('amount-instance-remounted') });
});

it('keeps the action request compact without dropping live candidates', async () => {
    const p = materialPlanner();
    const requests: JevRequest[] = [];
    const controller = new JevFillController({
        model: p.model, taskInput: p.material.request,
        evaluate: vi.fn(async request => { requests.push(request); return result(request, () => 'c0'); }),
    });
    const unrelated = Array.from({ length: 20 }, (_, index) => ({
        tagName: 'button', accessibleName: `背景操作 ${index}`, availableActions: ['click'],
    }));
    await controller.next(page(1, [
        { tagName: 'input', accessibleName: '金额', value: '', availableActions: ['input'] },
        { tagName: 'input', accessibleName: '金额', value: '', availableActions: ['input'] },
        ...unrelated,
    ]));
    expect(requests).toHaveLength(1);
    expect(Object.keys(requests[0]!.questions)).toEqual(['feasible_c0', 'feasible_c1']);
    expect((requests[0]!.state as any).coverage.totalCount).toBe(22);
    expect(Object.keys((requests[0]!.state as any).candidates).length).toBeGreaterThan(0);
    expect(Object.values((requests[0]!.state as any).candidates).some((candidate: any) => candidate.action === 'input')).toBe(true);
    expect(requests[0]!.state).not.toHaveProperty('elements');
});

it('keeps internal DOM identities and readback fingerprints out of JEV action input', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = p.material;
    state.planFactsVersion = state.factsVersion;
    state.goalDispatches.set('g-first', {
        documentId: 'd', pageRevision: 0, actionType: 'input',
        targetIdentity: 'internal-dom-identity'.repeat(50), targetLabel: '金额', expectedValue: '553',
        expectedEffect: { kind: 'surface_changed', before: 'internal-surface-fingerprint' },
    });
    state.goalEvidence.set('g-first', 'internal-readback-fingerprint');
    const requests: JevRequest[] = [];
    const controller = new JevFillController({
        state, model: p.model, taskInput: p.material.request,
        evaluate: async request => { requests.push(request); return result(request, () => 'c0'); },
    });

    await controller.next(page(1, [{ tagName: 'button', accessibleName: '新建费用', availableActions: ['click'] }]));

    const action = JSON.stringify(requests.find(request => Object.keys(request.questions).some(id => id.startsWith('feasible_'))));
    expect(action).not.toContain('internal-dom-identity');
    expect(action).not.toContain('internal-readback-fingerprint');
});

it('does not offer a text value as an action for a numeric input', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = {
        ...p.material,
        values: [{ id: 'v-first', revision: 1, value: '高铁票', source: 'user' }],
        goals: [{ id: 'g-first', outcome: '费用类型和金额已填写', objectRef: '第一条费用', dependsOn: [], valueRefs: ['v-first'], fieldIntents: [{ id: 'intent-type', meaning: '类型', valueRef: 'v-first' }], hints: ['类型填写高铁票', '金额填写预估金额'] }],
        coverage: [{ requirement: '填写费用', goalIds: ['g-first'], gapIds: [] }],
    };
    state.planFactsVersion = state.factsVersion;
    const evaluate = vi.fn(async (request: JevRequest) => result(request, () => 'continue'));
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: state.material }] });
    const model = { bindTools: () => ({ invoke }) } as unknown as BaseChatModel;
    const controller = new JevFillController({ state, model, evaluate, taskInput: '请估算费用金额' });

    const decision = await controller.next(page(1, [{ tagName: 'input', inputType: 'number', accessibleName: '金额', value: '', availableActions: ['input'] }]));

    expect(decision).toMatchObject({ kind: 'need_patch', reasonCode: 'MATERIAL_VALUE_MISSING' });
    expect(evaluate.mock.calls.some(([request]) => Boolean(request.questions.next_action))).toBe(false);
});

it('replans a missing numeric value into a field-compatible action', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    const incomplete = {
        ...p.material,
        values: [{ id: 'v-first', revision: 1, value: '高铁票', source: 'user' }],
        goals: [{ id: 'g-first', outcome: '金额已填写', objectRef: '第一条费用', dependsOn: [], valueRefs: ['v-first'], fieldIntents: [{ id: 'intent-type', meaning: '类型', valueRef: 'v-first' }], hints: ['金额填写预估金额'] }],
        coverage: [{ requirement: '填写金额', goalIds: ['g-first'], gapIds: [] }],
    };
    const patch = {
        baseVersion: 1,
        values: [{ id: 'v-amount', revision: 1, value: '500', source: 'agent-estimate' }],
        goals: [{ ...incomplete.goals[0]!, valueRefs: ['v-first', 'v-amount'], fieldIntents: [
            { id: 'intent-type', meaning: '类型', valueRef: 'v-first' },
            { id: 'intent-amount', meaning: '金额', valueRef: 'v-amount' },
        ], hints: ['金额填写500'] }],
        gaps: [], resolvedGapIds: [],
    };
    const invoke = vi.fn().mockResolvedValueOnce({ tool_calls: [{ name: 'fill_plan', args: incomplete }] })
        .mockResolvedValueOnce({ tool_calls: [{ name: 'fill_plan_patch', args: patch }] });
    const model = { bindTools: () => ({ invoke }) } as unknown as BaseChatModel;
    const evaluate = vi.fn(async (request: JevRequest) => result(request, () => 'c0'));
    const controller = new JevFillController({ state, model, evaluate, taskInput: '请估算并填写金额' });
    const observation = page(1, [{ tagName: 'input', inputType: 'number', accessibleName: '金额', value: '', availableActions: ['input'] }]);

    const blocked = await controller.next(observation);
    expect(blocked).toMatchObject({ kind: 'need_patch', reasonCode: 'MATERIAL_VALUE_MISSING' });
    await controller.patchMaterial(observation, blocked.kind === 'need_patch' ? blocked.reasonCode : '', blocked.kind === 'need_patch' ? blocked.reason : '');
    const decision = await controller.next(observation);

    expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'input', value: '500' } }] });
    expect(state.material?.values).toContainEqual({ id: 'v-amount', revision: 1, value: '500', source: 'agent-estimate' });
});

it('does not write a category or amount into a native date field', async () => {
    const material = {
        version: 1, request: '填写一条费用',
        values: [
            { id: 'category', revision: 1, value: '高铁票', source: 'user' },
            { id: 'amount', revision: 1, value: '553', source: 'agent-estimate' },
            { id: 'date', revision: 1, value: '2026-09-22', source: 'user' },
        ],
        goals: [{ id: 'detail', outcome: '费用类别高铁票、金额553、日期2026-09-22', objectRef: '费用明细', dependsOn: [], valueRefs: ['category', 'amount', 'date'], fieldIntents: [
            { id: 'intent-category', meaning: '类别', valueRef: 'category' },
            { id: 'intent-amount', meaning: '金额', valueRef: 'amount' },
            { id: 'intent-date', meaning: '日期', valueRef: 'date' },
        ], hints: ['类别填高铁票', '金额填553', '日期填2026-09-22'] }],
        gaps: [], coverage: [{ requirement: '填写一条费用', goalIds: ['detail'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const model = { bindTools: () => ({ invoke }) } as unknown as BaseChatModel;
    const evaluate = vi.fn(async (request: JevRequest) => result(request, () => 'c0'));
    const controller = new JevFillController({ model, evaluate, taskInput: material.request });

    const decision = await controller.next(page(1, [{ tagName: 'input', inputType: 'date', accessibleName: '日期', value: '', availableActions: ['input'] }]));

    expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'input', value: '2026-09-22' } }] });
});

it('accepts exact field readback for a field-state goal even when unrelated buttons remain', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = { ...p.material, goals: p.material.goals.map(goal => goal.id === 'g-first'
        ? { ...goal, completion: 'field_state' as const } : goal) };
    state.taskInput = p.material.request;
    state.planFactsVersion = state.factsVersion;
    const evaluate = vi.fn(async (request: JevRequest) => result(request, () => 'c0'));
    const controller = new JevFillController({ state, model: p.model, evaluate, taskInput: p.material.request });
    const observation = page(2, [
        { tagName: 'input', accessibleName: '金额', value: '553', availableActions: ['input'], parentHandle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'row' } },
        { tagName: 'button', accessibleName: '其他操作', availableActions: ['click'] },
        { handle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'row' }, tagName: 'section', role: 'row', accessibleName: '第一条费用', availableActions: [] },
    ]);

    await controller.next(observation);
    expect(state.completed.has('g-first')).toBe(true);
    expect(evaluate.mock.calls.every(([request]) => (request.state as { goal?: { objectRef?: string } }).goal?.objectRef !== '第一条费用')).toBe(true);
});

it('limits a dialog action Choice to its own live controls instead of crossing values with background fields', async () => {
    const p = materialPlanner();
    const requests: JevRequest[] = [];
    const evaluate = vi.fn(async (request: JevRequest) => {
        requests.push(request);
        return result(request, () => 'c0');
    });
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: p.material.request });
    const elements = Array.from({ length: 60 }, (_, index) => ({ accessibleName: `背景字段 ${index}`, value: '' }));
    const dialogHandle = { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'dialog' };
    elements.push({ handle: dialogHandle, tagName: 'section', role: 'dialog', accessibleName: '编辑当前记录', availableActions: [] } as never);
    elements.push({ parentHandle: dialogHandle, accessibleName: '字段甲', value: '' } as never);
    elements.push({ parentHandle: dialogHandle, accessibleName: '字段乙', value: '' } as never);

    await expect(controller.next(page(1, elements))).resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'NO_CANDIDATE' });
    expect(requests).toHaveLength(0);
});

it('uses one goal-only plan while JEV chooses dynamic open, fill, save and second-create actions', async () => {
    const p = materialPlanner();
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => {
        const entries = Object.entries(criteria);
        const find = (predicate: (candidate: { action?: string; label?: string; value?: string }) => boolean) => entries.find(([id, raw]) => id.startsWith('c') && predicate(JSON.parse(raw)))?.[0];
        return find(candidate => candidate.action === 'input' && candidate.value === '553')
            ?? find(candidate => candidate.action === 'click' && candidate.label === '保存')
            ?? find(candidate => candidate.action === 'click' && candidate.label === '新建费用')
            ?? 'no_match';
    }));
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: p.material.request });
    const decisions = [];
    decisions.push(await controller.next(page(1, [{ tagName: 'button', accessibleName: '新建费用', availableActions: ['click'] }])));
    decisions.push(await controller.next(page(2, [{ accessibleName: '金额', value: '' }, { tagName: 'button', accessibleName: '保存', availableActions: ['click'] }])));
    decisions.push(await controller.next(page(3, [{ accessibleName: '金额', value: '553' }, { tagName: 'button', accessibleName: '保存', availableActions: ['click'] }])));
    decisions.push(await controller.next(page(4, [{ tagName: 'div', accessibleName: '第一条费用 金额 553', availableActions: [] }, { tagName: 'button', accessibleName: '新建费用', availableActions: ['click'] }])));

    expect(decisions.map(decision => decision.kind)).toEqual(['actions', 'actions', 'actions', 'actions']);
    expect(decisions.map(decision => decision.kind === 'actions' ? decision.decisionOrigin : '')).toEqual(['jev', 'code', 'jev', 'jev']);
    expect(decisions[1]).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'input', value: '553' } }] });
    expect(decisions[3]).toMatchObject({ kind: 'actions', operationId: 'g-second', actions: [{ action: { type: 'click' } }] });
    expect(p.invoke).toHaveBeenCalledTimes(1);
    expect(p.invoke.mock.calls[0]![0][0].content).not.toContain('typed operations');
    expect(p.invoke.mock.calls[0]![0][0].content).not.toMatch(/Example:|高铁票 553/);
});

it('returns an authorization preparation decision before dispatching a gated dynamic action', async () => {
    const p = materialPlanner();
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.keys(criteria).find(id => id.startsWith('c')) ?? 'no_match'));
    const gateEvaluate = vi.fn(async (_request: JevRequest): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 12, output_tokens: 1 },
        answers: {
            repeat_judgment: { type: 'choice', choice: 'needed', confidence: 1, probabilities: { needed: 1, redundant: 0, uncertain: 0 } },
            risk_judgment: { type: 'choice', choice: 'authorization_needed', confidence: 1, probabilities: { ordinary: 0, authorization_needed: 1, uncertain: 0 } },
        },
    }));
    const controller = new JevFillController({
        model: p.model, evaluate, taskInput: p.material.request,
        actionGate: new JevActionGate({ evaluate: gateEvaluate }),
    });

    await expect(controller.next(page(1, [{ tagName: 'button', accessibleName: '继续', availableActions: ['click'] }])))
        .resolves.toMatchObject({ kind: 'authorize', action: { action: { type: 'click' } }, evidenceId: expect.any(String) });
    expect(gateEvaluate).toHaveBeenCalledOnce();
});

it('defers an action-only consent gap to the live action gate instead of asking twice', async () => {
    const material = {
        version: 1, request: '执行受控动作，但必须先获得我的明确同意。', values: [],
        goals: [{ id: 'g-controlled', outcome: '受控动作已执行', objectRef: '受控动作', dependsOn: [], valueRefs: [], hints: [] }],
        gaps: [{ id: 'gap-consent', goalIds: ['g-controlled'], kind: 'user_fact', detail: '执行时请求授权', question: { text: '是否同意执行？', options: [] } }],
        coverage: [
            { requirement: '执行受控动作', goalIds: ['g-controlled'], gapIds: ['gap-consent'] },
            { requirement: '由实时动作链获得授权', goalIds: ['g-controlled'], gapIds: ['gap-consent'] },
        ],
    } as const;
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.keys(criteria).find(id => id.startsWith('c')) ?? 'no_match'));
    const gateEvaluate = vi.fn(async (_request: JevRequest): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 12, output_tokens: 1 },
        answers: {
            repeat_judgment: { type: 'choice', choice: 'needed', confidence: 1, probabilities: { needed: 1, redundant: 0, uncertain: 0 } },
            risk_judgment: { type: 'choice', choice: 'authorization_needed', confidence: 1, probabilities: { ordinary: 0, authorization_needed: 1, uncertain: 0 } },
        },
    }));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
        actionGate: new JevActionGate({ evaluate: gateEvaluate }),
    });

    await expect(controller.next(page(1, [{ tagName: 'button', accessibleName: '执行受控动作', availableActions: ['click'] }])))
        .resolves.toMatchObject({ kind: 'authorize', operationId: 'g-controlled' });
    expect(gateEvaluate).toHaveBeenCalledOnce();
});

it('does not bind a multi-value object to the first scalar field that was filled', async () => {
    const material = {
        version: 1, request: '创建高铁票 553 元记录',
        values: [
            { id: 'v-name', revision: 1, value: '高铁票', source: 'user-request' },
            { id: 'v-amount', revision: 1, value: '553', source: 'user-request' },
        ],
        goals: [{
            id: 'g-record', outcome: '名目为高铁票、金额为 553 的记录已创建', objectRef: '记录',
            dependsOn: [], valueRefs: ['v-name', 'v-amount'], fieldIntents: [
                { id: 'intent-name', meaning: '名称', valueRef: 'v-name' },
                { id: 'intent-amount', meaning: '金额', valueRef: 'v-amount' },
            ], hints: ['名目/类别字段填写 高铁票', '金额字段填写 553'],
        }],
        gaps: [], coverage: [{ requirement: '创建记录', goalIds: ['g-record'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.entries(criteria)
        .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === '名称' && JSON.parse(raw).value === '高铁票')?.[0] ?? 'no_match'));
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'session' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 2 });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, objectJournal: journal, taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        { accessibleName: '名称', rowContext: '名称', value: '' },
        { accessibleName: '金额', rowContext: '金额', value: '' },
    ]))).resolves.toMatchObject({
        kind: 'actions', actions: [{ action: { type: 'input', target: { elementId: 'e0' }, value: '高铁票' } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(2, [
        { accessibleName: '名称', rowContext: '名称', value: '' },
        { accessibleName: '金额', rowContext: '金额', value: '553' },
    ]))).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'POSTCONDITION_NOT_OBSERVED',
    });
    expect(journal.objectBinding('g-record')).toBeUndefined();
});

it('reobserves once before routing a persistently uncertain action Gate judgment to one-action authorization', async () => {
    const p = materialPlanner();
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.entries(criteria)
        .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).action === 'click')?.[0] ?? 'no_match'));
    const gateEvaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 12, output_tokens: 1 },
        answers: Object.fromEntries(Object.entries(request.questions).map(([id]) => [id, choiceAnswer(
            id === 'repeat_judgment' ? 'needed' : 'uncertain',
            id === 'repeat_judgment' ? { needed: 0, redundant: 0, uncertain: 1 } : { ordinary: 0, authorization_needed: 0, uncertain: 1 },
        )])),
    }));
    const controller = new JevFillController({
        model: p.model, evaluate, taskInput: p.material.request,
        actionGate: new JevActionGate({ evaluate: gateEvaluate }),
    });
    const first = page(1, [{ tagName: 'button', accessibleName: '新增记录', availableActions: ['click'] }]);
    await expect(controller.next(first)).resolves.toMatchObject({ kind: 'wait_page' });
    await expect(controller.next(page(2, [{ tagName: 'button', accessibleName: '新增记录', availableActions: ['click'] }])))
        .resolves.toMatchObject({ kind: 'authorize' });
    expect(gateEvaluate).toHaveBeenCalledTimes(2);
});

it('lets ordinary first-time value entry bypass the semantic gate', async () => {
    const p = materialPlanner();
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.entries(criteria)
        .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).action === 'input')?.[0] ?? 'no_match'));
    const gateEvaluate = vi.fn();
    const controller = new JevFillController({
        model: p.model, evaluate, taskInput: p.material.request,
        actionGate: new JevActionGate({ evaluate: gateEvaluate }),
    });

    await expect(controller.next(page(1, [{ accessibleName: '金额', value: '' }])))
        .resolves.toMatchObject({ kind: 'actions', actions: [{ action: { type: 'input', value: '553' } }] });
    expect(gateEvaluate).not.toHaveBeenCalled();
});

it('lets JEV choose a coupled prepared value without offering it to an unrelated writable field', async () => {
    const p = materialPlanner();
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) =>
        Object.entries(criteria).find(([, raw]) => JSON.parse(raw).label === '金额' && JSON.parse(raw).value === '553')?.[0] ?? 'c0'));
    const controller = new JevFillController({
        model: p.model, evaluate, taskInput: p.material.request,
    });

    await expect(controller.next(page(1, [
        { accessibleName: '金额', value: '' },
        { accessibleName: '说明', value: '' },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', target: { elementId: 'e0' }, value: '553' } }],
    });
    expect(evaluate).not.toHaveBeenCalled();
});

it('uses field intents to compile two distinct values into their unique matching fields', async () => {
    const material = {
        version: 1,
        request: '创建高铁票 553 元记录',
        values: [
            { id: 'v-name', revision: 1, value: '高铁票', source: 'user' },
            { id: 'v-amount', revision: 1, value: '553', source: 'user' },
        ],
        goals: [{
            id: 'g-record', outcome: '创建名称为高铁票、金额为 553 的记录', objectRef: '记录',
            dependsOn: [], valueRefs: ['v-name', 'v-amount'], fieldIntents: [
                { id: 'intent-name', meaning: '名称或说明', valueRef: 'v-name' },
                { id: 'intent-amount', meaning: '金额', valueRef: 'v-amount' },
            ], hints: [],
        }],
        gaps: [], coverage: [{ requirement: '创建记录', goalIds: ['g-record'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => {
        const candidates = Object.entries(criteria);
        return candidates.find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === '名称' && JSON.parse(raw).value === '高铁票')?.[0]
            ?? candidates.find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === '金额' && JSON.parse(raw).value === '553')?.[0]
            ?? candidates.find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === '保存记录')?.[0]
            ?? 'no_match';
    }));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await expect(controller.next(page(1, [
        { accessibleName: '名称', value: '' }, { accessibleName: '金额', value: '' },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code', actions: [{ action: { type: 'input', target: { elementId: 'e0' }, value: '高铁票' } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(2, [
        { accessibleName: '名称', value: '高铁票' }, { accessibleName: '金额', value: '' },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code', actions: [{ action: { type: 'input', target: { elementId: 'e1' }, value: '553' } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(3, [
        { accessibleName: '名称', value: '高铁票' }, { accessibleName: '金额', value: '553' },
        { tagName: 'button', accessibleName: '保存记录', availableActions: ['click'] },
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'jev', actions: [{ action: { type: 'click', target: { elementId: 'e2' } } }],
    });
    expect(evaluate).toHaveBeenCalledTimes(1);
});

it('uses a unique static multi-value summary as completion evidence before advancing the next goal', async () => {
    const material = {
        version: 1,
        request: '创建两条记录',
        values: [
            { id: 'v-name', revision: 1, value: '高铁票', source: 'user' },
            { id: 'v-amount', revision: 1, value: '553', source: 'user' },
            { id: 'v-next', revision: 1, value: '480', source: 'user' },
        ],
        goals: [
            { id: 'g-first', outcome: '创建高铁票 553 记录', objectRef: '第一条记录', dependsOn: [], valueRefs: ['v-name', 'v-amount'], fieldIntents: [
                { id: 'intent-first-name', meaning: '名称', valueRef: 'v-name' },
                { id: 'intent-first-amount', meaning: '金额', valueRef: 'v-amount' },
            ], hints: [] },
            { id: 'g-second', outcome: '创建工作餐 480 记录', objectRef: '第二条记录', dependsOn: ['g-first'], valueRefs: ['v-next'], fieldIntents: [{ id: 'intent-second-amount', meaning: '金额', valueRef: 'v-next' }], hints: [] },
        ],
        gaps: [], coverage: [{ requirement: '创建两条记录', goalIds: ['g-first', 'g-second'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.entries(criteria)
        .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === '新增记录')?.[0] ?? 'no_match'));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    const savedPage = page(1, [{ tagName: 'button', accessibleName: '新增记录', availableActions: ['click'] }]);
    savedPage.content = '已创建第一条记录：高铁票 553';
    await expect(controller.next(savedPage)).resolves.toMatchObject({ kind: 'actions', operationId: 'g-second', decisionOrigin: 'jev' });
    expect(evaluate).toHaveBeenCalledTimes(1);
});

it('uses one unique structural object scope as completion evidence before a separate confirmation goal', async () => {
    const material = {
        version: 1,
        request: '填写高铁票 553 元，然后确认',
        values: [
            { id: 'v-name', revision: 1, value: '高铁票', source: 'user' },
            { id: 'v-amount', revision: 1, value: '553', source: 'user' },
        ],
        goals: [
            { id: 'g-row', outcome: '高铁票金额已填写为 553', objectRef: '高铁票费用', dependsOn: [], valueRefs: ['v-name', 'v-amount'], fieldIntents: [
                { id: 'intent-row-name', meaning: '类型', valueRef: 'v-name' },
                { id: 'intent-row-amount', meaning: '金额', valueRef: 'v-amount' },
            ], hints: ['金额字段使用 553'] },
            { id: 'g-confirm', outcome: '填写结果已确认', objectRef: '填写结果', dependsOn: ['g-row'], valueRefs: [], hints: ['点击确认'] },
        ],
        gaps: [], coverage: [{ requirement: '填写并确认', goalIds: ['g-row', 'g-confirm'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.entries(criteria)
        .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === '确认')?.[0] ?? 'no_match'));
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'session' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 3 });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, objectJournal: journal, taskInput: material.request,
    });
    const observation = page(1, [
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'row-train' }, tagName: 'section', role: 'row', accessibleName: '费用', rowContext: '高铁票', availableActions: [] },
        {
            handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'amount-train' },
            parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'row-train' },
            accessibleName: '金额', value: '553', state: { readOnly: true }, availableActions: [],
        },
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'confirm' }, tagName: 'button', accessibleName: '确认', availableActions: ['click'] },
    ]);

    await expect(controller.next(observation)).resolves.toMatchObject({
        kind: 'actions', operationId: 'g-confirm', actions: [{ action: { type: 'click', target: { elementId: 'confirm' } } }],
    });
    expect(journal.objectBinding('g-row')).toMatchObject({ goalId: 'g-row', ownerContext: '高铁票', anchors: ['高铁票', '553'] });
});

it('completes a value-free transition goal from a satisfied SDK click readback', async () => {
    const material = {
        version: 1, request: '确认填写结果', values: [],
        goals: [{ id: 'g-confirm', outcome: '填写结果已确认', objectRef: '填写结果', dependsOn: [], valueRefs: [], hints: ['点击确认'] }],
        gaps: [], coverage: [{ requirement: '确认填写结果', goalIds: ['g-confirm'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.entries(criteria)
        .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === '确认')?.[0] ?? 'no_match'));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });

    await expect(controller.next(page(1, [{ tagName: 'button', accessibleName: '确认', availableActions: ['click'] }])))
        .resolves.toMatchObject({ kind: 'actions', operationId: 'g-confirm' });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(page(2, [{ tagName: 'button', accessibleName: '确认', availableActions: ['click'] }])))
        .resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'POSTCONDITION_NOT_OBSERVED' });
    expect(evaluate).toHaveBeenCalledTimes(1);
});

it('does not treat a visible click target label as completed data-value evidence', async () => {
    const material = {
        version: 1, request: '点击确认金额',
        values: [{ id: 'v-label', revision: 1, value: '确认金额', source: 'user-request' }],
        goals: [{ id: 'g-confirm', outcome: '确认金额操作生效', objectRef: '确认金额控件', dependsOn: [], valueRefs: ['v-label'], fieldIntents: [{ id: 'intent-label', meaning: '确认目标', valueRef: 'v-label' }], hints: [] }],
        gaps: [], coverage: [{ requirement: '点击确认金额', goalIds: ['g-confirm'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.entries(criteria)
        .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === '确认金额')?.[0] ?? 'no_match'));
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate, taskInput: material.request,
    });
    const observation = page(1, [{ tagName: 'button', accessibleName: '确认金额', availableActions: ['click'] }]);
    observation.content = '确认金额\n未确认';

    await expect(controller.next(observation)).resolves.toMatchObject({
        kind: 'actions', operationId: 'g-confirm', actions: [{ action: { type: 'click' } }],
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    const confirmed = page(2, [{ tagName: 'button', accessibleName: '确认金额', availableActions: ['click'] }]);
    confirmed.content = '确认金额\n已确认';
    await expect(controller.next(confirmed)).resolves.toMatchObject({ kind: 'complete' });
});

it('does not treat an unselected native option as completion evidence', async () => {
    const material = {
        version: 1, request: '部门选择财务部',
        values: [{ id: 'v-department', revision: 1, value: '财务部', source: 'user-request' }],
        goals: [{ id: 'g-department', outcome: '部门已选择财务部', objectRef: '部门', dependsOn: [], valueRefs: ['v-department'], fieldIntents: [{ id: 'intent-department', meaning: '部门', valueRef: 'v-department' }], hints: ['部门：财务部'] }],
        gaps: [], coverage: [{ requirement: '部门选择财务部', goalIds: ['g-department'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => result(request, (_key, criteria) =>
            Object.entries(criteria).find(([, raw]) => JSON.parse(raw).action === 'select')?.[0] ?? 'c0'), taskInput: material.request,
    });
    const observation = page(1, [{
        tagName: 'select', accessibleName: '部门请选择财务部技术部', rowContext: '部门', value: '', availableActions: ['select'],
        choices: [{ text: '请选择', value: '', disabled: false }, { text: '财务部', value: 'finance', disabled: false }, { text: '技术部', value: 'engineering', disabled: false }],
    }]);
    observation.content = '部门 请选择 财务部';

    await expect(controller.next(observation)).resolves.toMatchObject({
        kind: 'actions', operationId: 'g-department',
        actions: [{ action: { type: 'select', value: 'finance' } }],
    });
    const selected = page(2, [{
        tagName: 'select', accessibleName: '部门请选择财务部技术部', rowContext: '部门', value: 'finance', availableActions: ['select'],
        choices: [{ text: '请选择', value: '', disabled: false }, { text: '财务部', value: 'finance', disabled: false }, { text: '技术部', value: 'engineering', disabled: false }],
    }]);
    selected.content = '部门 财务部';
    await expect(controller.next(selected)).resolves.toMatchObject({ kind: 'complete' });
});

it('asks the semantic gate whether an unobserved repeated action should retry', async () => {
    const p = materialPlanner();
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.entries(criteria)
        .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).action === 'input')?.[0] ?? 'no_match'));
    const gateEvaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
        model: 'jev-1.13.0', usage: { input_tokens: 12, output_tokens: 1 },
        answers: Object.fromEntries(Object.entries(request.questions).map(([id]) => [id, choiceAnswer(
            id === 'repeat_judgment' ? 'needed' : 'ordinary',
            id === 'repeat_judgment' ? { needed: 1, redundant: 0, uncertain: 0 } : { ordinary: 1, authorization_needed: 0, uncertain: 0 },
        )])),
    }));
    const controller = new JevFillController({
        model: p.model, evaluate, taskInput: p.material.request,
        actionGate: new JevActionGate({ evaluate: gateEvaluate }),
    });
    const snapshot = page(1, [{ accessibleName: '金额', value: '' }]);

    await expect(controller.next(snapshot)).resolves.toMatchObject({ kind: 'actions' });
    controller.noteActionResult({ status: 'succeeded', effect: 'not-observed' });
    await expect(controller.next(page(2, [{ accessibleName: '金额', value: '' }]))).resolves.toMatchObject({ kind: 'actions' });
    expect(gateEvaluate).toHaveBeenCalledTimes(2);
    expect((gateEvaluate.mock.calls[0]![0] as { state: { previousExecution: unknown } }).state.previousExecution)
        .toMatchObject({ dispatch: 'sent', effect: 'not-observed' });
});

it('pages more than 255 live candidates without truncating the action space or exceeding a JEV question limit', async () => {
    const p = materialPlanner();
    const requests: JevRequest[] = [];
    const evaluate = vi.fn(async (request: JevRequest) => {
        requests.push(request);
        const actionPage = (request.state as any).coverage.cursor === 0 ? 1 : 2;
        return result(request, (key, _criteria) => key === 'candidate_feasible' && actionPage === 1
            ? 'none' : actionPage === 1 ? 'c0' : 'c299');
    });
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: p.material.request });
    const decision = await controller.next(page(1, Array.from({ length: 300 }, (_, index) => ({
        tagName: 'button', accessibleName: `候选 ${index}`, availableActions: ['click'],
    }))));

    expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { target: { elementId: 'e299' } } }] });
    expect(new Set(requests.map(r => (r.state as any).coverage.cursor)).size).toBe(2);
    expect(requests.every(request => Object.values(request.questions).every(question => Object.keys(question.criteria ?? {}).length <= 255))).toBe(true);
    expect(JSON.stringify(requests[0]!.state)).toContain('omittedCount');
    expect(JSON.stringify(requests[0]!.state)).toContain('50');
});

it('projects only current-goal evidence and preserves a relevant tail action without fixed-prefix paging', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = {
        ...p.material,
        request: 'PRIVATE full user request that must not be repeated',
        values: [],
        goals: [{ id: 'g-save', outcome: 'Save the travel record', objectRef: 'travel record', dependsOn: [], valueRefs: [], fieldIntents: [], hints: ['Save record'] }],
        coverage: [{ requirement: 'Save record', goalIds: ['g-save'], gapIds: [] }],
    };
    state.taskInput = state.material.request;
    state.planFactsVersion = state.factsVersion;
    const requests: JevRequest[] = [];
    const metadata: JevDecisionMetadata[] = [];
    const evaluate = vi.fn(async (request: JevRequest, _signal?: AbortSignal, details?: JevDecisionMetadata) => {
        metadata.push(details!);
        requests.push(request);
        const target = Object.entries(candidateCriteria(request, request.questions.next_action!.criteria!)).find(([, raw]) => JSON.parse(raw).label === 'Save record')?.[0] ?? 'no_match';
        return result(request, () => target);
    });
    const controller = new JevFillController({ state, model: p.model, evaluate, taskInput: state.material.request });

    await controller.next(page(7, [
        ...Array.from({ length: 300 }, (_, index) => ({ tagName: 'button', accessibleName: `Unrelated ${index}`, availableActions: ['click'] })),
        { tagName: 'button', accessibleName: 'Save record', availableActions: ['click'] },
    ]));

    expect(requests).toHaveLength(1);
    const wire = JSON.stringify(requests[0]);
    expect(wire).not.toContain('PRIVATE full user request');
    expect(wire).not.toContain('Unrelated 0');
    expect(wire).toContain('Save record');
    expect(metadata[0]).toMatchObject({
        projection: {
            questionKind: 'dispatch', observationId: 'o7',
            included: { candidates: 1, values: 0 },
            omitted: expect.arrayContaining([expect.objectContaining({ reason: 'irrelevant', expandable: true })]),
            inputBytes: expect.any(Number),
        },
    });
});

it('expands from a misleading relevance hit into the remaining deduplicated candidates until a tail action is found', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = {
        ...p.material,
        request: 'Save the travel record',
        values: [],
        goals: [{ id: 'g-save', outcome: 'Save the travel record', objectRef: 'travel record', dependsOn: [], valueRefs: [], fieldIntents: [], hints: [] }],
        coverage: [{ requirement: 'Save the travel record', goalIds: ['g-save'], gapIds: [] }],
    };
    state.taskInput = state.material.request;
    state.planFactsVersion = state.factsVersion;
    const requests: JevRequest[] = [];
    const metadata: JevDecisionMetadata[] = [];
    const evaluate = vi.fn(async (request: JevRequest, _signal?: AbortSignal, details?: JevDecisionMetadata) => {
        metadata.push(details!);
        requests.push(request);
        const correct = Object.entries((request.state as any).candidates).map(([id, fact]) => [id, JSON.stringify(fact)] as const)
            .find(([, raw]) => JSON.parse(raw).id === 'e301')?.[0];
        return result(request, key => correct ?? (key === 'candidate_feasible' ? 'none' : Object.keys((request.state as any).candidates)[0]!));
    });
    const controller = new JevFillController({ state, model: p.model, evaluate, taskInput: state.material.request });

    const decision = await controller.next(page(9, [
        { tagName: 'button', accessibleName: 'Save the travel record', availableActions: ['click'] },
        ...Array.from({ length: 300 }, (_, index) => ({ tagName: 'button', accessibleName: `Background ${index}`, availableActions: ['click'] })),
        { tagName: 'button', accessibleName: '✓', availableActions: ['click'] },
    ]));

    expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { target: { elementId: 'e301' } } }] });
    expect(requests.length).toBeGreaterThan(2);
    expect(Object.values((requests[0]!.state as any).candidates)).toHaveLength(1);
    expect(Object.values((requests[0]!.state as any).candidates).map((c: any) => c.label))
        .toEqual(['Save the travel record']);
    const projectedIds = requests.flatMap(request => Object.values((request.state as any).candidates).map((c: any) => c.id));
    expect(new Set(projectedIds).size).toBe(302);
    expect(projectedIds).toContain('e301');
    expect(metadata[0]!.projection!.omitted)
        .toEqual(expect.arrayContaining([expect.objectContaining({ reason: 'irrelevant', expandable: true })]));
});

it('keeps an independent completed goal when a versioned patch changes only a later goal', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = p.material;
    state.planFactsVersion = state.factsVersion;
    state.completed.add('g-first');
    const controller = new JevFillController({ state, model: p.model, evaluate: vi.fn(), taskInput: p.material.request });
    const patched = controller.applyPatch({
        baseVersion: 1,
        values: [{ id: 'v-second', revision: 2, value: '481', source: 'user correction' }],
        goals: [], gaps: [], resolvedGapIds: [],
    });

    expect(patched).toMatchObject({ kind: 'applied', changedGoalIds: ['g-second'] });
    expect(state.completed.has('g-first')).toBe(true);
    expect(state.completed.has('g-second')).toBe(false);
});

it('clears only the changed goal missing-binding evidence after a versioned patch', () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = p.material;
    state.planFactsVersion = state.factsVersion;
    state.blockedEvidence.set('material:g-first:OBJECT_BINDING_MISSING', 'first-surface');
    state.blockedEvidence.set('material:g-second:OBJECT_BINDING_MISSING', 'second-surface');
    state.blockedEvidence.set('material:g-first:observation:MISSING_SURFACE', 'first-observation');
    state.blockedEvidence.set('material:g-second:observation:MISSING_SURFACE', 'second-observation');
    const controller = new JevFillController({ state, model: p.model, evaluate: vi.fn(), taskInput: p.material.request });

    expect(controller.applyPatch({
        baseVersion: 1,
        values: [{ id: 'v-second', revision: 2, value: '481', source: 'user correction' }],
        goals: [], gaps: [], resolvedGapIds: [],
    })).toMatchObject({ kind: 'applied', changedGoalIds: ['g-second'] });

    expect(state.blockedEvidence.get('material:g-first:OBJECT_BINDING_MISSING')).toBe('first-surface');
    expect(state.blockedEvidence.get('material:g-first:observation:MISSING_SURFACE')).toBe('first-observation');
    expect(state.blockedEvidence.has('material:g-second:OBJECT_BINDING_MISSING')).toBe(false);
    expect(state.blockedEvidence.has('material:g-second:observation:MISSING_SURFACE')).toBe(false);
});

it('clears a stored object binding when a stable goal id changes object', () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = p.material;
    state.planFactsVersion = state.factsVersion;
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'changed-object' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 1 });
    journal.recordObjectBinding({
        materialVersion: 1, goalId: 'g-second', objectRef: '第二条费用',
        ownerIdentity: 'first-row', ownerInstanceId: 'first-row-instance', ownerContext: '第一条费用', anchors: ['480'],
    });
    const controller = new JevFillController({
        state, objectJournal: journal, model: p.model, evaluate: vi.fn(), taskInput: p.material.request,
    });
    const original = p.material.goals.find(goal => goal.id === 'g-second')!;

    expect(controller.applyPatch({
        baseVersion: 1, values: [],
        goals: [{ ...original, objectRef: '新的第二条费用对象' }], gaps: [], resolvedGapIds: [],
    })).toMatchObject({ kind: 'applied', changedGoalIds: ['g-second'] });
    expect(journal.objectBinding('g-second')).toBeUndefined();
});

it('clears observation blockers when full PLAN changes a stable goal id', async () => {
    const oldMaterial: TaskMaterial = {
        version: 1, request: 'Set region',
        values: [{ id: 'v-region', revision: 1, value: 'North', source: 'user-request' }],
        goals: [{
            id: 'g-region', outcome: 'Region is North', objectRef: 'Profile', dependsOn: [],
            valueRefs: ['v-region'], completion: 'field_state', hints: [],
            fieldIntents: [{ id: 'i-region', meaning: 'Region', valueRef: 'v-region' }],
        }],
        gaps: [{ id: 'gap-page', goalIds: ['g-region'], kind: 'page_evidence', detail: 'Region field is not visible' }],
        coverage: [{ requirement: 'Set region', goalIds: ['g-region'], gapIds: ['gap-page'] }],
    };
    const nextMaterial: TaskMaterial = {
        ...oldMaterial,
        version: 2,
        request: 'Set region to South',
        values: [{ id: 'v-region', revision: 2, value: 'South', source: 'user-request' }],
        goals: [{
            ...oldMaterial.goals[0]!, outcome: 'Region is South',
        }],
    };
    const state = createJevControllerState();
    state.material = oldMaterial;
    state.taskInput = oldMaterial.request;
    state.planVersion = oldMaterial.version;
    state.planFactsVersion = state.factsVersion;
    const unchanged = page(1, [{ tagName: 'input', accessibleName: 'Current page evidence', value: '', availableActions: ['input'] }]);
    const oldController = new JevFillController({
        state, model: { bindTools: () => ({ invoke: vi.fn() }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: oldMaterial.request,
    });
    await expect(oldController.next(unchanged)).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'MISSING_SURFACE', stop: { kind: 'need_observation' },
    });

    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: nextMaterial }] });
    const changedController = new JevFillController({
        state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: nextMaterial.request,
    });
    await expect(changedController.next(unchanged)).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'MISSING_SURFACE', stop: { kind: 'need_observation' },
    });
    expect(invoke).toHaveBeenCalledOnce();
});

it('uses the PLAN tool for a local material gap and preserves unrelated completed goals', async () => {
    const p = materialPlanner();
    const material: TaskMaterial = structuredClone(p.material);
    material.gaps.push({ id: 'gap-second', goalIds: ['g-second'], kind: 'plan', detail: '第二条目标需要补充' });
    material.coverage[1]!.gapIds.push('gap-second');
    const state = createJevControllerState();
    state.material = material;
    state.planFactsVersion = state.factsVersion;
    state.completed.add('g-first');
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan_patch', args: {
        baseVersion: 1, values: [], goals: [], gaps: [], resolvedGapIds: ['gap-second'],
    } }] });
    const bindTools = vi.fn((_tools: unknown, _options: unknown) => ({ invoke }));
    const controller = new JevFillController({
        state, model: { bindTools } as unknown as BaseChatModel, evaluate: vi.fn(), taskInput: p.material.request,
    });

    await expect(controller.patchMaterial(page(1, [{ accessibleName: '金额', value: '' }]), 'MATERIAL_GAP', '补充第二条目标'))
        .resolves.toBeUndefined();
    expect(bindTools.mock.calls[0]![1]).toMatchObject({ tool_choice: 'fill_plan_patch' });
    expect(state.material).toMatchObject({ version: 2, gaps: [] });
    expect(state.completed.has('g-first')).toBe(true);
    expect(state.completed.has('g-second')).toBe(false);
});

it('does not advance material version for a no-op PLAN patch', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = p.material;
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan_patch', args: {
        baseVersion: 1, values: [], goals: [], gaps: [], resolvedGapIds: [],
    } }] });
    const controller = new JevFillController({ state,
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: p.material.request });

    await expect(controller.patchMaterial(page(1, [{ accessibleName: '金额', value: '' }]), 'MATERIAL_GAP', '补全材料'))
        .rejects.toThrow('PLAN_PATCH_NO_PROGRESS');
    expect(state.material.version).toBe(1);
});

it('uses journal object evidence to update only the previously bound object after same-name rows reorder', async () => {
    const material = {
        version: 1,
        request: '填写两条费用：高铁票 553 元、工作餐 520 元',
        values: [
            { id: 'v-first-name', revision: 1, value: '高铁票', source: 'user-request' },
            { id: 'v-first-amount', revision: 1, value: '553', source: 'user-request' },
            { id: 'v-second-name', revision: 1, value: '工作餐', source: 'user-request' },
            { id: 'v-second-amount', revision: 1, value: '520', source: 'user-request' },
        ],
        goals: [
            { id: 'g-first', outcome: '第一条费用为高铁票 553', objectRef: '第一条费用', dependsOn: [], valueRefs: ['v-first-name', 'v-first-amount'], fieldIntents: [
                { id: 'intent-first-name', meaning: '名称', valueRef: 'v-first-name' },
                { id: 'intent-first-amount', meaning: '金额', valueRef: 'v-first-amount' },
            ], hints: ['名称使用高铁票', '金额使用553'] },
            { id: 'g-second', outcome: '第二条费用为工作餐 520', objectRef: '第二条费用', dependsOn: ['g-first'], valueRefs: ['v-second-name', 'v-second-amount'], fieldIntents: [
                { id: 'intent-second-name', meaning: '名称', valueRef: 'v-second-name' },
                { id: 'intent-second-amount', meaning: '金额', valueRef: 'v-second-amount' },
            ], hints: ['名称使用工作餐', '金额使用520'] },
        ],
        gaps: [], coverage: [{ requirement: '填写两条费用', goalIds: ['g-first', 'g-second'], gapIds: [] }],
    };
    const state = createJevControllerState();
    state.material = material;
    state.planVersion = 1;
    state.planFactsVersion = 0;
    state.completed.add('g-first');
    state.completed.add('g-second');
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'session-1' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 4 });
    journal.recordObjectBinding({
        materialVersion: 1, goalId: 'g-second', objectRef: '第二条费用',
        ownerIdentity: 'old-row-second', ownerContext: '工作餐 520', anchors: ['工作餐', '520'],
    });
    const invoke = vi.fn();
    const controller = new JevFillController({
        state, objectJournal: journal,
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => result(request, (_key, criteria) =>
            Object.entries(criteria).find(([, raw]) => JSON.parse(raw).ownerContext === '工作餐 520')?.[0] ?? 'c0'), taskInput: material.request,
    });
    expect(controller.applyPatch({
        baseVersion: 1,
        values: [{ id: 'v-second-amount', revision: 2, value: '480', source: 'user-correction' }],
        goals: [{ ...material.goals[1]!, outcome: '第二条费用为工作餐 480', hints: ['名称使用工作餐', '金额使用480'] }],
        gaps: [], resolvedGapIds: [],
    })).toMatchObject({ kind: 'applied', changedGoalIds: ['g-second'] });

    const reordered = page(2, [
        { handle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'row-second' }, tagName: 'section', role: 'row', accessibleName: '费用', rowContext: '工作餐 520', availableActions: [] },
        { handle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'second-amount' }, parentHandle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'row-second' }, accessibleName: '金额', value: '520' },
        { handle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'row-first' }, tagName: 'section', role: 'row', accessibleName: '费用', rowContext: '高铁票 553', availableActions: [] },
        { handle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'first-amount' }, parentHandle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'row-first' }, accessibleName: '金额', value: '553' },
    ]);
    journal.recordObservation({ documentId: 'd', observationId: 'o2', pageRevision: 2, elementCount: 4 });

    await expect(controller.next(reordered)).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'jev', operationId: 'g-second',
        actions: [{ action: { type: 'input', target: { elementId: 'second-amount' }, value: '480' } }],
    });
    expect(state.completed.has('g-first')).toBe(true);
    expect(invoke).not.toHaveBeenCalled();
});

it('records a completed goal object binding from current observable values', async () => {
    const p = materialPlanner();
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'session' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 2 });
    const controller = new JevFillController({
        model: p.model, evaluate: vi.fn(), objectJournal: journal, taskInput: p.material.request,
    });
    const saved = page(1, [
        { tagName: 'div', accessibleName: '第一条费用 金额 553', rowContext: '第一条费用 金额 553', availableActions: [] },
        { tagName: 'button', accessibleName: '新增费用', availableActions: ['click'] },
    ]);
    saved.content = '第一条费用 金额 553';

    await expect(controller.next(saved)).resolves.toMatchObject({ kind: 'fallback' });
    expect(journal.objectBinding('g-first')).toMatchObject({
        materialVersion: 1,
        goalId: 'g-first',
        objectRef: '第一条费用',
        ownerContext: '第一条费用 金额 553',
        anchors: ['553'],
    });
});

it('records the uniquely selected writable object before its value action is dispatched', async () => {
    const material = {
        version: 1, request: '工作餐金额填写 520',
        values: [
            { id: 'v-name', revision: 1, value: '工作餐', source: 'user-request' },
            { id: 'v-amount', revision: 1, value: '520', source: 'user-request' },
        ],
        goals: [{ id: 'g-meal', outcome: '工作餐金额为 520', objectRef: '工作餐费用', dependsOn: [], valueRefs: ['v-name', 'v-amount'], fieldIntents: [
            { id: 'intent-meal-name', meaning: '类型', valueRef: 'v-name' },
            { id: 'intent-meal-amount', meaning: '金额', valueRef: 'v-amount' },
        ], hints: ['金额使用520'] }],
        gaps: [], coverage: [{ requirement: '填写工作餐金额', goalIds: ['g-meal'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'session' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 2 });
    const controller = new JevFillController({
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => result(request, (_key, criteria) =>
            Object.entries(criteria).find(([, raw]) => JSON.parse(raw).value === '520')?.[0] ?? 'c0'), objectJournal: journal, taskInput: material.request,
    });
    const observation = page(1, [
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'row-meal' }, tagName: 'section', role: 'row', rowContext: '工作餐 金额', availableActions: [] },
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'amount-meal' }, parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'row-meal' }, accessibleName: '金额', value: '' },
    ]);

    await expect(controller.next(observation)).resolves.toMatchObject({
        kind: 'actions', actions: [{ action: { type: 'input', target: { elementId: 'amount-meal' }, value: '520' } }],
    });
    expect(journal.objectBinding('g-meal')).toMatchObject({
        goalId: 'g-meal', ownerContext: '工作餐 金额', anchors: ['工作餐'],
    });
});

it('binds the observed owner after a partial readback without requiring future values', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Fill one draft line',
        values: [
            { id: 'v-type', revision: 1, value: 'Travel', source: 'user-request' },
            { id: 'v-amount', revision: 1, value: '20', source: 'user-request' },
        ],
        goals: [{
            id: 'g-line', outcome: 'The draft line has its type and amount', objectRef: 'Requested expense', dependsOn: [],
            valueRefs: ['v-type', 'v-amount'], completion: 'field_state', hints: [],
            fieldIntents: [
                { id: 'i-type', meaning: 'Primary Type', valueRef: 'v-type' },
                { id: 'i-amount', meaning: 'Amount', valueRef: 'v-amount' },
            ],
        }],
        gaps: [], coverage: [{ requirement: 'Fill one draft line', goalIds: ['g-line'], gapIds: [] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'progressive-object' });
    const controller = new JevFillController({
        objectJournal: journal,
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: vi.fn(async (): Promise<JevResponse> => { throw new Error('JEV must not be called'); }),
        taskInput: material.request,
    });
    const row = (revision: number, id: string, typeLabel: string, type: string) => {
        const parentHandle = { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: `${id}-row` };
        return [
            { handle: parentHandle, instanceId: `${id}-row-instance`, tagName: 'section', role: 'row',
                accessibleName: 'Draft line', rowContext: 'Draft line' },
            { handle: { ...parentHandle, elementId: `${id}-type` }, parentHandle, accessibleName: typeLabel, value: type },
            { handle: { ...parentHandle, elementId: `${id}-amount` }, parentHandle, accessibleName: 'Amount', value: '' },
        ];
    };
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 6 });
    await expect(controller.next(page(1, [
        ...row(1, 'primary', 'Primary Type', ''), ...row(1, 'secondary', 'Secondary Type', ''),
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', target: { elementId: 'primary-type' }, value: 'Travel' } }],
    });
    expect(journal.objectBinding('g-line')).toBeUndefined();
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });

    journal.recordObservation({ documentId: 'd', observationId: 'o2', pageRevision: 2, elementCount: 6 });
    await expect(controller.next(page(2, [
        ...row(2, 'secondary', 'Secondary Type', ''), ...row(2, 'primary', 'Primary Type', 'Travel'),
    ]))).resolves.toMatchObject({
        kind: 'actions', decisionOrigin: 'code',
        actions: [{ action: { type: 'input', target: { elementId: 'primary-amount' }, value: '20' } }],
    });
    expect(journal.objectBinding('g-line')).toMatchObject({
        ownerInstanceId: 'primary-row-instance', anchors: ['Travel'],
    });
});

it('refuses to guess when stored object anchors match more than one current object', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = p.material;
    state.planFactsVersion = 0;
    state.completed.add('g-first');
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'session' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 4 });
    journal.recordObjectBinding({ materialVersion: 1, goalId: 'g-second', objectRef: '第二条费用', ownerIdentity: 'old', anchors: ['480'] });
    const controller = new JevFillController({ state, objectJournal: journal, model: p.model, evaluate: vi.fn(), taskInput: p.material.request });

    await expect(controller.next(page(2, [
        { handle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'row-a' }, tagName: 'section', role: 'row', rowContext: '费用 480', availableActions: [] },
        { handle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'amount-a' }, parentHandle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'row-a' }, accessibleName: '金额', value: '' },
        { handle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'row-b' }, tagName: 'section', role: 'row', rowContext: '费用 480', availableActions: [] },
        { handle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'amount-b' }, parentHandle: { documentId: 'd', observationId: 'o2', pageRevision: 2, elementId: 'row-b' }, accessibleName: '金额', value: '' },
    ]))).resolves.toMatchObject({ kind: 'need_patch', reasonCode: 'OBJECT_BINDING_AMBIGUOUS' });
});

it('stops an unchanged repeated missing object binding after one reobservation', async () => {
    const material: TaskMaterial = {
        version: 1, request: 'Update the saved line amount',
        values: [{ id: 'v-amount', revision: 1, value: '480', source: 'user-request' }],
        goals: [{
            id: 'g-line', outcome: 'The saved line amount is 480', objectRef: 'saved line', dependsOn: [],
            valueRefs: ['v-amount'], completion: 'object_state', hints: [],
            fieldIntents: [{ id: 'i-amount', meaning: 'Amount', valueRef: 'v-amount' }],
        }],
        gaps: [], coverage: [{ requirement: 'Update saved line', goalIds: ['g-line'], gapIds: [] }],
    };
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'session' });
    journal.recordObservation({ documentId: 'd', observationId: 'o0', pageRevision: 0, elementCount: 1 });
    journal.recordObjectBinding({
        materialVersion: 1, goalId: 'g-line', objectRef: 'saved line',
        ownerIdentity: 'missing-owner', ownerContext: 'saved line', anchors: ['480'],
    });
    const controller = new JevFillController({
        state, objectJournal: journal,
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: material.request,
    });
    const unchanged = (revision: number) => page(revision, [
        { tagName: 'button', accessibleName: 'Continue', availableActions: ['click'] },
    ]);

    await expect(controller.next(unchanged(1))).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'OBJECT_BINDING_MISSING',
        stop: { kind: 'need_observation', reason: 'MISSING_SURFACE' },
    });
    await expect(controller.next(unchanged(2))).resolves.toMatchObject({
        kind: 'need_patch', reasonCode: 'OBJECT_BINDING_MISSING_STALLED',
        stop: { kind: 'protocol_error', reason: 'OBJECT_BINDING_MISSING_STALLED' },
    });
});

it('rejects JEV completion when the new observation shows the wrong object or stale value', async () => {
    const p = materialPlanner();
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.entries(criteria)
        .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === '新建费用')?.[0] ?? 'c0',
    (request.state as { page: { pageRevision: number } }).page.pageRevision === 2 ? 'done' : 'continue'));
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: p.material.request });
    expect(await controller.next(page(1, [{ tagName: 'button', accessibleName: '新建费用', availableActions: ['click'] }]))).toMatchObject({ kind: 'actions' });
    expect(await controller.next(page(2, [{ tagName: 'div', accessibleName: '第二条费用 金额 999', availableActions: [] }, { tagName: 'button', accessibleName: '继续', availableActions: ['click'] }]))).toMatchObject({
        kind: 'actions', actions: [{ action: { type: 'click' } }],
    });
});

it('accepts a field goal completion when its labeled target has the prepared value on a fresh revision', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => evaluate.mock.calls.length === 1
        ? Object.entries(criteria).find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).action === 'input')?.[0] ?? 'no_match'
        : evaluate.mock.calls.length === 2 ? 'complete' : 'no_match'));
    const controller = new JevFillController({ state, model: p.model, evaluate, taskInput: p.material.request });

    expect(await controller.next(page(1, [{ accessibleName: '金额', value: '' }]))).toMatchObject({ kind: 'actions' });
    await controller.next(page(2, [{ accessibleName: '金额', value: '553' }]));

    expect(state.completed.has('g-first')).toBe(true);
});

it('accepts current live evidence when a goal was satisfied before the controller dispatched it', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    const evaluate = vi.fn(async (request: JevRequest) => result(request, () => evaluate.mock.calls.length === 1 ? 'complete' : 'no_match'));
    const controller = new JevFillController({ state, model: p.model, evaluate, taskInput: p.material.request });

    await controller.next(page(1, [{ accessibleName: '第一条费用', value: '553' }]));

    expect(state.completed.has('g-first')).toBe(true);
    expect(state.goalDispatches.has('g-first')).toBe(false);
    expect(evaluate).not.toHaveBeenCalled();
});
it('prepares once, batches independent exact values, then rebinds a dependent field on the new snapshot', async () => {
    const p = planner([slot('Name', 'Alice'), slot('Amount', '001.2300'), slot('City', 'Paris', ['Name'])]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, (key, c) => Object.keys(c).find(k => k !== 'no_match' && JSON.stringify((r.state as {
        elements: {
            id: string;
            label: string;
        }[];
    }).elements.find(e => e.id === JSON.parse(c[k]!).id)).includes(key.slice(5))) ?? 'no_match'));
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill it' });
    const first = await controller.next(page(1, [{ accessibleName: 'Name', value: '' }, { accessibleName: 'Amount', value: '' }]));
    expect(first.kind).toBe('actions');
    if (first.kind !== 'actions')
        return;
    expect(first.actions.map(a => 'value' in a.action ? a.action.value : '')).toEqual(['Alice']);
    expect(await controller.next(page(2, [{ accessibleName: 'Name', value: 'Alice' }, { accessibleName: 'Amount', value: '' }]))).toMatchObject({ kind: 'actions', actions: [{ action: { value: '001.2300' } }] });
    const second = await controller.next(page(2, [{ accessibleName: 'Name', value: 'Alice' }, { accessibleName: 'Amount', value: '001.2300' }, { accessibleName: 'City', value: '' }]));
    expect(second.kind).toBe('actions');
    if (second.kind !== 'actions')
        return;
    expect(second.actions[0]!.action).toMatchObject({ value: 'Paris', target: { observationId: 'o2', elementId: 'e2' } });
    expect(p.invoke).toHaveBeenCalledTimes(1);
    expect(evaluate).toHaveBeenCalledTimes(2);
});
it('uses the observed native option value, never its display label', async () => {
    const p = planner([slot('Department', 'Finance')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Set department Finance' });
    const decision = await c.next(page(1, [{ tagName: 'select', accessibleName: 'Department', value: '', availableActions: ['select'], choices: [{ text: 'Finance', value: 'fin-42', disabled: false }] }]));
    expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'select', value: 'fin-42' } }] });
});
it('waits locally during loading before planning or inference', async () => {
    const p = navPlanner();
    const evaluate = vi.fn();
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Go' });
    expect(await c.next(page(1, [], 'loading'))).toEqual({ kind: 'wait_page' });
    expect(evaluate).not.toHaveBeenCalled();
    expect(p.invoke).not.toHaveBeenCalled();
});
it.each(['malformed', 'api', 'none', 'overwrite', 'restricted'])('falls back safely for %s', async (mode) => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => {
        if (mode === 'api')
            throw Error('secret');
        if (mode === 'malformed')
            return {} as JevResponse;
        return result(r, () => mode === 'none' ? 'no_match' : 'c0');
    });
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' });
    expect((await c.next(page(1, [{ accessibleName: 'Name', value: mode === 'overwrite' ? 'User edit' : '', requiresUserAuthorization: mode === 'restricted' }]))).kind).toBe('fallback');
    if (mode === 'overwrite' || mode === 'restricted')
        expect(evaluate).not.toHaveBeenCalled();
});
it('rejects conflicting field assignments without sending a partial batch', async () => {
    const p = planner([slot('Name', 'Alice'), slot('Amount', '20')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    expect((await new JevFillController({ model: p.model, evaluate, taskInput: 'Fill' }).next(page(1, [{ accessibleName: 'Name', value: '' }]))).kind).toBe('fallback');
});
it('detects a repeated ineffective click despite new snapshot ids', async () => {
    const p = navPlanner();
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Open details' });
    const e = { tagName: 'button', accessibleName: 'Details', availableActions: ['click'] };
    expect((await c.next(page(1, [e]))).kind).toBe('actions');
    expect((await c.next(page(2, [e]))).kind).toBe('fallback');
});
it('preserves cancellation rather than converting it into fallback', async () => {
    const p = navPlanner();
    const abort = new AbortController();
    const evaluate = vi.fn(async () => { abort.abort(); throw new DOMException('Aborted', 'AbortError'); });
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Open', signal: abort.signal });
    await expect(c.next(page(1, [{ tagName: 'button', availableActions: ['click'] }]))).rejects.toMatchObject({ name: 'AbortError' });
});
it('requires task text before preparing a plan', async () => {
    const p = navPlanner();
    const c = new JevFillController({ model: p.model, evaluate: vi.fn(), taskInput: '' });
    expect((await c.next(page(1, []))).kind).toBe('fallback');
    expect(p.invoke).not.toHaveBeenCalled();
});
it('does not invent navigation when a field cannot be matched', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'no_match'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Open details and fill Name' });
    expect(await c.next(page(1, [{ accessibleName: 'Other', value: '' }, { tagName: 'button', accessibleName: 'Details', availableActions: ['click'] }]))).toMatchObject({ kind: 'fallback', reasonCode: 'NO_CANDIDATE' });
    expect(evaluate.mock.calls[0]![0].questions).not.toHaveProperty('next');
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(evaluate.mock.calls[0]![0].state).toMatchObject({ task: 'Open details and fill Name' });
});
it('falls back instead of overwriting a differing native select default', async () => {
    const p = planner([slot('Department', 'Finance')]);
    const evaluate = vi.fn();
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Set department Finance' });
    expect((await c.next(page(1, [{ tagName: 'select', accessibleName: 'Department', value: 'old', availableActions: ['select'], choices: [{ text: 'Finance', value: 'fin-42', disabled: false }] }]))).kind).toBe('fallback');
    expect(evaluate).not.toHaveBeenCalled();
});
it('does not request an unused global navigation answer during independent fills', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => { expect(r.questions).not.toHaveProperty('next'); return result(r, () => 'c0'); });
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' });
    expect((await c.next(page(1, [{ accessibleName: 'Name', value: '' }, { tagName: 'button', accessibleName: 'Next', availableActions: ['click'] }]))).kind).toBe('actions');
});
it('requires independent row identity for duplicate named fields', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' });
    expect((await c.next(page(1, [{ accessibleName: 'Name', value: '' }, { accessibleName: 'Name', value: '' }]))).kind).toBe('fallback');
});
it('does not promote an unobserved attempted write to completion', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' });
    expect((await c.next(page(1, [{ accessibleName: 'Name', value: '' }]))).kind).toBe('actions');
    expect((await c.next(page(2, [{ accessibleName: 'Name', value: '' }]))).kind).toBe('fallback');
});
it('delegates terminal verification after exact readback without another Jev call', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' });
    await c.next(page(1, [{ accessibleName: 'Name', value: '' }]));
    expect(await c.next(page(2, [{ accessibleName: 'Name', value: 'Alice' }]))).toMatchObject({ kind: 'fallback', reason: expect.stringContaining('复核') });
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(p.invoke).toHaveBeenCalledTimes(1);
});
it('does not carry completed prerequisites into a new document where they are absent', async () => {
    const p = planner([slot('Name', 'Alice'), slot('City', 'Paris', ['Name'])]);
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (key, criteria) => {
        if (key === 'next')
            return 'c0';
        return Object.keys(criteria).find(candidate => (request.state as {
            elements: {
                id: string;
                label: string;
            }[];
        }).elements.find(e => candidate !== 'no_match' && e.id === JSON.parse(criteria[candidate]!).id)?.label === key.slice(5)) ?? 'no_match';
    }));
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name then City' });
    expect(await controller.next(page(1, [
        { accessibleName: 'Name', value: 'Alice' },
        { tagName: 'button', accessibleName: 'Next', availableActions: ['click'] },
    ]))).toMatchObject({ kind: 'fallback' });
    const nextDocument = page(2, [{ accessibleName: 'City', value: '' }]);
    nextDocument.page.documentId = 'new-document';
    nextDocument.elements.forEach(element => { element.handle.documentId = 'new-document'; });
    expect((await controller.next(nextDocument)).kind).toBe('fallback');
    expect(evaluate.mock.calls.at(-1)![0].questions).not.toHaveProperty('slot_City');
});
it('keeps direct criteria truthful and refuses an oversized many-question request', async () => {
    const p = planner(Array.from({ length: 24 }, (_, index) => slot(`Field${index}`, `value${index}`)));
    const evaluate = vi.fn(async (request: JevRequest) => result(request, () => 'c0'));
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill the supplied fields' });
    const observation = page(1, Array.from({ length: 100 }, (_, index) => ({ accessibleName: `Field ${index} ${'x'.repeat(100)}`, value: '' })));
    expect((await controller.next(observation)).kind).toBe('fallback');
    expect(p.invoke).toHaveBeenCalledTimes(1);
    expect(evaluate).not.toHaveBeenCalled();
});
it.each([false, true])('rejects duplicate native option values even when the first option is disabled=%s', async (disabled) => {
    const p = planner([slot('Department', 'Engineering')]);
    const evaluate = vi.fn(async (request: JevRequest) => result(request, () => 'c0'));
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: 'Choose Engineering' });
    const observation = page(1, [{
            tagName: 'select', accessibleName: 'Department', value: '', availableActions: ['select'],
            choices: [
                { text: 'Finance', value: 'shared', disabled },
                { text: 'Engineering', value: 'shared', disabled: false },
            ],
        }]);
    expect((await controller.next(observation)).kind).toBe('fallback');
    expect(evaluate).not.toHaveBeenCalled();
});
it('recovers from an oversized scope when a bounded form appears', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' });
    expect(await c.next(page(1, Array.from({ length: 513 }, (_, i) => ({ accessibleName: `Field ${i}` }))))).toMatchObject({ kind: 'fallback', reasonCode: 'SCOPE_TOO_LARGE' });
    expect(await c.next(page(2, [{ accessibleName: 'Name', value: '' }]))).toMatchObject({ kind: 'actions' });
    expect(p.invoke).toHaveBeenCalledTimes(1);
});
it('fills ready slots despite unrelated unresolved facts', async () => {
    const p = planner([slot('Name', 'Alice')]);
    p.invoke.mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: { goal: 'Fill', slots: [slot('Name', 'Alice')], unresolved: ['Missing City'] } }] });
    const c = new JevFillController({ model: p.model, evaluate: async (r) => result(r, () => 'c0'), taskInput: 'Fill Name; city unknown' });
    expect(await c.next(page(1, [{ accessibleName: 'Name', value: '' }]))).toMatchObject({ kind: 'actions' });
});
it('does not call Jev again for revision-only changes after no match', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'no_match'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' });
    await c.next(page(1, [{ accessibleName: 'Name', value: '' }]));
    await c.next(page(2, [{ accessibleName: 'Name', value: '' }]));
    expect(evaluate).toHaveBeenCalledTimes(1);
});
it('prepares an explicit bounded operation before navigation', async () => {
    const p = navPlanner();
    const c = new JevFillController({ model: p.model, evaluate: async (r) => result(r, () => 'c0'), taskInput: 'Open form' });
    expect(await c.next(page(1, [{ tagName: 'button', availableActions: ['click'], accessibleName: 'Open' }]))).toMatchObject({ kind: 'actions' });
    expect(p.invoke).toHaveBeenCalledTimes(1);
});
it('persists semantic plan across controller recreation and fresh handles', async () => {
    const state = createJevControllerState();
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    await new JevFillController({ state, model: p.model, evaluate, taskInput: 'Fill Name' }).next(page(1, [{ accessibleName: 'Name', value: '' }]));
    const c = new JevFillController({ state, model: p.model, evaluate, taskInput: 'Fill Name' });
    expect(await c.next(page(2, [{ accessibleName: 'Name', value: 'Alice' }]))).toMatchObject({ reasonCode: 'FINAL_REVIEW' });
    expect(p.invoke).toHaveBeenCalledTimes(1);
});
it('merges updated facts without removing unaffected slots', async () => {
    const state = createJevControllerState();
    const p = planner([slot('Name', 'Alice'), slot('City', 'Paris')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'no_match'));
    await new JevFillController({ state, model: p.model, evaluate, taskInput: 'Name Alice City Paris' }).next(page(1, [{ accessibleName: 'Name', value: '' }]));
    p.invoke.mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: { goal: 'Fill', slots: [slot('City', 'Lyon')], unresolved: [] } }] });
    await new JevFillController({ state, model: p.model, evaluate, taskInput: 'Name Alice City Lyon' }).next(page(2, [{ accessibleName: 'Name', value: '' }]));
    expect(state.plan?.slots.map(s => [s.id, s.value])).toEqual([['Name', 'Alice'], ['City', 'Lyon']]);
});
it('opens circuit after two service failures, probes once and disables on failed probe', async () => {
    const state = createJevControllerState();
    const p = navPlanner();
    let now = 0;
    const evaluate = vi.fn().mockRejectedValue(Error('secret body'));
    const diagnostics: unknown[] = [];
    const c = new JevFillController({ state, model: p.model, evaluate, taskInput: 'Open form', now: () => now, onDiagnostic: d => diagnostics.push(d) });
    const nav = (n: number) => page(n, [{ tagName: 'button', accessibleName: `Open ${n}`, availableActions: ['click'] }]);
    expect(await c.next(nav(1))).toMatchObject({ reasonCode: 'PROVIDER_UNAVAILABLE' });
    expect(await c.next(nav(2))).toMatchObject({ reasonCode: 'PROVIDER_UNAVAILABLE' });
    expect(await c.next(nav(3))).toMatchObject({ reasonCode: 'PROVIDER_COOLDOWN' });
    expect(evaluate).toHaveBeenCalledTimes(2);
    now = 30001;
    await c.next(nav(3));
    expect(evaluate).toHaveBeenCalledTimes(3);
    expect(await c.next(nav(4))).toMatchObject({ reasonCode: 'PROVIDER_DISABLED' });
    expect(JSON.stringify(diagnostics)).not.toContain('secret body');
    expect(JSON.stringify(diagnostics.map(d => (d as { details: unknown }).details))).not.toContain('Open form');
});
it('does not count provider input-too-large responses toward the availability circuit', async () => {
    const state = createJevControllerState();
    const p = navPlanner();
    const evaluate = vi.fn().mockRejectedValue(Object.assign(new Error('private provider body'), {
        reasonCode: 'PROVIDER_INPUT_TOO_LARGE',
    }));
    const c = new JevFillController({ state, model: p.model, evaluate, taskInput: 'Open form' });
    const nav = (revision: number) => page(revision, [{ tagName: 'button', accessibleName: `Open ${revision}`, availableActions: ['click'] }]);

    await expect(c.next(nav(1))).resolves.toMatchObject({
        stop: { kind: 'provider_blocked', reason: 'INPUT_TOO_LARGE' },
    });
    await expect(c.next(nav(2))).resolves.toMatchObject({
        stop: { kind: 'provider_blocked', reason: 'INPUT_TOO_LARGE' },
    });
    expect(evaluate).toHaveBeenCalledTimes(2);
    expect(state.providerFailures).toBe(0);
    expect(state.cooldownUntil).toBe(0);
});
it('classifies injected malformed responses without opening the availability circuit', async () => {
    const state = createJevControllerState();
    const p = navPlanner();
    const evaluate = vi.fn(async () => ({ model: 'jev-test', answers: {}, usage: { input_tokens: 1, output_tokens: 1 } } as JevResponse));
    const c = new JevFillController({ state, model: p.model, evaluate, taskInput: 'Open form' });
    const nav = (revision: number) => page(revision, [{ tagName: 'button', accessibleName: `Open ${revision}`, availableActions: ['click'] }]);

    await expect(c.next(nav(1))).resolves.toMatchObject({
        reasonCode: 'PROVIDER_MALFORMED_RESPONSE',
        stop: { kind: 'protocol_error', reason: 'PROVIDER_MALFORMED_RESPONSE' },
    });
    await expect(c.next(nav(2))).resolves.toMatchObject({ reasonCode: 'PROVIDER_MALFORMED_RESPONSE' });
    await expect(c.next(nav(3))).resolves.toMatchObject({ reasonCode: 'PROVIDER_MALFORMED_RESPONSE' });
    expect(evaluate).toHaveBeenCalledTimes(3);
    expect(state.providerFailures).toBe(0);
    expect(state.cooldownUntil).toBe(0);
});
it('allows planning for legitimate changed facts beyond four session calls', async () => {
    const state = createJevControllerState();
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = async (r: JevRequest) => result(r, () => 'no_match');
    for (let i = 0; i < 6; i++)
        await new JevFillController({ state, model: p.model, evaluate, taskInput: `Fill ${i}` }).next(page(i, [{ accessibleName: 'Name', value: '' }]));
    expect(p.invoke).toHaveBeenCalledTimes(6);
});
it('permits one plan repair then stops unchanged invalid facts', async () => {
    const p = navPlanner();
    p.invoke.mockResolvedValue({ tool_calls: [] });
    const c = new JevFillController({ model: p.model, evaluate: vi.fn(), taskInput: 'Fill Name' });
    for (let i = 0; i < 5; i++)
        await c.next(page(i, [{ accessibleName: 'Name', value: '' }]));
    expect(p.invoke).toHaveBeenCalledTimes(2);
});
it('does not use unrelated field value changes as recovery evidence', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'no_match'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' });
    await c.next(page(1, [{ accessibleName: 'Name', value: '' }, { accessibleName: 'Unrelated', value: 'one' }]));
    await c.next(page(2, [{ accessibleName: 'Name', value: '' }, { accessibleName: 'Unrelated', value: 'two' }]));
    expect(evaluate).toHaveBeenCalledTimes(1);
});
it('keeps provider configuration failures disabled across controller recreation', async () => {
    const state = createJevControllerState();
    const p = navPlanner();
    const evaluate = vi.fn().mockRejectedValue(Object.assign(Error('safe'), { reasonCode: 'PROVIDER_CONFIGURATION' }));
    const e = [{ tagName: 'button', availableActions: ['click'], accessibleName: 'Open' }];
    await new JevFillController({ state, model: p.model, evaluate, taskInput: 'Open' }).next(page(1, e));
    await new JevFillController({ state, model: p.model, evaluate, taskInput: 'Open again' }).next(page(2, e));
    expect(evaluate).toHaveBeenCalledTimes(1);
});
it('rejects raw provider reason codes from diagnostics', async () => {
    const p = navPlanner();
    const events: unknown[] = [];
    const c = new JevFillController({ model: p.model, evaluate: async () => { throw Object.assign(Error('secret'), { reasonCode: 'secret raw response' }); }, taskInput: 'Open', onDiagnostic: d => events.push(d) });
    expect(await c.next(page(1, [{ tagName: 'button', availableActions: ['click'] }]))).toMatchObject({ reasonCode: 'PROVIDER_UNAVAILABLE' });
    expect(JSON.stringify(events)).not.toContain('secret');
});
it('does not reset a recovery attempt when unrelated elements reorder IDs', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'no_match'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' });
    await c.next(page(1, [{ accessibleName: 'Name', value: '' }, { accessibleName: 'Other', value: 'set' }]));
    await c.next(page(2, [{ accessibleName: 'Other', value: 'set' }, { accessibleName: 'Name', value: '' }]));
    expect(evaluate).toHaveBeenCalledTimes(1);
});
it('bounds repeated stale retries instead of resetting all prevention budgets', async () => {
    const p = navPlanner();
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Open' });
    const e = [{ tagName: 'button', availableActions: ['click'], accessibleName: 'Open' }];
    await c.next(page(1, e));
    c.noteActionResult('stale');
    await c.next(page(2, e));
    c.noteActionResult('stale');
    await c.next(page(3, e));
    expect(evaluate).toHaveBeenCalledTimes(1);
});
it('keeps an unsuccessful action in local recovery even when sibling candidates change', async () => {
    const p = navPlanner();
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Open' });
    expect(await c.next(page(0, [{ tagName: 'button', availableActions: ['click'], accessibleName: 'Open 0' }]))).toMatchObject({ kind: 'actions' });
    c.noteActionResult({ status: 'succeeded', effect: 'not-observed' });
    expect(await c.next(page(1, [{ tagName: 'button', availableActions: ['click'], accessibleName: 'Open 1' }]))).toMatchObject({ kind: 'fallback', recovery: { operationId: 'Open' } });
    expect(await c.next(page(2, [{ tagName: 'button', availableActions: ['click'], accessibleName: 'Open 2' }]))).toMatchObject({ kind: 'fallback', recovery: { operationId: 'Open' } });
    expect(evaluate).toHaveBeenCalledTimes(1);
});
it('allows a cancelled in-flight choice to retry after resume without discarding plan', async () => {
    const state = createJevControllerState();
    const p = planner([slot('Name', 'Alice')]);
    const abort = new AbortController();
    const evaluate = vi.fn(async (r: JevRequest) => { abort.abort(); throw new DOMException('Aborted', 'AbortError'); });
    await expect(new JevFillController({ state, model: p.model, evaluate, taskInput: 'Fill Name', signal: abort.signal }).next(page(1, [{ accessibleName: 'Name', value: '' }]))).rejects.toMatchObject({ name: 'AbortError' });
    const resumed = new JevFillController({ state, model: p.model, evaluate: async (r) => result(r, () => 'c0'), taskInput: 'Fill Name' });
    expect(await resumed.next(page(2, [{ accessibleName: 'Name', value: '' }]))).toMatchObject({ kind: 'actions' });
    expect(p.invoke).toHaveBeenCalledTimes(1);
});

it('resumes before an aborted provider settles and preserves the resumed attempt against late cleanup', async () => {
 const state=createJevControllerState();const p=planner([slot('Name','Alice')]);const abort=new AbortController();
 let releaseOld!:(value:JevResponse)=>void;let enteredOld!:()=>void;let oldRequest!:JevRequest;
 const entered=new Promise<void>(resolve=>{enteredOld=resolve;});
 const oldEvaluate=async(r:JevRequest)=>{oldRequest=r;enteredOld();return new Promise<JevResponse>(resolve=>{releaseOld=resolve;});};
 const old=new JevFillController({state,model:p.model,evaluate:oldEvaluate,taskInput:'Fill Name',signal:abort.signal});
 const oldRunning=old.next(page(1,[{accessibleName:'Name',value:''}]));
 const oldOutcome=oldRunning.catch(error=>error);
 await entered;abort.abort();
 const evaluate=vi.fn(async(r:JevRequest)=>result(r,()=> 'c0'));
 const resumed=new JevFillController({state,model:p.model,evaluate,taskInput:'Fill Name'});
 const resumedDecision=await resumed.next(page(2,[{accessibleName:'Name',value:''}]));
 releaseOld(result(oldRequest,()=> 'c0'));expect(await oldOutcome).toMatchObject({name:'AbortError'});
 expect(resumedDecision).toMatchObject({kind:'actions'});
 expect(await resumed.next(page(3,[{accessibleName:'Name',value:''}]))).toMatchObject({kind:'fallback',reasonCode:'ACTION_NO_PROGRESS'});
 expect(evaluate).toHaveBeenCalledTimes(1);expect(p.invoke).toHaveBeenCalledTimes(1);expect(state.providerFailures).toBe(0);
});

it('adopts an independent high-confidence field while deferring another and its dependencies', async () => {
    const p = planner([slot('Name', 'Alice'), slot('City', 'Paris'), slot('Zip', '123', ['City'])]);
    const diagnostics: object[] = [];
    const evaluate = vi.fn(async (r: JevRequest) => {
        const response = result(r, key => key === 'slot_Name' ? 'c0' : 'c1');
        response.answers.slot_City = { type: 'choice', choice: 'c1', probabilities: { c0: .4, c1: .6, no_match: 0 }, confidence: .6 };
        return response;
    });
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill fields', onDiagnostic: d => diagnostics.push(d) });
    expect(await c.next(page(1, [{ accessibleName: 'Name', value: '' }, { accessibleName: 'City', value: '' }]))).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'input', value: 'Alice' } }] });
    expect(evaluate.mock.calls[0]![0].questions).not.toHaveProperty('slot_Zip');
    expect(diagnostics).toContainEqual(expect.objectContaining({ event: 'jev.selection', reasonCode: 'LOW_CONFIDENCE', details: expect.objectContaining({ deferredCount: 1, eligibleCount: 1 }) }));
});
it('never navigates when field mapping is low confidence', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = async (r: JevRequest) => {
        const response = result(r, () => 'c0');
        response.answers.slot_Name = { type: 'choice', choice: 'c0', probabilities: { c0: .6, no_match: .4 }, confidence: .6 };
        return response;
    };
    expect(await new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' }).next(page(1, [{ accessibleName: 'Name', value: '' }, { tagName: 'button', availableActions: ['click'] }]))).toMatchObject({ kind: 'fallback', reasonCode: 'LOW_CONFIDENCE' });
});
it.each(['plan', 'request'])('reports exact %s bytes and never calls an oversized provider request', async stage => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn();
    const diagnostics: object[] = [];
    const taskInput = 'PRIVATE'.repeat(23000);
    const elements = [{ accessibleName: 'Name', value: '' }];
    const state = createJevControllerState();
    if (stage === 'request') { state.taskInput = taskInput; state.planFactsVersion = 0; state.plan = { goal: 'Fill', slots: [slot('Name', 'Alice')], unresolved: [] }; }
    expect(await new JevFillController({ state, model: p.model, evaluate, taskInput, onDiagnostic: d => diagnostics.push(d) }).next(page(1, elements))).toMatchObject({ reasonCode: 'SCOPE_TOO_LARGE' });
    const budgetEvent = diagnostics.find(d => (d as { details?: { stage?: string } }).details?.stage === stage);
    expect(budgetEvent).toMatchObject({ reasonCode: 'SCOPE_TOO_LARGE', details: { limitKind: 'bytes', actual: expect.any(Number), limit: 131072, fieldBytes: expect.any(Object), maxNodeBytes: expect.any(Number) } });
    expect(JSON.stringify(diagnostics.map(d => (d as { details?: unknown }).details))).not.toContain('PRIVATE');
    expect(evaluate).not.toHaveBeenCalled();
    if (stage === 'plan') expect(p.invoke).not.toHaveBeenCalled();
});
const groupedPage = (count = 300, duplicate = false) => {
    const observation = page(1, []);
    for (let group = 0; group < 2; group++) {
        const root = { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: `group${group}` };
        observation.elements.push(...page(1, [{ handle: root, instanceId: duplicate ? 'ambiguous-instance' : `group-instance-${group}`, tagName: 'section', role: 'group', availableActions: [], accessibleName: duplicate ? 'Same group' : `Group ${group}` }]).elements);
        observation.elements.push(...page(1, Array.from({ length: count }, (_, i) => ({ handle: { ...root, elementId: `g${group}field${i}` }, parentHandle: root, accessibleName: `Name ${i}`, value: '' }))).elements);
    }
    return observation;
};
it('chooses one complete structural scope before mapping locally on oversized pages', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, key => key === 'scope' ? 's1' : 'c0'));
    const decision = await new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name 0 in Group 1' }).next(groupedPage());
    expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { target: { elementId: 'g1field0' }, value: 'Alice' } }] });
    expect(evaluate).toHaveBeenCalledTimes(2);
    expect(Object.keys(evaluate.mock.calls[0]![0].questions.scope!.criteria!)).toEqual(['s0', 's1', 'no_match']);
    expect((evaluate.mock.calls[1]![0].state as { elements: unknown[] }).elements).toHaveLength(300);
});
it.each(['ambiguous', 'still-large'])('does not recurse or drop ambiguity when structural partition is %s', async mode => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, key => key === 'scope' ? 's0' : 'c0'));
    const decision = await new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' }).next(groupedPage(mode === 'still-large' ? 513 : 300, mode === 'ambiguous'));
    expect(decision.kind).toBe('fallback');
    expect(evaluate).toHaveBeenCalledTimes(mode === 'ambiguous' ? 0 : 1);
    expect(p.invoke).not.toHaveBeenCalled();
});

it('refuses a high-confidence assignment that conflicts with a deferred selected target', async () => {
    const p = planner([slot('Name', 'Alice'), slot('Alias', 'Bob')]);
    const evaluate = async (r: JevRequest) => {
        const response = result(r, () => 'c0');
        response.answers.slot_Alias = { type: 'choice', choice: 'c0', probabilities: { c0: .6, no_match: .4 }, confidence: .6 };
        return response;
    };
    expect(await new JevFillController({ model: p.model, evaluate, taskInput: 'Fill names' }).next(page(1, [{ accessibleName: 'Name', value: '' }]))).toMatchObject({ kind: 'fallback', reasonCode: 'SCOPE_AMBIGUOUS' });
});
it('does not re-expand shared ancestors in either planner or final request', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    const root = { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'form' };
    const shared = 'Long shared context '.repeat(1000);
    const observation = page(1, [
        { handle: root, tagName: 'form', availableActions: [], accessibleName: shared },
        ...Array.from({ length: 20 }, (_, i) => ({ accessibleName: `Name ${i}`, value: '', parentHandle: root })),
    ]);
    expect(await new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name 0' }).next(observation)).toMatchObject({ kind: 'actions' });
    const plannerPayload = JSON.parse(p.invoke.mock.calls[0]![0][1].content);
    expect(JSON.stringify(plannerPayload).split(shared)).toHaveLength(2);
    expect(JSON.stringify(evaluate.mock.calls[0]![0]).split(shared)).toHaveLength(2);
    expect(Buffer.byteLength(JSON.stringify(evaluate.mock.calls[0]![0]))).toBeLessThan(131072);
});
it('blocks cross-scope duplicate identity even when structural selection is confident', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const observation = groupedPage();
    // A duplicate outside the chosen group can still have identical full semantic ancestry.
    const root = observation.elements[301]!;
    observation.elements.push({ ...root, handle: { ...root.handle, elementId: 'duplicateGroup' } });
    observation.elements.push({ ...observation.elements[302]!, handle: { ...root.handle, elementId: 'duplicateName' }, parentHandle: { ...root.handle, elementId: 'duplicateGroup' } });
    const evaluate = vi.fn(async (r: JevRequest) => result(r, key => key === 'scope' ? 's1' : 'c0'));
    expect((await new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name 0 in Group 1' }).next(observation)).kind).toBe('fallback');
    expect(evaluate).not.toHaveBeenCalled();
});
it('refuses structural narrowing when any actionable candidate is outside every scope', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn();
    const observation = groupedPage();
    observation.elements.push(...page(1, [{ accessibleName: 'Unscoped field' }]).elements);
    expect(await new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' }).next(observation)).toMatchObject({ reasonCode: 'SCOPE_TOO_LARGE' });
    expect(evaluate).not.toHaveBeenCalled();
});
it('does not retry unchanged structural selection after a no-match', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'no_match'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' });
    await c.next(groupedPage());
    await c.next(groupedPage());
    expect(evaluate).toHaveBeenCalledTimes(1);
});

it('reuses a chosen structural scope while confirming readback and unlocking dependent fields', async () => {
    const p = planner([slot('First', 'Alice'), slot('Second', 'Paris', ['First'])]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, key => key === 'scope' ? 's1' : key === 'slot_First' ? 'c0' : 'c0'));
    const controller = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Group 1' });
    const observation = groupedPage();
    expect(await controller.next(observation)).toMatchObject({ kind: 'actions' });
    const updated = groupedPage();
    updated.elements[302]!.value = 'Alice';
    expect(await controller.next(updated)).toMatchObject({ kind: 'actions', actions: [{ action: { target: { elementId: 'g1field1' }, value: 'Paris' } }] });
    expect(evaluate).toHaveBeenCalledTimes(3);
    expect(evaluate.mock.calls.filter(([request]) => request.questions.scope)).toHaveLength(1);
});

it.each(['projection', 'confidence', 'timeout'])('reports factual providerCalled on %s fallback routes', async mode => {
    const p = planner([slot('Name', 'Alice')]);
    const diagnostics: { event: string; details?: Record<string, unknown> }[] = [];
    const evaluate = vi.fn(async (r: JevRequest) => {
        if (mode === 'timeout') throw Object.assign(new Error('private provider body'), { reasonCode: 'PROVIDER_TIMEOUT' });
        const response = result(r, () => 'c0');
        response.answers.slot_Name = { type: 'choice', choice: 'c0', probabilities: { c0: .55, no_match: .45 }, confidence: .55 };
        return response;
    });
    const observation = mode === 'projection' ? page(1, Array.from({ length: 513 }, (_, i) => ({ accessibleName: `Name ${i}` }))) : page(1, [{ accessibleName: 'Name', value: '' }]);
    await new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name', onDiagnostic: d => diagnostics.push(d) }).next(observation);
    expect([...diagnostics].reverse().find(d => d.event === 'jev.route')?.details?.providerCalled).toBe(mode !== 'projection');
    expect(evaluate).toHaveBeenCalledTimes(mode === 'projection' ? 0 : 1);
});


const atomicPlanner = (operations: object[], facts: object[] = []) => {
    const p = planner([]);
    p.invoke.mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: { goal: 'Fill form', facts, operations, unresolved: [] } }] });
    return p;
};
const operation = (id: string, kind: string, valueRef?: string, dependsOn: string[] = []) => ({ id, kind, semanticName: id, scope: '', dependsOn, ...(valueRef ? { valueRef } : {}) });
const fact = (id: string, value: string) => ({ id, value, dataType: 'string', source: 'user' });
const department = (expanded = false, value = '') => ({ tagName: 'input', role: 'combobox', accessibleName: 'Department', value, control: { id: 'department', label: 'Department', value }, availableActions: ['click', 'input'], state: { readOnly: true, expanded } });
it('atomic: maps text and readonly dropdown together, then uses cached bindings and owned options on fresh observations', async () => {
    const p = atomicPlanner([operation('Name', 'fill_field', 'name'), operation('Department', 'choose_option', 'dept')], [fact('name', 'Alice'), fact('dept', 'Finance')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, key => key === 'slot_Name' ? 'c0' : 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Name Alice Department Finance' });
    expect(await c.next(page(1, [{ accessibleName: 'Name', value: '' }, department()]))).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'input', value: 'Alice' } }] });
    expect(evaluate.mock.calls[0]![0].questions).not.toHaveProperty('next');
    expect(JSON.parse(evaluate.mock.calls[0]![0].questions.slot_Department!.criteria!.c0!)).toMatchObject({ label: 'Department', role: 'combobox', value: '' });
    expect(await c.next(page(2, [{ accessibleName: 'Name', value: 'Alice' }, department()]))).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'click', target: { observationId: 'o2', elementId: 'e1' } } }] });
    expect(await c.next(page(3, [{ accessibleName: 'Name', value: 'Alice' }, department(true), { tagName: 'div', role: 'option', accessibleName: 'Finance', optionFor: 'department', availableActions: ['click'] }, { tagName: 'div', role: 'option', accessibleName: 'Finance', optionFor: 'foreign', availableActions: ['click'] }]))).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'click', target: { elementId: 'e2' } } }] });
    expect(await c.next(page(4, [{ accessibleName: 'Name', value: 'Alice' }, department(false, 'Finance')]))).toMatchObject({ kind: 'fallback', reasonCode: 'FINAL_REVIEW' });
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(p.invoke).toHaveBeenCalledTimes(1);
});
it('atomic: a changed dropdown value is not expected-value completion', async () => {
    const p = atomicPlanner([operation('Department', 'choose_option', 'dept')], [fact('dept', 'Finance')]);
    const c = new JevFillController({ model: p.model, evaluate: async r => result(r, () => 'c0'), taskInput: 'Finance' });
    await c.next(page(1, [department()]));
    expect(await c.next(page(2, [department(false, 'Engineering')]))).toMatchObject({ kind: 'fallback', reasonCode: 'NO_CANDIDATE' });
});
it.each(['treeitem', 'menuitemcheckbox'] as const)('atomic: treats owned %s choices as staged option candidates', async role => {
    const p = atomicPlanner([operation('GenericChoice', 'choose_option', 'choice')], [fact('choice', 'Beta')]);
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (_key, criteria) => Object.keys(criteria).find(candidate => candidate !== 'no_match'
        && JSON.parse(criteria[candidate]!).label === 'Beta') ?? 'no_match'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Choose Beta' });
    const decision = await c.next(page(1, [
        { tagName: 'input', role: 'combobox', accessibleName: 'GenericChoice', value: '', control: { id: 'choice-owner', label: 'GenericChoice', value: '' }, availableActions: ['click'], state: { readOnly: true, expanded: true } },
        { tagName: 'div', role, accessibleName: 'Alpha', optionFor: 'choice-owner', availableActions: ['click'], state: role === 'treeitem' ? { selected: false } : { checked: false } },
        { tagName: 'div', role, accessibleName: 'Beta', optionFor: 'choice-owner', availableActions: ['click'], state: role === 'treeitem' ? { selected: false } : { checked: false } },
    ]));
    expect(decision).toMatchObject({ kind: 'actions', operationId: 'GenericChoice', actions: [{ action: { type: 'click', target: { elementId: 'e2' } } }] });
    expect(evaluate).toHaveBeenCalledTimes(1);
});
it('atomic: navigation must be an explicit operation and cannot be encoded as a field value', async () => {
    const p = planner([slot('Details', 'open')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    expect(await new JevFillController({ model: p.model, evaluate, taskInput: 'Open details' }).next(page(1, [{ tagName: 'button', accessibleName: 'Details', availableActions: ['click'] }]))).toMatchObject({ kind: 'fallback', reasonCode: 'NO_CANDIDATE' });
    expect(evaluate).not.toHaveBeenCalled();
});
it('atomic: rejects unknown value references, duplicate operation ids and dependency cycles before matching', async () => {
    for (const operations of [[operation('Name', 'fill_field', 'missing')], [operation('Name', 'fill_field', 'name'), operation('Name', 'fill_field', 'name')], [operation('Name', 'fill_field', 'name', ['Name'])]]) {
        const p = atomicPlanner(operations, [fact('name', 'Alice')]);
        const evaluate = vi.fn();
        expect(await new JevFillController({ model: p.model, evaluate, taskInput: 'Fill' }).next(page(1, [{ accessibleName: 'Name', value: '' }]))).toMatchObject({ reasonCode: 'PLAN_INVALID' });
        expect(evaluate).not.toHaveBeenCalled();
    }
});
it('atomic: tells the planner that staged visibility and final verification are controller work, not unresolved task work', async () => {
    const p = atomicPlanner([operation('Department', 'choose_option', 'dept')], [fact('dept', 'Finance')]);
    const c = new JevFillController({ model: p.model, evaluate: async request => result(request, () => 'c0'), taskInput: 'Choose Finance and stop before submit' });
    await c.next(page(1, [department()]));
    const system = String(p.invoke.mock.calls[0]![0][0].content);
    expect(system).toContain('A page not yet explored is not missing user information')
    expect(system).toContain('cite in gap.detail the specific user requirement or the observed required field')
    expect(system).toContain('Do not invent actual user facts or policies')
    expect(system).toContain('Live-action authorization, final verification and execution stopping belong to the controller/Gate')
    expect(system).toContain('Do not encode them as material gaps')
});
it.each([
    { operation: operation('Department', 'choose_option'), operationId: 'Department', violatedRule: 'VALUE_REF_REQUIRED' },
    { operation: operation('ExpenseRow', 'add_row', 'row'), operationId: 'ExpenseRow', violatedRule: 'UNSUPPORTED_OPERATION' },
])('atomic: reports the operation and rule for invalid planner output $violatedRule', async ({ operation: invalid, operationId, violatedRule }) => {
    const p = atomicPlanner([invalid], [fact('row', 'expense')]);
    const diagnostics: { event: string; details?: Record<string, unknown> }[] = [];
    const evaluate = vi.fn();
    const decision = await new JevFillController({
        model: p.model, evaluate, taskInput: 'Fill', onDiagnostic: diagnostic => diagnostics.push(diagnostic),
    }).next(page(1, [{ accessibleName: 'Department', value: '' }]));
    expect(decision).toMatchObject({ kind: 'fallback', reasonCode: 'PLAN_INVALID' });
    expect(evaluate).not.toHaveBeenCalled();
    expect(diagnostics.find(diagnostic => diagnostic.event === 'jev.plan.invalid')?.details).toMatchObject({
        operationId, violatedRule,
    });
});
it('atomic: requires changed relevant evidence after local recovery and permits one bounded reentry', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, evaluate.mock.calls.length === 1 ? () => 'no_match' : () => 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name' });
    const blocked = await c.next(page(1, [{ accessibleName: 'Alias', value: '' }]));
    expect(blocked).toMatchObject({ kind: 'fallback', recovery: { operationId: 'Name', candidateIds: ['e0'] } });
    if (blocked.kind !== 'fallback' || !blocked.recovery) return;
    expect(c.noteRecoveryStarted(blocked.recovery)).toBe(true);
    expect(await c.next(page(2, [{ accessibleName: 'Alias', value: '' }]))).toMatchObject({ reasonCode: 'ACTION_NO_PROGRESS' });
    expect(await c.next(page(3, [{ accessibleName: 'Name', value: '' }]))).toMatchObject({ kind: 'actions' });
    expect(evaluate).toHaveBeenCalledTimes(2);
    expect(c.noteRecoveryStarted(blocked.recovery)).toBe(false);
});

it('atomic: refuses semantically identical controls even when distinct DOM instances exist', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const c = new JevFillController({ model: p.model, evaluate: async r => result(r, () => 'c0'), taskInput: 'Fill Name' });
    expect(await c.next(page(1, [{ instanceId: 'a', accessibleName: 'Name', value: '' }, { instanceId: 'b', accessibleName: 'Name', value: '' }]))).toMatchObject({ kind: 'fallback', reasonCode: 'SCOPE_AMBIGUOUS' });
});
it('atomic: duplicate owned exact options never become a deterministic unique match', async () => {
    const p = atomicPlanner([operation('Department', 'choose_option', 'dept')], [fact('dept', 'Finance')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Finance' });
    await c.next(page(1, [department()]));
    expect(await c.next(page(2, [department(true), ...['a', 'b'].map(instanceId => ({ instanceId, tagName: 'div', role: 'option', accessibleName: 'Finance', optionFor: 'department', availableActions: ['click'] }))]))).toMatchObject({ kind: 'fallback', reasonCode: 'SCOPE_AMBIGUOUS' });
    expect(evaluate).toHaveBeenCalledTimes(1);
});
it('atomic: native completion revalidates option identity instead of trusting an unchanged stored value', async () => {
    const p = planner([slot('Department', 'Finance')]);
    const c = new JevFillController({ model: p.model, evaluate: async r => result(r, () => 'c0'), taskInput: 'Finance' });
    await c.next(page(1, [{ tagName: 'select', accessibleName: 'Department', value: '', availableActions: ['select'], choices: [{ text: 'Finance', value: 'fin', disabled: false }] }]));
    expect(await c.next(page(2, [{ tagName: 'select', accessibleName: 'Department', value: 'fin', availableActions: ['select'], choices: [{ text: 'Engineering', value: 'fin', disabled: false }] }]))).not.toMatchObject({ reasonCode: 'FINAL_REVIEW' });
});
it('atomic: task recovery cap survives controller recreation and changed user facts', async () => {
    const state = createJevControllerState();
    const p = planner([slot('Name', 'Alice')]);
    const c = new JevFillController({ state, model: p.model, evaluate: async r => result(r, () => 'no_match'), taskInput: 'Name' });
    const decision = await c.next(page(1, [{ accessibleName: 'Name', value: '' }]));
    if (decision.kind !== 'fallback' || !decision.recovery) throw Error('expected recovery context');
    expect(c.noteRecoveryStarted(decision.recovery)).toBe(true);
    expect(c.noteRecoveryStarted({ ...decision.recovery, operationId: 'City' })).toBe(true);
    const resumed = new JevFillController({ state, model: p.model, evaluate: vi.fn(), taskInput: 'Name updated' });
    expect(resumed.noteRecoveryStarted({ ...decision.recovery, operationId: 'Amount' })).toBe(false);
    expect(await resumed.next(page(2, [{ accessibleName: 'Name', value: '' }]))).toMatchObject({ reasonCode: 'RECOVERY_BUDGET_EXHAUSTED' });
});
it('atomic: A to B to A recovery does not replay either blocker', async () => {
    const p = planner([slot('Name', 'Alice')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'no_match'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Name' });
    const a = await c.next(page(1, [{ accessibleName: 'Alias A', value: '' }]));
    if (a.kind !== 'fallback' || !a.recovery) throw Error('expected recovery');
    c.noteRecoveryStarted(a.recovery);
    await c.next(page(2, [{ accessibleName: 'Alias B', value: '' }]));
    await c.next(page(3, [{ accessibleName: 'Alias A', value: '' }]));
    expect(evaluate).toHaveBeenCalledTimes(2);
});
it('atomic: plan update can change one fact without losing its dependent existing operation', async () => {
    const state = createJevControllerState();
    const p = atomicPlanner([operation('Name', 'fill_field', 'name')], [fact('name', 'Alice')]);
    const evaluate = async (r: JevRequest) => result(r, () => 'c0');
    await new JevFillController({ state, model: p.model, evaluate, taskInput: 'Name Alice' }).next(page(1, [{ accessibleName: 'Name', value: '' }]));
    p.invoke.mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: { goal: 'Fill', facts: [fact('name', 'Bob')], operations: [], unresolved: [] } }] });
    expect(await new JevFillController({ state, model: p.model, evaluate, taskInput: 'Actually Name Bob' }).next(page(2, [{ accessibleName: 'Name', value: '' }]))).toMatchObject({ kind: 'actions', actions: [{ action: { value: 'Bob' } }] });
});
it('atomic: explicit section navigation completes only after its specified structural postcondition appears', async () => {
    const p = navPlanner();
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Open Details' });
    expect(await c.next(page(1, [{ tagName: 'button', accessibleName: 'Details', availableActions: ['click'] }]))).toMatchObject({ kind: 'actions' });
    expect(await c.next(page(2, [{ tagName: 'button', accessibleName: 'Details', availableActions: ['click'] }, { tagName: 'section', accessibleName: 'Details section', availableActions: [] }]))).toMatchObject({ reasonCode: 'FINAL_REVIEW' });
    expect(evaluate).toHaveBeenCalledTimes(1);
});

it('atomic: preserves authorization and takeover stop reasons across next observations', async () => {
    for (const status of ['authorization_required', 'USER_TAKEOVER']) {
        const p = planner([slot('Name', 'Alice')]);
        const c = new JevFillController({ model: p.model, evaluate: async r => result(r, () => 'c0'), taskInput: 'Name' });
        c.noteActionResult(status);
        expect(await c.next(page(1, [{ accessibleName: 'Name', value: '' }]))).toMatchObject({ kind: 'fallback', reasonCode: status === 'USER_TAKEOVER' ? 'USER_TAKEOVER' : 'AUTHORIZATION_REQUIRED' });
        expect(p.invoke).not.toHaveBeenCalled();
    }
});

it('atomic: recognizes a recovered unbound exact readback and resumes independent matching after candidate disambiguation', async () => {
    const p = planner([slot('Name', 'Alice'), slot('Amount', '001.2300'), slot('City', 'Paris', ['Name'])]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, (key, criteria) => {
        if (evaluate.mock.calls.length === 1) return 'no_match';
        return Object.keys(criteria).find(k => k !== 'no_match' && JSON.parse(criteria[k]!).label === key.slice(5)) ?? 'no_match';
    }));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill fields' });
    const initial = await c.next(page(1, [{ accessibleName: 'Name', value: '' }, { accessibleName: 'Amount', value: '' }, { accessibleName: 'City', value: '' }]));
    if (initial.kind !== 'fallback' || !initial.recovery) throw Error('expected recovery');
    expect(initial.recovery.operationId).toBe('Name');
    c.noteRecoveryStarted(initial.recovery);
    expect(await c.next(page(2, [{ accessibleName: 'Name', value: 'Alice' }, { accessibleName: 'Amount', value: '' }, { accessibleName: 'City', value: '' }]))).toMatchObject({ kind: 'actions', actions: [{ action: { value: '001.2300' } }] });
    expect(await c.next(page(3, [{ accessibleName: 'Name', value: 'Alice' }, { accessibleName: 'Amount', value: '001.2300' }, { accessibleName: 'City', value: '' }]))).toMatchObject({ kind: 'actions', actions: [{ action: { value: 'Paris' } }] });
    expect(evaluate).toHaveBeenCalledTimes(3);
    expect(p.invoke).toHaveBeenCalledTimes(1);
});

it('atomic: a repaired dropdown continues through open, owned option and readback without another recovery', async () => {
    const p = atomicPlanner([operation('Department', 'choose_option', 'dept')], [fact('dept', 'Finance')]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, () => evaluate.mock.calls.length === 1 ? 'no_match' : 'c0'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Finance' });
    const blocked = await c.next(page(1, [{ ...department(), accessibleName: 'Unknown', control: { id: 'department', label: 'Unknown', value: '' } }]));
    if (blocked.kind !== 'fallback' || !blocked.recovery) throw Error('expected recovery');
    c.noteRecoveryStarted(blocked.recovery);
    expect(await c.next(page(2, [department()]))).toMatchObject({ kind: 'actions' });
    expect(await c.next(page(3, [department(true), { tagName: 'div', role: 'option', accessibleName: 'Finance', optionFor: 'department', availableActions: ['click'] }]))).toMatchObject({ kind: 'actions', actions: [{ action: { target: { elementId: 'e1' } } }] });
    expect(await c.next(page(4, [department(false, 'Finance')]))).toMatchObject({ reasonCode: 'FINAL_REVIEW' });
    expect(evaluate).toHaveBeenCalledTimes(2);
});

it('atomic: exposes decision origins and per-question adoption, deferral and expected readback evidence', async () => {
    const p = atomicPlanner([operation('Name', 'fill_field', 'name'), operation('Department', 'choose_option', 'dept')], [fact('name', 'Alice'), fact('dept', 'Finance')]);
    const diagnostics: { event: string; details?: Record<string, unknown>; output?: unknown }[] = [];
    const c = new JevFillController({ model: p.model, evaluate: async r => result(r, () => 'c0'), taskInput: 'Fill fields', onDiagnostic: d => diagnostics.push(d) });
    const first = await c.next(page(1, [{ accessibleName: 'Name', value: '' }, department()]));
    const second = await c.next(page(2, [{ accessibleName: 'Name', value: 'Alice' }, department()]));
    const third = await c.next(page(3, [{ accessibleName: 'Name', value: 'Alice' }, department(true), { tagName: 'div', role: 'option', accessibleName: 'Finance', optionFor: 'department', availableActions: ['click'] }]));
    expect([first, second, third].map(d => d.kind === 'actions' ? d.decisionOrigin : '')).toEqual(['jev', 'jev_binding', 'code']);
    expect(diagnostics.find(d => d.event === 'jev.selection')?.output).toMatchObject({ selections: expect.arrayContaining([
        expect.objectContaining({ questionId: 'slot_Name', operationId: 'Name', choice: 'c0', status: 'adopted', decisionOrigin: 'jev', expectedValue: 'Alice', observedValue: '' }),
        expect.objectContaining({ questionId: 'slot_Department', status: 'bound' }),
    ]) });
    const deferred: { event: string; output?: unknown }[] = [];
    await new JevFillController({ model: planner([slot('Name', 'Alice')]).model, evaluate: async r => result(r, () => 'no_match'), taskInput: 'Name', onDiagnostic: d => deferred.push(d) }).next(page(1, [{ accessibleName: 'Name', value: '' }]));
    expect(deferred.find(d => d.event === 'jev.selection')?.output).toMatchObject({ selections: [{ questionId: 'slot_Name', operationId: 'Name', choice: 'no_match', status: 'deferred', reasonCode: 'NO_CANDIDATE' }] });
});

it('atomic: fills text and three independent dropdowns continuously without charging inactive owner scopes as failures', async () => {
    const names = ['Department', 'Project', 'Currency'];
    const values = ['Finance', 'Launch', 'USD'];
    const combo = (name: string, expanded = false, value = '') => ({ tagName: 'input', instanceId: `instance-${name}`, role: 'combobox', accessibleName: name, value, control: { id: name, label: name, value }, availableActions: ['click', 'input'], state: { readOnly: true, expanded } });
    const p = atomicPlanner([operation('Name', 'fill_field', 'name'), ...names.map(name => operation(name, 'choose_option', name))], [fact('name', 'Alice'), ...names.map((name, i) => fact(name, values[i]!))]);
    const evaluate = vi.fn(async (r: JevRequest) => result(r, (key, criteria) => Object.keys(criteria).find(k => k !== 'no_match' && JSON.parse(criteria[k]!).label === key.slice(5)) ?? 'no_match'));
    const state = createJevControllerState();
    const c = new JevFillController({ state, model: p.model, evaluate, taskInput: 'Fill all fields' });
    const current = ['', '', ''];
    let revision = 1;
    const snapshot = (opened = -1) => page(revision++, [{ accessibleName: 'Name', value: revision === 2 ? '' : 'Alice' }, ...names.map((name, i) => combo(name, i === opened, current[i])), ...(opened < 0 ? [] : [{ tagName: 'div', role: 'option', accessibleName: values[opened], optionFor: names[opened], availableActions: ['click'] }])]);
    expect(await c.next(snapshot())).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'input', value: 'Alice' } }] });
    for (let i = 0; i < names.length; i++) {
        expect(await c.next(snapshot())).toMatchObject({ kind: 'actions', decisionOrigin: 'jev_binding', actions: [{ action: { type: 'click', target: { elementId: `e${i + 1}` } } }] });
        expect(await c.next(snapshot(i))).toMatchObject({ kind: 'actions', decisionOrigin: 'code', actions: [{ action: { type: 'click', target: { elementId: 'e4' } } }] });
        expect(state.blockedEvidence.size).toBe(0);
        current[i] = values[i]!;
    }
    expect(await c.next(snapshot())).toMatchObject({ reasonCode: 'FINAL_REVIEW' });
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(state.recoveryCount).toBe(0);
    expect(p.invoke).toHaveBeenCalledTimes(1);
});

it('atomic: keeps an opened bound dropdown local when its owned options are missing', async () => {
    const names = ['Department', 'Project', 'ExpenseTab'];
    const values = ['Finance', 'Launch', 'Meals'];
    const combo = (name: string, expanded = false) => ({ tagName: 'input', role: 'combobox', accessibleName: name, value: '', control: { id: name, label: name, value: '' }, availableActions: ['click', 'input'], state: { readOnly: true, expanded } });
    const p = atomicPlanner(names.map(name => operation(name, 'choose_option', name)), names.map((name, index) => fact(name, values[index]!)));
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (key, criteria) => Object.keys(criteria).find(candidate => candidate !== 'no_match'
        && JSON.parse(criteria[candidate]!).label === key.slice(5)) ?? 'no_match'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill dropdowns' });
    expect(await c.next(page(1, names.map(name => combo(name))))).toMatchObject({
        kind: 'actions', actions: [{ action: { target: { elementId: 'e0' } } }],
    });
    const stalled = await c.next(page(2, names.map((name, index) => combo(name, index === 0))));
    expect(stalled).toMatchObject({
        kind: 'fallback', reasonCode: 'OPTION_OWNER_MISSING',
        recovery: { operationId: 'Department', candidateIds: ['e0'] },
    });
    expect(evaluate).toHaveBeenCalledTimes(1);
});

it('atomic: batches independent same-state judgments and classifies their execution stage', async () => {
    const names = ['Name', 'Amount', 'City'];
    const p = atomicPlanner(names.map(name => operation(name, 'fill_field', name)), names.map(name => fact(name, `${name} value`)));
    const diagnostics: { event: string; details?: Record<string, unknown>; output?: unknown }[] = [];
    const evaluate = vi.fn(async (request: JevRequest) => result(request, (key, criteria) => Object.keys(criteria).find(candidate => candidate !== 'no_match'
        && JSON.parse(criteria[candidate]!).label === key.slice(5)) ?? 'no_match'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill fields', onDiagnostic: diagnostic => diagnostics.push(diagnostic) });
    expect(await c.next(page(1, names.map(name => ({ accessibleName: name, value: '' }))))).toMatchObject({ kind: 'actions' });
    expect(Object.keys(evaluate.mock.calls[0]![0].questions)).toEqual(['slot_Name', 'slot_Amount', 'slot_City']);
    expect(diagnostics.find(diagnostic => diagnostic.event === 'jev.decide.started')?.details).toMatchObject({
        questionCount: 3, inputBytes: expect.any(Number), controllerAttempts: expect.any(Number), sessionElapsedMs: expect.any(Number),
    });
    expect(diagnostics.find(diagnostic => diagnostic.event === 'jev.decide.completed')?.details).toMatchObject({
        inputTokens: 30, outputTokens: 2, providerDurationMs: expect.any(Number),
    });
    expect(diagnostics.find(diagnostic => diagnostic.event === 'jev.selection')?.output).toMatchObject({
        selections: names.map(name => expect.objectContaining({
            operationId: name, decisionClass: 'field_target', projectionStage: 'current_state',
            status: expect.stringMatching(/^(adopted|bound)$/), chosen: expect.any(String),
            probability: .95, runnerUpProbability: expect.closeTo(.05 / 3), margin: expect.closeTo(.95 - .05 / 3),
            threshold: .8, requiredMargin: .2, probabilities: expect.any(Object),
        })),
    });
});

it.each([
    'rejected',
    { status: 'succeeded', effect: 'not-observed' },
] as const)('atomic: recovers the failed operation before dispatching a cached sibling binding (%j)', async actionResult => {
    const p = planner([slot('Name', 'Alice'), slot('Amount', '20')]);
    const evaluate = vi.fn(async (request: JevRequest) => result(request, key => key === 'slot_Name' ? 'c0' : 'c1'));
    const c = new JevFillController({ model: p.model, evaluate, taskInput: 'Fill Name and Amount' });
    expect(await c.next(page(1, [{ accessibleName: 'Name', value: '' }, { accessibleName: 'Amount', value: '' }]))).toMatchObject({
        kind: 'actions', operationId: 'Name', actions: [{ action: { value: 'Alice' } }],
    });
    c.noteActionResult(actionResult);
    expect(await c.next(page(2, [{ accessibleName: 'Name', value: '' }, { accessibleName: 'Amount', value: '' }]))).toMatchObject({
        kind: 'fallback', reasonCode: 'ACTION_NO_PROGRESS', recovery: { operationId: 'Name' },
    });
    expect(evaluate).toHaveBeenCalledTimes(1);
});

it('atomic: recovery targets the remaining blocked operation after another question verifies an existing value', async () => {
    const p = planner([slot('Name', 'Alice'), slot('Amount', '20')]);
    const state = createJevControllerState();
    const c = new JevFillController({ state, model: p.model, evaluate: async r => result(r, key => key === 'slot_Name' ? 'c0' : 'no_match'), taskInput: 'Name Alice Amount 20' });
    const decision = await c.next(page(1, [{ accessibleName: 'Name', value: 'Alice' }, { accessibleName: 'Amount', value: '' }]));
    expect(state.completed.has('Name')).toBe(true);
    expect(decision).toMatchObject({ kind: 'fallback', reasonCode: 'NO_CANDIDATE', recovery: { operationId: 'Amount', goal: 'Amount', expectedValue: '20', candidateIds: ['e1'] } });
    if (decision.kind !== 'fallback' || !decision.recovery) throw Error('expected Amount recovery');
    expect(c.noteRecoveryStarted(decision.recovery)).toBe(true);
    expect([...state.recoveryOperations]).toEqual(['Amount']);
});

it.each([undefined, 'Please confirm the generated amount'])('rejects revision-only patches with paraphrased gap %s and does not retry A to B to A', async detail => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = p.material;
    state.material.gaps.push({ id: 'estimate', kind: 'generated_value', goalIds: ['g-first'], detail: 'Confirm generated amount' } as any);
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan_patch', args: {
        baseVersion: 1, values: [{ ...p.material.values[0], revision: 2 }], goals: [], gaps: detail ? [{ ...state.material!.gaps[0], detail }] : [], resolvedGapIds: [],
    } }] });
    const controller = new JevFillController({ model: { bindTools: () => ({ invoke }) } as any,
        evaluate: async request => result(request, () => 'c0'), taskInput: p.material.request, state });
    const observation = page(1, [{ accessibleName: '金额' }]);
    await expect(controller.patchMaterial(observation, 'MATERIAL_GAP', 'Confirm generated amount')).rejects.toThrow('PLAN_PATCH_NO_PROGRESS');
    state.material.gaps[0]!.detail = 'Another description of the same missing amount';
    await expect(controller.patchMaterial(observation, 'MATERIAL_GAP', 'Paraphrase B')).rejects.toThrow('PLAN_PATCH_NO_PROGRESS');
    state.material.gaps[0]!.detail = 'Confirm generated amount';
    await expect(controller.patchMaterial(observation, 'MATERIAL_GAP', 'Confirm generated amount')).rejects.toThrow('PLAN_PATCH_NO_PROGRESS');
    expect(state.material.version).toBe(1);
    expect(state.material.values[0]!.revision).toBe(1);
    expect(invoke).toHaveBeenCalledTimes(1);
});

it('allows a fifth legitimate material revision without a session-wide planning cap', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = p.material;
    state.plannerCalls = 4;
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan_patch', args: {
        baseVersion: 1, values: [{ ...p.material.values[0], revision: 2, value: '602' }], goals: [], gaps: [], resolvedGapIds: [],
    } }] });
    const controller = new JevFillController({ model: { bindTools: () => ({ invoke }) } as any,
        evaluate: async request => result(request, () => 'c0'), taskInput: p.material.request, state });
    await controller.patchMaterial(page(1, [{ accessibleName: '金额' }]), 'USER_ANSWER', 'Change first amount to 602');
    expect(state.material.values[0]!.value).toBe('602');
    expect(state.plannerCalls).toBe(5);
});

it('asks an unresolved task-level question even after all existing field goals read back correctly', async () => {
    const p = materialPlanner();
    const material: TaskMaterial = { version: 1, request: 'Fill title and missing reference',
        values: [{ id: 'v', revision: 1, value: 'Hello', source: 'user' }],
        goals: [{ id: 'g', outcome: 'Title is Hello', objectRef: 'form', dependsOn: [], valueRefs: ['v'], fieldIntents: [{ id: 'i', meaning: 'Title', valueRef: 'v' }], hints: [], completion: 'field_state' }],
        gaps: [{ id: 'gap', kind: 'user_fact', goalIds: [], detail: 'Missing reference', question: { text: 'Reference?', options: [] } }],
        coverage: [{ requirement: 'Title', goalIds: ['g'], gapIds: [] }, { requirement: 'Reference', goalIds: [], gapIds: ['gap'] }],
    };
    p.invoke.mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const controller = new JevFillController({ model: p.model, evaluate: vi.fn(), taskInput: material.request });
    await expect(controller.next(page(1, [
        { tagName: 'form', accessibleName: 'form', availableActions: [] },
        { accessibleName: 'Title', value: 'Hello', parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'e0' } },
    ]))).resolves.toMatchObject({ kind: 'ask_user', questionId: 'gap' });
});


it('applies an answered global gap without mistaking it for an empty patch', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = { ...p.material, coverage: [...p.material.coverage, { requirement: 'Continue requested work', goalIds: [], gapIds: ['global'] }], gaps: [{ id: 'global', kind: 'user_fact', goalIds: [], detail: 'Continue?', question: { text: 'Continue?', options: [] } }] };
    state.pendingAnswer = { questionId: 'global', value: 'yes', source: 'free_text', question: 'Continue?' };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan_patch', args: { baseVersion: 1, values: [], goals: [], gaps: [{ ...state.material.gaps[0], goalIds: ['g-first', 'g-second'] }], resolvedGapIds: ['global'] } }] });
    const controller = new JevFillController({ model: { bindTools: () => ({ invoke }) } as any, evaluate: vi.fn(), taskInput: p.material.request, state });
    await controller.patchMaterial(page(1, []), 'USER_ANSWER', 'yes');
    expect(state.material.gaps).toEqual([]);
    expect(state.material.coverage.at(-1)).toEqual({ requirement: 'Continue requested work', goalIds: ['g-first', 'g-second'], gapIds: [] });
    expect(state.pendingAnswer).toBeUndefined();
});


it('repairs a dangling patch reference with typed issues before applying any material', async () => {
    const p = materialPlanner(); const state = createJevControllerState(); state.material = p.material;
    const bad = { baseVersion: 1, values: [], goals: [{ ...p.material.goals[0], valueRefs: ['missing'] }], gaps: [], resolvedGapIds: [] };
    const good = { baseVersion: 1, values: [{ ...p.material.values[0], revision: 2, value: '602' }], goals: [], gaps: [], resolvedGapIds: [] };
    const invoke = vi.fn().mockResolvedValueOnce({ tool_calls: [{ name: 'fill_plan_patch', args: bad }] }).mockResolvedValueOnce({ tool_calls: [{ name: 'fill_plan_patch', args: good }] });
    const controller = new JevFillController({ model: { bindTools: () => ({ invoke }) } as any, evaluate: vi.fn(), taskInput: p.material.request, state });
    await controller.patchMaterial(page(1, []), 'USER_ANSWER', 'Set first amount 602');
    expect(state.material.version).toBe(2); expect(state.material.values[0]!.value).toBe('602');
    const payload = JSON.parse(String(invoke.mock.calls[1]![0][1].content));
    expect(payload.validationIssues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'UNKNOWN_VALUE_REF', path: 'goals.0.valueRefs.0' })]));
    expect(payload.material.version).toBe(1);
});

it('rejects a late patch when a newer user answer has arrived', async () => {
    const p = materialPlanner(); const state = createJevControllerState(); state.material = p.material;
    state.pendingAnswer = { questionId: 'amount', value: '602', source: 'free_text', question: 'Amount?' };
    let release!: (value: unknown) => void;
    const invoke = vi.fn(() => new Promise(resolve => { release = resolve; }));
    const controller = new JevFillController({ model: { bindTools: () => ({ invoke }) } as any, evaluate: vi.fn(), taskInput: p.material.request, state });
    const work = controller.patchMaterial(page(1, []), 'USER_ANSWER', '602');
    state.pendingAnswer = { questionId: 'amount', value: '710', source: 'free_text', question: 'Amount?' };
    release({ tool_calls: [{ name: 'fill_plan_patch', args: { baseVersion: 1, values: [{ ...p.material.values[0], revision: 2, value: '602' }], goals: [], gaps: [], resolvedGapIds: [] } }] });
    await expect(work).rejects.toThrow('PLAN_PATCH_STALE');
    expect(state.material.version).toBe(1); expect(state.pendingAnswer.value).toBe('710');
});


it('asks an independent user question when another goal remains low confidence', async () => {
    const material: TaskMaterial = { version: 1, request: 'Open Details and set title', values: [],
        goals: [
            { id: 'open', outcome: 'Details visible', objectRef: 'details', dependsOn: [], valueRefs: [], hints: [], completion: 'object_state' },
            { id: 'title', outcome: 'Title filled', objectRef: 'form', dependsOn: [], valueRefs: [], hints: [], completion: 'field_state' },
        ], gaps: [{ id: 'q', kind: 'user_fact', goalIds: ['title'], detail: 'Missing title', question: { text: 'Title?', options: [] } }],
        coverage: [{ requirement: 'Open Details', goalIds: ['open'], gapIds: [] }, { requirement: 'Set title', goalIds: ['title'], gapIds: ['q'] }],
    };
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: material }] });
    const evaluate = vi.fn(async (request: JevRequest) => ({ ...result(request, () => 'c0'),
        answers: Object.fromEntries(Object.entries(request.questions).map(([key, question]) => [key,
            choiceAnswer(Object.keys(question.criteria!)[0]!, Object.fromEntries(Object.keys(question.criteria!).map(id => [id, 1 / Object.keys(question.criteria!).length])))])),
    }));
    const c = new JevFillController({ model: { bindTools: () => ({ invoke }) } as any, evaluate, taskInput: material.request });
    const observation = page(1, [{ tagName: 'button', accessibleName: 'Details', availableActions: ['click'] }, { tagName: 'button', accessibleName: 'Other', availableActions: ['click'] }]);
    expect(await c.next(observation)).toMatchObject({ kind: 'ask_user', questionId: 'q' });
    expect(evaluate).toHaveBeenCalled();
    expect(await c.next(observation)).toMatchObject({ kind: 'ask_user', questionId: 'q' });
});

it('keeps dispatch management metadata out of the final provider request without losing diagnostics', async () => {
    const p = materialPlanner();
    const diagnostics: JevDiagnostic[] = [];
    let wire: JevRequest | undefined;
    const controller = new JevFillController({
        model: p.model, taskInput: p.material.request,
        onDiagnostic: diagnostic => diagnostics.push(diagnostic),
        evaluate: async request => {
            wire = structuredClone(request);
            return result(request, () => 'c0');
        },
    });
    const decision = await controller.next(page(1, [
        { tagName: 'button', accessibleName: 'New record', availableActions: ['click'] },
    ]));
    expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'click' } }] });
    const state = wire!.state as Record<string, unknown>;
    expect(state).not.toHaveProperty('materialVersion');
    expect(state).not.toHaveProperty('projection');
    expect(state.goal).toEqual({ outcome: p.material.goals[0]!.outcome, objectRef: '第一条费用' });
    expect(state.values).toEqual([{ id: 'v-first', value: '553', source: 'user' }]);
    const started = diagnostics.find(diagnostic => diagnostic.event === 'jev.decide.started')!;
    expect(started.input).toEqual(wire);
    expect(started.details?.projection).toMatchObject({
        questionKind: 'dispatch', observationId: 'o1',
        included: { candidates: 1, values: 1 },
        inputBytes: Buffer.byteLength(JSON.stringify(wire)),
    });
});

const profileMaterial = (): TaskMaterial => ({
    version: 1, request: 'Fill profile Name Alice and Department Finance without saving',
    values: [{ id: 'name-value', revision: 1, value: 'Alice', source: 'user-request' },
        { id: 'dept-value', revision: 1, value: 'Finance', source: 'user-request' }],
    goals: [{ id: 'profile', outcome: 'Profile fields are filled', objectRef: 'profile', completion: 'field_state',
        dependsOn: [], valueRefs: ['name-value', 'dept-value'], hints: [], fieldIntents: [
            { id: 'name', meaning: 'Name', valueRef: 'name-value' },
            { id: 'dept', meaning: 'Department', valueRef: 'dept-value' },
        ] }], gaps: [], coverage: [{ requirement: 'Fill profile', goalIds: ['profile'], gapIds: [] }],
});
const profilePage = (revision: number, name: string, department: string, owner = 'profile') => {
    const parent = { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'profile-owner' };
    return page(revision, [
        { handle: parent, tagName: 'form', accessibleName: owner, availableActions: [] },
        ...[{ label: 'Name', id: 'name', value: name }, { label: 'Department', id: 'dept', value: department }].map(field => ({
            handle: { ...parent, elementId: field.id }, parentHandle: parent, instanceId: field.id,
            accessibleName: field.label, value: field.value,
        })),
    ]);
};
const profileController = () => {
    const state = createJevControllerState();
    state.material = profileMaterial(); state.taskInput = state.material.request; state.planFactsVersion = state.factsVersion;
    const requests: JevRequest[] = [];
    const controller = new JevFillController({ state, model: materialPlanner().model, taskInput: state.material.request,
        dispatchShape: 'B', evaluate: async request => {
            requests.push(structuredClone(request));
            return result(request, (key, criteria) => key === 'operation_capability'
                ? (Object.hasOwn(criteria, 'input') ? 'input' : 'click')
                : Object.keys(criteria).find(key => key.startsWith('c'))!);
        } });
    return { controller, state, requests };
};

it.each([false, true])('resolves candidate field meaning, value and readback without relying on array order: %s', async reversed => {
    const { controller, state, requests } = profileController();
    if (reversed) {
        state.material!.values.reverse();
        state.material!.goals[0]!.fieldIntents!.reverse();
    }
    const decision = await controller.next(profilePage(1, '', ''));
    expect(decision.kind).toBe('actions');
    const candidates = Object.values((requests[0]!.state as any).candidates) as any[];
    for (const [label, value] of [['Name', 'Alice'], ['Department', 'Finance']]) {
        const candidate = candidates.find(c => c.action === 'input' && c.label === label);
        expect(candidate).toMatchObject({ value, ownerContext: 'profile', intent: {
            meaning: label, targetValue: value, readback: { status: 'unsatisfied', currentValue: '' },
        } });
    }
});

it('does not complete ownerless equal-value fields and still permits a next action', async () => {
    const { controller, state, requests } = profileController();
    const decision = await controller.next(page(1, [
        { accessibleName: 'Name', value: 'Alice' }, { accessibleName: 'Department', value: 'Finance' },
        { tagName: 'button', accessibleName: 'Open profile', availableActions: ['click'] },
    ]));
    expect(state.completed.has('profile')).toBe(false);
    expect(decision.kind).not.toBe('complete');
    expect(requests[0]!.state).toMatchObject({ progress: [
        { intentId: 'name', status: 'unknown' }, { intentId: 'dept', status: 'unknown' },
    ] });
    expect((requests[0]!.state as { progress: object[] }).progress.every(entry => !('currentValue' in entry))).toBe(true);
    // Only the structural entry remains; it must not inherit an unrelated field intent.
    expect(Object.values((requests[0]!.state as any).candidates).every((candidate: any) => !candidate.intent)).toBe(true);
});

it('projects current owned values and actual recent results while advancing another intent', async () => {
    const { controller, requests } = profileController();
    await expect(controller.next(profilePage(1, '', ''))).resolves.toMatchObject({ kind: 'actions' });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(profilePage(2, 'Alice', ''))).resolves.toMatchObject({ kind: 'actions',
        actions: [{ action: { type: 'input', value: 'Finance' } }] });
    expect(requests.at(-1)!.state).toMatchObject({
        progress: [{ intentId: 'name', status: 'satisfied', currentValue: 'Alice' },
            { intentId: 'dept', status: 'unsatisfied', currentValue: '' }],
        recentAction: { actionType: 'input', target: 'Name', expectedValue: 'Alice', resultStatus: 'succeeded', effect: 'satisfied' },
    });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    await expect(controller.next(profilePage(3, 'Alice', 'Finance'))).resolves.toMatchObject({ kind: 'complete' });
});

it.each(['false', 'missing', 'remounted'] as const)('does not send desired state as fact when readback is contradicted or unbound: %s', async variant => {
    const { controller, state, requests } = profileController();
    const initial = profilePage(1, '', '');
    await controller.next(initial);
    const last = state.goalDispatches.get('profile')!;
    // State effects can share the same result envelope as value effects.
    last.expectedEffect = { kind: 'state', target: initial.elements[1]!.handle, key: 'expanded', equals: true };
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    const current = profilePage(2, 'Alice', '');
    const target = current.elements.find(element => element.handle.elementId === 'name')!;
    if (variant !== 'missing') target.state = { ...target.state, expanded: false };
    if (variant === 'remounted') target.instanceId = 'another-instance';
    const decision = await controller.next(current);
    expect(decision.kind).toBe('need_patch');
    expect(requests.every(r => !r.questions.goal_state)).toBe(true);
    expect(state.completed.has('profile')).toBe(false);
});

it('does not claim a different object is satisfied merely because its values match', async () => {
    const { controller, requests } = profileController();
    const observation = profilePage(1, 'Alice', 'Finance', 'another account');
    observation.elements.push(...page(1, [{ tagName: 'button', accessibleName: 'Open profile', availableActions: ['click'] }]).elements);
    const decision = await controller.next(observation);
    expect(decision.kind).not.toBe('complete');
    expect(requests[0]!.state).toMatchObject({ progress: [
        { intentId: 'name', status: 'unknown' }, { intentId: 'dept', status: 'unknown' },
    ] });
});

it('drops obsolete recent actions on a user value patch instead of treating them as current progress', async () => {
    const { controller, state, requests } = profileController();
    await controller.next(profilePage(1, '', ''));
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    state.objectSummaryHistory.set('profile', true);
    state.objectSummaryHistory.set('unrelated', true);
    controller.applyPatch({ baseVersion: 1,
        values: [{ id: 'name-value', revision: 2, value: 'Nora', source: 'user-correction' }],
        goals: [], gaps: [], resolvedGapIds: [] });
    expect(state.objectSummaryHistory.has('profile')).toBe(false);
    expect(state.objectSummaryHistory.get('unrelated')).toBe(true);
    await controller.next(profilePage(2, 'Alice', ''));
    expect(state.completed.has('profile')).toBe(false);
    expect(requests.at(-1)!.state).not.toHaveProperty('recentAction');
    expect(requests.at(-1)!.state).toMatchObject({ progress: [
        { intentId: 'name', status: 'unsatisfied', currentValue: 'Alice' },
        { intentId: 'dept', status: 'unsatisfied', currentValue: '' },
    ] });
});

it.each(['new', 'existing', 'missing-instance', 'failed', 'not-observed', 'no-receipt', 'other-document', 'patched'] as const)(
    'projects newly observed controls only from a current successful action: %s', async variant => {
        const { controller, state, requests } = profileController();
        const open = { tagName: 'button', role: 'button', instanceId: 'opener', accessibleName: 'Open profile', availableActions: ['click'], state: { expanded: false } };
        const entry = { tagName: 'button', role: 'menuitem', instanceId: 'entry', accessibleName: 'Create profile', availableActions: ['click'] };
        const before = page(1, [open, ...(variant === 'existing' ? [entry] : [])]);
        if (variant === 'missing-instance') delete before.elements[0]!.instanceId;
        expect((await controller.next(before)).kind).toBe('actions');
        if (variant !== 'no-receipt') controller.noteActionResult({ status: variant === 'failed' ? 'failed' : 'succeeded', effect: variant === 'not-observed' ? 'not-observed' : 'satisfied' });
        if (variant === 'patched') controller.applyPatch({ baseVersion: 1, values: [{ id: 'name-value', revision: 2, value: 'Nora', source: 'user-answer' }], goals: [], gaps: [], resolvedGapIds: [] });
        const after = page(2, [{ ...open, state: { expanded: true } }, entry]);
        if (variant === 'other-document') {
            after.page.documentId = 'new-document';
            after.elements.forEach(element => { element.handle.documentId = 'new-document'; });
        }
        await controller.next(after);
        if (variant === 'new') {
            expect(requests).toHaveLength(4);
            expect(requests.at(-1)!.state).toMatchObject({ recentAction: { newlyObservedAfterAction: [{ label: 'Create profile', role: 'menuitem' }] } });
            expect(JSON.stringify(requests.at(-1)!.state)).not.toContain('"opener"');
        } else {
            for (const request of requests.slice(1)) expect((request.state as any).recentAction?.newlyObservedAfterAction).toBeUndefined();
        }
    });

it('does not turn a successful receipt into completed progress when the page rejected input', async () => {
    const { controller, state } = profileController();
    await controller.next(profilePage(1, '', ''));
    controller.noteActionResult({ status: 'succeeded', effect: 'not-observed' });
    const decision = await controller.next(profilePage(2, '', ''));
    expect(decision).toMatchObject({ kind: 'need_patch', reasonCode: 'POSTCONDITION_NOT_OBSERVED' });
    expect(state.completed.has('profile')).toBe(false);
});

it('discards an in-flight choice after a user patch rather than dispatching an obsolete value', async () => {
    const state = createJevControllerState();
    state.material = profileMaterial(); state.taskInput = state.material.request; state.planFactsVersion = state.factsVersion;
    const controller = new JevFillController({ state, model: materialPlanner().model,
        taskInput: state.material.request, dispatchShape: 'B', evaluate: async request => {
            controller.applyPatch({ baseVersion: 1, values: [{ id: 'name-value', revision: 2, value: 'Nora', source: 'user-correction' }],
                goals: [], gaps: [], resolvedGapIds: [] });
            return result(request, (key, criteria) => key === 'operation_capability' ? 'input' : Object.keys(criteria).find(key => key.startsWith('c'))!);
        } });
    await expect(controller.next(profilePage(1, '', ''))).resolves.toMatchObject({ kind: 'wait_page' });
    expect(state.goalDispatches.size).toBe(0);
    expect(state.intentBindings.size).toBe(0);
});

it.each(['none', 'error'] as const)('discards stale %s before it can advance a new material candidate cursor', async answer => {
    const state = createJevControllerState();
    state.material = profileMaterial(); state.taskInput = state.material.request; state.planFactsVersion = state.factsVersion;
    const requests: JevRequest[] = [];
    const controller = new JevFillController({ state, model: materialPlanner().model,
        taskInput: state.material.request, dispatchShape: 'B', evaluate: async request => {
            requests.push(request);
            if (requests.length === 1) {
                controller.applyPatch({ baseVersion: 1,
                    values: [{ id: 'name-value', revision: 2, value: 'Nora', source: 'user-correction' }],
                    goals: [], gaps: [], resolvedGapIds: [] });
                if (answer === 'error') throw new Error('late provider error');
                return result(request, () => 'none');
            }
            return result(request, (key, criteria) => key === 'operation_capability'
                ? (Object.hasOwn(criteria, 'input') ? 'input' : 'click')
                : Object.keys(criteria).find(key => key.startsWith('c'))!);
        } });
    const observation = profilePage(1, '', 'Finance');
    observation.elements.push(...page(1, [{ tagName: 'button', accessibleName: 'Unrelated', availableActions: ['click'] }]).elements);
    await expect(controller.next(observation)).resolves.toMatchObject({ kind: 'wait_page' });
    expect(requests).toHaveLength(1);
    expect(state.materialCursors.size).toBe(0);
    await expect(controller.next(profilePage(2, '', 'Finance'))).resolves.toMatchObject({
        kind: 'actions', actions: [{ action: { type: 'input', value: 'Nora' } }],
    });
});

it('keeps progress unknown for multiple matching owners while permitting evidence gathering', async () => {
    const { controller, state, requests } = profileController();
    const observation = profilePage(1, 'Alice', 'Finance');
    const form = observation.elements[0]!;
    form.accessibleName = 'Profiles';
    const fields = observation.elements.slice(1);
    observation.elements = [form, ...['one', 'two'].flatMap(id => {
        const handle = { ...form.handle, elementId: id };
        return [{ ...form, handle, parentHandle: form.handle, tagName: 'section', role: 'row', accessibleName: 'profile' },
            ...fields.map(field => ({ ...field, handle: { ...field.handle, elementId: `${id}-${field.handle.elementId}` },
                instanceId: `${id}-${field.instanceId}`, parentHandle: handle }))];
    }), ...page(1, [{ tagName: 'button', accessibleName: 'Locate profile', availableActions: ['click'] }]).elements];
    const decision = await controller.next(observation);
    expect(state.completed.has('profile')).toBe(false);
    expect(decision.kind).toBe('actions');
    expect(requests[0]!.state).toMatchObject({ progress: [
        { intentId: 'name', status: 'unknown' }, { intentId: 'dept', status: 'unknown' },
    ] });
});

it('computes projection bytes without mutating an existing request summary', () => {
    const { controller } = profileController();
    const request: JevRequest = { state: { projection: { questionKind: 'dispatch',
        included: { elements: 0, candidates: 0, values: 0 }, omitted: [], inputBytes: 0 } }, questions: {} };
    const before = structuredClone(request);
    const summary = Reflect.get(controller, 'projectionFor').call(controller, request);
    expect(summary.inputBytes).toBe(Buffer.byteLength(JSON.stringify(before)));
    expect(request).toEqual(before);
});

it('shares current candidate facts across dispatch questions without changing choices or host resolution', async () => {
    const p = materialPlanner();
    let wire: JevRequest | undefined;
    const c = new JevFillController({ model: p.model, taskInput: p.material.request,
        evaluate: async request => { wire = request; return result(request, () => 'c0'); } });
    const decision = await c.next(page(1, [{ tagName: 'button', accessibleName: 'Open record', availableActions: ['click'] }]));
    expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'click', target: { elementId: 'e0' } } }] });
    expect(wire!.state).toMatchObject({ candidates: { c0: { id: 'e0', label: 'Open record', action: 'click', role: 'button' } } });
    expect(Object.keys(wire!.questions)).toEqual(['feasible_c0']);
    expect(wire!.questions.feasible_c0!.criteria!.yes).toContain('candidates.c0');
    expect(wire!.questions.feasible_c0!.criteria!.no).toContain('candidates.c0');
});
const scopedProfileMaterial = (): TaskMaterial => validateTaskMaterial({
    version: 1, request: 'Set profile Name to Nora, only in Workspace A',
    values: [{ id: 'name', revision: 1, value: 'Nora', source: 'user-request' }],
    goals: [{ id: 'profile', outcome: 'Name is Nora', objectRef: 'profile', dependsOn: [],
        valueRefs: ['name'], hints: [], completion: 'field_state',
        constraints: [{ text: 'Only in Workspace A', source: 'user-request' }],
        fieldIntents: [{ id: 'name-field', meaning: 'Name', valueRef: 'name' }],
    }], gaps: [], coverage: [{ requirement: 'Update profile name', goalIds: ['profile'], gapIds: [] }],
});

it.each(['A', 'B'] as const)('lets JEV refuse a uniquely bound input under a goal constraint in shape %s', async dispatchShape => {
    const state = createJevControllerState();
    state.material = scopedProfileMaterial(); state.taskInput = state.material.request; state.planVersion = 1; state.planFactsVersion = 0;
    const requests: JevRequest[] = [];
    const controller = new JevFillController({ state, dispatchShape, taskInput: state.material.request,
        model: {} as BaseChatModel,
        evaluate: async request => {
            requests.push(request);
            return result(request, (key) => key === 'next_action' ? 'c0' : 'none');
        },
    });
    const decision = await controller.next(page(1, [{ accessibleName: 'Name', value: '' }]));
    expect(requests).toHaveLength(1);
    expect(requests[0]!.state).toMatchObject({ goal: { constraints: [{ text: 'Only in Workspace A', source: 'user-request' }] } });
    expect(decision.kind).not.toBe('actions');
});

it.each(['A', 'B'] as const)('rechecks constraints on a previously dispatched binding in shape %s', async dispatchShape => {
    const state = createJevControllerState();
    state.material = scopedProfileMaterial(); state.taskInput = state.material.request; state.planVersion = 1; state.planFactsVersion = 0;
    let calls = 0;
    const controller = new JevFillController({ state, dispatchShape, taskInput: state.material.request,
        model: {} as BaseChatModel,
        evaluate: async request => {
            calls++;
            return result(request, key => calls <= (dispatchShape === 'B' ? 2 : 1) ? key === 'operation_capability' ? 'input' : 'c0'
                : key === 'next_action' ? 'c0' : 'none');
        },
    });
    expect(await controller.next(page(1, [{ accessibleName: 'Name', value: '' }])))
        .toMatchObject({ kind: 'actions', decisionOrigin: 'jev', actions: [{ action: { value: 'Nora' } }] });
    controller.noteActionResult({ status: 'uncertain', effect: 'not-observed' });
    const second = await controller.next(page(2, [{ accessibleName: 'Name', value: '' }]));
    expect(calls).toBe(dispatchShape === 'B' ? 3 : 2);
    expect(second.kind).not.toBe('actions');
});

it('projects replacement constraints after patch and rejects a late old decision', async () => {
    const state = createJevControllerState();
    state.material = scopedProfileMaterial(); state.taskInput = state.material.request; state.planVersion = 1; state.planFactsVersion = 0;
    const requests: JevRequest[] = [];
    let resolve!: (response: JevResponse) => void;
    const controller = new JevFillController({ state, taskInput: state.material.request, model: {} as BaseChatModel,
        evaluate: async request => { requests.push(request); return new Promise<JevResponse>(done => { resolve = done; }); },
    });
    const pending = controller.next(page(1, [{ tagName: 'button', accessibleName: 'Workspace A', availableActions: ['click'] }]));
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    controller.applyPatch({ baseVersion: 1, values: [], gaps: [], resolvedGapIds: [],
        goals: [{ ...state.material!.goals[0]!, constraints: [{ text: 'Only in Workspace B', source: 'user-answer' }] }],
    });
    resolve(result(requests[0]!, () => 'c0'));
    expect(await pending).toEqual({ kind: 'wait_page' });
    const next = controller.next(page(2, [{ tagName: 'button', accessibleName: 'Workspace A', availableActions: ['click'] }]));
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]!.state).toMatchObject({ goal: { constraints: [{ text: 'Only in Workspace B', source: 'user-answer' }] } });
    expect(JSON.stringify(requests[1]!.state)).not.toContain('Only in Workspace A');
    resolve(result(requests[1]!, key => key === 'next_action' ? 'c0' : 'none'));
    expect((await next).kind).not.toBe('actions');
});

it('invalidates only affected object bindings when constraints change without a value change', () => {
    const state = createJevControllerState();
    const material = scopedProfileMaterial();
    material.goals.push({ ...material.goals[0]!, id: 'other', objectRef: 'other profile', constraints: [],
        fieldIntents: [{ id: 'other-name', meaning: 'Name', valueRef: 'name' }],
    });
    state.material = validateTaskMaterial(material); state.taskInput = material.request; state.completed.add('profile'); state.completed.add('other');
    const journal = new WorkspaceJournal({ workspaceId: 'scope-review' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 2 });
    for (const id of ['profile', 'other']) journal.recordObjectBinding({
        materialVersion: 1, goalId: id, objectRef: id, ownerIdentity: `owner-${id}`,
        ownerContext: id, anchors: ['Nora'],
    });
    const clear = vi.spyOn(journal, 'clearObjectBinding');
    const controller = new JevFillController({ state, objectJournal: journal,
        model: {} as BaseChatModel, evaluate: vi.fn(), taskInput: material.request,
    });
    const applied = controller.applyPatch({ baseVersion: 1, values: [], gaps: [], resolvedGapIds: [],
        goals: [{ ...material.goals[0]!, constraints: [{ text: 'Only in Workspace B', source: 'user-answer' }] }],
    });
    expect(applied).toMatchObject({ kind: 'applied', changedGoalIds: ['profile'] });
    expect([...state.completed]).toEqual(['other']);
    expect(clear.mock.calls).toEqual([['profile']]);
});

it.each(['remove', 'remove-all', 'replace', 'object', 'meaning', 'value', 'edited-page', 'rejected-condition', 'new-document'] as const)(
    'reuses fresh field readback only for a pure constraint relaxation: %s', async change => {
        const state = createJevControllerState();
        state.material = scopedProfileMaterial(); state.taskInput = state.material.request; state.planFactsVersion = 0;
        state.material.goals[0]!.constraints!.push({ text: 'Wait for the remaining detail before finishing', source: 'user-request' });
        const requests: JevRequest[] = [];
        const controller = new JevFillController({ state, model: {} as BaseChatModel, taskInput: state.material.request,
            evaluate: async request => { requests.push(request); return result(request, key => key === 'readback_matches_goal' ? change === 'rejected-condition' && state.material!.version > 1 ? 'no' : 'yes' : 'c0'); },
        });
        const observed = (revision: number, value: string) => page(revision, [
            { tagName: 'label', role: 'label', accessibleName: 'Name', availableActions: ['click'] },
            { accessibleName: 'Name', value },
        ]);
        expect((await controller.next(observed(1, ''))).kind).toBe('actions');
        controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
        expect((await controller.next(observed(2, 'Nora'))).kind).toBe('complete');
        const goal = structuredClone(state.material.goals[0]!);
        goal.constraints = change === 'remove-all' ? [] : goal.constraints!.slice(0, 1);
        if (change === 'replace') goal.constraints = [{ text: 'Only in Workspace B', source: 'user-answer' }];
        if (change === 'object') goal.objectRef = 'other profile';
        if (change === 'meaning') goal.fieldIntents![0]!.meaning = 'Alias';
        const values = change === 'value' ? [{ ...state.material.values[0]!, value: 'Mira', revision: 2 }] : [];
        requests.length = 0;
        controller.applyPatch({ baseVersion: 1, goals: [goal], values, gaps: [], resolvedGapIds: [] });
        expect(state.completed.has(goal.id)).toBe(false);
        const retain = ['remove', 'remove-all', 'edited-page', 'rejected-condition', 'new-document'].includes(change);
        expect(state.intentBindings.size).toBe(retain ? 1 : 0);
        if (!retain) return;
        const after = observed(3, change === 'edited-page' ? 'Mira' : 'Nora');
        if (change === 'new-document') {
            after.page.documentId = 'other-document';
            after.elements.forEach(element => { element.handle.documentId = 'other-document'; });
        }
        const decision = await controller.next(after);
        if (['edited-page', 'rejected-condition', 'new-document'].includes(change)) {
            expect(decision.kind).not.toBe('complete');
            return;
        }
        expect(decision.kind).toBe('complete');
        expect(requests.every(request => Boolean(request.questions.readback_matches_goal))).toBe(true);
        expect(requests).toHaveLength(change === 'remove' ? 1 : 0);
    },
);

it.each((['patch', 'plan'] as const).flatMap(route =>
    (['outcome', 'hints', 'rejected', 'low', 'unavailable', 'edited-page', 'new-document', 'missing-target', 'consecutive'] as const).map(change => ({ route, change })),
))('revalidates retained field locations after a $route description revision: $change', async ({ route, change }) => {
    const state = createJevControllerState();
    state.material = scopedProfileMaterial(); state.taskInput = state.material.request; state.planFactsVersion = 0;
    const requests: JevRequest[] = [];
    const invoke = vi.fn();
    const controller = new JevFillController({ state, taskInput: state.material.request,
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => {
            requests.push(request);
            if (request.questions.readback_matches_goal && state.material!.version > 1) {
                if (change === 'unavailable') throw new Error('Provider unavailable');
                if (change === 'low') return { ...result(request, () => 'yes'), answers: { readback_matches_goal: {
                    type: 'choice' as const, choice: 'yes', confidence: 0.55, probabilities: { yes: 0.55, no: 0.45 },
                } } };
                return result(request, () => change === 'rejected' ? 'no' : 'yes');
            }
            return result(request, key => key === 'readback_matches_goal' ? 'yes' : 'c0');
        },
    });
    const observed = (revision: number, value: string) => page(revision, [
        { tagName: 'label', role: 'label', accessibleName: 'Name', availableActions: ['click'] },
        { accessibleName: 'Name', value },
    ]);
    expect((await controller.next(observed(1, ''))).kind).toBe('actions');
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    expect((await controller.next(observed(2, 'Nora'))).kind).toBe('complete');
    const goal = structuredClone(state.material.goals[0]!);
    goal.constraints = [];
    if (change === 'hints') goal.hints = ['Name is the supplied profile name'];
    else goal.outcome = change === 'rejected' ? 'Create a verified profile for Nora' : 'The profile name field contains Nora';
    requests.length = 0;
    if (route === 'patch') {
        controller.applyPatch({ baseVersion: 1, goals: [goal], values: [], gaps: [], resolvedGapIds: [] });
        expect(state.completed.has(goal.id)).toBe(false);
    } else {
        invoke.mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: { ...state.material, version: 2, goals: [goal] } }] });
        state.factsVersion++;
    }
    const after = observed(3, change === 'edited-page' ? 'Mira' : 'Nora');
    if (change === 'new-document') {
        after.page.documentId = 'other-document';
        after.elements.forEach(element => { element.handle.documentId = 'other-document'; });
    }
    if (change === 'missing-target') after.elements.splice(1, 1);
    const decision = await controller.next(after);
    const expectedComplete = ['outcome', 'hints', 'consecutive'].includes(change);
    expect(decision.kind === 'complete', `${route}/${change}`).toBe(expectedComplete);
    expect(state.completed.has(goal.id), `${route}/${change}`).toBe(expectedComplete);
    const completionRequests = requests.filter(request => request.questions.readback_matches_goal);
    expect(completionRequests.length, `${route}/${change}`).toBe(['edited-page', 'new-document', 'missing-target'].includes(change) ? 0 : 1);
    if (completionRequests.length) {
        expect(Object.keys(completionRequests[0]!.questions)).toEqual(['readback_matches_goal']);
        expect(completionRequests[0]!.state).toMatchObject({ goal: { outcome: goal.outcome, ...(change === 'hints' ? { hints: goal.hints } : {}) } });
    }
    if (change === 'consecutive') {
        controller.applyPatch({ baseVersion: 2, goals: [{ ...goal, hints: ['Use the profile name'] }], values: [], gaps: [], resolvedGapIds: [] });
        requests.length = 0;
        expect((await controller.next(observed(4, 'Nora'))).kind).toBe('complete');
        expect(requests.map(request => Object.keys(request.questions))).toEqual([['readback_matches_goal']]);
    }
});

it.each(['occupied', 'completed', 'old-document', 'field-state', 'other-owner', 'shared-owner', 'value-revision', 'missing-target'] as const)(
    'keeps independent object goals from writing into the same unfinished editor: %s', async variant => {
        const state = createJevControllerState();
        state.material = {
            version: 1, request: 'Create two entries',
            values: [{ id: 'name-a', revision: 1, value: 'Alpha', source: 'user-request' },
                { id: 'name-b', revision: 1, value: 'Beta', source: 'user-request' },
                { id: 'count-a', revision: 1, value: '12', source: 'user-request' },
                { id: 'count-b', revision: 1, value: '34', source: 'user-request' }],
            goals: ['a', 'b'].map(id => ({ id, outcome: `Create entry ${id}`, objectRef: `Entry ${id}`,
                completion: variant === 'field-state' ? 'field_state' : 'object_state',
                dependsOn: [], constraints: [], hints: [], valueRefs: [`name-${id}`, `count-${id}`],
                fieldIntents: [{ id: `name-${id}`, meaning: 'Name', valueRef: `name-${id}` },
                    { id: `count-${id}`, meaning: 'Count', valueRef: `count-${id}` }],
            })), gaps: [], coverage: [{ requirement: 'Two entries', goalIds: ['a', 'b'], gapIds: [] }],
        };
        state.taskInput = state.material.request; state.planFactsVersion = 0;
        const owner = { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'editor' };
        const observation = page(1, [
            { handle: owner, tagName: ['other-owner', 'shared-owner'].includes(variant) ? 'form' : 'dialog', role: ['other-owner', 'shared-owner'].includes(variant) ? 'form' : 'dialog', accessibleName: 'Entry editor', availableActions: [] },
            { parentHandle: owner, accessibleName: 'Name', value: 'Beta' },
            { parentHandle: owner, accessibleName: 'Count', inputType: 'number', value: '' },
        ]);
        if (variant === 'other-owner' || variant === 'shared-owner') {
            const other = { ...owner, elementId: 'other-editor' };
            observation.elements.push(
                { handle: other, tagName: 'form', role: 'form', accessibleName: 'Entry a', availableActions: [] },
                { handle: { ...owner, elementId: 'other-name' }, parentHandle: variant === 'shared-owner' ? owner : other, tagName: 'input', accessibleName: variant === 'shared-owner' ? 'Other name' : 'Name', value: '', availableActions: ['input'] },
                { handle: { ...owner, elementId: 'other-count' }, parentHandle: variant === 'shared-owner' ? owner : other, tagName: 'input', accessibleName: variant === 'shared-owner' ? 'Other count' : 'Count', value: '', availableActions: ['input'] },
            );
        }
        if (variant === 'shared-owner') {
            observation.elements[1]!.accessibleName = 'Identity';
            observation.elements[2]!.accessibleName = 'Quantity';
            state.material.goals[0]!.fieldIntents![0]!.meaning = 'Other name';
            state.material.goals[0]!.fieldIntents![1]!.meaning = 'Other count';
            state.material.goals[1]!.fieldIntents![0]!.meaning = 'Identity';
            state.material.goals[1]!.fieldIntents![1]!.meaning = 'Quantity';
        }
        const index = buildPageActionIndex(observation);
        state.intentBindings.set('b:name-b', { goalId: 'b', intentId: 'name-b', valueRevision: variant === 'value-revision' ? 9 : 1,
            documentId: variant === 'old-document' ? 'old' : 'd',
            objectIdentity: index.objectIdentity(observation.elements[1]!),
            targetIdentity: variant === 'missing-target' ? 'removed-target' : index.targetIdentity(observation.elements[1]!),
        });
        if (variant === 'other-owner' || variant === 'shared-owner') state.material.gaps.push({ id: 'b-gap', kind: 'user_fact', goalIds: ['b'], detail: 'Await an additional attribute from the user' });
        if (variant === 'completed') state.completed.add('b');
        const controller = new JevFillController({ state, model: {} as BaseChatModel, taskInput: state.material.request,
            evaluate: async request => result(request, () => 'c0'),
        });
        const decision = await controller.next(observation);
        expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: {
            type: 'input', value: variant === 'occupied' ? '34' : 'Alpha',
            ...(['other-owner', 'shared-owner'].includes(variant) ? { target: { elementId: 'other-name' } } : {}),
        } }] });
    },
);

it('does not count a constraint provenance-only patch as semantic recovery', async () => {
    const state = createJevControllerState(); state.material = scopedProfileMaterial();
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan_patch', args: {
        baseVersion: 1, values: [], gaps: [], resolvedGapIds: [], goals: [{ ...state.material.goals[0]!,
            constraints: [{ text: 'Only in Workspace A', source: 'user-answer' }],
        }],
    } }] });
    const controller = new JevFillController({ state, model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: vi.fn(), taskInput: state.material.request,
    });
    await expect(controller.patchMaterial(page(1, [{ accessibleName: 'Name', value: '' }]), 'MATERIAL_GAP', 'Resolve missing scope'))
        .rejects.toThrow('PLAN_PATCH_NO_PROGRESS');
    expect(state.material.version).toBe(1);
});

it.each(['yes', 'no', 'low'] as const)('checks constrained completion against observed owner evidence: %s', async verdict => {
    const state = createJevControllerState(); state.material = scopedProfileMaterial();
    state.taskInput = state.material.request; state.planFactsVersion = 0;
    const requests: JevRequest[] = [];
    const controller = new JevFillController({ state, model: {} as BaseChatModel, taskInput: state.material.request,
        evaluate: async request => {
            requests.push(request);
            if (!request.questions.readback_matches_goal) return result(request, key => key === 'next_action' ? 'c0' : 'none');
            return { model: 'fixture', usage: { input_tokens: 0, output_tokens: 0 }, answers: {
                readback_matches_goal: choiceAnswer(verdict === 'yes' ? 'yes' : 'no', verdict === 'low' ? { yes: .45, no: .55 } : verdict === 'yes' ? { yes: .95, no: .05 } : { yes: .05, no: .95 }),
            } };
        },
    });
    const observation = page(1, [
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'profile' }, tagName: 'form', role: 'form', accessibleName: 'Profile', availableActions: [] },
        { parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'profile' }, accessibleName: 'Name', value: 'Nora' },
    ]);
    observation.page.title = verdict === 'yes' ? 'Workspace A' : 'Workspace B';
    observation.content = `${observation.page.title} profile`;
    const decision = await controller.next(observation);
    expect(requests[0]?.questions).toHaveProperty('readback_matches_goal');
    expect(requests[0]?.questions).not.toHaveProperty('next_action');
    expect(requests[0]?.state).toMatchObject({ page: { title: observation.page.title }, goal: { constraints: [{ text: 'Only in Workspace A' }] } });
    expect(JSON.stringify(requests[0]?.state)).toContain('Nora');
    expect(decision.kind === 'complete').toBe(verdict === 'yes');
    expect(state.completed.has('profile')).toBe(verdict === 'yes');
    expect(decision.kind).not.toBe('actions');
});

it.each(['supported', 'refused', 'uncertain'] as const)(
    'keeps action applicability independent of uncertain constrained completion: %s', async actionVerdict => {
        const state = createJevControllerState(); state.material = scopedProfileMaterial();
        state.taskInput = state.material.request; state.planFactsVersion = 0;
        const requests: JevRequest[] = [];
        const controller = new JevFillController({ state, model: {} as BaseChatModel, taskInput: state.material.request,
            evaluate: async request => {
                requests.push(request);
                const completion = Boolean(request.questions.readback_matches_goal);
                return { model: 'fixture', usage: { input_tokens: 0, output_tokens: 0 }, answers:
                    Object.fromEntries(Object.keys(request.questions).map(key => [key,
                        completion || actionVerdict === 'uncertain'
                            ? choiceAnswer('no', { yes: .45, no: .55 })
                            : choiceAnswer(actionVerdict === 'supported' ? 'yes' : 'no',
                                actionVerdict === 'supported' ? { yes: .95, no: .05 } : { yes: .05, no: .95 }),
                    ])),
                };
            },
        });
        const observation = page(1, [
            { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'profile' }, tagName: 'form', role: 'form', accessibleName: 'Profile', availableActions: [] },
            { parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'profile' }, accessibleName: 'Name', value: 'Nora' },
            { parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'profile' }, tagName: 'button', role: 'button', accessibleName: 'Open Workspace A', availableActions: ['click'] },
        ]);
        const decision = await controller.next(observation);
        expect(Object.keys(requests[0]!.questions)).toEqual(['readback_matches_goal']);
        expect(requests.slice(1).some(request => Object.keys(request.questions).some(key => key.startsWith('feasible_')))).toBe(true);
        expect(state.completed.has('profile')).toBe(false);
        if (actionVerdict === 'supported') {
            expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'click', target: { elementId: 'e2' } } }] });
        } else {
            expect(decision.kind).not.toBe('actions');
            expect(decision.kind).not.toBe('complete');
        }
    },
);

it('rechecks unknown completion only on changed evidence or explicit retry, without blocking independent actions', async () => {
    const state = createJevControllerState(); state.material = scopedProfileMaterial();
    state.taskInput = state.material.request; state.planFactsVersion = 0;
    const requests: JevRequest[] = [];
    const options = { state, model: {} as BaseChatModel, taskInput: state.material.request,
        evaluate: async (request: JevRequest) => {
            requests.push(request);
            return { model: 'fixture', usage: { input_tokens: 0, output_tokens: 0 }, answers:
                Object.fromEntries(Object.keys(request.questions).map(key => [key,
                    choiceAnswer('no', key === 'readback_matches_goal' ? { yes: .45, no: .55 } : { yes: .05, no: .95 }),
                ])),
            };
        },
    };
    let controller = new JevFillController(options);
    const observation = (revision: number, title = 'Form') => {
        const owner = { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'profile' };
        const result = page(revision, [
            { handle: owner, tagName: 'form', role: 'form', accessibleName: 'Profile', availableActions: [] },
            { parentHandle: owner, accessibleName: 'Name', value: 'Nora' },
            { parentHandle: owner, tagName: 'button', accessibleName: 'Open Workspace A', availableActions: ['click'] },
        ]);
        result.page.title = title;
        return result;
    };
    await controller.next(observation(1));
    const completions = () => requests.filter(request => request.questions.readback_matches_goal);
    expect(completions()).toHaveLength(1);
    await controller.next(observation(2));
    expect(completions()).toHaveLength(1);
    expect(requests.filter(request => Object.keys(request.questions).some(key => key.startsWith('feasible_')))).toHaveLength(2);
    await controller.next(observation(3, 'Workspace A'));
    expect(completions()).toHaveLength(2);
    state.retryRequested = true;
    controller = new JevFillController(options);
    await controller.next(observation(4, 'Workspace A'));
    expect(completions()).toHaveLength(3);
    expect(state.completed.has('profile')).toBe(false);
});

it('keeps later candidate pages reachable after uncertain completion without reasking the same completion question', async () => {
    const state = createJevControllerState(); state.material = scopedProfileMaterial();
    state.taskInput = state.material.request; state.planFactsVersion = 0;
    const requests: JevRequest[] = [];
    const controller = new JevFillController({ state, model: {} as BaseChatModel, taskInput: state.material.request,
        evaluate: async request => {
            requests.push(request);
            if (request.questions.readback_matches_goal) return { model: 'fixture', usage: { input_tokens: 0, output_tokens: 0 }, answers: {
                readback_matches_goal: choiceAnswer('no', { yes: .45, no: .55 }),
            } };
            return result(request, (_key, criteria) => Object.entries(criteria)
                .find(([id, raw]) => id.startsWith('c') && JSON.parse(raw).label === 'Workspace 250')?.[0] ?? 'none');
        },
    });
    const owner = { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'profile' };
    const decision = await controller.next(page(1, [
        { handle: owner, tagName: 'form', role: 'form', accessibleName: 'Profile', availableActions: [] },
        { parentHandle: owner, accessibleName: 'Name', value: 'Nora' },
        ...Array.from({ length: 251 }, (_, i) => ({ parentHandle: owner, tagName: 'button', accessibleName: `Workspace ${i}`, availableActions: ['click'] })),
    ]));
    expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'click', target: { elementId: 'e252' } } }] });
    expect(requests.filter(request => request.questions.readback_matches_goal)).toHaveLength(1);
    expect(state.completed.has('profile')).toBe(false);
});

it.each(['fresh', 'no-receipt', 'other-document', 'patched', 'old-value'] as const)(
    'grounds completion in the current goal execution evidence: %s', async variant => {
        const state = createJevControllerState(); state.material = scopedProfileMaterial();
        state.material.goals[0]!.completion = 'object_state';
        state.material.goals[0]!.constraints = [{ text: 'The requested record is saved', source: 'user-request' }];
        state.taskInput = state.material.request; state.planFactsVersion = 0;
        const requests: JevRequest[] = [];
        const controller = new JevFillController({ state, model: {} as BaseChatModel, taskInput: state.material.request,
            evaluate: async request => { requests.push(request); return result(request, () => request.questions.readback_matches_goal ? 'yes' : 'c0'); },
        });
        expect((await controller.next(page(1, [{ tagName: 'button', accessibleName: 'Save', availableActions: ['click'] }]))).kind).toBe('actions');
        if (variant !== 'no-receipt') controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
        if (variant === 'other-document') state.goalDispatches.get('profile')!.documentId = 'previous-document';
        if (variant === 'old-value') Object.assign(state.goalDispatches.get('profile')!, { valueRef: state.material.values[0]!.id, valueRevision: 0 });
        if (variant === 'patched') controller.applyPatch({ baseVersion: 1, values: [], goals: [{ ...state.material!.goals[0]!,
            constraints: [{ text: 'Only in Workspace B', source: 'user-answer' }],
        }], gaps: [], resolvedGapIds: [] });
        const after = page(2, [{ tagName: 'button', accessibleName: 'Continue', availableActions: ['click'] }]);
        after.content = 'Profile Nora';
        await controller.next(after);
        const readback = requests.find(request => request.questions.readback_matches_goal);
        if (variant === 'fresh') {
            expect(readback?.state).toMatchObject({ recentAction: {
                actionType: 'click', target: 'Save', resultStatus: 'succeeded', effect: 'satisfied',
            } });
            expect(JSON.stringify((readback?.state as any).recentAction)).not.toContain('documentId');
        } else {
            expect(readback?.state ?? {}).not.toHaveProperty('recentAction');
        }
    },
);

it('clears old scope bindings when a full PLAN replaces constraints', async () => {
    const state = createJevControllerState(); state.material = scopedProfileMaterial();
    state.taskInput = state.material.request; state.planFactsVersion = -1;
    const updated = structuredClone(state.material);
    updated.goals[0]!.constraints = [{ text: 'Only in Workspace B', source: 'user-answer' }];
    const journal = new WorkspaceJournal({ workspaceId: 'full-plan-scope' });
    journal.recordObservation({ documentId: 'd', observationId: 'o1', pageRevision: 1, elementCount: 1 });
    journal.recordObjectBinding({ materialVersion: 1, goalId: 'profile', objectRef: 'profile', ownerIdentity: 'old-owner', ownerContext: 'Workspace A', anchors: ['Nora'] });
    const clear = vi.spyOn(journal, 'clearObjectBinding');
    const invoke = vi.fn().mockResolvedValue({ tool_calls: [{ name: 'fill_plan', args: updated }] });
    const controller = new JevFillController({ state, objectJournal: journal, taskInput: state.material.request,
        model: { bindTools: () => ({ invoke }) } as unknown as BaseChatModel,
        evaluate: async request => result(request, key => key === 'next_action' ? 'c0' : 'none'),
    });
    await controller.next(page(1, [{ accessibleName: 'Name', value: '' }]));
    expect(clear.mock.calls).toEqual([['profile']]);
});

it.each(['stale', 'timeout'] as const)('does not complete constrained readback after %s', async failure => {
    const state = createJevControllerState(); state.material = scopedProfileMaterial();
    state.taskInput = state.material.request; state.planFactsVersion = 0;
    let started!: () => void; const entered = new Promise<void>(resolve => { started = resolve; });
    let finish!: (response: JevResponse) => void; let request!: JevRequest;
    const controller = new JevFillController({ state, model: {} as BaseChatModel, taskInput: state.material.request,
        evaluate: async input => {
            request = input; started();
            if (failure === 'timeout') throw Object.assign(new Error('fixture timeout'), { reasonCode: 'PROVIDER_TIMEOUT' });
            return new Promise<JevResponse>(resolve => { finish = resolve; });
        },
    });
    const observation = page(1, [
        { handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'profile' }, tagName: 'form', role: 'form', accessibleName: 'Profile', availableActions: [] },
        { parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'profile' }, accessibleName: 'Name', value: 'Nora' },
    ]);
    observation.page.title = 'Workspace A';
    const pending = controller.next(observation); await entered;
    expect(request.questions).toHaveProperty('readback_matches_goal');
    if (failure === 'stale') {
        controller.applyPatch({ baseVersion: 1, values: [], gaps: [], resolvedGapIds: [],
            goals: [{ ...state.material!.goals[0]!, constraints: [{ text: 'Only in Workspace B', source: 'user-answer' }] }],
        });
        finish(result(request, () => 'yes'));
    }
    const decision = await pending;
    expect(decision).toMatchObject(failure === 'stale' ? { kind: 'wait_page' } : { kind: 'fallback', reasonCode: 'PROVIDER_TIMEOUT' });
    expect(state.completed.has('profile')).toBe(false);
});

it('preserves ambiguous field candidates for JEV and does not replace button names with row context', async () => {
    const material = scopedProfileMaterial();
    material.goals[0]!.objectRef = 'Name field within Workspace B';
    material.goals[0]!.constraints = [{ text: 'Only Workspace B; do not save', source: 'user-request' }];
    const state = createJevControllerState();
    state.material = material; state.taskInput = material.request; state.planFactsVersion = state.factsVersion;
    const observation = page(1, [
        { tagName: 'form', role: 'form', accessibleName: 'Editor', availableActions: [] },
        ...['A', 'B'].flatMap((workspace, n) => {
            const parent = { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: `e${1 + n * 3}` };
            return [
                { tagName: 'section', role: 'group', accessibleName: `Workspace ${workspace}`, availableActions: [], parentHandle: { ...parent, elementId: 'e0' } },
                { accessibleName: 'Name', control: { id: `name-${workspace}`, label: 'Name' }, value: '', rowContext: `Workspace ${workspace} Name`, parentHandle: parent },
                { tagName: 'button', role: 'button', accessibleName: 'Save', rowContext: `Workspace ${workspace} Name`, availableActions: ['click'], parentHandle: parent },
            ];
        }),
    ]);
    const evaluate = vi.fn(async (request: JevRequest) => {
        const candidates = (request.state as any).candidates;
        const inputs = Object.entries(candidates).filter(([, c]: any) => c.action === 'input');
        expect(inputs).toHaveLength(2);
        expect(Object.values(candidates).filter((c: any) => c.action === 'click').map((c: any) => c.label)).toEqual(['Save']);
        const selected = inputs.find(([, c]: any) => c.ownerContext === 'Workspace B')![0];
        return result(request, () => selected);
    });
    const controller = new JevFillController({ state, taskInput: material.request, model: {} as any, evaluate });
    const decision = await controller.next(observation);
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'input', value: 'Nora', target: { elementId: 'e5' } } }] });
});

it('includes current sibling state in constrained completion evidence', async () => {
    const requests: JevRequest[] = [];
    for (const status of ['Draft', 'Published']) {
        const material = scopedProfileMaterial();
        material.goals[0]!.constraints = [{ text: 'Keep Status at Draft', source: 'user-request' }];
        const state = createJevControllerState(); state.material = material; state.taskInput = material.request; state.planFactsVersion = state.factsVersion;
        const controller = new JevFillController({ state, taskInput: material.request, model: {} as any, evaluate: async request => {
            requests.push(request);
            return result(request, () => JSON.stringify(request.state).includes('Published') ? 'no' : 'yes');
        } });
        const parentHandle = { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'e0' };
        const decision = await controller.next(page(1, [
            { tagName: 'form', role: 'form', accessibleName: 'Profile', availableActions: [] },
            { accessibleName: 'Name', value: 'Nora', parentHandle },
            { accessibleName: 'Status', value: status, state: { readOnly: true }, parentHandle },
        ]));
        expect(decision.kind === 'complete').toBe(status === 'Draft');
    }
    expect(JSON.stringify(requests[0]!.state)).toContain('Draft');
    expect(JSON.stringify(requests[1]!.state)).toContain('Published');
});

it.each(['A', 'B'] as const)('a single remaining ambiguous field still requires JEV in shape %s', async dispatchShape => {
    const material = scopedProfileMaterial(); material.goals[0]!.constraints = [];
    const state = createJevControllerState(); state.material = material; state.taskInput = material.request; state.planFactsVersion = state.factsVersion;
    const requests: JevRequest[] = [];
    const controller = new JevFillController({ state, taskInput: material.request, model: {} as any, dispatchShape, evaluate: async request => {
        requests.push(request);
        return result(request, key => key === 'candidate_feasible' ? 'none' : key === 'operation_capability' ? 'not_applicable' : 'c0');
    } });
    const observation = page(1, ['A', 'B'].flatMap((group, n) => [
        { tagName: 'section', role: 'group', accessibleName: `Group ${group}`, availableActions: [] },
        { accessibleName: 'Name', value: n === 0 ? 'Nora' : '', parentHandle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: `e${n * 2}` } },
    ]));
    const decision = await controller.next(observation);
    expect(requests).toHaveLength(1);
    expect(Object.values((requests[0]!.state as any).candidates)).toHaveLength(1);
    expect(decision.kind).not.toBe('actions');
    expect(decision.kind).not.toBe('complete');
});

it.each([{ goalIds: ['g-first'] }, { goalIds: [] }])('uses live actions to obtain page evidence and completes after readback (gap goals $goalIds)', async ({ goalIds }) => {
    const p = materialPlanner();
    const material: TaskMaterial = { ...p.material, values: [p.material.values[0]!],
        goals: [{ ...p.material.goals[0]!, completion: 'field_state' }],
        gaps: [{ id: 'page-gap', goalIds, kind: 'page_evidence', detail: 'Observe the requested field result' }],
        coverage: [{ requirement: 'Fill the first amount', goalIds: ['g-first'], gapIds: ['page-gap'] }] };
    const state = createJevControllerState();
    state.material = material; state.taskInput = material.request; state.planFactsVersion = state.factsVersion;
    const controller = new JevFillController({ state, model: p.model, taskInput: material.request,
        evaluate: vi.fn(async request => result(request, () => 'c0')) });
    const action = await controller.next(page(1, [{ accessibleName: '金额', value: '' }]));
    expect(action).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'input', value: '553' } }] });
    expect(state.completed.has('g-first')).toBe(false);
    expect(state.resolvedGaps.has('page-gap')).toBe(false);
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    expect(await controller.next(page(2, [{ accessibleName: '金额', value: '553' }]))).toMatchObject({ kind: 'complete' });
    expect(state.completed.has('g-first')).toBe(true);
    expect(p.invoke).not.toHaveBeenCalled();
});

it.each(['empty', 'refused-A', 'refused-B', 'missing-owner'] as const)('continues an independent ready goal while a page-evidence goal is unavailable (%s)', async scenario => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = { ...p.material,
        values: [p.material.values[0]!, { ...p.material.values[1]!, value: 'Acme' }],
        goals: [ { ...p.material.goals[0]!, completion: 'field_state' },
            { ...p.material.goals[1]!, dependsOn: [], completion: 'field_state',
                fieldIntents: [{ id: 'intent-second', meaning: 'Name', valueRef: 'v-second' }] } ],
        gaps: [{ id: 'page-gap', goalIds: ['g-first'], kind: 'page_evidence', detail: 'Amount field is not visible' }] };
    state.taskInput = state.material.request; state.planFactsVersion = state.factsVersion;
    const journal = new WorkspaceJournal({ workspaceId: 'workspace' });
    journal.startRun({ taskId: 'task', sessionId: 'page-evidence-independent' });
    journal.recordObservation({ documentId: 'd', observationId: 'old', pageRevision: 0, elementCount: 1 });
    if (scenario === 'missing-owner') journal.recordObjectBinding({
        materialVersion: 1, goalId: 'g-first', objectRef: state.material.goals[0]!.objectRef,
        ownerIdentity: 'old-owner', ownerInstanceId: 'old-owner', ownerContext: 'Invoice 1', anchors: ['553'],
    });
    const evaluate = vi.fn(async (request: JevRequest) => {
        const input = Object.entries((request.state as any).candidates).find(([, c]: any) => c.action === 'input' && c.value === 'Acme');
        return result(request, key => key === 'operation_capability' ? (input ? 'input' : 'none')
            : key === 'next_action' ? (input?.[0] ?? 'c0') : (input?.[0] ?? 'none'));
    });
    const controller = new JevFillController({ state, model: p.model, taskInput: state.taskInput,
        dispatchShape: scenario === 'refused-B' ? 'B' : 'A', objectJournal: journal, evaluate });
    const elements = (value: string) => [
        { accessibleName: 'Name', value },
        ...(!scenario.startsWith('refused') ? [] : [{ tagName: 'button', role: 'button', accessibleName: 'Open amount editor', availableActions: ['click'] as const }]),
    ];
    expect(await controller.next(page(1, elements('')))).toMatchObject({
        kind: 'actions', actions: [{ action: { type: 'input', value: 'Acme' } }],
    });
    expect(state.completed.has('g-first')).toBe(false);
    if (scenario.startsWith('refused')) expect(evaluate).toHaveBeenCalled();
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    expect(await controller.next(page(2, elements('Acme')))).toMatchObject({
        kind: 'need_patch', stop: { kind: 'need_observation' },
    });
    expect(state.completed.has('g-second')).toBe(true);
    expect(state.completed.has('g-first')).toBe(false);
});

it.each([false, true])('supports configured thinking across initial repair and patch without accepting a non-tool reply (%s)', async thinking => {
    const p = materialPlanner();
    const state = createJevControllerState();
    const invoke = vi.fn().mockResolvedValueOnce({ tool_calls: [] })
        .mockResolvedValueOnce({ tool_calls: [{ name: 'fill_plan', args: p.material }] })
        .mockResolvedValueOnce({ tool_calls: [{ name: 'fill_plan_patch', args: {
            baseVersion: 1, values: [{ ...p.material.values[0]!, revision: 2, value: '602' }],
            goals: [], gaps: [], resolvedGapIds: [],
        } }] });
    const choices: string[] = [];
    const model = { bindTools: (_tools: unknown, options: { tool_choice: string }) => {
        choices.push(options.tool_choice);
        return { invoke: (...args: unknown[]) => {
            if (thinking && options.tool_choice !== 'auto') throw new Error('400 Thinking mode does not support this tool_choice');
            return invoke(...args);
        } };
    } } as unknown as BaseChatModel;
    const controller = new JevFillController({ state, model, thinking, taskInput: p.material.request,
        evaluate: async request => result(request, () => 'c0') });
    const observation = page(1, [{ accessibleName: '金额', value: '' }]);
    expect(await controller.next(observation)).toMatchObject({ kind: 'actions' });
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(invoke.mock.calls[1]![0][1].content)).validationIssues[0].code).toBe('TOOL_CALL_REQUIRED');
    await controller.patchMaterial(observation, 'USER_ANSWER', 'Change first amount to 602');
    expect(state.material?.values[0]?.value).toBe('602');
    expect(choices).toEqual(thinking ? ['auto', 'auto', 'auto'] : ['fill_plan', 'fill_plan', 'fill_plan_patch']);
});


it('keeps prepared goal values but does not describe an opening click as applying them', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = { ...p.material, values: [p.material.values[0]!], goals: [p.material.goals[0]!] };
    state.taskInput = state.material.request; state.planFactsVersion = state.factsVersion;
    const requests: JevRequest[] = [];
    const controller = new JevFillController({ state, taskInput: state.taskInput, model: p.model,
        evaluate: async request => { requests.push(request); return result(request, () => 'c0'); } });
    await controller.next(page(1, [{ accessibleName: '金额', role: 'combobox', value: '',
        availableActions: ['click', 'input'], state: { expanded: false } }]));
    const wire = JSON.parse(JSON.stringify(requests[0]!.state));
    const candidates = Object.values(wire.candidates) as any[];
    expect(candidates.find(c => c.action === 'click')).not.toHaveProperty('value');
    expect(candidates.find(c => c.action === 'click')).toHaveProperty('valueRef', 'v-first');
    expect(candidates.find(c => c.action === 'input')).toHaveProperty('value', '553');
    expect(candidates.find(c => c.action === 'click').intent).toMatchObject({ meaning: '金额', targetValue: '553', readback: { status: 'unknown' } });
    expect(candidates.find(c => c.action === 'input').intent).toMatchObject({ meaning: '金额', targetValue: '553', readback: { status: 'unknown' } });
    expect(wire.values).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'v-first', value: '553' })]));
});


it('separates candidate applicability from ranking and completion at the provider boundary', async () => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = { ...p.material, values: [], goals: [{ ...p.material.goals[0]!, valueRefs: [], fieldIntents: [],
        outcome: 'Open either available editor', objectRef: 'workspace', constraints: [{ text: 'Use either editor', source: 'user-request' }] }] };
    state.taskInput = state.material.request; state.planFactsVersion = state.factsVersion;
    const requests: JevRequest[] = [];
    const diagnostics: any[] = [];
    const controller = new JevFillController({ state, model: p.model, taskInput: state.taskInput,
        onDiagnostic: event => diagnostics.push(event),
        evaluate: async request => {
            requests.push(request);
            const keys = Object.keys(request.questions);
            expect(keys.every(k => k.startsWith('feasible_')) || keys.length === 1 && keys[0] === 'next_action').toBe(true);
            return keys[0] === 'next_action'
                ? { model: 'controlled', usage: { input_tokens: 1, output_tokens: 1 }, answers: { next_action: choiceAnswer('c1', { c0: .45, c1: .55 }) } }
                : result(request, () => 'yes');
        } });
    const decision = await controller.next(page(1, [
        { tagName: 'button', accessibleName: 'Editor A', availableActions: ['click'] },
        { tagName: 'button', accessibleName: 'Editor B', availableActions: ['click'] },
    ]));
    expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { type: 'click', target: { elementId: 'e1' } } }] });
    expect(requests.map(r => Object.keys(r.questions))).toEqual([['feasible_c0', 'feasible_c1'], ['next_action']]);
    expect(diagnostics.find(event => event.event === 'jev.selection')?.output?.selections[0]).toMatchObject({
        choice: 'c1', chosen: 'c1', probability: .55, threshold: .5, requiredMargin: 0, decisionStage: 'rank_applicable',
    });
});

it.each(['unknown-neighbor', 'all-unknown', 'stale-ranking', 'missing-answer'] as const)('keeps staged applicability and ranking evidence bounded (%s)', async scenario => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = { ...p.material, values: [], goals: [{ ...p.material.goals[0]!, valueRefs: [], fieldIntents: [],
        outcome: 'Open an editor', objectRef: 'workspace' }] };
    state.taskInput = state.material.request; state.planFactsVersion = state.factsVersion;
    const requests: JevRequest[] = [];
    const controller = new JevFillController({ state, model: p.model, taskInput: state.taskInput,
        evaluate: async request => {
            requests.push(request);
            if (request.questions.next_action) {
                expect(scenario).toBe('stale-ranking');
                state.material = { ...state.material!, version: 2 };
                return result(request, () => 'c0');
            }
            const answers = Object.fromEntries(Object.keys(request.questions).map(key => {
                const certain = scenario === 'stale-ranking' || scenario === 'unknown-neighbor' && key === 'feasible_c1';
                return [key, choiceAnswer('yes', certain ? { yes: .96, no: .04 } : { yes: .6, no: .4 })];
            }));
            if (scenario === 'missing-answer') delete answers.feasible_c1;
            return { model: 'controlled', usage: { input_tokens: 1, output_tokens: 1 }, answers };
        } });
    const decision = await controller.next(page(1, [
        { tagName: 'button', accessibleName: 'Editor A', availableActions: ['click'] },
        { tagName: 'button', accessibleName: 'Editor B', availableActions: ['click'] },
    ]));
    if (scenario === 'unknown-neighbor') {
        expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { target: { elementId: 'e1' } } }] });
        expect(requests).toHaveLength(1);
    } else if (scenario === 'stale-ranking') {
        expect(requests).toHaveLength(2);
        expect(decision.kind).toBe('wait_page');
    } else {
        expect(requests).toHaveLength(1);
        expect(decision).toMatchObject({ kind: 'fallback', reasonCode: scenario === 'all-unknown' ? 'LOW_CONFIDENCE' : 'PROVIDER_MALFORMED_RESPONSE' });
    }
    expect(state.completed.size).toBe(0);
});


it.each(['empty', 'refused-A', 'refused-B'] as const)('asks an independent missing fact when a ready goal cannot act (%s)', async scenario => {
    const p = materialPlanner();
    const state = createJevControllerState();
    state.material = { ...p.material, values: [p.material.values[0]!],
        goals: [{ ...p.material.goals[0]!, completion: 'field_state' },
            { ...p.material.goals[1]!, dependsOn: [], valueRefs: [], fieldIntents: [], completion: 'field_state' }],
        gaps: [{ id: 'missing-second', goalIds: ['g-second'], kind: 'user_fact', detail: 'User has not supplied the second value',
            question: { text: 'What is the second value?', options: [] } }] };
    state.taskInput = state.material.request; state.planFactsVersion = state.factsVersion;
    const evaluate = vi.fn(async (request: JevRequest) => result(request, () => 'none'));
    const controller = new JevFillController({ state, taskInput: state.taskInput, model: p.model,
        dispatchShape: scenario === 'refused-B' ? 'B' : 'A', evaluate });
    const observation = page(1, [{ accessibleName: 'Unrelated', value: '' },
        ...(scenario === 'empty' ? [] : [{ tagName: 'button', role: 'button', accessibleName: 'Open amount editor', availableActions: ['click'] }])]);
    expect(await controller.next(observation)).toMatchObject({ kind: 'ask_user', questionId: 'missing-second' });
    expect(state.completed.size).toBe(0);
    expect(state.material.gaps).toHaveLength(1);
    expect(p.invoke).not.toHaveBeenCalled();
    if (scenario !== 'empty') expect(evaluate).toHaveBeenCalled();
    state.resolvedGaps.add('missing-second');
    expect((await controller.next(page(2, observation.elements))).kind).not.toBe('ask_user');
});

it.each(['yes', 'constrained', 'no', 'low', 'stale', 'unchanged'] as const)(
    'reconciles an unknown structural dispatch using a separate result question: %s', async variant => {
        const state = createJevControllerState();
        state.material = validateTaskMaterial({ version: 1, request: 'Create one entry', values: [],
            goals: [{ id: 'entry', outcome: 'One new entry exists', objectRef: 'entry', dependsOn: [], valueRefs: [], hints: [],
                completion: 'object_state', constraints: variant === 'constrained' ? [{ text: 'Only one new entry', source: 'user-request' }] : [] }],
            gaps: [], coverage: [{ requirement: 'Create one entry', goalIds: ['entry'], gapIds: [] }],
        });
        state.taskInput = state.material.request; state.planFactsVersion = 0;
        const requests: JevRequest[] = [];
        const controller = new JevFillController({ state, model: {} as BaseChatModel, taskInput: state.taskInput,
            evaluate: async request => {
                requests.push(request);
                if (!request.questions.readback_matches_goal) return result(request, () => 'c0');
                const probabilities = variant === 'low' ? { yes: .55, no: .45 }
                    : variant === 'no' ? { yes: .05, no: .95 } : { yes: .95, no: .05 };
                return { model: 'fixture', usage: { input_tokens: 0, output_tokens: 0 }, answers: {
                    readback_matches_goal: choiceAnswer(variant === 'no' ? 'no' : 'yes', probabilities),
                } };
            },
        });
        const elements = [{ tagName: 'button', accessibleName: 'Create entry', availableActions: ['click'] }];
        const before = page(1, elements); before.content = 'Entries: 0';
        expect((await controller.next(before)).kind).toBe('actions');
        controller.noteActionResult({ status: 'uncertain', effect: 'not-observed' });
        const after = page(variant === 'stale' ? 1 : 2, elements);
        after.content = variant === 'unchanged' ? before.content : variant === 'no' ? 'Entries: 0; notification updated' : 'Entries: 1';
        const decision = await controller.next(after);
        const completion = requests.find(request => request.questions.readback_matches_goal);
        if (variant === 'stale' || variant === 'unchanged') expect(completion).toBeUndefined();
        else {
            expect(completion).toBeDefined();
            expect(Object.keys(completion!.questions)).toEqual(['readback_matches_goal']);
            expect(completion!.state).toMatchObject({ current: { content: after.content },
                before: { content: 'Entries: 0' } });
            expect(completion!.state).not.toHaveProperty('recentAction');
            expect(completion!.state).not.toHaveProperty('candidates');
        }
        expect(decision.kind === 'complete').toBe(variant === 'yes' || variant === 'constrained');
        expect(state.completed.has('entry')).toBe(variant === 'yes' || variant === 'constrained');
        expect(decision.kind).not.toBe('actions');
        if (variant === 'yes' || variant === 'constrained') expect(state.unresolvedActions.size).toBe(0);
        else expect(state.unresolvedActions.size).toBeGreaterThan(0);
    },
);

it.each(['code-conflict', 'jev-conflict', 'document', 'revision', 'target', 'changed-value'] as const)(
    'returns only current incompatible scalar bindings to PLAN: %s', async variant => {
    const forceJev = variant === 'jev-conflict';
    const state = createJevControllerState();
    state.material = validateTaskMaterial({ version: 1, request: 'Set amount to 12 USD',
        values: [{ id: 'amount', revision: 1, value: '12', source: 'user-request' }, { id: 'unit', revision: 1, value: 'USD', source: 'user-request' }],
        goals: [{ id: 'record', outcome: 'Amount 12 USD', objectRef: 'record', completion: 'field_state', dependsOn: [], valueRefs: ['amount', 'unit'],
            fieldIntents: [{ id: 'amount', meaning: 'Amount', valueRef: 'amount' }, { id: 'unit', meaning: 'Amount unit', valueRef: 'unit' }], hints: [],
            constraints: forceJev ? [{ text: 'Use the requested values', source: 'user-request' }] : [] }],
        gaps: [], coverage: [{ requirement: 'Set amount to 12 USD', goalIds: ['record'], gapIds: [] }],
    });
    state.taskInput = state.material.request; state.planFactsVersion = 0;
    const journal = new WorkspaceJournal({ workspaceId: 'conflict' });
    journal.startRun({ taskId: 'conflict', sessionId: 'conflict' });
    const evaluate = vi.fn(async (request: JevRequest) => result(request, () => 'c0'));
    const controller = new JevFillController({ state, objectJournal: journal, taskInput: state.taskInput, model: {} as BaseChatModel, evaluate });
    const observe = (revision: number, value: string) => {
        const owner = { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'record' };
        journal.recordObservation({ documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementCount: 2 });
        return page(revision, [{ tagName: 'form', role: 'form', accessibleName: 'record', handle: owner, availableActions: [] },
            { accessibleName: 'Amount', value, parentHandle: owner }]);
    };
    const first = await controller.next(observe(1, ''));
    expect(first).toMatchObject({ kind: 'actions', actions: [{ action: { value: '12' } }] });
    controller.noteActionResult({ status: 'succeeded', effect: 'satisfied' });
    const binding = state.intentBindings.get('record:amount')!;
    if (variant === 'document') binding.documentId = 'previous-document';
    if (variant === 'revision') binding.valueRevision = 0;
    if (variant === 'target') binding.targetIdentity = 'previous-target';
    if (variant === 'changed-value') controller.applyPatch({ baseVersion: 1,
        values: [{ id: 'amount', revision: 2, value: '25', source: 'user-answer' }],
        goals: [{ ...state.material!.goals[0]!, valueRefs: ['amount'],
            fieldIntents: [{ id: 'amount', meaning: 'Amount', valueRef: 'amount' }] }], gaps: [], resolvedGapIds: [] });
    const before = evaluate.mock.calls.length;
    const decision = await controller.next(observe(2, '12'));
    if (variant !== 'code-conflict' && variant !== 'jev-conflict') {
        expect(decision).toMatchObject({ kind: 'actions', actions: [{ action: { value: variant === 'changed-value' ? '25' : 'USD' } }] });
        return;
    }
    expect(decision).toMatchObject({ kind: 'need_patch', reasonCode: 'MATERIAL_INTENT_CONFLICT', stop: { kind: 'need_material', goalId: 'record' } });
    expect(state.goalDispatches.get('record')?.expectedValue).toBe('12');
    expect(state.intentBindings.has('record:unit')).toBe(false);
    if (forceJev) expect(evaluate.mock.calls.length).toBeGreaterThan(before);
    else expect(evaluate.mock.calls.length).toBe(before);
    controller.applyPatch({ baseVersion: 1, values: [], goals: [{ ...state.material!.goals[0]!,
        valueRefs: ['amount'], fieldIntents: [{ id: 'amount', meaning: 'Amount', valueRef: 'amount' }], constraints: [] }], gaps: [], resolvedGapIds: [] });
    expect((await controller.next(observe(3, '12'))).kind).toBe('complete');
});
