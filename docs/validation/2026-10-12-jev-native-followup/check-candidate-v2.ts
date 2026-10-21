import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {project as old} from './candidate.js'
import {project as corrected} from './candidate-v2.js'
const dir='docs/validation/2026-10-12-jev-native-followup'
const cases=JSON.parse(readFileSync(`${dir}/holdout-cases.json`,'utf8'))
const replay=JSON.parse(readFileSync('docs/validation/2026-10-12-jev-generated-checks/cases.json','utf8')).filter((c:any)=>c.family==='input')
for(const c of [...cases,...replay])assert.deepEqual(corrected(c.state,'flag'),old(c.state,'flag'))
for(const value of [undefined,'','007']){
 const state=structuredClone(replay[0].state)
 state.page.nodes[0].value=value
 const wire=JSON.parse(JSON.stringify(corrected(state,'flag')))
 const node=wire.observationsByInstance.find((p:any)=>p.current.id===state.page.nodes[0].id).current
 assert.equal(node.valueReadbackAvailable,value!==undefined)
 assert.equal(Object.hasOwn(node,'value'),value!==undefined)
}
console.log(JSON.stringify({jsonCaseEquivalence:17,liveUndefinedEmptyValueBoundaries:3,passed:true}))
