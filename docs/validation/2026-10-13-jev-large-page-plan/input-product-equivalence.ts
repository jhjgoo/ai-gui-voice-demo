import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {compactResult} from './input-candidate.js'
import {compactLocalResultEvidence} from '../../../src/server/jev-local-primitives.js'
const dir='docs/validation/2026-10-13-jev-large-page-plan'
const raw=JSON.parse(readFileSync(`${dir}/input-raw-single.jsonl`,'utf8').split('\n')[0]!)
const independent=JSON.parse(readFileSync(`${dir}/result-independent-inputs.json`,'utf8'))
const inputs=[{id:'original-large-result',request:raw.request},...independent]
const records=inputs.map(({id,request})=>{const product=JSON.stringify(compactLocalResultEvidence(request.state));const frozen=JSON.stringify(compactResult(request.state));assert(product===frozen,`Wire differs: ${id}`);return {id,identical:true,bytes:Buffer.byteLength(product),sha256:createHash('sha256').update(product).digest('hex')}})
const files=['src/server/jev-local-primitives.ts','src/server/jev-local-dispatch.ts','tests/jev-local-capacity.test.ts']
const hashes=Object.fromEntries(files.map(file=>[file,createHash('sha256').update(readFileSync(file)).digest('hex')]))
writeFileSync(`${dir}/input-product-equivalence.json`,JSON.stringify({records,hashes},null,2));console.log(JSON.stringify({identicalInputs:records.length,hashes}))
