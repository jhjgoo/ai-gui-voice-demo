# JEV 目标续行与真实博查验收

日期：2026-10-09。关联恢复包1.3/2.1/2.2、参数包2.4/2.5、对象进度及TCON-JEV-02/03/04/05/08/09/12。**已修复三个局部问题，整体任务仍未验收。** 恢复0/10、参数7/11、对象5/8保持，不关闭完整矩阵或R6。

## 改动与用户价值

| 改动 | 原因 | 业务价值与验证边界 |
| --- | --- | --- |
| 纯约束删减时保留字段位置绑定，再用新观察读回 | 之前patch只解除约束，也清空字段绑定，已填字段被误当作label点击 | 避免补充信息后丢失进度。仅目标其他部分、值及revision完全一致且约束严格删减时保留；仍清完成结论和对象结论。9类反例覆盖新约束、不同对象/值/语义、页面改值及换document |
| 专用初始PLAN区分“延期的数据目标”和“等待动作” | “金额稍后补充”被当禁止条件，金额goal和gap消失 | 用户途中补充的信息可以进入既有问答/patch链。仅修改initial后缀，真实156次PLAN对照有局部收益，未改普通Agent |
| 优先继续当前已绑定的未完成对象；排除另一个目标竞争同一编辑字段 | 目标A低置信后转B，下一观察又回A，在同一未保存编辑框交叉写值 | 复用现有intentBindings，不新建工作流状态。校验document/valueRevision/target仍有效；排除要求唯一物理字段重叠，不把同form所有独立目标一并阻塞。8类反例覆盖完成释放、过期绑定和同form独立字段 |

SDK、Gate、置信阈值和普通Agent ReAct保持不变。实现前补充design；代码增量见[changes.patch](changes.patch)。此处“对象归属”是AgentCore中的执行状态一致性，不是SDK业务风控。

## PLAN对照

真实主模型deepseek-v4-flash、thinking关闭，使用当前工具schema；仅initial后缀单因素变化。18例×两臂×3次回归：基线43/54、候选52/54通过现有结构与显式检查；结构分别50/54、52/54。候选仍2次结构失败，不能视为全语义正确。

新增8例留出×两臂×3次：原始显式检查基线21/24、候选22/24。复核发现H07把同一表单中两个已知字段强制要求两个goal，误拒绝了一个goal包含两个正确fieldIntent的合法输出。保留原始结果，独立记录`holdout-oracle-review.json`；放宽这一过窄oracle并复核全部6个H07输出后，基线21/24、候选24/24。字段值、缺口、生成值范围和对应关系检查保留。H01未知字段与已知字段合并导致整目标阻塞是另一问题，不按H07豁免。

[plan-summary.json](plan-summary.json)记录原始分数。所有`semanticVerdict`仍为pending；本轮不能证明完整覆盖、名称备值稳定或统计显著。

## 真实浏览器全部轮次

每进程`JEV_MODEL=bocha-jev-v1`，Dispatch A，Gate关闭。自然语言组真实PLAN→博查→Chrome/SDK，无正确计划注入；冻结组另列。页面为合成测试页面，并非每刻UAT。

| 原始文件 | 完整成功 | 观察结果 |
| --- | --- | --- |
| repair-live.json | 2/3 | 注入旧非法草稿，后续真实repair/问答/patch/博查；失败仍有跨字段约束问题 |
| frozen-live.json | 3/3 | 冻结旧失败PLAN及patch，实际LLM为0；证明纯约束解除读回修复，不能替代自然语言验收 |
| supplement-final.json | 3/3 | initial候选接入后的自然语言补值 |
| two-object-final.json | 2/3 | PLAN四值完整仍发生编辑框串写，由此新增对象续行修复 |
| owner-frozen-live.json | 0/3 | 冻结上行失败PLAN，仅过滤异目标候选不够，会卡在非当前目标；此中间版不采用 |
| owner-frozen-final.json | 0/3 | 过滤+优先继续后，三次均保存正确工作餐480、无原串写；后续另一对象的排序低置信，完整任务仍失败 |
| two-object-confirm.json | 3/3 | 自然语言确认批；不能抵消其他失败 |
| supplement-confirm.json | 1/3 | 初始目标和gap已保留，但回答后旧跨字段约束残留，两次停滞 |
| two-object-release.json | 2/3 | 最终代码；失败PLAN只有两个金额value/intent，名称仅留在outcome/objectRef，保存两条空名称记录，独立页面oracle捕获 |
| supplement-release.json | 3/3 | 最终代码；真实问答及patch后说明和66正确，正常完成 |

