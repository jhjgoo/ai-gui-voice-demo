# 授权确认文案业务化实施计划

> **状态（2026-09-15）：** 已完成自动化实施与回归。实际实现随后并入锚定问题层：用户看到 `是否点击「提交报销单」？`、`暂不提交` 和 `确认提交`，不再泄漏 `click/pressKey` 技术枚举，也不渲染重复的「跳过」。本文中 `UserQuestionPrompt` 是当时的最小实现切入点；当前代码以 `AnchoredUserQuestionPrompt.ts` 和 [`2026-09-15-anchored-user-question.md`](./2026-09-15-anchored-user-question.md) 为准。真实浏览器视觉烟测仍待用户确认。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把提交类高副作用动作的用户授权确认框从技术视图（`是否允许执行“提交” (click)？`）改为业务视图（`是否点击「提交」？`），让用户清楚知道即将发生什么。

**Architecture:** 只修改 AgentCore 生成 `RuntimeUserQuestion` 的文案模板和 SDK 端 `UserQuestionPrompt` 的授权类渲染分支。LLM system prompt、PageRuntime 的 `authorization_required` 触发条件、`user.answer` 恢复协议全部不动。技术动作类型在服务端映射为中文动词，不再透传给用户。

**Tech Stack:** TypeScript、Zod 既有 schema、Vitest（node 环境 + FakeElement DOM 模式）。

**Spec / 背景：** 用户截图反馈（2026-09-15 对话）确认当前文案过于技术化；上一轮代码调查确认文案来自 `src/server/agent.ts` 的 `requestAuthorization` 硬编码模板，不是 LLM 提示词产物。关联计划：`2026-09-09-agent-decision-structured-output-ask-user.md`（ask_user 渲染链路）、`2026-09-10-agent-decision-schema-and-composite-control-stability.md`（授权 UAT 待办，第 600 行）。

---

## 现状证据

`src/server/agent.ts:1001-1019`（`requestAuthorization`）：

```ts
const target = authorization.target.accessibleName ?? authorization.target.role ?? '页面动作'
const question: RuntimeUserQuestion = {
  questionId,
  question: `是否允许执行“${target}”（${authorization.actionType}）？`,
  options: [
    { id: 'authorize', label: '允许执行一次' },
    { id: 'cancel', label: '不执行' },
  ],
  allowFreeText: false,
  purpose: 'action_authorization',
}
```

问题：

1. `(click)` 是 `AvailableAction` 技术枚举值，泄漏到用户界面； violates Generic DOM Affordance 的内部技术边界。
2. 「允许执行“提交”」是机器权限语气；用户视角是「点击提交按钮」。
3. `src/web/sdk-runtime/UserQuestionPrompt.ts:43-49` 对所有问题无条件渲染「跳过」，授权类问题下与「不执行」语义重复，还会走同一个 `parkRecovery('用户未授权…')` 分支。

测试现状（改文案不会误绿）：

- `tests/agent.test.ts:3602` `turns an authorization-required page result into a one-shot user question` 只断言 `purpose` 与 option `id`，不断言文案。
- `tests/runtime-client.test.ts:713`、`tests/runtime-protocol.test.ts:140`、`tests/agent.test.ts:3720` 使用自带 fixture 的 label，仅作为 mock 输入，不校验服务端生成文案。
- `UserQuestionPrompt` 无直接单测；`tests/collaboration-overlay.test.ts` 通过 `renderUserQuestion` 间接覆盖渲染。

## Global Constraints

- 不修改 LLM system prompt（`src/server/agent.ts:170` 的授权触发规则）——确认框文案不是提示词问题。
- 不修改 `PageRuntime.authorizationResult` 的授权触发条件与 `authorization` 协议字段。
- 协议契约保持不变：`questionId` 格式 `authorize-${authorizationId}`、选项 `id`（`authorize`/`cancel`）、`purpose: 'action_authorization'`、`allowFreeText: false`。只改展示字符串。
- `resumeRuntimeTask` 依赖的是 `userAnswer.optionId === 'authorize'`，不依赖 label 文本；选项 label 变化不触碰恢复逻辑。
- 不把差旅/报销业务词硬编码进实现；「提交报销单」只允许出现在测试 fixture。
- 不回滚工作区无关修改；没有用户明确要求时不创建 Git commit。
- 所有 shell 命令前缀 `rtk`。

