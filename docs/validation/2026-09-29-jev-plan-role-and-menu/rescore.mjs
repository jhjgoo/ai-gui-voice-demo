// Run from repository root: node --import tsx docs/validation/2026-09-29-jev-plan-role-and-menu/rescore.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { checkPlanOutput } from '../../../scripts/evaluate-jev-plan.ts';
const base = new URL('./', import.meta.url);
const datasetFile = new URL('../../../testing/requirements/2026-09-21-jev-mode/2026-09-29-jev-plan-role-regression.json', import.meta.url);
const dataset = JSON.parse(readFileSync(datasetFile, 'utf8'));
const raw = readFileSync(new URL('development.jsonl', base), 'utf8');
const rows = raw.trim().split('\n').map(JSON.parse);
const results = rows.map(row => {
  const test = dataset.cases.find(item => item.id === row.caseId);
  const result = checkPlanOutput(test, row.output, dataset.fixtures);
  return { caseId: row.caseId, repetition: row.repetition, arm: row.arm, ...result,
    oracleNote: dataset.reviewNotes.ambiguousOracleCases[row.caseId] };
});
const summary = { method: 'Retrospective checks on unchanged raw inputs; not a new live evaluation or holdout.',
  rawSha256: createHash('sha256').update(raw).digest('hex'),
  datasetSha256: createHash('sha256').update(readFileSync(datasetFile)).digest('hex'),
  attempts: results.length, structuralValid: results.filter(row => row.structuralValid).length,
  semanticFailures: results.filter(row => row.semanticVerdict === 'fail').map(({ caseId, repetition, semanticFailures }) => ({ caseId, repetition, semanticFailures })),
  semanticAcceptance: 'Not established: passing automatic checks remains pending manual review.', results };
writeFileSync(new URL('development-rescore.json', base), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify({ attempts: summary.attempts, structuralValid: summary.structuralValid, failures: summary.semanticFailures }));
