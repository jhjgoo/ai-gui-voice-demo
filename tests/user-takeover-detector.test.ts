import { expect, it, vi } from 'vitest'
import { UserTakeoverDetector } from '../src/web/sdk-runtime/UserTakeoverDetector.js'

class FakeDocument {
  readonly listeners = new Map<string, Array<(event: Event) => void>>()
  readonly registrations: Array<{ type: string, capture: boolean | AddEventListenerOptions | undefined }> = []

  addEventListener(type: string, listener: (event: Event) => void, capture?: boolean | AddEventListenerOptions): void {
    this.registrations.push({ type, capture })
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  removeEventListener(type: string, listener: (event: Event) => void): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((candidate) => candidate !== listener))
  }

  emit(type: string, target: EventTarget, isTrusted = true): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ type, target, isTrusted } as Event)
    }
  }
}

it('reports a user pointer action before composite controls emit input or change', () => {
  const document = new FakeDocument()
  const onTakeover = vi.fn()
  const detector = new UserTakeoverDetector(document as unknown as Document, onTakeover)
  const target = {} as EventTarget

  detector.start()
  document.emit('pointerdown', target)

  expect(onTakeover).toHaveBeenCalledWith({ eventType: 'pointerdown', target, isTrusted: true })
})

it('reports a trusted user input outside the SDK action window in capture phase', () => {
  const document = new FakeDocument()
  const onTakeover = vi.fn()
  const detector = new UserTakeoverDetector(document as unknown as Document, onTakeover)
  const target = {} as EventTarget

  detector.start()
  document.emit('input', target)

  expect(document.registrations).toEqual([
    { type: 'pointerdown', capture: true },
    { type: 'input', capture: true },
    { type: 'change', capture: true },
  ])
  expect(onTakeover).toHaveBeenCalledWith({ eventType: 'input', target, isTrusted: true })
})

it('does not report an SDK-owned synchronous action but reports the next user change', () => {
  const document = new FakeDocument()
  const onTakeover = vi.fn()
  const detector = new UserTakeoverDetector(document as unknown as Document, onTakeover)
  const target = {} as EventTarget

  detector.start()
  detector.withAiAction(() => document.emit('input', target, false))
  document.emit('change', target, false)

  expect(onTakeover).toHaveBeenCalledTimes(1)
  expect(onTakeover).toHaveBeenCalledWith({ eventType: 'change', target, isTrusted: false })
})

it('keeps SDK-owned async input and change events inside the AI action window', async () => {
  const document = new FakeDocument()
  const onTakeover = vi.fn()
  const detector = new UserTakeoverDetector(document as unknown as Document, onTakeover)
  const target = {} as EventTarget

  detector.start()
  await detector.withAiAction(async () => {
    await Promise.resolve()
    document.emit('input', target, false)
    await Promise.resolve()
    document.emit('change', target, false)
  })
  document.emit('input', target, true)

  expect(onTakeover).toHaveBeenCalledTimes(1)
  expect(onTakeover).toHaveBeenCalledWith({ eventType: 'input', target, isTrusted: true })
})

it('removes its capture listeners when stopped', () => {
  const document = new FakeDocument()
  const onTakeover = vi.fn()
  const detector = new UserTakeoverDetector(document as unknown as Document, onTakeover)
  const target = {} as EventTarget

  detector.start()
  detector.stop()
  document.emit('input', target)

  expect(onTakeover).not.toHaveBeenCalled()
})

it('reconciles observed documents and detaches documents that disappear', () => {
  const root = new FakeDocument()
  const frame = new FakeDocument()
  const navigatedFrame = new FakeDocument()
  const onTakeover = vi.fn()
  const detector = new UserTakeoverDetector(root as unknown as Document, onTakeover)
  const target = {} as EventTarget

  detector.start()
  detector.reconcileDocuments([root, frame] as unknown as Document[])
  frame.emit('input', target)
  detector.reconcileDocuments([root, navigatedFrame] as unknown as Document[])
  frame.emit('change', target)
  navigatedFrame.emit('change', target)
  detector.stop()
  navigatedFrame.emit('input', target)

  expect(onTakeover.mock.calls.map(([event]) => event.eventType)).toEqual(['input', 'change'])
  expect(frame.listeners.get('input')).toEqual([])
  expect(frame.listeners.get('change')).toEqual([])
  expect(navigatedFrame.listeners.get('input')).toEqual([])
  expect(navigatedFrame.listeners.get('change')).toEqual([])
})
