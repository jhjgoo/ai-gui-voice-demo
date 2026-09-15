# Anchored User Question Implementation Plan

> **状态（2026-09-15）：** Task 1–7 已实现并通过对应单测与聚焦 E2E；本文件逐步复选框保留历史执行方式，不代表当前待办。2026-09-15 最新全量自动回归：Vitest `478 passed / 2 skipped`，build/build-output 通过，非真实模型 Playwright `123 passed / 4 skipped`，`git diff --check` 通过。剩余 Step 4 人工视觉烟测待用户在本地流程中确认。按约束未创建分支、未提交、未回滚文件。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the approved single-pattern user question interaction as an independent anchored layer that mounts beside the related page component, adapts to viewport space, and keeps the collaboration workbench as a status/history surface.

**Architecture:** `user.question` remains the protocol boundary, but gains an optional `ElementHandle` target plus business option details. Server-side Agent decisions and authorization questions produce that richer payload. In the SDK, `AnchoredUserQuestionPrompt` owns DOM, target highlighting, answer submission, and fallback; `QuestionAnchorLayout` is a pure placement calculator. `CollaborationOverlay` no longer renders questions and only exposes occupied-space rects for overlap avoidance.

**Tech Stack:** TypeScript, Zod, existing WebSocket Runtime Protocol, Shadow DOM, existing PageRuntime controller port, Vitest, Playwright, existing npm scripts.

---

## Product Contract

1. The question layer is independent from the workbench DOM and never becomes a child of the workbench panel.
2. A normal business question anchors beside its related target when a valid target exists.
3. An `action_authorization` question anchors beside the action target, such as the submit button.
4. Desktop placement prefers right, then left, then below the target; all placement avoids the workbench where possible and clamps to the viewport.
5. Viewports at or below 480px use a fixed bottom sheet above the compact workbench.
6. A missing, stale, zero-sized, or disconnected target uses an independent viewport-level prompt. It does not move the question into the workbench.
7. The target has a persistent highlight while the question is active.
8. The layer repositions on viewport resize, page scroll, and DOM mutation.
9. The workbench only reflects status/history. It never renders the question title, options, free-text input, or answer controls.
10. UI copy is business-only. It must not contain A/B/C/D badges, “按 A–D 可选择”, “推荐不是默认提交”, or the low-risk footer from the HTML prototype.
11. Recommended business options appear first with their reason. More than one secondary option is collapsed behind a disclosure. Exactly two options are both displayed directly.
12. Authorization uses warning styling, puts the safe choice first, and displays both choices directly.

## Non-Negotiable Workspace Constraints

- Preserve all existing unrelated uncommitted changes.
- Do not create a branch, commit, or roll back files.
- Prefix local shell commands with `rtk`.
- Make file edits only with `apply_patch`.
- The final production chain must be exercised with unit tests and Playwright, not only with the HTML prototype.

## Current Implementation Facts

- `src/shared/runtime-protocol.ts` already has `elementHandleSchema` imported and uses it for `candidate.request`.
- `RuntimeUserQuestion` in `src/server/agent.ts` currently supports only option `id` and `label`.
- `ask_user` in `src/server/agent.ts` currently has no `target` or option metadata.
- `src/shared/agent-decision.ts` uses a flat, provider-safe wire schema; all object fields are required.
- `requestAuthorization(...)` currently generates “确认执行 / 取消” in that order.
- `src/web/sdk-runtime/iife-entry.ts` routes `user.question` into `CollaborationOverlay.renderUserQuestion`.
- `CollaborationOverlay` currently renders `UserQuestionPrompt` only when expanded.
- `PageRuntime.highlight(target)` exists, but repeated highlight calls are not suitable for scroll/resize repositioning because they scroll the host element.
- The accepted visual prototype is `/Users/jianghongjian/Workspace/Code/Maycur/ai-gui-voice-demo/collaboration-preview.html`.

---

### Task 1: Extend the question protocol and server model

**Files:**
- Modify: `src/shared/runtime-protocol.ts`
- Modify: `src/server/agent.ts`
- Test: `tests/runtime-protocol.test.ts`
- Test: `tests/agent.test.ts`

#### Interface

```ts
export type RuntimeUserQuestionOption = {
  id: string
  label: string
  description?: string
  recommended?: boolean
}

export type RuntimeUserQuestion = {
  questionId: string
  question: string
  options: RuntimeUserQuestionOption[]
  allowFreeText: boolean
  purpose?: 'input' | 'action_authorization'
  target?: ElementHandle
}
```

- [ ] **Step 1: Write protocol RED tests**

Add this test near the existing explicit Agent question test in `tests/runtime-protocol.test.ts`:

```ts
it('accepts an anchored question with business option metadata', () => {
  expect(coreToSdkMessageSchema.parse({
    ...envelope,
    messageId: 'question-anchor',
    type: 'user.question',
    sessionId: 'session-1',
    questionId: 'project',
    question: '这笔差旅费应归属哪个项目？',
    options: [{
      id: 'shanghai',
      label: '上海客户交流',
      description: '客户、城市和费用类型与最近 3 笔一致',
      recommended: true,
    }],
    allowFreeText: true,
    purpose: 'input',
    target: {
      documentId: 'document-1',
      observationId: 'observation-1',
      pageRevision: 2,
      elementId: 'project',
    },
  })).toMatchObject({
    type: 'user.question',
    options: [{
      id: 'shanghai',
      recommended: true,
      description: '客户、城市和费用类型与最近 3 笔一致',
    }],
    target: {
      elementId: 'project',
      pageRevision: 2,
    },
  })
})

it('rejects an invalid anchored question target', () => {
  expect(() => coreToSdkMessageSchema.parse({
    ...envelope,
    messageId: 'question-invalid-anchor',
    type: 'user.question',
    sessionId: 'session-1',
    questionId: 'project',
    question: '这笔差旅费应归属哪个项目？',
    options: [],
    allowFreeText: true,
    target: {
      documentId: 'document-1',
      observationId: 'observation-1',
      pageRevision: -1,
      elementId: 'project',
    },
  })).toThrow()
})
```

