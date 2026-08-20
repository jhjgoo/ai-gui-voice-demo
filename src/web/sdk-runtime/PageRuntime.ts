import type { ElementHandle, PageAction, PageActionResult, PageElement, PageObservation } from '../../shared/protocol.js'

type BrowserState = { url: string; title: string; header: string; content: string; footer: string }
type ControllerResult = { success: boolean; message: string }

export type PageControllerPort = {
  getBrowserState(): Promise<BrowserState>
  clickElement(index: number): Promise<ControllerResult>
  inputText(index: number, value: string): Promise<ControllerResult>
  selectOption(index: number, value: string): Promise<ControllerResult>
  scroll(options: { down: boolean; numPages: number }): Promise<ControllerResult>
}

type MappedElement = { index: number; element: PageElement }
const blockedClick = /提交|审批|付款|删除|发送/

const attribute = (attributes: string, name: string) => {
  const match = new RegExp(`(?:^|\\s)${name}=(?:"([^"]*)"|'([^']*)'|([^\\s/>]+))`).exec(attributes)
  return match?.[1] ?? match?.[2] ?? match?.[3]
}

const interactiveRole = /^(?:button|link|checkbox|radio|switch|combobox|listbox|option|menuitem(?:checkbox|radio)?|tab|textbox|searchbox|slider|spinbutton)$/i
const nativeActionableTag = /^(?:a|area|button|input|textarea|select|option)$/i

const isActionable = (tag: string, attributes: string) => {
  const role = attribute(attributes, 'role')
  return nativeActionableTag.test(tag)
    || attribute(attributes, 'contenteditable') === 'true'
    || interactiveRole.test(role ?? '')
    || (tag.toLowerCase() === 'label' && Boolean(attribute(attributes, 'for')))
}

const nearbyText = (content: string, position: number) => content
  .slice(Math.max(0, position - 160), position)
  .replace(/\[\d+\]|<[^>]*>/g, ' ')
  .split(/\n/)
  .map((line) => line.trim())
  .filter(Boolean)
  .at(-1)

const interactiveElements = (content: string, handle: (index: number) => ElementHandle): MappedElement[] => {
  const elements: MappedElement[] = []
  const seen = new Set<number>()
  const tagPattern = /(?:\[(\d+)\])?\s*<([\w-]+)([^>]*)>([^\n<]*)/g
  for (const match of content.matchAll(tagPattern)) {
    const attributes = match[3] ?? ''
    const indexText = match[1] ?? attribute(attributes, 'data-index')
    if (!indexText) continue
    const index = Number(indexText)
    if (!Number.isInteger(index) || seen.has(index)) continue
    const tag = match[2] ?? 'element'
    if (!isActionable(tag, attributes)) continue
    seen.add(index)
    const text = (match[4] ?? '').replace(/\s*\/>\s*$/, '').trim()
    const name = ((attribute(attributes, 'aria-label') ?? attribute(attributes, 'name') ?? attribute(attributes, 'placeholder')
      ?? attribute(attributes, 'title') ?? text) || nearbyText(content, match.index ?? 0)) || undefined
    elements.push({
      index,
      element: {
        handle: handle(index), role: attribute(attributes, 'role') ?? tag,
        ...(name ? { name } : {}),
        ...(attribute(attributes, 'value') ? { value: attribute(attributes, 'value') } : {}),
      },
    })
  }
  return elements
}

export class PageRuntime {
  private readonly runtimeId = crypto.randomUUID()
  private readonly documentId = `document-${this.runtimeId}`
  private pageRevision = 0
  private observationId = ''
  private nextElementId = 0
  private readonly indexByElementId = new Map<string, number>()
  private readonly nameByElementId = new Map<string, string | undefined>()

  constructor(private readonly controller: PageControllerPort) {}

  async observe(): Promise<PageObservation> {
    const state = await this.controller.getBrowserState()
    this.pageRevision += 1
    this.observationId = `observation-${this.pageRevision}`
    this.indexByElementId.clear()
    this.nameByElementId.clear()
    const handle = (index: number): ElementHandle => {
      const elementId = `handle-${++this.nextElementId}`
      this.indexByElementId.set(elementId, index)
      return { documentId: this.documentId, observationId: this.observationId, pageRevision: this.pageRevision, elementId }
    }
    const mapped = interactiveElements(state.content, handle)
    for (const { element } of mapped) this.nameByElementId.set(element.handle.elementId, element.name)
    return {
      page: { runtimeId: this.runtimeId, documentId: this.documentId, observationId: this.observationId, pageRevision: this.pageRevision, url: state.url, title: state.title },
      state: 'ready', content: [state.header, state.content, state.footer].filter(Boolean).join('\n'),
      elements: mapped.map(({ element }) => element), validationErrors: [],
    }
  }

  async execute(action: PageAction): Promise<PageActionResult> {
    if (action.type !== 'scroll' && !this.isCurrent(action.target)) return this.observedResult('stale', 'Element handle is no longer current')
    if (action.type === 'click' && blockedClick.test(this.nameByElementId.get(action.target.elementId) ?? '')) {
      return this.observedResult('blocked', 'This action requires a user to complete it')
    }
    try {
      const result = await this.dispatch(action)
      if (!result.success) return { status: 'uncertain', message: result.message, observation: null }
      return this.observedResult('succeeded', result.message || 'Action completed')
    } catch (error) {
      return { status: 'uncertain', message: error instanceof Error ? error.message : 'Page action did not complete', observation: null }
    }
  }

  private isCurrent(target: ElementHandle) {
    return target.documentId === this.documentId && target.observationId === this.observationId
      && target.pageRevision === this.pageRevision && this.indexByElementId.has(target.elementId)
  }

  private async observedResult(status: 'succeeded' | 'failed' | 'stale' | 'blocked', message: string): Promise<PageActionResult> {
    return { status, message, observation: await this.observe() }
  }

  private dispatch(action: PageAction): Promise<ControllerResult> {
    switch (action.type) {
      case 'click': return this.controller.clickElement(this.indexByElementId.get(action.target.elementId)!)
      case 'input': return this.controller.inputText(this.indexByElementId.get(action.target.elementId)!, action.value)
      case 'select': return this.controller.selectOption(this.indexByElementId.get(action.target.elementId)!, action.value)
      case 'scroll': return this.controller.scroll({ down: action.direction === 'down', numPages: Math.max(1, Math.ceil(action.amount)) })
    }
  }
}

/** Browser-only: keeps PageController out of AgentCore's Node dependency path. */
export async function createPageRuntime() {
  if (typeof window === 'undefined') throw new Error('PageRuntime requires a browser')
  const { PageController } = await import('@page-agent/page-controller')
  return new PageRuntime(new PageController())
}