原始成功与失败全部保留，不能选取最好的3/3作为总体结论。[browser-summary.json](browser-summary.json)含每轮页面oracle、运行身份和执行统计。`incorrectBindings`是评测指标，不代表每一次都发生字段覆盖；最终双对象失败的具体原因是名称未备值，不是本轮再次发生交叉写入。

## 遗留根因与下一步出口

1. **PLAN备值仍漏名称。** 最终失败输入明确创建两条具名记录，输出values只有553/480，两个fieldIntent只有金额。JEV收到的材料不支持生成缺失名称。下一步继续既有2.2：原始输入固定为回归，对比“新对象内容/已有对象定位/关联字段值”的语义表达；保护纯创建零值、相同合法值、多对象及无依据内容反例。之前工具说明候选无收益，不能再次盲目接入。
2. **补充回答后的旧跨字段约束残留。** supplement-confirm中说明goal带“不填金额/等金额补充”约束；patch更新金额goal却未解除说明上的旧约束。原字段读回即使已满足，仍可能进入无关label点击题并被JEV拒绝。真实拒绝是goal-desc下对“费用金额”label的动作题，不应误报为填写66被拒绝。先冻结初始PLAN、回答、patch和wire，再评测约束归属与回答后的条件更新；不能用业务关键词自动删约束。
3. **动作排序与可执行性不同。** owner-frozen-final中多个动作可执行性约0.95以上，但排序最高约0.43，低于原门槛，弃权停滞。不能将二元yes当排序必然正确，也不能降阈值硬放行。下一步按既有单方向问题约束设计受控对照，保留完整任务oracle，既要推进也不能提前保存漏字段对象。

三项属于现有完整链路的未完成内容，不以新增“通过”任务替代原出口；未接入上述下一步候选。未进行远端Langfuse闭环核对、完整十二类矩阵、R6或真实每刻UAT。本轮未统一重启服务，也未部署；测试使用独立进程和端口。

## 工程检查与溯源

- 新逻辑先红绿：纯约束解除、对象编辑串写；仅过滤版失败同样留存。初始测试helper错误另列，不当作产品根因。
- 最终单元/契约：1144通过、5跳过；控制器327通过。
- 最终build通过，包含tsc、两个Vite产物及2项产物检查；JEV浏览器契约40通过。
- OpenSpec严格校验16项通过，迁移检查684条本地链接通过，git diff --check通过；这些检查不认证产品行为。
- 工程检查证明机械边界；无法覆盖真实PLAN随机遗漏，不能替代上表的自然语言测试。
- [manifest.json](manifest.json)冻结源码、增量、runner和raw哈希。工作区dirty，HEAD不能代表实际执行版本。每批浏览器文件另带运行时源码身份。
- [raw-evidence.tar.gz](raw-evidence.tar.gz)保留数据集、所有输出、失败、源码前快照及隔离脚本；无.env。解压回仓库`.logs/jev-patch-binding-20261009`，按仓库位置重定位绝对路径。

复跑最终自然语言检查：

```sh
JEV_MODEL=bocha-jev-v1 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case two-object-create --repeats 3 --dispatch-shape A --out .logs/next-two-object.json
JEV_MODEL=bocha-jev-v1 node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case debug-missing-value-supplement --repeats 3 --dispatch-shape A --out .logs/next-supplement.json
```
