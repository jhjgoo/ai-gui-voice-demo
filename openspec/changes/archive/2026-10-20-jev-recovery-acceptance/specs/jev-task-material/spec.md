# 简化专用 PLAN 与版本化局部任务（2026-10-10）

相对主规格的变化如下；历史复杂材料协议由旧会话兼容保留，不再作为新PLAN输出。行为实现与验收尚待完成。

## MODIFIED Requirements

### Requirement: Dedicated semantic planning

系统 SHALL 仅在JEV模式调用专用PLAN理解原始需求、有效用户修改及当前页面，输出一批独立、意图明确的局部任务。每项以本次观察中的元素/容器/入口ID为target，以intent描述单一局部结果，可包含多个UI动作；不预写点击路径或臆测未来页面。target只作为当前观察起点，不作为永久业务对象身份。普通Agent保持既有ReAct及提示词。

#### Scenario: Separate object outcomes
- **WHEN** 用户要求处理两个对象，各对象包含多个已知字段
- **THEN** PLAN拆成可独立理解的局部任务并保留对象和值关系；未见任务面可后续滚动规划，原始需求不得丢失或整段作为每项intent。

#### Scenario: Action-only goal
- **WHEN** 用户只要求打开已观察页面区域
- **THEN** PLAN可输出target和intent而无value，不编造必填内容。

#### Scenario: Batch progress review
- **WHEN** Dispatch已确认当前批次局部任务完成
- **THEN** PLAN重新观察并结合原始需求/修改/实际证据判整体进度；仍有任务则继续规划，不能以批次清空替代全局完成。

### Requirement: Explicit field intent and value provenance

专用PLAN SHALL 在每个待输入或匹配任务中直接提供精确value和明确intent，不要求模型维护values/valueRefs/fieldIntents三层引用。动作型任务可无value；宿主记录用户请求、回答及生成来源关联，不能编造细粒度来源或从intent业务解析补值。语义任务关系必须清楚，代码生成的身份/版本不替代语义判断。

#### Scenario: Value exists only in a hint
- **WHEN** 执行需具体输入值但PLAN仅在intent或说明提示中描述内容而未提供value或可确认已有数据
- **THEN** 由同一PLAN补齐，不能由SDK/宿主按字符串猜待填值，也不能删除用户目标绕过缺失。

#### Scenario: Same field meaning on different objects
- **WHEN** 两个对象同名字段的值不同
- **THEN** 各局部任务明确自己的对象语义和value，不交叉组合；修改一项不无据重写另一项。

#### Scenario: Incompatible prepared outcomes target the same field
- **WHEN** 当前读回与已确认归属表明两个局部任务要求同一字段保持不同终值，且不是用户要求的合法顺序修改
- **THEN** 将冲突任务和实际证据交同一PLAN重新解释/拆分，不交替覆盖、不由SDK业务规则或重复次数判定；无关事实保留。

#### Scenario: Legacy material lacks explicit binding intent
- **WHEN** 恢复旧格式材料或缺少明确意图的历史会话
- **THEN** 保留历史，先对账未决动作，再由专用PLAN根据原始需求与当前页面生成新批次；无法恢复用户需求时保留现场请求补充，不机械猜译。

### Requirement: Typed validation before dispatch

系统 MUST 在派发前校验任务结构、target所属观察、可用能力及用户事实/批次版本，保留具体错误路径。批次/任务ID与版本由宿主生成，结构错误定向交同一PLAN修复，不转普通ReAct。结构通过不证明语义覆盖。

#### Scenario: Dangling reference
- **WHEN** 任务target不属于本次观察或所用值格式缺失
- **THEN** 该任务不得执行；修复获得原草稿、具体问题与相关当前观察，同事实同错误反复无进展则保留现场等待。

#### Scenario: Stale task response
- **WHEN** PLAN或JEV响应到达时用户事实或关联观察已改变
- **THEN** 不执行旧响应，保留最新修改并据新事实重建对应决策。

### Requirement: Versioned local revision

系统 SHALL 使用同一专用PLAN处理有效回答、用户修改、需要新内容/理解的局部障碍与批后复核，生成下一批任务取代未执行旧指令。原始需求、有效用户事实、实际执行和读回历史 SHALL 保留；旧位置线索与当前适用性/完成证据分开，不因换批全清也不自动沿用完成结论。

