import {expect,it,vi} from 'vitest'
import {pageObservationSchema} from '../src/shared/page-protocol.js'
import {acceptLocalTaskBatch} from '../src/server/jev-local-plan.js'
import {decideLocalTool} from '../src/server/jev-local-dispatch.js'
import {JevProviderError,type JevRequest,type JevResponse} from '../src/server/jev-client.js'
import * as primitives from '../src/server/jev-local-primitives.js'

function setup(){
 const observation=pageObservationSchema.parse({page:{runtimeId:'r',documentId:'d',observationId:'o',pageRevision:1,url:'https://example.test',title:'Large page'},state:'ready',content:'Current',validationErrors:[],elements:[{handle:{documentId:'d',observationId:'o',pageRevision:1,elementId:'last'},tagName:'input',availableActions:['input'],accessibleName:'Reference',value:'done'}]})
 const snapshot={observation,factsVersion:1,batchVersion:1};const batch=acceptLocalTaskBatch({tasks:[{target:'last',intent:'Set reference',value:'done',constraints:['Keep external field unchanged']}]},snapshot,snapshot,1)
 return {snapshot,batch,taskId:batch.tasks[0]!.id,current:()=>snapshot,dispatched:true,recentResult:{tool:'execute_action' as const,outcome:{status:'succeeded'}},resultPolicy:{model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'unit-only'}}
}
const tooLarge=()=>new JevProviderError('PROVIDER_INPUT_TOO_LARGE')
const answer=(request:JevRequest,values:Record<string,number>={}):JevResponse=>({model:'jev-1.13.0',answers:Object.fromEntries(Object.entries(request.questions).map(([id,q])=>[id,q.type==='choice'?{type:'choice',choice:Object.keys(q.criteria??{})[0]!,confidence:1,probabilities:Object.fromEntries(Object.keys(q.criteria??{}).map(k=>[k,k===Object.keys(q.criteria??{})[0]?1:0]))}:{type:'noul',noul:values[id]??(id==='arguments'?(Object.hasOwn(q.criteria??{},'true')?.99:.01):id.endsWith('unsatisfied')?0:1)}])),usage:{input_tokens:1,output_tokens:1}})
function decode(compact:any){
 if(typeof compact==='string')compact=JSON.parse(compact)
 const expand=(value:any):any=>Array.isArray(value)?value.map(expand):value&&typeof value==='object'?Object.keys(value).length===1&&Object.hasOwn(value,'$text')?compact.dictionary[value.$text]:Object.keys(value).length===1&&Object.hasOwn(value,'$literalObject')?Object.fromEntries(value.$literalObject.map(([key,item]:any)=>[key,expand(item)])):Object.fromEntries(Object.entries(value).map(([key,item])=>[key,expand(item)])):value
 const state=expand(compact.data);delete state.representation
 const restore=(tables:any)=>tables.tables.flatMap((table:any)=>table.rows.map((row:any[])=>({position:row[0],index:row[1],node:{...table.sharedNodeProperties,...Object.fromEntries(table.columns.slice(2).map((name:string,i:number)=>[name,row[i+2]]))}}))).sort((a:any,b:any)=>a.position-b.position).map(({position,...entry}:any)=>entry)
 for(const key of ['unpairedBefore','unpairedCurrent'])state[key]=restore(state[key])
 if(state.pairedObservations){const pairs=state.pairedObservations;const common=restore(pairs.shared),before=restore(pairs.before),current=restore(pairs.current);state.observationsByInstance=pairs.pairIndices.map(([beforeIndex,currentIndex]:number[],i:number)=>({beforeIndex,currentIndex,before:{...common[i].node,...before[i].node},current:{...common[i].node,...current[i].node}}));delete state.pairedObservations}
 return state
}
it('reconstructs all evidence including literal reference-shaped objects and empty versus absent values',()=>{
 const text='Repeated literal details '.repeat(20)
 const state=primitives.projectLocalResultEvidence({task:{intent:'Check the last field',constraints:['Preserve another tree']},page:{nodes:[{id:'tail',name:text,value:''},{id:'portal',name:text,owners:['tail'],value:null},{id:'missing',name:text},{id:'literal',value:{$text:'s0'}},{id:'nested',value:{$literalObject:[['x',{$text:'s0'}]]}}]},before:{nodes:[{id:'prior',name:text,value:'old'}],retainedInstances:[]}})
 const compact=(primitives as any).compactLocalResultEvidence(state)
 expect(decode(compact)).toEqual(JSON.parse(JSON.stringify(state)))
 expect(JSON.stringify(compact)).toContain('Repeated literal details')
})
it('retries only explicit capacity failures with every unchanged proposition and fresh full evidence',async()=>{
 const options=setup();const requests:JevRequest[]=[];const metadata:any[]=[]
 const evaluate=vi.fn(async(request:JevRequest,_signal?:AbortSignal,meta?:any)=>{requests.push(request);metadata.push(meta);if(requests.length===1)throw tooLarge();expect(Object.keys(request.questions)).toHaveLength(1);expect(decode(request.state)).toEqual(JSON.parse(JSON.stringify(requests[0]!.state)));return answer(request)})
 expect(await decideLocalTool({...options,evaluate})).toMatchObject({kind:'verification',result:{status:'satisfied'}})
 expect(requests.slice(1).flatMap(r=>Object.keys(r.questions))).toEqual(Object.keys(requests[0]!.questions))
 requests.slice(1).forEach(r=>expect(Object.values(r.questions)[0]).toEqual(requests[0]!.questions[Object.keys(r.questions)[0]!]))
 expect(metadata.slice(1).map(m=>m.propositionId)).toEqual(Object.keys(requests[0]!.questions))
 expect(metadata.every(m=>m.decisionStage==='result_check')).toBe(true)
})
it.each(['PROVIDER_TIMEOUT','PROVIDER_UNAVAILABLE','PROVIDER_CONFIGURATION'] as const)('does not retry %s as capacity',async code=>{
 const evaluate=vi.fn(async()=>{throw new JevProviderError(code)})
 await expect(decideLocalTool({...setup(),evaluate})).rejects.toMatchObject({reasonCode:code});expect(evaluate).toHaveBeenCalledTimes(1)
})
it.each(['stale','cancel','missing','model','capacity'] as const)('never consumes partial propositions after %s',async kind=>{
 const options=setup();const controller=new AbortController();let calls=0
 const evaluate=vi.fn(async(request:JevRequest)=>{calls++;if(calls===1)throw tooLarge();if(calls===3){if(kind==='stale')options.snapshot.factsVersion++;if(kind==='cancel')controller.abort();if(kind==='missing')return {...answer(request),answers:{}};if(kind==='model')return {...answer(request),model:'changed'};if(kind==='capacity')throw tooLarge()}return answer(request)})
 const promise=decideLocalTool({...options,evaluate,signal:controller.signal})
 if(kind==='stale')expect(await promise).toEqual({kind:'blocked',reason:'STALE_DECISION'});else await expect(promise).rejects.toThrow()
 expect(calls).toBe(3)
})
it('does not issue a fallback after the failed original response becomes stale',async()=>{
 const options=setup();const evaluate=vi.fn(async()=>{options.snapshot.factsVersion++;throw tooLarge()})
 expect(await decideLocalTool({...options,evaluate})).toEqual({kind:'blocked',reason:'STALE_DECISION'});expect(evaluate).toHaveBeenCalledTimes(1)
})
it.each([['unknown',{satisfied:.5,unsatisfied:.5},'RESULT_UNKNOWN'],['violated',{constraint_0_satisfied:0,constraint_0_unsatisfied:1},'CONSTRAINT_VIOLATED']] as const)('hands %s results back to PLAN without completing',async(_label,values,reason)=>{
 let calls=0;const evaluate=async(request:JevRequest)=>{if(++calls===1)throw tooLarge();return answer(request,values)}
 expect(await decideLocalTool({...setup(),evaluate})).toMatchObject({kind:'tool',tool:'return_plan',reason})
})
it('keeps successful small requests at one real call',async()=>{
 const evaluate=vi.fn(async(request:JevRequest)=>answer(request));expect(await decideLocalTool({...setup(),evaluate})).toMatchObject({kind:'verification'});expect(evaluate).toHaveBeenCalledTimes(1)
})

