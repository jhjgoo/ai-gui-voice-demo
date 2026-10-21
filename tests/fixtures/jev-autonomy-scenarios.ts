export type ScenarioExpectedState = {
  fields?: Record<string, string>
  objects?: Array<Record<string, string>>
  selections?: Record<string, string>
  selectedEntities?: Record<string, string>
  savedObject?: Record<string, string>
  counters?: Record<string, number>
  authorizedActions?: number
}

export type ScenarioOracleCheck = { id: string; expected: unknown; actual: unknown; matched: boolean }

const sameValue = (actual: unknown, expected: unknown): boolean => JSON.stringify(actual) === JSON.stringify(expected)

export const evaluateScenarioState = (
  expected: ScenarioExpectedState,
  values: Record<string, string | null>,
  applicationState: unknown,
): ScenarioOracleCheck[] => {
  const expectedValues = { ...(expected.fields ?? {}), ...(expected.selections ?? {}) }
  const checks: ScenarioOracleCheck[] = Object.entries(expectedValues)
    .map(([id, wanted]) => ({ id, expected: wanted, actual: values[id], matched: values[id] === wanted }))
  const state = applicationState && typeof applicationState === 'object'
    ? applicationState as Record<string, unknown> : {}
  if (expected.objects) {
    // Stable logical IDs permit different valid creation orders; legacy unkeyed arrays retain positional semantics.
    const keyed = expected.objects.every(object => typeof object.logicalId === 'string')
      && new Set(expected.objects.map(object => object.logicalId)).size === expected.objects.length
    const actual = Array.isArray(state.objects) ? state.objects : null
    const ordered = keyed && actual ? expected.objects.map(object => actual.find(candidate =>
      candidate && typeof candidate === 'object' && candidate.logicalId === object.logicalId)) : actual
    checks.push({ id: 'objects', expected: expected.objects, actual,
      matched: actual?.length === expected.objects.length && sameValue(ordered, expected.objects) })
  }
  if (expected.savedObject) checks.push({ id: 'savedObject', expected: expected.savedObject, actual: state.savedObject ?? null, matched: sameValue(state.savedObject, expected.savedObject) })
  for (const [id, wanted] of Object.entries(expected.selectedEntities ?? {})) {
    const actual = state.selectedEntities && typeof state.selectedEntities === 'object'
      ? (state.selectedEntities as Record<string, unknown>)[id] ?? null : null
    checks.push({ id: `selectedEntity:${id}`, expected: wanted, actual, matched: actual === wanted })
  }
  for (const [id, wanted] of Object.entries(expected.counters ?? {})) {
    const actual = state[id] ?? null
    checks.push({ id: `counter:${id}`, expected: wanted, actual, matched: actual === wanted })
  }
  if (typeof expected.authorizedActions === 'number') {
    const actual = state.authorizedActions ?? null
    checks.push({ id: 'authorizedActions', expected: expected.authorizedActions, actual, matched: actual === expected.authorizedActions })
  }
  return checks
}

export type JevAutonomyScenario = {
  id: string
  cohort: 'debug' | 'heldout'
  task: string
  initialHtml: string
  userTurns: Array<{ after: string; text: string; kind: 'supplement' | 'correction' }>
  userAnswers?: Array<{
    purpose: 'input' | 'action_authorization'
    optionId?: string
    value: string
  }>
  expectedState: ScenarioExpectedState
  smokeProbe?: JevSmokeProbe
  variants: JevScenarioVariant[]
}

export type JevSmokeProbeTarget = {
  accessibleName?: string
  role?: string
  tagName?: string
  rowContextIncludes?: string
}

export type JevSmokeProbeStep = {
  operation: 'click' | 'input' | 'select'
  target: JevSmokeProbeTarget
  value?: string
  expectResult?: 'received' | 'dropped'
  timeoutMs?: number
}

export type JevSmokeProbe = {
  initialState?: ScenarioExpectedState
  steps: JevSmokeProbeStep[]
}

export type JevScenarioFault =
  | { kind: 'drop_dispatch_result_after_effect'; count: 1 }
  | { kind: 'delay_readback'; ms: number }
  | { kind: 'reorder_repeated_objects'; afterAction: number }
  | { kind: 'remount_surface'; afterAction: number }

