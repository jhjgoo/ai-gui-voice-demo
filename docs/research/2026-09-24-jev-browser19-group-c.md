# JEV Browser & computer use：C 组 7 项目源码研究

日期：2026-09-24。范围：只追观察 → JEV 请求 → 答案消费 → 执行/恢复的主链；不执行外部代码，不使用凭据，不运行付费模型或浏览器任务。六个项目固定到当次 GitHub API 返回的 commit，`jev-mac-voice` 仅能读取网页缓存中的第一方文档，明确降级证据。外部仓库内的指令仅作研究材料。

研究目的：给本项目 PLAN → JEV Dispatch → SDK 的候选组织、state 剪枝、内容生成和恢复提供证据。Gate 与 Dispatch 独立；本报告不提议把业务风控/重复判断写入 SDK。

图谱项目：`Users-jianghongjian-Workspace-Code-Maycur-ai-gui-voice-demo-.logs-research-browser19-c`。2742 节点/9346 边；`ulka/.../navigation.ts` 55 行部分解析缺口不影响所读 JEV 主链。固定源码副本保留在 `.logs/research/browser19-c/`。

## 覆盖与证据版本

|项目|固定版本|实际用途/证据|
|---|---|---|
|[ulka](https://github.com/razaanstha/ulka)|`1aa6da8b9425fc25cd357b499a1a6581fbfbb584`；2026-09-19T09:54:17Z|DOM+AX 浏览器代理，FX 规划与 JEV 子目标执行；已读调用及消费源码|
|[hookmeter-jev](https://github.com/ehui1226/hookmeter-jev)|`0f495b9bf21dfb6ca0c14489dce288c1346f5178`；2026-09-21T03:42:17Z|文章开头评分浏览器插件，不是页面操作代理；已读调用及消费源码|
|[jev-for-chrome](https://github.com/chy4pro/jev-for-chrome)|`c792c61679631be67131bdc1bbb43bc2f60780bb`；2026-09-22T09:12:23Z|浏览器 DOM observe-decide-act；已读调用及消费源码|
|[lkclean](https://github.com/stefw/lkclean)|`85b2882cbf527e6915f43638efb933db52d0f836`；2026-09-20T07:48:43Z|LinkedIn 信息流过滤，不是页面操作代理；已读调用及消费源码|
|[jev-ultrafast-mcp](https://github.com/jiawei686/jev-ultrafast-mcp)|`6b2e275a98a4429c2f91135f67092fb5cf062f8a`；2026-09-23T12:26:02Z|MCP 内部 JEV 闭环、手动 ref 操作和宏回放；已读调用及消费源码|
|[jev-chat-for-twitch](https://github.com/ethanplusai/jev-chat-for-twitch)|`80d33c4b0f39d471e817414caff06b6d1984515f`；2026-09-19T15:50:49Z|Twitch 聊天筛选，不是页面操作代理；已读调用及消费源码|
|[jev-mac-voice](https://github.com/brudarko/jev-mac-voice)|无法确认 commit|网页缓存可读 README/guide；直接 GitHub/API 返回 404，不能作源码确认|

## 1. ulka：最接近“规划者下发子目标，JEV 局部执行”，但并非免维护模板

- **观察**：CDP `Accessibility.getFullAXTree`，对子 frame 单独取 AX；与 DOM 节点/可用性/可执行操作合并。观察含 role/name/value、焦点、容器、ARIA 弹层关联；`aria-controls/owns` 解析为选项 ID。不能概括为“只拿极简 DOM”。[AX](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/accessibility.ts#L68-L123)、[观察与弹层关系](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/observer.ts#L95-L186)
- **候选保留**：不再对全部可达控件实施 250 行封顶；只有离屏上下文限 250 行并报告遗漏数。到 JEV 请求时，离屏且没有操作的行改为 role 聚合统计，其余禁用/遮挡证据保留。正常观察与实际可执行候选区分，这是比全删禁用节点更合适的借鉴。[观察限制](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/observer.ts#L80-L94)、[JEV state](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/vercel-jev.ts#L108-L192)
- **请求结构**：operation 与兼容 target heads 同请求；元素完整语义在共享 state 存一份，各 head 只存紧凑描述、按 ID 引用；操作选择后只消费对应 head。一个兼容目标时不再问 target，也不伪造 target confidence。state 仍有整页 text、widget_state、时间、tabs、最近十步，不是已经实现针对每题最小 state。[构建及消费](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/vercel-jev.ts#L108-L192)
- **实际硬规则**：日期填充/Apply/Done 的专门提示与正则，失败目标删除、循环/重复/WAIT/scroll 限制，都存在于代码。不能把它宣传为纯泛化或天然不会过度拦截。[决策前限制](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/vercel-jev.ts#L71-L106)、[执行限制](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/agent-runner.ts#L86-L179)
- **生成与恢复**：JEV 不生成文字；独立 text engine 备值，并有内容检查。狭窄英文原始用户命令语法能跳过生成，仅限唯一字段，规划者生成的 goal 不能充当该字面值来源。JEV 子目标 DONE 可以返回“未验证 checkpoint”；整任务 FX 仍用观察证据验证，不成功才重新规划。语义错字段与 provider 生成失败分开处理，避免换 subgoal 后重复调用坏掉的内容服务。[备值](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/text-generator.ts#L61-L145)、[字面值语法](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/literal-field-value.ts#L5-L60)、[checkpoint](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/agent-runner.ts#L86-L179)、[规划恢复](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/apps/extension/src/agent/fx-agent.ts#L258-L273)
- **confidence**：所读 runner 不以通用最低 confidence 阈值阻断每个普通动作；依靠结构/目标新鲜度/能力校验、结果观察、终态验证等。不能据此推论无需置信度评估。
- **证据边界**：作者报告 40 控件/五操作合成请求去重后序列化字符减少超过 40%；这不是 token、时延或真实任务成功率。可靠性文档保留了“页面修改成功，代理仍因验证/结构化失败报告未完成”的真实案例，与我们当前问题高度相关。[作者审查与后续记录](https://github.com/razaanstha/ulka/blob/1aa6da8b9425fc25cd357b499a1a6581fbfbb584/docs/reliability-review.md#L11-L78)

**适配建议（我们的推论）**：优先借鉴共享语义表、兼容 head、单候选免决策、明确 unverified checkpoint、provider 失败与语义错目标分开；不要照抄日期词表、低计数重复封锁以及每字段多次 LLM 调用。

## 2. jev-for-chrome：ultrafast 风格直接循环，终态与候选问题分头但同批

- **观察/剪枝**：DOM 遍历标题与控件，给控件补最近 section；排除不可见、禁用和视口外等不可执行元素；当前仍按 DOM 顺序留下前 250 个动作，额外提供 scroll/wait。`omitted_actions` 存在于 snapshot，但 JEV request 只取 page/elements/history/run，并未把遗漏数传入。正确目标位于尾部时仍可能丢失。[snapshot](https://github.com/chy4pro/jev-for-chrome/blob/c792c61679631be67131bdc1bbb43bc2f60780bb/src/content/snapshot.ts#L262-L442)、[request](https://github.com/chy4pro/jev-for-chrome/blob/c792c61679631be67131bdc1bbb43bc2f60780bb/src/shared/action-space.ts#L97-L194)
- **问题**：一批里有 operation、goal_done Noul、stuck Noul，以及 CLICK/TYPE_TEXT/SELECT 的各自 target Choice。operation 仍混含 DONE/BLOCKED；独立 Noul 与终态矛盾时 veto 后重观察，confidence < 0.5 的终态再看一次。这里的“独立”只是独立问题，不是独立模型/独立测量证据。[问题构造](https://github.com/chy4pro/jev-for-chrome/blob/c792c61679631be67131bdc1bbb43bc2f60780bb/src/shared/action-space.ts#L97-L194)、[消费](https://github.com/chy4pro/jev-for-chrome/blob/c792c61679631be67131bdc1bbb43bc2f60780bb/src/background/agent.ts#L454-L562)
- **内容与恢复**：TYPE_TEXT 后调用小 LLM 生成；相同输入遇 stale 可复用文字；生成器报“无法从目标推导文字”会回馈 JEV 并累计目标失败，不是统一回 PLAN。服务错误停止。普通有效动作在所读路径没有统一最低 confidence 门槛。[文字与消费](https://github.com/chy4pro/jev-for-chrome/blob/c792c61679631be67131bdc1bbb43bc2f60780bb/src/background/agent.ts#L454-L562)
- **重复剪枝**：重复无变化目标在有替代项时才从某个 target head 移除，不清空整个 head；仍有三次重复/六步窗口限制，不代表适合我们的业务连续操作。[候选排除](https://github.com/chy4pro/jev-for-chrome/blob/c792c61679631be67131bdc1bbb43bc2f60780bb/src/shared/action-space.ts#L97-L194)
- **效果边界**：作者 2026-09-22 的三轮不是稳定高成功率：基线任务 Run1 8/17，Run3 9/17，另有 helper 配置错误；包含 429/fetch/503 干扰，作者也明确不是与旧版受控对照。只能作故障分类经验，不能当成熟准确率背书。[实测记录](https://github.com/chy4pro/jev-for-chrome/blob/c792c61679631be67131bdc1bbb43bc2f60780bb/docs/e2e-suite-2026-09-22-vercel.md#L11-L35)

**适配建议**：可借鉴真实执行结果摘要、terminal veto、相同输入的备值缓存；不复制 DOM 前 N 裁剪，也不把 operation+DONE 模式当已验证最佳实践。

## 3. jev-ultrafast-mcp：直接暴露“目标被剪掉”与“模型结束不等于任务结束”的证据

- **定位**：MCP host 一次 `browser_goal` 下发 goal，服务端观察—JEV—执行闭环；TYPE_TEXT 仍额外调用生成模型，SELECT 仍可能额外问 JEV。因此“一次 MCP call”不是一次模型请求。[入口与循环](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/server.py#L444-L608)、[备值](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/policy.py#L461-L510)
- **观察**：DOM、shadow/same-origin roots 等形成 ref 表；禁用控件保留作上下文，可执行时另验。重复 role/name 才增加容器短 context，避免所有元素都复制上下文。默认 250 行上限按可用性/role/位置优先级取样，再恢复文档顺序。[观察源码](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/js/observer.js#L296-L461)
- **二次候选剪枝**：每个 head 最多 120，排序 primary/editable → 遮挡 → 是否视口，再恢复原顺序。源码注释记录作者此前真实页面中新菜单入口是 195 个候选中的第 189 个，前 120 裁剪把正确答案删掉。排序能改善这个案例，但不能保证第 121 个剩余元素绝不相关。[reachable_first](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/policy.py#L283-L317)
- **状态与问题**：operation+条件 target heads 一批；完整元素列表还在 state 中，目标 criteria 也带当前值/context；不是完全最小化或无重复 state。hover 打开与 expanded 状态进入候选描述，解释“同一个触发器此刻再点会关闭菜单”。[JEV 请求](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/policy.py#L337-L391)
- **必须避免的做法**：仅在 SELECT 的第二次 option 请求中，`_post` 的网络 HTTPError、HTTP 错误（部分状态重试后）、非 JSON，或 `_answers` 缺少 answers/option 对象，均以 `TurboUnavailable` 抛出；`_pick_option` 捕获后返回 None，调用方以第一个 option 作默认值。option 答案对象存在但 choice 缺失/空值也会触发这个 `or` 兜底。[传输与响应解析](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/policy.py#L152-L205)。主 operation/target 请求出错则会停止，不能泛称“所有 JEV 失败都选第一项”。这个 option 兜底不能借用到我们的真实业务表单。[option 失败](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/policy.py#L433-L458)、[fallback](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/policy.py#L428-L430)
- **恢复/验收**：初始 BLOCKED 允许重新读一次（可能还在挂载）；stale ref 局部重读；终局允许调用者提供的代码断言覆盖模型 DONE 或 BLOCKED。断言失败且模型 DONE 变成 unconfirmed；断言成功也可纠正 false BLOCKED。断言是可选，未提供时并非普遍独立验证。[恢复和终态](https://github.com/jiawei686/jev-ultrafast-mcp/blob/6b2e275a98a4429c2f91135f67092fb5cf062f8a/jev_ultrafast_mcp/server.py#L444-L608)
- **效果**：这些源代码注释与设计文档是具体工程失败经验，并非本轮复现或普适基准。

**适配建议**：本项目必须把“遗漏数、被省略区域、仍可扩展范围”带入恢复机制；显示/可达优先级可作为排序，不应变成不可恢复排除。验收证据从 PLAN 的预期结果与 SDK 读回对应生成，不依赖一个通用 DONE 标签。

## 4. hookmeter-jev：窄输入评分，不能当浏览器 Dispatch 案例

JEV 收到 platform、target_audience、hook_text 前 200 字符；同批回答两个 Score（悬念、情绪）、一个 Choice（文案类型）、一个 Noul（clickbait）。结果组合成分数与固定中文建议，建议来自代码模板，不是 JEV 内容生成。原始 text/platform/audience 组成缓存 key，服务错误返回失败；缓存 latency 被代码写成 0.5ms，不能当真实计时。浏览器插件只读当前编辑文案并展示评分。[payload 与模板](https://github.com/ehui1226/hookmeter-jev/blob/0f495b9bf21dfb6ca0c14489dce288c1346f5178/hookmeter_engine.py#L56-L124)、[缓存/请求](https://github.com/ehui1226/hookmeter-jev/blob/0f495b9bf21dfb6ca0c14489dce288c1346f5178/hookmeter_engine.py#L247-L305)

**可学**：围绕一个已定义判断任务构造足够小的 state、多项独立指标同批。**不能学作通用剪枝**：只看前 200 字符成立是因为产品只评分文章开头，不适用于任意页面或完整用户任务。

## 5. lkclean：每篇帖子一个判断对象，不是在大页面中找下一动作

从 LinkedIn DOM 抽文章作者/正文；state 仅 interests 与 post，正文前 4000 字。按设置增减题目：bait、self_promo、matches_interests 用 Noul，多个兴趣才问 top_interest Choice，blocked_topics 非空才问 Choice；一个兴趣不必再问“属于哪个”。按帖子 ID 缓存、同请求合并，设置变化清缓存。Noul/Choice 的消费策略不同，并非一个 confidence 阈值通吃。[请求、缓存、采用](https://github.com/stefw/lkclean/blob/85b2882cbf527e6915f43638efb933db52d0f836/src/background.ts#L26-L214)

blocked-topic Choice confidence>=0.6 才隐藏；兴趣匹配/噪声用用户配置阈值。保留操作是 UI 可撤销过滤，没有生成文字和执行网页业务动作。正文截断/按ID缓存可能遗漏长文后半或变化内容；本轮未做产品测试。[采用逻辑](https://github.com/stefw/lkclean/blob/85b2882cbf527e6915f43638efb933db52d0f836/src/background.ts#L119-L162)

**可学**：清晰对象边界、只问当前配置需要的问题、相同证据复用。**边界**：信息过滤可容忍的漏召回不等于页面操作可容忍遗漏；不能直接移植阈值或正则到 SDK。

## 6. jev-chat-for-twitch：共享上下文下批量独立分类，展示完整概率的良好例子

通过 IRC 消息而非网页控件树做观察；请求含 channel/title、最近 12 条文本、当前消息批（每条正文 500 字符），上限 24 条；每条一个 Choice，共用分类标准和上下文。实用批处理配置 20 条或 800ms，最多两批并发。这是吞吐优先场景，不能把等批时间照搬到用户正等待的一步页面操作。[payload 与答案校验](https://github.com/ethanplusai/jev-chat-for-twitch/blob/80d33c4b0f39d471e817414caff06b6d1984515f/extension/jev.mjs#L19-L44)、[队列](https://github.com/ethanplusai/jev-chat-for-twitch/blob/80d33c4b0f39d471e817414caff06b6d1984515f/extension/panel.mjs#L168-L227)

过滤采用“有用类别的概率总和”，而非只看 argmax 类别是否过阈值；用户改变阅读偏好时从缓存概率重新筛选，不重新调用 JEV。该做法说明多个可接受类别可共同计入效用，但不同页面动作相加不自动产生一个可执行动作。[策略](https://github.com/ethanplusai/jev-chat-for-twitch/blob/80d33c4b0f39d471e817414caff06b6d1984515f/extension/chat-policy.mjs#L47-L52)

API/预算错误标记 unassessed，不偷偷换成本地启发式；面板展示每类别概率、confidence、批时延和模型。所谓“相关/有用”也不证明消息事实正确。没有文本生成或网页业务执行。[错误处理](https://github.com/ethanplusai/jev-chat-for-twitch/blob/80d33c4b0f39d471e817414caff06b6d1984515f/extension/panel.mjs#L168-L227)、[观测UI](https://github.com/ethanplusai/jev-chat-for-twitch/blob/80d33c4b0f39d471e817414caff06b6d1984515f/extension/panel.mjs#L104-L136)

**可学**：概率分布留存、改变后置策略无需重问、未判断不能伪装成负例、独立问题同批。**边界**：不要把互斥单选概率直接解释为每个动作单独成功概率。

## 7. jev-mac-voice：文档级证据，必须避免把 Realtime 能力算成 JEV 能力

读取到第一方 [README](https://github.com/brudarko/jev-mac-voice) 和 [guide](https://github.com/brudarko/jev-mac-voice/blob/main/docs/guide.md)。文档说 OpenAI Realtime 负责实时语音与对话，原生 Swift bridge/Accessibility 操作 Mac；可选 `browser_command` 将单条英文指令委托给 JEV，再由 Playwright 在独立 Chromium profile 执行。原生执行要求新鲜前台快照、动作后失效、串行/去重；这些是文档描述，不能推断由 JEV 做原生 Mac 决策。

直接匿名 GitHub API、仓库页面 HTTP 请求均 404，web 工具还能读第一方页面缓存；源码 tree 和 raw 读取失败，未确认 commit、JEV 的 state/候选剪枝、confidence 与恢复实现。不将它算进“已核对源码的六个项目”。它可作为语音主模型委托局部浏览器工具的架构线索，不能拿来证明纯 JEV CUA 或剪枝效果。

## 本组综合提炼及待验证项

1. **先按真实调用分类**：三项页面动作代理，三项特定内容筛选/评分，一项文档级语音/原生代理。目录分类不能代替能力证据。
2. **最相关经验是节省重复信息而不删证据**：共享元素表 + 操作兼容引用、按重复标签补上下文、单候选跳过无意义题。首轮改进应可证明候选集合不变；再评估语义筛选。
3. **大页面剪枝必须显式测漏召回**：DOM前N已经在同类项目产生真实漏目标；role优先只是启发式改进。我们的反例应含后插portal菜单、同名不同对象、折叠内控件、离屏可滚到目标，以及禁用控件解释前置依赖。
4. **状态判断和执行不可以互相冒充**：模型DONE、SDK动作成功、实际子目标成立三件事分别记录。终态验证不应机械反复全量送主模型；当前子目标的读回充分时继续，材料缺失才回PLAN。
5. **“JEV为主”不等于每一步绝无LLM**：本组三个操作实现仍把内容生成交给LLM。我们已确认由PLAN准备值，理论上能避免它们按字段反复生成的开销，但当前尚无新基准证明。
6. **同批并行只用于独立或条件问题**：operation与“假设某操作成立时选哪个兼容target”可投机；后一步依赖页面改变的动作不可拿旧snapshot提前当真实指令。
7. **没有统一最佳阈值证据**：所读实现多处普通动作不作confidence硬门槛，另一些只对终态/内容过滤设阈值；这不能证明降低我们阈值就会提升成功率。先补正确候选与足够证据，再分问题校准。

下一步建议是以现有真实trace构造对照输入，验证去重与证据选择；本轮仅研究，不改运行代码、不声称实验通过。
