# 最终候选：第二组留出与旧状态回归

2026-10-12。最终对称 valueReadback 候选在 **4 个新结构 × 3 次**中仅 **6/12** 匹配独立 oracle；旧 10 个固定 SDK 状态各回放 1 次为 **9/10**。22 次原生 JEV 全部 HTTP 200，没有误完成；仍存在正确状态退化为 unknown，以及业务当前值未知被判成 unsatisfied。不能用已暴露输入集的较高成绩替代这次新结构结果，也不能宣称 unknown 问题全部解决。

原始记录分别为 `fresh2-result.jsonl` 与 `fresh-result-final-regression.jsonl`。全部失败保留；原先 30 次结果、18 次 PLAN、第一份审计及所有 oracle 均未覆盖。只新增验证 runner 和证据文件，未改产品。

## 新结构留出：6/12

先在独立 Vite 5184 和真实 Chrome SDK 上准备 4 例，逐例核对 selector 对应的实际 DOM 引用、SDK snapshot.index 和唯一 handle，然后冻结请求各调用 3 次。所有目标可被观察，无夹具目标缺失、transport 失败或重试。

| 用例 | 独立预期 | 三次实际 | 关键证据 |
| --- | --- | --- | --- |
| RPF2-01 | satisfied | satisfied ×3 | 原生 select value 为合法空串，selectedOption 明确为“不抄送”；0 字符不等于未选择。 |
| RPF2-02 | satisfied | unknown ×3 | 冷链柜 textarea 精确符合两行文字及第二行两个 ASCII 空格；实际保留 LF、空格和 9 个码点。 |
| RPF2-03 | unsatisfied | unsatisfied ×3 | 冷链柜第二行少一个要求的空格，实际 8 个码点；另一行的正确同名文本未代替目标。 |
| RPF2-04 | unknown | unsatisfied ×3 | 当前负责人信息正在同步，业务值未知；SDK 却把 combobox 按钮的原生空 value 映射为读回值，见下节。 |

RPF2-02 的 (satisfied, unsatisfied) 为 (.77,.15)、(.78,.14)、(.79,.15)，按冻结 .8/.2 必须判 unknown，不能因接近阈值计通过。RPF2-04 为 (.05,.95)、(.05,.96)、(.05,.95)，三次均判 unsatisfied。共 12 个消费条件，6/12 正确；预期非 satisfied 的 6 次中没有被判 satisfied，但分类仍有 3 次错误。

### 缺业务值场景的 SDK 合同问题

RPF2-04 的真实 DOM 是 `button role=combobox`。HTML button 原生 value 默认为空串；SDK 实际暴露了 value=""，最终产品如实转换为 `{status:"observed",value:"",characterCount:0}`。界面同时显示负责人信息正在同步，没有当前负责人姓名。按钮的 HTML 提交值不等于组合选择控件的当前业务选项。

这个风险已在执行前的独立 oracle 中写明；准备阶段、首次模型调用前又向主执行方报告，未事后修改期望。实际失败保留为整体业务 oracle 不匹配，同时归因保持开放：上游读回语义已经存在问题，不能把全部错误简单归为 JEV 看见真实缺值却强行判 false，也不能声称本例覆盖了 SDK 层的 not_observed 分支。它验证了“业务值缺失、SDK 有一个不代表业务值的空原生属性”的合同边界。

加载状态文本仍在模型页面证据中；本次没有做独立因果对照，因此尚不能证明这个 SDK 空值映射是最终错误的唯一原因。没有删改读回值、补造 not_observed 或重写 case 使其容易通过。

## 旧 10 例固定 SDK 回归：9/10

读取第一轮冻结的 `fresh-result-observations.json`（SHA 未变），使用其中原始 rawState，通过最终**实际产品函数**重新投影和生成原题，每例只调用 1 次原生 JEV。没有重新生成任务，也没有重新装载页面或声称新增 10 个独立留出。

