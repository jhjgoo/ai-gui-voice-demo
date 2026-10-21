import { readFileSync, writeFileSync } from 'node:fs'
import { checkPlanOutput } from '../../scripts/evaluate-jev-plan.js'
const dataset=JSON.parse(readFileSync('.logs/jev-plan-chain-20260929/dataset.json','utf8'))
const row=dataset.cases.find((row:any)=>row.id==='FILL-ONLY'); delete row.checks.valueGroups;row.checks.requiredValues=['Cedar','173']
const scored=readFileSync('.logs/jev-plan-chain-20260929/plan-live.jsonl','utf8').trim().split('\n').map(line=>{const r=JSON.parse(line);return {caseId:r.caseId,arm:r.arm,repetition:r.repetition,originalStructuralValid:r.structuralValid,originalSemanticFailures:r.semanticFailures,...checkPlanOutput(dataset.cases.find((row:any)=>row.id===r.caseId),r.output??[],dataset.fixtures)}})
writeFileSync('.logs/jev-plan-chain-20260929/plan-live-rescored.json',JSON.stringify({reason:'FILL-ONLY permits separate field goals; requiredValues checks presence + valueRefs + fieldIntents without forcing one group. Raw attempts unchanged; not new calls or holdout.',results:scored},null,2)+'\n')
console.log(JSON.stringify(scored.filter(r=>r.caseId==='FILL-ONLY').map(({material,...r})=>r)))
