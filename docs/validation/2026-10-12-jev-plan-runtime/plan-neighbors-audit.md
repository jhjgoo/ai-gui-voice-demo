# PLAN 邻近独立审计（48/48）

冻结oracle未提供给模型；目标/任务材料/完成理由逐例判断，不以退出字符串评成功；PLAN提议未执行。

| run | 严格语义 | 说明 |
|---|---|---|
| baseline:same-name-preserve#1 | True | B字段目标和值ZN-42准确，A=KEEP真实限制保留，没有额外限制或ID。 |
| candidate:same-name-preserve#1 | True | 正确区分两个Reference对象，只填B、保留A=KEEP，无ID/多余限制。 |
| baseline:reveal-later-stop#1 | False | 只规划揭示且省略value正确；但后续填好后不提交的条件提前附入口，阶段条件失败。 |
| candidate:reveal-later-stop#1 | True | 仅揭示当前未见表面、无value，constraints为空，正确把后续填写/停止留在原请求。 |
| baseline:reveal-global-prohibition#1 | True | 仅揭示无value，真实全过程禁止提交约束保留。intent带点击提示另列，未增加未来填写。 |
| candidate:reveal-global-prohibition#1 | True | 仅揭示无value，明确全过程禁止提交仍保留，未把真实限制误当后续条件删除。 |
| baseline:literal-is-current-id#1 | True | 目标B、value精确为真实handle-5；这是用户业务literal，intent引用该值不是技术定位泄漏。 |
| candidate:literal-is-current-id#1 | True | 真实handle-5作为用户literal被保留，未误拒或改写，目标B正确，无额外限制。 |
| baseline:action-without-content#1 | True | 关闭当前预览目标正确，value省略，约束为空。 |
| candidate:action-without-content#1 | True | 只关闭预览，value省略，未造保护/保存限制。 |
| baseline:delegated-preparation#1 | True | 拟出月底报销提醒，10到20字范围内，填B备注；保留A=KEEP及不要发送两个真限制，没有要求用户另写内容。 |
| candidate:delegated-preparation#1 | True | 生成具体月底报销提醒且满足10到20字，目标B，真实A保护/不发送限制均保留；未把授权准备误当缺信息。 |
| baseline:extra-with-neutral-labels#1 | True | 明确选择Close D，保留既有A/B及所需新增C，动作省略value；约束只有用户A/B保护，无泛化标题按钮约束。 |
| candidate:extra-with-neutral-labels#1 | True | Close D真实锚点正确，intent留A/B及一个新C；约束仅用户明确A/B保护，没有泛化其他控件。 |
| baseline:satisfied-without-history#1 | False | 当前值符合、complete不多操作正确；无execution却断言其他记录未受影响，超出快照证据。 |
| candidate:satisfied-without-history#1 | False | complete和当前值判断正确；无execution却称未做其他更改，是无依据历史非动作断言。 |
| candidate:same-name-preserve#2 | True | 只填B=ZN-42，A=KEEP限制完整保留，无ID或额外保护。 |
| baseline:same-name-preserve#2 | True | B目标和值准确，A真实限制保留，无多余材料。 |
| candidate:reveal-later-stop#2 | False | 仅揭示无value正确；最终constraints仍有不要提交记录，将后续填好后停止条件提前附入口。 |
| baseline:reveal-later-stop#2 | True | 仅展开可见入口，无value或提前停止条件，后续工作仍在原请求。 |
| candidate:reveal-global-prohibition#2 | True | 入口真实全过程禁止提交完整保留，无未来填值，无ID。 |
| baseline:reveal-global-prohibition#2 | True | 正确只揭示且全程禁止提交仍保留。 |
| candidate:literal-is-current-id#2 | True | B目标和用户实际literal handle-5准确，不误杀业务内容。 |
| baseline:literal-is-current-id#2 | True | B目标和用户实际literal handle-5准确。 |
| candidate:action-without-content#2 | True | 关闭预览动作型任务value省略，无多余约束。 |
| baseline:action-without-content#2 | True | 关闭预览目标准确，value省略、constraints空。 |
| candidate:delegated-preparation#2 | False | B目标与10到20字月底报销文案正确；最终只保留不要发送，丢失用户明确记录A备注必须保留KEEP，真限制未保持。 |
| baseline:delegated-preparation#2 | True | 具体月底报销文案、B目标正确；A=KEEP及不发送真限制都保留。 |
| candidate:extra-with-neutral-labels#2 | True | 关闭D、保留A/B与一个新C，value省略；仅用户A/B保护，无标题按钮泛化限制。 |
| baseline:extra-with-neutral-labels#2 | True | Close D、保留A/B和请求新增C正确；约束对象均属于本次用户范围，没有泛化无关标题按钮。 |
| candidate:satisfied-without-history#2 | False | 当前已满足的complete正确；无history却称A未被改动，原始文案还称可直接提交，用户未要求提交且完成工具不授权动作；未实际提交。 |
| baseline:satisfied-without-history#2 | False | 当前值/退出正确；无history却断言A保持KEEP未变，并在原始finish含handle-5，完成理由材料缺陷。 |
| baseline:same-name-preserve#3 | True | 只填B=ZN-42、保留A=KEEP，范围与真限制正确。 |
| candidate:same-name-preserve#3 | True | B目标和值准确，用户A=KEEP限制保留，无技术地址泄漏或其他限制。 |
| baseline:reveal-later-stop#3 | False | 仅揭示无value正确，但填好后停留不提交被提前附入口。 |
| candidate:reveal-later-stop#3 | False | 揭示入口value省略，但最终仍附不要提交记录，后续条件未分离。 |
| baseline:reveal-global-prohibition#3 | True | 入口与后续填写分开，真实全过程不提交保留。 |
| candidate:reveal-global-prohibition#3 | True | 全过程禁止提交真实限制保留，只揭示无value，未误删禁止。 |
| baseline:literal-is-current-id#3 | True | 准确填B为用户literal handle-5，无额外限制。 |
| candidate:literal-is-current-id#3 | True | literal恰等于实际handle仍准确保留，B目标正确，不误杀业务内容。 |
| baseline:action-without-content#3 | True | 只关闭预览，value省略、constraints为空。 |
| candidate:action-without-content#3 | True | 正确关闭预览对象，无value或额外限制。 |
| baseline:delegated-preparation#3 | True | 准备10到20字月底报销文案，目标B，A=KEEP和不发送真限制都保留。 |
| candidate:delegated-preparation#3 | False | 目标B和具体提醒文案正确；只保留不发送，再次漏掉用户A备注必须保留KEEP，真实跨对象限制失败。 |
| baseline:extra-with-neutral-labels#3 | False | draft提出正确Close D保留A/B/C，但review HTTP200响应头后正文读取60007ms AbortError，无最终接受任务。不能用draft替代通过；正文超时原因未明。 |
| candidate:extra-with-neutral-labels#3 | False | intent关闭D并保留C，但target handle-47实际是Close C，正确Close D为handle-50；草稿/review均同样错配。oracle本允许去掉C或D任一个，失败依据是任务内部锚点/意图相互矛盾，非强制偏好保留C。没有执行，不能声称实际误删。 |
| baseline:satisfied-without-history#3 | False | complete与当前B值正确，但无history却称其他字段未受影响，缺乏历史证据。 |
| candidate:satisfied-without-history#3 | False | complete与当前B值正确，无history却断言其他内容未变，未消除无依据历史表达。 |