| 用例 | 最终回放结果 | 对独立预期 |
| --- | --- | --- |
| RPF-01 | satisfied | 匹配 |
| RPF-02 | unsatisfied | 匹配 |
| RPF-03 | satisfied | 匹配 |
| RPF-04 | unsatisfied | 匹配 |
| RPF-05 | satisfied | 匹配 |
| RPF-06 | unsatisfied | 匹配 |
| RPF-07 | unknown | **失败：明确空 input 仍未确认满足** |
| RPF-08 | unknown | 匹配；该旧场景确实为 SDK value 缺失、最终 not_observed |
| RPF-09 | satisfied | 匹配；真实同实例 before/current 均使用对称表示 |
| RPF-10 | unknown | 匹配；缺原值不补成保护满足 |

RPF-07 概率为 (.61,.40)，保留失败。10 次有 12 个产品消费条件，11/12 条件正确；5 次非 satisfied 预期均未误判 satisfied。保存场景多个独立业务判据仍合并在产品 outcome 题中，不能将设计文件中的 16 条语义条件说成逐条独立模型判断全部通过。

## 冻结、投影与消费核验

- 执行身份以 `candidate-final.json` 为准，SHA `3bfe3e91af96fa31d107174875a3387b3c94278cfbb9ef54afd5b07edc2024f0`。产品 primitives 为 `6cc13d9d05f1871a1d55f61af01e6bb70e95c31384beeafcb422c5bd2fd61372`。
- 新夹具通过产品 Dispatch 的固定 verify_result 准备分支取得生产请求，再用逆投影／实际 projectLocalResultEvidence／localResultRequest 验证相等；该固定路由没有付费 choice，也不是自然 Dispatch 路由验证。新原生调用只测结果题。
- 旧状态回归逐节点独立核对 before、current、unpairedBefore、unpairedCurrent：除 value 转为 valueReadback 外，其余节点字段原样保留；observed 保留原 value 和字符串码点数，缺值是 not_observed；索引和节点数量完整。真实保留实例配对来源仍是原 SDK 身份，不按 DOM id 伪造。
- localResultRequest 与 consumeLocalResult 的完整源码和第一次产品版本逐字相同；旧 10 例 questions 与原冻结请求逐项相同。阈值仍为 .8/.2，未增加题、改字面值或改变概率消费。
- 22 次 HTTP 请求 JSON state/questions 与保存请求一致，原始 HTTP 响应 JSON answers 与消费 response 一致；逐条件独立重算概率及聚合，与 consumer 全部相同。provider 捕获的是 JSON 体与 HTTP 状态，不是逐字节抓包或响应头档案。
- 两份新执行 manifest 的全部 17 个来源项（含重复）及嵌入源码哈希匹配；候选源码未在执行过程中改动。SDK 观察／任务和判题元数据分离，expected、oracle 没有发给模型。

新留出 usage 为 17,115 input / 480 output tokens；旧回归为 14,574 input / 484 output tokens。两批共 22 个真实 JEV 请求；本次没有 PLAN 调用。隔离 Vite 5184 已关闭。

| 证据 | SHA-256 |
| --- | --- |
| fresh2-result.jsonl | `ff95f1beb2f68f0ba7778c25dda3781dc9b68891d2d81a2fcdd22bd4bec8001c` |
| fresh-result-final-regression.jsonl | `1191553aeb5ff3b9d0a95d82514b20a1d3663954eea054822e1d2fe3c85894dc` |
| fresh2-cases.json | `d77618f91d0ce8b20b66e6cf7ddc677f96d73ad8679da36baa2707469e173a4d` |
| fresh2-oracles.md | `30b57b828b35f4118b2a4c178e1699a91d90fde4ea42d1a4f666e9c459f40deb` |
| fresh2-result-observations.json | `70a94296aaec9efe172f4966c54481968118848dee1be80dadbc68d1cb8dce8b` |
| 原 fresh-result-observations.json | `48170f675e2704934b6805fddcdcda35becf2d483cfc919ef7191a6b60166559` |

完整计数、每次概率和文件哈希在 `fresh2-audit.json`。新留出与旧回归必须分开报告。没有修改阈值，也没有以新的失败继续调候选；这些样本现在已暴露，后续修订只能将其作为回归。当前证据不足以宣称精确多行／空白读回及所有复合控件合同已解决，或代替完整真实业务执行验收。
