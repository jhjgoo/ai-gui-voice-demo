# 从任务材料到JEV问题：首轮实施与验证

日期：2026-10-09。HEAD `45e81e49f541c5ede9d9dece43adc36d1bb48516`，大量历史dirty变更保留；本轮差异以[实施补丁](implementation.patch)和[前后hash](source-hashes.json)为准，不以整个git diff冒充本轮工作。

## 交付与边界

- 专用PLAN提示词：将“需要的值”收敛为用户要求或实际观察到的必要输入；gap.detail应指出依据；新建仅保留实际给定属性，不从“创建”推测必填资料。initial/patch共用此合同，repair沿initial继承。没有业务答案、固定金额、删gap规则或新增在线审批节点。
- Dispatch视图：从显式intent/valueRef解析候选的`intent.meaning`、`targetValue`和共同读回；字段含义、值及进度无需跨表拼接。意图的目标值不等于该click的写入值，结构入口无关联时不附意图。保留原共享表、完整候选、短ID映射、题意、阈值与分页。
- 普通Agent、SDK、Gate、TaskMaterial schema和provider配置未改。题意优化2.7尚未接入；不因Typesafe暂不可用就未经对照换题、降阈值或改默认provider。

## 根因依据与对照

最新历史6次PLAN失败：用户只要求创建一次，页面仅有一个入口，PLAN却询问名称/类型/金额。现有禁止隐藏控件gap的指令没有解决“创建是否隐含必填属性”的歧义。下面只改变提示词；输入、工具schema、模型、thinking和阈值保持一致。

模型请求为deepseek-v4-flash、thinking关闭，实际响应model_name记录在原始输出。每配置交错3次，既有runner保留全部结果，不隐藏repair或失败。

| 运行 | 基线 | 候选 | 结论 |
| --- | --- | --- | --- |
| 第一轮：10例×3 | 结构28/30；显式检查25/30 | 结构30/30；显式检查28/30 | 原创建仍2/3虚构gap，未采用此候选 |
| 第二轮：同10例×3 | 结构29/30；显式检查26/30 | 结构29/30；显式检查29/30 | 创建3/3无虚构gap；真缺值保留询问，另1次约束结构非法；进入开发版本验证 |
| 候选冻结后的新8例×3 | 结构22/24；显式检查19/24 | 结构23/24；显式检查21/24 | 不等于完整语义验收；失败保留如下 |

**显式检查**只核对预先定义的值、对象分组、gap数量和终点类型，不把pending评测自动计为业务成功。人工阅读发现：新留出仍有1次清空筛选被规划成无值field_state、2次repair没有保留待定标题gap；其余输出也不据此宣布整个PLAN契约通过。原始输出中偶尔混入未来页面说明，仍需完整材料语义审查。

数据入口：[开发对照](../../../testing/requirements/2026-09-21-jev-mode/2026-10-09-jev-question-plan-eval.json)、[本轮新留出](../../../testing/requirements/2026-09-21-jev-mode/2026-10-09-jev-question-plan-heldout.json)。两者现在都属于已看过的回归资产，下次不能当新盲测。candidate2为当前本地候选，candidate保留首轮未采用方案。预期不发送给模型。

## 实际浏览器链路与阻塞

隔离Chrome、真实SDK、自然语言、真实PLAN与真实JEV请求：创建正常/丢回执变体各3次，共6次，均产出无gap材料并进入Dispatch；另跑真实补值场景3次。**全部9次最终waiting_user，0次页面动作，0次完整成功。** 补值任务先推进独立可填目标，尚未触发用户回答；因此不能声称真实gap回答/patch续行已验收。丢回执变体未发生执行，故障也未命中。

共同阻塞为PROVIDER_UNAVAILABLE。对其中一份实际wire独立请求Typesafe，返回 **HTTP 451**：`{"title":"Typesafe is not available in your region.","status":451}`。无JEV答案，不能推断新视图正确率/置信度/速度或依此改采纳逻辑；未循环重试或更换网络。没有本轮远端Langfuse完整分支验收。

## 机制验证与审查

- 新候选引用/重排测试先2项失败，投影实施后相关312项通过。
- 首轮全量2失败：一项旧提示词逐字断言；一项新增测试错误地要求只剩结构入口时仍存在字段意图。分别更新合同文字检查、改为确认入口不继承无关意图，保留红日志，未为该fixture增加产品分支。
- 最终 `npm test`：**1094 passed、5 skipped**；相关Playwright：**40 passed**；`npm run build`及产物检查通过。这些只证明机制/模式回归，不证明真实模型业务成功。
- 本轮自行复核：显式引用解析不依赖数组顺序；读回unknown保持unknown；候选预期值与页面事实分开；原绑定、版本、分页和拒选消费者未改。未声称进行了独立代理审查。
- 普通Agent源文件和材料schema前后hash相同；模式回归包含全量既有测试。未统一重启/部署用户服务，测试使用隔离浏览器；不能据此宣称运行服务已加载最终版本。

## 后续与任务状态

参数包仍 **7/11**，恢复包 **0/10**、对象包 **5/8**。2.6仅工程局部完成，真实JEV决策对照未完成；2.7的只视图/只问法/组合对照因provider阻塞未执行。3.1十二类三臂、3.2收益与业务R6保持开放，不重写门槛。

恢复provider可用性后先对当前冻结视图做真实同输入对照，再改问法；按原合同完成真实缺值→回答→patch及完整任务。PLAN残余结构/repair语义失败继续归恢复2.2，不用更多置信度规则掩盖。当前本地候选可由实施补丁定向撤回，不覆盖旧未知回执/对象读回修复。

原始证据位于`raw-evidence.tar.gz`，展开保留`.logs/jev-question-design-20261009/`路径，含全部168次离线PLAN记录、9次浏览器运行、provider核验、红绿日志与冻结源码，不含.env/key。统计见[summary.json](summary.json)。

复现入口（必须使用新输出路径，避免覆盖本轮失败）：

```sh
node --env-file-if-exists=.env --import tsx scripts/evaluate-jev-plan.ts --dataset testing/requirements/2026-09-21-jev-mode/2026-10-09-jev-question-plan-eval.json --candidate-key candidate2 --live --repeats 3 --out <new-output.jsonl>
node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case unknown-dispatch-result --repeats 3 --dispatch-shape A --out <new-browser-output.json>
npm test
npm run build
npx playwright test tests/e2e/jev-mode.spec.ts tests/e2e/jev-observation.spec.ts
```
