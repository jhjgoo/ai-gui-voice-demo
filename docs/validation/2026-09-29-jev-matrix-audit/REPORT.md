# JEV 完整场景查漏与测试链路修正

2026-09-29；参数3.1、恢复1.2/2.2/3.1。上一轮为可验证进展，本轮扩展到当前debug目录，不将局部通过外推稳定性。当前任务仍参数7/9、对象5/8、恢复0/10。

## 当前结果与下一步

真实PLAN/JEV/SDK开发场景15次，**5/15完整通过**；这只是各1次查漏，并非十二类正式验收。5次包括两个无JEV调用的原生选择、两个菜单，以及后来查明未真正触发缺值回答的补值任务。所有分母/原始失败保留；没有把已保存但未结束计成功。具体覆盖差集见[COVERAGE](COVERAGE.md)。

| 场景 | 实际结果及直接证据 | 责任链与下一修复 |
| --- | --- | --- |
| 五字段原顺序 | 五值全正确但waiting_user；PLAN completion=object_state，而用户要求只填不提交；最后progress全satisfied仍发动作题，none=.99 | PLAN终点错配；恢复2.2需以只填/保存正反例评测，不能降none阈值 |
| 五字段重排 | 仅标题/金额填写，后续LOW_CONFIDENCE_STALLED；PLAN还将瞬态n0写入objectRef | 材料语义/投影候选需对照，不因重排变体名字直接归罪SDK |
| 两对象创建 | 两条持久化结果均正确，完成题yes=.67未采纳 | PLAN添加人民币等约束，完成题混有全部列表/两个对象；需区分上游多余约束与读回裁剪价值。上一轮3/3不等于稳定 |
| 原生级联 | 正确完成，JEV调用0 | 确定性路径通过，不作JEV自主提升证据 |
| 异步搜索基础 | 输入前停；PLAN将尚未加载的候选设成page_evidence gap | 虚构前置缺口，导致MISSING_SURFACE_STALLED；恢复2.2需保留可行动的初始搜索 |
| 异步搜索延迟 | JEV输入只有click候选，没有SDK实际支持的input；点击不展开，POSTCONDITION_NOT_OBSERVED | 先查controller共同候选构造和预期效果，不让PLAN修复网络或删停止规则掩盖 |
| 两菜单变体 | 均完整通过，1 PLAN、3 JEV、4动作 | 局部菜单修复仍成立；本轮不是新推广证据 |
| 途中修改两变体 | 初始553/520正确；发出task-amendment回答后没有patch，480/确认均未生效 | runner伪造questionId不属于gap，AgentCore:resumeRuntimeTask明确拒绝；真实产品也只有已有问题回答/恢复入口。需要合法主动修改通道，不能移除过期答案保护。另PLAN漏了“确认金额”用户终点 |
| 创建一次及丢回包变体 | 0动作，PLAN虚构记录字段缺口 | 尚未触发丢回包故障，不算故障恢复验证；修纯动作材料语义 |
| 大候选原生select | 选中257，JEV调用0 | 不能代替分页/折叠/虚拟列表覆盖 |
| 动作授权 | 无动作，NO_CANDIDATE_STALLED | 当前授权条件混入Dispatch语义，尚未命中授权链；不把等待算授权通过，后续独立Gate/显式授权通道核验 |
| 原debug补值 | 最终值正确，但首次observe的marker已注入66，只有1 PLAN，answeredQuestions为空 | 测试路径错误，原通过不证明gap回答；已修测试后独立复跑，见下 |

来源为`raw/diagnostic.json`各run的oracle、snapshots、runtime，以及同名models.jsonl的PLAN output/Dispatch input/output。分类区分已证实断点与仍需对照的假设，不将10次失败都称为JEV模型低置信。

## 本轮测试工具修复

先更新参数design/tasks，随后只修改runner/fixtures/对应测试，产品src代码未变，普通Agent/prompt/SDK/PLAN/provider阈值未改。

1. `--dry-run --case all`最初在模型调用前报缺smokeProbe；给已有场景补通用原语步骤。probe只验证页面操作和独立oracle，不验证模型/授权/补值。runner新增既有select原语映射：旧级联0/1；首版全目录14/18，4项误选同名label；目标增加当前动作能力匹配后18/18。最终版本再跑18/18，无真实模型调用。
2. 缺值fixture由初始marker注入改用既有userAnswers：只能在真实askUser后提交对应questionId。最初3次仍0/3、answeredQuestions均空，查明协议允许省略purpose，runner却要求严格等于input。按UI既有缺省input语义修正；action_authorization仍显式匹配，不自动授权。
3. 修正后的debug补值真实3次**3/3完整通过**：每次1个实际问题/答案、真实fill_plan_patch（baseVersion=1/2/1），页面说明与金额66符合独立oracle。PLAN调用2/3/2；第二次有额外初始材料修复，不能宣称固定一次。无执行性ReAct接管。该证据仍不是三轮补充、过期/重复答案或主动修改验收。

18项smoke同自然语言任务和expectedState保持不变；缺值答案内容不变，只纠正发送时机与身份。脚本中目标操作步骤是测试驱动，不发送给真实PLAN/JEV；期望仍由独立DOM/application state核对。测试角色与产品角色没有混合。

## 验证和审查

- SDK smoke：初次缺probe退出；select-red失败；dry-final14/18；dry-verified18/18；最终dry-complete18/18。全部失败保留。
- 真实模型：diagnostic5/15、修正fixture后purpose未匹配的supplement0/3、最终supplement-final3/3；各版原始输入输出分别保存，不拼接成单一成功率。
- 最终npm test：1055通过、5跳过；npm run build通过。已有bundle大小提示保留，不属于本轮新错误。
- 独立审查未见oracle弱化；指出省略purpose匹配与一个旧metadata断言。后者独立34通过/1失败，已同步补值由userAnswers进入的事实，最终全量通过。审查不代替真实补值回归。
- 与上一轮source-manifest相比仅benchmark runner变化，产品src散列一致；fixture和测试另外保存差分。未重启常驻服务、未提交、未部署。

主要入口（使用新的输出路径，勿覆盖历史结果）：

```sh
node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --dry-run --suite autonomy --case all --cohort all --repeats 1 --out <output>
JEV_MODEL=jev-1.13.0 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --dispatch-shape A --case all --cohort debug --seed matrix-diagnostic-20260929 --repeats 1 --out <output>
JEV_MODEL=jev-1.13.0 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --dispatch-shape A --case debug-missing-value-supplement --repeats 3 --out <output>
```

## 保持开放

参数3.1/3.2、对象3.x与恢复完整任务均未关闭。先修本轮上游PLAN/搜索候选/主动修改断点，再补COVERAGE中的差集和三版本重复对照；授权业务R6、Gate/Bocha、完整Langfuse分支、新留出仍须独立验收。本轮新定位的产品缺口不是外部阻塞，继续推进，不请求用户重复批准已授权修复。