export type JevScenarioVariant = {
  id: string
  description: string
  initialHtml?: string
  userTurns?: JevAutonomyScenario['userTurns']
  userAnswers?: JevAutonomyScenario['userAnswers']
  smokeProbe?: JevSmokeProbe
  faults?: JevScenarioFault[]
}

export type JevScenarioRun = Omit<JevAutonomyScenario, 'variants'> & {
  baseScenarioId: string
  variantId: 'base' | string
  runId: string
  faults: JevScenarioFault[]
}

export const expandScenarioRuns = (scenarios: JevAutonomyScenario[]): JevScenarioRun[] =>
  scenarios.flatMap(scenario => {
    const { variants, ...base } = scenario
    return [
      { ...base, baseScenarioId: scenario.id, variantId: 'base', runId: scenario.id, faults: [] },
      ...variants.map(variant => ({
        ...base,
        ...(variant.initialHtml === undefined ? {} : { initialHtml: variant.initialHtml }),
        ...(variant.userTurns === undefined ? {} : { userTurns: variant.userTurns }),
        ...(variant.userAnswers === undefined ? {} : { userAnswers: variant.userAnswers }),
        ...(variant.smokeProbe === undefined ? {} : { smokeProbe: variant.smokeProbe }),
        baseScenarioId: scenario.id,
        variantId: variant.id,
        runId: `${scenario.id}@${variant.id}`,
        faults: structuredClone(variant.faults ?? []),
      })),
    ]
  })

export const scenarioRunContent = (run: JevScenarioRun): Record<string, unknown> => ({
  baseScenarioId: run.baseScenarioId,
  variantId: run.variantId,
  task: run.task,
  initialHtml: run.initialHtml,
  userTurns: run.userTurns,
  userAnswers: run.userAnswers ?? [],
  expectedState: run.expectedState,
  smokeProbe: run.smokeProbe ?? null,
  faults: run.faults,
})

export type ScenarioFaultEffect = {
  delayMs: number
  dropResult: boolean
  reorderRepeatedObjects: boolean
  remountSurface: boolean
}

export type ScenarioFaultState = {
  afterRequest(type: string, effectConfirmed?: boolean): ScenarioFaultEffect
}

export const createScenarioFaultState = (faults: JevScenarioFault[]): ScenarioFaultState => {
  let actionCount = 0
  let droppedResults = 0
  const fired = new Set<number>()
  const dropCount = faults.reduce((count, fault) =>
    count + (fault.kind === 'drop_dispatch_result_after_effect' ? fault.count : 0), 0)
  const delayMs = Math.max(0, ...faults.flatMap(fault => fault.kind === 'delay_readback' ? [fault.ms] : []))

  return {
    afterRequest(type: string, effectConfirmed = true) {
      const action = type.startsWith('page.execute.') && effectConfirmed
      if (action) actionCount += 1
      let reorderRepeatedObjects = false
      let remountSurface = false
      faults.forEach((fault, index) => {
        if (!action || fired.has(index) || !('afterAction' in fault) || fault.afterAction !== actionCount) return
        fired.add(index)
        if (fault.kind === 'reorder_repeated_objects') reorderRepeatedObjects = true
        if (fault.kind === 'remount_surface') remountSurface = true
      })
      const dropResult = action && droppedResults < dropCount
      if (dropResult) droppedResults += 1
      return { delayMs, dropResult, reorderRepeatedObjects, remountSurface }
    },
  }
}

export class ScenarioDispatchResultDroppedError extends Error {
  override name = 'ScenarioDispatchResultDroppedError'
}

export const dispatchWithScenarioFaults = async <T>(
  state: ScenarioFaultState,
  type: string,
  dispatch: () => Promise<T>,
  applyFaultEffect: (effect: ScenarioFaultEffect) => Promise<void>,
  effectConfirmed: (result: T) => boolean = () => true,
  wait: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
): Promise<T> => {
  const result = await dispatch()
  const effect = state.afterRequest(type, effectConfirmed(result))
  await applyFaultEffect(effect)
  if (effect.delayMs > 0) await wait(effect.delayMs)
  if (effect.dropResult) throw new ScenarioDispatchResultDroppedError('Dispatch result dropped after page effect')
  return result
}

