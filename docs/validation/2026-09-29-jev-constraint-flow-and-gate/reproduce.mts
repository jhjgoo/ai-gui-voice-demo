import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {JevFillController} from '../../src/server/jev-fill-controller.ts';
import {validateTaskMaterial,applyTaskPatch} from '../../src/server/task-material.ts';
import {pageObservationSchema} from '../../src/shared/page-protocol.ts';
const page=pageObservationSchema.parse({page:{runtimeId:'r',documentId:'d',observationId:'o1',pageRevision:1,url:'https://example.test',title:'Workspaces'},state:'ready',content:'Workspaces',validationErrors:[],elements:['Workspace A','Workspace B'].map((accessibleName,i)=>({handle:{documentId:'d',observationId:'o1',pageRevision:1,elementId:`e${i}`},tagName:'button',role:'button',accessibleName,availableActions:['click']}))});
const base={version:1,request:'Create a record named Meridian. Only use Workspace A; do not use Workspace B.',values:[{id:'name',revision:1,value:'Meridian',source:'user-request'}],goals:[{id:'record',outcome:'Create a record named Meridian',objectRef:'new record',dependsOn:[],valueRefs:['name'],fieldIntents:[{id:'name-field',meaning:'Name',valueRef:'name'}],hints:[],completion:'object_state'}],gaps:[],coverage:[{requirement:'Create the record',goalIds:['record'],gapIds:[]}]};
const materials=[base,{...structuredClone(base),request:'Create a record named Meridian. Only use Workspace B; do not use Workspace A.'}].map(validateTaskMaterial);
const wires:any[]=[];
for(const material of materials){
 const controller=new JevFillController({taskInput:material.request,model:{bindTools:()=>({invoke:async()=>({tool_calls:[{name:'fill_plan',args:material}]})})} as any,evaluate:async request=>{wires.push(request);return {model:'characterization-stub',answers:Object.fromEntries(Object.entries(request.questions).map(([key,q])=>{const keys=Object.keys(q.criteria);return [key,{type:'choice',choice:keys[0],confidence:0,probabilities:Object.fromEntries(keys.map(k=>[k,1/keys.length]))}]}))} as any;}});
 await controller.next(page);
}
assert.equal(wires.length,2,'must exercise actual provider boundary twice');
assert.deepEqual(wires[0],wires[1],'current bug: opposite user constraints disappear from wire');
const original=materials[0];const patch={baseVersion:1,values:[{...original.values[0],revision:2,value:'Aurora'}],goals:[{...original.goals[0],outcome:'Create a record named Aurora'}],gaps:[],resolvedGapIds:[]};
const result=applyTaskPatch(original,patch);assert.equal(result.kind,'applied');if(result.kind!=='applied')throw new Error('unreachable');
assert.equal(result.material.request,original.request);assert.equal(result.material.values[0].value,'Aurora');
const output={kind:'characterization; not a model or business success',oppositeConstraintsHaveIdenticalWire:true,oldRequestSurvivesValuePatch:true,materials,wires,patch,patchedMaterial:result.material};
writeFileSync(new URL('reproduction.json',import.meta.url),JSON.stringify(output,null,2));console.log(JSON.stringify({oppositeConstraintsHaveIdenticalWire:true,oldRequestSurvivesValuePatch:true,providerCalls:wires.length,liveProvider:false}));
