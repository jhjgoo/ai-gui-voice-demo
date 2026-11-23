# 质量整改提交范围审查

本清单帮助主线程收口已验收的 22 项整改，防止把整个 dirty 工作区当成本轮提交。只审查提交归属、依赖和身份，不重新认证产品行为。主规格同步与日常服务检查由主线程负责。

完整的逐文件清单见 [commit-scope.json](commit-scope.json)。所有路径均相对仓库根目录。JSON 的 `files` 每项包含唯一精确路径、Git 状态、归属、建议审查组和 SHA-256；删除文件的当前哈希为 null，另保留 HEAD blob 身份。混合文件另存当前 diff 的 hunk 位置、patch 哈希、整改前哈希及拆分限制。这里的目录描述不构成递归暂存授权。

## 结论

- 本轮专属候选为 233 个路径。其中 164 个是整改报告及全部尝试证据，69 个是实现、测试、工具、合同和治理资产。专属表示有本轮归属依据，不表示已替主线程批准整文件提交。
- 15 个路径必须做 hunk 或全文来源审查。其中 7 个源码及测试文件的整改前身份已经不同于 HEAD，另外 8 个是带前序内容或缺少完整前态的共享文档。
- 前序 JEV/Gate 修复单列 13 个路径，包括两个夹具文件和 11 个调查证据文件。它们在本轮审计前已经完成，不能计作 22 项整改的新产出。
- 24 个项目及现代前端审计文件是整改的前置依据。可作为整改提交的支持材料携带，但不能重新归因为整改实现。
- 排除 609 个历史 JSONL 归档相关路径、19 个未被本轮修改的长任务投影路径，以及 50 个其他既有 dirty 路径。后者包括前序模型及隐藏目标规格同步、归档移动和知识图谱缓存。
- 主线程的三个主规格及 closeout 证据另列 `closeout_main`。其精确数量、观察时间和后续变化以 JSON 为准。本清单不判断这些并行文件是否已完成。

当前分类不是可以直接提交的 staging 清单。尤其不能把 `quality_mixed` 整文件暂存，也不能因为一个旧文件出现在 gate-05 的哈希集合中，就把它算作本轮修改。

## 证据与前态

1. [整改总报告](../2026-11-17-quality-remediation/REPORT.md)定义 Q01～Q15 和 MW-01～MW-07 的 22 项范围。已读取 SDK、server、governance、frontend、test-quality、P0、gate-review、gate-detached 和 independent-review 分报告。
2. [审计前静态清单](../2026-11-17-project-quality-audit/raw/static-audit.json)记录 HEAD `247a6e50e529cc14a64db43ba8bf6a695a615e21`，以及整改前 167 个源码、脚本和测试文件的 SHA-256。该清单记录当时 31 个修改、306 个删除、374 个未跟踪状态，但没有保存所有文件的完整前态文本。
3. [gate-05 manifest](../2026-11-17-quality-remediation/gate-05/manifest.json)保存 300 个受检文件身份和七步结果。它是验收身份清单，不是提交所有权清单。`changedDuringRun=[]` 和 `notRun=[]` 仅描述该轮执行。
4. [收尾身份记录](../2026-11-17-quality-remediation/finalization-identity.json)明确记录 gate 后五个文档变化。随后本次 closeout 又修改设计、任务、三个主规格等文档，不得用 gate 原始哈希声称这些新文本已经经过同一轮验收。
5. [closeout 初态](initial-status.txt)有 966 个精确路径状态。[初始身份](initial-identity.json)记录 4,759 个文件哈希，时间为 `2026-11-17T05:50:44.793Z`。它发生在整改验收之后，只能用于分辨这轮 closeout 的变化，不能冒充整改前快照。
6. README、CONTEXT 和 TCO 的整改前正文保存在 `openspec/migration/frozen/`。CONTEXT 冻结正文与 HEAD 相同；README、TCO 不同，已经混有前序工作。

JSON 保存上述证据文件的实际哈希、采集时 HEAD、索引身份、tracked 核心 diff 身份及每个路径的来源比较。清单自身两文件不纳入被审查 dirty 总数，避免自引用哈希；最终交接可单独记录这两个文件的哈希。

## 最少审查分组与顺序

| 顺序 | 分组 | 范围及出口 |
| --- | --- | --- |
| 前置核对 | 旧长任务投影与旧规格归档 | `prior_efficiency` 和 `prior_other` 不自动进入整改提交。先核对七个混合源码所依赖的前序 API，以及治理链接引用的历史路径。若它们尚未有可复用提交，须单独审查前序改动或恢复整改前正文。不得为了凑齐编译而悄悄扩大整改范围。 |
| G1 | 前序 JEV/Gate 夹具恢复 | 两个 E2E 文件及 11 个调查证据文件。`LESSONS.md` 中对应协议替身教训属于此组的 hunk。依据是该调查自己的 RED/GREEN 与源码身份，不据此重开 JEV/Gate 产品优化。 |
| G2 | 22 项质量整改 | `quality_owned` 的 233 个路径，加上 `quality_mixed` 中明确属于本轮的 hunk；24 个 `prior_audit_evidence` 文件作为支持材料。共享批协议、SDK、Agent 消费者、candidate 退休及其测试必须共同审查，避免拆成中间类型不一致的提交。治理、门禁与其必要来源文件一并保持可复验。 |
| G3 | 已验收合同同步与交付记录 | 三个 `closeout_main` 主规格、主线程 closeout 产物，以及本清单两文件。`openspec/README.md`、整改 `design.md`、`tasks.md` 第六阶段和 `LESSONS.md` L10 的三条日常入口探针规则归此组。它们的新增内容须按 closeout 初态区分，不能由目录归属整体带入 G2。 |

