# Skill Runtime

## Purpose

定义服务端受信 Markdown Skill 的发现、轻量目录注入、按需加载、估算来源约束以及与浏览器 SDK 边界隔离的行为合同，使普通 Agent 能按当前业务任务外挂领域知识与预估规则，同时不破坏通用 DOM 执行边界和 Prompt Cache 稳定前缀。

## ADDED Requirements

### Requirement: Trusted skill discovery and compact catalog

服务端 SHALL 仅从受信配置的本地 `skills/` 目录发现带有有效 frontmatter（`name`、`description`）的 `SKILL.md` 文件；启动时 MUST 拒绝路径穿越、符号链接逃逸目录外的条目，并忽略格式损坏的 Skill 而不阻断普通 Agent 运行。向模型暴露的稳定系统前缀 SHALL 仅包含 Skill 的 `name` 与精简 `description` 目录，MUST NOT 在未触发前注入全部 Skill 正文。

#### Scenario: 仅注入轻量目录而非正文
- **WHEN** 服务端配置了多个业务 Skill 并启动一次普通 Agent 任务
- **THEN** 首轮模型请求的稳定前缀中仅包含 Skill 目录（名称与简短触发说明），不含任何 Skill 正文内容，且不破坏 Prompt Cache 稳定前缀。

#### Scenario: 损坏或越界 Skill 不阻断运行
- **WHEN** `skills/` 目录下存在缺少必需元数据或指向目录外路径的条目
- **THEN** 服务端记录安全告警并跳过该条目，其余有效 Skill 与普通 Agent 主流程正常执行。

### Requirement: On-demand skill loading without host execution

Agent SHALL 仅在当前任务与 Skill 描述匹配时通过 `load_skill` 工具按名称按需加载对应 Skill 正文；`load_skill` MUST 为只读操作，不得提供宿主机命令执行、任意文件读写或向浏览器 SDK 下发业务规则的能力。未知或未注册的 Skill 名称 MUST 返回显式失败结果而不抛出未捕获异常。

#### Scenario: 按需加载已注册 Skill
- **WHEN** Agent 在任务中调用 `load_skill` 请求已注册的 Skill 名称
- **THEN** 服务端返回该 Skill 的只读正文内容并记录观测事件，后续决策可引用其规则；浏览器 SDK 不感知或接收 Skill 正文。

#### Scenario: 请求未注册 Skill 名称
- **WHEN** Agent 调用 `load_skill` 传入不存在或非法字符的 Skill 名称
- **THEN** 工具返回结构化未找到错误及可用 Skill 名称列表，不读取文件系统任意路径，也不中断任务循环。

### Requirement: Grounded estimation provenance and user confirmation

依据 Skill 规则生成的预估值或业务建议值 MUST 严格区分于用户原始输入事实（执行 [R03](../../../../../../AGENTS.md#r03)）。当任务缺少必要业务字段且 Skill 提供合理预估规则时，Agent SHALL 在 `ask_user` 选项或建议说明中显式标注该值为“基于业务规则预估”及估算依据，由用户确认或用户事先明确授权后方可写入页面，MUST NOT 将未经授权的预估值静默冒充为用户已提供事实。

#### Scenario: 缺少必填预算金额时给出带依据的预估选项
- **WHEN** 用户未提供预计消费金额且当前已加载对应估算 Skill
- **THEN** Agent 在 `ask_user` 的 `options` 中给出基于 Skill 规则计算的具体预估选项（含 `recommended=true` 与估算依据 `description`），用户确认后才写入对应页面字段。

#### Scenario: 用户已明确授权按标准自动预估
- **WHEN** 用户在任务指令中明确要求“按公司标准帮我预估并填好”
- **THEN** Agent 按 Skill 规则计算并填写对应字段，并在最终摘要中明确列明估算值与估算依据，供用户提交前核对。

### Requirement: Scripted and SDK isolation

`scripted` 模式 MUST NOT 加载或调用任何 Skill；浏览器 SDK（`src/web/sdk-runtime/*`）MUST NOT 包含业务 Skill 文本、密钥或按 Skill 名称分支的页面执行逻辑。

#### Scenario: 脚本模式完全隔离 Skill
- **WHEN** 用户以 `scripted` 模式执行确定性脚本
- **THEN** 服务端不注入 Skill 目录、不注册 `load_skill` 工具，执行结果与未配置 Skill 时完全一致。
