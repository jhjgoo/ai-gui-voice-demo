import assert from 'node:assert/strict'
import {groupedColumns,referenceState,compactResult} from './input-candidate.js'
function restoreTables(value:any){return value.tables.flatMap((table:any)=>table.rows.map((r:any[])=>({position:r[0],index:r[1],node:{...table.sharedNodeProperties,...Object.fromEntries(table.columns.slice(2).map((k:string,i:number)=>[k,r[i+2]]))}}))).sort((a:any,b:any)=>a.position-b.position).map(({position,...rest}:any)=>rest)}
export function compactResultV2(state:any){
 if(!state.observationsByInstance.length)return compactResult(state)
 const data=groupedColumns(state);const pairs=state.observationsByInstance
 const tables=groupedColumns({unpairedBefore:pairs.map((p:any)=>({index:p.beforeIndex,node:p.before})),unpairedCurrent:pairs.map((p:any)=>({index:p.currentIndex,node:p.current}))})
 const pairIndices=pairs.map((p:any)=>[p.beforeIndex,p.currentIndex])
 data.pairedObservations={before:tables.unpairedBefore,current:tables.unpairedCurrent,pairIndices}
 delete data.observationsByInstance
 data.representation+=' pairedObservations encodes observationsByInstance without losing any pair: before/current use the same exact node-table format; position in each side is pair position. pairIndices[position] gives [beforeIndex,currentIndex]. Reconstruct each pair from its before and current row at that position plus both original indices. Before and current facts are not interchangeable.'
 const restored=structuredClone(data);restored.unpairedBefore=restoreTables(data.unpairedBefore);restored.unpairedCurrent=restoreTables(data.unpairedCurrent)
 const before=restoreTables(data.pairedObservations.before),current=restoreTables(data.pairedObservations.current)
 restored.observationsByInstance=pairIndices.map(([beforeIndex,currentIndex]:number[],i:number)=>({beforeIndex,currentIndex,before:before[i].node,current:current[i].node}))
 delete restored.pairedObservations;delete restored.representation;assert.deepEqual(restored,state)
 return referenceState(data)
}