- [ ] **Step 2: Run protocol RED**

Run:

```bash
rtk npm test -- tests/runtime-protocol.test.ts
```

Expected: the two new tests fail because `target`, `description`, and `recommended` are rejected as unknown fields.

- [ ] **Step 3: Extend the runtime protocol**

In `src/shared/runtime-protocol.ts`, add this schema near `candidate.request`:

```ts
const userQuestionOptionSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().min(1).max(160),
  description: z.string().min(1).max(240).optional(),
  recommended: z.boolean().optional(),
}).strict()
```

Replace the `user.question` option schema with:

```ts
options: z.array(userQuestionOptionSchema).max(6),
target: elementHandleSchema.strict().optional(),
```

Keep `candidate.request` unchanged.

- [ ] **Step 4: Run protocol GREEN**

Run:

```bash
rtk npm test -- tests/runtime-protocol.test.ts
```

Expected: all tests in the file pass.

- [ ] **Step 5: Write server sanitization and authorization RED tests**

Extend the existing sanitizer test in `tests/agent.test.ts`:

```ts
it('normalizes anchored question options and keeps only the first recommendation', () => {
  expect(sanitizeRuntimeUserQuestion({
    questionId: 'project',
    question: '这笔差旅费应归属哪个项目？',
    options: [
      { id: 'beijing', label: '北京客户交流', description: '  ' },
      { id: 'shanghai', label: '上海客户交流', description: '与最近 3 笔费用一致', recommended: true },
      { id: 'east', label: '华东区域市场活动', description: '活动预算 MKT-EA-2026-091', recommended: true },
    ],
    allowFreeText: true,
    target: {
      documentId: 'document-1',
      observationId: 'observation-1',
      pageRevision: 2,
      elementId: 'project',
    },
  })).toEqual({
    questionId: 'project',
    question: '这笔差旅费应归属哪个项目？',
    options: [{
      id: 'shanghai',
      label: '上海客户交流',
      description: '与最近 3 笔费用一致',
      recommended: true,
    }, {
      id: 'beijing',
      label: '北京客户交流',
    }],
    allowFreeText: true,
    target: {
      documentId: 'document-1',
      observationId: 'observation-1',
      pageRevision: 2,
      elementId: 'project',
    },
  })
})
```

Update the existing authorization assertion in `tests/agent.test.ts` to:

```ts
expect(questions[0]).toMatchObject({
  purpose: 'action_authorization',
  question: '是否点击「提交报销单」？',
  target: submit.handle,
  options: [
    {
      id: 'cancel',
      label: '暂不提交',
      description: '保留当前内容，AI 不执行该动作',
      recommended: true,
    },
    {
      id: 'authorize',
      label: '确认提交',
      description: 'AI 将点击该按钮一次',
    },
  ],
})
```

- [ ] **Step 6: Run server RED**

Run:

```bash
rtk npm test -- tests/agent.test.ts -t "anchored question"
rtk npm test -- tests/agent.test.ts -t "authorization-required page result"
```

Expected: both selections fail on the new target/metadata assertions.

- [ ] **Step 7: Implement the server model and sanitizer**

In `src/server/agent.ts`, replace `RuntimeUserQuestion` with:

```ts
export type RuntimeUserQuestion = {
  questionId: string
  question: string
  options: Array<{
    id: string
    label: string
    description?: string
    recommended?: boolean
  }>
  allowFreeText: boolean
  purpose?: 'input' | 'action_authorization'
  target?: ElementHandle
}
```

Import `ElementHandle` from `../shared/page-protocol.js`.

Replace `sanitizeRuntimeUserQuestion` with:

```ts
export const sanitizeRuntimeUserQuestion = (question: RuntimeUserQuestion): RuntimeUserQuestion => {
  const seenLabels = new Set<string>()
  let recommendationUsed = false
  const options = question.options
    .map((option) => ({
      id: option.id.trim(),
      label: option.label.trim(),
      description: option.description?.trim() || undefined,
      recommended: option.recommended === true,
    }))
    .filter((option) => {
      const key = option.label.toLocaleLowerCase()
      if (!option.id || isActionMetaOption(option.label) || seenLabels.has(key)) return false
      seenLabels.add(key)
      return true
    })
    .map((option) => {
      if (!option.recommended || recommendationUsed) return { ...option, recommended: false }
      recommendationUsed = true
      return option
    })
    .sort((a, b) => Number(b.recommended) - Number(a.recommended))
  return {
    ...question,
    options,
    allowFreeText: question.allowFreeText || options.length === 0,
  }
}
```

Stable secondary order is retained because `Array.prototype.sort` is stable for equal recommendations.

- [ ] **Step 8: Extend the `ask_user` tool schema**

In the `ask_user` tool schema, use:

```ts
target: elementHandleSchema.strict().optional(),
options: z.array(z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(160),
  description: z.string().trim().max(240).optional(),
  recommended: z.boolean().optional(),
}).strict()).max(6),
```

Update the tool description to include this exact behavior sentence:

```text
需要锚定到页面控件时提供 target；options 可用 description 说明业务理由，最多一个 recommended，推荐答案必须是可直接采纳的业务答案。
```

Do not add UI shortcut or risk-footer instructions to the tool description.

- [ ] **Step 9: Generate authorization business options and target**

In `requestAuthorization(...)`, derive:

```ts
const actionTarget = 'target' in action && action.target ? action.target : undefined
const authorizationActionDescription = action.type === 'click'
  ? 'AI 将点击该按钮一次'
  : 'AI 将执行该操作一次'
```

Use this question:

```ts
const question: RuntimeUserQuestion = {
  questionId,
  question: AgentCore.authorizationQuestionText(authorization.target, authorization.actionType),
  options: [
    { id: 'cancel', label: '暂不提交', description: '保留当前内容，AI 不执行该动作', recommended: true },
    { id: 'authorize', label: '确认提交', description: authorizationActionDescription },
  ],
  allowFreeText: false,
  purpose: 'action_authorization',
  ...(actionTarget ? { target: actionTarget } : {}),
}
```

