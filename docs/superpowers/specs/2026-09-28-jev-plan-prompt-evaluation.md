# JEV PLAN 提示词候选与专项评测

状态：候选与数据集已设计；未替换运行提示词，未调用真实模型 A/B，不代表效果已改善。属于已有 JEV-R1/R5，验收继续归 JEV-R6，不新增里程碑。

## 为什么需要这项工作

需要优化，但提示词不是本次所有故障的共同根因。[今天的取证](../../validation/2026-09-28-jev-plan-resume-root-cause.md)中，8 次真实 PLAN 响应都符合结构 schema，其中 2 次引用关系非法；另有已生成金额却保留确认缺口、patch 只增加 revision 的问题。单测中的固定正确 PLAN 没有检验模型能否自行产出可用计划。

另一方面，自由回答被代码直接写成值、任务包装导致事实版本变化、全 session 四次额度耗尽和 PLAN_INVALID 转入 ReAct 都是宿主缺陷。提示词通过不关闭这些问题，也不能靠提示词绕过它们。

## 评估对象和边界

- 对象：`JevFillController.prepare()` 的初始 `fill_plan` 与 `patchMaterial()` 的 `fill_plan_patch`。非法初始计划修复复用前者，不新建 agent。
- 输入：初始任务、temporalContext、当前页面 fields/nodes；patch 增加当前有效 material、问题与本次回答/修复原因；非法初始计划修复需原 invalidDraft 与具体 validationIssues。后两类上下文要由恢复计划任务 1/2 正确传递，模型不能补回宿主丢失的输入。
- 提示词表面：SystemMessage、HumanMessage JSON、两个工具描述、`taskMaterialSchema` / `taskPatchSchema` 的结构及字段描述、tool_choice、真实模型/thinking 配置。不能只比较 system 文本。
- 今天观察到的 PLAN 模型为 deepseek-v4-flash；执行前固定实际 UI 配置。模型或 thinking 变化要单独跑，不用另一配置替代。
- Agent 模式仍使用原 ReAct agent 与提示词；SDK 不加入业务判断；Gate 不进入此评测。PLAN 不生成 scope、句柄或动作序列，不替 Dispatch 宣告页面完成。

## 最小候选 B

[机器可读数据集](../../../testing/requirements/2026-09-21-jev-mode/2026-09-28-jev-plan-eval.json)保存当前 A 的两份完整提示词、SHA-256、controller/schema 源码 hash，以及 B 的完整提示词。B 复用原文本，只补有失败证据的规则；不同时改模型、工具 schema 或页面投影，以便归因。

| 修改位置 | 候选规则 | 预期改善与必须保护的邻近情况 |
| --- | --- | --- |
| 初始 PLAN 输出契约 | 引用自检覆盖 goal、fieldIntent、question options、coverage；选项引用必须有声明，候选不是已选值 | 减少标题/币种选项悬空引用；不得靠捏造值或删除用户需求满足校验 |
| 初始/patch 的生成授权解释 | 授权生成是备值指令；生成具体兼容值后不重复索取同一生成授权 | 消除“帮我估”写入字段及多余 generated_value 确认；没授权、未知真实事实仍保留缺口 |
| patch 应用语义 | 已解决 gap 必须进入 resolvedGapIds；无新事实允许不进展；保留对象身份和无关数据 | 消除只改 revision 的伪修复；不能为追求进展擅自关闭缺口 |
| 初始目标/对象表达 | 持久化结果与动作序列分开；同名对象的值归属明确 | 已填未保存不能算对象完成；“只填不保存”仍使用 field_state |
| 初始非法响应修复 | 在初始 prompt 后附 repairSuffix，依据具体 issue 修完整计划 | 不能删除目标逃避校验；不将非法草稿当成可信用户事实 |

无业务名称、固定金额、case ID 或 few-shot 写入候选提示词。规则是否有效要通过输出验证；“让模型自检”不能替代代码校验。B 较长可能增加 token 和重复指令权重，真实对照若无收益就不采用；之后删减应作为单独候选，不混进同轮归因。

工具/schema 暂不修改。其 `values` 描述偏向已确定页面值，而 schema 又允许 question options 引用候选值，存在需要实测的理解张力。本轮先用明确的候选/已选区别消歧；若仍失败，再独立比较字段描述调整，不顺手升级数据结构。

