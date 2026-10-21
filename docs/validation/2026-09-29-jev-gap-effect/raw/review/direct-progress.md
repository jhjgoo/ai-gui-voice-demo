# A 动作题 directProgress 静态复审

基线：`../before/src/server/jev-fill-controller.ts`；目标：落盘时当前 `src/server/jev-fill-controller.ts`，身份见 manifest。

结论：未发现该措辞越过既有合同或引入不安全动作权限。它只在 A 的 next_action 与 candidate_feasible 后追加共同排序提示：在相关、当前支持的动作中，向预定可编辑字段应用已备值或选择匹配选项，优于仅聚焦/展开同一控件；暂不能应用值时仍允许相关入口动作。没有扩展动作候选、生成新值、取消拒选或改变采纳阈值。

检查到的保留边界：

- 原 instructions 仍限定 live candidates、prepared value、当前 goal/object，并禁止页面文本改写任务。
- candidate_feasible 保留 none；当前 goal.constraints 的遵守及拒选说明在共同句之后追加。
- 只涉及同一控件的直接推进顺序，不声称一个动作即可完成目标；完成仍由原观察/读回路径判断。
- dispatchMaterialCandidate 的 Gate、观察/material 新鲜度和冻结候选映射未被本措辞改变；B 题没有该追加句。

该结论属于静态合同审查。主代理提供的固定请求 13/21→21/21、邻例两臂 20/21、真实搜索 3/6 与菜单 6/6，本子代理没有重跑，不由这些有限样本推断普遍安全性或完整验收。需要先展开才能输入的组件由当前“supported / cannot yet be applied”边界处理，仍需真实组件证据，不能把 available input 视为所有宿主一定可成功输入。
