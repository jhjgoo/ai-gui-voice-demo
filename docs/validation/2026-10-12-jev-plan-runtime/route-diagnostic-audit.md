# 冻结 Save 路由输入诊断

来源：candidate:delayed-save#2 的 PLAN v2/v3 后 tool_route 原始请求。两次请求JSON完全相同，是同一故障形状的重复，不是两个独立场景。先冻结8份输入后运行24次；随后另存补充6次缺内容输入省略null负例，原24输入未改。所有调用原生jev-1.13.0，HTTP 200，无工具执行。

|请求变形|execute_action|return_plan|错误|
|---|---:|---:|---:|
|original|1|5|0|
|omit_null|6|0|0|
|full_observation|1|5|0|
|missing_value_input|0|6|0|
|missing_value_input_omit_null|0|6|0|

只删除保存任务的`value:null`后6/6转为execute_action；把同一实际观察扩成全节点（含First KEEP）仍5/6 return_plan，与原始相同。缺内容输入在保留null及省略键两种条件下均6/6 return_plan。该对照支持优先测试“未提供值不序列化为null”的最小修复，而不是只扩大节点、增概率阈值或加Save业务词规则。明确空字符串仍是合法内容（清空请求），不能与缺值一起删除。

原始/全节点各有1次execute_action，存在模型波动。全节点臂同时改变了alias编号、coverage和其他观察节点，不能精确归因某一节点。诊断不包含tool_arguments、SDK执行和结果核对；不证明完整循环或日常runtime已修复。生产与正在运行的runner未修改。

原始HTTP输入/输出、时间及source hash分别保留在route-diagnostic.jsonl、route-diagnostic-negative-omit.jsonl与各manifest；逐条hash与实际choice见route-diagnostic-audit.json。
