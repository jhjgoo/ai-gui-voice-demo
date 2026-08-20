import { useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { toolMessageSchema, type ToolMessage } from '../shared/protocol.js'
import { ExpenseForm } from './host-form/ExpenseForm'
import { createPageRuntime } from './sdk-runtime/PageRuntime'

const activeSessionId = 'demo-expense-001'

const messageFor = (request: ToolMessage, result: ToolMessage['payload']) => ({
  protocolVersion: 1 as const,
  sessionId: request.sessionId,
  requestId: request.requestId,
  type: request.type === 'page.observe.request'
    ? 'page.observe.result' as const
    : 'page.execute.result' as const,
  payload: result,
})

function App() {
  const frameRef = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    let disposed = false
    const runtime = createPageRuntime()
    const onMessage = async (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return

      const request = toolMessageSchema.safeParse(event.data)
      if (!request.success || request.data.sessionId !== activeSessionId) return
      if (request.data.type !== 'page.observe.request' && request.data.type !== 'page.execute.request') return

      const target = frameRef.current?.contentWindow
      if (!target) return

      try {
        const pageRuntime = await runtime
        const response = request.data.type === 'page.observe.request'
          ? messageFor(request.data, { result: { status: 'succeeded' as const, observation: await pageRuntime.observe() } })
          : messageFor(request.data, { result: await pageRuntime.execute(request.data.payload.action) })
        if (!disposed) target.postMessage(toolMessageSchema.parse(response), window.location.origin)
      } catch (error) {
        if (request.data.type !== 'page.observe.request' || disposed) return
        const message = error instanceof Error ? error.message : '页面感知失败'
        target.postMessage(toolMessageSchema.parse(messageFor(request.data, {
          result: { status: 'failed' as const, message, observation: null },
        })), window.location.origin)
      }
    }

    window.addEventListener('message', onMessage)
    return () => {
      disposed = true
      window.removeEventListener('message', onMessage)
    }
  }, [])

  const testBridge = new URLSearchParams(window.location.search).has('bridge-test')
  return (
    <>
      <ExpenseForm />
      <iframe ref={frameRef} title="AI 协作" src={testBridge ? '/agent.html?bridge-test=1' : '/agent.html'} />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