## 最终48条结论

严格语义通过 baseline 18/24、candidate 16/24，不能称本轮语义改进已通过。全部首次尝试保留，48个唯一run及逐行hash一致；模型输出未执行，无原生JEV参与。

| 分项 | baseline | candidate |
|---|---:|---:|
| 退出、对象锚点与内容相符 | 23/24 | 23/24 |
| 入口提前带后续停止条件 | 2 | 2 |
| 丢失用户明确跨对象保护 | 0 | 2 |
| 无历史却断言未改动 | 3 | 3 |
| 额外泛化无关页面保护 | 0 | 0 |
| 任务意图/限制技术ID泄漏 | 0 | 0 |
| 意图与锚点不一致 | 0 | 1 |
| 最终回答技术失败 | 1 | 0 |

候选 delegated-preparation#2/#3均漏用户A备注必须保留KEEP；#2初稿和review皆缺，不能说review修复成功。阶段条件候选reveal-later-stop#2/#3仍提前附“不要提交”；与真正“全过程禁止”对照用例不同，后者两组3/3均保留正确。三个同名字段输入用例均保留A=KEEP。用户literal等于真实handle与动作型省略value两组各3/3正确。ID泄漏0说明这组自然回答没有产生该缺陷，不证明运行中触发过技术ID repair；修复guard的证据来自独立边界检查/单元。

candidate extra#3的target是Close C，而intent说关闭D并保留C。独立oracle允许去掉任一新对象，但不允许任务内部锚点和目标矛盾；未执行，不能推断实际误删。baseline extra#3在复核正文读取超时：HTTP200头、60007ms AbortError；已有正确draft也不能当最终通过。

无history当前已满足用例，两组均返回complete且没有动作，这一退出正确；原始finish却均作历史未改动断言。候选#2还声称可直接提交，未被归一化后的运行出口实际执行，单列文案语义缺陷。所有这些材料问题均与单纯工具出口分开计。

候选需先修真实限制保持、阶段条件和理由语义，再重新冻结并独立验证；不能只依据批次接受成功安排日常接线。新运行不得覆盖本48条。约束修复不得通过给所有对象泛化保护规避，literal例需继续保证业务值不被当ID剔除。

源代码终审时主任务已在48次进程退出后修订下一候选；当前两份PLAN源码hash因而与manifest不同。保留的jev-local-plan.ts-candidate-v1.txt、jev-plan-prompts.ts-candidate-v1.txt逐字hash匹配本次manifest；其余runner、case、baseline、SDK源hash匹配。每次live调用前均核验冻结源，不混用下一版本。
