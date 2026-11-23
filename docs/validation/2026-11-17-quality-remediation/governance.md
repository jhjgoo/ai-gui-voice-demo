# 治理与迁移整改记录

目标是修复 Q05、Q06、Q14 的当前入口冲突、来源身份失效和 TCO 历史堆积，同时保留历史证据与全部规则约束。工作在已授权共享 checkout 进行，仅修改分配的治理文档、迁移文件与迁移检查测试。本报告由治理切片维护，主任务的产品实现与完整门禁结论另行记录。

## 本轮状态

已更新 README、CONTEXT、project-context、roadmap、JEV 规格和 LESSONS 的权威指针；TCO 重整前原文按字节冻结，原编号保留。AGENTS 的 R01～R16 锚点与原约束保留，流程重复通过 project-context 指针收敛，新增四组可判定门禁。

本切片的文档、迁移与行为回归已通过。旧 provider、业务 UAT 和归档开放任务均未关闭。原 2026-09-28 迁移 TCO 身份仍未确认，checker 明确输出该范围，未用今日快照代替。

## 尝试与失败

1. 原 `python3 openspec/migration/check.py` 失败，实时 `testing/TCO.md` 与登记哈希不符。
2. 冻结来源与维护入口分开后，扩展历史版本校验发现 `docs/validation/2026-10-14-agent-gate-primary/TCO-before.txt` 与登记的旧哈希不符。没有重算期望哈希或修改历史副本。
3. 首次 `node scripts/check-docs.mjs` 发现 LESSONS 中新增 `.gz` 后缀的链接无实际目标。该假设已撤回，恢复实际存在的原 `.jsonl` 路径。
4. 可达 Git 的三个 TCO 版本、历史 TCO-before、文档归档以及连续文本切片重建均未找到 `9041cf09…` 对应内容。检查 `e2476ede14eada20f65da91b1e4ac2d6441a6ca8:openspec/migration/background-review.json` 返回路径不存在，未把缺失路径当恢复证据。
5. `git fsck --full --no-reflogs --unreachable` 后检查 585 个不可达 blob，找到 `93110297e35cf52c9e846e83ac005cea5764c0b0`。其 SHA-256 精确匹配原登记的 `9041cf09f0505ffae87b7ad89689af30883173fa5b66e8319f67e0d2b8063753`。保存新冻结副本并修正指针后 checker 通过；原 `TCO-before.txt` 和原期望哈希都保留。
6. 旧 checker 在临时 fixture 上拒绝合法维护的 TCO，构成预期 RED；新 checker 对同类输入通过。冻结内容、历史版本哈希、维护入口缺失及断链的反例仍返回非零。

## 最终检查（2026-11-17）

| 实际命令或检查 | 结果 | 证明范围 |
| --- | --- | --- |
| `npm run docs:check` | 退出 0；当前入口 9 份，2 个 active change，0 errors；迁移检查 77 份主文档、4 份背景、135 份引用、864 条本地链接通过 | 入口清单、来源哈希、目的地与路径；不证明产品行为 |
| `python3 -m unittest discover -s openspec/migration -p 'test_check.py' -v` | 7 tests 全通过 | 合法维护、冻结/历史哈希不符、来源缺失、错误冻结身份、目的地与链接失效 |
| `npm run spec:check` | 15 passed，0 failed；保留一条既有 Requirement 过长的 INFO | OpenSpec 结构 |
| `git diff --check -- README.md CONTEXT.md AGENTS.md LESSONS.md .test-privateer/project.md testing/TCO.md openspec/migration openspec/roadmap.md openspec/specs/jev-dispatch/spec.md openspec/project-context.md` | 退出 0 | 本切片跟踪文件差异的空白检查；冻结原文不做格式归一 |
| `git cat-file -e 247a6e50e529cc14a64db43ba8bf6a695a615e21^{commit}` | 退出 0 | 项目配置提交可解析 |
| 相关来源 SHA-256 与 manifest 逐项比较 | 14/14 一致 | 本次校准快照；后续修改须重核 |
| TCO 原标识集合与 Rxx 锚点检查 | 54 个原文字标识全部保留；R01～R16 每项恰好一个锚点 | 不改编号，不删除历史原文 |
| 自有入口 Markdown 本地路径及标题/显式锚点检查 | 528 项通过 | README、CONTEXT、AGENTS、LESSONS、TCO、project-context、roadmap、jev-dispatch 与迁移 README |

TCO 为 385 → 103 行。历史逐轮记录留在按字节冻结副本，不再维护第二份局部进度。覆盖地图里的“已有回归”只保留历史证据层级，未宣称本轮重跑产品测试。

标识、锚点和校准身份可用以下命令重跑。其他检查直接使用上表命令。

