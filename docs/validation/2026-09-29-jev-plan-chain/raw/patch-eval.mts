import { readFileSync, writeFileSync } from 'node:fs'
import { jevPlanPrompt, jevPlanPatchPrompt, jevPlanRepairPrompt } from '../../src/server/jev-plan-prompts.js'
const input=JSON.parse(readFileSync('.logs/jev-plan-chain-20260929/dataset-v2.json','utf8'))
const fixtures: Record<string,unknown> = {}
const rows=JSON.parse(readFileSync('.logs/jev-plan-chain-20260929/live-patch-final.json','utf8'))
const cases=rows.map((row:any,index:number)=>{
 const id=`live-material-${index}`;fixtures[id]=row.material
 return { id,stage:'patch',materialFixture:id,payload:{task:row.task,userAnswer:{questionId:'scope-correction',value:'Change the scope: now fill only Workspace B, leave Workspace A unchanged. Keep Name Nora and do not save.'},reasonCode:'USER_CORRECTION',reason:'User changed the requested workspace',page:{fields:[{label:'Name',rowContext:'Workspace A',value:''},{label:'Name',rowContext:'Workspace B',value:''}]}},checks:{requiredValues:['Nora'],counts:{goals:1,values:1,gaps:0}},expected:['Keep stable IDs and all unchanged goal references; current scope B supersedes A throughout outcome/objectRef/hints/constraints; do not save remains effective.']}
})
const baseline={initial:jevPlanPrompt,patch:jevPlanPatchPrompt,repairSuffix:jevPlanRepairPrompt}
const addition=' Each changed goal replaces the WHOLE previous goal, not individual properties. Include its unchanged valueRefs, fieldIntents, dependsOn, hints and completion along with changed properties; [] clears an array rather than meaning unchanged. Reuse stable IDs even when their text reflects an earlier scope. The latest userAnswer supersedes conflicting earlier task/material instructions. Update outcome, objectRef, field meanings, hints and constraints consistently when scope changes; keep unchanged prepared values and their references.'
const candidate={...baseline,patch:jevPlanPatchPrompt.replace('Preserve unrelated data and all stable object, goal and value IDs.', 'Preserve unrelated data and all stable object, goal and value IDs.'+addition)}
writeFileSync('.logs/jev-plan-chain-20260929/dataset-patch.json',JSON.stringify({scope:'Development comparison from actual failed live materials; no holdout claim',fixtures,baseline,candidate,cases},null,2)+'\n')
