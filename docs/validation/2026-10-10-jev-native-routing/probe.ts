import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { validateJevResponse } from '../../../src/server/jev-client.js'
import { localChoice } from '../../../src/server/jev-local-dispatch.js'
const dir = 'docs/validation/2026-10-10-jev-native-routing'
const output = `${dir}/results.jsonl`
if (existsSync(output)) throw new Error('Refuse to overwrite results')
const key = process.env.TYPESAFE_API_KEY
if (!key?.trim() || /[\r\n]/.test(key)) throw new Error('Missing or invalid Typesafe key')
const model = 'jev-1.13.0'
const input = 'docs/validation/2026-10-10-jev-action-changes/development.json'
const cases = JSON.parse(readFileSync(input, 'utf8'))
writeFileSync(`${dir}/manifest.json`, JSON.stringify({startedAt:new Date().toISOString(),model,endpoint:'https://api.typesafe.ai/v1/systemone',input,inputSha256:createHash('sha256').update(readFileSync(input)).digest('hex'),routeMin:.7,margin:.2,proxy:'http://127.0.0.1:10808',repetitions:3,scope:'Frozen tool-route replay; no SDK action or live configuration change'}, null, 2)+'\n')
async function send(c: any, repeat: number, network: 'direct'|'proxy') {
 const request = {...structuredClone(c.request),model}
 writeFileSync(`${dir}/request.json`, JSON.stringify(request))
 const args = ['-q','--config','-','--silent','--show-error','--connect-timeout','15','--max-time','60','--retry','0',
 '--noproxy',network === 'direct' ? '*' : '', ...(network === 'proxy' ? ['--proxy','http://127.0.0.1:10808'] : []),
 '--header','Content-Type: application/json','--data-binary',`@${dir}/request.json`,'--write-out','\n%{http_code}','https://api.typesafe.ai/v1/systemone']
 const startedAt = new Date().toISOString(), start = performance.now()
 const transport = await new Promise<{stdout:string;code?:number|string}>((resolve) => {
  const child = execFile('curl',args,{maxBuffer:2_000_000},(error,stdout)=>resolve({stdout, ...(error ? {code:error.code} : {})}))
  // Keep the credential out of argv, console output, and recorded request artifacts.
  child.stdin!.end(`header = ${JSON.stringify(`Authorization: Bearer ${key}`)}\n`)
 })
 const split = transport.stdout.lastIndexOf('\n')
 const status = Number(transport.stdout.slice(split+1))
 let body:unknown
 try {body=JSON.parse(transport.stdout.slice(0,split))} catch {body={unparsedBody:true}}
 const row:any={id:c.id,repeat,network,startedAt,durationMs:performance.now()-start,status,request,expected:c.expected,body,transportError:transport.code}
 if(status===200 && !transport.code){
  try {row.response=validateJevResponse(c.request,body);row.selected=row.response.answers.tool.choice;row.adopted=localChoice(row.response.answers.tool,.7)??null;row.expectedRouteMatch=c.expected.includes(row.adopted)}
  catch(e){row.validationError=e instanceof Error?e.message:'Invalid response'}
 }
 appendFileSync(output,JSON.stringify(row)+'\n')
 console.log(JSON.stringify({id:c.id,repeat,network,status,model:row.response?.model,selected:row.selected,adopted:row.adopted,probabilities:row.response?.answers.tool.probabilities,validationError:row.validationError,transportError:transport.code,...(status!==200?{body}:{})}))
 return row
}
let network:'direct'|'proxy'='direct'
let first=await send(cases[0],1,network)
if(first.status===451){network='proxy';first=await send(cases[0],1,network)}
if(!first.response) process.exitCode=2
else {
 for(let repeat=1;repeat<=3;repeat++)for(let i=0;i<cases.length;i++){
  if(repeat===1&&i===0)continue
  const row=await send(cases[i],repeat,network)
  if(!row.response){process.exitCode=2;break}
 }
}
