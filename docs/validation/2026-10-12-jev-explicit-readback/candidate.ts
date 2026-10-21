import {project as base} from '../2026-10-12-jev-native-followup/candidate-v2.js'
export function project(state:any,shape:'boolean'|'status'){
 const result=base(state,'flag')
 if(shape==='status'){
  const nodes=[...result.observationsByInstance.map((p:any)=>p.current),...result.unpairedCurrent.map((p:any)=>p.node)]
  for(const node of nodes){
   node.valueReadbackStatus=!node.valueReadbackAvailable?'not_observed':node.value===''?'empty':'present'
   delete node.valueReadbackAvailable
  }
 }
 return result
}
