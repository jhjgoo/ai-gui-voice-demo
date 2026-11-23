import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const output = fileURLToPath(new URL(`./raw/${new Date().toISOString().replaceAll(':', '-')}/`, import.meta.url))
await mkdir(output, { recursive: true })
const files = [
  'src/web/sdk-runtime/CollaborationOverlay.ts',
  'src/web/sdk-runtime/AnchoredUserQuestionPrompt.ts',
  'src/web/sdk-runtime/ExecutionSettings.ts',
  'src/web/sdk-runtime/QuestionAnchorLayout.ts',
  'src/web/host-form/ExpenseForm.tsx',
  'src/web/host-form/expense-form.css',
  'playwright.config.ts',
  'vite.config.ts',
  'package-lock.json',
]
const hashes = Object.fromEntries(await Promise.all(files.map(async file =>
  [file, createHash('sha256').update(await readFile(file)).digest('hex')],
)))
const server = await createServer({
  server: { host: '127.0.0.1', port: 0 },
  plugins: [{
    name: 'audit-blank-page',
    configureServer(vite) {
      vite.middlewares.use('/__frontend_audit', (_request, response) => {
        response.setHeader('Content-Type', 'text/html; charset=utf-8')
        response.end('<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Frontend audit</title><body><button id="host-control">宿主控件</button></body></html>')
      })
    },
  }],
})
let browser
const result = {
  startedAt: new Date().toISOString(),
  head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  hashes,
  checks: {},
  errors: [],
}
try {
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  browser = await chromium.launch({ channel: 'chrome' })
  result.browser = browser.version()
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('pageerror', error => result.errors.push(error.message))
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
  await page.goto(`${origin}/__frontend_audit`)
  await page.evaluate(async () => {
    const { CollaborationOverlay } = await import('/src/web/sdk-runtime/CollaborationOverlay.ts')
    const { AnchoredUserQuestionPrompt } = await import('/src/web/sdk-runtime/AnchoredUserQuestionPrompt.ts')
    const host = document.createElement('div')
    host.id = 'audit-runtime'
    document.body.append(host)
    const shadow = host.attachShadow({ mode: 'open' })
    window.audit = {
      shadow,
      overlay: new CollaborationOverlay(shadow, () => {}, { formSession: '{}', taskInput: '本地审计任务' }),
      AnchoredUserQuestionPrompt,
    }
  })
  await page.getByRole('button', { name: '打开 AI 协作', exact: true }).focus()
  await page.keyboard.press('Enter')
  result.checks.firstOpen = await page.evaluate(() => ({
    documentFocus: document.activeElement.tagName,
    shadowFocus: window.audit.shadow.activeElement?.getAttribute('aria-label') ?? null,
    panelVisible: window.audit.shadow.querySelector('[data-maycur-ai-panel]').checkVisibility(),
  }))
  const scriptInput = page.getByRole('textbox', { name: '脚本 JSON', exact: true })
  await scriptInput.focus()
  result.checks.focusStyle = await scriptInput.evaluate(element => ({
    focusVisible: element.matches(':focus-visible'),
    outlineStyle: getComputedStyle(element).outlineStyle,
    outlineWidth: getComputedStyle(element).outlineWidth,
    boxShadow: getComputedStyle(element).boxShadow,
  }))
  await page.getByRole('button', { name: '关闭 AI 协作', exact: true }).focus()
  await page.keyboard.press('Enter')
  result.checks.closeFocus = await page.evaluate(() => ({
    documentFocus: document.activeElement.tagName,
    shadowFocus: window.audit.shadow.activeElement?.getAttribute('aria-label') ?? null,
  }))
  await page.getByRole('button', { name: '打开 AI 协作', exact: true }).click()
  await page.getByRole('button', { name: '开始执行', exact: true }).click()
  await page.evaluate(() => window.audit.overlay.setTaskState('running'))
  await page.getByRole('button', { name: '暂停协作', exact: true }).focus()
  await page.evaluate(() => window.audit.overlay.appendActivity('普通活动消息'))
  result.checks.plainActivityFocus = await page.evaluate(() => window.audit.shadow.activeElement?.getAttribute('aria-label') ?? null)
  await page.evaluate(() => window.audit.overlay.appendActivity('带新统计的活动消息', {
    sequence: 1, engine: 'llm_plan', jevCalls: 0, jevAccepted: 0, jevActions: 0,
    llmRecoverCalls: 0, llmPlanCalls: 1, llmVerifyCalls: 0,
  }))
  result.checks.snapshotActivityFocus = await page.evaluate(() => ({
    documentFocus: document.activeElement.tagName,
    shadowFocus: window.audit.shadow.activeElement?.getAttribute('aria-label') ?? null,
  }))
  await page.evaluate(() => {
    document.getElementById('host-control').focus()
    const { shadow, AnchoredUserQuestionPrompt } = window.audit
    window.audit.prompt = new AnchoredUserQuestionPrompt({
      document, shadowRoot: shadow, resolveTarget: () => undefined, getReservedRects: () => [],
    })
    window.audit.prompt.render({
      type: 'user.question', questionId: 'audit-question', question: '请选择或补充答案',
      options: [{ id: 'first', label: '第一项' }, { id: 'second', label: '第二项' }],
      allowFreeText: true,
    }, () => {})
  })
  result.checks.questionForm = await page.evaluate(() => {
    const form = window.audit.shadow.querySelector('.maycur-ai-question-form')
    const input = form.querySelector('textarea')
    return {
      hidden: form.hidden, display: getComputedStyle(form).display,
      inputVisible: input.checkVisibility(),
      ariaLabel: input.getAttribute('aria-label'), labels: input.labels.length,
      placeholder: input.placeholder,
      focus: document.activeElement.id,
    }
  })
  await page.getByRole('button', { name: '补充其他答案', exact: true }).click()
  await page.getByRole('button', { name: '收起补充输入', exact: true }).click()
  result.checks.collapsedFormStillVisible = await page.locator('[data-maycur-ai-question-input]').isVisible()
  result.checks.rafBurst = await page.evaluate(async () => {
    const original = window.requestAnimationFrame.bind(window)
    let requested = 0
    window.requestAnimationFrame = callback => { requested += 1; return original(callback) }
    for (let index = 0; index < 20; index += 1) window.dispatchEvent(new Event('resize'))
    await new Promise(resolve => original(resolve))
    window.requestAnimationFrame = original
    return { events: 20, scheduledCallbacks: requested }
  })
  await page.screenshot({ path: `${output}question-desktop.png`, fullPage: true })
  await page.setViewportSize({ width: 320, height: 640 })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  result.checks.narrowQuestion = await page.locator('[data-maycur-ai-question-layer]').evaluate(element => ({
    clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,
    rect: element.getBoundingClientRect().toJSON(),
  }))
  await page.screenshot({ path: `${output}question-320.png`, fullPage: true })
  await page.evaluate(() => {
    window.audit.prompt.destroy()
    const dialog = document.createElement('dialog')
    dialog.id = 'native-host-modal'
    const input = document.createElement('input')
    input.setAttribute('aria-label', '宿主模态框输入')
    dialog.append(input)
    document.body.append(dialog)
    dialog.showModal()
    const { shadow, AnchoredUserQuestionPrompt } = window.audit
    window.audit.prompt = new AnchoredUserQuestionPrompt({
      document, shadowRoot: shadow, resolveTarget: () => undefined, getReservedRects: () => [],
    })
    window.audit.prompt.render({
      type: 'user.question', questionId: 'audit-modal-question', question: '请补充答案',
      options: [], allowFreeText: true,
    }, () => {})
  })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
  result.checks.nativeHostModal = await page.evaluate(() => {
    const input = window.audit.shadow.querySelector('[data-maycur-ai-question-input]')
    input.focus()
    return {
      modal: document.getElementById('native-host-modal').matches(':modal'),
      popoverOpen: document.getElementById('audit-runtime').matches(':popover-open'),
      questionVisible: input.checkVisibility(),
      questionCanFocus: window.audit.shadow.activeElement === input,
      documentFocus: document.activeElement.outerHTML,
    }
  })
  await page.screenshot({ path: `${output}native-host-modal.png`, fullPage: true })
  await page.goto(`${origin}/?fixture=baseline&adapter=off`)
  await page.getByRole('button', { name: '添加费用明细', exact: true }).click()
  result.checks.baselineDialog = await page.locator('dialog').evaluate(element => ({
    open: element.open, modal: element.matches(':modal'),
    ariaModal: element.getAttribute('aria-modal'),
    rect: element.getBoundingClientRect().toJSON(),
    viewportHeight: innerHeight,
    backgroundInert: document.querySelector('input[name="title"]').inert,
  }))
  await page.getByRole('textbox', { name: '报销标题', exact: true, includeHidden: true }).focus()
  result.checks.backgroundCanFocus = await page.locator('input[name="title"]').evaluate(element => document.activeElement === element)
  await page.keyboard.press('Escape')
  result.checks.dialogSurvivesEscape = await page.locator('dialog').count()
  await page.screenshot({ path: `${output}baseline-dialog-320.png`, fullPage: true })
  assert.equal(result.checks.plainActivityFocus, '暂停协作')
  assert.equal(result.checks.questionForm.hidden, true)
  assert.equal(result.checks.questionForm.display, 'grid')
  assert.equal(result.checks.questionForm.inputVisible, true)
  assert.equal(result.checks.focusStyle.focusVisible, true)
  assert.equal(result.checks.focusStyle.outlineStyle, 'none')
  assert.equal(result.checks.baselineDialog.modal, false)
  assert.equal(result.checks.backgroundCanFocus, true)
  assert.equal(result.checks.nativeHostModal.modal, true)
  assert.equal(result.checks.nativeHostModal.questionCanFocus, false)
  result.reproductionAssertions = 'passed'
} catch (error) {
  result.errors.push(error.stack ?? String(error))
  process.exitCode = 1
} finally {
  result.finishedAt = new Date().toISOString()
  await writeFile(`${output}browser-probe.json`, `${JSON.stringify(result, null, 2)}\n`)
  await browser?.close()
  await server.close()
  console.log(JSON.stringify({ ...result, output, hashes: `${files.length} source/config hashes saved` }, null, 2))
}
