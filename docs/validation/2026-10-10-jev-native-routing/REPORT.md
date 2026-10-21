# Typesafe原生JEV工具选择复测

2026-10-10，用户明确授权切原生模型复测，451时使用本机代理。**直连1次HTTP451；使用已有HTTP代理127.0.0.1:10808后30次HTTP200，实际返回模型jev-1.13.0。真实表单打开后，原生3/3选择verify_result并被采纳，替代了博查此前3/3的再次执行提议。整体还没有闭环通过。**

## 执行口径

沿参数2.6/2.7/4.1及TCON-JEV-01/02/04/06/09/10/12，复用action-changes/development.json的10个冻结工具路由输入，每例3次；只更换provider/model，未修改问题、state、候选、阈值。summarize.py逐例断言剔除model后的请求与博查历史baseline相同。博查比较数据是此前同日实测，非本轮同时重跑；服务版本时间差异仍是限制。重复3次不等于新增语义覆盖。

使用curl明确直连（noproxy=*），收到451后按授权切已有代理；请求发往官方https://api.typesafe.ai/v1/systemone。密钥从本机环境读取，经curl标准输入传递，未写入argv、报告或wire。请求与响应保存于results.jsonl，源代码hash与输入hash单独保留；响应复用生产validateJevResponse，采纳复用生产localChoice。

## 对照结果

下表数值为**所选工具概率**，不是API的confidence。现有localChoice采用概率≥0.70且与第二名差≥0.20；动作参数0.80、Noul和Gate均未参与本轮。

| 冻结场景 | 博查历史baseline（3次） | Typesafe原生（3次） | 原生采纳 |
| --- | --- | --- | --- |
| 输入前 | execute 0.960 | execute 0.99 | 3/3 |
| 输入后 | verify 0.825 | verify 0.98 | 3/3 |
| 选择前 | execute 0.896 | execute 0.98～0.99 | 3/3 |
| 选择后 | verify 0.959 | verify 0.99 | 3/3 |
| 静态入口前 | execute 0.793 | execute 0.95～0.97 | 3/3 |
| 静态入口后，仅标题 | execute 0.905 | verify 0.65～0.66 | 0/3，低于门槛 |
| 真实表单入口前 | execute 0.793 | execute 0.93～0.96 | 3/3 |
| 真实表单入口后 | execute 0.787 | verify 0.73～0.79 | 3/3 |
| 点击成功回执但页面无变化 | execute 0.901 | verify 0.65～0.69 | 0/3，低于门槛 |
| 加载中 | verify 0.788 | verify 0.59～0.66 | 0/3，低于门槛 |

原生原始选择在两个入口后態全部为verify，没有再次execute提议；实际form-after选择verify概率为0.73/0.74/0.79，对应API confidence为0.66/0.68/0.74。博查历史样本的confidence等于所选概率，原生此处不同，不能混称一个“置信度”。本轮不修改消费契约，也未验证哪种采纳政策更合适。

两边原先预设的直接下一工具命中数**都是21/30**，但失败组成不同：原生消除了真实表单后态再次execute提议，同时在无变化场景弃权。该数字不等同业务成功率；静态标题oracle不足、加载/无变化可以先verify得到unknown再observe，这些合法中间路径未执行。本轮不把此类选择直接断言成业务错误，也不把弃权称为完成。

## 请求与成本

31次HTTP请求：1次直连451无模型答案，30次代理200且响应验证通过。原生usage合计38463 input tokens、1740 output tokens；代理请求端到端耗时中位数约2869ms，含curl启动、网络/TLS及服务时间，**不是模型推理耗时**。未与博查做同时同网性能对照，不声称速度或成本优劣，未执行重试。

## 结论和后续

- 本机当前代理可以访问原生API，直连不行；不能由此推断代理实际出口国、地区规则或所有网络均可用。
- 此前博查在入口后态的反复execute表现，不能直接推广到原生模型。使用同样输入，原生能在真实表单后态改选verify，说明provider/model路径差异会影响这一决策。
- 工具路由改善并不证明结果题能确认完成。下一测试应固定该原生provider，复测结果题、动作参数及真实controller→SDK循环，保留缺证据和错误对象反例；不要继续只凭博查结果修改通用架构。
- 不改在线JEV默认配置、.env、普通Agent、SDK或Gate，不重启服务。本轮仅冻结路由重放；未执行SDK页面动作、自然PLAN、结果Noul和在线Langfuse验收，原任务保持未完成。

## 复现

```sh
# probe拒绝覆盖已有results.jsonl；重跑须使用新证据目录。
node --env-file-if-exists=.env --import tsx docs/validation/2026-10-10-jev-native-routing/probe.ts
python3 docs/validation/2026-10-10-jev-native-routing/summarize.py
```

本轮采用Test Privateer running-test-sessions与Superpowers系统化调试做固定输入重放，Ponytail保持无产品改动。无需用单元/build代替真实provider验证，未重跑这些检查；OpenSpec/migration结果仅文档完整性。
