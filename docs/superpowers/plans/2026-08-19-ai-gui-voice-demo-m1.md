# AI + GUI Voice Demo M1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create an independent TypeScript demo that proves a confirmed expense FormSession can drive a host form through AgentCore → remote page tools → PageController, while final submission remains a user action.

**Architecture:** Create a sibling repository at `/Users/jianghongjian/Workspace/Code/Maycur/ai-gui-voice-demo`; it does not modify or import production `js-sdk`, `front`, or `aix-py`. The host form owns the DOM and embeds a same-origin Agent iframe. The iframe consumes the AgentCore POST response stream, relays typed requests to the host through `postMessage`, and POSTs typed results back. AgentCore is the sole LangChain `createAgent` loop.

**Tech Stack:** Node.js 20+, TypeScript, React, Vite, LangChain JS `createAgent`, `@langchain/openai`, Zod, `@page-agent/page-controller@1.12.2`, Vitest, Playwright, npm.

---

## Repository map

```text
/Users/jianghongjian/Workspace/Code/Maycur/ai-gui-voice-demo/
├── fixtures/form-session.json
├── src/
│   ├── shared/protocol.ts
│   ├── server/{tool-gateway.ts,agent.ts,server.ts}
│   └── web/
│       ├── {main.tsx,agent-frame.tsx}
│       ├── host-form/{ExpenseForm.tsx,expense-form.css}
│       ├── agent-ui/AgentPanel.tsx
│       └── sdk-runtime/PageRuntime.ts
├── tests/{protocol,tool-gateway,page-runtime,agent}.test.ts
├── tests/e2e/expense-flow.spec.ts
├── {index,agent}.html
├── {vite,vitest,playwright}.config.ts
├── package.json
└── README.md
```

M1 must not create an Adapter package, voice module, persistent store, cancellation protocol, Overlay, cross-document runtime, or generic plugin interface.

### Task 1: Scaffold the isolated repository

**Files:**

- Create: every root configuration file and web entry listed in the repository map.

- [ ] **Step 1: Create the sibling repository.**

```bash
mkdir -p /Users/jianghongjian/Workspace/Code/Maycur/ai-gui-voice-demo
cd /Users/jianghongjian/Workspace/Code/Maycur/ai-gui-voice-demo
git init
```

- [ ] **Step 2: Add the minimal package manifest.**

```json
{
  "name": "ai-gui-voice-demo",
  "private": true,
  "type": "module",
  "scripts": {
    "dev:web": "vite --host 127.0.0.1",
    "dev:server": "tsx src/server/server.ts",
    "build": "tsc --noEmit && vite build",
    "test": "vitest run",
    "test:e2e": "playwright test"
  },
  "dependencies": {
    "@langchain/core": "^1.0.0",
    "@langchain/openai": "^1.0.0",
    "@page-agent/page-controller": "1.12.2",
    "langchain": "^1.0.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "zod": "^4.0.0"
  },
  "devDependencies": {
    "@playwright/test": "^1.55.0",
    "@types/node": "^22.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^5.0.0",
    "tsx": "^4.0.0",
    "typescript": "^5.0.0",
    "vite": "^7.0.0",
    "vitest": "^3.0.0"
  }
}
```

- [ ] **Step 3: Install and verify the fixed browser-only PageController dependency.**

Run:

```bash
npm install
npm ls @page-agent/page-controller
```

Expected: npm resolves exactly `@page-agent/page-controller@1.12.2`. This package reads `window` at module load and therefore must not be imported directly by the Node AgentCore. Task 4 verifies the `PageController` export and browser behavior inside the Vite/Playwright runtime; if its type names differ from research, adjust only that local runtime wrapper. Raw indexes must never enter the shared protocol.

- [ ] **Step 4: Add strict configuration.**

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "skipLibCheck": true,
    "types": ["node", "vitest/globals"]
  },
  "include": ["src", "tests", "*.config.ts"]
}
```

`vite.config.ts`:

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: { rollupOptions: { input: { host: 'index.html', agent: 'agent.html' } } },
})
```

`vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { environment: 'node', include: ['tests/**/*.test.ts'] } })
```

`playwright.config.ts`:

```ts
import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: 'http://127.0.0.1:5173' },
  webServer: { command: 'npm run dev:web', url: 'http://127.0.0.1:5173', reuseExistingServer: !process.env.CI },
})
```

- [ ] **Step 5: Add two HTML entries and visible smoke components.**