## 测试视角（test-privateer）

| 风险 | 判定依据（oracle） | 覆盖任务 |
| --- | --- | --- |
| 用户不知道同意了什么 | 授权问题文案包含目标名或明确名词，不包含 `click`/`pressKey` 枚举 | Task 1 |
| 无障碍名缺失时文案退化成英文 role | `role: 'button'` fallback 输出「该按钮」 | Task 1 |
| 按键授权与点击授权混淆 | `pressKey` 输出「按键操作」而不是复用点击文案 | Task 1 |
| 「跳过」与「取消」双重否定出口 | 授权类问题不渲染「跳过」，普通问题保留 | Task 2 |
| 恢复协议被文案改动破坏 | 现有授权 resume / takeover 测试保持通过 | Task 3 |

---

### Task 1: 服务端授权文案业务化

**Files:**

- Modify: `src/server/agent.ts`（import 区约第 8-17 行；`requestAuthorization` 约 1001-1019 行）
- Test: `tests/agent.test.ts`（3602 行既有测试增强 + 新增 fallback 测试）

- [ ] **Step 1: 写失败测试——增强既有授权文案断言**

在 `tests/agent.test.ts` 的 `turns an authorization-required page result into a one-shot user question` 测试中，把末尾断言：

```ts
  expect(questions[0]).toMatchObject({
    purpose: 'action_authorization',
    options: [{ id: 'authorize' }, { id: 'cancel' }],
  })
```

替换为：

```ts
  expect(questions[0]).toMatchObject({
    purpose: 'action_authorization',
    question: '是否点击「提交报销单」？',
    options: [
      { id: 'authorize', label: '确认执行' },
      { id: 'cancel', label: '取消' },
    ],
  })
  expect(questions[0].question).not.toContain('click')
```

- [ ] **Step 2: 写失败测试——role fallback 与 pressKey**

紧接该测试之后新增（复用文件内已有的 `observation`、`primeAgentContext` helper 与事件回包模式）：

```ts
it('describes authorization questions without technical action enums', async () => {
  const cases = [
    {
      name: 'role-only click target',
      authorization: { authorizationId: 'auth-role-1', target: { elementId: 'submit-role', role: 'button' }, actionType: 'click' as const },
      expected: '是否点击该按钮？',
    },
    {
      name: 'pressKey without a named target',
      authorization: { authorizationId: 'auth-key-1', target: { elementId: 'key-target' }, actionType: 'pressKey' as const },
      expected: '是否执行按键操作？',
    },
  ]
  for (const item of cases) {
    const current = observation(`observation-${item.name.replace(/\W+/g, '-')}`)
    const element = current.elements.at(-1)!
    const questions: Array<import('../src/server/agent.js').RuntimeUserQuestion> = []
    const model = {
      bindTools: () => ({ invoke: async () => ({ tool_calls: [{
        name: 'execute_page_action', id: `authorize-${item.authorization.authorizationId}`, args: {
          action: { type: item.authorization.actionType, target: element.handle, ...(item.authorization.actionType === 'pressKey' ? { key: 'Enter' as const } : {}) }, reason: '验证授权文案',
        },
      }] }) }),
    }
    const core = new AgentCore({ model: model as never, toolTimeoutMs: 1_000 })
    let context: ReturnType<AgentCore['createRun']>
    context = core.createRun(
      `authorization-copy-${item.authorization.authorizationId}`,
      (event) => {
        if (event.type !== 'tool.request') return
        queueMicrotask(() => context.gateway.resolve({
          protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
          type: 'page.execute.result', payload: { result: {
            status: 'authorization_required',
            message: '需要用户授权',
            dispatch: 'not-sent', effect: 'not-applicable',
            failure: { code: 'TRUSTED_ACTIVATION_REQUIRED' },
            authorization: { ...item.authorization, target: { ...item.authorization.target, elementId: element.handle.elementId }, pageRevision: current.page.pageRevision },
            evidence: [{ kind: 'user-takeover' }], observation: current,
          } },
        }))
      },
      { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
      '验证授权文案', undefined, undefined, undefined, undefined,
      (question) => { questions.push(question); return true },
    )
    primeAgentContext(context, current)

    await core.run(context)

    expect(questions[0].question, item.name).toBe(item.expected)
    expect(questions[0].question, item.name).not.toMatch(/click|pressKey|button/)
  }
})
```