- [ ] **Step 10: Run Task 1 GREEN**

Run:

```bash
rtk npm test -- tests/runtime-protocol.test.ts tests/agent.test.ts
```

Expected: both files pass. TypeScript may still report later tasks if implementation is executed task-by-task; do not proceed to a build until Task 7.

---

### Task 2: Carry target and option details through structured decisions

**Files:**
- Modify: `src/shared/agent-decision.ts`
- Modify: `src/server/agent.ts`
- Test: `tests/agent-decision.test.ts`
- Test: `tests/agent.test.ts`

#### Interface

The structured output wire remains flat and provider-safe:

```ts
type AgentDecisionWire = {
  // Existing reflection/action fields remain unchanged.
  target: string
  options: Array<{
    id: string
    label: string
    description: string
    recommended: boolean
  }>
}
```

An empty `target` means no anchor. A non-empty target is a model alias resolved through `context.modelAliases`.

- [ ] **Step 1: Write schema and decode RED tests**

In `tests/agent-decision.test.ts`, update the `wireDecision` sentinel to include:

```ts
target: '',
options: [],
```

Add:

```ts
it('decodes anchored question metadata without reintroducing optional wire fields', () => {
  const decision = decodeAgentDecision({
    ...wireDecision,
    kind: 'ask_user',
    actions: [],
    target: 'e1',
    questionId: 'project',
    question: '这笔差旅费应归属哪个项目？',
    options: [{
      id: 'shanghai',
      label: '上海客户交流',
      description: '与最近 3 笔费用一致',
      recommended: true,
    }],
    allowFreeText: true,
  })

  expect(decision).toMatchObject({
    kind: 'ask_user',
    target: 'e1',
    options: [{
      id: 'shanghai',
      label: '上海客户交流',
      description: '与最近 3 笔费用一致',
      recommended: true,
    }],
  })

  const schema = z.toJSONSchema(agentDecisionWireSchema) as Record<string, unknown>
  const optionSchema = wireSchemaObjects(schema)
    .find((object) => Object.keys(object.properties ?? {}).join(',') === 'id,label,description,recommended')
  expect(optionSchema?.required).toEqual(['id', 'label', 'description', 'recommended'])
  expect(schema).toMatchObject({ properties: { target: { type: 'string' } } })
})
```

Import `z` from `zod` if it is not already imported by the test.

- [ ] **Step 2: Run decision RED**

Run:

```bash
rtk npm test -- tests/agent-decision.test.ts
```

Expected: new test fails because `target`, `description`, and `recommended` are unknown.

- [ ] **Step 3: Extend both decision schemas**

In `src/shared/agent-decision.ts`:

```ts
const decisionOptionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(160),
  description: z.string().trim().max(240).optional(),
  recommended: z.boolean().optional(),
}).strict()
```

Add to `agentDecisionSchema`:

```ts
target: modelTargetSchema.optional(),
```

Add to `decisionOptionWireSchema`:

```ts
description: z.string(),
recommended: z.boolean(),
```

Add to `agentDecisionWireSchema`:

```ts
target: z.string(),
```

`decodeAgentDecision` already spreads the wire fields into `agentDecisionSchema.parse`; verify that result and do not manually drop option metadata.

- [ ] **Step 4: Resolve structured ask-user targets**

Add near `resolveModelAction` in `src/server/agent.ts`:

```ts
const resolveQuestionTarget = (
  context: RunContext,
  target: AskUserDecision['target'],
): ElementHandle | undefined => {
  if (!target) return undefined
  if (typeof target !== 'string') return target
  const resolved = context.modelAliases.get(target)
  if (!resolved) throw new TerminalAgentError(`模型返回了过期或不存在的问题元素：${target}`)
  return resolved
}
```

Import the `AskUserDecision` type from `../shared/agent-decision.js`.

In `compileDecision`, compute before constructing the `ask_user` args:

```ts
const questionTarget = decision.kind === 'ask_user'
  ? resolveQuestionTarget(context, decision.target)
  : undefined
```

Include it as:

```ts
...(questionTarget ? { target: questionTarget } : {}),
```

- [ ] **Step 5: Write an Agent-loop RED test before Step 4 implementation if executing strict TDD**

In `tests/agent.test.ts`, add a structured model response whose `target` is the projected alias for the observed `Title` element and whose options contain description/recommended. Assert the captured `askUser` question receives the resolved `ElementHandle` and metadata. Reuse the existing structured wire decision fixture and `primeAgentContext(context, current)` pattern from the city-batch test.

Required assertion:

```ts
expect(questions[0]).toMatchObject({
  questionId: 'title',
  target: current.elements[0]!.handle,
  options: [{
    id: 'marketing',
    label: '市场活动费用',
    description: '页面上下文显示该费用用于市场活动',
    recommended: true,
  }],
})
```

- [ ] **Step 6: Run decision and Agent GREEN**

Run:

```bash
rtk npm test -- tests/agent-decision.test.ts tests/agent.test.ts
```

Expected: all tests pass and no existing wire sentinel fixture is missing the new required fields.

---

### Task 3: Create the pure adaptive placement calculator

**Files:**
- Create: `src/web/sdk-runtime/QuestionAnchorLayout.ts`
- Test: `tests/question-anchor-layout.test.ts`

#### Interface

```ts
export type LayoutRect = {
  top: number
  left: number
  width: number
  height: number
}

export type QuestionPlacementMode = 'right' | 'left' | 'below' | 'viewport-bottom'

export type QuestionPlacement = {
  mode: QuestionPlacementMode
  left: number
  top: number
  width: number
  height: number
}

export function calculateQuestionPlacement(input: {
  target?: LayoutRect
  prompt: { width: number; height: number }
  viewport: { width: number; height: number }
  margin?: number
  reserved?: LayoutRect[]
}): QuestionPlacement
```

