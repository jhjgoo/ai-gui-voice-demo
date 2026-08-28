export const p0BenchmarkEnabled = (
  environment: Record<string, string | undefined>,
) => environment.P0_MODEL_STUB === '1' || environment.RUN_REAL_LLM === '1'
