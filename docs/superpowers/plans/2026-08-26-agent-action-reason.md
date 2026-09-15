# Agent Action Reason Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在每次 Agent 页面操作的工具调用中携带一句简短理由，并显示为现有活动节点的第二行。

**Architecture:** 仅扩展 AgentCore 的 `execute_page_action` 工具入参，新增必填 `reason`（1–80 字）。AgentCore 将其拼接到已有 `activity.append.text` 的第二行；SDK、Runtime WebSocket 协议和浮框 DOM 结构均不变。

**Tech Stack:** TypeScript、Zod、LangChain、Vitest。

---

### Task 1: 将 LLM 动作理由映射到现有活动节点

**Files:**

- Modify: `src/server/agent.ts:44-45, 464-527`
- Modify: `tests/agent.test.ts:108-150` 及所有 `execute_page_action` 假模型调用

- [x] **Step 1: 写入失败测试**

在 `tests/agent.test.ts` 的 Agent 工具循环测试中传入：

```ts
action: { type: 'click', target: observation().elements[0]!.handle },
reason: '当前页面中已找到报销标题，点击后可继续填写。',
```

并断言操作开始前的活动为：

```ts
expect(activities).toContain(
  '正在点击：报销标题\n当前页面中已找到报销标题，点击后可继续填写。',
)
```

- [x] **Step 2: 运行失败测试**

运行：`npm test -- tests/agent.test.ts`

预期：失败，原因是现有 `execute_page_action` 只接收 `action`，未把 `reason` 写入活动日志。

- [x] **Step 3: 最小实现**

将工具 schema 改为：

```ts
const actionSchema = z.object({
  action: pageActionSchema,
  reason: z.string().trim().min(1).max(80),
})
```

将工具回调改为接收 `reason`，并仅把理由附加到“正在…”活动：

```ts
this.activity(context, `${progress.ongoing}\n${reason}`)
```

系统提示明确要求模型每次调用 `execute_page_action` 时提供一句仅基于用户任务和当前页面观察的理由。所有假模型动作调用补上最短的测试理由，保持 schema 严格。

- [x] **Step 4: 运行验证**

运行：`npm test -- tests/agent.test.ts && npm test && npm run build`

预期：Agent 活动测试及全量测试通过，构建通过。

- [ ] **Step 5: 手动验收（待用户页面验证）**

在 `http://127.0.0.1:5173/runtime` 选择 Agent 模式执行。每个“正在填写/选择/点击”节点均显示一行简短理由；“已完成”节点不重复理由。