- [ ] **Step 1: Write all placement RED tests**

Create `tests/question-anchor-layout.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { calculateQuestionPlacement, type LayoutRect } from '../src/web/sdk-runtime/QuestionAnchorLayout.js'

const rect = (left: number, top: number, width: number, height: number): LayoutRect => ({
  left, top, width, height,
})

describe('calculateQuestionPlacement', () => {
  it('prefers the right side when it fits', () => {
    expect(calculateQuestionPlacement({
      target: rect(100, 100, 160, 32),
      prompt: { width: 340, height: 220 },
      viewport: { width: 800, height: 600 },
    })).toEqual({ mode: 'right', left: 274, top: 6, width: 340, height: 220 })
  })

  it('uses the left side when the right side overflows', () => {
    expect(calculateQuestionPlacement({
      target: rect(620, 100, 160, 32),
      prompt: { width: 340, height: 220 },
      viewport: { width: 800, height: 600 },
    })).toEqual({ mode: 'left', left: 266, top: 6, width: 340, height: 220 })
  })

  it('uses below when neither side fits', () => {
    expect(calculateQuestionPlacement({
      target: rect(220, 80, 360, 32),
      prompt: { width: 340, height: 180 },
      viewport: { width: 760, height: 600 },
    })).toEqual({ mode: 'below', left: 220, top: 126, width: 340, height: 180 })
  })

  it('uses a bottom sheet on mobile', () => {
    expect(calculateQuestionPlacement({
      target: rect(20, 80, 200, 32),
      prompt: { width: 340, height: 260 },
      viewport: { width: 390, height: 844 },
      reserved: [rect(10, 724, 370, 110)],
    })).toEqual({ mode: 'viewport-bottom', left: 10, top: 444, width: 370, height: 260 })
  })

  it('falls back when the target is zero-sized', () => {
    expect(calculateQuestionPlacement({
      target: rect(100, 100, 0, 0),
      prompt: { width: 340, height: 220 },
      viewport: { width: 800, height: 600 },
    }).mode).toBe('viewport-bottom')
  })

  it('avoids a desktop workbench rectangle when another placement is available', () => {
    expect(calculateQuestionPlacement({
      target: rect(500, 430, 160, 32),
      prompt: { width: 340, height: 180 },
      viewport: { width: 900, height: 600 },
      reserved: [rect(520, 404, 364, 180)],
    }).mode).toBe('left')
  })
})
```

- [ ] **Step 2: Run layout RED**

Run:

```bash
rtk npm test -- tests/question-anchor-layout.test.ts
```

Expected: module resolution fails because `QuestionAnchorLayout.ts` does not exist.

- [ ] **Step 3: Implement the pure calculator**

Create `src/web/sdk-runtime/QuestionAnchorLayout.ts`:

```ts
export type LayoutRect = {
  top: number
  left: number
  width: number
  height: number
}

export type QuestionPlacementMode = 'right' | 'left' | 'below' | 'viewport-bottom'

export type QuestionPlacement = {
  mode: QuestionPlacementMode
  left: number
  top: number
  width: number
  height: number
}

const right = (rect: LayoutRect): number => rect.left + rect.width
const bottom = (rect: LayoutRect): number => rect.top + rect.height

const intersects = (a: LayoutRect, b: LayoutRect): boolean =>
  a.left < right(b) && right(a) > b.left && a.top < bottom(b) && bottom(a) > b.top

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(Math.max(value, minimum), Math.max(minimum, maximum))

const toRect = (left: number, top: number, width: number, height: number): LayoutRect =>
  ({ left, top, width, height })

export function calculateQuestionPlacement(input: {
  target?: LayoutRect
  prompt: { width: number; height: number }
  viewport: { width: number; height: number }
  margin?: number
  reserved?: LayoutRect[]
}): QuestionPlacement {
  const margin = input.margin ?? 14
  const padding = 16
  const reserved = input.reserved ?? []
  const target = input.target

  if (input.viewport.width <= 480) {
    const width = Math.max(0, input.viewport.width - padding * 2)
    const maxHeight = Math.min(input.prompt.height, Math.round(input.viewport.height * 0.72))
    const reservedBottom = reserved.reduce((value, item) => Math.max(value, bottom(item)), padding)
    const top = clamp(
      input.viewport.height - reservedBottom - margin - maxHeight,
      padding,
      input.viewport.height - padding - maxHeight,
    )
    return { mode: 'viewport-bottom', left: padding, top, width, height: maxHeight }
  }

  if (
    !target ||
    target.width <= 0 ||
    target.height <= 0 ||
    !Number.isFinite(target.left) ||
    !Number.isFinite(target.top)
  ) {
    const width = Math.min(input.prompt.width, input.viewport.width - padding * 2)
    const height = Math.min(input.prompt.height, input.viewport.height - padding * 2)
    const candidate = toRect(padding, input.viewport.height - padding - height, width, height)
    const blocker = reserved.find((item) => intersects(candidate, item))
    const top = blocker
      ? clamp(blocker.top - margin - height, padding, input.viewport.height - padding - height)
      : candidate.top
    return { mode: 'viewport-bottom', left: padding, top, width, height }
  }

  const width = Math.min(input.prompt.width, input.viewport.width - padding * 2)
  const height = Math.min(input.prompt.height, input.viewport.height - padding * 2)
  const centeredTop = target.top + target.height / 2 - height / 2
  const verticalTop = clamp(centeredTop, padding, input.viewport.height - padding - height)

  const candidates: Array<{ mode: 'right' | 'left' | 'below', rect: LayoutRect }> = [
    {
      mode: 'right',
      rect: toRect(right(target) + margin, verticalTop, width, height),
    },
    {
      mode: 'left',
      rect: toRect(target.left - margin - width, verticalTop, width, height),
    },
    {
      mode: 'below',
      rect: toRect(
        clamp(target.left, padding, input.viewport.width - padding - width),
        bottom(target) + margin,
        width,
        height,
      ),
    },
  ]

  const fitsViewport = (rect: LayoutRect): boolean =>
    rect.left >= padding &&
    right(rect) <= input.viewport.width - padding &&
    rect.top >= padding &&
    bottom(rect) <= input.viewport.height - padding

  const available = candidates.find(({ rect }) =>
    fitsViewport(rect) && !reserved.some((item) => intersects(rect, item)),
  )
  if (available) {
    return { mode: available.mode, left: available.rect.left, top: available.rect.top, width, height }
  }

  const fallback = toRect(padding, input.viewport.height - padding - height, width, height)
  const blocker = reserved.find((item) => intersects(fallback, item))
  const top = blocker
    ? clamp(blocker.top - margin - height, padding, input.viewport.height - padding - height)
    : fallback.top
  return { mode: 'viewport-bottom', left: padding, top, width, height }
}
```

