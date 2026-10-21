import assert from 'node:assert/strict'
import {project} from '../2026-10-12-jev-native-followup/candidate-v2.js'

// Diagnostic only. Keep every original fact; expose only already-observed parent relationships.
export function resultState(original:any, withPath:boolean){
 const s=structuredClone(original)
 if(withPath)for(const nodes of [s.page.nodes,s.before.nodes])for(const node of nodes){
  const ancestors:any[]=[];const seen=new Set([node.id]);let parent=node.parent
  while(parent){
   const matches=nodes.filter((n:any)=>n.id===parent)
   if(matches.length!==1||seen.has(parent))break
   seen.add(parent);const n=matches[0];ancestors.unshift({id:n.id,name:n.name,role:n.role,row:n.row});parent=n.parent
  }
  node.observedAncestorPath=ancestors
 }
 return project(s,'flag')
}
export function conditionGroups(request:any){
 const keys=Object.keys(request.questions)
 return keys.filter(k=>k==='satisfied'||k.endsWith('_satisfied')).map(k=>{
  const negative=k==='satisfied'?'unsatisfied':k.replace(/_satisfied$/,'_unsatisfied')
  assert(request.questions[negative]);return {state:request.state,questions:{[k]:request.questions[k],[negative]:request.questions[negative]}}
 })
}
