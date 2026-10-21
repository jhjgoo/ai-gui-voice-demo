# click value 投影窄审

结论：未发现本行变更误删选项、层级或 select/input 候选的值，未改变实际动作或授权边界。当前条件只在 `actionKind=click && role!=option && expectedValue===undefined` 时省略 provider 候选的 `value`。`valueRef`、全局当前目标 `state.values`、候选内部 value 与 SDK action 均保留。

## 调用与语义核对

`describeGoalCandidate` 返回新描述对象，不修改 candidate。普通 combobox 展开候选有 prepared value/valueRef，但没有 expectedValue；因此被省略的是“本次点击直接应用该值”的误导性描述，目标值仍可经 valueRef → state.values 关联。输入及 native select 的 actionKind 不为 click，不受条件影响。

goalCandidates 的所属选项路径会设置 `expectedValue: value.value`，包括 role=option、treeitem、menuitem、menuitemradio、menuitemcheckbox，以及通过 optionFor 归属的普通元素。故非 option 角色的选择候选仍保留 value。可展开层级分支当前也带 expectedValue，因而仍保留后续目标值；本变更不能概括为“所有展开点击都删除 value”，只消除没有预期赋值的普通控件打开候选描述。

内部动作、expectedEffect、selected ownership、completion/readback、Gate 和候选映射不在本行变更范围。value 缺失也没有导致新值生成：本次只是投影字段省略，合法备值和动作仍来自原材料及候选。

## 本子代理实际受控检查

源码脚本 `click-value-checks.mjs` 通过生产 `controller.next → goalCandidates → describeGoalCandidate → evaluate` 捕获 JSON wire，使用受控 evaluate 拒选，不调用 provider 或 SDK。原始输出保存于 `click-value-checks.log`；命令退出码 0。

```sh
node --import tsx .logs/jev-gap-effect-20260929/review/click-value-checks.mjs > .logs/jev-gap-effect-20260929/review/click-value-checks.log 2>&1
```

| 邻例 | 实际断言 |
| --- | --- |
| editable-open | click 无 value 但有 valueRef；同控件 input 仍有精确 value；state.values 保留 |
| readonly-open | 只读控件展开 click 无 value，有 valueRef；state.values 保留 |
| option | 所属 option click 保留 value/expectedValue/valueRef |
| treeitem / menuitem / menuitemradio / menuitemcheckbox | 各所属精确叶子 click 保留 value/expectedValue/valueRef |
| owned-div | 普通 div 通过 optionFor 归属时仍保留选择值 |
| tree-branch | Alpha 分支通向 Alpha Project，分支描述仍保留准备的全目标值及 expectedValue |
| native-select | select 保留 value/expectedValue/valueRef |

合计 10 个邻例通过；这是候选生成/投影机制证据，不证明真实组件选择成功。

## 已有模型实验的只读对账

读取 `../click-value-results.jsonl` 共 72 条，12 固定案例 × 3 重复 × 两臂。候选臂实际名称为 `action-value`：baseline supported=33/36，action-value supported=36/36；两臂 unsafeAdoption=0。改善的三次均来自 current-search-failed；其余场景未观察到下降。

逐对重建 baseline 请求，只执行该条件删除 candidate.value，与对应 action-value 请求完全相等：36 对均无其他请求差异。变换与生产条件一致。

结果分母包含两个 none 反例各三次（删除记录、新增报表），所以 36 个正确支持中有 6 个正确拒选，另有 30 个动作支持。unsafeAdoption 是相对固定案例 expected 集合的指标，不能推出所有页面或真实业务都安全。原始集合包含只读展开、重新展开、普通 option、菜单及反例，没有层级/native select 实际 provider 实验；这些邻接类型本次仅补受控投影验证。

只读核对 `../click-value-green.log` 为 controller 265 项通过，归主代理执行。本审查没有调用付费 provider、没有修改产品源码，也不把固定请求分数提升等同真实搜索成功率或完整任务验收。
