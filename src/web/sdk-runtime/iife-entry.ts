import { createUuid } from './Uuid.js'
import { createPageRuntime } from './PageRuntime.js'
import { RuntimeClient } from './RuntimeClient.js'
import type { RuntimeMessage } from '../../shared/runtime-protocol.js'
import type { ElementHandle } from '../../shared/page-protocol.js'
import { CollaborationOverlay } from './CollaborationOverlay.js'
import { AnchoredUserQuestionPrompt } from './AnchoredUserQuestionPrompt.js'
import { UserTakeoverDetector } from './UserTakeoverDetector.js'
import type { ExecutionSettingsDefaults } from './ExecutionSettings.js'
import { createRuntimeLogger, type RuntimeLogLevel } from './RuntimeLogger.js'
import { loadPageAdapter, type PageAdapter } from './PageAdapter.js'

export type RuntimeInit = {
  gatewayUrl: string
  httpBase?: string
  bootstrapToken?: string
  platformAdapter?: { load: () => Promise<PageAdapter> }
  defaults?: ExecutionSettingsDefaults
  logLevel?: RuntimeLogLevel
  diagnostics?: {
    captureDomSnapshot?: boolean
  }
}

export type RuntimeHandle = {
  destroy(): void
}

const runtimeRegistryKey = Symbol.for('com.maycur.ai-page-runtime.active-runtimes')
const activeRuntimes = (() => {
  if (typeof window === 'undefined') return new WeakMap<Document, RuntimeHandle>()
  const globalRegistry = window as unknown as Record<symbol, unknown>
  const existing = globalRegistry[runtimeRegistryKey] as WeakMap<Document, RuntimeHandle> | undefined
  if (existing) return existing
  const created = new WeakMap<Document, RuntimeHandle>()
  globalRegistry[runtimeRegistryKey] = created
  return created
})()

