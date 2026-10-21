import {readFileSync,writeFileSync} from 'node:fs';
import {jevPlanPrompt,jevPlanPatchPrompt,jevPlanRepairPrompt} from '../../src/server/jev-plan-prompts.js';
const root='.logs/jev-gap-effect-20260929/';
const data=JSON.parse(readFileSync(root+'concise-dataset.json','utf8'));
const prompts={initial:jevPlanPrompt,patch:jevPlanPatchPrompt,repairSuffix:jevPlanRepairPrompt};
writeFileSync(root+'thinking-dataset.json',JSON.stringify({cases:data.cases,fixtures:data.fixtures,baseline:prompts,candidate:prompts},null,2));
