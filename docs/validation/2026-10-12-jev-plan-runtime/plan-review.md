# PLAN 候选最小 diff 独立审查

范围：jev-local-plan.ts、jev-plan-prompts.ts相对本轮*-before.txt；未使用工作区全量diff。产品未修改。

实现保持现有review/repair调用结构：增加当前/执行历史观察技术ID的材料校验，错误走既有targeted repair；收紧约束来源及阶段，效果提示明确不泛化保护无关控件。value未受技术ID校验，用户提供的literal与实际页面名字有豁免，方向符合保留业务内容。普通Agent/Gate/SDK不在该diff内。本轮确实修改初始PLAN合同，不能再声称初次prompt与上轮基线逐字相同。

## 发现

- P2，jev-local-plan.ts:147-158：Unicode边界把相邻中文也视作identifier字符，因此明确的技术引用“保持handle-2不变”“记录handle-2的Reference必须保留KEEP”均绕过assertSemanticReferences。使用新代码同一正则的独立小检查已复现：括号包围handle-2为true，两种中文紧贴形式为false。中文是实际任务语言，不能将此guard描述为全部已观察技术ID都拒绝。应在保持handle-2不误匹配handle-20等前缀的前提下支持中文邻接；不得以删除用户真实限制代替修复引用。
- P2，jev-local-plan.ts:147-149：userText.includes(id)按子串豁免，会在用户真实literal为handle-10时同时豁免handle-1。由于SDK句柄共享前缀，这不是任意字符串理论风险；当页面同时有handle-1/10，前者依然是非业务技术地址。当前检查实际返回true。用户literal豁免应判完整literal/地址边界，仍必须允许请求精确输入当前handle本身。

两个发现均是技术地址过滤的漏检，未证明真实候选模型在本轮必然产生这些文本。其余额外限制/阶段条件靠模型理解，不能由绿单元测试宣称语义通过。

## 邻近评测

plan-neighbors-cases.json在live之前冻结8个用例、验收标准及分项维度，plan-neighbors.ts从真实Chrome SDK获取快照；第7通过SDK受控操作形成before/action/receipt/after。其他用例无伪造历史；literal case运行时取真实B字段handle作为用户明确literal。baseline由before原文只改相对import路径形成，可回溯快照。3×2共48次PLAN决策，保存每次HTTP请求/响应、异常、源hash，禁止覆盖或替换失败。无原生JEV参与，不执行模型输出，不把oracle喂给模型。

8/8 SDK自检完成（plan-neighbors-self-check.jsonl），live尚未开始，需与主任务开发重测串行。完整语义由独立审查对象/intent/value/限制/完成理由判断，不用expected字符串作为通过标准。

## 候选冻结前复核

主任务随后将匹配与用户豁免统一为ASCII identifier边界containsId，并增加中文邻接、不同前缀literal两项回归。只读复核确认上述两项具体漏检均被修复，原发现保留作为过程证据；不代表其他语义问题自动通过。48次邻近live已开始，cases/oracle未改。