- [ ] **Step 4: Run layout GREEN**

Run:

```bash
rtk npm test -- tests/question-anchor-layout.test.ts
```

Expected: all six tests pass.

---

### Task 4: Expose safe target geometry from PageRuntime

**Files:**
- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Test: `tests/page-runtime.test.ts`

#### Interface

Add to `PageControllerPort` with a local geometry type; do not make PageRuntime import the presentation-layer layout module:

```ts
export type TargetRect = {
  top: number
  left: number
  width: number
  height: number
}

getElementRect?(index: number): Promise<TargetRect | undefined>
scrollElementIntoView?(index: number): Promise<boolean>
```

Use an explicit `QuestionTargetRectResult` based on the existing `HighlightResult` shape:

```ts
async getTargetRect(
  target: ElementHandle,
  options: { scrollIntoView?: boolean } = {},
): Promise<HighlightResult>
```

- [ ] **Step 1: Write PageRuntime RED tests**

Add to `tests/page-runtime.test.ts`:

```ts
it('returns target geometry and scrolls only when requested', async () => {
  const scrollElementIntoView = vi.fn(async () => true)
  const targetRect = { top: 40, left: 240, width: 160, height: 32 }
  const runtime = new PageRuntime(controller(
    [{ index: 4, tagName: 'input', accessibleName: '项目', availableActions: ['input'] }],
    {
      scrollElementIntoView,
      getElementRect: async () => targetRect,
    },
  ))
  const observation = await runtime.observe()

  await expect(runtime.getTargetRect(observation.elements[0]!.handle, { scrollIntoView: false }))
    .resolves.toEqual({ status: 'succeeded', message: 'Target geometry resolved', rect: targetRect })
  await expect(runtime.getTargetRect(observation.elements[0]!.handle))
    .resolves.toMatchObject({ status: 'succeeded' })
  expect(scrollElementIntoView).toHaveBeenCalledTimes(1)
})

it('reports stale geometry for an old question target without invoking the controller', async () => {
  const getElementRect = vi.fn(async () => ({ top: 0, left: 0, width: 10, height: 10 }))
  const runtime = new PageRuntime(controller(
    [{ index: 4, tagName: 'input', accessibleName: '项目', availableActions: ['input'] }],
    { getElementRect },
  ))
  const first = await runtime.observe()
  await runtime.observe()

  await expect(runtime.getTargetRect(first.elements[0]!.handle)).resolves.toMatchObject({ status: 'stale' })
  expect(getElementRect).not.toHaveBeenCalled()
})
```

- [ ] **Step 2: Run PageRuntime RED**

Run:

```bash
rtk npm test -- tests/page-runtime.test.ts -t "target geometry"
```

Expected: TypeScript/test failure because `getTargetRect` does not exist.

- [ ] **Step 3: Implement controller methods**

In `SameDocumentController`, add:

```ts
async scrollElementIntoView(index: number): Promise<boolean> {
  const element = this.elementAt(index)
  if (!element) return false
  element.scrollIntoView({ block: 'center', inline: 'nearest' })
  return true
}

async getElementRect(index: number): Promise<{ top: number, left: number, width: number, height: number } | undefined> {
  const element = this.elementAt(index)
  if (!element) return undefined
  const { top, left, width, height } = element.getBoundingClientRect()
  return { top, left, width, height }
}
```

- [ ] **Step 4: Implement PageRuntime method**

In `PageRuntime`, add:

```ts
async getTargetRect(
  target: ElementHandle,
  { scrollIntoView = true }: { scrollIntoView?: boolean } = {},
): Promise<HighlightResult> {
  if (!await this.isCurrent(target)) {
    return { status: 'stale', message: 'Element handle is no longer current' }
  }
  const index = this.indexByElementId.get(target.elementId)
  if (index === undefined) {
    return { status: 'stale', message: 'Element handle is no longer current' }
  }
  if (scrollIntoView && !(await this.controller.scrollElementIntoView?.(index))) {
    return { status: 'failed', message: 'Element cannot be scrolled into view' }
  }
  const rect = await this.controller.getElementRect?.(index)
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return { status: 'failed', message: 'Element has no visible geometry' }
  }
  return { status: 'succeeded', message: 'Target geometry resolved', rect }
}
```

Keep `highlight(target)` unchanged for candidate prompts.

- [ ] **Step 5: Run PageRuntime GREEN**

Run:

```bash
rtk npm test -- tests/page-runtime.test.ts
```

Expected: the full file passes.

---

### Task 5: Build the independent anchored prompt

**Files:**
- Create: `src/web/sdk-runtime/AnchoredUserQuestionPrompt.ts`
- Test: `tests/anchored-user-question-prompt.test.ts`
- Modify: `src/web/sdk-runtime/CollaborationOverlay.ts`
- Delete: `src/web/sdk-runtime/UserQuestionPrompt.ts`

#### Component boundaries

`AnchoredUserQuestionPrompt` receives:

```ts
new AnchoredUserQuestionPrompt({
  document,
  shadowRoot,
  resolveTarget: async (target, options) => HighlightResult,
  getReservedRects: () => LayoutRect[],
})
```

