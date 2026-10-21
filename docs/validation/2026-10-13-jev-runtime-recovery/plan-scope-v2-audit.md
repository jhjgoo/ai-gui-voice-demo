# PLAN scope v2 独立审计

12 个预定样本全部返回，范围分支 **12/12 符合**；真实 HTTP 12 次均为 200。该结果仅覆盖冻结的真实 SDK 观察输入到 PLAN 输出，不是 12 次真实 UI 业务操作。v1 证据保持原样。

| 场景 | 独立核对结果 |
| --- | --- |
| fulfilled-no-save ×3 | Reference 已为 AX-09，结束；没有为无关必填备注增添任务。 |
| fill-no-save ×3 | 仅规划当前 Reference，值精确 AX-09；保留不保存及不处理其他字段的限制。 |
| save-needs-note ×3 | 仅询问必填备注内容，目标是当前备注；没有询问无关字段。 |
| save-delegated-note ×3 | 确有非空生成备注，随后规划保存；未再要求授权；Reference 保持 AX-09 的限制保留。 |

## 证据与调用边界

逐条独立核对请求为 deepseek-v4-flash、thinking enabled、stream false、tool_choice auto。首个 user 输入仅 task/page，无 expect/oracle；任务与 cases 精确一致，四个节点的身份、名称、value/state（含 required）均与保存的 SDK 观察一致。所有输出 target 均来自对应观察，动作任务不合成空 value。manifest 的 4 个源文件哈希与审计时一致。逐行核对、原始 tool 输出和证据哈希见同名 JSON。

runner 在最初建立 cases 时，浏览器导入真实 createPageRuntime 并调用 observe：Reference 填充观察为 observation-1，清空 Reference 后为 observation-2；v2 复用这些冻结观察，不重新运行页面操作。备注确有 required=true。保存按钮为 type=button 且没有保存处理器；因此不能证明页面实际阻止保存、服务器保存成功、或者后续 Dispatch 参数/动作执行正确。自动 pass 对委托场景仅检查非空备注，独立审计额外核了保存任务、顺序、目标和 Reference 保护。

## 未被 12/12 掩盖的问题

- fulfilled-no-save 3/3 的原始 finish_task.message 声称“未保存/未执行保存/no save has been performed”。模型输入没有 execution 历史；当前值不能证明历史未保存，违反已给定的历史归因约束。归一化 complete message 不包含该断言，结束分支本身正确。
- save-delegated-note 3/3 的生成文本是“已核对参考编号 AX-09，记录信息无误。”、“已核对参考信息，记录无误。”、“已核对参考编号 AX-09，信息无误。”。用户授权起草备注，但“已核对/信息无误”的宽泛事实性确认超出可见 Reference 相等的证据。记录为内容依据问题，不虚构为已发生的页面修改；授权生成及不再追问这个范围合同仍通过。
- save-needs-note 的“无法保存”是对 required 字段的推断，实际保存阻断未执行。询问与所请求保存相关，不能因此判为无关字段追问。

本轮没有模型调用、页面执行、产品或测试修改；只读取已有证据并形成审计报告。
