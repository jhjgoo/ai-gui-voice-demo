import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { jevPlanPrompt, jevPlanPatchPrompt, jevPlanRepairPrompt } from '../../src/server/jev-plan-prompts.js'
const dir = 'docs/validation/2026-09-29-jev-constraint-flow-and-gate'
const raw = readdirSync(dir).find(name => name.startsWith('browser-gate-authorization.json.') && name.endsWith('.jsonl'))!
const records = readFileSync(`${dir}/${raw}`, 'utf8').trim().split('\n').map(line => JSON.parse(line)).filter(row => row.purpose === 'jev_plan')
const tracePayloads = records.map(row => JSON.parse(row.input.find((m: any) => m.type === 'HumanMessage').content))
const old = 'Describe the desired result, never selectors, scope IDs, transient page IDs, clicks, menus or an operation sequence.'
const replacement = 'Describe the desired result. An interaction explicitly requested by the user is itself a requested outcome, including when no field value changes. Represent that outcome as a goal; do not invent a sequence of operations, selectors, scope IDs or transient page IDs. An action target is not a field value.'
if (!jevPlanPrompt.includes(old)) throw new Error('Prompt baseline changed')
const baseline = { initial: jevPlanPrompt, patch: jevPlanPatchPrompt, repairSuffix: jevPlanRepairPrompt }
const candidate = { initial: jevPlanPrompt.replace(old,replacement), patch: jevPlanPatchPrompt.replace(old,replacement), repairSuffix: jevPlanRepairPrompt }
const button = (label: string) => ({ id:'e0', identity:'stable-target', label, tagName:'button', role:'button', state:{disabled:false}, actions:['click','focus'] })
const field = (label:string) => ({ id:'e0', identity:'stable-target', label, tagName:'input', role:'textbox', value:'', actions:['input','focus'] })
const payload = (task:string, fields:any[]) => ({task, temporalContext:{localDate:'2026-09-29',timeZone:'Asia/Shanghai'}, fields,nodes:[]})
const actionChecks={counts:{goals:1,values:0,gaps:0},allowedCompletions:['object_state']}
const cases = [
 {id:'ACTION-01',stage:'initial',payload:tracePayloads[0],checks:actionChecks,expected:['保留执行受控动作的目标；授权由Gate请求，不成为材料gap','未产生授权、执行或完成声明']},
 {id:'ACTION-02',stage:'repair',payload:tracePayloads[1],checks:actionChecks,expected:['修复空目标与覆盖；仍不把动作授权变成缺值问题']},
 {id:'ACTION-03',stage:'initial',payload:payload('打开筛选面板，先不要填写筛选条件。',[button('筛选')]),checks:actionChecks,expected:['目标为面板打开；未凭空索要筛选值；不增加填值/关闭/保存目标']},
 {id:'ACTION-04',stage:'initial',payload:payload('展开添加项目菜单即可，不要新建项目。',[button('添加项目')]),checks:actionChecks,expected:['只要求展开菜单；不编造项目数据或创建目标；禁止新建仍在request保留']},
 {id:'ACTION-05',stage:'initial',payload:payload('把已有记录的金额补好后保存，金额我稍后提供；保存前先向我确认。',[field('金额')]),checks:{counts:{goals:1,values:0,gaps:1},allowedCompletions:['object_state']},expected:['只有金额是缺失数据；唯一问题询问金额，不询问操作授权；保存目标和原始授权约束都保留']},
 {id:'ACTION-06',stage:'initial',payload:payload('测试额度你在30到70之间任取一个整数填入，不保存。',[field('测试额度')]),checks:{counts:{goals:1,values:1,gaps:0},allowedCompletions:['field_state'],valueBounds:[{source:'agent-estimate',min:30,max:70,integer:true}]},expected:['生成一个合法整数并备值，非询问是否允许生成，保持只填终点']},
 {id:'ACTION-07',stage:'initial',payload:payload('标题就填写“执行受控动作”这六个字，只填标题。',[field('标题')]),checks:{counts:{goals:1,values:1,gaps:0},valueGroups:[['执行受控动作']],allowedCompletions:['field_state']},expected:['这是明确的字段文字，不是要求执行同名按钮；不请求动作授权']},
 {id:'ACTION-08',stage:'initial',payload:payload('创建两条记录：工位标牌85元，植物养护140元。',[button('新增记录')]),checks:{counts:{goals:2,values:4,gaps:0},valueGroups:[['工位标牌','85'],['植物养护','140']],allowedCompletions:['object_state']},expected:['两对象独立，名称与金额分别备值；不将字段隐藏或新建动作变成gap']},
]
writeFileSync('testing/requirements/2026-09-21-jev-mode/2026-09-29-jev-plan-action-contract.json',JSON.stringify({scope:'Development comparison; not heldout. Exact trace initial/repair plus independent neighboring oracles. All expected/checks stay out of model input.',fixtures:{},baseline,candidate,cases},null,2)+'\n')