It does not import `RuntimeClient`, `CollaborationOverlay`, or `PageRuntime`.

- [ ] **Step 1: Write option-model RED tests**

Create `tests/anchored-user-question-prompt.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { organizeQuestionOptions } from '../src/web/sdk-runtime/AnchoredUserQuestionPrompt.js'
import type { UserQuestionRequest } from '../src/web/sdk-runtime/AnchoredUserQuestionPrompt.js'

const question = (options: UserQuestionRequest['options']): Pick<UserQuestionRequest, 'options' | 'allowFreeText' | 'purpose'> => ({
  options,
  allowFreeText: true,
  purpose: 'input',
})

describe('organizeQuestionOptions', () => {
  it('puts the recommendation first and collapses multiple secondary options', () => {
    const view = organizeQuestionOptions(question([
      { id: 'beijing', label: '北京客户交流' },
      { id: 'shanghai', label: '上海客户交流', description: '与最近 3 笔费用一致', recommended: true },
      { id: 'east', label: '华东区域市场活动' },
      { id: 'rd', label: '研发协作项目' },
    ]).options)

    expect(view.primary).toMatchObject({ id: 'shanghai', recommended: true })
    expect(view.secondary).toHaveLength(3)
    expect(view.collapsed).toBe(true)
    expect(view.toggleLabel).toBe('查看其他 3 个选项')
  })

  it('shows both authorization choices directly', () => {
    const view = organizeQuestionOptions([
      { id: 'cancel', label: '暂不提交', description: '保留当前内容，AI 不执行该动作', recommended: true },
      { id: 'authorize', label: '确认提交', description: 'AI 将点击该按钮一次' },
    ])

    expect(view.primary.id).toBe('cancel')
    expect(view.secondary).toHaveLength(1)
    expect(view.collapsed).toBe(false)
    expect(view.toggleLabel).toBeUndefined()
  })

  it('does not invent shortcut labels', () => {
    const view = organizeQuestionOptions([
      { id: 'a', label: 'A 项目' },
      { id: 'b', label: 'B 项目' },
      { id: 'c', label: 'C 项目' },
    ])

    expect(JSON.stringify(view)).not.toMatch(/按 A|推荐不是默认|低风险/)
  })
})
```

- [ ] **Step 2: Run component RED**

Run:

```bash
rtk npm test -- tests/anchored-user-question-prompt.test.ts
```

Expected: module resolution fails.

- [ ] **Step 3: Implement the pure option model**

Create `src/web/sdk-runtime/AnchoredUserQuestionPrompt.ts` with:

```ts
import type { RuntimeMessage } from '../../shared/runtime-protocol.js'
import type { ElementHandle } from '../../shared/page-protocol.js'
import type { HighlightResult } from './PageRuntime.js'
import { calculateQuestionPlacement, type LayoutRect } from './QuestionAnchorLayout.js'

export type UserQuestionRequest = Extract<RuntimeMessage, { type: 'user.question' }>
export type UserQuestionAnswer = {
  value: string
  source: 'option' | 'free_text' | 'skip'
  optionId?: string
}

export type QuestionOptionView = NonNullable<UserQuestionRequest['options'][number]>

export type QuestionOptionsView = {
  primary: QuestionOptionView
  secondary: QuestionOptionView[]
  collapsed: boolean
  toggleLabel: string | undefined
}

export const organizeQuestionOptions = (options: QuestionOptionView[]): QuestionOptionsView => {
  const recommendedIndex = options.findIndex((option) => option.recommended)
  const primaryIndex = recommendedIndex >= 0 ? recommendedIndex : 0
  const primary = options[primaryIndex]
  if (!primary) throw new Error('A user question requires at least one choice or free text')
  const secondary = options.filter((_, index) => index !== primaryIndex)
  const collapsed = secondary.length > 1
  return {
    primary,
    secondary,
    collapsed,
    toggleLabel: collapsed ? `查看其他 ${secondary.length} 个选项` : undefined,
  }
}
```

The DOM component then adds:

- one `aside[data-maycur-ai-question-layer="true"]` in `shadowRoot`;
- `role="dialog"`, `aria-modal="false"`, and `aria-labelledby`;
- a persistent `div[data-maycur-ai-question-target="true"]`;
- direct option buttons with `data-maycur-ai-question-option="<id>"`;
- one disclosure for multiple secondary options;
- a collapsible free-text area with a business-neutral placeholder such as `补充其他答案`;
- an answer receipt state that disables controls without adding risk copy;
- `window.addEventListener('resize', ...)`;
- `document.addEventListener('scroll', ..., { capture: true, passive: true })`;
- a `MutationObserver` on `document.body`;
- `destroy()` removing all DOM and listeners.

All host text must be assigned with `textContent`; do not interpolate model strings through `innerHTML`.

- [ ] **Step 4: Add component-level behavior checks as part of the E2E task**

Do not add a browser dependency to Vitest. The unit test locks option grouping and forbidden copy; Task 7 locks real DOM, positioning, transport, and listener cleanup in Chromium.

- [ ] **Step 5: Remove workbench question rendering**

In `CollaborationOverlay.ts`:

1. Remove imports of `UserQuestionPrompt`, `UserQuestionRequest`, and `UserQuestionAnswer`.
2. Remove `userQuestion`, `userQuestionPrompt`, and `renderUserQuestion`.
3. Remove the terminal-state cleanup branches for `userQuestion`.
4. Remove the `userQuestion` render block in `renderPanel`.
5. Add:

```ts
getReservedRects(): Array<{ top: number, left: number, width: number, height: number }> {
  const rect = this.compact ?? this.panel
  if (!rect) return []
  const { top, left, width, height } = rect.getBoundingClientRect()
  if (width <= 0 || height <= 0) return []
  return [{ top, left, width, height }]
}
```

6. Leave compact and expanded status/history behavior otherwise unchanged.

Delete `src/web/sdk-runtime/UserQuestionPrompt.ts`.

- [ ] **Step 6: Run component and overlay tests**

Run:

