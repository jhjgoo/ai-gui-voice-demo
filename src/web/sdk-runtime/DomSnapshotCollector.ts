export type DomSnapshotTrigger = 'initial' | 'structure_change' | 'action_failure'

export type DomSnapshotResult = {
  fingerprint: string
  truncated: boolean
  bytes: number
  nodeCount: number
  route: {
    pathname: string
    hash: string
  }
  skeleton: string
}

export type CollectDomSnapshotOptions = {
  elementIds?: ReadonlyMap<Element, string>
  maxBytes?: number
  maxDepth?: number
}

const DEFAULT_MAX_BYTES = 48_000
const DEFAULT_MAX_DEPTH = 28
const MAX_TEXT_LENGTH = 48
const MAX_ATTR_LENGTH = 120

const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'link', 'meta', 'template', 'head'])
const EXACT_ATTR_ALLOWLIST = new Set([
  'id',
  'class',
  'role',
  'type',
  'name',
  'placeholder',
  'title',
  'disabled',
  'readonly',
  'checked',
  'selected',
  'href',
  'for',
  'tabindex',
])

const SENSITIVE_ATTR_RE = /(token|secret|password|auth|cookie|session|jwt|bearer|base64)/i
const SENSITIVE_VALUE_RE = /(data:[^;]+;base64,|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/i
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const LONG_DIGITS_RE = /\b\d{7,}\b/g

const OVERLAY_CLASS_RE = /(modal|drawer|dialog|popover|dropdown|popup|picker|select-list|overlay|tooltip)/i
const OVERLAY_ROLES = new Set(['dialog', 'alertdialog', 'listbox', 'menu', 'tree', 'grid'])

const byteLength = (text: string): number => {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length
  return text.length
}

const escapeAttr = (value: string): string => value
  .replace(/&/g, '&amp;')
  .replace(/"/g, '&quot;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')

const sanitizeText = (raw: string): string => {
  const collapsed = raw.replace(/\s+/g, ' ').trim()
  if (!collapsed) return ''
  const redacted = collapsed
    .replace(EMAIL_RE, '[email]')
    .replace(LONG_DIGITS_RE, '[num]')
  if (redacted.length <= MAX_TEXT_LENGTH) return redacted
  return `${redacted.slice(0, MAX_TEXT_LENGTH)}...`
}

const isRuntimeRoot = (element: Element): boolean => (
  element.hasAttribute('data-maycur-ai-runtime')
  || element.hasAttribute('data-maycur-ai-runtime-root')
  || element.id === 'maycur-ai-runtime-root'
  || element.getAttribute('data-ai-runtime-root') === 'true'
)

const isElementHidden = (element: Element): boolean => {
  if (element.hasAttribute('hidden')) return true
  if (element.getAttribute('aria-hidden') === 'true') return true
  const inlineStyle = element.getAttribute('style')
  if (inlineStyle && /display\s*:\s*none|visibility\s*:\s*hidden/i.test(inlineStyle)) return true
  const view = element.ownerDocument?.defaultView
  if (view && typeof view.getComputedStyle === 'function') {
    try {
      const style = view.getComputedStyle(element)
      if (style.display === 'none' || style.visibility === 'hidden') return true
    } catch {
      // Ignore detached or non-standard elements.
    }
  }
  return false
}

const sanitizeHref = (value: string): string | undefined => {
  const trimmed = value.trim()
  if (!trimmed || trimmed.startsWith('javascript:') || trimmed.startsWith('data:')) return undefined
  const hashIndex = trimmed.indexOf('#')
  const queryIndex = trimmed.indexOf('?')
  if (queryIndex >= 0 && (hashIndex < 0 || queryIndex < hashIndex)) {
    return `${trimmed.slice(0, queryIndex)}?[redacted]${hashIndex >= 0 ? trimmed.slice(hashIndex) : ''}`
  }
  return trimmed.slice(0, MAX_ATTR_LENGTH)
}

const allowedAttributes = (element: Element, elementIds?: ReadonlyMap<Element, string>): string[] => {
  const attrs: string[] = []
  const obsId = elementIds?.get(element)
  if (obsId) attrs.push(`obs="${escapeAttr(obsId)}"`)

  const tag = element.tagName.toLowerCase()
  const attrList = element.attributes
  if (attrList) {
    for (let i = 0; i < attrList.length; i += 1) {
      const attr = attrList[i]
      if (!attr) continue
      const name = attr.name.toLowerCase()
      const allowed = EXACT_ATTR_ALLOWLIST.has(name) || name.startsWith('aria-') || name.startsWith('data-')
      if (!allowed) continue
      if (SENSITIVE_ATTR_RE.test(name)) continue
      let value = attr.value ?? ''
      if (SENSITIVE_VALUE_RE.test(value)) continue
      if (name === 'href') {
        const safeHref = sanitizeHref(value)
        if (!safeHref) continue
        value = safeHref
      }
      if (value.length > MAX_ATTR_LENGTH) value = `${value.slice(0, MAX_ATTR_LENGTH)}...`
      attrs.push(value === '' ? name : `${name}="${escapeAttr(value)}"`)
    }
  }

  if (tag === 'input') {
    const input = element as HTMLInputElement
    const type = (input.type || element.getAttribute('type') || 'text').toLowerCase()
    if (type === 'password') {
      if (input.value) attrs.push('val="[redacted]"')
    } else if (type === 'checkbox' || type === 'radio') {
      if (input.checked) attrs.push('checked-state="true"')
    } else if (input.value) {
      attrs.push(`val="[len=${input.value.length}]"`)
    }
  } else if (tag === 'textarea') {
    const textarea = element as HTMLTextAreaElement
    if (textarea.value) attrs.push(`val="[len=${textarea.value.length}]"`)
  } else if (tag === 'select') {
    const select = element as HTMLSelectElement
    const count = select.options?.length ?? 0
    if (count > 0) attrs.push(`options="${count}"`)
    if (select.selectedIndex >= 0) attrs.push(`selected-idx="${select.selectedIndex}"`)
  }

  return attrs
}

const extractRoute = (document: Document): { pathname: string; hash: string } => {
  const loc = document.defaultView?.location ?? document.location
  const rawPathname = loc?.pathname ?? '/'
  const rawHash = loc?.hash ?? ''
  const cleanHash = rawHash.includes('?') ? `${rawHash.slice(0, rawHash.indexOf('?'))}?[redacted]` : rawHash
  return {
    pathname: rawPathname.slice(0, 160),
    hash: cleanHash.slice(0, 160),
  }
}

export const computeDomStructureFingerprint = (document: Document): string => {
  const route = extractRoute(document)
  const root = document.body ?? document.documentElement
  if (!root) return `${route.pathname}|${route.hash}|empty`

  const overlays: string[] = []
  let formControlCount = 0
  let dialogCount = 0

  const stack: Element[] = [root]
  let visited = 0
  while (stack.length > 0 && visited < 1500) {
    const el = stack.pop()!
    visited += 1
    if (isRuntimeRoot(el)) continue
    const tag = el.tagName.toLowerCase()
    if (SKIP_TAGS.has(tag)) continue
    if (isElementHidden(el)) continue

    if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') {
      formControlCount += 1
    }
    const role = (el.getAttribute('role') ?? '').toLowerCase()
    const className = typeof el.className === 'string' ? el.className : ''
    if (OVERLAY_ROLES.has(role) || OVERLAY_CLASS_RE.test(className)) {
      if (role === 'dialog' || role === 'alertdialog') dialogCount += 1
      if (overlays.length < 8) {
        const clsToken = className.trim().split(/\s+/).slice(0, 2).join('.').slice(0, 40)
        overlays.push(`${tag}${role ? `[${role}]` : ''}${clsToken ? `.${clsToken}` : ''}`)
      }
    }
    for (let i = el.children.length - 1; i >= 0; i -= 1) {
      const child = el.children[i]
      if (child) stack.push(child)
    }
  }

  const rootClass = typeof root.className === 'string' ? root.className.trim().split(/\s+/).slice(0, 3).join('.') : ''
  const appRoot = root.firstElementChild
  const appId = appRoot?.id ?? ''
  const appClass = appRoot && typeof appRoot.className === 'string'
    ? appRoot.className.trim().split(/\s+/).slice(0, 3).join('.')
    : ''

  const rawFingerprint = [
    route.pathname.slice(0, 80),
    route.hash.slice(0, 80),
    `root:${root.id.slice(0, 24) || ''}.${rootClass.slice(0, 40)}`,
    `app:${appId.slice(0, 24)}.${appClass.slice(0, 40)}`,
    `ctrls:${Math.floor(formControlCount / 3) * 3}`,
    `dlg:${dialogCount}`,
    `ov:${overlays.sort().join(',')}`,
  ].join('|')
  return rawFingerprint.length <= 400 ? rawFingerprint : rawFingerprint.slice(0, 400)
}

export const collectSanitizedDomSnapshot = (
  document: Document,
  options: CollectDomSnapshotOptions = {},
): DomSnapshotResult => {
  const maxBytes = Math.max(512, options.maxBytes ?? DEFAULT_MAX_BYTES)
  const maxDepth = Math.max(4, options.maxDepth ?? DEFAULT_MAX_DEPTH)
  const route = extractRoute(document)
  const fingerprint = computeDomStructureFingerprint(document)
  const root = document.body ?? document.documentElement
  if (!root) {
    return { fingerprint, truncated: false, bytes: 0, nodeCount: 0, route, skeleton: '' }
  }

  const chunks: string[] = []
  let currentBytes = 0
  let truncated = false
  let nodeCount = 0

  const append = (chunk: string): boolean => {
    const len = byteLength(chunk)
    if (currentBytes + len > maxBytes) {
      truncated = true
      return false
    }
    chunks.push(chunk)
    currentBytes += len
    return true
  }

  const walk = (element: Element, depth: number): void => {
    if (truncated) return
    if (isRuntimeRoot(element)) return
    const tag = element.tagName.toLowerCase()
    if (SKIP_TAGS.has(tag)) return
    if (isElementHidden(element)) return

    nodeCount += 1
    const indent = '  '.repeat(Math.min(depth, 12))
    const attrs = allowedAttributes(element, options.elementIds)
    const open = attrs.length > 0 ? `<${tag} ${attrs.join(' ')}>` : `<${tag}>`

    if (tag === 'svg') {
      append(`${indent}${open}</svg>\n`)
      return
    }

    if (depth >= maxDepth) {
      append(`${indent}${open}<!--max-depth--></${tag}>\n`)
      return
    }

    // Collect direct non-empty text chunks.
    const directTexts: string[] = []
    for (let i = 0; i < element.childNodes.length; i += 1) {
      const child = element.childNodes[i]
      if (child && child.nodeType === 3) {
        const clean = sanitizeText(child.textContent ?? '')
        if (clean) directTexts.push(clean)
      }
    }
    const inlineText = directTexts.join(' ').slice(0, MAX_TEXT_LENGTH)

    const childElements: Element[] = []
    for (let i = 0; i < element.children.length; i += 1) {
      const child = element.children[i]
      if (child) childElements.push(child)
    }

    if (childElements.length === 0) {
      const line = inlineText ? `${indent}${open}${inlineText}</${tag}>\n` : `${indent}${open}</${tag}>\n`
      append(line)
      return
    }

    if (!append(inlineText ? `${indent}${open}${inlineText}\n` : `${indent}${open}\n`)) return
    for (const child of childElements) {
      walk(child, depth + 1)
      if (truncated) return
    }
    append(`${indent}</${tag}>\n`)
  }

  walk(root, 0)
  const skeleton = chunks.join('')
  return {
    fingerprint,
    truncated,
    bytes: currentBytes,
    nodeCount,
    route,
    skeleton,
  }
}

export class DomSnapshotSessionTracker {
  private lastFingerprint?: string

  reset(): void {
    this.lastFingerprint = undefined
  }

  decideTrigger(document: Document, options: { actionFailed?: boolean } = {}): DomSnapshotTrigger | undefined {
    const fingerprint = computeDomStructureFingerprint(document)
    if (options.actionFailed) {
      this.lastFingerprint = fingerprint
      return 'action_failure'
    }
    if (this.lastFingerprint === undefined) {
      this.lastFingerprint = fingerprint
      return 'initial'
    }
    if (fingerprint !== this.lastFingerprint) {
      this.lastFingerprint = fingerprint
      return 'structure_change'
    }
    return undefined
  }
}
