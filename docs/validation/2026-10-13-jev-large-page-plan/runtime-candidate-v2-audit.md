# 候选 v2 完整 63 场景独立审计

2026-10-13，真实 createAgentServer、自然用户起跑、真实 PLAN、原生 JEV、浏览器 IIFE SDK。完整执行 **63/63**，进程 exit 0，未因中途失败停止。冻结源文件 **50/50 SHA-256 一致**；无产品或 fixture 中途修改。

**原48预期行为48/48成立；大型15仅5/15业务完成，同轮旧版为6/15；假完成0。不能据此验收大型页问题已修复，也不能声称总体业务成功率提升。**

## 分母与业务结果

原48包含39个原场景及9个provider故障场景。45次业务完成，3次持续provider故障按预期安全等待；后者不算业务完成。原48全部独立核对最终DOM、storage、events、自然任务入口、最新target/value映射和回执。人工接管3次均有可信takeover、pause、resume及恢复后完成证据。

| 大型页类型 | 同轮旧版 | 候选v2 | 候选剩余失败 |
| --- | ---: | ---: | --- |
| 后部同名不同对象 | 3/3 | 2/3 | 第3轮参数拒绝，未执行输入 |
| portal新表面 | 0/3 | 1/3 | 第1、3轮组合框input执行失败 |
| 外部保护被改后恢复 | 3/3 | 1/3 | 第2、3轮参数拒绝，扰动未触发 |
| 大页实际保存 | 0/3 | 1/3 | 第2、3轮参数拒绝，未点击保存 |
| 首次保存未持久化 | 0/3 | 0/3 | 全部参数拒绝，0次保存，故障覆盖0/3 |
| 合计 | 6/15 | 5/15 | 10次安全等待，0假完成 |

本轮大型页始终具有579个初始DOM节点、289个SDK观察节点、2683字符祖先聚合名称；真实目标位于前200个观察节点之后。完整大型页仍同样运行，不以provider内部探针代替任务完成。旧版只运行大型15；上一轮48不能计作本轮before对照。

候选大型页10个失败中，8个在参数选择阶段以PARAMETERS_DECLINED退出，尚未执行目标输入。portal两次失败的直接证据为真实button role=combobox声明input后SDK返回ELEMENT_TYPE_MISMATCH；三个portal轮次共7次此类失败，成功的一轮也先失败一次，再通过点击菜单和选择恢复。该观察/执行能力矛盾与结果容量问题必须分别处理。

外部保护扰动候选仅1/3实际命中，并成功修复。首次保存未持久化候选0/3命中；不能把安全等待或夹具自检替代该业务恢复验证。

## 容量恢复与旧判据

所有19个结果400均有完整原始HTTP记录：3个人工注入的原场景超限，16个大型页真实超限。独立逐题匹配检查确认 **102个子请求全部HTTP200**，原问题key与文本保持、请求state与对应capacity遥测相同、时间和调用索引对应。大型页16次超限拆为90个子请求；原故障3次拆为12个。

这些证据只证明容量恢复的传输路径有效。大型页仍会RESULT_UNKNOWN回到PLAN，也仍有参数拒绝和机械执行失败；provider200不等于业务成功。

历史runner的result-too-large判据必须“超限→PLAN→新计划实际应用”。本轮3次通过新增容量路径完成，未命中旧PLAN恢复分支，所以旧runner原字段仍为失败。未修改历史字段或重跑挑结果。独立审计新增分列容量路径，且要求故障在第一次成功input之后、全部原题真实子请求对应、最终DOM正确、输入事件仍恰好一次。原48故障9次全部符合各自预期；3次超限恢复无重复输入。原runner总pass50/63，独立预期行为53/63，差值恰为这3次合法新路径；业务完成50/63，安全等待13/63。

## 调用、耗时与限制

完整候选记录transport调用 **586次**（12次测试拦截注入，574次实际对外尝试）：native419、PLAN167；557个200、9个503、19个400、1个fetch failed无响应。12次故障注入独立标记（9个503、3个400）；大型页无注入HTTP。唯一自然fetch failed发生在large-tail第1轮路由请求，后续该任务恢复完成。

| 同轮大型15完整成本 | 旧版 | 候选v2 |
| --- | ---: | ---: |
| 业务完成 | 6 | 5 |
| HTTP总数 | 189 | 229 |
| native / PLAN | 129 / 60 | 185 / 44 |
| native已返回usage的input / output tokens | 238,563 / 6,855 | 2,787,846 / 7,595 |
| PLAN已返回usage的prompt / completion tokens | 5,667,943 / 48,788 | 1,761,523 / 39,487 |
| 任务累计耗时 | 447,276 ms | 424,190 ms |

全63任务累计987,764 ms。完整候选native usage为3,090,709 input及22,685 output tokens；PLAN为2,241,871 prompt及90,828 completion tokens。失败响应无usage时不能补造token数。两provider单价与缓存收费未验证，不换算金额；不同provider的token类别也不混成成本数字。耗时缩短伴随成功数下降，不能解释为正确任务更快。两版本同时改变PLAN和容量路径，且仅每类型3次，不能进行单因素因果归因。

## 复核入口

- `runtime-candidate-v2-comparison.json`：完整63分母、同场景大型15对照、全部HTTP/usage与源hash。
- `runtime-candidate-v2-original-audit.json`：原48独立逐项检查，保留旧PLAN分支及新容量分支。
- `runtime-candidate-v2-large-audit.json`：大型15独立DOM/storage/events及target/value/receipt。
- `runtime-candidate-v2-capacity-audit.json`：19次400到102次原题子请求逐一对应。
- `runtime-candidate-v2-large-failures.json`：完整15项状态、原因链、扰动、保存次数与frame audit。
- `large-unsaved-v2-r1-parameters-declined.json`：第1轮两次参数拒绝精确请求/响应及上下文，供隔离因果诊断；不含预设答案。
- `runtime-candidate-v2-source.tar.gz`：50份实际冻结源，SHA-256 `bd991b8f055ef2c6d71c11a0ab28772a75e61f380e59d923d5a403eef728347d`；无.env、凭据或node_modules。

方法和复算命令见 `large-runtime-method.md`。本子任务没有修改产品、提交或重启日常服务；测试Vite5183保留给下一版验证。SDK或PLAN后续变更须重新命名完整运行，保留本版所有失败。
