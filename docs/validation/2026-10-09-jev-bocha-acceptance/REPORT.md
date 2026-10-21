# 博查JEV执行层真实浏览器验证（2026-10-09）

用户指定真实验收使用博查JEV。本轮`JEV_MODEL=bocha-jev-v1`，真实Chrome 154和当前SDK，独立合成页面。12/12轮页面结果与协作终点符合独立oracle，共27次博查请求（21动作题、6状态题），0次主模型调用。Gate关闭，阈值未变。

**证据边界：这是执行层隔离验证，不是当前自然语言完整验收。** PLAN主模型独立探针仍返回HTTP402。本轮为继续验证JEV，注入既往真实PLAN的完整冻结材料；未用JEV生成内容，未伪造当前PLAN成功。完整PLAN语义、补值/patch、真实Maycur业务与配对收益继续开放。

| 现有场景ID | 完整次数 | 页面独立结果 | 博查调用 | 单轮耗时 |
|---|---:|---|---:|---|
| two-object-create | 3/3 | 两条名称、金额准确，无额外记录 | 每轮4 | 1.65–1.90秒 |
| unknown-dispatch-result | 3/3 | 每轮实际创建1次 | 每轮1 | 0.34–0.62秒 |
| unknown-dispatch-result@lost-result | 3/3 | 页面副作用后故障注入实际触发；未重发，计数1 | 每轮2 | 15.43–15.52秒 |
| unknown-dispatch-result@labeled-lost-result | 3/3 | 带标签结果、回执丢失；未重发，计数1 | 每轮2 | 15.49–15.85秒 |

所有轮次终点ready_for_submit；两对象每轮8次页面派发，无接管。6轮丢回执均留有ScenarioDispatchResultDroppedError，不能只看最终状态冒充故障命中。约15秒来自既有toolTimeoutMs=15000等待，再观察与完成核对，不作为JEV决策延迟。未知回执的旧执行计数仍为0，实际副作用用runtime故障和页面计数对账，未将unknown伪造为成功回执。

## 配置、来源与复现

- 生产源码未修改；未重启应用服务，未修改`.env`、主模型配置或全局JEV默认值。
- 双对象材料来自前轮comparison-corrected.jsonl的INTEGRITY-two-new/baseline/repetition0；纯创建材料来自此前browser-final的真实jev_plan。完整来源标识、材料和哈希在原始归档。
- 复用当前benchmark脚本的隔离副本，只设置presetMaterial与明确实验限制；当前taskInput身份保持一致，日志确认未暗中重PLAN。副本文件单独归档并哈希，不用原harnessHash冒充副本身份。
- 命令：`JEV_MODEL=bocha-jev-v1 node --env-file-if-exists=.env --import tsx .logs/jev-bocha-acceptance-20261009/dispatch-replay.ts --live --suite autonomy --arm plan-jev --case two-object-create --repeats 3 --dispatch-shape A --out <新路径>`。unknown-replay.ts与unknown-dispatch-result对应另9轮。
- 独立检查真实applicationState（记录名称/金额或副作用count），同时要求协作终点，不根据confidence或模型自称判断成功。
- 模型日志的每个provider调用model均为bocha-jev-v1；未上传生产Langfuse。本次不宣称远端Langfuse验收完成。
- Bocha价格未核实，收益无普通Agent同期配对；不得把排除PLAN的耗时当完整用户任务提速。

## 结论与待续

冻结材料正确时，当前博查执行层能完成这组创建及回执恢复任务；这支持继续从PLAN备值完整性查漏，不证明一般页面或所有备值都可靠。当前主模型接口HTTP402是自然语言验收的独立阻塞，需恢复该接口或明确可用的生成模型配置；博查JEV只负责选择，不能代替PLAN备值。

关联恢复2.1/2.2/2.3、TCON-JEV-02/04/08/09/12，原任务状态保持。全部12轮、27次真实调用、原始页面记录、PLAN失败探针、隔离脚本及冻结材料保存在raw-evidence.tar.gz；summary.json为机器可读结果，archive-manifest.json及source-manifest.json用于追溯。
