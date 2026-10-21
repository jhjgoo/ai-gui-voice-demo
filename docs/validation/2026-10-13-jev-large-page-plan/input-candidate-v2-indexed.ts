import assert from 'node:assert/strict'
import {referenceState,compactResult} from './input-candidate.js'
function restoreTables(value:any){return value.tables.flatMap((table:any)=>table.rows.map((r:any[])=>({position:r[0],index:r[1],node:{...table.sharedNodeProperties,...Object.fromEntries(table.columns.slice(2).map((k:string,i:number)=>[k,r[i+2]]))}}))).sort((a:any,b:any)=>a.position-b.position).map(({position,...rest}:any)=>rest)}
export function compactResultV2Indexed(state:any){
 if(!state.observationsByInstance.length)return compactResult(state)
 const data=groupedColumnsByRole(state);const pairs=state.observationsByInstance
 const shared=pairs.map((p:any)=>Object.fromEntries(Object.entries(p.before).filter(([key,value])=>Object.hasOwn(p.current,key)&&JSON.stringify(value)===JSON.stringify(p.current[key]))))
 const differences=(node:any,i:number)=>Object.fromEntries(Object.entries(node).filter(([key])=>!Object.hasOwn(shared[i],key)))
 const tables=groupedColumnsByRole({unpairedBefore:pairs.map((p:any,i:number)=>({index:p.beforeIndex,node:differences(p.before,i)})),unpairedCurrent:pairs.map((p:any,i:number)=>({index:p.currentIndex,node:differences(p.current,i)}))})
 const common=groupedColumnsByRole({unpairedBefore:shared.map((node:any,index:number)=>({index,node})),unpairedCurrent:[]}).unpairedBefore
 const pairIndices=pairs.map((p:any)=>[p.beforeIndex,p.currentIndex])
 data.pairedObservations={shared:common,before:tables.unpairedBefore,current:tables.unpairedCurrent}
 delete data.observationsByInstance
 data.representation+=' pairedObservations encodes observationsByInstance without losing any pair: shared, before and current use the same exact node-table format; position in each table is pair position. shared contains only properties literally identical on both sides of that pair. before/current contain all other properties present on that side. Each before/current row originalIndex gives its original beforeIndex/currentIndex. Reconstruct each side by combining its shared row with its before/current row at that position. Absent properties remain absent. Different before and current facts are not interchangeable.'
 if(Array.isArray(data.before?.retainedInstances)){data.before.retainedInstances={columns:['before','current'],rows:data.before.retainedInstances.map((link:any)=>[link.before,link.current])};data.representation+=' before.retainedInstances is an exact relationship table: columns name each cell, and each row restores one original before/current ID link in its original order.'}
 const restored=structuredClone(data);restored.unpairedBefore=restoreTables(data.unpairedBefore);restored.unpairedCurrent=restoreTables(data.unpairedCurrent)
 const before=restoreTables(data.pairedObservations.before),current=restoreTables(data.pairedObservations.current)
 restored.observationsByInstance=before.map((entry:any,i:number)=>({beforeIndex:entry.index,currentIndex:current[i].index,before:{...restoreTables(data.pairedObservations.shared)[i].node,...before[i].node},current:{...restoreTables(data.pairedObservations.shared)[i].node,...current[i].node}}))
 if(restored.before?.retainedInstances?.rows)restored.before.retainedInstances=restored.before.retainedInstances.rows.map(([before,current]:string[])=>({before,current}));delete restored.pairedObservations;delete restored.representation;assert.deepEqual(restored,state)
 return referenceState(data)
}

export function groupedColumnsByRole(state:any){
 const data=structuredClone(state)
 for(const key of ['unpairedBefore','unpairedCurrent']){
  const source=data[key];const groups=new Map<string,any[]>();source.forEach((r:any,position:number)=>{const shape=JSON.stringify([Object.keys(r.node).sort(),r.node.role]);const group=groups.get(shape)||[];group.push({...r,position});groups.set(shape,group)})
  data[key]={tables:[...groups.values()].map(group=>{const common=Object.fromEntries(Object.entries(group[0].node).filter(([k,v])=>group.every(r=>JSON.stringify(r.node[k])===JSON.stringify(v))));const columns=Object.keys(group[0].node).filter(k=>!Object.hasOwn(common,k));return {sharedNodeProperties:common,columns:['position','originalIndex',...columns],rows:group.map(r=>[r.position,r.index,...columns.map(k=>r.node[k])])}})}
  const restored=data[key].tables.flatMap((table:any)=>table.rows.map((r:any[])=>({position:r[0],index:r[1],node:{...table.sharedNodeProperties,...Object.fromEntries(table.columns.slice(2).map((k:string,i:number)=>[k,r[i+2]]))}}))).sort((a:any,b:any)=>a.position-b.position).map(({position,...rest}:any)=>rest);assert.deepEqual(restored,source)
 }
 return {representation:'unpairedBefore/current are exact node tables grouped by present property keys. For each table, sharedNodeProperties apply to EVERY row; columns name row cells (position orders entries, originalIndex is observation index); remaining cells are node properties. Reconstruct each node by combining sharedNodeProperties and its row. Absent properties stay absent; empty/null values are preserved. All nodes and strings retained.',...data}
}

