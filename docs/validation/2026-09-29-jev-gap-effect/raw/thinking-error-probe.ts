import {ChatOpenAI} from '@langchain/openai';
import {HumanMessage,SystemMessage} from '@langchain/core/messages';
import {planTool} from '../../src/server/jev-fill-controller.js';
import {jevPlanPrompt} from '../../src/server/jev-plan-prompts.js';
import {readFileSync,writeFileSync} from 'node:fs';
const data=JSON.parse(readFileSync('.logs/jev-gap-effect-20260929/thinking-dataset.json','utf8'));
try {await new ChatOpenAI({model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'enabled'}},maxRetries:0}).bindTools([planTool],{tool_choice:planTool.name}).invoke([new SystemMessage(jevPlanPrompt),new HumanMessage(JSON.stringify(data.cases[0].payload))],{signal:AbortSignal.timeout(90000)});console.log('passed');}
catch(error:any){let message=String(error.message);for(const [k,v] of Object.entries(process.env))if(v&&v.length>6&&/KEY|TOKEN|SECRET/.test(k))message=message.replaceAll(v,'[redacted]');const evidence={name:error.name,status:error.status,code:error.code,message};writeFileSync('.logs/jev-gap-effect-20260929/thinking-error.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));}