```bash
rtk npm test -- tests/anchored-user-question-prompt.test.ts tests/collaboration-overlay.test.ts
```

Expected: component tests pass. Existing overlay tests that call `renderUserQuestion` must be removed or rewritten to assert that status is controlled without embedding question content; do not preserve obsolete API tests.

---

### Task 6: Route `user.question` through the anchored layer

**Files:**
- Modify: `src/web/sdk-runtime/iife-entry.ts`
- Test: `tests/e2e/runtime-injection.spec.ts`

- [ ] **Step 1: Route the message independently**

Import:

```ts
import { AnchoredUserQuestionPrompt } from './AnchoredUserQuestionPrompt.js'
```

Add runtime-local state:

```ts
let userQuestionPrompt: AnchoredUserQuestionPrompt | undefined
```

Replace the current `user.question` branch with:

```ts
if (message.type === 'user.question') {
  userQuestionPrompt?.destroy()
  userQuestionPrompt = new AnchoredUserQuestionPrompt({
    document,
    shadowRoot,
    resolveTarget: (target, options) => pageRuntime?.getTargetRect(target, options)
      ?? Promise.resolve({ status: 'stale' as const, message: 'Page runtime is unavailable' }),
    getReservedRects: () => overlay.getReservedRects(),
  })
  userQuestionPrompt.render(message, (answer) => {
    client?.answerUserQuestion(
      message.sessionId,
      message.questionId,
      answer.value,
      answer.source,
      answer.optionId,
    )
  })
  overlay.setTaskState('waiting_user')
  return
}
```

Destroy and clear `userQuestionPrompt` when task status becomes `executing`, `confirmed`, or `resuming`. Do not destroy it on the initial `waiting_user` status because the server emits that after the question.

- [ ] **Step 2: Clean up on runtime teardown**

In both `releaseClient()` and `handle.destroy()`, call:

```ts
userQuestionPrompt?.destroy()
userQuestionPrompt = undefined
```

Keep `overlay.destroy()` and root removal order unchanged.

- [ ] **Step 3: Add a fake-socket routing test**

In `tests/e2e/runtime-injection.spec.ts`, reuse the existing fake WebSocket harness. Put the runtime into a running task first so the workbench is compact, then receive the question:

1. Receive a `user.question` message with no target.
2. Assert `[data-maycur-ai-question-layer="true"]` exists directly under the runtime shadow root.
3. Assert the compact workbench contains `AI · 等待你处理`.
4. Assert the compact workbench does not contain the question title or option label.
5. Click an option.
6. Capture the sent `user.answer` and assert `questionId`, `optionId`, `source: 'option'`, and `value`.
7. Receive `task.status` with `executing`.
8. Assert the question layer is removed.

Core assertion shape:

```ts
const layer = runtime.locator('[data-maycur-ai-question-layer="true"]')
await expect(layer).toBeVisible()
await expect(runtime.locator('[data-maycur-ai-compact="true"]')).toContainText('AI · 等待你处理')
await expect(runtime.locator('[data-maycur-ai-compact="true"]')).not.toContainText('这笔差旅费应归属哪个项目？')
await layer.getByRole('button', { name: /上海客户交流/ }).click()
expect(sentAnswer).toMatchObject({
  type: 'user.answer',
  questionId: 'project',
  source: 'option',
  optionId: 'shanghai',
})
```

- [ ] **Step 4: Run routing test**

First build the IIFE bundle:

```bash
rtk npm run build
```

Then run:

```bash
rtk npm run test:e2e -- tests/e2e/runtime-injection.spec.ts
```

Expected: existing injection tests and the new routing test pass.

---

### Task 7: Add full-chain adaptive placement and authorization E2E

**Files:**
- Create: `tests/e2e/anchored-user-question.spec.ts`
- Test execution: existing build and Playwright configuration

This task is the black-fence product check. It must cover the real AgentCore-to-WebSocket-to-SDK-to-host-page chain, not a static HTML page.

- [ ] **Step 1: Create a deterministic Agent server fixture**

Use the pattern from `tests/e2e/runtime-multi-page.spec.ts`: create `createAgentServer(...)` on an ephemeral port and serve a host page from another ephemeral HTTP server.

Use a structured fake model:

1. First decision: `kind: 'ask_user'`, `target` set to the projected alias for `Title`, with recommended business option metadata.
2. After the answer: `kind: 'ready_for_submit'`, `message: '已按回答继续'`.

Host page:

```html
<!doctype html>
<html>
<body>
  <main style="width:760px;padding:40px">
    <label>
      项目
      <input aria-label="项目" value="上海客户交流" style="display:block;width:160px;height:32px">
    </label>
  </main>
  <button type="submit" form="none" aria-label="提交报销单">提交报销单</button>
</body>
</html>
```

- [ ] **Step 2: Test normal question anchoring and workbench independence**

Required assertions:

```ts
const layer = page.locator('[data-maycur-ai-question-layer="true"]')
await expect(layer).toBeVisible()
await expect(layer).toHaveAttribute('data-placement', 'right')
await expect(layer.getByText('这笔差旅费应归属哪个项目？')).toBeVisible()
await expect(layer.getByText('与最近 3 笔费用一致')).toBeVisible()

const layerBox = await layer.boundingBox()
const targetBox = await page.getByLabel('项目').boundingBox()
expect(layerBox!.left).toBeGreaterThan(targetBox!.x + targetBox!.width)
expect(layerBox!.top).toBeLessThan(targetBox!.y + targetBox!.height)

await expect(page.locator('[data-maycur-ai-compact="true"]')).toContainText('AI · 等待你处理')
await expect(page.locator('[data-maycur-ai-compact="true"]')).not.toContainText('这笔差旅费应归属哪个项目？')
await expect(page.locator('[data-maycur-ai-compact="true"]')).not.toContainText('上海客户交流')
await expect(await page.locator('[data-maycur-ai-question-layer="true"]').textContent()).not.toMatch(/按 A|推荐不是默认|低风险/)
```

