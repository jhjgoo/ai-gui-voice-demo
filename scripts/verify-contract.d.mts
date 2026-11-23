import type { Writable } from 'node:stream'

export type QualityStep = [name: string, command: string, args: string[]]
export type QualityResult = {
  name: string
  command: string[]
  startedAt: string
  finishedAt: string
  exitCode: number
  cancelledSignal?: NodeJS.Signals
}
export const qualitySteps: QualityStep[]
export const deterministicOverrides: Readonly<Record<string, string>>
export function deterministicEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv
export function sourceHashes(cwd?: string): Record<string, string>
export function changedSources(before: Record<string, string>, after: Record<string, string>): string[]
export function runQualitySteps(
  steps: QualityStep[],
  environment: NodeJS.ProcessEnv,
  record: { openLog(name: string): Writable; add(result: QualityResult): void },
  cwd?: string,
): Promise<number>
