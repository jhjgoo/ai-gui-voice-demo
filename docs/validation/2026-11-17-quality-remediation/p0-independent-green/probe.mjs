import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { stripTypeScriptTypes } from 'node:module'
import vm from 'node:vm'

const root = '/Users/jianghongjian/Workspace/Code/Maycur/ai-gui-voice-demo'
const paths = [
  'scripts/p0-dom-benchmark.mjs',
  'tests/benchmark/p0-runtime-matrix.ts',
  'tests/e2e/p0-completion.spec.ts',
  'src/web/sdk-runtime/RuntimeLogger.ts',
  'tests/runtime-logger.test.ts',
]
const source = Object.fromEntries(paths.map(path => [path, readFileSync(`${root}/${path}`, 'utf8')]))
const sourceHashes = Object.fromEntries(paths.map(path => [path, createHash('sha256').update(source[path]).digest('hex')]))
writeFileSync(new URL('source-hashes.json', import.meta.url), `${JSON.stringify(sourceHashes, null, 2)}\n`)
console.log(JSON.stringify({ sourceHashes }))

class HTMLInputElement {
  constructor(value, textContent = '') {
    this.value = value
    this.textContent = textContent
  }
  getAttribute() { return null }
  closest() { return null }
}
class HTMLTextAreaElement extends HTMLInputElement {}
class HTMLSelectElement extends HTMLInputElement {}

const matrix = source['tests/benchmark/p0-runtime-matrix.ts']
const oracleSource = matrix.slice(matrix.indexOf('const visibleControlHasValue ='), matrix.indexOf('const runCase ='))
assert(oracleSource.includes('export const visibleCompletionContract'))
const oracleContext = vm.createContext({
  HTMLInputElement, HTMLTextAreaElement, HTMLSelectElement,
  document: { querySelectorAll: () => [] },
  getComputedStyle: () => ({ visibility: 'visible', display: 'block' }),
})
vm.runInContext(stripTypeScriptTypes(oracleSource.replace('export const', 'const')) + '\nglobalThis.oracle = visibleCompletionContract', oracleContext)

const fieldValues = {
  报销标题: '上海客户交流差旅报销',
  法人实体: '每刻科技',
  费用承担部门: '华东销售部',
  项目: '客户 A 交付项目',
  币种: '人民币',
}
const savedRows = ['交通费 · 2026-08-12 · 268 · 高铁票', '餐饮费 · 2026-08-13 · 186 · 客户工作餐']
const pageFor = fields => ({
  getByLabel(label) {
    const element = fields[label]
    const locator = {
      first: () => locator,
      count: async () => element ? 1 : 0,
      evaluate: async (callback, argument) => callback(element, argument),
    }
    return locator
  },
  getByText(text) {
    return { isVisible: async () => savedRows.includes(text), count: async () => savedRows.includes(text) ? 1 : 0 }
  },
  getByRole(role) {
    assert.equal(role, 'dialog')
    return { count: async () => 0 }
  },
  evaluate: async callback => callback(),
})
const fields = Object.fromEntries(Object.entries(fieldValues).map(([label, value]) => [
  label, label === '报销标题' ? new HTMLInputElement(value) : new HTMLSelectElement(value, `${value}其他选项`),
]))
const normal = await oracleContext.oracle(pageFor(fields), true)
assert.equal(normal.completed, true)
console.log(JSON.stringify({ case: 'correct-values', result: normal }))
const notReady = await oracleContext.oracle(pageFor(fields), false)
assert.equal(notReady.completed, false)
console.log(JSON.stringify({ case: 'correct-values-not-ready', result: notReady }))
fields.法人实体.value = '每刻中国'
fields.法人实体.textContent = '每刻科技每刻中国'
const wrongSelect = await oracleContext.oracle(pageFor(fields), true)
assert.equal(wrongSelect.completed, false)
assert.equal(wrongSelect.checks.legalEntity, false)
assert.equal(wrongSelect.checks.title, true)
console.log(JSON.stringify({
  case: 'wrong-selected-legal-entity',
  actualValue: fields.法人实体.value,
  expectedValue: fieldValues.法人实体,
  optionsText: fields.法人实体.textContent,
  result: wrongSelect,
  boundary: 'Actual oracle source with minimal DOM/locator doubles; no browser run.',
}))
fields.法人实体.value = fieldValues.法人实体
fields.报销标题.value = '错误标题'
const wrongInput = await oracleContext.oracle(pageFor(fields), true)
assert.equal(wrongInput.completed, false)
assert.equal(wrongInput.checks.title, false)
assert.equal(wrongInput.checks.legalEntity, true)
console.log(JSON.stringify({ case: 'wrong-input-neighbor', result: wrongInput }))

const loggerContext = vm.createContext({ console })
vm.runInContext(stripTypeScriptTypes(source['src/web/sdk-runtime/RuntimeLogger.ts'].replaceAll('export ', '')) + '\nglobalThis.wrap = sanitizeRuntimeLogger', loggerContext)
const emitted = []
const logger = loggerContext.wrap({
  debug: (event, details) => emitted.push({ event, details }),
  error: (event, details) => emitted.push({ event, details }),
})
logger.debug('page.observe', 'password123')
logger.error('runtime.failed', { result: ['password123', 13800138000, { status: 'failed', value: 'password123' }] })
logger.error('runtime.failed', { code: 'ELEMENT_NOT_INTERACTABLE', action: { type: 'input', value: 'password123' } })
assert(!JSON.stringify(emitted).includes('password123'))
assert(!JSON.stringify(emitted).includes('13800138000'))
assert(JSON.stringify(emitted).includes('ELEMENT_NOT_INTERACTABLE'))
console.log(JSON.stringify({ case: 'logger-root-array-and-action', emitted }))
for (const path of paths) {
  assert.equal(createHash('sha256').update(readFileSync(`${root}/${path}`)).digest('hex'), sourceHashes[path], `Source changed during probe: ${path}`)
}
console.log('GREEN: normal=true, wrong-select=false, wrong-input=false, not-ready=false. Source hashes unchanged during execution. No browser suite executed.')
