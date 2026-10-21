import { expect, it } from 'vitest';
import { buildJevContext, jevBudget, jevIdentity } from '../src/server/jev-context.js';
import { pageObservationSchema } from '../src/shared/page-protocol.js';
const handle = (id: string) => ({ documentId: 'd', observationId: 'o', pageRevision: 1, elementId: id });
const page = (elements: object[]) => pageObservationSchema.parse({ page: { ...handle('x'), runtimeId: 'r', url: 'https://example.com', title: '' }, state: 'ready', content: '', validationErrors: [], elements });
const element = (id: string, extra: object = {}) => ({ handle: handle(id), tagName: 'button', availableActions: ['click'], ...extra });
it('does not turn sibling text or current values into persistent field identity', () => {
    const before = page([element('form', { tagName: 'form', accessibleName: '标题 旧公司' }), element('title', { tagName: 'input', parentHandle: handle('form'), control: { id: 'title', label: '标题', value: '' } })]);
    const after = structuredClone(before);
    after.elements[0]!.accessibleName = '标题 新公司';
    after.elements[1]!.control!.value = '差旅报销';
    expect(jevIdentity(after.elements[1]!, after.elements)).toBe(jevIdentity(before.elements[1]!, before.elements));
});

it('separates DOM instances sharing the same positional control and row labels', () => {
    const before = page([element('row', { role: 'row', instanceId: 'dom-row-a' }), element('amount', { tagName: 'input', instanceId: 'dom-input-a', parentHandle: handle('row'), control: { id: 'slot-1', label: '金额' } })]);
    const after = page([element('row', { role: 'row', instanceId: 'dom-row-b' }), element('amount', { tagName: 'input', instanceId: 'dom-input-b', parentHandle: handle('row'), control: { id: 'slot-1', label: '金额' } })]);
    expect(jevIdentity(after.elements[1]!, after.elements)).not.toBe(jevIdentity(before.elements[1]!, before.elements));
});

it('rebinds native controls when their row moves or its declared business name changes', () => {
    const before = page([
        element('form', { tagName: 'form', instanceId: 'form-1' }),
        element('row-a', { role: 'row', accessibleName: '上海行程', instanceId: 'row-1', parentHandle: handle('form') }),
        element('currency', { tagName: 'select', accessibleName: '币种', instanceId: 'select-1', parentHandle: handle('row-a') }),
        element('row-b', { role: 'row', accessibleName: '北京行程', instanceId: 'row-2', parentHandle: handle('form') }),
    ]);
    const reordered = structuredClone(before);
    reordered.elements = [reordered.elements[0]!, reordered.elements[3]!, reordered.elements[1]!, reordered.elements[2]!];
    expect(jevIdentity(reordered.elements[3]!, reordered.elements)).not.toBe(jevIdentity(before.elements[2]!, before.elements));
    const reused = structuredClone(before);
    reused.elements[1]!.accessibleName = '广州行程';
    expect(jevIdentity(reused.elements[2]!, reused.elements)).not.toBe(jevIdentity(before.elements[2]!, before.elements));
});