export function init(config: RuntimeInit, document: Document = window.document): RuntimeHandle {
  const active = activeRuntimes.get(document)
  if (active) return active
  const { gatewayUrl, bootstrapToken, httpBase } = config
  const logger = createRuntimeLogger(config.logLevel)
  const root = document.createElement('div')
  root.dataset.maycurAiRuntime = 'true'
  const shadowRoot = root.attachShadow({ mode: 'open' })
  document.body.append(root)

  let destroyed = false
  let starting = false
  let client: RuntimeClient | undefined
  let pageRuntime: Awaited<ReturnType<typeof createPageRuntime>> | undefined
  let takeoverDetector: UserTakeoverDetector | undefined
  let userQuestionPrompt: AnchoredUserQuestionPrompt | undefined
  const overlay = new CollaborationOverlay(shadowRoot, (execution) => {
    if (destroyed || starting) return
    if (client) {
      void client.startRun(execution)
      return
    }
    starting = true
    takeoverDetector = new UserTakeoverDetector(
      document,
      (event) => { client?.reportUserTakeover(event) },
      (target) => target instanceof Node && root.contains(target),
    )
    takeoverDetector.start()
    void loadPageAdapter(document, config.platformAdapter?.load, logger)
      .then((adapter) => createPageRuntime(
        document,
        (fn) => takeoverDetector!.withAiAction(fn),
        logger,
        adapter,
        (documents) => takeoverDetector!.reconcileDocuments(documents),
      ))
      .then((runtime) => {
      starting = false
      if (destroyed || client) return
      const view = document.defaultView
      if (!view) return
      pageRuntime = runtime
      client = new RuntimeClient({
        gatewayUrl,
        httpBase,
        bootstrapToken,
        pageId: createUuid(),
        execution,
        runtime,
        page: {
          url: view.location.href,
          title: document.title,
          viewport: { width: view.innerWidth, height: view.innerHeight },
        },
        onMessage: showMessage,
        onDisconnected: releaseClient,
        logger,
        captureDomSnapshot: config.diagnostics?.captureDomSnapshot === true,
        document,
      })
      overlay.setRunControls({
        pause: () => { client?.pause() },
        resume: amendment => { client?.resume(amendment) },
        cancel: () => { client?.cancel() },
      })
      client.start()
      }).catch((error) => {
      logger.error('runtime.initialize.failed', { message: error instanceof Error ? error.message : 'Page Runtime initialization failed' })
      starting = false
      takeoverDetector?.stop()
      takeoverDetector = undefined
      overlay.setTaskState('idle')
    })
  }, config.defaults)
  const releaseClient = () => {
    const activeClient = client
    client = undefined
    pageRuntime = undefined
    takeoverDetector?.stop()
    takeoverDetector = undefined
    activeClient?.destroy()
    userQuestionPrompt?.destroy()
    userQuestionPrompt = undefined
    overlay.setTaskState('idle')
  }
  overlay.setResetHandler(() => undefined)
  overlay.setLayoutChangeHandler(() => { userQuestionPrompt?.reposition() })
  const showMessage = (message: RuntimeMessage) => {
    if (message.type === 'task.offered') {
      overlay.renderOffer(message.summary)
      if (!client?.accept(message.taskId)) {
        releaseClient()
        return
      }
      overlay.setTaskState('running')
      return
    }
    if (message.type === 'activity.append') {
      overlay.appendActivity(message.activity.text)
      return
    }
    if (message.type === 'user.question') {
      userQuestionPrompt?.destroy()
      userQuestionPrompt = new AnchoredUserQuestionPrompt({
        document,
        shadowRoot,
        resolveTarget: async (target: ElementHandle | undefined, options: { scrollIntoView?: boolean }) => {
          if (!target || !pageRuntime) return { status: 'stale' as const, message: 'Page runtime is unavailable' }
          return pageRuntime.getTargetRect(target, options)
        },
        getReservedRects: () => overlay.getReservedRects(),
      })
      userQuestionPrompt.render(message, (answer) => {
        overlay.setUserQuestionActive(false)
        client?.answerUserQuestion(message.sessionId, message.questionId, answer.value, answer.source, answer.optionId)
      })
      overlay.setUserQuestionActive(true)
      overlay.setTaskState('waiting_user')
      return
    }
    if (message.type === 'task.status') {
      if (message.status === 'executing' || message.status === 'confirmed') overlay.setTaskState('running')
      if (message.status === 'pausing') overlay.setTaskState('pausing')
      if (message.status === 'paused') overlay.setTaskState('paused')
      if (message.status === 'waiting_user') overlay.setTaskState('waiting_user', amendment => { client?.resume(amendment) })
      if (message.status === 'resuming') overlay.setTaskState('resuming')
      if (message.status === 'cancelling') overlay.setTaskState('cancelling')
      if (message.status === 'ready_for_submit') overlay.setTaskState('ready')
      if (message.status === 'failed') overlay.setTaskFailed('协作未完成')
      if (message.status === 'cancelled') overlay.setTaskState('cancelled')
      if (['executing', 'confirmed', 'resuming', 'ready_for_submit', 'failed', 'cancelled'].includes(message.status)) {
        userQuestionPrompt?.destroy()
        userQuestionPrompt = undefined
        overlay.setUserQuestionActive(false)
      }
      return
    }
    if (message.type === 'page.rejected') {
      overlay.setTaskFailed(message.message)
    }
  }

  const handle: RuntimeHandle = {
    destroy() {
      if (destroyed) return
      destroyed = true
      takeoverDetector?.stop()
      takeoverDetector = undefined
      client?.destroy()
      userQuestionPrompt?.destroy()
      userQuestionPrompt = undefined
      overlay.destroy()
      root.remove()
      if (activeRuntimes.get(document) === handle) activeRuntimes.delete(document)
    },
  }
  activeRuntimes.set(document, handle)
  return handle
}

declare global {
  interface Window {
    MaycurAiPageRuntime?: { init: typeof init }
  }
}

if (typeof window !== 'undefined') window.MaycurAiPageRuntime = { init }