`index.html` mounts `src/web/main.tsx`; `agent.html` mounts `src/web/agent-frame.tsx`. Render an `ExpenseForm` with an `h1` named `费用报销单`; render an `AgentPanel` with an `h1` named `AI 协作` in `<iframe title="AI 协作" src="/agent.html" />`.

- [ ] **Step 6: Verify and commit.**

Run: `npm run build`

Expected: exit 0.

```bash
git add .
git commit -m "chore: scaffold ai gui voice demo"
```

### Task 2: Establish the executable shared protocol

**Files:**

- Create: `src/shared/protocol.ts`
- Create: `fixtures/form-session.json`
- Test: `tests/protocol.test.ts`

- [ ] **Step 1: Write a failing discriminated-message test.**

```ts
import { expect, it } from 'vitest'
import { toolMessageSchema } from '../src/shared/protocol.js'

it('accepts an execute request with a versioned temporary handle', () => {
  const value = toolMessageSchema.parse({
    protocolVersion: 1, sessionId: 's-1', requestId: 'r-1',
    type: 'page.execute.request',
    payload: { action: { type: 'input', target: {
      documentId: 'doc-1', observationId: 'obs-1', pageRevision: 2, elementId: 'e-3',
    }, value: '上海客户交流差旅报销' } },
  })
  expect(value.type).toBe('page.execute.request')
})

it('rejects a payload for the wrong message type', () => {
  expect(() => toolMessageSchema.parse({
    protocolVersion: 1, sessionId: 's-1', requestId: 'r-1',
    type: 'page.execute.request', payload: { observation: {} },
  })).toThrow()
})
```

- [ ] **Step 2: Run the test and verify it fails.**

Run: `npm test -- tests/protocol.test.ts`

Expected: FAIL because the protocol module does not exist.

- [ ] **Step 3: Implement Zod schemas and export inferred types.**

Create schemas for `FormSession`, `SourceRef`, `SubformValue`, `ElementHandle`, `PageObservation`, `PageAction`, `PageObserveResult`, and `PageActionResult`. Do not hand-write duplicate TypeScript interfaces.

The four message branches must be a single `z.discriminatedUnion('type', ...)`:

```ts
const envelopeSchema = z.object({
  protocolVersion: z.literal(1),
  sessionId: z.string().min(1),
  requestId: z.string().min(1),
})

export const toolMessageSchema = z.discriminatedUnion('type', [
  envelopeSchema.extend({ type: z.literal('page.observe.request'), payload: z.object({}).strict() }),
  envelopeSchema.extend({ type: z.literal('page.observe.result'), payload: z.object({ result: pageObserveResultSchema }) }),
  envelopeSchema.extend({ type: z.literal('page.execute.request'), payload: z.object({ action: pageActionSchema }) }),
  envelopeSchema.extend({ type: z.literal('page.execute.result'), payload: z.object({ result: pageActionResultSchema }) }),
])
```

`PageObserveResult` has only `{ status: 'succeeded', observation }` and `{ status: 'failed', message, observation: null }`. `PageActionResult` must require an Observation for `succeeded`, `failed`, `stale`, and `blocked`; only `uncertain` may use `null`.

- [ ] **Step 4: Add the confirmed session fixture.**

Use `demo-expense-001`, revision `1`, platform `maycur-demo`, and the approved five main values. Add two `expense_details` rows: `traffic-001` (2026-08-12, 268, 高铁票) and `meal-001` (2026-08-13, 186, 客户工作餐). All values have `assurance: "verified"` and source label `发票 / MCP`.

- [ ] **Step 5: Verify and commit.**

Run:

```bash
npm test -- tests/protocol.test.ts
npm run build
git add src/shared/protocol.ts fixtures/form-session.json tests/protocol.test.ts
git commit -m "feat: add validated page tool protocol"
```

Expected: both tests/build exit 0.

### Task 3: Implement the minimal Client Tool Gateway

**Files:**

- Create: `src/server/tool-gateway.ts`
- Test: `tests/tool-gateway.test.ts`

- [ ] **Step 1: Write failing matching and timeout tests.**

```ts
import { expect, it, vi } from 'vitest'
import { ClientToolGateway } from '../src/server/tool-gateway.js'

it('cleans a timed-out request', async () => {
  vi.useFakeTimers()
  const gateway = new ClientToolGateway(100)
  const pending = gateway.request('s-1', { type: 'page.observe.request', payload: {} })
  await vi.advanceTimersByTimeAsync(101)
  await expect(pending).rejects.toThrow('Tool request timed out')
  expect(gateway.pendingCount()).toBe(0)
})
```

Add a second test that calls `drain('s-1')`, returns a matching `page.observe.result`, and asserts the pending Promise resolves. Include a different request id first and assert it is rejected/ignored.

