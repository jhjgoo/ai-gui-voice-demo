import { expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { once } from 'node:events'
import WebSocket from 'ws'

for (let attempt = 1; attempt <= 5; attempt++) it(`starts the first task on its source in a fresh server process (${attempt})`, async () => {
  const allocator = createServer()
  await new Promise<void>((r) => allocator.listen(0, '127.0.0.1', r))
  const address = allocator.address()
  if (!address || typeof address === 'string') throw new Error('Missing port')
  await new Promise<void>((r) => allocator.close(() => r()))
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server/server.ts'], {
    env: { ...process.env, MAYCUR_AGENT_CORE_PORT: String(address.port), DEMO_RUNTIME_AUTH: 'disabled', DEMO_ALLOW_ANY_ORIGIN: '1', SERVER_LOG_LEVEL: 'off' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const exited = once(child, 'exit')
  const sockets: WebSocket[] = []
  let stderr = ''
  child.stderr.on('data', (data) => { stderr += String(data) })
  try {
    await expect.poll(async () => {
      try { return (await fetch(`http://127.0.0.1:${address.port}/health`)).ok } catch { return false }
    }, { timeout: 5000 }).toBe(true)
    const connect = async (pageId: string) => {
      const socket = new WebSocket(`ws://127.0.0.1:${address.port}/runtime`)
      sockets.push(socket)
      const messages: any[] = []
      socket.on('message', (raw) => messages.push(JSON.parse(String(raw))))
      await once(socket, 'open')
      const send = (m: object) => socket.send(JSON.stringify({ protocolVersion: 3, messageId: crypto.randomUUID(), ...m }))
      send({ type: 'sdk.hello', sdkVersion: 'm2a', page: { url: 'https://example.test', title: pageId, viewport: { width: 800, height: 600 } } })
      send({ type: 'page.register', pageId })
      await expect.poll(() => messages.some((m) => m.type === 'page.registered')).toBe(true)
      return { send, messages }
    }
    const idle = attempt % 2 === 0 ? await connect('idle-runtime') : undefined
    const source = await connect('source')
    source.send({ type: 'run.start', mode: 'agent', model: 'deepseek-v4-flash', thinking: false, taskInput: 'Read page', workspaceId: crypto.randomUUID() })
    await expect.poll(() => source.messages.find((m) => m.type === 'task.offered')).toBeTruthy()
    const offer = source.messages.find((m) => m.type === 'task.offered')
    source.send({ type: 'task.accepted', taskId: offer.taskId, pageId: 'source' })
    await expect.poll(() => source.messages.find((m) => m.type === 'tool.request')).toMatchObject({ pageId: 'source', payload: { command: { type: 'page.observe.request' } } })
    expect(idle?.messages.some((m) => m.type === 'task.offered') ?? false).toBe(false)
    console.log(JSON.stringify({ attempt, pid: child.pid, port: address.port, firstTask: 'observe_received', idleConnection: Boolean(idle) }))
  } catch (error) {
    console.error(stderr)
    throw error
  } finally {
    for (const socket of sockets) socket.terminate()
    child.kill('SIGTERM')
    await exited
  }
}, 10_000)
