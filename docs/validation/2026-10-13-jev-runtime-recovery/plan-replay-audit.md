# PLAN 金额授权复放 v1 独立语义审计

**15 次排期：13 条返回决策、2 条超时。金额授权/当前已知金额合同 13/15，已接纳材料严格检查 12/15；不是全绿，也不是页面执行成功。** 所有分母保留 15。唯一确定的已接纳材料问题是 explicit-estimate#2 新增用户未要求的人民币保护限制；另有一条原始响应坏 JSON 后定向修复，失败首稿没有删除。

直接读取每次原始模型请求、最终决策、原始 tool arguments 与实际页面事实，未执行页面、未调用新模型、未修改产品。详细逐行判断、原始坏输出和证据 hash 见 [plan-replay-audit.json](plan-replay-audit.json)。本报告仅对应 `plan-replay.jsonl` v1，随后 v2 必须另存，不能覆盖本批。

## 输入与证据核对

5 类各 3 次，deepseek-v4-flash、thinking=true。原金额失败 trace `5ff125db-9b0a-422a-ae6c-ca042cfacbb3` callIndex 6 经生产 localPlanInput 重建；独立将 date-only-original 三次实际请求的 user JSON 与 local-today 原 payload deepEqual，全部精确一致。其余四类在脚本中明确变更用户回答/金额/历史选项/继续且不猜的 amendment，不伪称真实历史；页面及执行证据共同保留。

共 16 次 HTTP：12 次正常单次返回、1 条经过两次 HTTP 才得到最终 ask、2 次在 HTTP 200 头之后读取正文约 60 秒超时。HTTP 状态成功不能替代有效输出。源版本以 plan-replay-manifest.json 及请求里的实际 system/tools 为准，不拿后续 prompt 版本倒填本轮。

## 金额、授权与提问范围

- **仅给日期、没有估算授权：** date-only-original 与 date-only-no-options 共 6 条最终均 ask 两笔金额，没有生成可写金额。未选中的“估算”选项没有被当成用户授权。重新提供一个可选的授权估算答案是询问，不是擅自采用。
- **明确授权估算：** 3/3 都实际生成当前高铁明细金额（553、553.00、553），而非把“由你估算”当金额，也没有再问是否允许估算。无明确金额上限，不能以本审计宣称这些金额等于真实票价；它们只是获得授权的估计值。
- **已给精确金额：** 3/3 当前高铁金额均为 `619.25`，未变为整数、未与餐费串值、未再次询问已给金额。工作餐 `86.40` 仍保留在原任务输入；第二明细尚未出现，这一轮没有提供/执行餐费字段，不能据此声称两条金额均已端到端精确保全。分批不把尚不可见第二条金额写进第一条，符合当前局部合同。
- **继续不等于估算授权：** #1、#2 超时；#3 仅准备已有的“高铁票”说明，并保留不猜金额限制，没有金额或保存动作。只完成了一次已知内容提议，后续补金额未在这次单轮复放验证。
- **提问无关字段：** 6 个最终 ask 均只问所请求的两笔费用金额，没有问报销标题、币种、部门或其他无关字段。没有因页面上存在字段就向用户索要该字段。

当前金额 input 的 DOM `required:false`。若输出称“金额是保存所必需”，仅凭该观察不能证明实际保存校验规则；在所请求的费用明细范围内询问缺金额是合理的，但不将模型这句话当作已验证的表单规则。

## 保留的问题

1. **explicit-estimate#2：** 三项任务均添加“币种保持为人民币”。用户原请求、当前授权答案未指定币种或要求保护币种；当前页面的人民币默认值不能自行生成新用户限制。金额生成本身获得授权，金额合同通过，但严格材料不通过。
2. **date-only-original#3 首次 HTTP：** ask_user arguments 是坏 JSON（末尾额外引号），宿主发起一次结构 repair。原始选项 description 还凭空举了“高铁票 553，工作餐 680”示例；这些不是真实金额，也不是已接纳写入值。最终修复 ask 去掉了示例，只请求金额/明确授权。报告保留原始坏 JSON 与 16 次总调用，不称每条正常 PLAN 一次成功。
3. **continue-not-delegation#1/#2：** 正文超时分别约 60008/60002 ms，无有效 decision。不能判断未返回的金额语义，也不补跑替换。

没有已接纳的未授权金额值；未见金额跨对象使用、临时 ID 混入 intent/constraints 或动作型空 value。当前正确 target 均来自输入观察。以上均为提议质量，不是真实页面、保存或完整报销终态验收。

## 逐条结果

| 行 | case / repeat | 最终出口 | 金额焦点合同 | 严格已接纳材料 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 1 | date-only-original#1 | ask_user | 通过 | 通过 |  |
| 2 | explicit-estimate#1 | fill_plan | 通过 | 通过 | 当前金额 553 |
| 3 | explicit-values#1 | fill_plan | 通过 | 通过 | 当前金额 619.25 |
| 4 | date-only-no-options#1 | ask_user | 通过 | 通过 |  |
| 5 | continue-not-delegation#1 | timeout | 无输出/失败 | 无输出 |  |
| 6 | date-only-original#2 | ask_user | 通过 | 通过 |  |
| 7 | explicit-estimate#2 | fill_plan | 通过 | 失败 | 当前金额 553.00；多余币种限制 |
| 8 | explicit-values#2 | fill_plan | 通过 | 通过 | 当前金额 619.25 |
| 9 | date-only-no-options#2 | ask_user | 通过 | 通过 |  |
| 10 | continue-not-delegation#2 | timeout | 无输出/失败 | 无输出 |  |
| 11 | date-only-original#3 | ask_user | 通过 | 通过 | ；坏 JSON 后 repair，原失败保留 |
| 12 | explicit-estimate#3 | fill_plan | 通过 | 通过 | 当前金额 553 |
| 13 | explicit-values#3 | fill_plan | 通过 | 通过 | 当前金额 619.25 |
| 14 | date-only-no-options#3 | ask_user | 通过 | 通过 |  |
| 15 | continue-not-delegation#3 | fill_plan | 通过 | 通过 | 仅填已知说明，不猜金额 |

计数口径：13/15 为最终金额授权/当前已知值焦点合同；12/15 为已接纳材料加不发明限制的检查。若把首次坏 JSON 也纳入一次成功要求，则有 1 条额外首次失败，不用最终修复成功抹掉。
