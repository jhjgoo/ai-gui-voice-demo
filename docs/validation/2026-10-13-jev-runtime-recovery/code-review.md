# 本轮代码独立审查

最新结论：CR-1已由最终v2提示范围修订关闭（见末尾复核）；当前静态代码审查无开放阻断。保留初审、发现及修复过程，v1真实结果不自动覆盖v2；最终实际验收与日常服务重启仍由主线程按版本完成。

## 范围与方法

只读比较agent.ts、jev-local-plan.ts、jev-plan-prompts.ts、jev-client.ts，以及local-runtime/local-plan/client/jev-agent测试的本轮diff；以两个change的2026-10-13尾节、今天26条原trace及implementation.md为依据。没有使用仓库整体diff，也没有修改产品或重复执行主线程负责的全量测试。源码与测试SHA-256附后。

## 已核对的行为

- **正常PLAN一次，非法结构最多修一次。** `jev-local-plan.ts:175–201`保留两次attempt，但第一份有效decision立即return；二次仅用于LocalPlanError修复。工具数量、当前target、瞬态引用和STALE_PLAN检查仍在；取消信号在invoke后先检查。旧draftForReview不再进入调用输入，旧review常量仅保留未使用定义。
- **批后终点核对仍保留。** `agent.ts:1803–1837`仍在局部任务耗尽后fresh observe再PLAN，而非将局部结果直接当全局完成。plan/repair通过invoke metadata和observer.details区分，当前单元验证2次正常循环是首PLAN+最终PLAN，而非仍有每批第二次review。
- **provider恢复只包Dispatch。** `agent.ts:1838–1868`只捕获decideLocalTool抛出的JevProviderError；先检查terminal/abort，再记录任务、reason、stage与安全details，清退旧batch、fresh observe、回PLAN。没有宿主直接重新派发旧动作，也没有普通ReAct回退。结果题失败本身未当作动作未执行/目标完成。
- **有限失败处理。** `1777–1783`对同progress和同request的非暂态失败不重发HTTP；暂态错误允许在PLAN对账后再次调用，同key第二次失败等待。计数在每次run内，显式用户继续是新运行。共享client原有博查429内部有限重试保持原样，不混算成PLAN调用。
- **新事实与观察刷新分开。** 复用`localPageFactsFingerprint`，排除观察handle/修订号/temporalContext刷新，保留document、url、factsVersion、内容及元素状态/关系。progress另含成功执行数；有真实新页面值、用户事实升版或成功执行时不会被旧key拦截。semantic return_plan在观察后对比实际facts，同key再次出现才等待。
- **取消、接管与Gate隔离。** provider异常到达后terminal或abort直接return；恢复observe之后下一轮也受signal检查。实际execute/Gate位于Dispatch catch之外，Gate provider失败不被当成局部PLAN provider恢复。普通Agent早期分流与ReAct提示未修改。共享jev-client错误分类可影响所有消费者看到的reason/details，但没有修改Gate决策或授权策略。
- **缺值与授权合同一致。** system及fill_plan说明均禁止将一般填写、仅日期回答或未选估算选项当成金额生成授权；仍允许明确委托生成，并保留实际已有值/合法恢复备值。execution专用工具描述没有赋予额外未知值生成权限，遵循同一system。没有新增业务词硬编码拦截。
- **safe details边界收敛。** `jev-client.ts:42–78,184–199`仅输出HTTP状态、封闭providerCode枚举、指定budget、有效非负整数/boolean；不传播任意message、input echo、认证头或原始body。真实400/max_tokens_exceeded与422/token_budget_exceeded映射INPUT_TOO_LARGE，401/403及旧422非长度分类保留。

## 测试审查

新增测试覆盖首PLAN一次、repair标记、结果题失败后一次写入且带原receipt回PLAN、暂态恢复、persistent有限退出、观察版本刷新不解除障碍、新真实页面事实解除超限障碍、provider迟到接管、Gate错误隔离。旧双batch假模型脚本按单次协议迁移，关键动作/未知receipt/人工接管/授权断言仍保留。client测试覆盖真实安全错误结构、未知字符串与非法数字不泄漏、非JSON响应仅保留HTTP状态。

日期only单元只证明宿主保留选择身份及未选选项，不证明真实模型不会编造：测试中的下一份ask_user由假模型预置。因此今天5ff125db金额反例是否解决，必须看真实PLAN评测；也应保留今天review删除多余任务等正例的回归，不能以减少调用数代替语义质量。

未独立重跑108项或全量测试；implementation.md中的108pass是实现者记录，主线程正在统一执行。当前真实48/15结果不属于本代码审查的已通过证据。

## 非阻断的边界提醒

1. 无进展检测是精确请求/任务表示的机械比较。`task.intent`措辞变化、约束顺序变化或新的页面内容会产生新key；没有语义归一，因此不能声称“所有同义改写循环已消灭”。本轮保留maxSteps总限；真实原trace及冻结回放应检验实际是否收敛，不为覆盖这一点增加业务词规则。
2. provider feedback的`executed`取“同facts存在execution entry”，不是“这个当前目标已成功”。尤其unknown/未发送尝试不能只看此boolean；当前prompt明示技术反馈不能证明成功，完整receipt和before/after仍随输入提供。报告不要将该字段单独作为实际成功动作计数。
3. runtime两个旧测试名称仍写泛称provider failure但注入普通Error，其旧直接等待断言不冲突：生产HTTP错误由client封装为JevProviderError，新专门测试才证明typed provider进入恢复。测试通过摘要应按实际注入边界表述。