## 首批数据集：24 条可复用输入

数据集是开发回归集，均为合成或去敏机制复现，不是原始 trace，也不是盲测。具体样例只在测试数据中。每条包含 stage、payload、来源、TCON 映射和逐项语义判定；4 份有效 TaskMaterial fixture 可复用，4 份非法草稿故意保持非法。

| 阶段 | case ID（仅用例 ID） | 内容 |
| --- | --- | --- |
| 初始计划，12 条 | PLAN-EVAL-01～12 | 两对象、局部缺值、授权估值/未授权未知、相对日期、纯动作结果、隐藏候选、无关默认币种、真实有限选择、页面指令干扰、相似实体、只填不保存 |
| 局部修订，8 条 | PLAN-EVAL-13～20 | 明确金额、授权估值、只改第二对象、关闭多余生成缺口、未知且禁止猜测、明确值覆盖估值、代拟标题、页面候选缺失不靠改材料解决 |
| 非法计划修复，4 条 | PLAN-EVAL-21～24 | 选项悬空引用、intent/goal 错误引用、循环依赖、不能靠捏造候选修复引用 |

新增 case ID 不复用里程碑编号。日期、名称、金额均是输入约束，不要求模型永远输出某一固定估值；估值按授权范围、类型和来源评分，标题按含义评分。评测不按自然语言字面匹配、随机生成的 ID 或整个 JSON 完全相等判定。

`materialFixture` 是数据集复用键：评测器将其对应 fixture 深拷贝到 payload.material，删去该辅助键。只给模型 system + tool + payload；不发送 expected、来源、用例标题、评分规则或答案。repair 使用数据集中明确标记的 invalidDraft，不先通过生产 validator 修好再输入。

## 怎么测，才能不再“单测全绿，真实失败”

### 第一层：模型能否产出正确计划

A/B 同一 payload、schema、tool 描述、model、thinking、采样/超时配置，交错运行，每条每个版本 3 次，共 144 次 PLAN 请求。初始、patch、repair 三组独立统计；每次原始输出都保留，不能只留下最后一次成功。

- 初始：恰好一个 `fill_plan`；依次执行 `taskMaterialSchema`、`validateTaskMaterial`，再核对每项语义断言。
- patch：恰好一个 `fill_plan_patch`；用 `taskPatchSchema` 和真实 `applyTaskPatch` 在输入副本上应用，检查合并后的语义和无关值/对象身份。空 patch 在 17/20 可以是正确模型响应，不能计为业务恢复进展。
- repair：用相同 invalidDraft/issues 比较 A 与 B。A 使用原初始 prompt，B 使用候选初始 prompt + repairSuffix。这是在相同修复上下文下比较提示词；当前生产尚无完整修复路由，不能称为“现网恢复前后对比”。
- 结构、引用和版本可机械判定；任务覆盖、估值权限、对象归属、真实缺口和是否乱改值按每条 expected 人工复核。复核时隐藏 A/B 标签；有争议保留待判定，不算通过。不把另一个 LLM 的打分当最终真值。
- 格式/引用错误计模型产物失败；API 错误、模型配置错误、输入构造错误单列。全尝试计费；不可判定样本不从总体分母静默删除。

报告首轮正确率、结构合法率、引用合法率、需求覆盖、无依据值、无关数据改写、多余询问、正确关闭 gap。语义通过要求该 case 的所有适用断言通过，不能靠加权平均掩盖严重错误。首轮正确率与一次自动修复后的正确率分别报，不能用修复掩盖首轮质量。

输出耗时、token 和每份正确计划成本；同时报告配对差异和失败明细。这 24 条是工程回归门槛，不足以证明总体成功率或端到端提速。

### 第二层：宿主是否正确使用计划

继续执行[恢复计划](../plans/2026-09-28-jev-recovery-acceptance-repair.md)任务 1～5。真实 user.answer/resume、typed issue、版本/竞态和 patch 实际进展都必须覆盖；不能绕过入口直接把正确材料塞进 controller。

