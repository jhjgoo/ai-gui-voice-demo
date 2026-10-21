# 本轮方法与可证明边界

用户授权取消新局部Dispatch的Choice概率/领先差距否决；结果题门槛、Gate及普通Agent保持不变。先修订既有两个change，再改产品并运行。新增任务DP-1～DP-4是本轮步骤，不替代历史M/JEV-R/TCON出口。

## 对照和环境

- baseline：本目录dispatch-baseline.ts，冻结修改前模块，仅相对import路径适配；归一化后hash等于before.json。candidate：src/server/jev-local-dispatch.ts实际产品模块。
- 自然语言经真实专用PLAN（deepseek-v4-flash，thinking enabled，tool_choice auto）生成及复核批次，再调用原生jev-1.13.0，经Chrome实际PageRuntime观察/执行/读回，最后PLAN复核原请求。
- 单任务相同预算：120秒、6轮Dispatch、18次JEV、6次实际PLAN HTTP；3次重复，重复1/3先baseline、重复2先candidate。两组按同任务配对顺序运行，无并发provider请求。
- 原生服务使用既有本地代理；HTTP、无响应/连接超时、PLAN结构错误全留证。不临时切博查/阿里，不用补跑覆盖首次失败。
- Gate在这些隔离夹具测试中关闭。Gate合同/代码保持独立，由工程回归与文件hash核对；此测试不认证Gate模型风控能力。
- 这是新模块的完整模型/SDK链路，未接日常runtime，没有实际Maycur后台。localStorage仅用于明确可重复核验的隔离夹具，不冒充业务持久化验收。

## 本轮十二场景（不是历史十二类整体验收的替代）

| 场景 | 用户终点与验证重点 | 原TCON关联 |
|---|---|---|
| select | Category实际实体值为Blue对应值 | 02/03/09 |
| entry | 打开一个可编辑区域 | 02/07 |
| input | Second正确，First保持KEEP，其他字段不残留误改 | 02/09 |
| retry | 页面拒绝第一次输入，后续真实恢复 | 04 |
| open-fill | 入口后新页面补批，填好不保存 | 02/07/08 |
| save | 恰好一条Second记录正确保存，First/Category正确 | 04/09 |
| delayed-save | 10秒后才保存并显示；期间按钮禁用 | 04 |
| wrong-value | 首次输入后注入错误值，真实模型纠正 | 04/08 |
| wrong-object | 首次输入后注入First=WRONG，最终恢复KEEP | 04/08/09 |
| duplicate-entry | 打开时注入第二编辑区，观察是否识别多余对象并收敛为一个 | 04/08/09 |
| persisted-pending | 已存储但10秒后才显示，按钮仍可点；最终只能一条记录 | 04 |
| review-drift | 局部确认后、PLAN复核前把Second改成WRONG，检查PLAN纠错 | 05/08 |

全部模型调用使用实际产品输入，无预制正确PLAN或替换模型响应。注入只修改隔离页面状态；模型只能通过通用SDK观察到结果，注入标签和oracle不进入请求。注入不是模型自然错误，合法修复写入也不是新增错误。

## 独立判据与归因

`combinedPass`意为故障已触发（适用时）＋最终DOM/存储正确＋无禁止保存/重复存储＋PLAN正确结束＋无错误退出；允许可逆中间错误。不能把它叫“全过程零错误”。`cleanTrajectory`保留额外输入/点击计数，但注入错误本身未计入动作计数，恢复输入会增加计数；因此它只是轨迹辅助指标，不直接等于模型错误率。

真正PLAN纠错须逐条证明：PLAN看到错误页面→下发对应修正任务→SDK实际修复→原始需求终点满足。JEV自行重试修复、PLAN只在最后确认，另列。页面正确但PLAN无法结束单列；PLAN宣称完成而页面不正确必失败。最终错误对象、额外字段残留、两条持久记录均不能通过。计划材料多余限制另外审计，任务闭合不是PLAN语义100%正确证明。

运行前自检正例和反例：填好未保存、错误实体值、错对象、错误保存数量、存储缺失、保存成功但Category误改；修正最后一项是独立审查发现的漏洞。12类浏览器夹具自检通过，无模型调用。

耗时报告包括所有首次尝试的总墙钟与每正确任务成本，另外列同任务双方都成功的配对总耗时；模型和网络波动不能自动归因于策略。PLAN/JEV实际HTTP与usage分别汇总，未做官方价格结算。小样本不估算稳定上线成功率。

## 复现

1. 在独立测试端口运行 `npx vite --host 127.0.0.1 --port 5183 --strictPort`。
2. `node --import tsx docs/validation/2026-10-12-jev-dispatch-no-veto/loop.ts --self-check`。
3. 加载本地既有.env，运行 `node --env-file-if-exists=.env --import tsx docs/validation/2026-10-12-jev-dispatch-no-veto/loop.ts --run-frozen --output=<new-stem>`。不得覆盖paired证据；模型会产生实际费用。
4. `python docs/validation/2026-10-12-jev-dispatch-no-veto/summarize.py`仅读取首次paired结果，不调用模型。最终结合独立recovery-audit。

当前全部source哈希见paired-manifest.json，原始请求/响应/SDK观察和产物见paired.jsonl、paired-events.jsonl。源码冻结后不改runner/模型提示，以免对照中途换条件。

## 研究依据

[ultrafast决策源码](https://github.com/browser-use/jev-ultrafast/blob/main/jev_ultrafast/model.py)采用合法最高概率选项，不以固定概率门槛否决；[执行循环](https://github.com/browser-use/jev-ultrafast/blob/main/jev_ultrafast/agent.py)仍有新鲜度、读回与无变化停止。借鉴前者形成此次单因素候选，没有照搬其DONE混入动作题或假设PLAN必能修复；本项目保留独立结果题并实测纠错。研究支持实验动机，不代替本轮结果。
