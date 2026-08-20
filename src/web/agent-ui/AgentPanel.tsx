import { useEffect, useRef, useState } from 'react'
import { toolMessageSchema, type ElementHandle, type ToolMessage } from '../../shared/protocol.js'

const activeSessionId = 'demo-expense-001'

export function AgentPanel({ testBridge = false }: { testBridge?: boolean }) {
  const pendingRequestId = useRef<string | null>(null)
  const [timeline, setTimeline] = useState(['等待 AgentCore 连接'])
  const [testHandle, setTestHandle] = useState<ElementHandle | null>(null)

  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return

      const response = toolMessageSchema.safeParse(event.data)
      if (!response.success || response.data.sessionId !== activeSessionId) return
      if (response.data.requestId !== pendingRequestId.current) return
      if (response.data.type !== 'page.observe.result' && response.data.type !== 'page.execute.result') return

      pendingRequestId.current = null
      if (testBridge && response.data.type === 'page.observe.result' && response.data.payload.result.status === 'succeeded') {
        setTestHandle(
          response.data.payload.result.observation.elements
            .find((element) => element.name === '添加费用明细')?.handle ?? null,
        )
      }
      setTimeline((items) => [
        ...items,
        `tool.result: ${response.data.type}`,
        response.data.type === 'page.observe.result' && response.data.payload.result.status === 'succeeded'
          ? `页面感知完成：${response.data.payload.result.observation.elements.length} 个元素`
          : '页面操作已返回结果',
      ])
    }

    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [testBridge])

  const requestObservation = () => {
    const requestId = crypto.randomUUID()
    pendingRequestId.current = requestId
    const request: ToolMessage = {
      protocolVersion: 1,
      sessionId: activeSessionId,
      requestId,
      type: 'page.observe.request',
      payload: {},
    }
    setTimeline((items) => [...items, 'tool.request: page.observe.request'])
    window.parent.postMessage(request, window.location.origin)
  }

  const requestAddDetail = () => {
    if (!testHandle) return
    const requestId = crypto.randomUUID()
    pendingRequestId.current = requestId
    const request: ToolMessage = {
      protocolVersion: 1,
      sessionId: activeSessionId,
      requestId,
      type: 'page.execute.request',
      payload: { action: { type: 'click', target: testHandle } },
    }
    setTimeline((items) => [...items, 'tool.request: page.execute.request'])
    window.parent.postMessage(request, window.location.origin)
  }

  return (
    <main>
      <h1>AI 协作</h1>
      <button disabled>开始填写</button>
      <p>AgentCore 尚未连接</p>
      {testBridge && <button type="button" onClick={requestObservation}>测试页面感知</button>}
      {testBridge && testHandle && <>
        <button type="button" onClick={requestAddDetail}>测试添加费用明细</button>
        <output data-testid="test-observation-handle">{testHandle.elementId}</output>
      </>}
      <ol aria-label="执行时间线">
        {timeline.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
      </ol>
    </main>
  )
}
