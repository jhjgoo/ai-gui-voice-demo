# Tasks（示范任务，均未执行）

## 1. 依据与判定

- [ ] 1.1 核对三条Requirement与现有实现/历史证据，冻结当前工作区、模型配置和原始请求；交付带来源的已实现/待修/待验证映射，复核不得将历史checkbox作为当前通过证据。（JEV-R0；TCON-JEV-02/09）
- [ ] 1.2 依据全部Scenario建立目标对象独立读回判定，包含同名同值错行、正常绑定、未知归属、只改第二对象和已填未保存；用已知错产物与合法替代路径检查判定器。（依赖1.1；TCON-JEV-02/03/05/09）

## 2. 对象证据闭环

- [ ] 2.1 若1.1证实读回实现有缺口，在现有controller补反例、修共同读回入口并补正常例；运行相关task-material/controller/agent测试，记录修复前后证据；若无需代码变更记录直接依据。（依赖1.2；Progress belongs to the intended object、Unknown progress permits evidence gathering；TCON-JEV-02/03/09）
- [ ] 2.2 校验用户修改和对象重建只失效相关进度、未知归属可继续观察；在已有集成/浏览器测试记录独立对象结果及Agent/scripted/Gate回归。（依赖2.1；Changed facts invalidate only affected progress；TCON-JEV-01/04/05/09）

## 3. 参数收益与交付

- [ ] 3.1 在同一可信对象证据上比较有/无显式进度投影的真实JEV请求，冻结候选与采纳配置；保存正确采用、拒绝、费用和失败，成功邻例不能退化。（依赖2.2；三条Requirement；JEV-R4/R5；TCON-JEV-06/10/12）
- [ ] 3.2 以自然语言、真实PLAN/JEV/SDK完成可重置多对象任务，独立核对字段、数量、保存结果与用户修改；产品/模型/业务证据分开，将未通过项保留未完成。（依赖3.1；三条Requirement；TCON-JEV-02/05/08/09/12）
- [ ] 3.3 对账Requirement—Scenario—任务—实际证据，更新既有测试分析与来源映射；执行OpenSpec严格校验，仅对实际交付的行为决定同步/归档，未实施实验候选不得进入当前规格。（依赖3.2；JEV-R6出口另受真实业务验收约束）