#### Scenario: Free answer
- **WHEN** 用户以自然语言补值或授权生成
- **THEN** 回答由PLAN理解并准备新任务，授权句不直接成为value，已发生的正确操作仍作为事实保留。

#### Scenario: Late patch
- **WHEN** 旧批次规划或兼容patch在新用户修改后才返回
- **THEN** 旧版本不得覆盖新事实，未处理回答仍保留以便重规划。

#### Scenario: No semantic repair
- **WHEN** 重规划只改版本/措辞，没有新证据或能推进当前障碍的有效调整
- **THEN** 不记作恢复进展，不无限往返；真实新信息仍可继续，不受全会话固定次数限制。

## ADDED Requirements

### Requirement: Effective goal constraints survive planning and revision

PLAN SHALL 将有效用户范围和终点条件交给相关局部任务，在constraints或明确intent中表达并保留来源关联。新批次按全部有效用户事实生成，省略一个字段不能默认为撤销历史用户限制；与其冲突的旧指令不得继续执行。

#### Scenario: Initial user restriction
- **WHEN** 用户限制操作对象或要求只填写不保存
- **THEN** 当前任务和JEV决策均可获得该条件，不能只留在历史摘要或把约束当输入值。

#### Scenario: Restriction replaced by a new user fact
- **WHEN** 用户明确改变范围或撤销限制
- **THEN** 新批次按最新事实生效，无关限制仍保留；代码不得仅凭描述变化判断所有旧绑定有效或无效。

### Requirement: Explicit task amendments reach the dedicated planner

暂停或等待中的JEV任务 SHALL 通过独立amendment接纳主动修改，不伪装成问题答案。宿主在新观察与未决执行对账后将修改交专用PLAN；接纳新批前不得继续旧指令。SDK只传文本和观察，普通Agent保持ReAct，Gate授权独立。

#### Scenario: Change one value without an open question
- **WHEN** 用户暂停后改第二对象金额，当前无待回答问题
- **THEN** 修改进入PLAN，按新要求继续；第一对象实际进度不被无依据地清除或覆盖。

#### Scenario: Patch unavailable after accepting an amendment
- **WHEN** 修改已接纳但新规划失败或没有有效进展
- **THEN** 保留修改与页面进度供重试，不执行旧任务或误报完成。

#### Scenario: Amendment is not an authorization or an answer
- **WHEN** 主动修改到达且另有待授权动作或过期问题
- **THEN** 修改不授权原动作，过期答案仍拒绝，scripted不借此生成动作。


### Requirement: PLAN review separates requested outcomes from observed effects

专用局部PLAN SHALL 使用原始用户请求、有效修改、当前观察及实际执行读回复核进度。上一批任务与调用者摘要不是完成证据；没有真实执行记录时不得虚构。输出只包含未满足的用户请求，相关限制保留在对应任务中。

#### Scenario: Unsupported completion summary conflicts with the page
- **WHEN** 调用者携带“全部完成”但新观察仍未满足需求
- **THEN** 输入组装不透传该摘要作为事实，PLAN不得仅据摘要宣布完成。

#### Scenario: Successful action receipt precedes a rejected value
- **WHEN** SDK回执成功但之后读回值为空或不同
- **THEN** 执行历史明确区分回执与读回，PLAN依据实际状态继续规划或请求必要信息，不宣告完成。

#### Scenario: Preserved field and unrelated choices
- **WHEN** 受保护字段已满足限制，页面还有未被用户要求的选项
- **THEN** 限制附于相关未完成任务；不单独规划保持任务，不追加未请求的选项设置。

#### Scenario: Completion wording cannot invent execution history
- **WHEN** PLAN选择当前任务完成，但模型附带未发生操作的无依据叙述
- **THEN** AgentCore仅呈现当前完成状态，不透传任意历史断言；等待人工分支仍需说明实际待处理原因。完成状态本身仍须真实正反例验证。


#### Scenario: Unrequested unchanged control is not a separate task
- **WHEN** 当前页面还有用户未请求修改的控件，或用户限制其他对象保持原样
- **THEN** PLAN仅规划尚未满足的用户请求，相关限制附在必要任务上；不得产生单独维护无关控件的任务，宿主不得靠业务词过滤伪造正确规划。


