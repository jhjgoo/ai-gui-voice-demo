import type { Page } from '@playwright/test'

type CompletionFrame = {
  type?: unknown
  status?: unknown
}

export const collectReceivedFrames = (page: Page): CompletionFrame[] => {
  const frames: CompletionFrame[] = []
  page.on('websocket', socket => {
    socket.on('framereceived', event => {
      try {
        const frame: unknown = JSON.parse(event.payload.toString())
        if (typeof frame === 'object' && frame !== null) frames.push(frame)
      } catch { /* Transport diagnostics may be non-JSON. */ }
    })
  })
  return frames
}

export const reachedReadyForSubmit = (frames: readonly CompletionFrame[]): boolean => {
  let ready = false
  for (const frame of frames) {
    if (frame.type === 'task.failed') return false
    if (frame.type === 'task.ready_for_submit') ready = true
    if (frame.type !== 'task.status') continue
    if (frame.status === 'failed' || frame.status === 'cancelled') return false
    if (frame.status === 'ready_for_submit') ready = true
    if (frame.status === 'waiting_user') ready = false
  }
  return ready
}