it('keeps document and ancestor instances isolated even when a child node is retained', () => {
    const before = page([element('form', { tagName: 'form', instanceId: 'form-1' }), element('title', { tagName: 'input', instanceId: 'input-1', parentHandle: handle('form'), control: { id: 'slot-1', label: '标题' } })]);
    for (const change of ['document', 'form'] as const) {
        const after = structuredClone(before);
        if (change === 'document') after.elements[1]!.handle.documentId = 'another-document';
        else after.elements[0]!.instanceId = 'form-2';
        expect(jevIdentity(after.elements[1]!, after.elements)).not.toBe(jevIdentity(before.elements[1]!, before.elements));
    }
});
it('projects a complete form on a 250-element page', () => {
    const result = buildJevContext(page([element('form', { tagName: 'form', availableActions: [] }), element('name', { tagName: 'input', availableActions: ['input'], parentHandle: handle('form') }), ...Array.from({ length: 248 }, (_, i) => element(`nav${i}`))]));
    expect(result).toMatchObject({ ok: true, kind: 'form', originalCount: 250 });
    if (result.ok)
        expect(result.elements.map(e => e.handle.elementId)).toEqual(['name']);
});
it('refuses ambiguous dialogs instead of dropping duplicate fields', () => {
    expect(buildJevContext(page([element('a', { role: 'dialog' }), element('b', { role: 'dialog' })]))).toMatchObject({ ok: false, reasonCode: 'SCOPE_AMBIGUOUS' });
});
it('uses the sole actionable structural scope instead of treating empty forms as ambiguity', () => {
    const result = buildJevContext(page([
        element('empty', { tagName: 'form', role: 'form', availableActions: [] }),
        element('active', { tagName: 'form', role: 'form', availableActions: [] }),
        element('field', { tagName: 'input', availableActions: ['input'], parentHandle: handle('active') }),
    ]));
    expect(result).toMatchObject({ ok: true, kind: 'form', candidateCount: 1 });
    if (result.ok) expect(result.elements.map(item => item.handle.elementId)).toEqual(['field']);
});
it('keeps same-name fields and their separate form owners available for semantic selection', () => {
    const result = buildJevContext(page(['A', 'B'].flatMap(owner => [
        element(`form-${owner}`, { tagName: 'form', accessibleName: `Workspace ${owner}`, availableActions: [] }),
        element(`name-${owner}`, { tagName: 'input', accessibleName: 'Name', availableActions: ['input'], parentHandle: handle(`form-${owner}`), value: '' }),
    ])));
    expect(result).toMatchObject({ ok: true, kind: 'form', candidateCount: 2 });
    if (!result.ok) return;
    expect(result.elements.map(item => item.handle.elementId)).toEqual(['name-A', 'name-B']);
    const owners = new Map(result.nodes.map(node => [node.id, node.label]));
    expect(result.descriptions.map(field => owners.get(field.parent!))).toEqual(['Workspace A', 'Workspace B']);
});
it('prefers the sole actionable dialog even when the host page and dialog both contain forms', () => {
    const result = buildJevContext(page([
        element('host-form', { tagName: 'form', role: 'form', availableActions: [] }),
        element('host-field', { tagName: 'input', availableActions: ['input'], parentHandle: handle('host-form') }),
        element('dialog', { tagName: 'div', role: 'dialog', availableActions: [] }),
        element('dialog-form', { tagName: 'form', role: 'form', availableActions: [], parentHandle: handle('dialog') }),
        element('amount', { tagName: 'input', accessibleName: '金额', availableActions: ['input'], parentHandle: handle('dialog-form') }),
    ]));
    expect(result).toMatchObject({ ok: true, kind: 'dialog', candidateCount: 1 });
    if (result.ok) expect(result.elements.map(item => item.handle.elementId)).toEqual(['amount']);
});
it('accepts a compact 245-candidate page when it remains under the byte budget', () => {
    const result = buildJevContext(page(Array.from({ length: 245 }, (_, i) => element(`action${i}`))));
    expect(result).toMatchObject({ ok: true, candidateCount: 245 });
});
it('never truncates an oversized option set', () => {
    expect(buildJevContext(page([element('control', { state: { expanded: true }, control: { id: 'city', label: 'City' } }), ...Array.from({ length: 513 }, (_, i) => element(`o${i}`, { optionFor: 'city' }))]))).toMatchObject({ ok: false, reasonCode: 'SCOPE_TOO_LARGE' });
});

