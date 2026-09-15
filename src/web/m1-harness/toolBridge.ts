import { toolMessageSchema, type PageActionResult, type PageObservation, type RuntimePageAction, type ToolMessage } from '../../shared/protocol.js'

type PageRuntimePort = {
  observe(): Promise<PageObservation>
  execute(action: RuntimePageAction): Promise<PageActionResult>
}

type ToolRequest = Extract<ToolMessage, {
  type: 'page.observe.request' | 'page.execute.request'
}>

type HostToolBridgeOptions = {
  activeSessionId: string
  targetOrigin: string
  getTarget(): WindowProxy | null
  createRuntime(): Promise<PageRuntimePort>
  onAcceptedRequest?(): void
}

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback

const resultFor = (request: ToolRequest, result: unknown): ToolMessage =>
  toolMessageSchema.parse({
    protocolVersion: 1,
    sessionId: request.sessionId,
    requestId: request.requestId,
    type: request.type === 'page.observe.request'
      ? 'page.observe.result'
      : 'page.execute.result',
    payload: { result },
  })

export function createHostToolBridge(options: HostToolBridgeOptions) {
  return async (event: MessageEvent<unknown>) => {
    const target = options.getTarget()
    if (event.origin !== options.targetOrigin || event.source !== target || !target) return
    const parsed = toolMessageSchema.safeParse(event.data)
    if (!parsed.success || parsed.data.sessionId !== options.activeSessionId) return
    if (parsed.data.type !== 'page.observe.request' && parsed.data.type !== 'page.execute.request') return

    const request = parsed.data
    options.onAcceptedRequest?.()
    try {
      const runtime = await options.createRuntime()
      const result = request.type === 'page.observe.request'
        ? { status: 'succeeded' as const, observation: await runtime.observe() }
        : await runtime.execute(request.payload.action)
      target.postMessage(resultFor(request, result), options.targetOrigin)
    } catch (error) {
      const observe = request.type === 'page.observe.request'
      const fallback = observe ? '页面感知失败' : '页面操作状态不确定'
      const result = observe
        ? { status: 'failed' as const, message: errorMessage(error, fallback), observation: null }
        : { status: 'uncertain' as const, message: errorMessage(error, fallback), observation: null }
      target.postMessage(resultFor(request, result), options.targetOrigin)
    }
  }
}
