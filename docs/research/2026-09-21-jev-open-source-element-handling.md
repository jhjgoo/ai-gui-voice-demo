# 开源 JEV 浏览器项目如何处理页面大量元素

> 调研日期：2026-09-21  
> 范围：[`Ying-Kai-Liao/jev-browser`](https://github.com/Ying-Kai-Liao/jev-browser) 与 [`browser-use/jev-ultrafast`](https://github.com/browser-use/jev-ultrafast) 当前公开源码，并对照 TypeSafe/Jev 官方文档。本文只描述可从源码和官方资料验证的事实，不把 README 的性能宣称当成普遍结论。

## 结论先行

两个项目都**没有把整页 DOM 或整棵可访问性树原样交给 JEV**。它们的共同架构是：

1. 浏览器侧先筛选、归一化和编号可操作元素；
2. 代码构造有限的 `Choice` 候选和若干 `Noul` 问题；
3. JEV 只做闭集选择或概率判断；
4. 上层框架校验候选、决定是否执行、处理等待/重试/停机和高风险动作。

差别在于压缩策略：

- `jev-browser` 追求覆盖面。它会扫描主文档、直接子 frame 和开放 shadow root 中的交互元素；小页面将完整的**精选元素表**送给 JEV，大页面改用“30 个连续元素一组 → 选最多 4 个高概率组 → 在组内选元素”的两阶段路由。它因此能处理 2,000+ 个已提取元素，但不是单次让 JEV 从 2,000 个原始节点里选择。[分段常量和两阶段代码](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L41-L43) [两阶段选择实现](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L184-L223)
- `jev-ultrafast` 追求一次请求和低延迟。它只保留当前视口内可见、可执行的常见 HTML/ARIA 控件，把动作候选按 DOM 顺序硬截到前 250 个；被截掉的元素本轮不可选。[视口与可见性过滤](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js#L55-L81) [250 个动作上限](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js#L92-L106)

因此，“对 JEV 做限制”本身并不反常。JEV 官方定位就是让代码保留控制流和副作用，只把窄而明确的判断交给模型；官方还明确提醒，大量无关状态会降低准确率，状态应先过滤。[TypeSafe 架构建议](https://docs.typesafe.ai/concepts/how-to-build-with-system-one) [Jev 1.13 的大状态限制](https://docs.typesafe.ai/model-jaggedness/jev-1.13#large-state-full-of-irrelevant-detail)

但限制需要分层：JEV 的硬约束、为准确率做的上下文压缩、以及产品安全策略不是一回事。开源实现表明，可以扩大观察覆盖面，同时继续把动作授权、不可逆操作、过期页面和失败恢复留在代码层。

## 固定的源码版本

| 项目 | 本次读取的 HEAD | 提交时间（UTC） |
| --- | --- | --- |
| `jev-browser` | [`578cff6e701a131733d03256078bb559a45ad188`](https://github.com/Ying-Kai-Liao/jev-browser/tree/578cff6e701a131733d03256078bb559a45ad188) | 2026-09-18 13:23:08 |
| `jev-ultrafast` | [`1231850a0bf1a0c0341fe408ef1668dbbfdfac46`](https://github.com/browser-use/jev-ultrafast/tree/1231850a0bf1a0c0341fe408ef1668dbbfdfac46) | 2026-09-18 16:28:35 |

两者默认都使用可移动别名 `jev-latest`。TypeSafe 当前文档显示它指向 `jev-1.13.0`，但别名会随发布移动；若阈值经过版本标定，应固定版本并记录实际响应模型。[TypeSafe 模型与别名](https://docs.typesafe.ai/models#model-aliases)

## 横向比较

| 维度 | `jev-browser` | `jev-ultrafast` |
| --- | --- | --- |
| 页面来源 | 手写 DOM/ARIA 提取；主文档、直接子 frame、开放 shadow root | 手写 DOM/ARIA 提取；当前文档，未遍历 frame/shadow root |
| 文本 | 当前视口文字最多 2,500 字符 | 当前视口文字最多 6,000 字符 |
| 候选范围 | 有布局盒且未隐藏的交互元素；可包括视口外元素 | 必须位于当前视口内，且可见、未禁用 |
| 大页面 | 超过 240 元素或序列化页面超过 70,000 字符时，两阶段分组 | 只保留按 DOM 顺序出现的前 250 个动作候选 |
| JEV 输入 | `state={page, task}`；同一请求并行问 done/error/blocked/login/irreversible/tool/value/target | `state={page, elements, recent_actions}`；同一请求并行问 operation 和每种 operation 的 target |
| 动作兼容性 | `tool` 与 `target` 独立作答，代码只对 type/select/upload 做形状纠正 | 每种操作有独立候选表，只消费已选操作对应的 target head，约束更强 |
| 自由文本 | 必须由调用 LLM 通过 `values` 提供 | 仅 `TYPE_TEXT` 时调用另一个小型生成模型，严格解析单字段 JSON |
| 不可逆动作 | 同轮询问风险，代码在阈值处停为 `needs_confirmation`；confirm/prompt 对话框另有守卫 | 没有通用不可逆动作确认；依赖调用者、目标定义和外部验证 |
| 历史 | 当前 `do()` 内历史，送最近 12 条；附页面 diff、重复计数 | JEV 看最近 10 条；文本模型看最近 6 条；成功后清空待复用文本 |
| 过期页面 | Playwright 执行与语义重定位；直接调用方的旧编号会按名称/邻文/frame 重定位 | DOM 节点由代码持有；执行前比较语义快照并重新读取几何和遮挡 |
| 停机 | 默认 10 个动作；重复动作/序列、低置信度、连续等待、错误、阻塞均会停 | 60 个动作、120 次决策；连续 3 个非等待动作不改变页面则停 |
| 观测 | 每轮概率、候选、耗时、token、动作错误、可选 stderr/highlight | 请求、原始答案、概率、usage、延迟、文本模型调用、可选截图/录制 |

## `jev-browser`：广覆盖，分层选候选

### 1. DOM/ARIA 提取不是浏览器完整可访问性树

`page-script.mjs` 使用手写选择器收集链接、按钮、输入框、ARIA roles、带事件属性或可聚焦的元素，并额外把指针光标元素、表头和较大图片纳入。它递归访问开放 `shadowRoot`，但不是调用浏览器 Accessibility Tree，也不实现完整 accessible-name 规范。[选择器和 shadow root 遍历](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-script.mjs#L1-L10) [额外可点击启发式](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-script.mjs#L30-L43)

它从 `aria-labelledby`、原生 `label`、`aria-label`、placeholder、相邻文本和祖先短文本中拼装标签；同时提取 value、checked、disabled、busy、expanded、selected/active、sort、href、邻近行状态和遮挡信息。[字段与控件状态](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-script.mjs#L70-L130)

页面文字只取当前视口里的文本节点，最多 2,500 字符；完整 `body.innerText` 只用于 `text_length` 指标，不会作为全文发送。元素的“可见”判定只要求有尺寸、非 `display:none`/`visibility:hidden`，因此视口外但有布局盒的交互元素仍可进入元素表。[文本与指标提取](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-script.mjs#L144-L163)

`session.snapshot()` 分别在主 frame 和直接子 frame 执行提取，合并元素并记录编号到 frame 的映射；它还计算重复元素计数，让 JEV 不必自己数长列表。[跨 frame 合并](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L140-L156) [重复计数](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-model.mjs#L66-L70)

边界也很具体：这里只遍历 `main.childFrames()`，没有递归枚举更深层 frame；只能进入页面脚本可见的开放 shadow root；原生 `<select>` 只保留前 25 个 option；名称、文字和邻文分别有字符截断。[select 选项上限](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-script.mjs#L75-L94)

### 2. 候选索引和大量元素

提取器每次快照按 DOM 顺序重建数字索引 `i`，并把 `data-jev-i` 写回实际点击目标。它不是稳定的浏览器节点 ID。[索引写回](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-script.mjs#L125-L133)

候选较小时，JEV 的 `target` Choice 使用元素索引作为 criteria，完整的精选 `page.elements` 放在 state 中。源码设置 `MAX_SINGLE=240`，为官方每个 Choice 最多 255 个选项留余量；同时用 `MAX_STATE_CHARS=70_000` 作为近似的请求体保护线。[单阶段请求](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L184-L203) [Choice 官方 255 上限](https://docs.typesafe.ai/api#choice)

超过任一阈值后：

1. 每 30 个连续元素生成一个不超过 700 字符的组摘要；
2. 第一请求把组摘要、页面文字、指标和通用问题送给 JEV，让它选择组；
3. 按组概率降序累计，达到 0.9 概率质量或 4 个组后停止；
4. 第二请求只发送这些组中的具体元素，最多 240 个，再选目标。

实现见[两阶段代码](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L204-L223)。这解释了“支持 2,000+ 元素”的真实含义：所有精选元素先被代码观察，JEV 第一阶段看到短组摘要，第二阶段看到最多约 120 个元素（当前 `GROUP=30`、最多 4 组），而不是看到 2,000 个原始元素。

这里仍有硬边界：组选择本身也是一个 Choice。按每组 30 个计算，元素数超过 7,650 时组数会超过官方 255-option 上限；当前代码没有第三层树或分页。组摘要又只保留每个元素最多 24 个字符，连续分组也可能把语义相关元素拆开。这是源码可推出的边界，不代表仓库已经实测到该规模。

还有一个容易遗漏的例外：`browser_do()` 有上述大页面分层，但公开的 `check()` 和 `choose()` 会把完整精选 `page` 直接作为 state 发送，没有套用 240/70k 的两阶段保护。因此“大页面安全压缩”不是所有入口的统一属性。[check/choose 实现](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L167-L181)

### 3. JEV 输入与动作约束

每轮 JEV 输入是结构化 JSON：`page` 加 `task`，后者含 goal、候选 values、最近历史和页面变化。一个 fan-out 请求同时问：是否完成、是否完成了变化目标、blocked、error、login、irreversible、下一工具，以及可选 value 和 target。[问题构造](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L184-L202)

自由字符串不由 JEV 生成。调用方必须把 email、城市、文件路径等作为命名 `values` 传入，JEV 只选择 key；普通代码取回原值执行。JEV 官方也说明它不擅长生成，应让代码或生成模型预先产生候选。[值候选构造](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L196-L196) [Jev 官方 generation 边界](https://docs.typesafe.ai/model-jaggedness/jev-1.13#generation)

动作集合由代码固定，JEV 不能发明 selector、JavaScript 或任意命令；Playwright 只执行 `click/type/select/...` 等白名单动作。[动作表](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L19-L36) 不过 `tool` 和 `target` 是两个彼此独立的问题。代码会纠正 type/select/upload 与元素类型不匹配的情况，但 click、hover、right-click、drag 等并没有同等强度的候选分区；这部分依赖 JEV 判断和 Playwright 失败反馈。[resolve 兼容处理](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L225-L244)

### 4. 历史、失败恢复和观测

代码等待 fetch/XHR/document 请求清空并保持 400 ms DOM 静默，最多等 8 秒；长轮询请求超过 5 秒后忽略。[settle 实现](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L117-L130)

每轮重拍快照，不缓存整页描述；当前 `do()` 的历史只在这次目标内存在，JEV 最多看最近 12 条。框架另算 added/removed/changed/reordered/new_text 等 diff，并把重复元素数量交给模型，降低让 JEV 自己比较和计数的负担。[page diff](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-model.mjs#L28-L63) [循环中的 history/diff](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L362-L383)

恢复和停机由上层代码负责：首次无动作会等 1.5 秒再观察；连续等待超过 6 次停止；目标置信度低于默认 0.3 返回 `ambiguous`；同一动作/页面或动作序列重复则返回 `stuck`；默认最多 10 个动作；Playwright 错误被压成短原因并写入历史后继续判断。[停机与恢复分支](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L398-L456)

API 网络层对连接异常、429 和 5xx 做最多 2 次重试。[JEV 客户端](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/jev.mjs#L27-L49) 但动作本身没有事务回滚；执行失败依赖 Playwright 抛错、历史和下一轮页面状态来恢复。

旧的人工快照编号可能过期。直接 `browser_act` 时，代码会在新快照中按名称、邻文和 frame 匹配同类元素，并在同类数量改变时拒绝执行。[旧编号重定位](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L303-L334)

可观测性包括每轮 done/error/login/irreversible、工具和目标概率、候选、元素数、阶段数、动作错误、JEV 调用数/耗时/token；还可把决策高亮在页面或打印日志。[轮次记录](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L362-L383) 一个缺口是 HTTP 客户端丢弃了响应中的实际 `model` 字段，只保留 answers、耗时和 token；使用移动别名时无法从返回 trace 还原具体模型版本。[响应裁剪](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/jev.mjs#L45-L48)

### 5. 哪些安全性由上层框架承担

- 高风险点击/Enter/按键：JEV 同轮给 `irreversible` 概率，代码在默认 0.6 阈值处停为 `needs_confirmation`；`allowIrreversible` 是调用方显式授权。[风险门](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L340-L359) [执行前拦截](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L443-L446)
- confirm/prompt：默认由单独的 JEV 风险问题判断；模型失败时按不可逆处理并 dismiss，属于 fail-closed。[dialog guard](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L347-L359)
- 登录、错误、阻塞、低置信度、反复循环：都是控制器的状态机和阈值，不是 JEV API 自带能力。
- 目标正确性：仓库的 flow benchmark 可用页面 JavaScript assertion 做独立 oracle；生产调用方仍需使用 `browser_check`、快照或业务系统结果核验。JEV 的 done 分数不是事务完成证明。[flow 独立断言](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/flow.mjs#L1-L24)
- 凭证与 profile：由调用方传值和 Playwright context 管理；JEV 本身没有凭证保险箱、站点授权或 origin allowlist。

这里还有一个值得警惕的数据边界：`task` 会把调用方提供的 `values` 原值直接放进发给 TypeSafe 的 state；页面提取器也会把 password input 当普通字段读取当前 value（最多 60 字符）。当前路径没有密码脱敏、字段级外发策略或域名 allowlist。[values 进入 state](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L184-L196) [password 值提取路径](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/page-script.mjs#L70-L93) [state 发往 TypeSafe](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/jev.mjs#L27-L39) 所以它的“能自动登录”不等于具备完备凭证安全；数据外发政策仍由采用者补齐。

不可逆门也不是全动作覆盖：`GUARDED` 只有 click、Enter 和其他按键；type、select、upload、drag、right-click 不走同一门，直接 `browser_act` 还可以绕开 JEV 风险判断。[受保护动作集合](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L35-L39) [直接动作入口](https://github.com/Ying-Kai-Liao/jev-browser/blob/578cff6e701a131733d03256078bb559a45ad188/src/session.mjs#L321-L334) 因此该项目提供的是可组合安全机制，不是完整的授权系统。

## `jev-ultrafast`：当前视口、固定上限、强执行绑定

### 1. DOM/ARIA 提取与候选截断

`snapshot.js` 只查询一组常见 HTML 控件和 ARIA roles，排除 password、file、hidden、`aria-hidden`、`inert`、disabled、尺寸为零、在视口外和不可见元素。名称由 `aria-labelledby`、`aria-label`、原生 labels、value、alt、子文本、title、placeholder 依次拼出；同样不是完整 Accessibility Tree 算法。[安全/可见/名称规则](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js#L3-L27) [角色与视口过滤](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js#L28-L60)

每个 DOM 节点由 `WeakMap` 获得代码拥有的稳定 ID，实际节点保存在 `Map`；断开的节点会清理，替换节点会获得新 ID。导航后页面上下文重建，缓存自然重置。[节点缓存](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js#L1-L8)

原生 `<select>` 的每个可选 option 被展开成一个 `select` 动作；可编辑控件同时生成 `fill` 和 `click/open` 两个动作。随后动作数组按 DOM 顺序截到前 250 个，再附加 scroll/wait 控件。页面文字只取当前视口、最多 6,000 字符。[动作展开](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js#L68-L81) [文本与截断](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js#L82-L106)

这意味着上限是“动作候选”而非“唯一元素”：一个可编辑元素可能占两个名额，一个大 select 可能占很多名额。被截元素本轮完全不可选；实现没有相关性排序或两阶段搜索。返回值包含 `omitted_actions`，但 `model.choose()` 构造给 JEV 的 state 时只取 url/title/text、压缩元素和近期动作，未把截断数量告诉模型。[JEV state 构造](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L81-L117)

### 2. 一个节点一个索引，按操作拆 target head

`action_space()` 把同一节点的 fill/click 合并成一个展示元素索引，但为 `CLICK`、`TYPE_TEXT`、`SELECT` 分别建立合法 target map；select option 使用 `元素索引:选项索引`。这使 JEV 看见紧凑元素表，执行器仍能映射回确切动作。[索引和候选表](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L48-L78)

一次 TypeSafe 请求并行询问 operation 和每种当前可用 operation 的 target。代码只验证和消费已选 operation 对应的 target 答案；其他 speculative target 即使错误也不能执行。这比 `jev-browser` 的独立 tool/通用 target 再纠偏更严格。[问题构造与选择](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L81-L148)

JEV 输出还要经过结构校验：choice 必须属于候选、概率键必须完整、所有概率有限且在 `[0,1]`、和约等于 1、choice 必须是最大概率项，否则不执行。[响应校验](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L30-L45)

### 3. 文本、历史与缓存

JEV 只选 `TYPE_TEXT` 和字段，不生成字符串。另一个 OpenAI-compatible 小模型接收 goal、选中字段、最多 6,000 字符页面文字和最近 6 条动作，必须返回只有 `text` 一个键的 JSON；空值、额外字段、非字符串和超过 2,000 字符都会拒绝。[文本上下文与校验](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L151-L198)

生成文本只在“执行前页面过期、下一次 helper 输入完全相同”时复用；成功动作后立即清空。JEV 的近期动作只保留最近 10 条。完整 history、decision、raw answers、request、usage、latency 和 text_calls 则留在 agent state 中供检查。[待输入文本缓存](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/agent.py#L105-L141) [近期历史窗口](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L107-L117)

### 4. 过期检查、失败恢复和观测

快照同时产生：页面语义 marker、表单 page key、每个目标及其附近 form/dialog/row 的 guard。click/select 使用较窄的 page key + target guard，其他动作使用完整语义 marker；执行前重新读取实际节点、可见性、enabled、只读、几何和中心点遮挡。模型输出从不成为 selector 或坐标。[guard 构造](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/snapshot.js#L44-L53) [freshness 比较](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/browser.py#L88-L107) [执行前命中测试](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/browser.py#L135-L186)

过期决定在动作前一次性消费，避免重试双击。若页面过期，外层 `tick` 清空决定并重拍；观察本身最多重试 10 次。动作成功后先写 history 再观察，因此导航打断后续观察也不会丢失“动作可能已经执行”的事实。[一次性消费和重拍](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/agent.py#L55-L118) [观察重试](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/browser.py#L44-L86)

浏览器 mutation 不做传输级自动重试；原生 select 若执行上下文被导航销毁，会明确返回“可能已触发 change，请检查后再试”。这是防重复副作用的保守设计。[select 中断处理](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/browser.py#L127-L164)

动作后，普通控件最多等 2 个 animation frame 或 50 ms；editable combobox 最多等 200 ms 直到出现可见 option。模型 API 对 429/529/503 最多重试 2 次；连续 3 个非 wait 动作均未改变页面则 blocked；总预算为 60 个动作和 120 次决策。[动作后等待](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/browser.py#L44-L86) [模型重试](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/model.py#L12-L27) [预算与无进展停机](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/agent.py#L75-L104) [三次无变化](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/agent.py#L142-L158)

### 5. 哪些安全性由上层框架承担

- JEV 只能从代码提供的 operation 和 target 闭集中选择；响应格式、目标绑定、节点身份、过期和遮挡均由代码验证。
- password/file/hidden 控件不进入观察；页面内容在 JEV 和文本模型指令中被声明为不可信数据。[决策指令](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/jev_ultrafast/questions.py#L3-L24)
- 文本模型不能发命令，只能给一个受长度限制的字符串；是否把该字符串输入目标节点由执行器决定。
- 当前实现没有通用的“支付/发送/删除前确认”门，也没有 origin allowlist、业务权限或事务 oracle。它可以执行任何被观察到的普通 click；这些安全边界必须由调用产品补上。
- `DONE` 只是模型选择。仓库 README 明确要求独立结果验证，示例的 flight flow 由独立代码检查 route/date/result；JEV 本身不提供业务完成证明。[README 的边界说明](https://github.com/browser-use/jev-ultrafast/blob/1231850a0bf1a0c0341fe408ef1668dbbfdfac46/README.md#L91-L109)

## TypeSafe/JEV 本身的硬约束与建议

官方当前资料给出的边界是：

- JEV 接收文本形式的 string/object/array state，不接收图片、音频或视频；所有问题共享同一个 state 并独立并行评估。[State 文档](https://docs.typesafe.ai/concepts/state)
- Choice 最多 255 个选项。[API 文档](https://docs.typesafe.ai/api#choice)
- `jev-1.13.0` 每请求总上下文 64k token，且 `state + 最长单题` 最多 32k token。[Models 文档](https://docs.typesafe.ai/models#current-models)
- 官方建议代码拥有控制流、确定性规则和副作用；模型只做窄、结构化判断，概率/置信度用于自动执行、复核或升级。[How to build with TypeSafe](https://docs.typesafe.ai/concepts/how-to-build-with-system-one)
- 官方明确列出：计数、日期比较、数学、复杂间接推理、生成、充满无关细节的大状态都不是 Jev 1.13 的强项；状态也不会默认把对抗性内容视为敌意输入。[Jev 1.13 jaggedness](https://docs.typesafe.ai/model-jaggedness/jev-1.13)
- 多问题 speculative fan-out 是推荐模式，但“问题并行便宜”不等于“state 可以无限增长”；代码仍应裁剪和检索。[Speculative fan-out](https://docs.typesafe.ai/patterns/fan-out)

JEV 官方没有规定浏览器应该只暴露哪些 DOM 元素，也没有内建 click 权限、过期元素检查、不可逆动作确认或结果 oracle。这些都是集成框架的职责。

## 对“为什么我们限制这么多”的回答

从这些开源实现看，合理限制主要服务三个目的：

1. **满足闭集接口和上下文上限。** 255 个 Choice 选项与 32k 的 `state + 最长题` 是硬约束。把整页原始 DOM 直接发送既不符合接口，也会引入大量无关文本。
2. **提高选择准确率。** 两个项目都先过滤到可操作/可见元素，并让代码计算计数、diff、状态与类型兼容；这与官方“过滤无关状态、精确计算留给代码”的建议一致。
3. **把副作用留在确定性代码。** 模型概率不是授权，也不是执行事实。节点绑定、页面 freshness、动作白名单、置信度门、不可逆确认和业务验收都需要上层框架承担。

并非所有限制都是 JEV 必需：

- “只看当前视口”是 `jev-ultrafast` 的速度取舍；`jev-browser` 会观察视口外交互元素，并用两阶段搜索扩容。
- “超过 N 个元素直接拒绝”也不是唯一方案；可以用层级分组、相关性检索、滚动后重观测或让调用 LLM 接管。
- “禁止某类控件”常是执行器覆盖不足或风险策略，不是 JEV 无法从候选中选择。`jev-browser` 用更丰富的适配器覆盖 iframe、shadow DOM、上传、拖拽、右键和键盘，但相应地引入更多恢复和安全代码。
- 扩大观察范围不应自动扩大执行权限。开源项目最值得借鉴的是把“看见哪些元素”“让 JEV 在哪些候选里判断”“最终允许执行什么”拆成三层。

### 当前项目为何比开源实现更容易退出

结合当前实现和 trace `515bcc08…`，我们的主要问题不是“限制存在”，而是把大量**搜索与适配问题**实现成了**退出 JEV 的路由条件**：

| 当前限制 | 来源与目的 | 与开源实现的差异 | 判断 |
| --- | --- | --- | --- |
| `JEV_MAX_CANDIDATES=180`，超限无法安全分区就回主模型 | 防止候选截断后误判唯一性 | 官方单 Choice 可到 255；`jev-browser` 用 240 单阶段并在超限时两阶段选择 | 预算应保留，整体退出应改成分层路由 |
| 全页有多个 form 时返回 `SCOPE_AMBIGUOUS` | 防止跨表单同名字段误填 | `jev-browser` 把元素身份、邻文、frame 和当前目标一起交给 JEV；dialog 不因外层 form 存在而失效 | 这是当前实现缺陷，不是必要安全边界 |
| 所有选择统一要求 top probability ≥0.8、margin ≥0.2 | 首批保守阈值，尚未按动作风险校准 | `jev-browser` 默认 target 下限 0.3；`jev-ultrafast` 只校验分布合法并执行 argmax | 不应照搬开源低门槛，但也不应继续用一个阈值覆盖导航、字段和值选择 |
| 动态 `add_row/commit_row` 明确跳过 | 首批功能切片未实现 | 两个项目都按当前页面动态重建 action space，不要求规划器预先声明每种页面结构 | 属于能力缺口，不应包装成 JEV 天生不适用 |
| 操作完成依赖规划器生成的精确区域名 | 尝试获得确定性 postcondition | 开源循环主要依据重观测、页面 diff、当前值和独立结果校验 | 应以观测到的结构/值变化为依据，避免自由文本名称成为硬门 |
| 每操作一次、每任务两次局部主模型恢复 | 防止恢复循环和成本失控 | `jev-browser` 默认在一个小目标内连续执行最多 10 个动作；`jev-ultrafast` 允许更长 JEV 循环，只在无变化/预算到达时停 | 主模型恢复预算应保留，但常规 DOM 转换不应消耗它 |

这些限制是沿着早期失败逐层增加的：整页候选过多后增加局部范围，名称污染后增加完整投影和字节门，同名/重绘风险后增加唯一身份和精确回读，无进展后增加恢复预算。每一条单看都有原因，但控制器仍以“主模型计划槽位，JEV 只匹配当前槽位”为中心；JEV 擅长的“观察当前动作空间，连续选择下一步”没有成为主循环。最终形成了一个防守严密、却很容易退出快路径的控制器。

更合适的最小结构是：主模型只准备一次可观察的小目标和 `valueSlots`；运行时每轮生成 operation-specific action table；普通页面变化由 JEV 重新观察并继续；超过单轮候选上限时先选结构组再选具体动作；只有缺少业务事实、连续无进展、控件不受支持或到达授权边界时才交回主模型/用户。这样可以删除多项路由限制，同时保留闭集动作、freshness、回读、授权和敏感数据控制。

### 哪些应保留，哪些可以重新设计

下面的归类针对限制的性质，不假定本项目当前每一条都已按同样方式实现。

| 限制 | 性质 | 建议 | 开源证据 |
| --- | --- | --- | --- |
| JEV 的 target 只能来自代码生成的闭集；响应必须验证 | 必要执行安全 | 保留。模型不能把任意 selector、坐标或脚本变成动作 | `jev-ultrafast` 严格验证完整概率分布并按 operation 取对应 target；`jev-browser` 也只执行编号元素 |
| 执行前复核节点身份、页面 freshness、可见性、enabled 和遮挡 | 必要执行安全 | 保留。它防止“判断时的元素”在执行前被替换或覆盖 | `jev-ultrafast` 的 page/target guard 与 hit test；`jev-browser` 的旧编号语义重定位 |
| 已执行或可能已执行的副作用不自动重放 | 必要执行安全 | 保留。恢复应先重观测，再决定下一步 | `jev-ultrafast` 先消费 decision、先记 history，并把中断 select 当作未知结果 |
| 支付、发送、删除、发布等不可逆动作需要独立门禁 | 必要产品安全 | 保留，并优先采用确定性业务规则或用户授权；JEV 风险分数只能辅助 | `jev-browser` 的 `irreversible` + `needs_confirmation` 是框架逻辑，`jev-ultrafast` 缺少此门 |
| 密码、个人信息和业务数据的字段级外发控制 | 必要数据安全 | 保留或补齐。观察到字段不代表可以发送给第三方模型 | `jev-ultrafast` 排除 password/file；`jev-browser` 当前会把 `values` 和 password 当前值送入 state |
| DONE 后做业务结果验证 | 必要正确性边界 | 保留。模型的完成判断不是事务 oracle | 两个项目都把独立 oracle 留给调用方或示例验证层，而不是让 JEV 自证完成 |
| 每个 Choice 不超过 255 选项、控制 state/问题 token | 提供方硬限制 | 保留预算，但实现可从“拒绝”改为分层、检索或分页 | TypeSafe 官方 255 option 与 32k/64k context；`jev-browser` 使用 240 + 两阶段 |
| 只看当前视口 | 路由/性能策略 | 可按任务放宽。滚动式任务可逐屏观察，查找式任务可用分组或检索覆盖视口外元素 | `jev-ultrafast` 选择当前视口；`jev-browser` 保留视口外有布局盒的交互元素 |
| 按 DOM 顺序只取前 N 个候选 | 路由策略 | 不应当作安全边界。可替换为相关性 shortlist、分层组选择，并显式报告遗漏数 | `jev-ultrafast` 前 250 动作硬截断；`jev-browser` 两阶段覆盖全量精选元素 |
| 只支持少数 role/控件 | 适配器覆盖范围 | 可逐类扩展；每新增动作都必须同时补执行语义、freshness、失败判定和风险门 | `jev-browser` 覆盖面更广，也为 upload/drag/dialog/frame 分别增加代码路径 |
| 固定动作/等待/历史条数 | 资源与停机策略 | 保留总预算，数值应由任务类型和实测调整；不宜把单一阈值当安全证明 | 两项目数值差异很大：默认 10 vs 60 个动作、6 次 wait vs 50/200 ms 局部等待 |
| 页面文字、label、邻文的字符截断 | 上下文压缩策略 | 可以按候选和问题做局部扩展；必须记录截断，避免模型把“没看到”误判成“不存在” | 两项目都有固定 2,500/6,000 字符及字段截断，且并非总会把 omitted 数量送给 JEV |

换句话说，最不该删的是“**执行前的确定性验证和副作用门禁**”；最值得删改的是“**把观测不足伪装成安全限制**”的部分，例如只取 DOM 前 N 个、只允许当前视口或在超过阈值时整体拒绝。后者可以换成分层路由，不必削弱执行安全。

如果要减少当前项目的限制，较稳妥的方向不是把整页元素原样塞给 JEV，而是：

1. 为超过单轮候选上限的页面增加显式分层/检索，并向模型和 trace 暴露截断数量；
2. 扩大 DOM/ARIA 观察覆盖时，保留 operation-specific candidate、节点身份、freshness 和遮挡复核；
3. 让不可逆动作、凭证、跨域导航和业务完成验收继续由上层代码/用户授权控制；
4. 记录实际模型版本、候选总数/入选数、分层路径、阈值和原始概率，才能判断限制是在防风险还是只是在掩盖观测不足；
5. 对 `check`、`choose`、takeover 等旁路入口应用同样的上下文预算，避免只有主循环能处理大页面。

## 证据边界

- 本文是源码静态研究，没有运行两个项目的 live benchmark，也没有复核其 README 中的成功率与延迟数据。
- “可能”“可推出”的边界（例如 `jev-browser` 超过 7,650 元素时组 Choice 超过 255）是根据当前常量和官方 API 上限推导，未宣称已被仓库测试复现。
- 两个项目都很新，且默认使用移动的 `jev-latest`；以上结论只对应文首固定的 commit。
