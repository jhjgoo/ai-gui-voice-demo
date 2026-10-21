# JEV 可编辑搜索候选与选择读回

2026-09-29；关联参数3.1、对象读回及恢复2.2，TCON-JEV-01/02/06/09/12。范围与验收先补入现有design/tasks再实施。参数7/9、对象5/8、恢复0/10保持开放；本报告不认证完整矩阵或业务推广。

## 根因与改动

1. goalCandidates把所有combobox放入点击分支并continue，丢失SDK明确提供的input。现在可输入且非readonly控件继续生成input；保留展开候选，未删竞争项。
2. input后的query同值被机械field_state读回认作实体选择完成。复用intentBinding的selectionPending，直到关联选项成功且新观察确认收起/selected才清除；普通展开不能清除。
3. option click的expectedEffect是已存在的query同值，SDK alreadySatisfied合法跳过实际派发。Dispatch对同值选项省去该提前满足断言，保留controller独立读回；SDK本身不修改。
4. 有效pending同值且弹层收起仍可展开；否则同时删除input/click会形成死路。

唯一产品源码变动为src/server/jev-fill-controller.ts。完整source身份见[source-manifest](source-manifest.json)；增量与原文见[turn.diff](turn.diff)、raw/before和after。普通Agent prompt/ReAct、SDK、PLAN prompt/schema、Gate及阈值保持本轮起点版本。

## 测试与全部尝试

使用现有真实Chrome/SDK和async-search fixture。机制层PLAN/选择响应受控，仅隔离候选与读回，不冒充真实模型。页面实际selectedEntities ID作为独立oracle，不能只断言输入文本相等。

- browser-red.log：2失败，SDK提供input而Dispatch给click。
- query-only-red.log：2失败，仅修候选后query文本被误报complete。
- browser-green.log：2失败，选项click被SDK already-satisfied跳过；selection-diagnostic.log保留完整not-sent证据。
- browser-final.log：基础/延迟2通过；尚不能声称反例完整。
- rejected-red.log：1失败，无效选择仍误报complete。
- browser-selection-final.log：基础/延迟/选择未生效3通过。
- collapsed-red.log：1失败，同值收起后NO_CANDIDATE。
- browser-regression.log：整个观察文件37通过，含最终4项搜索测试与既有只读/层级/菜单等回归。
- unit.log与unit-final.log均1055通过、5跳过。
- build.log首次TypeScript unknown→string错误，已修；build-final.log构建通过（含2项产物检查）。

命令：`npx playwright test tests/e2e/jev-observation.spec.ts`、`npm test`、`npm run build`。定向红测使用同文件`-g 'editable search selects...'`。所有原始输出保留在raw，不仅保留最终绿测。独立审查P1/P2及复核见[review](review.md)。

## 真实模型链路

命令：`JEV_MODEL=jev-1.13.0 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --dispatch-shape A --case async-search --seed editable-search-20260929 --repeats 3 --out .logs/jev-editable-search-20260929/live.json`。

Typesafe jev-1.13.0，DeepSeek真实PLAN，Gate Off；具体配置/响应模型/输入输出见[完整run](raw/live.json)及raw中对应models.jsonl。两变体各3次，共**2/6完整成功**，各自1/3；失败保留分母。成功均实际写query并选中实体ID，1次PLAN，无recover/verify/ReAct fallback。

4次失败：1次PLAN制造page_evidence gap阻断Dispatch；3次在click/input两个相关合法候选间分散，candidate_feasible选input的概率分别.61/.73/.79，未达到原.8阈值。next_action与feasible均倾向input但不足采纳。失败都在实际动作前，未发现本次6次中的错误实体保存。不能将机械修复或模型倾向正确宣称稳定可用，不能由本样本计算整体速度/成本收益。

## 待完成

先固定失败与成功wire做单因素对照：PLAN真实gap/终点/意图角色；候选事实是否足以区分input与展开的下一步价值，保留候选和阈值。自由输入combobox无精确选项的完成语义未解决；真实宿主collapsed代理证据仍需独立实体验证。继续完整十二类三臂/重复矩阵、PLAN新留出、恢复/主动修改/Gate/Bocha/Langfuse及R6，不能缩减原scope。

未统一重启开发服务，未提交、发布或归档；运行命令使用隔离测试浏览器，不证明用户现有服务加载版本。
