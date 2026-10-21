import { readFileSync,writeFileSync } from 'node:fs';
import { jevPlanPrompt,jevPlanPatchPrompt,jevPlanRepairPrompt } from '../../src/server/jev-plan-prompts.js';
const root='.logs/jev-gap-effect-20260929/';
const data=JSON.parse(readFileSync('testing/requirements/2026-09-21-jev-mode/2026-09-28-jev-plan-eval.json','utf8'));
const common=readFileSync(root+'concise-common.txt','utf8').trim();
const candidate=(text:string)=>common+text.slice(text.indexOf('\n\nReturn '));
data.baseline={initial:jevPlanPrompt,patch:jevPlanPatchPrompt,repairSuffix:jevPlanRepairPrompt};
data.candidate={initial:candidate(jevPlanPrompt),patch:candidate(jevPlanPatchPrompt),repairSuffix:jevPlanRepairPrompt};
writeFileSync(root+'concise-full-dataset.json',JSON.stringify(data,null,2));
