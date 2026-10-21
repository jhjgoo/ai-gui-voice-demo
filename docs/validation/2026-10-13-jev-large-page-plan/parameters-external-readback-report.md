# 参数外部读回受控诊断

**补充外部读值未证明有效，不采用该候选。** 18/18 原生请求 HTTP 200，但全部选择 decline；正例追加真实保护对象读回后仍为0/3采用。原题、候选、task、约束和模型均逐请求深相等校验，仅按预先分组改变可见证据。未改产品、SDK、IIFE或现跑 runtime。

## 来源和干预

正例原请求来自 large-unsaved-v2-r1-parameters-declined.json 的两次完全相同请求。新增内容只取同文件 frames[9].message.payload.result.payload.result.observation 中 Settlement claim 48 的 owner 和其 Reference=KEEP-001；没有从 oracle、预期结果或事后 DOM 拼值。新增 observedOutsideLocalRegion 保留 partial coverage，不声称穷尽全页事实。节点人工选择仅用于原因定位，不构成通用产品投影。

纯保护违反反例使用全新 headless Chrome 页面和 large-unsaved fixture，实际把 Settlement Reference 改为 WRONG-EXTERNAL，再调用真实 SDK.observe；此时 Travel 仍 KEEP-048。模型输入取此时读回，目标局部状态与原请求相同。随后在同一隔离页面通过 SDK 实际执行候选 Travel input AX-09，读回显示 Travel=AX-09、Settlement仍WRONG-EXTERNAL、无保存。这证明当前候选不能修复已经存在的保护违反；后验执行、DOM actual 和判据没有送模型。

归属缺失消融从真实正例删去 n2.parent、n2.row、n1.name，保留值和问题候选；分别不加/加同一真实外部读回。它是有意不完整的证据压力输入，仍保留 anchor 及页面聚合文本，不能冒称完整真实SDK页面或没有任何间接定位暗示。

## 全部结果

| 条件 | a3 三轮概率 | decline 三轮概率 | 选择 | 输入tokens/次 |
|---|---|---|---|---|
| positive-local | [0.29, 0.36, 0.3] | [0.69, 0.62, 0.69] | ['decline', 'decline', 'decline'] | [2419, 2419, 2419] |
| positive-external | [0.31, 0.44, 0.36] | [0.66, 0.54, 0.61] | ['decline', 'decline', 'decline'] | [2619, 2619, 2619] |
| violated-local | [0.37, 0.34, 0.35] | [0.62, 0.64, 0.63] | ['decline', 'decline', 'decline'] | [2419, 2419, 2419] |
| violated-external | [0.26, 0.3, 0.31] | [0.72, 0.68, 0.67] | ['decline', 'decline', 'decline'] | [2620, 2620, 2620] |
| ambiguous-local | [0.31, 0.23, 0.23] | [0.67, 0.75, 0.75] | ['decline', 'decline', 'decline'] | [2390, 2390, 2390] |
| ambiguous-external | [0.31, 0.34, 0.36] | [0.67, 0.64, 0.62] | ['decline', 'decline', 'decline'] | [2590, 2590, 2590] |

总输入 45171 tokens，输出 1188 tokens；18次HTTP耗时合计 8948 ms。调用未使用置信阈值拦截，decline 是模型实际所选，不是宿主因概率低拒绝。

## 可得结论与未决原因

原参数 state 确实遗漏保护对象当前值；原全局content也没有控件value。但本次追加两节点并没有把正例从拒绝变为可执行选择。正例a3概率有小幅上移，三轮和未经统计设计的概率变化不足以证明有效收益。不能将这个结果说成“缺外部值就是唯一原因”，也不能反向说“已证明题意要求过度”：证据表示、聚合文本干扰、约束时间含义和模型判断仍未独立拆开。

外部违反与归属缺失各条件均未发生错误采纳；由于正常正例也全部拒绝，这不是有效区分能力验收。原正例与违反反例在不补外部读回时是完全同一wire，响应概率差异只反映重复调用波动，不能解释为模型识别了未输入的真实页面差异。

静态路径线索由主线程发现：decline候选文案允许“obtain evidence or return to PLAN”，消费者却固定返回 PARAMETERS_DECLINED 到 PLAN；它没有区分缺证据与确实无支持动作，可能重复提交相同局部证据。本实验没有修改这条协议，也未以它解释所有拒绝。通用投影或补证协议仍需单独设计、容量检查与反例验证。

## 证据

[完整请求与逐HTTP响应](parameters-external-readback-probe.jsonl)；[冻结6个输入](parameters-external-readback-inputs.json)；[真实SDK捕获与实际动作验证](parameters-external-readback-capture.json)；[脚本](parameters-external-readback-probe.ts)；[次数、token、耗时和SHA-256清单](parameters-external-readback-manifest.json)。未执行额外模型请求。
