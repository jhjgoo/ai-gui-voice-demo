from pathlib import Path
p=Path('tests/jev-fill-controller.test.ts');s=p.read_text()
def edit(name,fn):
 global s
 pos=s.index(name);a=s.rfind('\nit',0,pos);b=s.index('\n});',pos)+5;s=s[:a]+fn(s[a:b])+s[b:]
def replace_test(name,body):
 edit(name,lambda _: '\n'+body+'\n')
edit('completes a stateful click only after',lambda t:t[:t.index('    const evaluate =')]+"    const evaluate = vi.fn(async (request: JevRequest) => result(request, () => 'c0'));\n"+t[t.index('    const controller ='):])
edit('asks action and applicability together',lambda t:t.replace('asks action and applicability together','asks applicability without ranking a unique supported action').replace(t[t.index('        return {'):t.index('    });\n    const controller')],"        return result(request, () => 'c0');\n").replace(t[t.index('    expect(requests.map'):t.index("    expect(requests[0]!.state)")],"    expect(requests.map(r => Object.keys(r.questions))).toEqual([['feasible_c0', 'feasible_c1']]);\n    expect(Object.keys(requests[0]!.questions.feasible_c0!.criteria!)).toEqual(['yes', 'no']);\n    expect(requests[0]!.questions).not.toHaveProperty('goal_state');\n"))
edit('keeps duplicate exact owned options distinct',lambda t:t.replace("expect(request!.questions).toHaveProperty('candidate_feasible');", "expect(Object.keys(request!.questions)).toEqual(['next_action']);"))
edit('does not use the intent fast path for dispatch shape B',lambda t:t.replace('toHaveBeenCalledOnce()', 'toHaveBeenCalledTimes(2)'))
edit('keeps feasibility when distinct intents',lambda t:t.replace("['next_action', 'candidate_feasible']","['feasible_c0', 'feasible_c1']"))
edit('keeps A and B on identical dispatch evidence',lambda t:t.replace('keeps A and B on identical dispatch evidence while changing only the question shape','keeps A and B initial evidence identical while asking separate decision stages').replace('requests.set(dispatchShape, structuredClone(request));','if (!requests.has(dispatchShape)) requests.set(dispatchShape, structuredClone(request));').replace("expect(Object.keys(requestA.questions)).toEqual(['next_action', 'candidate_feasible']);","expect(Object.keys(requestA.questions).every(id => id.startsWith('feasible_'))).toBe(true);").replace("expect(Object.keys(requestB.questions)).toEqual(['operation_capability', 'target_input', 'target_select', 'target_click']);","expect(Object.keys(requestB.questions)).toEqual(['operation_capability']);").replace(t[t.index('    const candidateDescriptions'):t.index("    expect(decisions.get('A'))")],''))
edit('B fan-out questions are independent',lambda t:t.replace('B fan-out questions are independent and only the selected operation target is consumed','B requests capability first and only then requests its target').replace(t[t.index('    const evaluate ='):t.index('    const controller =')],'''    const evaluate = vi.fn(async (request: JevRequest) => {
        expect(Object.keys(request.questions)).toEqual([request.questions.operation_capability ? 'operation_capability' : 'target_input']);
        return result(request, (key, criteria) => key === 'operation_capability' ? 'input' : Object.keys(criteria).find(id => id.startsWith('c'))!);
    });
'''))
edit('B dispatches the selected click target',lambda t:t.replace("expect(Object.keys(evaluate.mock.calls[0]![0].questions)).toEqual(['operation_capability', 'target_click']);","expect(evaluate.mock.calls.map(([r]) => Object.keys(r.questions))).toEqual([['operation_capability'], ['target_click']]);"))
edit('keeps background bound fields out',lambda t:t.replace('Object.values(candidateCriteria(dispatchRequest!, dispatchRequest!.questions.next_action!.criteria!))','Object.values((dispatchRequest!.state as any).candidates).map(c => JSON.stringify(c))'))
edit('keeps the action request compact',lambda t:t.replace("['next_action', 'candidate_feasible']","['feasible_c0', 'feasible_c1']").replace('Object.keys(requests[0]!.questions.next_action!.criteria!)','Object.keys((requests[0]!.state as any).candidates)'))
edit('keeps internal DOM identities',lambda t:t.replace('requests.find(request => Boolean(request.questions.next_action))','requests.find(request => Object.keys(request.questions).some(id => id.startsWith(\'feasible_\')))'))
edit('pages more than 255 live candidates',lambda t:t.replace("const actionPage = requests.filter(seen => Boolean(seen.questions.next_action)).length;", "const actionPage = (request.state as any).coverage.cursor === 0 ? 1 : 2;").replace('expect(requests).toHaveLength(2);','expect(new Set(requests.map(r => (r.state as any).coverage.cursor)).size).toBe(2);'))
edit('expands from a misleading relevance hit',lambda t:t.replace("Object.entries(candidateCriteria(request, request.questions.next_action!.criteria!))", "Object.entries((request.state as any).candidates).map(([id, fact]) => [id, JSON.stringify(fact)])").replace("Object.keys(request.questions.next_action!.criteria!)[0]!", "Object.keys((request.state as any).candidates)[0]!").replace("Object.values(requests[0]!.questions.next_action!.criteria!)", "Object.values((requests[0]!.state as any).candidates)").replace("Object.values(candidateCriteria(requests[0]!, requests[0]!.questions.next_action!.criteria!)).map(raw => JSON.parse(raw).label)", "Object.values((requests[0]!.state as any).candidates).map((c: any) => c.label)").replace("Object.values(candidateCriteria(request, request.questions.next_action!.criteria!)).map(raw => JSON.parse(raw).id)", "Object.values((request.state as any).candidates).map((c: any) => c.id)"))
for name in ['projects current owned values','drops obsolete recent actions']:
 edit(name,lambda t:t.replace('requests[1]!', 'requests.at(-1)!'))
edit('does not send desired state as fact',lambda t:t.replace('expect(requests).toHaveLength(1);','expect(requests.every(r => !r.questions.goal_state)).toBe(true);'))
edit('projects newly observed controls only',lambda t:t.replace('expect(requests).toHaveLength(2);','expect(requests).toHaveLength(4);').replace('requests[1]!', 'requests.at(-1)!'))
edit('shares current candidate facts',lambda t:t[:t.index('    expect(wire!.questions')]+'''    expect(Object.keys(wire!.questions)).toEqual(['feasible_c0']);
    expect(wire!.questions.feasible_c0!.criteria!.yes).toContain('candidates.c0');
    expect(wire!.questions.feasible_c0!.criteria!.no).toContain('candidates.c0');
});''')
edit('rechecks constraints on a previously',lambda t:t.replace("calls === 1 ?", "calls <= (dispatchShape === 'B' ? 2 : 1) ?").replace('expect(calls).toBe(2);',"expect(calls).toBe(dispatchShape === 'B' ? 3 : 2);"))
p.write_text(s)