上述是最少审查单元，不是已经验证可以独立 cherry-pick 的提交。G2 当前仍受混合前态缺口阻挡。没有在干净 HEAD 上构造或运行 G1/G2/G3，因此不宣称每组可独立构建、测试或通过 docs checker。

历史归档 609 个路径可另成档案保全审查，但不属于这次整改。三个知识图谱缓存文件也不应顺带提交。普通 Agent candidate 的模型收益、远端观测和业务采纳继续遵守原 change，不随 G2 变成已验收。

## 七个混合源码与测试文件

下表的整改前哈希均来自静态审计，当前哈希及 HEAD blob 见 JSON。原始全文并未保存在该静态清单中，因此无法仅凭两个哈希精确还原“整改前 → 整改后”的补丁。

| 精确路径 | 本轮部分 | 前序部分及拆分风险 |
| --- | --- | --- |
| `src/server/agent.ts` | Q08 nullable 批回执、停止位置和无观察恢复；Q12 不可达旧 JEV 状态清理 | 前序 candidate 输入投影、观测与 journal 接入仍在同一文件。不得把 HEAD 到当前的所有增删都归于 Q08/Q12。 |
| `src/server/context-projector.ts` | Q10 正文只存一次、分类引用序号及用户修改历史命名 | candidate digest、variant、预算与投影接口本已存在于 dirty 前态。大块新增 hunk 同时含旧功能和本轮修复，现有证据不能机械切开。 |
| `src/server/workspace-journal.ts` | Q08 null 观察形成独立事务，恢复后保留成功前缀和未知结果 | task 边界及投影事务扩展已有前序改动。server 分报告早期“本切片未修改”只是当时所有权记录；总报告和 journal RED/GREEN 记录了主协调者后续修复。 |
| `tests/agent.test.ts` | Q08 停止位置、null 观察、实际恢复行为；Q11/Q12 消费者调整 | 前序 candidate 投影与观测测试已经存在。需按测试场景审查，而非按整个新增 describe 或 hunk 接受。 |
| `tests/context-projector.test.ts` | Q10 不重复正文及历史顺序断言 | HEAD 后的部分投影回归先于整改存在，单一相邻新增 hunk 不能证明同源。 |
| `tests/context-projector-variants.test.ts` | Q10 candidate 引用式摘要与历史修改语义 | 文件在 HEAD 不存在，但审计前已有哈希，属于“已有未跟踪文件再修改”。`git diff` 不显示其正文差异，不得按新文件整体收进整改。 |
| `tests/workspace-journal.test.ts` | Q08 无读回独立事务及任务恢复保护 | task 边界行为测试先于整改存在。按测试名称、输入和独立 oracle 分辨前序与新增。 |

JSON 中 `hunks` 只定位当前 `git diff HEAD --unified=0` 的审查区域，不是获准暂存的 hunk 列表。七个文件的 `separation` 均明确标记缺少前态全文。若恢复前态或重建补丁后再次改变代码，须对新版本补验，不能直接继承整个 dirty 树的 gate-05。

## 八个共享文档

| 精确路径 | 本轮范围 | 必须保留并分开的内容 |
| --- | --- | --- |
| `AGENTS.md` | 四组门禁入口、真实路径回归、唯一批回执、归档与取消规则 | R16 在审计时已经存在。不能把新增于 HEAD 的 R16 算作本轮整改。 |
| `LESSONS.md` | G2 的日志、SDK、P0、模态、取消及统计纠错；G3 的 tool.result 层次、source map 正文对比和诊断监听关闭三条探针规则 | L16 和前序 JEV/Gate 替身教训分别属于旧工作与 G1。原历史路径修订须与其对应归档核对。 |
| `README.md` | 当前入口与历史基线指向整理 | 冻结正文已经不同于 HEAD。可用冻结正文对照本轮，但不能把被冻结的前序变化吞入整改。 |
| `testing/TCO.md` | Q14 收敛覆盖、风险和证据入口；新增整改结论 | 大幅重排同时保留前序投影与 JEV/Gate 事实。需以冻结正文做语义核对，不能按几百行删除量推断都属本轮。 |
| `openspec/README.md` | Q05 当前入口与质量整改行；G3 同步及服务交接状态 | 旧模型、隐藏目标归档与 candidate 实施状态已存在；closeout 新行须再与初态分开。 |
| `openspec/project-context.md` | 四组门禁、共享工作区、测试资产维护与历史入口纠正 | 普通 Agent candidate 投影说明为前序内容，保留其 baseline 默认及未验收边界。 |
| `openspec/roadmap.md` | 旧路径和历史归档状态纠正 | candidate 实施状态与之前模型及隐藏目标归档不是本轮新增能力。 |
| `.test-privateer/project.md` | Q06 来源身份修正、最终 Harness 分层证据 | 审计前已存在未跟踪目录，缺少完整整改前正文；不能因为 HEAD 不含此文件就把整份配置归为本轮新建。 |