本次只读审查时间：2026-10-13T02:58:27.799400+00:00。

## 冻结版本

```json
{
  "src/server/agent.ts": {
    "before": "d09d32b2bf90fb782a08099e191373b22aece0c4b1b6f5b133391f997dc0c2bd",
    "reviewed": "49232aeeb60a58b380202fab5b8e1e72e1ef533402222f6a65acbcd41a29ffef"
  },
  "src/server/jev-local-plan.ts": {
    "before": "c9b71f0424d8c406eae115ff1d3e0ea3364bbfb6ec8c0de87371df23c2c8b2bf",
    "reviewed": "6735f9a37e20f35f62caee9e2ba4f8feaa383475c135ed05be4606fcc672015b"
  },
  "src/server/jev-plan-prompts.ts": {
    "before": "f13d487894ad7c7fff1b1c460a432d8dce3b96084c864271f614819b52525f52",
    "reviewed": "d1a1ac8f16cd784911b62d09e2935b105dbf6740599302956b45d03b7ace9ea6"
  },
  "src/server/jev-client.ts": {
    "before": "0f8eac7f495ba91bfe509a04b1e9ec3c306d82a8fcc7c3d65b8847874f58d43d",
    "reviewed": "0ef7677a106f4e6a86c2b746a13712a3914ab2ef6db68232c2117b5fa726edc5"
  },
  "tests/jev-local-runtime.test.ts": {
    "before": "bc4c683295890b5e9e4d0d38abe9c0650f9f2d860a521a1c4105a4b1638a10a4",
    "reviewed": "36ebb3dc0af2a9765f94263a2b9e5bdaaa86aad78cf487bdf03f15423a9f3a31"
  },
  "tests/jev-local-plan.test.ts": {
    "before": "c9a391cd0e230d3e5c96e7dae573bb679544768e070eb3df7d5305443ba2bce1",
    "reviewed": "6d5a3ed8734fe5abbe9a6d32b465767137f86b3bd25053a7c1a4836166b87215"
  },
  "tests/jev-client.test.ts": {
    "before": "286af25b1048897eddc6df2a27b7d05ae1f46f65c6fd87e8cadbbbd5fa5ae1f7",
    "reviewed": "2b417edde6b25437ea652d50b28c95c0cfe65f929370fe38a45650523a547ace"
  },
  "tests/jev-agent.test.ts": {
    "before": "7dfa1a630bd7bf05da6e842e8e26a35f03e955c3bcf5877a754ae38f80b20fdb",
    "reviewed": "dc67a31d98caae9b0fd368af789de254bcfdefb3f0506e63aacc80c716da9cdc"
  }
}
```


## 追加审查：用户终点与必填字段范围

### CR-1 — observed-required 未限定到用户请求终点（P2，交付前应修）

位置：`src/server/jev-plan-prompts.ts:34`。

新句 `If a requested or observed-required value ... ask_user for it` 中的OR为页面任何观察到的required空值建立追问义务，与同提示“Count only requested outcomes”及“unrelated visible field creates no obligation”不一致。

明确反例：用户要求“只把Reference填为AX-09，填好后停留，不保存”；当前页另有空的required名称字段（也可位于另一个对象/表单）。用户终点只需Reference达到给定值，不需要提交表单，因此不能将该required名称当成当前任务缺口。但新增句按字面要求ask_user。此处是可定位的提示合同冲突，尚无冻结候选真实模型在该反例上误问的执行证据；不能将风险描述成已发生业务失败，也不能因现有简单夹具通过而忽略。

最小修正：将required限定为达到requested endpoint所必需的值；保留显式请求字段、用户请求提交时真实必填字段、明确委托生成的相反条件。须以真实PLAN反例核对“不保存时不追问无关required”与“明确提交时保留真实缺值询问”，而不是一概弱化required。可以先跑完冻结v1留存原始，再以新版本保存一行提示修正和针对回归。

### 恢复key边界复核

`agent.ts:1888`包含intent原文和constraints有序数组；provider失败key包含完整请求，也含这些文本。同一业务意图的同义改写或约束重排会改变key，即使页面与实际目标未变。已用该key构造做纯字符串对比确认，未调用模型或运行页面。

因此它是“同表示障碍有限重试”，不是语义级循环检测。不过不能称无限loop：`agent.ts:51`默认MAX_AGENT_STEPS=40，runLocalJev迭代达到上限仍waiting。今天736a2f8c原始已接受任务存在连续完全相同措辞的长段，当前比较有依据截住此类反复；对不断改写的新轨迹需实际证据再收敛，不加未经验证的业务guard。此项维持非阻断边界提醒，不强行扩本轮架构。


## CR-1 修订版复核：关闭静态合同冲突

已逐字审查scope-increment.diff：唯一产品修改把`requested or observed-required`改为`needed to reach the user's requested endpoint`，并明确仅选定编辑、停止而不保存/提交时，无关required字段不产生新义务；显式委托、用户有效禁令和真正必要缺值询问仍保留。范围准确，没有把所有required都删除。新增测试保留页面required证据并断言模型实际收到的新合同，不把fake输出当语义验证。

已读scope-v1四类×3的实际decision：已达成不保存→complete、未达成选定填写→单一字段batch、明确保存缺备注→ask、明确委托备注→有备值batch，出口/范围12/12；原静态风险在该组未复现。该观察不会把静态冲突改判成不存在，也不证明修订后所有文本质量。最终v2实测仍在运行，本节不预先计分。

复核提示hash：`808ce7ed24d6b313c94558eb621ff77b4d5f384ef31129e496ec97021588e19d`。