- [ ] **Step 2: Verify the failing import.**

Run: `npm test -- tests/tool-gateway.test.ts`

Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement the smallest gateway.**

Implement `request(sessionId, command)`, `drain(sessionId)`, `resolve(message)`, and `pendingCount()`. `request` uses `crypto.randomUUID()`, creates one Promise and one timeout, and enqueues a Zod-validated ToolMessage. `resolve` validates the result, matches both session and request id, clears its timer, and returns `true`. Timeouts delete the entry before rejecting `new Error('Tool request timed out')`; unknown or late results return `false`.

Do not add cancellation, reconnection, database storage, or duplicate-result tracking.

- [ ] **Step 4: Verify and commit.**

```bash
npm test -- tests/tool-gateway.test.ts
git add src/server/tool-gateway.ts tests/tool-gateway.test.ts
git commit -m "feat: add in-memory client tool gateway"
```

Expected: PASS.

### Task 4: Build the generic page runtime and controlled expense form

**Files:**

- Modify: `src/web/host-form/ExpenseForm.tsx`
- Create: `src/web/host-form/expense-form.css`
- Create: `src/web/sdk-runtime/PageRuntime.ts`
- Test: `tests/page-runtime.test.ts`

- [ ] **Step 1: Write a failing Safety Gateway test.**

```ts
import { expect, it } from 'vitest'
import { PageRuntime } from '../src/web/sdk-runtime/PageRuntime.js'

it('blocks a submit-like click without invoking PageController', async () => {
  const controller = {
    getBrowserState: async () => '<button data-index="1">提交</button>',
    clickElement: async () => { throw new Error('must not click') },
  }
  const runtime = new PageRuntime(controller)
  const observation = await runtime.observe()
  const target = observation.elements.find((item) => item.name === '提交')!
  await expect(runtime.execute({ type: 'click', target: target.handle }))
    .resolves.toMatchObject({ status: 'blocked' })
})
```

- [ ] **Step 2: Verify the failing import.**

Run: `npm test -- tests/page-runtime.test.ts`

Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement the controlled form.**

Use labelled native controls for `报销标题`, `法人实体`, `费用承担部门`, `项目`, and `币种`; a button named `添加费用明细`; and one same-document `role="dialog"` Modal named `费用明细`. The Modal has labelled `类型`, `日期`, `金额`, `说明` controls and `保存明细`. Display saved rows in the main form.

A native `type="submit"` button named `提交报销单` only sets local submitted state from the form submit handler. No action must navigate or call an API.

- [ ] **Step 4: Implement PageRuntime with temporary handles.**

The constructor accepts only the PageController methods verified in Task 1: browser-state, click, input, native-select, and scroll. Each `observe()` increments `pageRevision`, calls controller observation, maps its current interactive indexes to opaque `ElementHandle` values, and replaces the private index map.

`execute(action)` must:

1. Return `stale` plus a fresh Observation if document, observation, or revision differs.
2. Return `blocked` plus a fresh Observation for click names containing `提交`, `审批`, `付款`, `删除`, or `发送`, without calling PageController.
3. Invoke only current mapped click/input/select/scroll primitives.
4. Re-observe before returning `succeeded`.
5. Return `failed` plus fresh Observation only when no mutation has been dispatched; return `uncertain` and `observation: null` when a dispatched controller call throws.

Raw PageController numeric indexes stay in the private map and never cross `postMessage`.

- [ ] **Step 5: Add stale and uncertain tests.**

Call `observe()` twice then execute the first handle; assert `stale`. Make `inputText` reject after invocation; assert `uncertain` with `null` observation.

- [ ] **Step 6: Verify and commit.**

```bash
npm test -- tests/page-runtime.test.ts
npm run build
git add src/web/host-form src/web/sdk-runtime/PageRuntime.ts tests/page-runtime.test.ts
git commit -m "feat: add generic page runtime and expense form"
```

Expected: both commands exit 0.

### Task 5: Bridge host and iframe without weakening origin checks

**Files:**

- Modify: `src/web/main.tsx`
- Modify: `src/web/agent-frame.tsx`
- Modify: `src/web/agent-ui/AgentPanel.tsx`
- Test: `tests/e2e/expense-flow.spec.ts`

- [ ] **Step 1: Write a failing cross-origin rejection test.**

```ts
import { expect, test } from '@playwright/test'

test('does not process a message from another origin', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => window.postMessage({ type: 'page.observe.request' }, 'https://invalid.example'))
  await expect(page.getByText('AI 协作')).toBeVisible()
  await expect(page.getByText('非法消息已拒绝')).toHaveCount(0)
})
```

