# Agent Usage Title Metadata Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将每次模型调用的耗时与输入/输出用量显示在协作节点标题中。

**Architecture:** AgentCore 在 LangChain 回调开始与结束之间测量单次调用耗时，并在现有模型用量活动文本中携带该事实。CollaborationOverlay 只在第一条详情是该标准用量文本时将其折叠为标题元数据；其他详情保持原样。

**Tech Stack:** TypeScript、LangChain callbacks、Shadow DOM、Vitest。

---

### Task 1: 渲染标题元数据

**Files:**
- Modify: `src/web/sdk-runtime/CollaborationOverlay.ts:250-267`
- Test: `tests/collaboration-overlay.test.ts:293-302`

- [x] **Step 1: Write the failing test**

```ts
overlay.appendActivity('正在观察页面\n模型用量：调用 #1；耗时 1.2s；输入 5,057 tokens；输出 37 tokens；累计 5,094 tokens；上下文 2 条')
expect(entry.children[0]).toMatchObject({ textContent: '正在观察页面 | 耗时：1.2s · Tokens：5,057 / 37' })
expect(entry.children).toHaveLength(1)
```

- [x] **Step 2: Run test to verify it fails**

Run: `rtk npx vitest run tests/collaboration-overlay.test.ts --testNamePattern='renders model usage as compact title metadata'`

Expected: FAIL because the current title remains `正在观察页面`.

- [x] **Step 3: Write minimal implementation**

Parse only a first detail line beginning with `模型用量：调用 #` and append ` | 耗时：… · Tokens：输入 / 输出` to the title; remove that line from the visible detail.

- [x] **Step 4: Run test to verify it passes**

Run: `rtk npx vitest run tests/collaboration-overlay.test.ts --testNamePattern='renders model usage as compact title metadata'`

Expected: PASS.

### Task 2: 记录单次调用耗时

**Files:**
- Modify: `src/server/agent.ts:115-200`
- Test: `tests/agent.test.ts:237-343`

- [x] **Step 1: Write the failing test**

```ts
expect(activities).toContainEqual(expect.stringMatching(
  /^正在观察页面\n模型用量：调用 #1；耗时 \d+(?:\.\d)?s；输入 /,
))
```

- [x] **Step 2: Run test to verify it fails**

Run: `rtk npx vitest run tests/agent.test.ts --testNamePattern='shows the model call usage'`

Expected: FAIL because the current usage text has no elapsed duration.

- [x] **Step 3: Write minimal implementation**

Store `Date.now()` in the existing callback start record, calculate it in both `handleLLMEnd` and `handleLLMError`, then include `耗时 X.Xs` in the existing usage text.

- [x] **Step 4: Run test to verify it passes**

Run: `rtk npx vitest run tests/agent.test.ts --testNamePattern='shows the model call usage'`

Expected: PASS.

### Task 3: Regression verification

**Files:**
- Test: `tests/collaboration-overlay.test.ts`
- Test: `tests/agent.test.ts`

- [x] **Step 1: Run focused UI and Agent tests**

Run: `rtk npx vitest run tests/collaboration-overlay.test.ts tests/agent.test.ts`

Expected: PASS.

- [x] **Step 2: Run full verification**

Run: `rtk npm test && rtk npm run build`

Expected: all tests pass and production/IIFE builds succeed.