### Requirement: 局部PLAN草稿必须对照需求复核
专用PLAN SHALL 在下发批次前对照原始用户需求、有效补充与当前观察复核草稿。草稿 SHALL NOT 作为新增义务或限制的来源；已满足保持条件 SHALL NOT 变成独立任务。普通Agent提示词保持不变。

#### Scenario: 草稿夹带未请求限制或保持任务
- **WHEN** 草稿包含用户未要求的限制或已满足的独立保持任务
- **THEN** PLAN重新返回仅含剩余用户任务的批次，并保留用户真实限制
- **AND** 最终批次仍须通过结构、当前目标和版本校验；复核失败不得下发草稿

#### Scenario: 新页面尚有工作
- **WHEN** 局部操作结束后新页面出现原始需求对应的待办
- **THEN** PLAN以新观察补批，不把上批完成当作全任务完成，不重发已满足任务


### Requirement: 页面处理中不应要求用户接管
当任务仍可通过页面后续观察推进时，PLAN SHALL 可以选择observe_page控制出口而不是waiting_user。该出口 SHALL 只等待新的页面事实，再由PLAN决定下一步，不执行额外页面动作或推断完成。等待 SHALL 服从原任务取消与期限。

#### Scenario: 保存响应尚未出现
- **WHEN** 当前观察显示保存仍在处理中，尚无落地结果
- **THEN** 可以等待页面事实变化再观察；不得以请求已发送直接完成或让用户无故接管
- **AND** 后续只有真实终点证据满足需求才可完成，不重复保存


### Requirement: PLAN完成复核包含任务中新产生的偏差
专用PLAN SHALL 对照原始需求、当前观察及有效执行前后事实，检查结果对象、数量、值、限制及操作产生的额外结果。当前存在请求结果不是充分完成证据。

#### Scenario: 请求结果存在但操作产生额外对象
- **WHEN** 执行前后证据表明任务操作产生了超出请求的对象或修改
- **THEN** PLAN下发有事实依据的修复任务，再观察修复结果，不直接完成

#### Scenario: 多个对象合法存在
- **WHEN** 对象在操作前已合法存在，或用户明确请求多个结果
- **THEN** PLAN按请求范围核对，不以数量大于一为由生成清理任务，不虚构未观察到的历史


#### Scenario: 未执行任务不应接收副作用纠错指令
- **WHEN** PLAN输入不存在通过有效性检查的execution记录
- **THEN** 不注入执行后效果纠错的专用提示，保留原规划提示；有效execution存在时在草稿、复核及结构修复各调用中提供效果复核指令
- **AND** 不用未知历史猜测额外结果；控制提示出现时机不代表已证明模型语义无回归


#### Scenario: Evidence-supported correction is part of the original task
- **WHEN** valid execution evidence and the current page show unintended excess results caused by this task
- **THEN** PLAN SHALL treat supported correction as outstanding original work without requiring a separate cleanup request, while preserving legitimate existing and requested multiple objects
- **AND** no-history planning, Dispatch Choice adoption, independent Gate and ordinary Agent SHALL remain unchanged; no extra model vote or budget expansion is introduced


### Requirement: Local PLAN material and runtime share the accepted contract
PLAN SHALL reserve transient observation IDs for target, keep intent and constraints semantic, and attach only effective user restrictions applicable to the current task. JEV runtime SHALL consume the validated local tasks through dedicated PLAN/Dispatch with independent Gate and unchanged ordinary Agent ReAct.

#### Scenario: Localization does not become a semantic restriction
- **WHEN** PLAN copies a current observation ID into intent or constraints without an explicit user literal basis
- **THEN** the existing targeted repair receives the exact invalid field path before execution; ordinary business literals resembling IDs remain valid

#### Scenario: Revealing a surface precedes later work
- **WHEN** the user asks to open then fill a not-yet-visible surface and stop after filling
- **THEN** the reveal task contains no later fill completion condition, no speculative value and no unrelated global protection rule; the original request remains for the next PLAN batch

#### Scenario: Runtime resumes the same dedicated loop
- **WHEN** an actual runtime JEV task receives a valid answer or amendment after suspension
- **THEN** effective facts and real execution evidence reach the same PLAN, stale batches cannot execute, and actions still pass through the independent Gate and SDK request boundary