it('table-encodes retained instances as JSON text without conflating shared, changed, absent or empty readbacks',()=>{
 const state=primitives.projectLocalResultEvidence({task:{intent:'Set the last field',constraints:['Keep another tree intact']},page:{nodes:[{id:'n0',role:'input',name:'Repeated field',value:''},{id:'n1',role:'input',name:'Repeated field'},{id:'n2',role:'button',name:'Open',value:{$text:'s0'}},{id:'new-portal',owners:['n2']}]},before:{nodes:[{id:'p0',role:'input',name:'Repeated field',value:null},{id:'p1',role:'input',name:'Repeated field',value:''},{id:'p2',role:'button',name:'Open',value:{$text:'s0'}}],retainedInstances:[{before:'p1',current:'n1'},{before:'p0',current:'n0'},{before:'p2',current:'n2'}]}})
 const compact=primitives.compactLocalResultEvidence(state)
 expect(typeof compact).toBe('string')
 expect(decode(compact)).toEqual(JSON.parse(JSON.stringify(state)))
 const encoded=JSON.parse(compact as unknown as string)
 expect(encoded.data.pairedObservations.pairIndices).toEqual([[1,1],[0,0],[2,2]])
 expect(encoded.data.observationsByInstance).toBeUndefined()
})

it.each(['bocha-jev-v1','decision-model-preview','unvalidated-model'])('preserves capacity failure without unvalidated fallback for %s',async model=>{
 const options=setup();options.resultPolicy.model=model
 const error=tooLarge();const evaluate=vi.fn(async()=>{throw error})
 await expect(decideLocalTool({...options,evaluate})).rejects.toBe(error)
 expect(evaluate).toHaveBeenCalledTimes(1)
})