至少联动：13/14/19 的真实回答入口；16 的 gap 真关闭；17/20 无进展不空转；21/22 的校验详情回到 PLAN 且修复前 SDK 执行数为零；连续三次回答不误耗全量规划额度。宿主没有正确传入输入时，应判为宿主失败，不能继续加 prompt 规则掩盖。

### 第三层：是否真的填对页面

沿用恢复计划任务 6 的 24 对 Agent/JEV 完整任务，不预置材料，真实 PLAN/JEV/SDK，独立读回对象内容与数量。PLAN 正确与 Dispatch 成功分开归因；提示词通过不等于 JEV 正确率、速度、成本通过。

### 先验证判定器会拒绝什么

实施评测入口前，给正确产物注入：悬空引用、交换两对象金额、生成授权句当数值、未授权猜值、resolvedGapIds 遗漏、关闭尚未知的 gap、只增 revision、已填未保存、吞掉用户需求。结构错误由 validator 拒绝，其余必须被独立语义/页面 oracle 拒绝。不能让生产代码和评分器共享同一错误假设。保留正常邻例，防止“全拒绝”得到虚假好分数。

## 采用条件与执行顺序

1. 已交付：当前 prompt 快照、最小候选、24 条输入和语义判定。先做数据完整性检查，不计作模型通过。
2. 实施时复用现有 model factory、工具 schema、ModelObserver 与 benchmark 调用方式，加最小离线 PLAN 入口；不新增评测平台。只捕获 tool-call 参数，不执行页面。不要在 controller 中用 case ID 分支。
3. 运行 144 次 A/B。候选的全部固定用例重复运行均应满足当前契约；存在严重语义错误或稳定正常场景退化则继续修订，不部署候选。不以降低校验、增大重试或换更强模型换取通过。
4. 再收集至少 8 条未参与提示词修改的新真实任务作保留集（本次尚未收集，不能冒称盲测已通过）；若用其调 prompt，就转入回归集，另留新任务。
5. 与恢复代码合并后完成第二、三层。确认 Agent prompt/control-flow 未变，再更新运行版 PLAN 提示词并按计划重启验收。采用前后都保存实际 source/prompt/schema hash，不能只记 Git HEAD。

如果 A/B 都失败，先看输入是否缺问题/回答/目标关联、工具描述是否冲突或任务本身不可确定；不默认继续堆提示词。若 B 无改善，保留 A 并处理更有证据的原因。

## 本次自校结论

已检查：缺事实与非法结构分离；用户生成授权与 Gate 分离；引用修复不允许编造数据；空 patch 可正确但不是进展；候选选项不是已选字段；语义评分不只看 schema；固定开发集不伪称盲测。未实施离线 runner、真实模型评测或运行提示词切换。

数据完整性检查已执行：24 个唯一 case，12/8/4 分组正确；4 份共享材料通过生产 validator；4 份修复草稿结构合法且被引用/依赖 validator 拒绝；冻结 prompt 的 hash 正确，controller/schema 文件未改变。真实模型调用数为 0。这是评测输入检查，不是 24 条模型行为通过。

后续可从仓库根目录重复最小数据检查（不请求模型、不操作页面）：

```sh
rtk proxy node --import tsx --input-type=module - <<'JS'
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {taskMaterialSchema, validateTaskMaterial} from './src/server/task-material.ts';
const d = JSON.parse(fs.readFileSync('testing/requirements/2026-09-21-jev-mode/2026-09-28-jev-plan-eval.json', 'utf8'));
assert.equal(d.cases.length, 24);
assert.equal(new Set(d.cases.map(c => c.id)).size, 24);
assert.deepEqual(['initial', 'patch', 'repair'].map(s => d.cases.filter(c => c.stage === s).length), [12, 8, 4]);
for (const material of Object.values(d.fixtures)) validateTaskMaterial(material);
for (const c of d.cases) {
  assert(c.expected.length > 0);
  if (c.materialFixture) assert(d.fixtures[c.materialFixture]);
  if (c.stage === 'repair') {
    taskMaterialSchema.parse(c.payload.invalidDraft);
    assert.throws(() => validateTaskMaterial(c.payload.invalidDraft));
  }
}
console.log('Dataset integrity passed; model behavior remains untested.');
JS
```