#### Scenario: User endpoint does not require all unrelated fields
- **WHEN** fresh PLAN review confirms the user's open-only or no-save endpoint
- **THEN** JEV may complete that request without requiring every visible required field or switching to ordinary Agent; the completion is not submission authorization


## ADDED Requirements

### Requirement: Distinguish user work from automatic effects during PLAN recovery
JEV PLAN and its review SHALL reconcile fresh page evidence with manual intervention facts before attributing extra objects to automatic execution. A request to add a quantity SHALL NOT become a restriction on total page quantity unless the user explicitly requests that restriction.

#### Scenario: User adds another legitimate object before resume
- **WHEN** automatic execution opens the requested object and the user manually adds another before resuming
- **THEN** PLAN preserves the legitimate manual result instead of inventing a global quantity limit
- **AND** post-intervention observations are not represented as exclusive effects of the earlier automatic action

#### Scenario: Automatic action creates an extra object without manual intervention
- **WHEN** valid execution evidence shows the automatic action created an unwanted extra result
- **THEN** PLAN can still propose correcting that demonstrated deviation
- **AND** unknown action receipts and intervening user facts remain distinguishable in the recovery evidence


### Requirement: PLAN avoids unconditional duplicate generation and owns failed Dispatch reconciliation
The dedicated JEV runtime SHALL accept a valid normal plan with one generation, retain targeted invalid-output repair and post-execution global review, and hand Dispatch provider failures to PLAN with fresh evidence before a task is suspended. PLAN SHALL reconcile results without pretending to repair an unavailable provider or silently using ordinary Agent.

#### Scenario: Normal valid task batch
- **WHEN** the first PLAN call returns a valid current task batch
- **THEN** it is applied without an unconditional second draft-review generation; structured invalid output may receive one targeted repair

#### Scenario: Result request fails after execution
- **WHEN** an SDK action has executed and the JEV result request exceeds input limits or fails technically
- **THEN** fresh page evidence, the actual receipt and categorized failure reach PLAN before waiting; failed verification never authorizes repeating an already applied action

#### Scenario: Persistent unchanged failure
- **WHEN** the same provider request or semantic handoff fails again after PLAN reconciliation without new evidence or progress
- **THEN** the runtime preserves progress and explains the unresolved cause with bounded calls instead of re-planning indefinitely; real new user facts or execution evidence can resume work

#### Scenario: Service failure survives PLAN paraphrasing
- **WHEN** PLAN rephrases a task but effective progress, decision stage, model and transient service error category remain unchanged
- **THEN** the runtime recognizes the same unresolved service obstacle and does not grant another recovery solely because the natural-language request changed
- **AND** input-dependent errors retain request-sensitive recovery, and genuine page progress or successful recovery can renew the opportunity

#### Scenario: Capacity recovery succeeds only partially
- **WHEN** a result request is split after an explicit capacity rejection and one child succeeds while another repeatedly fails with the same service error
- **THEN** partial HTTP success does not clear the result-stage obstacle or renew PLAN recovery without progress
- **AND** a complete validated result, including an uncertain business result, clears the service obstacle; service availability is separate from business completion

#### Scenario: Expanded input token limit
- **WHEN** native or Bocha rejects a request with its documented token-budget error form
- **THEN** the error is classified as PROVIDER_INPUT_TOO_LARGE with sanitized HTTP details, not authentication or a confirmed outage; no input is silently truncated


#### Scenario: Answering a date question does not authorize invented amounts
- **WHEN** the user answers only a date question and a required factual amount is absent from their request, delegated scope and page evidence
- **THEN** PLAN asks for that missing fact rather than inventing it or treating a displayed but unselected estimate option as authorization
- **AND** explicitly delegated drafting or estimation still works; no fixed business answer is introduced


#### Scenario: An unrelated required control is outside the requested endpoint
- **WHEN** the user only requests filling a specific field without saving and another visible field is marked required
- **THEN** PLAN does not invent an obligation to ask for or fill that other field; when the user requests saving and the field is necessary for that endpoint, missing facts must be requested or prepared only under explicit delegation



### Requirement: PLAN task restrictions and stage follow explicit user intent
PLAN SHALL distinguish requested outcomes, observed facts and currently effective user restrictions without adding inferred preservation rules or later-stage conditions to earlier tasks. Partial answers SHALL not silently withdraw outstanding requirements or authorize an incomplete final result.