- [ ] **Step 3: Test answer resumption**

```ts
await layer.getByRole('button', { name: /上海客户交流/ }).click()
await expect(page.locator('[data-maycur-ai-question-layer="true"]')).toHaveCount(0)
await expect(page.locator('[data-maycur-ai-compact="true"]')).toContainText(/协作进行中|正在继续/)
await expect(page.getByText('已按回答继续')).toBeVisible()
```

- [ ] **Step 4: Test desktop adaptive placement**

Use three separate browser pages or test blocks:

1. Wide viewport with target left enough space: `data-placement="right"`.
2. Target near right edge with left space: `data-placement="left"`.
3. Center target in a narrow desktop viewport with horizontal space unavailable but vertical space available: `data-placement="below"`.

For each placement, compare bounding boxes:

```ts
expect(layerBox!.left).toBeGreaterThan(targetBox!.x + targetBox!.width) // right
expect(layerBox!.x + layerBox!.width).toBeLessThan(targetBox!.x) // left
expect(layerBox!.top).toBeGreaterThan(targetBox!.y + targetBox!.height) // below
```

- [ ] **Step 5: Test mobile and stale-target fallback**

Mobile viewport:

```ts
await page.setViewportSize({ width: 390, height: 844 })
await expect(layer).toHaveAttribute('data-placement', 'viewport-bottom')
await expect(layerBox!.y + layerBox!.height).toBeLessThan(workbenchBox!.y)
```

Stale-target fallback:

1. Start a question with a valid target.
2. Before answering, replace the host target node in the page.
3. Dispatch a DOM mutation or scroll event.
4. Assert the same independent layer switches to `data-placement="viewport-bottom"`.
5. Assert the compact workbench still exists and has not become the question container.

- [ ] **Step 6: Test real action authorization**

Use a second structured model run that clicks the host submit button. PageRuntime will return `authorization_required` because the button is submit-like.

Required assertions:

```ts
const authorizationLayer = page.locator('[data-maycur-ai-question-layer="true"]')
await expect(authorizationLayer).toHaveAttribute('data-purpose', 'action_authorization')
await expect(authorizationLayer).toHaveAttribute('data-placement', /^(right|left|below|viewport-bottom)$/)
await expect(authorizationLayer.getByText('是否点击「提交报销单」？')).toBeVisible()
await expect(authorizationLayer.getByRole('button', { name: /暂不提交/ })).toBeVisible()
await expect(authorizationLayer.getByRole('button', { name: /确认提交/ })).toBeVisible()
await expect(authorizationLayer.textContent()).not.toContain('低风险')
```

Click `暂不提交`, then assert:

```ts
const sent = await capturedAnswer()
expect(sent).toMatchObject({
  source: 'option',
  optionId: 'cancel',
  value: '暂不提交',
})
```

The model's next decision returns `waiting_user` or `ready_for_submit`; either way, the authorization layer must disappear and the workbench must not contain either authorization option.

- [ ] **Step 7: Run focused E2E**

Run:

```bash
rtk npm run build
rtk npm run test:e2e -- tests/e2e/anchored-user-question.spec.ts
```

Expected: all focused full-chain tests pass with no browser console errors.

---

### Task 8: Regression and completion verification

**Files:**
- No new production files.
- Update only test fixtures or assertions exposed by intentional API removal.

- [x] **Step 1: Run all unit tests**

```bash
rtk npm test
```

Expected: all unit tests pass. Current known baseline before this feature was 462 passed / 2 skipped; the new total should be larger and skips should not increase.

- [x] **Step 2: Type-check and build**

```bash
rtk npm run build
```

Expected: `tsc --noEmit`, both Vite builds, and build-output verification pass.

- [x] **Step 3: Run all non-real-model E2E**

```bash
rtk npm run test:e2e
```

Expected: all selected non-real-model Playwright tests pass. Do not set `RUN_REAL_LLM=1` unless the user explicitly requests it.

- [ ] **Step 4: Manual visual smoke**

Ask the user to run the local dev flow and verify:

1. The question is near the expected field/button.
2. It remains visible when the workbench is compact.
3. It does not visually cover the workbench on desktop or mobile.
4. Scrolling and resizing keep the prompt attached or safely fall back.
5. No forbidden technical/risk copy appears.

- [x] **Step 5: Do not commit**

This workspace has many unrelated uncommitted changes. Stop with the modified working tree and report the exact changed-file list. Committing is outside this implementation plan.

---

## Verification Matrix

| Risk | Locked by |
| --- | --- |
| Agent asks but no anchored UI appears | Protocol tests, fake-socket E2E, full-chain E2E |
| Authorization is not anchored to action target | Agent authorization test and submit-button E2E |
| UI collapses into workbench again | Overlay tests and two independent E2E assertions |
| Recommended answer is buried or overexplained | Pure option-model tests and E2E copy assertions |
| Technical shortcut/risk hints regress | Unit forbidden-copy test and E2E forbidden-copy assertion |
| Right/left/below/mobile placement drifts | Pure layout tests and viewport-specific E2E |
| Prompt overlaps workbench | Reserved-rect layout test and desktop/mobile E2E |
| Stale DOM causes floating wrong anchor | PageRuntime stale test and mutation E2E |
| Answer does not resume Agent | Fake-socket answer test and deterministic full-chain test |
| Structured output provider rejects schema | Flat wire schema test requiring every object field |

## Plan Self-Review

- Approved single interaction pattern: covered; no A/B/C level system remains.
- Workbench boundary: question rendering is removed from overlay; only reserved rects are shared.
- Target acquisition: protocol target, authorization target, PageRuntime geometry, and stale fallback covered.
- Adaptation: right/left/below/desktop fallback/mobile covered by pure tests and E2E.
- Business copy and options: descriptions/recommendation covered; forbidden shortcut/risk hints covered.
- Full product chain: deterministic AgentCore/WebSocket/SDK/host-page E2E required.
- Existing unrelated workspace changes: no commit, rollback, or branch steps included.