it('stores long shared ancestry once and preserves exact control values', () => {
    const shared = 'shared ancestor '.repeat(1500);
    const result = buildJevContext(page([
        element('form', { tagName: 'form', availableActions: [], accessibleName: shared }),
        ...Array.from({ length: 20 }, (_, i) => element(`field${i}`, { tagName: 'input', availableActions: ['input'], parentHandle: handle('form'), control: { id: `field${i}`, label: `Field ${i}`, value: '0000123' } })),
    ]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const serialized = JSON.stringify({ elements: result.descriptions, nodes: result.nodes });
    expect(serialized.split(shared)).toHaveLength(2);
    expect(result.descriptions[0]).toMatchObject({ label: 'Field 0', value: '0000123', parent: expect.any(String) });
    expect(result.descriptions[0]!.control).not.toHaveProperty('label');
    expect(result.descriptions[0]!.control).not.toHaveProperty('value');
    expect(result.inputBytes).toBe(Buffer.byteLength(serialized));
});
it('counts action candidates separately from structural context', () => {
    const result = buildJevContext(page([
        ...Array.from({ length: 190 }, (_, i) => element(`group${i}`, { role: 'group', availableActions: [] })),
        element('name', { tagName: 'input', availableActions: ['input'], parentHandle: handle('group189') }),
    ]));
    expect(result).toMatchObject({ ok: true, originalCount: 191, candidateCount: 1 });
});
it('offers native fieldsets as complete large-page scopes without explicit roles', () => {
    const elements = ['a', 'b'].flatMap(prefix => [
        element(`${prefix}-fieldset`, { tagName: 'fieldset', instanceId: `${prefix}-fieldset-instance`, availableActions: [] }),
        ...Array.from({ length: 300 }, (_, i) => element(`${prefix}-field-${i}`, {
            tagName: 'input',
            availableActions: ['input'],
            parentHandle: handle(`${prefix}-fieldset`),
        })),
    ]);
    const result = buildJevContext(page(elements));
    expect(result).toMatchObject({
        ok: false,
        reasonCode: 'SCOPE_TOO_LARGE',
        scopes: [
            { root: { handle: handle('a-fieldset') }, candidateCount: 300 },
            { root: { handle: handle('b-fieldset') }, candidateCount: 300 },
        ],
    });
});
it.each(['bytes', 'candidates'])('reports exact projection %s budget diagnostics without business text', kind => {
    const elements = kind === 'bytes' ? [element('name', { accessibleName: 'PRIVATE'.repeat(30000) })] : Array.from({ length: 513 }, (_, i) => element(`name${i}`));
    const result = buildJevContext(page(elements));
    expect(result).toMatchObject({ ok: false, reasonCode: 'SCOPE_TOO_LARGE', budget: { stage: 'projection', limitKind: kind, actual: expect.any(Number), limit: kind === 'bytes' ? 131072 : 512, fieldBytes: expect.any(Object), maxNodeBytes: expect.any(Number) } });
    if (result.ok) return;
    expect(JSON.stringify(result.budget)).not.toContain('PRIVATE');
    expect(result.budget!.actual).toBeGreaterThan(result.budget!.limit);
});

it('retains native option IDs and labels exactly and rejects oversized lists without truncating', () => {
    const choices = Array.from({ length: 100 }, (_, i) => ({ text: `Option ${i}`, value: `000${i}`, disabled: false }));
    const result = buildJevContext(page([element('select', { tagName: 'select', availableActions: ['select'], choices })]));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.descriptions[0]!.choices).toEqual(choices);
    const large = choices.map(choice => ({ ...choice, text: choice.text + 'long exact label '.repeat(100) }));
    expect(buildJevContext(page([element('select', { tagName: 'select', availableActions: ['select'], choices: large })]))).toMatchObject({ ok: false, reasonCode: 'SCOPE_TOO_LARGE', localCount: 1, budget: { limitKind: 'bytes' } });
});

it('excludes omitted optional properties from field byte diagnostics and counts explicit null', () => {
    const node = { id: 'e0', label: '姓名', parent: undefined, scope: undefined, control: undefined, authorization: undefined, value: null };
    const payload = { elements: [node], temporalContext: undefined, previousPlan: undefined, task: '填表' };
    const budget = jevBudget('request', payload, 1, 1, [node]);
    expect(budget.fieldBytes).toEqual({ elements: Buffer.byteLength(JSON.stringify(payload.elements)), task: Buffer.byteLength(JSON.stringify(payload.task)) });
    expect(budget.nodeFieldBytes).toEqual({ id: Buffer.byteLength(JSON.stringify(node.id)), label: Buffer.byteLength(JSON.stringify(node.label)), value: 4 });
    expect(budget.inputBytes).toBe(Buffer.byteLength(JSON.stringify(payload)));
    expect(budget.maxNodeBytes).toBe(Buffer.byteLength(JSON.stringify(node)));
    expect(Object.values(budget.fieldBytes).reduce((sum, size) => sum + size, 0)).toBeLessThan(budget.inputBytes);
});

it('reports the per-question projection budget and expandable omitted regions', () => {
    const result = buildJevContext(page([
        element('form', { tagName: 'form', availableActions: [] }),
        element('department', { tagName: 'input', role: 'combobox', availableActions: ['click'], parentHandle: handle('form'), control: { id: 'department', label: 'Department', value: '' }, state: { readOnly: true, expanded: false } }),
        ...Array.from({ length: 20 }, (_, i) => element(`background-${i}`, { accessibleName: `Background ${i}`, availableActions: [] })),
    ]));

    expect(result).toMatchObject({
        ok: true,
        projection: {
            questionKind: 'region',
            observationId: 'o',
            included: { elements: expect.any(Number), candidates: expect.any(Number), values: 0 },
            omitted: expect.arrayContaining([expect.objectContaining({ reason: 'irrelevant', expandable: true })]),
            inputBytes: expect.any(Number),
        },
    });
});
