import type { Affordance, PageActionResult, PageObservation, RuntimePageAction, ValidationError } from '../../shared/page-protocol.js'
import type { RuntimeLogger } from './RuntimeLogger.js'

export const SUPPORTED_ADAPTER_API_VERSION = 1 as const

export type PageAdapterManifest = {
  id: string
  version: string
  apiVersion: typeof SUPPORTED_ADAPTER_API_VERSION
}

export type PageAdapterStatus = 'not_loaded' | 'ready' | 'disabled_for_document' | 'unavailable'

export type PageAdapterPageSupplement = {
  matched: boolean
  state?: 'loading' | 'blocked'
  validationErrors?: ValidationError[]
  activeLayer?: {
    kind: 'main' | 'modal' | 'drawer' | 'popover'
    label?: string
  }
}

export type PageAdapterSupplement = {
  accessibleName?: string
  role?: string
  value?: string
  affordances?: Affordance[]
  requiresUserAuthorization?: boolean
}

export type PageAdapter = {
  manifest?: PageAdapterManifest
  platform?: string
  observePage?(document: Document): PageAdapterPageSupplement | null | undefined
  supplement?(element: Element, current: Required<Pick<PageAdapterSupplement, 'role' | 'affordances'>> & { accessibleName?: string }): PageAdapterSupplement | undefined
  plan?(action: RuntimePageAction, observation: PageObservation): PageAdapterPrimitive[] | undefined
}

export type PageAdapterValidation = {
  adapter?: PageAdapter
  reason?: string
}

export const validatePageAdapter = (candidate: unknown): PageAdapterValidation => {
  if (!candidate || typeof candidate !== 'object') return { reason: 'invalid_adapter' }
  const record = candidate as Record<string, unknown>
  if (record.manifest !== undefined) {
    if (!record.manifest || typeof record.manifest !== 'object') return { reason: 'invalid_manifest' }
    const manifest = record.manifest as Record<string, unknown>
    if (typeof manifest.id !== 'string' || !manifest.id.trim() || typeof manifest.version !== 'string' || !manifest.version.trim()) {
      return { reason: 'invalid_manifest' }
    }
    if (manifest.apiVersion !== SUPPORTED_ADAPTER_API_VERSION) {
      return { reason: 'incompatible_api_version' }
    }
  }
  const hasHook = typeof record.observePage === 'function'
    || typeof record.supplement === 'function'
    || typeof record.plan === 'function'
  if (!hasHook) return { reason: 'missing_hooks' }
  return { adapter: candidate as PageAdapter }
}

export type PageAdapterPrimitiveWait = { waitMs: number }
export type PageAdapterPrimitive = (observation: PageObservation) => RuntimePageAction | 'skip' | PageAdapterPrimitiveWait | undefined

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
  logger?: RuntimeLogger,
): Promise<PageAdapter | undefined> => {
  if (!load) return Promise.resolve(undefined)
  const existing = loadedAdapters.get(document)
  if (existing) return existing
  const loading = load()
    .then((candidate) => {
      const validated = validatePageAdapter(candidate)
      if (!validated.adapter) {
        logger?.debug('adapter.status', { status: 'unavailable', reason: validated.reason ?? 'invalid_adapter' })
        return undefined
      }
      logger?.debug('adapter.status', {
        status: 'ready',
        id: validated.adapter.manifest?.id ?? validated.adapter.platform ?? 'unnamed',
        version: validated.adapter.manifest?.version ?? 'unversioned',
      })
      return validated.adapter
    })
    .catch(() => {
      logger?.debug('adapter.status', { status: 'unavailable', reason: 'load_failed' })
      return undefined
    })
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
  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.min(Math.max(0, ms), 500)))
  for (const primitive of primitives) {
    let action = primitive(observation)
    let waits = 0
    while (action && typeof action === 'object' && 'waitMs' in action && waits < 3) {
      waits += 1
      await sleep(action.waitMs)
      observation = await core.observe()
      action = primitive(observation)
    }
    if (action && typeof action === 'object' && 'waitMs' in action) action = undefined
    if (action === 'skip') continue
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