- [ ] **Step 3: 跑测试确认失败**

```bash
rtk npm test -- --run tests/agent.test.ts -t authorization
```

预期：新增/增强断言 FAIL，实际文案仍是 `是否允许执行“提交报销单”（click）？` 与 `（pressKey）`。

- [ ] **Step 4: 最小实现**

`src/server/agent.ts` import 区在 `type RuntimePageAction,` 之后补一行：

```ts
  type AvailableAction,
```

在 `AgentCore` 类内、`requestAuthorization` 方法之前新增私有 helper：

```ts
  private static authorizationQuestionText(target: { accessibleName?: string; role?: string }, actionType: AvailableAction): string {
    if (actionType === 'pressKey') return '是否执行按键操作？'
    const verb = actionType === 'click' ? '点击' : '操作'
    if (target.accessibleName) return `是否${verb}「${target.accessibleName}」？`
    if (!target.role) return '是否执行该页面操作？'
    const roleNouns: Record<string, string> = {
      button: '按钮',
      link: '链接',
      checkbox: '复选框',
      textbox: '输入框',
      select: '下拉框',
    }
    const noun = roleNouns[target.role]
    return noun ? `是否${verb}该${noun}？` : `是否${verb}该页面元素？`
  }
```

`requestAuthorization` 中删除原 `const target = …` 行，问题对象改为：

```ts
    const question: RuntimeUserQuestion = {
      questionId,
      question: AgentCore.authorizationQuestionText(authorization.target, authorization.actionType),
      options: [
        { id: 'authorize', label: '确认执行' },
        { id: 'cancel', label: '取消' },
      ],
      allowFreeText: false,
      purpose: 'action_authorization',
    }
```

- [ ] **Step 5: 跑测试确认通过**

```bash
rtk npm test -- --run tests/agent.test.ts -t authorization
```

预期：PASS（含 `turns an authorization-required…`、`describes authorization questions…`、`does not let ready_for_submit bypass…`、`executes the exact authorized action…`）。

---

### Task 2: 授权类问题不渲染「跳过」

**Files:**

- Modify: `src/web/sdk-runtime/UserQuestionPrompt.ts:43-49`
- Test: `tests/collaboration-overlay.test.ts`（仿照 180 行 `returns the visible recommendation label…` 的 FakeElement 模式）

- [ ] **Step 1: 写失败测试**

在 `tests/collaboration-overlay.test.ts` 的 `returns the visible recommendation label when a user question option is clicked` 测试之后新增：

```ts
it('hides the skip control for one-shot action authorization questions', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const answer = vi.fn()
  const root = shadowRoot as unknown as FakeElement

  openPanel(root)
  overlay.renderUserQuestion({
    type: 'user.question',
    protocolVersion: 3,
    messageId: 'question-message',
    sessionId: 'question-session',
    questionId: 'authorize-1',
    question: '是否点击「提交报销单」？',
    options: [{ id: 'authorize', label: '确认执行' }, { id: 'cancel', label: '取消' }],
    allowFreeText: false,
    purpose: 'action_authorization',
  }, answer)

  expect(find(root, (element) => element.textContent === '跳过')).toBeUndefined()
  find(root, (element) => element.textContent === '取消')!.click()
  expect(answer).toHaveBeenCalledWith({ value: '取消', source: 'option', optionId: 'cancel' })
})

it('keeps the skip control for ordinary input questions', () => {
  const { shadowRoot } = createShadowRoot(true)
  const overlay = new CollaborationOverlay(shadowRoot, vi.fn())
  const answer = vi.fn()
  const root = shadowRoot as unknown as FakeElement

  openPanel(root)
  overlay.renderUserQuestion({
    type: 'user.question',
    protocolVersion: 3,
    messageId: 'question-message',
    sessionId: 'question-session',
    questionId: 'expense-date',
    question: '日期使用哪一个？',
    options: [{ id: 'today', label: '使用今天日期（2026-09-15）' }],
    allowFreeText: false,
  }, answer)

  expect(find(root, (element) => element.textContent === '跳过')).toBeDefined()
})
```

- [ ] **Step 2: 跑测试确认失败**

