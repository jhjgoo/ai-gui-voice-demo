import assert from 'node:assert/strict'
export function pairState(original:any){
  const s=structuredClone(original)
  const before=s.before.nodes, current=s.page.nodes
  const links=s.before.retainedInstances
  assert.equal(new Set(links.map((l:any)=>l.before)).size,links.length)
  assert.equal(new Set(links.map((l:any)=>l.current)).size,links.length)
  s.observationsByInstance=links.map((l:any)=>{
    const bi=before.findIndex((n:any)=>n.id===l.before),ci=current.findIndex((n:any)=>n.id===l.current)
    assert(bi>=0&&ci>=0)
    return {beforeIndex:bi,currentIndex:ci,before:before[bi],current:current[ci]}
  })
  s.unpairedBefore=before.map((node:any,index:number)=>({node,index})).filter((x:any)=>!links.some((l:any)=>l.before===x.node.id))
  s.unpairedCurrent=current.map((node:any,index:number)=>({node,index})).filter((x:any)=>!links.some((l:any)=>l.current===x.node.id))
  delete s.before.nodes;delete s.page.nodes
  return s
}
