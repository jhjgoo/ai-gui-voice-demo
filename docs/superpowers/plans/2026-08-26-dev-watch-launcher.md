# Dev Watch Launcher Implementation Plan

> 当前全文是启动器历史计划；启动脚本、IIFE 构建与服务生命周期以后续 package/scripts 实现为准。不要用本文旧勾选状态判断当前服务是否已启动。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用一条前台 `npm run dev` 同时启动前端和会自动重载的 AgentCore，并在退出时清理两个子进程。

**Architecture:** `package.json` 将 `dev:server` 改为 Node 原生 `--watch`。`scripts/dev.mjs` 只负责启动现有的 `dev:server` 与 `dev:web` npm scripts，并在 `SIGINT`、`SIGTERM`、`SIGHUP` 或任一子进程非预期结束时终止另一端；不管理 PID，也不按端口杀进程。

**Tech Stack:** Node.js 23、npm scripts、`node:child_process`。

---

### Task 1: 添加单一开发入口

**Files:**

- Create: `scripts/dev.mjs`
- Modify: `package.json:5-10`

- [x] **Step 1: 写入启动器行为测试**

创建一个临时的 Node 子进程测试，调用 `npm run dev`，等待 `5173/runtime` 与 `8000/health` 都返回 HTTP 200，向父进程发送 `SIGINT`，再断言两个端口均不再监听。

- [x] **Step 2: 运行测试确认当前失败**

运行：`npm run dev`

预期：失败，因为当前没有 `dev` script。

- [x] **Step 3: 最小实现**

在 `package.json` 增加：

```json
"dev": "node scripts/dev.mjs",
"dev:server": "DEMO_RUNTIME_AUTH=disabled node --watch --env-file-if-exists=.env --import tsx src/server/server.ts"
```

在 `scripts/dev.mjs` 用 `spawn` 启动 `npm run dev:server` 和 `npm run dev:web`，继承 stdio，并在 `SIGINT`、`SIGTERM`、`SIGHUP` 与任一子进程退出时向尚存子进程发 `SIGTERM`。

- [x] **Step 4: 运行验证**

运行：`npm run dev`，确认 `http://127.0.0.1:5173/runtime` 和 `http://127.0.0.1:8000/health` 返回 200；向父进程发送 `SIGINT`，确认两端停止。再运行 `npm test && npm run build`。