```bash
rtk npm test -- --run tests/collaboration-overlay.test.ts -t 'skip control'
```

预期：`hides the skip control…` FAIL（当前仍渲染「跳过」）；`keeps the skip control…` 可能已 PASS。

- [ ] **Step 3: 最小实现**

`src/web/sdk-runtime/UserQuestionPrompt.ts` 中，把「跳过」渲染块（`const skip = …` 到 `this.container.append(skip)`）包进条件。方法开头选项循环之前加：

```ts
    const isActionAuthorization = request.purpose === 'action_authorization'
```

原代码：

```ts
    const skip = this.document.createElement('button')
    skip.type = 'button'
    skip.textContent = '跳过'
    skip.style.cssText = 'margin-top:8px;border:0;background:transparent;color:#8792a6;'
    skip.addEventListener('click', () => answer('', 'skip'))
    this.container.append(skip)
```

改为：

```ts
    if (!isActionAuthorization) {
      const skip = this.document.createElement('button')
      skip.type = 'button'
      skip.textContent = '跳过'
      skip.style.cssText = 'margin-top:8px;border:0;background:transparent;color:#8792a6;'
      skip.addEventListener('click', () => answer('', 'skip'))
      this.container.append(skip)
    }
```

- [ ] **Step 4: 跑测试确认通过**

```bash
rtk npm test -- --run tests/collaboration-overlay.test.ts -t 'skip control'
```

预期：两个测试 PASS。

---

### Task 3: 回归验证

**Files:** 无新增修改；仅运行验证。

- [ ] **Step 1: 授权与渲染链路回归**

```bash
rtk npm test -- --run tests/agent.test.ts tests/collaboration-overlay.test.ts tests/runtime-client.test.ts tests/runtime-protocol.test.ts
```

预期：全部 PASS。重点关注 `runtime-client.test.ts` 的 `invalidates an authorization when the user takes over…`（授权卡打开时的接管失效）与 `agent.test.ts` 的 `executes the exact authorized action…`（选项 id 驱动的恢复链路）。

- [ ] **Step 2: 工作区检查**

```bash
rtk git diff --check
rtk git status --short
```

预期：`diff --check` 无空白错误；`status` 中除本计划文档、`src/server/agent.ts`、`src/web/sdk-runtime/UserQuestionPrompt.ts`、`tests/agent.test.ts`、`tests/collaboration-overlay.test.ts` 外，不出现因本任务新增的其它改动。

- [ ] **Step 3:（可选，需用户确认后执行）人工视觉验收**

启动开发服务后触发一次需要授权的 click 任务，确认浮框展示：

```text
是否点击「提交报销单」？
[确认执行] [取消]
```

且不再出现「跳过」。此步骤涉及真实浏览器与模型凭据，默认停在自动验证边界，不擅自执行。

---

## Self-Review

- 覆盖检查：用户诉求（文案业务化）→ Task 1；截图中的重复出口「跳过」→ Task 2；协议与回归风险 → Constraints + Task 3。无遗漏。
- 占位符扫描：所有代码步骤含完整代码；无 TBD/TODO/“适当处理”。
- 类型一致性：`authorizationQuestionText` 的 `target` 形状与 `actionAuthorizationSchema.target`（`accessibleName?/role?`）一致；`actionType: AvailableAction` 与 `protocol.ts` re-export 的类型一致；测试 fixture 使用既有 `observation`/`primeAgentContext` helper。
- 风险边界：不改 system prompt、不改授权触发、不改恢复协议；选项 label 变化不触碰 `optionId` 匹配逻辑。

## Execution Record — 2026-09-15

- Task 1/2 的生产事实已落地：`requestAuthorization()` 输出业务化问题和选项；无障碍名缺失时使用「该按钮」等业务 fallback；授权问题不再提供「跳过」出口。
- 回归证据：`rtk npm test` 通过（478 passed / 2 skipped，包含授权文案、fallback 和授权恢复测试）；`rtk npm run build`、build-output 验证、`rtk npm run test:e2e`（123 passed / 4 skipped）和 `rtk git diff --check` 通过。
- 边界：未运行真实 LLM，也未代替用户做浏览器视觉验收；Task 3 Step 3 保持未勾选。协议中的 `authorize/cancel` option id 未变化。