#### Scenario: Reveal before a later stopping endpoint
- **WHEN** current evidence only identifies an entry and the user requests later edits followed by stopping
- **THEN** the entry task only requests revealing the surface; later stopping conditions remain in the original request, while explicit all-stage prohibitions remain effective

#### Scenario: Known state is not an extra restriction
- **WHEN** an unrelated field is already correct or a different requested outcome has been reached
- **THEN** PLAN does not create a preservation constraint unless the user actually required that restriction; explicit protection of other objects is preserved

#### Scenario: Partial answer with missing facts
- **WHEN** a user supplies some information while leaving another requested fact unknown
- **THEN** PLAN may advance independent known work but does not invent the fact or silently treat the final incomplete state as authorized; explicit instructions permitting blanks or stopping before save remain valid

#### Scenario: Drafting does not certify unknown facts
- **WHEN** the user delegates drafting or PLAN explains completion without supporting history
- **THEN** generated content and explanation remain within observed or explicitly supplied facts, without inventing past actions, verification or attribution


## ADDED Requirements

### Requirement: Local recovery identity is independent of planner wording
系统 SHALL 在第一次局部拒选后重新观察并交同一PLAN恢复；无新事实、无实质目标或备值调整的近义计划 SHALL NOT 创建新的恢复机会。真实用户/页面事实及实质执行调整仍可继续，不按全会话固定次数限制。

#### Scenario: Refused arguments are merely rephrased
- **WHEN** 参数拒选后当前事实、任务锚点和备值均未改变，PLAN仅改intent/constraints措辞，再次遇到同阶段同原因
- **THEN** 系统保留进度并明确阻塞，不反复消耗PLAN或报告任务完成

#### Scenario: Recovery makes a substantive adjustment
- **WHEN** PLAN根据新观察改变实际目标锚点或准备不同值，或用户补充/页面事实发生变化
- **THEN** 新决策可继续接受JEV判断和真实执行，不被旧障碍记录一概拦截

### Requirement: Local answers retain the question they answer
系统 SHALL 将有效回答与它回答的问题和对象上下文一起交专用PLAN，保留历次有效事实，不把局部问题答案重复包装为无归属的新用户指令。答案含额外明确补充或授权时，由PLAN理解其实际范围。

#### Scenario: Partial answer does not supply another missing field
- **WHEN** 用户只回答当前有效问题，另一请求字段仍缺值且没有授权生成
- **THEN** PLAN仅将回答用于其语义范围，保留其他真实缺口，不能挪用同字面值或提前完成保存

#### Scenario: Same literal explicitly answers the requested field
- **WHEN** 相同字面值明确回答对应字段或用户主动补充该值
- **THEN** PLAN可原样准备该值，不按字面格式或业务词拒绝

### Requirement: Current tasks exclude later-stage endpoints
系统 SHALL 在当前局部任务中表达当前可实现的独立结果，并保留原请求中的后续要求供滚动规划；后续完成/停止条件 SHALL NOT 提前成为揭示任务的结果或限制。用户全程禁令和明确持续保护仍有效。

#### Scenario: Reveal then edit then stop
- **WHEN** 用户要求打开未见任务面、填写后停止
- **THEN** 当前批次仅规划揭示，后续填后停止保持在原请求，下一批新观察后继续；揭示任务不要求提前达到填写结果

#### Scenario: Explicit prohibition applies throughout
- **WHEN** 用户明确要求全程禁止某类操作或保护其他对象
- **THEN** 对相关当前任务保留真实限制，不将其误删为未来终点


### Requirement: Answerable runtime state is ready to receive answers
系统 SHALL 在向用户呈现可回答或可继续状态时，已能在该有效session接纳合法回答或修改；遥测刷新 SHALL NOT 阻塞该接收边界。过期执行的异步收尾 SHALL NOT 清除后续恢复任务。

#### Scenario: Answer arrives while prior telemetry is flushing
- **WHEN** UI已收到waiting_user，上一执行仍在刷新遥测，用户立即回答或修改任务
- **THEN** 回答进入原有问题/权限校验及恢复链，不因旧执行阶段关闭合法连接

#### Scenario: Prior resume finishes after a new answer
- **WHEN** 上次恢复的异步收尾晚于下一次合法回答启动
- **THEN** 旧收尾不能完成或清除新任务，当前任务仍可观察、执行、提问和结束