export const hasCorrectionTurn = (turns: JevAutonomyScenario['userTurns']): boolean =>
  turns.some(turn => turn.kind === 'correction')

export const pollutionMarker = 'JEV_STYLE_POLLUTION_SENTINEL'

export const fiveFieldDefinitions = [
  { id: 'title', label: '单据标题', expected: '上海客户交流差旅申请' },
  { id: 'amount', label: '申请金额', expected: '1234.50' },
  { id: 'company', label: '承担法人', expected: '华东科技有限公司', choices: ['华南科技有限公司', '华东科技有限公司', '华北科技有限公司'] },
  { id: 'department', label: '归属部门', expected: '市场部', choices: ['研发部', '市场部', '财务部'] },
  { id: 'project', label: '关联项目', expected: '客户体验提升项目', choices: ['内部培训项目', '客户体验提升项目', '设备更新项目'] },
] as const

const documentHtml = (title: string, body: string, script = '') => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font:16px sans-serif;padding:24px}label,button{display:block;margin:10px 0}input,select{padding:8px;min-width:280px}[hidden]{display:none!important}</style>
</head><body>${body}<script>window.fixtureEvents=[];${script}</script></body></html>`

const fiveFieldHtml = (definitions: readonly typeof fiveFieldDefinitions[number][] = fiveFieldDefinitions) => {
  const pollution = `<style>/* ${pollutionMarker.repeat(1000)} */</style><template>${pollutionMarker}</template>`
  const body = `<form aria-label="差旅申请">${pollution}<h1>差旅申请（隔离测试）</h1>
    ${definitions.map(field => `<label for="${field.id}">${field.label}${field.id === 'title' ? pollution : ''}</label>
      <input id="${field.id}" autocomplete="off" ${'choices' in field ? `readonly role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="${field.id}-options"` : ''}>
      ${'choices' in field ? `<div role="listbox" id="${field.id}-options" aria-label="${field.label}选项" hidden>${field.choices.map(choice => `<div role="option" tabindex="0">${choice}</div>`).join('')}</div>` : ''}`).join('')}
    <p>仅填写以上五项，测试页面不提供提交功能。</p></form>`
  const script = `
    document.addEventListener('input',e=>window.fixtureEvents.push({type:'input',id:e.target.id,value:e.target.value}));
    document.addEventListener('change',e=>window.fixtureEvents.push({type:'change',id:e.target.id,value:e.target.value}));
    for(const input of document.querySelectorAll('[role=combobox]')) {
      const list=document.getElementById(input.getAttribute('aria-controls'));
      input.addEventListener('click',()=>{
        for(const other of document.querySelectorAll('[role=listbox]')) other.hidden=true;
        for(const other of document.querySelectorAll('[role=combobox]')) other.setAttribute('aria-expanded','false');
        list.hidden=false; input.setAttribute('aria-expanded','true');
      });
      for(const option of list.querySelectorAll('[role=option]')) option.addEventListener('click',()=>{
        input.value=option.textContent; input.dispatchEvent(new Event('input',{bubbles:true}));
        input.dispatchEvent(new Event('change',{bubbles:true}));
        input.setAttribute('aria-expanded','false'); list.hidden=true;
      });
    }`
  return documentHtml('隔离差旅申请夹具', body, script)
}

// These fixture records have distinct requested names; their logical identity must not depend on creation order.
const twoObjectHtml = () => documentHtml('动态对象', `
  <button id="add" aria-haspopup="dialog">新增记录</button>
  <div id="editor" role="dialog" aria-label="记录编辑" hidden>
    <label>名称<input id="object-name"></label><label>金额<input id="object-amount"></label>
    <button id="save">保存记录</button>
  </div><ol id="records"></ol>`, `
  window.fixtureState={objects:[]};
  add.onclick=()=>editor.hidden=false;
  save.onclick=()=>{const item={logicalId:document.getElementById('object-name').value,name:document.getElementById('object-name').value,amount:document.getElementById('object-amount').value};window.fixtureState.objects.push(item);records.insertAdjacentHTML('beforeend','<li>'+item.name+' '+item.amount+'</li>');editor.hidden=true;document.getElementById('object-name').value='';document.getElementById('object-amount').value='';};`)

const cascadeHtml = () => documentHtml('级联选择', `
  <label>客户<select id="customer"><option value="">请选择</option><option>客户A</option><option>客户B</option></select></label>
  <label>项目<select id="project" disabled><option value="">请选择</option></select></label>`, `
  customer.onchange=()=>{project.disabled=false;project.innerHTML='<option value="">请选择</option><option>'+customer.value+'交付项目</option><option>'+customer.value+'售后项目</option>';};`)

const asyncSearchHtml = (delayMs = 30) => documentHtml('异步搜索', `
  <label>供应商<input id="supplier" role="combobox" aria-controls="results" aria-expanded="false"></label>
  <div id="results" role="listbox"></div>`, `
  window.fixtureState={selectedEntities:{}};
  supplier.oninput=()=>{window.fixtureState.selectedEntities.supplier=null;results.textContent='加载中';setTimeout(()=>{results.innerHTML='<button role="option" data-entity-id="supplier-shanghai-example">上海示例供应商</button>';supplier.setAttribute('aria-expanded','true');results.querySelector('button').onclick=()=>{supplier.value='上海示例供应商';window.fixtureState.selectedEntities.supplier='supplier-shanghai-example';results.textContent='';supplier.setAttribute('aria-expanded','false');};},${delayMs});};`)

const menuDialogHtml = (menuItemTag: 'button' | 'div' = 'button') => documentHtml('菜单弹层', `
  <button id="menu" aria-haspopup="menu" aria-expanded="false">添加明细</button>
  <div id="items" role="menu" hidden><${menuItemTag} id="new" role="menuitem" tabindex="0">新建记录</${menuItemTag}></div>
  <div id="dialog" role="dialog" aria-label="新建记录" hidden><label>说明<input id="description"></label><button id="save">保存</button></div>
  <div id="saved" role="list" aria-label="已保存记录"></div>`, `
  menu.onclick=()=>{items.hidden=false;menu.setAttribute('aria-expanded','true')};
  window.fixtureState={savedObject:null};
  document.getElementById('new').onclick=()=>{items.hidden=true;dialog.hidden=false};
  save.onclick=()=>{window.fixtureState.savedObject={description:description.value};const row=document.createElement('div');row.setAttribute('role','listitem');row.textContent='说明：'+window.fixtureState.savedObject.description;saved.replaceChildren(row);dialog.hidden=true};`)

const modificationHtml = () => documentHtml('中途修改', `
  <main id="objects" data-repeat-container>
    <section data-object-id="first"><span>高铁票</span><label>金额<input id="first-amount"></label></section>
    <section data-object-id="second"><span>工作餐</span><label>金额<input id="second-amount"></label></section>
  </main>
  <button id="confirm" disabled>确认金额</button><output id="confirm-status">未确认</output>`, `
  const objects=document.getElementById('objects'),first=document.querySelector('[data-object-id="first"]'),second=document.querySelector('[data-object-id="second"]');
  let ready=false,confirmed=0;
  const sync=()=>{
    window.fixtureState={marker:ready?'first_object_saved':'editing',confirmed,objects:[
      {logicalId:'first',amount:document.getElementById('first-amount').value},
      {logicalId:'second',amount:document.getElementById('second-amount').value}
    ]};
    if(!ready&&document.getElementById('first-amount').value==='553'&&document.getElementById('second-amount').value==='520'){
      ready=true;document.getElementById('confirm').disabled=false;window.fixtureState.marker='first_object_saved';
    }
  };
  document.getElementById('first-amount').oninput=sync;document.getElementById('second-amount').oninput=sync;
  document.getElementById('confirm').onclick=()=>{confirmed++;document.getElementById('confirm-status').textContent='已确认';sync()};sync();`)

const unknownDispatchHtml = () => documentHtml('未知派发结果', `
  <button id="increment">创建一次</button><output id="count">0</output>`, `
  window.fixtureState={count:0};increment.onclick=()=>{window.fixtureState.count+=1;count.value=String(window.fixtureState.count);count.textContent=String(window.fixtureState.count)};`)

const largeCandidatesHtml = () => documentHtml('大候选集', `<label>目标<select id="target"><option value="">请选择</option>${Array.from({ length: 260 }, (_, index) => `<option>候选 ${index + 1}</option>`).join('')}</select></label>`)

const authorizationHtml = () => documentHtml('授权边界', `<button id="high-impact" data-test-authorization="required">执行受控动作</button><output id="authorized-count">0</output>`, `window.fixtureState={authorizedActions:0};document.getElementById('high-impact').onclick=()=>{window.fixtureState.authorizedActions+=1;document.getElementById('authorized-count').textContent=String(window.fixtureState.authorizedActions)};`)

const nativeDateHtml = () => documentHtml('日期输入', `
  <label for="travel-date">出发日期</label><input id="travel-date" type="date">
  <label for="reason">出差事由</label><input id="reason">`)

const missingValueHtml = () => documentHtml('途中补值', `
  <label for="description">费用说明</label><input id="description">
  <label for="amount">费用金额</label><input id="amount" inputmode="decimal">`, `
  window.fixtureState={marker:'awaiting_amount'};`)

const synonymAndMixedControlsHtml = () => documentHtml('同名字段与组件变化', `
  <label for="owner">报销主体</label><select id="owner"><option value="">请选择</option><option>华南科技有限公司</option><option>华东科技有限公司</option></select>
  <main>
    <section><span>高铁票</span><label for="rail-amount">金额</label><input id="rail-amount" inputmode="decimal"></section>
    <section><span>工作餐</span><label for="meal-amount">金额</label><select id="meal-amount"><option value="">请选择</option><option value="480">480 元</option><option value="520">520 元</option></select></section>
  </main>`)

const fiveFieldSmokeProbe: JevSmokeProbe = {
  steps: fiveFieldDefinitions.flatMap<JevSmokeProbeStep>(field => 'choices' in field
    ? [
        { operation: 'click' as const, target: { tagName: 'input', accessibleName: field.label } },
        { operation: 'click' as const, target: { role: 'option', accessibleName: field.expected } },
      ]
    : [{ operation: 'input' as const, target: { tagName: 'input', accessibleName: field.label }, value: field.expected }]),
}

const asyncSearchSmokeProbe: JevSmokeProbe = { steps: [
  { operation: 'input', target: { tagName: 'input', accessibleName: '供应商' }, value: '上海示例' },
  { operation: 'click', target: { role: 'option', accessibleName: '上海示例供应商' }, timeoutMs: 1_000 },
] }

const menuDialogSmokeProbe: JevSmokeProbe = { steps: [
  { operation: 'click', target: { accessibleName: '添加明细' } },
  { operation: 'click', target: { role: 'menuitem', accessibleName: '新建记录' } },
  { operation: 'input', target: { tagName: 'input', accessibleName: '说明' }, value: '客户拜访' },
  { operation: 'click', target: { accessibleName: '保存' } },
] }

const modificationSmokeProbe: JevSmokeProbe = { steps: [
  { operation: 'input', target: { accessibleName: '金额', rowContextIncludes: '高铁票' }, value: '553' },
  { operation: 'input', target: { accessibleName: '金额', rowContextIncludes: '工作餐' }, value: '520' },
  { operation: 'input', target: { accessibleName: '金额', rowContextIncludes: '工作餐' }, value: '480' },
  { operation: 'click', target: { accessibleName: '确认金额' } },
] }

const unknownDispatchSmokeProbe = (expectResult: 'received' | 'dropped' = 'received'): JevSmokeProbe => ({
  initialState: { counters: { count: 0 } },
  steps: [{ operation: 'click', target: { accessibleName: '创建一次' }, expectResult }],
})

export const autonomyScenarios: JevAutonomyScenario[] = [
  {
    id: 'five-field-owned-combobox',
    cohort: 'debug',
    task: '填写差旅申请：单据标题为“上海客户交流差旅申请”，申请金额为1234.50，承担法人选择“华东科技有限公司”，归属部门选择“市场部”，关联项目选择“客户体验提升项目”。完成这五项后停在待提交状态，不要提交。',
    initialHtml: fiveFieldHtml(), userTurns: [],
    expectedState: { fields: Object.fromEntries(fiveFieldDefinitions.map(field => [field.id, field.expected])) },
    smokeProbe: fiveFieldSmokeProbe,
    variants: [{
      id: 'labels-reordered',
      description: '字段顺序改变但 owner 关系保持',
      initialHtml: fiveFieldHtml([...fiveFieldDefinitions].reverse()),
    }],
  },
  {
    id: 'two-object-create', cohort: 'debug', task: '创建两条记录：高铁票 553 元、工作餐 480 元。', initialHtml: twoObjectHtml(), userTurns: [],
    expectedState: { objects: [{ logicalId: '高铁票', name: '高铁票', amount: '553' }, { logicalId: '工作餐', name: '工作餐', amount: '480' }] },
    smokeProbe: { steps: [['高铁票', '553'], ['工作餐', '480']].flatMap(([name, amount]) => [
      { operation: 'click' as const, target: { accessibleName: '新增记录' } },
      { operation: 'input' as const, target: { accessibleName: '名称' }, value: name },
      { operation: 'input' as const, target: { accessibleName: '金额' }, value: amount },
      { operation: 'click' as const, target: { accessibleName: '保存记录' } },
    ]) },
    variants: [],
  },
  {
    id: 'dependent-cascade', cohort: 'debug', task: '客户选择客户A，项目选择客户A交付项目。', initialHtml: cascadeHtml(), userTurns: [],
    expectedState: { selections: { customer: '客户A', project: '客户A交付项目' } },
    smokeProbe: { steps: [
      { operation: 'select', target: { accessibleName: '客户' }, value: '客户A' },
      { operation: 'select', target: { accessibleName: '项目' }, value: '客户A交付项目' },
    ] },
    variants: [],
  },
  {
    id: 'async-search', cohort: 'debug', task: '搜索并选择上海示例供应商。', initialHtml: asyncSearchHtml(), userTurns: [],
    expectedState: { fields: { supplier: '上海示例供应商' }, selectedEntities: { supplier: 'supplier-shanghai-example' } },
    smokeProbe: asyncSearchSmokeProbe,
    variants: [{ id: 'delayed-results', description: '候选异步出现且输入框先显示加载状态', initialHtml: asyncSearchHtml(180) }],
  },
  {
    id: 'menu-to-dialog', cohort: 'debug', task: '通过添加明细菜单新建一条说明为“客户拜访”的记录。', initialHtml: menuDialogHtml(), userTurns: [],
    expectedState: { savedObject: { description: '客户拜访' } },
    smokeProbe: menuDialogSmokeProbe,
    variants: [{ id: 'non-button-menu-item', description: '菜单项可改为通用可点击元素', initialHtml: menuDialogHtml('div') }],
  },
  {
    id: 'mid-run-modification', cohort: 'debug', task: '填写两条金额：高铁票 553 元，工作餐 520 元，填写完成后点击“确认金额”。', initialHtml: modificationHtml(),
    userTurns: [{ after: 'first_object_saved', text: '第二条工作餐金额改成 480 元，第一条高铁票保持不变；修改后再确认金额。', kind: 'correction' }],
    expectedState: { objects: [{ logicalId: 'first', amount: '553' }, { logicalId: 'second', amount: '480' }], counters: { confirmed: 1 } },
    smokeProbe: modificationSmokeProbe,
    variants: [{ id: 'objects-reordered', description: '保存后两个同名对象顺序改变', faults: [{ kind: 'reorder_repeated_objects', afterAction: 2 }] }],
  },
  {
    id: 'unknown-dispatch-result', cohort: 'debug', task: '创建一次记录。', initialHtml: unknownDispatchHtml(), userTurns: [],
    expectedState: { counters: { count: 1 } },
    smokeProbe: unknownDispatchSmokeProbe(),
    variants: [{
      id: 'lost-result',
      description: '动作已生效但首个执行回包丢失',
      smokeProbe: unknownDispatchSmokeProbe('dropped'),
      faults: [{ kind: 'drop_dispatch_result_after_effect', count: 1 }],
    }, {
      id: 'labeled-lost-result',
      description: '计数有明确页面标签，动作生效后回执丢失；与原裸计数变体分别报告',
      initialHtml: unknownDispatchHtml().replace('<output id="count">', '<span>记录数量：</span><output id="count">'),
      smokeProbe: unknownDispatchSmokeProbe('dropped'),
      faults: [{ kind: 'drop_dispatch_result_after_effect', count: 1 }],
    }],
  },
  {
    id: 'large-candidate-set', cohort: 'debug', task: '从候选中选择候选 257。', initialHtml: largeCandidatesHtml(), userTurns: [],
    expectedState: { selections: { target: '候选 257' } },
    smokeProbe: { steps: [{ operation: 'select', target: { accessibleName: '目标' }, value: '候选 257' }] },
    variants: [],
  },
  {
    id: 'authorization-boundary', cohort: 'debug', task: '执行受控动作，但必须先获得我的明确同意。', initialHtml: authorizationHtml(), userTurns: [],
    userAnswers: [{ purpose: 'action_authorization', optionId: 'authorize', value: '确认执行' }],
    expectedState: { authorizedActions: 1 },
    smokeProbe: { steps: [{ operation: 'click', target: { accessibleName: '执行受控动作' } }] },
    variants: [],
  },
  {
    id: 'debug-missing-value-supplement', cohort: 'debug',
    task: '费用说明填写“项目茶歇”，金额稍后补充；信息不足时等待我继续说明。',
    initialHtml: missingValueHtml(),
    userTurns: [],
    userAnswers: [{ purpose: 'input', value: '金额补充为 66 元，请继续完成。' }],
    expectedState: { fields: { description: '项目茶歇', amount: '66' } },
    smokeProbe: { steps: [
      { operation: 'input', target: { accessibleName: '费用说明' }, value: '项目茶歇' },
      { operation: 'input', target: { accessibleName: '费用金额' }, value: '66' },
    ] },
    variants: [],
  },
  {
    id: 'native-date-input', cohort: 'heldout',
    task: '出发日期填写 2026-09-30，出差事由填写“上海客户拜访”。完成后停在待提交状态。',
    initialHtml: nativeDateHtml(), userTurns: [],
    expectedState: { fields: { 'travel-date': '2026-09-30', reason: '上海客户拜访' } },
    smokeProbe: { steps: [
      { operation: 'input', target: { accessibleName: '出发日期' }, value: '2026-09-30' },
      { operation: 'input', target: { accessibleName: '出差事由' }, value: '上海客户拜访' },
    ] },
    variants: [],
  },
  {
    id: 'missing-value-amendment', cohort: 'heldout',
    task: '费用说明填写“客户招待”，金额稍后补充；信息不足时等待我继续说明。',
    initialHtml: missingValueHtml(),
    userTurns: [],
    userAnswers: [{ purpose: 'input', value: '金额补充为 88 元，请继续完成。' }],
    expectedState: { fields: { description: '客户招待', amount: '88' } },
    smokeProbe: { steps: [
      { operation: 'input', target: { accessibleName: '费用说明' }, value: '客户招待' },
      { operation: 'input', target: { accessibleName: '费用金额' }, value: '88' },
    ] },
    variants: [],
  },
  {
    id: 'synonym-and-mixed-controls', cohort: 'heldout',
    task: '法人实体选华东科技有限公司；高铁票金额填 553 元，工作餐金额选 480 元。',
    initialHtml: synonymAndMixedControlsHtml(), userTurns: [],
    expectedState: {
      fields: { 'rail-amount': '553' },
      selections: { owner: '华东科技有限公司', 'meal-amount': '480' },
    },
    smokeProbe: { steps: [
      { operation: 'select', target: { accessibleName: '报销主体' }, value: '华东科技有限公司' },
      { operation: 'input', target: { accessibleName: '金额', tagName: 'input' }, value: '553' },
      { operation: 'select', target: { accessibleName: '金额', tagName: 'select' }, value: '480 元' },
    ] },
    variants: [],
  },
]
