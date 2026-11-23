# 验证证据保留与归档规则

`docs/validation/` 是验证报告和复现证据库。归档只压缩已结束实验的原始逐行记录，不丢弃证据，也不改写其原始内容。

## 保留规则

- 报告（`.md`）、评测脚本、页面夹具、补丁/差异、结构化结果与 oracle（`.json`）、小型诊断日志（`.log`）保持原路径。它们承担解释结果、独立判定或重跑实验的职责。
- 日期在归档截止日当天及之后的材料保持原样，供当前验证和近期复盘使用。
- 仍被 Markdown/TXT 报告或 JSON 结果值引用的 `.jsonl` 保持原样，避免已有报告和结果链接失效。
- 早于截止日、已结束/暂挂实验中且不被报告或结构化结果直接引用的原始 `.jsonl` 可压缩为同目录的 `.jsonl.gz`。压缩前保留原始 SHA-256；压缩后核验 gzip 完整性和解压内容 SHA-256，全部通过后才删除未压缩副本。
- 归档清单保留每个 JSONL 的原始路径、原始/压缩字节数、原始/压缩 SHA-256、处置原因，以及报告、结构化结果和代码引用。不得因压缩归档而删除报告、脚本、夹具或 JSON 汇总。
- 若扫描不完整、引用无法确定、同名冲突或已有压缩文件不在清单中，默认保留原文件并先人工查明；禁止按扩展名批量删除。

## 归档、核验和恢复

先预览候选和引用分级，再执行压缩。截止日期使用严格小于规则；例如 `--before 2026-10-14` 会保留 10 月 14 日及之后的所有记录。

```bash
python3 scripts/archive-validation.py plan --before 2026-10-14
python3 scripts/archive-validation.py archive --before 2026-10-14
python3 scripts/archive-validation.py verify
```

未被报告引用的冷原始 JSONL 会以 `.jsonl.gz` 保留。同目录的历史脚本仍按原始 `.jsonl` 路径读取；重放前先恢复单个文件或整个实验目录：

```bash
python3 scripts/archive-validation.py restore docs/validation/<实验目录>/<文件>.jsonl
python3 scripts/archive-validation.py restore-dir docs/validation/<实验目录>
python3 scripts/archive-validation.py verify
```

恢复操作保留 `.gz` 归档副本，拒绝覆盖已有文件，并验证解压后的原始 SHA-256。实验结束后如需再次冷归档，重新预览并运行 `archive`；清单中已记录的原始路径不会被覆盖。

## 首次归档记录

首次执行的审计范围、逐文件报告/JSON/代码引用、处置理由和校验值见 [`archive-manifest.json`](archive-manifest.json)。该清单也作为原始 `.jsonl` 文件名到压缩归档路径的映射表。报告引用的 JSONL 保持未压缩，因此已有报告链接仍可直接打开。