- [ ] **Step 2: Implement the host relay.**

After the host iframe mounts, listen for messages only when:

```ts
event.origin === window.location.origin &&
event.source === iframe.contentWindow &&
event.data.sessionId === activeSessionId &&
toolMessageSchema.safeParse(event.data).success
```

For `page.observe.request`, call `runtime.observe()`; for `page.execute.request`, call `runtime.execute()`. Return its matching result only through `iframe.contentWindow.postMessage(message, window.location.origin)`. Never use target origin `'*'`.

- [ ] **Step 3: Implement the iframe bridge and timeline.**

`AgentPanel` has a `开始填写` button. It POSTs the JSON fixture to `http://127.0.0.1:8000/api/sessions/demo-expense-001/runs`, consumes the response using `TextDecoderStream`, validates every `data:` event, relays `tool.request` to `window.parent`, and POSTs valid resulting ToolMessages to `/api/sessions/:sessionId/tool-results`.

The iframe validates `event.origin === window.location.origin`, `event.source === window.parent`, and that each result has the active session id plus the request id currently awaiting a result. Display `task.started`, `tool.request`, `tool.result`, `task.ready_for_submit`, and `task.failed` as a text timeline. Do not use browser `EventSource` because the run endpoint is POST-response streaming.

- [ ] **Step 4: Verify and commit.**

```bash
npm run test:e2e -- --grep "another origin"
git add src/web/main.tsx src/web/agent-frame.tsx src/web/agent-ui/AgentPanel.tsx tests/e2e/expense-flow.spec.ts
git commit -m "feat: bridge iframe tools to page runtime"
```

Expected: PASS, and a valid observation result has opaque handles rather than numeric PageController indexes.

### Task 6: Add AgentCore endpoints and LangChain remote tools

**Files:**

- Create: `src/server/agent.ts`
- Create: `src/server/server.ts`
- Test: `tests/agent.test.ts`

- [ ] **Step 1: Write a failing deterministic-agent test.**

Use the test fake tool-calling model exported by the installed `@langchain/core` version (inspect the installed export before import). Make it issue: observe, fill main fields, add a detail, fill/save row one, add/fill/save row two, click `提交报销单`, final answer. Assert gateway requests occur one at a time; when the submit result is `blocked`, assert no second submit request is generated and the terminal event is `task.ready_for_submit`.

- [ ] **Step 2: Verify the failing test.**

Run: `npm test -- tests/agent.test.ts`

Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement exactly two remote page tools.**

Create `observe_page` and `execute_page_action` with LangChain `tool()` and Zod arguments. Each sends exactly one protocol request through ClientToolGateway and returns only its validated result.

Create the agent with:

```ts
createAgent({ model, tools: [observePage, executePageAction], systemPrompt })
```

The prompt requires: observe before targeting; fill main fields first; open/fill/save one Modal row before the next; never submit/approve/pay/delete/send; re-observe on stale; stop on uncertain; treat blocked submit as `ready_for_submit`.

Default runtime uses `ChatOpenAI` only when both `OPENAI_API_KEY` and `OPENAI_MODEL` are available. `DEMO_MODEL=scripted` is allowed solely for test/E2E deterministic runs. Do not add provider routing or a fallback model.

- [ ] **Step 4: Implement two POST endpoints with native Node HTTP.**

Expose:

```text
POST /api/sessions/:sessionId/runs
POST /api/sessions/:sessionId/tool-results
```

The run endpoint validates the JSON body with `formSessionSchema`, sends `Content-Type: text/event-stream`, `Cache-Control: no-cache`, and the explicit CORS header `Access-Control-Allow-Origin: http://127.0.0.1:5173`, then writes events as `data: <JSON>\\n\\n`. For OPTIONS requests, return 204 with `Access-Control-Allow-Methods: POST, OPTIONS` and `Access-Control-Allow-Headers: Content-Type`. Store one `RunContext` in `Map<sessionId, RunContext>`. The result endpoint uses the same restricted CORS header, validates `toolMessageSchema`, calls gateway resolve, returns 204 on success, 400 for invalid input, and 409 for no active session/request.

Set `MAX_AGENT_STEPS = 40`; a gateway timeout or step limit emits `task.failed` and closes the response. These are terminal. Do not implement retry/recovery.

- [ ] **Step 5: Verify and commit.**

```bash
npm test -- tests/agent.test.ts
npm run build
git add src/server/agent.ts src/server/server.ts tests/agent.test.ts
git commit -m "feat: add langchain remote page tools"
```

