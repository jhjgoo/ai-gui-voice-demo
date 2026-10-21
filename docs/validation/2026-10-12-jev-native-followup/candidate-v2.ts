import { pairState } from '../2026-10-12-jev-evidence-pairs/pair.js'
export function project(state:any,arm:string){
 const result=pairState(state)
 if(arm==='flag'){
  for(const pair of result.observationsByInstance)pair.current.valueReadbackAvailable=Object.hasOwn(pair.current,'value') && pair.current.value !== undefined
  for(const pair of result.unpairedCurrent)pair.node.valueReadbackAvailable=Object.hasOwn(pair.node,'value') && pair.node.value !== undefined
 }
 return result
}
