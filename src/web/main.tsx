import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ExpenseForm } from './host-form/ExpenseForm'
import { createHostToolBridge } from './host-form/toolBridge'
import { createPageRuntime } from './sdk-runtime/PageRuntime'

const activeSessionId = 'demo-expense-001'

function App() {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const testBridge = new URLSearchParams(window.location.search).has('bridge-test')
  const [acceptedRequestCount, setAcceptedRequestCount] = useState(0)

  useEffect(() => {
    let disposed = false
    const runtime = createPageRuntime()
    const bridge = createHostToolBridge({
      activeSessionId,
      targetOrigin: window.location.origin,
      getTarget: () => disposed ? null : frameRef.current?.contentWindow ?? null,
      createRuntime: () => runtime,
      onAcceptedRequest: testBridge ? () => setAcceptedRequestCount((count) => count + 1) : undefined,
    })
    const onMessage = (event: MessageEvent<unknown>) => {
      void bridge(event)
    }

    window.addEventListener('message', onMessage)
    return () => {
      disposed = true
      window.removeEventListener('message', onMessage)
    }
  }, [testBridge])

  return (
    <>
      <ExpenseForm />
      {testBridge && <output data-testid="test-host-runtime-request-count">{acceptedRequestCount}</output>}
      <iframe ref={frameRef} title="AI 协作" src={testBridge ? '/agent.html?bridge-test=1' : '/agent.html'} />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
