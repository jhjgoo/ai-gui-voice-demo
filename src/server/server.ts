import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { pathToFileURL } from 'node:url'
import { formSessionSchema, toolResultMessageSchema, type AgentEvent } from '../shared/protocol.js'
import { AgentCore, type AgentCoreOptions, type RunContext } from './agent.js'

const allowedOrigin = 'http://127.0.0.1:5173'

export type AgentServerOptions = AgentCoreOptions

const withCors = (request: IncomingMessage, response: ServerResponse) => {
  if (request.headers.origin !== allowedOrigin) return
  response.setHeader('Access-Control-Allow-Origin', allowedOrigin)
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

const readJson = async (request: IncomingMessage): Promise<unknown> => {
  let body = ''
  for await (const chunk of request) body += chunk
  return JSON.parse(body)
}

const writeJson = (response: ServerResponse, status: number, body: unknown) => {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify(body))
}

const writeEvent = (response: ServerResponse, event: AgentEvent) => {
  if (!response.writableEnded) response.write(`data: ${JSON.stringify(event)}\n\n`)
}

const routeFor = (request: IncomingMessage) => {
  const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
  const match = /^\/api\/sessions\/([^/]+)\/(runs|tool-results)$/.exec(pathname)
  return match ? { sessionId: decodeURIComponent(match[1]!), operation: match[2]! } : null
}

export function createAgentServer(options: AgentServerOptions = {}): Server {
  const core = new AgentCore(options)
  const runs = new Map<string, RunContext>()

  return createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/health') {
      withCors(request, response)
      response.statusCode = 204
      response.end()
      return
    }
    const route = routeFor(request)
    if (!route) {
      response.statusCode = 404
      response.end()
      return
    }
    withCors(request, response)
    if (request.method === 'OPTIONS') {
      response.statusCode = 204
      response.end()
      return
    }
    if (request.method !== 'POST') {
      response.statusCode = 405
      response.end()
      return
    }

    let payload: unknown
    try {
      payload = await readJson(request)
    } catch {
      writeJson(response, 400, { message: 'Invalid JSON' })
      return
    }

    if (route.operation === 'runs') {
      const session = formSessionSchema.safeParse(payload)
      if (!session.success || session.data.sessionId !== route.sessionId) {
        writeJson(response, 400, { message: 'Invalid FormSession' })
        return
      }
      if (runs.has(route.sessionId)) {
        writeJson(response, 409, { message: 'Session already has an active run' })
        return
      }

      response.statusCode = 200
      response.setHeader('Content-Type', 'text/event-stream')
      response.setHeader('Cache-Control', 'no-cache')
      response.flushHeaders()
      const context = core.createRun(session.data, (event) => writeEvent(response, event))
      runs.set(route.sessionId, context)
      void core.run(context).finally(() => {
        runs.delete(route.sessionId)
        if (!response.writableEnded) response.end()
      })
      return
    }

    const message = toolResultMessageSchema.safeParse(payload)
    if (!message.success || message.data.sessionId !== route.sessionId) {
      writeJson(response, 400, { message: 'Invalid tool result' })
      return
    }
    const context = runs.get(route.sessionId)
    if (!context || !context.gateway.resolve(message.data)) {
      writeJson(response, 409, { message: 'No matching active request' })
      return
    }
    context.emit({ type: 'tool.result', message: message.data })
    response.statusCode = 204
    response.end()
  })
}

const isMainModule = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href

if (isMainModule) {
  createAgentServer().listen(8000, '127.0.0.1')
}
