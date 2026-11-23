import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { Session } from 'node:inspector/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { WebSocket } from 'ws'

const root = process.cwd()
const output = new URL('./loaded-server.json', import.meta.url)
const hash = value => createHash('sha256').update(value).digest('hex')
const targets = await (await fetch('http://127.0.0.1:9229/json/list')).json()
assert.equal(targets.length, 1)
const socket = new WebSocket(targets[0].webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.once('open', resolve)
  socket.once('error', reject)
})
let sequence = 0
const pending = new Map()
const remoteScripts = []
socket.on('message', raw => {
  const message = JSON.parse(raw)
  if (message.method === 'Debugger.scriptParsed') remoteScripts.push(message.params)
  if (message.id) {
    const request = pending.get(message.id)
    if (!request) return
    clearTimeout(request.timer)
    pending.delete(message.id)
    if (message.error) request.reject(new Error(JSON.stringify(message.error)))
    else request.resolve(message.result)
  }
})
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence
  const timer = setTimeout(() => {
    pending.delete(id)
    reject(new Error(`Inspector timeout: ${method}`))
  }, 10_000)
  pending.set(id, { resolve, reject, timer })
  socket.send(JSON.stringify({ id, method, params }))
})
const local = new Session()
local.connect()
const localScripts = []
local.on('Debugger.scriptParsed', message => localScripts.push(message.params))
const result = { at: new Date().toISOString(), process: null, modules: [], passed: false }
try {
  await send('Debugger.enable')
  const identity = await send('Runtime.evaluate', {
    expression: `JSON.stringify({pid:process.pid,cwd:process.cwd(),argv:process.argv,node:process.version,configuration:{demoAuth:process.env.DEMO_RUNTIME_AUTH,allowAnyOrigin:process.env.DEMO_ALLOW_ANY_ORIGIN,projection:process.env.AGENT_CONTEXT_PROJECTION_VARIANT??'baseline'}})`,
    returnByValue: true,
  })
  result.process = JSON.parse(identity.result.value)
  assert.equal(result.process.cwd, root)
  await import(pathToFileURL(`${root}/src/server/server.ts`).href)
  await local.post('Debugger.enable')
  for (const script of remoteScripts.filter(script => script.url.startsWith(pathToFileURL(`${root}/src/`).href))) {
    const reference = localScripts.find(candidate => candidate.url === script.url)
    assert.ok(reference, `Reference module missing: ${script.url}`)
    const actual = await send('Debugger.getScriptSource', { scriptId: script.scriptId })
    const expected = await local.post('Debugger.getScriptSource', { scriptId: reference.scriptId })
    const path = fileURLToPath(script.url)
    const entry = {
      path: path.slice(root.length + 1),
      sourceSha256: hash(readFileSync(path)),
      loadedSha256: hash(actual.scriptSource),
      referenceSha256: hash(expected.scriptSource),
      matches: actual.scriptSource === expected.scriptSource,
    }
    result.modules.push(entry)
    assert.ok(entry.matches, `Loaded module differs: ${entry.path}`)
  }
  for (const path of ['src/server/server.ts', 'src/server/agent.ts', 'src/shared/page-protocol.ts', 'src/server/workspace-journal.ts']) {
    assert.ok(result.modules.some(entry => entry.path === path), `Required module absent: ${path}`)
  }
  result.passed = true
} catch (error) {
  result.error = error.message
  process.exitCode = 1
} finally {
  await send('Debugger.disable')
  await send('Runtime.evaluate', {
    expression: `setTimeout(() => process.getBuiltinModule('node:inspector').close(), 100); true`,
  })
  socket.close()
  local.disconnect()
  writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ passed: result.passed, modules: result.modules.length, pid: result.process?.pid, error: result.error }))
}
