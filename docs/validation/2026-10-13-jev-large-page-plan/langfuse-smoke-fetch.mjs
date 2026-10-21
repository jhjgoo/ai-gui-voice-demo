import { readFileSync, writeFileSync, openSync, closeSync, existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
const dir='docs/validation/2026-10-13-jev-large-page-plan'
const rows=readFileSync(`${dir}/smoke-daily-final.jsonl`,'utf8').trim().split('\n').map(JSON.parse)
const env={...process.env,LANGFUSE_HOST:process.env.LANGFUSE_BASE_URL}
const results=await Promise.all(rows.map(row=>new Promise(resolve=>{
 const file=`${dir}/langfuse-smoke-${row.kind}.json`
 if(existsSync(file))throw new Error('Preserve existing evidence')
 const out=openSync(file,'w'),err=openSync(`${file}.stderr`,'w')
 const args=['langfuse-cli','api','observations','list','--session-id',row.sessionId,'--fields','core,basic,io,metadata,model,usage','--limit','1000','--all','--max-items','1000','--json']
 const child=spawn('npx',args,{env,stdio:['ignore',out,err]})
 child.on('close',code=>{closeSync(out);closeSync(err);resolve({kind:row.kind,sessionId:row.sessionId,file,exitCode:code})})
})))
writeFileSync(`${dir}/langfuse-smoke-fetch.json`,JSON.stringify({at:new Date().toISOString(),results},null,2)+'\n')
console.log(JSON.stringify(results))
