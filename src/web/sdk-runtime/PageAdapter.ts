import type { Affordance, PageActionResult, PageObservation, RuntimePageAction } from '../../shared/page-protocol.js'

export type PageAdapterSupplement = {
  accessibleName?: string
  role?: string
  affordances?: Affordance[]
  requiresUserAuthorization?: boolean
}

export type PageAdapter = {
  platform?: string
  supplement?(element: Element, current: Required<Pick<PageAdapterSupplement, 'role' | 'affordances'>> & { accessibleName?: string }): PageAdapterSupplement | undefined
  plan?(action: RuntimePageAction, observation: PageObservation): PageAdapterPrimitive[] | undefined
}

export type PageAdapterPrimitive = (observation: PageObservation) => RuntimePageAction | undefined

type PageCore = {
  observe(): Promise<PageObservation>
  execute(action: RuntimePageAction): Promise<PageActionResult>
}

export type PageAdapterPlanResult = {
  handled: boolean
  result?: PageActionResult
}

const loadedAdapters = new WeakMap<Document, Promise<PageAdapter | undefined>>()

export const loadPageAdapter = (
  document: Document,
  load: (() => Promise<PageAdapter>) | undefined,
): Promise<PageAdapter | undefined> => {
  if (!load) return Promise.resolve(undefined)
  const existing = loadedAdapters.get(document)
  if (existing) return existing
  const loading = load()
    .then((adapter) => typeof adapter.supplement === 'function' || typeof adapter.plan === 'function' ? adapter : undefined)
    .catch(() => undefined)
  loadedAdapters.set(document, loading)
  return loading
}

export const executePageAdapterPlan = async (
  core: PageCore,
  primitives: PageAdapterPrimitive[],
  genericFallback?: () => Promise<PageActionResult>,
  initialObservation?: PageObservation,
): Promise<PageAdapterPlanResult> => {
  let observation = initialObservation ?? await core.observe()
  let dispatched = false
  let latest: PageActionResult | undefined
  for (const primitive of primitives) {
    const action = primitive(observation)
    if (!action) {
      if (!dispatched && genericFallback) return { handled: false, result: await genericFallback() }
      return { handled: dispatched, ...(latest ? { result: latest } : {}) }
    }
    latest = await core.execute(action)
    dispatched = dispatched || !('dispatch' in latest) || latest.dispatch !== 'not-sent'
    if (latest.observation) observation = latest.observation
    if (latest.status !== 'succeeded') {
      if (!dispatched && genericFallback) return { handled: false, result: await genericFallback() }
      return { handled: dispatched, result: latest }
    }
  }
  return { handled: dispatched, ...(latest ? { result: latest } : {}) }
}