Expected: PASS, including the no-repeat blocked-submit assertion.

### Task 7: Prove the M1 desktop and responsive-H5 path in Playwright

**Files:**

- Modify: `playwright.config.ts`
- Modify: `tests/e2e/expense-flow.spec.ts`
- Modify: `src/server/agent.ts` only if the scripted test model needs test-only wiring.

- [ ] **Step 1: Write the failing desktop M1 proof.**

```ts
test('fills two details and stops before submission', async ({ page }) => {
  await page.goto('/')
  const frame = page.frameLocator('iframe[title="AI 协作"]')
  await frame.getByRole('button', { name: '开始填写' }).click()
  await expect(page.getByLabel('报销标题')).toHaveValue('上海客户交流差旅报销')
  await expect(page.getByText('高铁票')).toBeVisible()
  await expect(page.getByText('客户工作餐')).toBeVisible()
  await expect(frame.getByText('ready_for_submit')).toBeVisible()
  await expect(page.getByText('已提交报销单')).toHaveCount(0)
})
```

- [ ] **Step 2: Start both local processes for E2E.**

Change Playwright `webServer` to an array: Vite on 5173 and `tsx src/server/server.ts` on 8000 with `DEMO_MODEL=scripted`. This must be test-only; normal `npm run dev:server` continues to require real model configuration.

- [ ] **Step 3: Make the desktop proof pass.**

Run: `npm run test:e2e -- --grep "stops before submission"`

Expected: PASS with timeline sequence `task.started`, alternating tool request/result, then `task.ready_for_submit`.

- [ ] **Step 4: Add and execute the mobile-viewport Modal proof.**

```ts
test('keeps a full-screen detail modal in the same document on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: '添加费用明细' }).click()
  await expect(page.getByRole('dialog', { name: '费用明细' })).toBeVisible()
  await expect(page).toHaveURL('http://127.0.0.1:5173/')
  await page.getByLabel('说明').fill('高铁票')
  await page.getByRole('button', { name: '保存明细' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
```

Run: `npm run test:e2e -- --grep "mobile"`

Expected: PASS. This only proves responsive same-document Modal behavior; it is not WebView or Native Bridge validation.

- [ ] **Step 5: Commit.**

```bash
git add playwright.config.ts tests/e2e/expense-flow.spec.ts src/server/agent.ts
git commit -m "test: cover expense flow and mobile modal"
```

### Task 8: Produce M1 evidence and handoff notes

**Files:**

- Create: `README.md`

- [ ] **Step 1: Add exact local-run and boundary instructions.**

Include:

```bash
npm install
npm run dev:server
npm run dev:web
npm test
npm run test:e2e
```

State: real manual runs require `OPENAI_API_KEY` and `OPENAI_MODEL`; `DEMO_MODEL=scripted` is test-only; submission is user-only; M1 excludes voice, Adapter, real Maycur, WebView, and Native Bridge; blocked submit is expected evidence, never a bypass condition.

- [ ] **Step 2: Run all automated evidence.**

```bash
npm run build
npm test
npm run test:e2e
```

Expected: all commands exit 0; protocol, gateway, runtime, deterministic agent, desktop flow, and mobile Modal coverage pass.

- [ ] **Step 3: Perform one manual real-LLM validation.**

Set the two documented model variables, run both development processes, and press `开始填写`. Record the model name, elapsed time, terminal timeline state, count of completed detail rows, and the first failed layer if it did not reach `ready_for_submit`. Never auto-retry an `uncertain` result.

- [ ] **Step 4: Commit the handoff.**

```bash
git add README.md
git commit -m "docs: add demo run and validation guide"
```

## M1 exit checklist

- [ ] The demo is an independent sibling repository; production projects remain unchanged.
- [ ] Protocol uses discriminated Zod unions; raw controller indexes never cross the bridge.
- [ ] Host and iframe validate origin, source, session, request, and schema.
- [ ] Timeout, stale, blocked, and uncertain are tested; uncertain never auto-retries.
- [ ] AgentCore is the only LLM/agent loop and SDK runtime has no LLM.
- [ ] Desktop flow fills the main form plus two sequential Modal rows.
- [ ] Mobile test proves only same-document responsive Modal behavior.
- [ ] User alone submits the form.

## Deferred after M1

M2a adds candidate selection, field annotations, user takeover, and pause/continue. M2b adds Speech Gateway. M3 is the real-Maycur Generic Runtime Spike. M4 is only entered after a reproducible M3 compatibility failure, then adds the smallest Adapter needed and reruns that Spike.
