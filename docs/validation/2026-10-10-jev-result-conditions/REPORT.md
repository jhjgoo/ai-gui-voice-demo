# 局部结果独立条件：协议修复与真实博查复验

2026-10-10。参数 change 2.6/2.7、对象结果证据的局部续行。**未完成完整验收，未接入在线 Agent 的新循环，未重启服务。**

## 改动与业务价值

上轮完整任务题把“第二条写对”和“第一条不变”合在一起，第一条从 OTHER 变为 KEEP 仍3/3报告完成。本轮主 intent/value 与每条显式 constraint 各有独立正反 Noul。宿主只枚举 PLAN 数组，不拆自然语言、不按业务词判风险或完成；所有条件肯定才完成，任一确定违反为未满足，其余未知。条件正反冲突、缺答、题目与条件集合不一致均有专门消费测试。每项概率及状态保留，避免主结果遮蔽限制。

这修复结果消费协议，尚不证明任意约束判断正确。[官方 Noul 文档](https://docs.typesafe.ai/primitives/noul)建议将必要条件分别提问、在代码组合；它也允许只写 instructions。以下真实对照检验这些建议，未将 Typesafe 文档等同博查效果保证。

普通 Agent、SDK、Gate、PLAN prompt、Choice阈值均未改。Noul继续显式注入0.8/0.2实验区间，不设默认；它来自前轮开发网格，**新题意尚未完成重新校准与推广验证**，本轮仅冻结该区间比较。没有把verify_result改成每动作必经阶段。

## 真实请求结果

所有请求使用 bocha-jev-v1，完整请求、响应、时间和usage保留。重复3次不视为3个独立语义样本。

| 组 | 结果 | 解释 |
| --- | --- | --- |
| 去掉criteria：2例×3 | 0/6符合预期，均unknown | 不支持仅简化问法就能解决 |
| 去掉state.task：2例×3 | 0/6，均unknown | 不支持主任务重复是唯一原因 |
| 仅同实例前后字段并列：2例×3 | 0/6，均unknown | 输入token大幅减少仍不能正确判定；未采用该事实裁剪 |
| 本轮逐条件协议：保留/改变各3 | 3/6精确判断 | 保留3/3 satisfied；改变3/3 unknown，旧版这3例全是假完成 |
| 新留出5例×3 | 9/15精确判断 | 新值保留、缺前态、主值错误各3正确；新值改变、第二条件违反各3 unknown |
| 真实SDK四类各3 | 6/12完整 | input/select各3通过；静态入口/可编辑表单入口各3首次路由LOW_CONFIDENCE |

保留例的独立约束概率约0.803/0.168，接近实验采纳边界；不能据此宣称稳定。原改变例约0.653/0.253，未确认而非正确判出违反。留出第二约束要求已选择Blue，原生select实际为Choose；该条件约0.032/0.379，仍unknown。**不降低阈值、不把unknown算正确否定。** 缺前态expected=unknown为预先冻结oracle，不要求凭当前值猜以前是否改变。

新题协议本轮21次固定请求未见错误完成，但存在9次违反条件只能unknown。不能外推为误完成率已归零。留出只覆盖局部结果，不含自然PLAN、复杂约束或完整业务流程。

SDK独立oracle为DOM精确字段值、原生select值、事件次数、真实编辑器可见/可编辑；模型wire断言验证前后值和约束题确实进入请求。PLAN为冻结材料；不算自然语言全链验收。两个入口均在首路由被拒采纳，尚未执行页面动作，不是成功避免重复。

## 工程与独立审查

- 首次8个新增协议测试在旧代码失败，修后通过；更新旧fixture以提供约束答案，首次3个fixture失败记录保留。
- Superpowers独立只读review发现额外约束题可被消费者遗漏；已RED复现并修复题键精确匹配。
- 最终全量单元/契约 **1244通过，5跳过**；build通过。受控真实SDK边界4/4。
- 真实SDK6/12是模型与页面证据，工程绿不替代它。最终review修补仅拒绝不一致题集合，合法请求内容不变，未重复付费调用制造新样本。
- OpenSpec/migration结果见独立日志；没有新整项达到出口，原任务checkbox不变。

## 证据与复现

- `before.json` / `before.tar.gz`：本轮前src/tests冻结；`after.json` / `after.tar.gz`及`boundary-check.json`：最终范围核对。
- `no-criteria.jsonl`、`facts-only.jsonl`、`pairs-only.jsonl`：初始18次诊断；对应probe脚本在before源码上运行。后续consumer已变更，重放旧诊断应使用before版本，不能把当前consumer错误算模型失败。
- `conditions.jsonl`：用本轮`probe-conditions.ts`重建生产请求，对上轮`../2026-10-10-jev-route-outcome/preservation.json`做对照。
- `heldout.json`先冻结期望后运行；`heldout-results.jsonl`保留15次结果，未用于修改prompt。
- `sdk-live.json`及解码` sdk-live-wire.json`保留浏览器全部失败与30次请求；`sdk-controlled.json`为受控路径。
- `red.log`、`green-first.log`、`green.log`、`review-red.log`、`unit-final.log`、`build-final.log`保存失败与最终工程证据。

付费入口沿现有 `.env`，不复制key：

```sh
node --env-file-if-exists=.env --import tsx docs/validation/2026-10-10-jev-result-conditions/probe-conditions.ts docs/validation/2026-10-10-jev-result-conditions/heldout.json <新的输出文件>
JEV_LOCAL_LIVE=1 node --env-file-if-exists=.env node_modules/@playwright/test/cli.js test tests/e2e/jev-local-dispatch.spec.ts --repeat-each=3 --reporter=json
```

`calls.json`汇总69次逻辑调用、246294 input tokens；物理HTTP重试未单独记录，不能等同69次HTTP。博查实际账单价格未核验，不估人民币，不声称降低成本；多约束增题有额外token成本。

## 下一步与未完成项

该实现保留为局部候选协议：正常输入/下拉未退化，原错误完成变为未知，但模型判断仍不够。下一切片应分别处理路由低置信与“条件对应哪组事实”的语义定位，不能以再缩state或盲目改prompt代替反例验证；需要固定动态入口前后与未完成邻例，明确每一新增事实的来源和作用。完整自然PLAN→局部循环→PLAN复核、恢复8类、12类三臂/R6及Langfuse真实回读仍开放。未推广、不归档、不勾整项。
