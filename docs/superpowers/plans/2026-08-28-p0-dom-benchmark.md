# P0 DOM Benchmark Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 由未参与 SDK/Demo 开发的独立子代理，以黑盒浏览器行为和公开协议回测 P0 发现率、候选准确率、单步成功率、错误点击率和端到端完成率。

**Architecture:** Benchmark 不读取 SDK 启发式或 Demo React/Adapter 源码；它从运行中的 `/runtime` 和独立 neutral fixtures 获取 observation、执行标注动作、记录结果并生成 JSON/Markdown 报告。验收数据与实现代码分离，避免测试按实现反向编写。

**Tech Stack:** Playwright、Vitest、Node.js；不修改任何生产源文件。

---

## 文件所有权与盲测规则

Benchmark 子代理只能创建或修改：

- `tests/benchmark/**`
- `tests/e2e/p0-dom-benchmark.spec.ts`
- `scripts/p0-dom-benchmark.mjs`
- `docs/validation/2026-08-28-p0-dom-benchmark.md`
- `tests/build-output.test.ts`（只增加构建边界断言）
- `package.json`（只增加 `benchmark:p0` script）

禁止读取：

- `src/web/sdk-runtime/DomObservation.ts`
- `src/web/sdk-runtime/DomActionExecutor.ts`
- `src/web/sdk-runtime/PageRuntime.ts`
- `src/web/host-form/Adversarial*.tsx`
- `src/web/demo-adapter/**`

允许读取公开契约 `src/shared/page-protocol.ts`、已批准设计规格和页面可见 DOM。不得修改生产代码来让 benchmark 通过。

## Task 1：建立独立标注格式与指标计算

**Files:**

- Create: `tests/benchmark/p0-manifest.ts`
- Create: `tests/benchmark/metrics.ts`
- Create: `tests/benchmark/metrics.test.ts`

- [ ] **Step 1: 写指标红测。**

  ```ts
  expect(calculateMetrics({
    expectedActions: 10,
    discoveredExpectedActions: 9,
    emittedActions: 10,
    validEmittedActions: 9,
    executedActions: 20,
    successfulActions: 19,
    clicks: 20,
    falseClicks: 1,
    tasks: 4,
    completedTasks: 3,
  })).toEqual({
    discoveryRecall: 0.9,
    candidatePrecision: 0.9,
    mechanicalSuccess: 0.95,
    falseClickRate: 0.05,
    taskCompletion: 0.75,
  })
  ```

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/benchmark/metrics.test.ts`

  Expected: FAIL，指标模块不存在。

- [ ] **Step 3: 实现纯函数与门槛。**

  P0 thresholds 固定为 recall ≥ 0.90、precision ≥ 0.92、mechanical success ≥ 0.95、false click ≤ 0.05、6–10 步任务 completion ≥ 0.75。分母为 0 时抛错，不静默返回 1。

- [ ] **Step 4: 运行绿测并提交。**

  Run: `rtk npx vitest run tests/benchmark/metrics.test.ts`

  Expected: PASS。

  Commit: `test(benchmark): add independent P0 metric calculator`

## Task 2：黑盒采集 discovery 与 mechanical 指标

**Files:**

- Create: `tests/e2e/p0-dom-benchmark.spec.ts`
- Create: `tests/benchmark/neutral-fixtures.ts`

- [ ] **Step 1: 写可复现 benchmark。**

  通过页面公开 Runtime API 或 WebSocket tool protocol 请求 observation；manifest 只按可见 label、role 与预期动作标注，不使用 class/selector 作为 SDK 输入。覆盖 native、ARIA、无语义重复卡片、唯一 tile、Portal、自定义 Modal、虚拟列表、contenteditable、open Shadow DOM 和同源 iframe。

- [ ] **Step 2: 运行并记录初始结果。**

  Run: `rtk npx playwright test tests/e2e/p0-dom-benchmark.spec.ts --workers=1`

  Expected: 测试生成 `test-results/p0-dom-benchmark.json`；若任一门槛不达标，测试以具体指标失败，而不是泛化报错。

- [ ] **Step 3: 验证 benchmark 会抓到回归。**

  临时在测试进程过滤一个已标注 native action，确认 recall 门槛失败；撤销临时过滤，再运行恢复。不得修改生产源码完成该负向验证。

- [ ] **Step 4: 提交。**

  Commit: `test(benchmark): measure DOM discovery and actions`

## Task 3：执行六条端到端矩阵

**Files:**

- Modify: `tests/e2e/p0-dom-benchmark.spec.ts`
- Create: `scripts/p0-dom-benchmark.mjs`
- Modify: `package.json`

- [ ] **Step 1: 加入三种配置 × 两种模式。**

  固定配置为 baseline/off、adversarial/off、adversarial/demo；Scripted 使用确定性 FormSession，Agent 默认使用 deterministic model stub。真实模型只在 `RUN_REAL_LLM=1` 时追加 opt-in 路径。

- [ ] **Step 2: 每次运行记录。**

  记录完成状态、动作数、observe 次数、rejected、stale、waiting_user、false click 和耗时。Completion 必须检查主表、明细、Modal 关闭、无 validation error、未提交和 ready-for-submit。

- [ ] **Step 3: 运行矩阵。**

  Run: `rtk npm run benchmark:p0`

  Expected: 输出 JSON 并按 P0 thresholds 决定 exit code。adapter=demo 不得比 adversarial/off 增加技术失败。

- [ ] **Step 4: 提交。**

  Commit: `test(benchmark): add P0 execution matrix`

## Task 4：构建隔离与独立报告

**Files:**

- Modify: `tests/build-output.test.ts`
- Create: `docs/validation/2026-08-28-p0-dom-benchmark.md`

- [ ] **Step 1: 增加 build boundary 断言。**

  `dist/ai-page-runtime.iife.js` 不得包含 Demo Adapter id、FormSession、fieldCode、adversarial fixture 名称或业务字段；Demo web asset 必须包含 Demo Adapter id，证明只存在于宿主 bundle。

- [ ] **Step 2: 运行完整黑盒验收。**

  ```bash
  rtk npm test
  rtk npm run build
  rtk npm run benchmark:p0
  rtk npm run test:e2e -- --workers=1
  rtk git diff --check
  ```

  Expected: 全部 exit 0 才能判定 P0 达标。

- [ ] **Step 3: 写报告。**

  报告列出每类 fixture 和三种配置的原始计数、五个指标、P50/P95、失败样本、是否达到各门槛。不得只写“测试通过”；真实模型结果与 deterministic 结果分栏。

- [ ] **Step 4: 提交 Benchmark Track。**

  Commit: `test: add independent P0 DOM benchmark report`

