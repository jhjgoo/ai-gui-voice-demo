import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root='.logs/jev-staged-20260929/';
const report=JSON.parse(readFileSync(root+'matrix-contract.json','utf8'));
const entries=readFileSync(report.modelLog,'utf8').trim().split('\n').map(JSON.parse);
const selected=['two-object-create-1-jev-A','async-search-2-jev-A','menu-to-dialog-1-jev-A','two-object-create-2-jev-A'];
const results=[];
for(const suffix of selected){
 const rows=entries.filter(e=>e.sessionId.endsWith(suffix)&&e.purpose?.startsWith('jev_'));
 const id=createHash('sha256').update(`trace:${rows[0].traceId}`).digest('hex');
 const base=(process.env.LANGFUSE_BASE_URL??'https://cloud.langfuse.com').replace(/\/$/,'');
 const url=new URL(base+'/api/public/v2/observations');
 url.searchParams.set('traceId',id);url.searchParams.set('fields','core,basic,io,metadata');url.searchParams.set('limit','100');
 const times=rows.map(r=>new Date(r.startedAt).getTime());url.searchParams.set('fromStartTime',new Date(Math.min(...times)-60000).toISOString());url.searchParams.set('toStartTime',new Date(Math.max(...times)+60000).toISOString());
 const res=await fetch(url,{headers:{Authorization:'Basic '+Buffer.from(`${process.env.LANGFUSE_PUBLIC_KEY}:${process.env.LANGFUSE_SECRET_KEY}`).toString('base64')},signal:AbortSignal.timeout(15000)});
 if(!res.ok){results.push({suffix,id,status:res.status});continue;}
 const trace=await res.json();writeFileSync(root+`langfuse-v2-${suffix}.json`,JSON.stringify(trace,null,2));
 results.push({suffix,id,status:res.status,local:rows.map(r=>({callIndex:r.callIndex,purpose:r.purpose,decisionStage:r.details?.decisionStage})),observations:(trace.data??[]).map(o=>({id:o.id,type:o.type,name:o.name,inputPresent:o.input!=null,outputPresent:o.output!=null,startTime:o.startTime,endTime:o.endTime}))});
}
writeFileSync(root+'langfuse-v2-readback.json',JSON.stringify(results,null,2));
console.log(JSON.stringify(results.map(r=>({suffix:r.suffix,status:r.status,local:r.local?.length,remote:r.observations?.length})),null,2));
