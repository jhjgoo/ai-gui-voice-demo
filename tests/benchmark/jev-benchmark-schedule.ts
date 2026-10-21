import { createHash } from 'node:crypto'

export type PairedBenchmarkArm = 'shared-agent' | 'plan-jev'

export const pairedComparisonOrder = <T extends string>(
  seed: string,
  caseId: string,
  repeat: number,
  arms: readonly [T, T],
): readonly [T, T] => {
  if (!Number.isInteger(repeat) || repeat < 1) throw new Error('repeat must be a positive integer')
  const seedByte = createHash('sha256').update(`${seed}:${caseId}`).digest()[0]!
  const secondFirst = (seedByte + repeat - 1) % 2 === 1
  return secondFirst ? [arms[1], arms[0]] : arms
}

/** Stable cross-over schedule: a seed chooses the first arm, then every repeat flips it. */
export const pairedArmOrder = (
  seed: string,
  caseId: string,
  repeat: number,
): readonly [PairedBenchmarkArm, PairedBenchmarkArm] => {
  return pairedComparisonOrder(seed, caseId, repeat, ['shared-agent', 'plan-jev'])
}
