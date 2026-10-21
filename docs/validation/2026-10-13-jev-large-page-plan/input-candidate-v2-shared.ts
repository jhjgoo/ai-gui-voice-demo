import assert from 'node:assert/strict'
import {groupedColumns,referenceState,compactResult} from './input-candidate.js'
function restoreTables(value:any){return value.tables.flatMap((table:any)=>table.rows.map((r:any[])=>({position:r[0],index:r[1],node:{...table.sharedNodeProperties,...Object.fromEntries(table.columns.slice(2).map((k:string,i:number)=>[k,r[i+2]]))}}))).sort((a:any,b:any)=>a.position-b.position).map(({position,...rest}:any)=>rest)}
export function compactResultV2Shared(state:any){
 if(!state.observationsByInstance.length)return compactResult(state)
 const data=groupedColumns(state);const pairs=state.observationsByInstance
 const shared=pairs.map((p:any)=>Object.fromEntries(Object.entries(p.before).filter(([key,value])=>Object.hasOwn(p.current,key)&&JSON.stringify(value)===JSON.stringify(p.current[key]))))
 const differences=(node:any,i:number)=>Object.fromEntries(Object.entries(node).filter(([key])=>!Object.hasOwn(shared[i],key)))
 const tables=groupedColumns({unpairedBefore:pairs.map((p:any,i:number)=>({index:p.beforeIndex,node:differences(p.before,i)})),unpairedCurrent:pairs.map((p:any,i:number)=>({index:p.currentIndex,node:differences(p.current,i)}))})
 const common=groupedColumns({unpairedBefore:shared.map((node:any,index:number)=>({index,node})),unpairedCurrent:[]}).unpairedBefore
 const pairIndices=pairs.map((p:any)=>[p.beforeIndex,p.currentIndex])
 data.pairedObservations={shared:common,before:tables.unpairedBefore,current:tables.unpairedCurrent,pairIndices}
 delete data.observationsByInstance
 data.representation+=' pairedObservations encodes observationsByInstance without losing any pair: shared, before and current use the same exact node-table format; position in each table is pair position. shared contains only properties literally identical on both sides of that pair. before/current contain all other properties present on that side. pairIndices[position] gives [beforeIndex,currentIndex]. Reconstruct each side by combining its shared row with its before/current row at that position. Absent properties remain absent. Different before and current facts are not interchangeable.'
 const restored=structuredClone(data);restored.unpairedBefore=restoreTables(data.unpairedBefore);restored.unpairedCurrent=restoreTables(data.unpairedCurrent)
 const before=restoreTables(data.pairedObservations.before),current=restoreTables(data.pairedObservations.current)
 restored.observationsByInstance=pairIndices.map(([beforeIndex,currentIndex]:number[],i:number)=>({beforeIndex,currentIndex,before:{...shared[i],...before[i].node},current:{...shared[i],...current[i].node}}))
 delete restored.pairedObservations;delete restored.representation;assert.deepEqual(restored,state)
 return referenceState(data)
}