```bash
python3 - <<'PY'
from pathlib import Path
import hashlib, json, re, subprocess
before = Path('openspec/migration/frozen/TCO-before-2026-11-17.txt').read_text()
after = Path('testing/TCO.md').read_text()
pattern = r'\b(?:TCON-[A-Z]+-\d+|JEV-[SR]\d+|[MI]\d+[a-zA-Z]?|N-\d+|R-[A-Z]+-\d+)\b'
assert set(re.findall(pattern, before)) <= set(re.findall(pattern, after))
assert re.findall(r'<a id="(r\d+)"', Path('AGENTS.md').read_text()) == [
    f'r{number:02d}' for number in range(1, 17)]
manifest = json.loads(Path('openspec/migration/profile-source-manifest-2026-11-17.json').read_text())
subprocess.run(['git', 'cat-file', '-e', manifest['head'] + '^{commit}'], check=True)
for name, digest in manifest['files'].items():
    assert hashlib.sha256(Path(name).read_bytes()).hexdigest() == digest, name
print('identifiers, anchors and calibration identity verified')
PY
```

## 路径与交接

后续集成已完成。上表是治理切片当时的结果；旧14文件快照保存在[治理checkpoint](profile-source-governance-checkpoint.json)，当前[来源manifest](../../../openspec/migration/profile-source-manifest-2026-11-17.json)已在交付收尾重新校准。`.test-privateer/project.md` 的来源行统一为 checker 可验证的 `Git commit` 格式；本机单元、构建、Chrome与默认门禁已有真实驱动、独立断言、原始输出及清理证据，Harness升级为verified。远端CI、真实模型、业务UAT与持续盲测Loop没有被此升级覆盖。最终数字与版本见[总报告](REPORT.md)，不沿用治理切片的旧计数。

- `README.md`、`CONTEXT.md` 只指向 OpenSpec 现行入口；九月基线标为历史。`openspec/roadmap.md`、`openspec/specs/jev-dispatch/spec.md`、`LESSONS.md` 修正已归档 change 的引用。
- `AGENTS.md` 保留全部 R01～R16 约束和稳定锚点，流程重复引用 `openspec/project-context.md`。该页增加四组门禁、工作区并行所有权与测试资产维护出口，并接入主任务已经创建的 `typecheck`、`docs:check`、`spec:check`、`verify:contract`。
- `LESSONS.md` 的 L10 增加先证明统计单位和分母、先核对归档转换与解压哈希、保留证据层级的执行规则。撤回“规则数量证明记忆上限”和“dirty 自动失信”的推断。
- `testing/TCO.md` 保留唯一带日期的状态、覆盖、风险、指标合同和证据入口。`.test-privateer/project.md` 使用可解析身份及来源 manifest，记录本地 CI 已定义但远端运行/分支保护未验证，保持 Harness `declared_unverified`。
- `openspec/migration/check.py` 严格校验冻结副本、历史版本和来源存在性；`background-review.json` 不改变原登记 SHA-256。`test_check.py` 保留 7 项子进程行为回归，主任务可沿上表命令复跑。
- `openspec/migration/frozen/` 新增 `README-before-2026-11-17.txt`、`CONTEXT-before-2026-11-17.txt`、`TCO-before-2026-11-17.txt`、`TCO-recorded-pre-2026-11-17.txt`、`TCO-recorded-pre-2026-10-14.txt`。迁移 README 说明来源、恢复方式和未确认范围。
- `openspec/migration/profile-source-manifest-2026-11-17.json` 保存 14 份校准来源身份。本报告不修改主任务的 change、`openspec/README.md`、package、scripts 或 CI。

## 身份与证据边界

HEAD 为 `247a6e50e529cc14a64db43ba8bf6a695a615e21`，已用 `git cat-file -e` 解析。旧项目配置的 `c52587b8ff203284af9dcda52d81a1e9c38e35bf` 经相同命令确认不能解析，本次改为可解析 HEAD 与[来源 manifest](../../../openspec/migration/profile-source-manifest-2026-11-17.json)。

冻结的 11 月 17 日 TCO SHA-256 为 `2944303f0538cef5347e56ac4d60f2e80823cbae58debae4e7ebafba9107ff47`；仅移除当日新增章节可恢复登记修订 `dc26f04187994b1f7e53f9a4bf82b892f4f66608fc5ac48e702d536748d3837f`。二者均不是已证明的最初迁移来源。不可达历史 registry 也没有补足原 9 月 28 日身份，checker 的 `original_migration_identity_unverified` 保留 `testing/TCO.md`，不把检查成功误报为原迁移身份完整。

本轮没有调用真实模型、Langfuse 或真实业务页面，也没有重启日常服务。文档与迁移检查不能证明产品验收或远端 CI 已运行。
