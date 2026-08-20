import { useEffect, useRef, useState } from 'react'
import formSessionJson from '../../../fixtures/form-session.json'
import {
  agentEventSchema,
  formSessionSchema,
  toolMessageSchema,
  type AgentEvent,
  type ElementHandle,
  type ToolMessage,
} from '../../shared/protocol.js'

const activeSessionId = 'demo-expense-001'
const agentCoreUrl = 'http://127.0.0.1:8000'

const assertActiveSession = (event: AgentEvent, sessionId: string) => {
  if (
    (event.type === 'tool.request' || event.type === 'tool.result')
    && event.message.sessionId !== sessionId
  ) {
    throw new Error('AgentCore 返回了其他会话的工具事件')
  }
  return event
}

export const consumeSseEvent = (
  payload: string,
  sessionId: string,
  consumeEvent: (event: AgentEvent) => void,
) => {
  const event = agentEventSchema.safeParse(JSON.parse(payload))
  if (!event.success) throw new Error('AgentCore 返回了无效事件')
  consumeEvent(assertActiveSession(event.data, sessionId))
}

export function AgentPanel({ testBridge = false }: { testBridge?: boolean }) {
  const pendingRequestId = useRef<string | null>(null)
  const runningRef = useRef(false)
  const [timeline, setTimeline] = useState(['AgentCore 连接中'])
  const [connected, setConnected] = useState(false)
  const [running, setRunning] = useState(false)
  const [testHandle, setTestHandle] = useState<ElementHandle | null>(null)

  useEffect(() => {
    let disposed = false
    void fetch(`${agentCoreUrl}/health`)
      .then((response) => {
        if (!response.ok) throw new Error('AgentCore unavailable')
        if (!disposed) {
          setConnected(true)
          setTimeline(['AgentCore 已连接'])
        }
      })
      .catch(() => {
        if (!disposed) setTimeline(['AgentCore 尚未连接'])
      })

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
      if (runningRef.current) {
        void fetch(`${agentCoreUrl}/api/sessions/${activeSessionId}/tool-results`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(response.data),
        }).catch(() => setTimeline((items) => [...items, 'task.failed: 页面工具结果回传失败']))
      } else {
        setTimeline((items) => [
          ...items,
          `tool.result: ${response.data.type}`,
          response.data.type === 'page.observe.result' && response.data.payload.result.status === 'succeeded'
            ? `页面感知完成：${response.data.payload.result.observation.elements.length} 个元素`
            : '页面操作已返回结果',
        ])
      }
    }

    window.addEventListener('message', onMessage)
    return () => {
      disposed = true
      window.removeEventListener('message', onMessage)
    }
  }, [testBridge])

  const consumeEvent = (event: AgentEvent) => {
    if (event.type === 'tool.request') {
      const message = toolMessageSchema.safeParse(event.message)
      if (!message.success || (message.data.type !== 'page.observe.request' && message.data.type !== 'page.execute.request')) {
        throw new Error('AgentCore 返回了无效工具请求')
      }
      if (pendingRequestId.current) throw new Error('AgentCore 同时发起了多个页面工具请求')
      pendingRequestId.current = message.data.requestId
      setTimeline((items) => [...items, `tool.request: ${message.data.type}`])
      window.parent.postMessage(message.data, window.location.origin)
      return
    }

    if (event.type === 'tool.result') {
      const message = toolMessageSchema.safeParse(event.message)
      if (!message.success || (message.data.type !== 'page.observe.result' && message.data.type !== 'page.execute.result')) {
        throw new Error('AgentCore 返回了无效工具结果')
      }
      setTimeline((items) => [
        ...items,
        `tool.result: ${message.data.type}`,
        ...(message.data.type === 'page.execute.result' && message.data.payload.result.status === 'blocked'
          ? ['提交操作已拦截，等待用户提交']
          : []),
      ])
      return
    }

    if (event.type === 'task.started' || event.type === 'task.ready_for_submit') {
      setTimeline((items) => [...items, event.type])
      return
    }
    if (event.type === 'task.failed') {
      setTimeline((items) => [...items, `task.failed: ${typeof event.message === 'string' ? event.message : 'AgentCore 执行失败'}`])
    }
  }

  const start = async () => {
    if (!connected || runningRef.current) return
    const session = formSessionSchema.parse(formSessionJson)
    runningRef.current = true
    setRunning(true)
    setTimeline(['正在启动执行'])
    try {
      const response = await fetch(`${agentCoreUrl}/api/sessions/${activeSessionId}/runs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(session),
      })
      if (!response.ok || !response.body) throw new Error('无法启动 AgentCore 执行')

      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += value
        const events = buffer.split('\n\n')
        buffer = events.pop() ?? ''
        for (const item of events) {
          if (!item.startsWith('data: ')) continue
          consumeSseEvent(item.slice('data: '.length), activeSessionId, consumeEvent)
        }
      }
    } catch (error) {
      setTimeline((items) => [...items, `task.failed: ${error instanceof Error ? error.message : 'AgentCore 执行失败'}`])
    } finally {
      pendingRequestId.current = null
      runningRef.current = false
      setRunning(false)
    }
  }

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
      <button type="button" disabled={!connected || running} onClick={() => void start()}>开始填写</button>
      <p>{connected ? 'AgentCore 已连接' : 'AgentCore 尚未连接'}</p>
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