`package.json`、`package-lock.json` 单列为本轮门禁工具支持。审查时核对 `@fission-ai/openspec` 固定版本及锁文件的依赖树、peer 元数据变化，不把锁文件的大体积直接理解为新增产品功能。迁移 checker、冻结正文及来源清单应一起审查，不重算旧期望哈希来掩盖原身份缺口。

## 排除项的具体依据

- `src/server/model-observer.ts`、`tests/model-observer.test.ts` 的当前 SHA-256 与整改前静态审计一致，HEAD diff 是前序 projection metadata 及其回归。它们属于 `prior_efficiency`，不属于 Q01 日志脱敏或本轮远端观测修复。
- `tests/e2e/jev-local-dispatch.spec.ts`、`tests/e2e/jev-observation.spec.ts` 同样匹配审计前哈希。其 Noul 与 risk/repeat 题型替身修复已由[前序报告](../2026-11-17-jev-gate-e2e-investigation/REPORT.md)记录。
- [归档清单](../archive-manifest.json)记录 286 个 `compressed` 原路径与对应 gzip，以及 34 个 `kept_report_referenced` 的已恢复原文与既有 gzip。当前 dirty 是 286 个原文删除、320 个 gzip 新文件，加归档说明、工具和 manifest 三文件，共 609 个路径。34 个仍存在的原文不在 dirty 清单内。
- 本次已流式解压核对全部 320 个 gzip，压缩文件 SHA-256 和解压正文 SHA-256 均匹配 manifest。此结果只证明档案内容保全，不证明历史实验业务成功，也不使它们成为本轮整改产物。
- `openspec/specs/agent-execution/spec.md` 与 `openspec/specs/runtime-mode-isolation/spec.md` 属于之前隐藏目标恢复及模型接入主规格同步。它们不是这轮三个质量 delta 的目标规格。四个旧 change 的删除与 archive 目标路径、旧报告状态更新分别保留在 `prior_other` 的精确记录中。

## 身份复核与适用规则

本轮只做只读 Git 检查、报告阅读、哈希对照、归档内容校验和清单一致性检查。没有启动或停止服务，没有编辑源码、测试、主规格或共享规则，没有执行 `git add`、`commit`、`reset`。索引为空的观察及索引哈希记录在 JSON，不能将其扩大为未来仍为空的保证。

主线程已确认日常服务原先无监听，沿 `npm run dev` 启动成功，并完成 186 个 gate 文件和 16 个构建产物身份核对。已读取其 [gate 身份记录](gate-identity-check.json)，其中 `changes=[]` 且 16 个构建 `matches=true`。本清单将 [closeout 报告](REPORT.md)、探针脚本、全部失败日志与最终身份文件纳入 G3；沿用主线程结果，不重复启动服务或执行探针。归属为 G3 不代表本子任务独立复验了服务。

R01 要求合同范围可追溯，本清单以 22 项及三个主规格为界。R02 要求消费者完整，批协议与 candidate 退休保留一个共同审查单元。R10 要求失败不消失，整改证据目录的 164 个路径整体登记，包含早期失败、取消和未采纳轮次。R11 要求版本绑定，逐文件身份区分审计前、gate、closeout 初态和采集时当前值。R16 不被本清单触发为模型实收分析，本轮没有远端查询，也不输出运行服务或模型验收结论。

使用 poteto 的 Sequence work into verifiable units 原则，将前序夹具、整改和 closeout 分成 G1/G2/G3，并明确尚未验证提交可独立运行。没有为减少分组把未知来源并入当前整改。只生成本清单两文件，符合 Ponytail 的最小完整交付范围。

可从仓库根目录只读复核清单身份。此命令遇并行后续写入会报告漂移，不能把漂移自动归为本次越权修改。

```bash
python3 - <<'PY'
from pathlib import Path
import collections
import hashlib
import json

manifest = json.loads(Path("docs/validation/2026-11-17-quality-closeout/commit-scope.json").read_text())
entries = manifest["files"]
assert len({entry["path"] for entry in entries}) == len(entries)
assert dict(collections.Counter(entry["category"] for entry in entries)) == manifest["counts"]
payload = json.dumps(entries, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
assert hashlib.sha256(payload).hexdigest() == manifest["filesCanonicalSha256"]
drift = []
for entry in entries:
    path = Path(entry["path"])
    actual = hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None
    if actual != entry["sha256"]:
        drift.append(entry["path"])
print(json.dumps({"files": len(entries), "changedSinceCapture": drift}, ensure_ascii=False, indent=2))
PY
```

未执行干净提交重建、各分组测试或服务验证。混合文件拆分和主线程并行产物的最终身份仍需合成者在实际暂存前核对。
