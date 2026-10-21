// Independent transport audit. No data produced here is sent to PLAN/JEV.
export function auditFrames(frames: any[]) {
  const observations = new Map<string, any>(), receipts: any[] = [], actions: any[] = []
  let latest: string | undefined
  for (const [frameIndex, frame] of frames.entries()) {
    const message = frame.message
    if (frame.direction === 'out' && message.type === 'tool.result') {
      const result = message.payload?.result, payload = result?.payload?.result, observation = payload?.observation
      if (observation) { observations.set(observation.page.observationId, observation); latest = observation.page.observationId }
      if (result?.type === 'page.execute.result') receipts.push({requestId: message.requestId, frameIndex, status: payload.status})
    }
    if (frame.direction === 'in' && message.type === 'tool.request' && message.payload?.command?.type === 'page.execute.request') {
      const action = message.payload.command.payload.action, observation = observations.get(action.target?.observationId)
      const target = observation?.elements.find((e: any) => JSON.stringify(e.handle) === JSON.stringify(action.target))
      const parentChain: any[] = [], seen = new Set<string>(); let parent = target?.parentHandle
      while (parent && !seen.has(parent.elementId)) {
        seen.add(parent.elementId);const e = observation.elements.find((e: any) => JSON.stringify(e.handle) === JSON.stringify(parent))
        if (!e) break; parentChain.push(e);parent = e.parentHandle
      }
      actions.push({requestId: message.requestId, frameIndex, action, target, parentChain,
        fresh: !action.target || Boolean(target && latest === action.target.observationId)})
    }
  }
  const all = [...observations.values()]
  return {actions, receipts, observationCount: all.length, fresh: actions.every(a => a.fresh),
    allActionsHaveReceipts: actions.every(a => receipts.some(r => r.requestId === a.requestId && r.frameIndex > a.frameIndex)),
    surface: {maxObservedElements: Math.max(0, ...all.map(o => o.elements.length)),
      maxAccessibleNameLength: Math.max(0, ...all.flatMap(o => o.elements.map((e: any) => String(e.accessibleName ?? '').length))),
      observations: all.map(o => ({id:o.page.observationId,elements:o.elements.length,bytes:Buffer.byteLength(JSON.stringify(o))}))}}
}
