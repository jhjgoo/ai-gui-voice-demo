import { createHash } from 'node:crypto';
import type { PageElement, PageObservation } from '../shared/page-protocol.js';
import { buildPageActionIndex, type PageActionIndex } from './page-action-index.js';
export const jevFingerprint = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);
export const jevSupports = (e: PageElement, action: string) => (e.affordances?.map(a => a.action) ?? e.availableActions ?? []).includes(action as never);
export const jevLabel = (e: PageElement) => e.control?.label ?? e.accessibleName ?? '';
export function jevIdentity(e: PageElement, elements: PageElement[]): string {
    const isRow = (node: PageElement) => node.role === 'row' || node.tagName.toLowerCase() === 'tr';
    // Row position is a rebind guard alongside instance identity, never a business key by itself.
    const rowGuard = (node: PageElement) => isRow(node) ? [
        node.instanceId ? node.accessibleName : undefined,
        node.rowContext,
        elements.filter(item => isRow(item) && item.handle.documentId === node.handle.documentId && item.parentHandle?.elementId === node.parentHandle?.elementId).indexOf(node),
    ] : undefined;
    const ancestors: unknown[] = [];
    const seen = new Set<string>();
    let parent = e.parentHandle;
    while (parent && !seen.has(parent.elementId)) {
        seen.add(parent.elementId);
        const p = elements.find(x => x.handle.elementId === parent!.elementId);
        if (!p)
            break;
        ancestors.push([p.handle.documentId, p.instanceId, p.control?.id, p.control?.groupId, p.role, p.tagName, p.relation, rowGuard(p)]);
        parent = p.parentHandle;
    }
    // control.id also guards positional/owner changes; it is not a DOM instance ID.
    // Legacy SDKs omit instanceId and cannot prove that a same-slot remount is the same node.
    return JSON.stringify([e.handle.documentId, e.instanceId, e.control?.id, jevLabel(e), e.control?.groupId, ancestors, e.role, e.tagName, e.optionFor, e.relation, rowGuard(e)]);
}
export const JEV_MAX_CANDIDATES = 512;
export const JEV_MAX_BYTES = 128 * 1024;
export type JevQuestionKind = 'dispatch' | 'binding' | 'completion' | 'gate' | 'region';
export type JevProjectionSummary = {
    questionKind: JevQuestionKind;
    observationId: string;
    included: { elements: number; candidates: number; values: number };
    omitted: Array<{ region: string; reason: 'irrelevant' | 'budget'; expandable: boolean }>;
    inputBytes: number;
};
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value) ?? 'null');
export type JevBudget = {
    stage: 'projection' | 'plan' | 'request';
    limitKind: 'candidates' | 'bytes';
    actual: number;
    limit: number;
    originalCount: number;
    localCount: number;
    inputBytes: number;
    /** Serialized value bytes only; excludes property names and surrounding object punctuation. */
    fieldBytes: Record<string, number>;
    /** Sum of serialized value bytes per node property, excluding omitted optional properties. */
    nodeFieldBytes: Record<string, number>;
    maxNodeBytes: number;
    maxNodeId?: string;
};
/** Only byte counts and internal projection IDs are suitable for default telemetry. */
export function jevBudget(stage: JevBudget['stage'], payload: Record<string, unknown>, originalCount: number, localCount: number, nodes: Record<string, unknown>[] = [], limitKind: JevBudget['limitKind'] = 'bytes'): JevBudget {
    const fieldBytes = Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined).map(([key, value]) => [key, bytes(value)]));
    const nodeFieldBytes: Record<string, number> = {};
    let maxNodeBytes = 0;
    let maxNodeId: string | undefined;
    for (const node of nodes) {
        for (const [key, value] of Object.entries(node))
            if (value !== undefined)
                nodeFieldBytes[key] = (nodeFieldBytes[key] ?? 0) + bytes(value);
        const size = bytes(node);
        if (size > maxNodeBytes) {
            maxNodeBytes = size;
            maxNodeId = typeof node.id === 'string' ? node.id : undefined;
        }
    }
    const inputBytes = bytes(payload);
    return { stage, limitKind, actual: limitKind === 'bytes' ? inputBytes : localCount, limit: limitKind === 'bytes' ? JEV_MAX_BYTES : JEV_MAX_CANDIDATES, originalCount, localCount, inputBytes, fieldBytes, nodeFieldBytes, maxNodeBytes, maxNodeId };
}
const jevActions = new Set(['input', 'select', 'click']);
/** Values are exact. Shared ancestors occur once, and all identity checks remain on the full observation. */
export function projectJevElements(elements: PageElement[], all: PageElement[], prefix = 'e') {
    const refs = new Map(elements.map((e, i) => [e.handle.elementId, `${prefix}${i}`]));
    const context: PageElement[] = [];
    const byId = new Map(all.map(e => [e.handle.elementId, e]));
    for (const element of elements) {
        const seen = new Set<string>();
        let parent = element.parentHandle;
        while (parent && !seen.has(parent.elementId)) {
            seen.add(parent.elementId);
            const ancestor = byId.get(parent.elementId);
            if (!ancestor) break;
            if (!refs.has(parent.elementId)) {
                refs.set(parent.elementId, `n${context.length}`);
                context.push(ancestor);
            }
            parent = ancestor.parentHandle;
        }
    }
    const describe = (e: PageElement, candidate: boolean): Record<string, unknown> => {
        const { label: _label, value: _value, ...control } = e.control ?? {};
        return {
            id: refs.get(e.handle.elementId), identity: jevFingerprint(jevIdentity(e, all)),
            label: jevLabel(e), tagName: e.tagName, inputType: e.inputType, role: e.role,
            rowContext: e.rowContext,
            parent: e.parentHandle ? refs.get(e.parentHandle.elementId) : undefined,
            scope: e.control?.groupId, relation: e.relation, control: e.control ? control : undefined,
            ...(candidate ? { optionFor: e.optionFor, value: e.control?.value ?? e.value, state: e.state, choices: e.choices, authorization: e.requiresUserAuthorization, actions: e.affordances?.map(a => a.action) ?? e.availableActions } : {}),
        };
    };
    return { elements: elements.map(e => describe(e, true)), nodes: context.map(e => describe(e, false)) };
}
export type JevScope = { root: PageElement; candidateCount: number };
export type JevContext = {
    ok: true;
    kind: 'control' | 'dialog' | 'form' | 'navigation';
    scopeIdentity: string;
    fingerprint: string;
    originalCount: number;
    candidateCount: number;
    elements: PageElement[];
    descriptions: Record<string, unknown>[];
    nodes: Record<string, unknown>[];
    inputBytes: number;
    budget: JevBudget;
    projection: JevProjectionSummary;
} | {
    ok: false;
    reasonCode: 'SCOPE_AMBIGUOUS' | 'SCOPE_TOO_LARGE' | 'NO_CANDIDATE';
    originalCount: number;
    localCount: number;
    budget?: JevBudget;
    scopes?: JevScope[];
};
/** A partition must cover every action exactly once. An arbitrary prefix is never a scope. */
function partitionScopes(local: PageElement[], all: PageElement[], index: PageActionIndex): JevScope[] | undefined {
    const candidates = index.targets.filter(target => local.includes(target.element) && target.actions.some(action => jevActions.has(action))).map(target => target.element);
    const structural = index.scopes.map(scope => scope.element).filter(element => local.includes(element));
    // Ignore a common enclosing container; select its outermost disjoint children.
    const roots = structural.filter(root => !candidates.every(e => index.contains(e, root)))
        .filter(root => !structural.some(other => other !== root && !candidates.every(e => index.contains(e, other)) && index.contains(root, other)));
    if (roots.length < 2 || roots.length > JEV_MAX_CANDIDATES || candidates.some(e => roots.filter(root => index.contains(e, root)).length !== 1)) return;
    if (new Set(roots.map(root => jevIdentity(root, all))).size !== roots.length) return;
    const scopes = roots.map(root => ({ root, candidateCount: candidates.filter(e => index.contains(e, root)).length }));
    return scopes.every(scope => scope.candidateCount > 0) ? scopes : undefined;
}
/** Scope membership is structural and complete; limits never turn a prefix into a candidate set. */
export function buildJevContext(observation: PageObservation, _executionState?: unknown, selectedRoot?: PageElement): JevContext {
    const all = observation.elements;
    const index = buildPageActionIndex(observation);
    const candidates = index.targets.filter(target => target.actions.some(action => jevActions.has(action))).map(target => target.element);
    let local: PageElement[];
    let kind: 'control' | 'dialog' | 'form' | 'navigation';
    let scope: unknown;
    const fail = (reasonCode: 'SCOPE_AMBIGUOUS' | 'SCOPE_TOO_LARGE' | 'NO_CANDIDATE', localCount = all.length): JevContext => ({ ok: false, reasonCode, originalCount: all.length, localCount });
    const descendants = (root: PageElement) => all.filter(e => index.contains(e, root));
    const opened = all.filter(e => e.state?.expanded && all.some(o => o.optionFor === (e.control?.id ?? e.handle.elementId)));
    const dialogs = all.filter(e => e.role === 'dialog' || e.role === 'alertdialog');
    const forms = all.filter(e => e.tagName.toLowerCase() === 'form' || e.role === 'form');
    const actionableDialogs = dialogs.filter(root => candidates.some(candidate => index.contains(candidate, root)));
    const actionableForms = forms.filter(root => candidates.some(candidate => index.contains(candidate, root)));
    if (selectedRoot) {
        if (!all.includes(selectedRoot)) return fail('SCOPE_AMBIGUOUS');
        local = descendants(selectedRoot);
        kind = local.some(e => jevSupports(e, 'input') || jevSupports(e, 'select')) ? 'form' : 'navigation';
        scope = jevIdentity(selectedRoot, all);
    }
    else if (opened.length) {
        if (opened.length !== 1) return fail('SCOPE_AMBIGUOUS');
        const root = opened[0]!;
        local = all.filter(e => e === root || e.optionFor === (root.control?.id ?? root.handle.elementId));
        kind = 'control';
        scope = jevIdentity(root, all);
    }
    else if (actionableDialogs.length) {
        if (actionableDialogs.length !== 1) return fail('SCOPE_AMBIGUOUS');
        local = descendants(actionableDialogs[0]!);
        kind = 'dialog';
        scope = jevIdentity(actionableDialogs[0]!, all);
    }
    else if (actionableForms.length === 1) {
        local = descendants(actionableForms[0]!);
        kind = 'form';
        scope = jevIdentity(actionableForms[0]!, all);
    }
    else {
        const fields = all.filter(e => jevSupports(e, 'input') || jevSupports(e, 'select'));
        kind = fields.length ? 'form' : 'navigation';
        local = all;
        scope = [observation.page.documentId, observation.page.url, kind];
    }
    const elements = candidates.filter(element => local.includes(element));
    if (!elements.length) return fail('NO_CANDIDATE', 0);
    const projection = projectJevElements(elements, all);
    const limitKind = elements.length > JEV_MAX_CANDIDATES ? 'candidates' : 'bytes';
    const budget = jevBudget('projection', projection, all.length, elements.length, [...projection.elements, ...projection.nodes], limitKind);
    if (budget.actual > budget.limit)
        return { ok: false, reasonCode: 'SCOPE_TOO_LARGE', originalCount: all.length, localCount: elements.length, budget, scopes: kind === 'control' || selectedRoot ? undefined : partitionScopes(local, all, index) };
    // A modal commonly contains its own <form> while the blocked host page keeps
    // another form mounted behind it. Once a unique higher-priority dialog was
    // selected, those nested/background forms no longer make the action scope
    // ambiguous.
    if (!selectedRoot && kind !== 'dialog' && kind !== 'control' && actionableForms.length > 1)
        return fail('SCOPE_AMBIGUOUS', elements.length);
    const includedElements = new Set([...projection.elements, ...projection.nodes].map(node => node.id)).size;
    const values = new Set(projection.elements.flatMap(node => node.value === undefined || node.value === '' ? [] : [JSON.stringify(node.value)])).size;
    const summary: JevProjectionSummary = {
        questionKind: 'region',
        observationId: observation.page.observationId,
        included: { elements: includedElements, candidates: elements.length, values },
        omitted: all.length > includedElements
            ? [{ region: 'page.elements', reason: 'irrelevant', expandable: true }]
            : [],
        inputBytes: budget.inputBytes,
    };
    return { ok: true, kind, elements, descriptions: projection.elements, nodes: projection.nodes, originalCount: all.length, candidateCount: elements.length, inputBytes: budget.inputBytes, budget, projection: summary, scopeIdentity: jevFingerprint(scope), fingerprint: jevFingerprint(projection) };
}
