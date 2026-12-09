import type { Affordance, PageElement, PageObservation, RuntimePageAction } from '../../shared/page-protocol.js'
import type {
  PageAdapter,
  PageAdapterPageSupplement,
  PageAdapterPrimitive,
  PageAdapterSupplement,
} from '../sdk-runtime/PageAdapter.js'

const MAYCUR_NG_HOST_SELECTOR = [
  '.maycur-layout',
  '.maycur-menu',
  '.maycur-btn',
  '.mkbs-form-item',
  '.formchef-field-wrapper',
  '[data-test^="receipt-"]',
].join(', ')

const LOADING_SELECTOR = '.maycur-skeleton-active, .maycur-spin-spinning, .ant-spin-spinning'
const VALIDATION_ERROR_SELECTOR = '.ant-form-explain, .maycur-form-item-explain-error, .mkbs-form-item-error, .mkbs-form-item-explain'

const clickAffordance: Affordance = { action: 'click', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }
const inputAffordance: Affordance = { action: 'input', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }
const pressKeyAffordance: Affordance = { action: 'pressKey', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }
const selectAffordance: Affordance = { action: 'select', source: 'declared', evidence: [{ kind: 'named-local-boundary' }] }

const isVisibleElement = (element: Element | null | undefined): element is Element => {
  if (!element) return false
  if (element.hasAttribute('hidden') || element.getAttribute('aria-hidden') === 'true') return false
  const inlineStyle = element.getAttribute('style')
  if (inlineStyle && /display\s*:\s*none|visibility\s*:\s*hidden/i.test(inlineStyle)) return false
  const view = element.ownerDocument?.defaultView
  if (view && typeof view.getComputedStyle === 'function') {
    try {
      const style = view.getComputedStyle(element)
      if (style.display === 'none' || style.visibility === 'hidden') return false
    } catch {
      // Ignore non-standard elements.
    }
  }
  return true
}

const cleanText = (value: string | null | undefined): string | undefined => {
  const trimmed = value?.replace(/\s+/g, ' ').trim()
  return trimmed ? trimmed : undefined
}

const matchesSafe = (element: Element, selector: string): boolean => {
  try {
    return typeof element.matches === 'function' && element.matches(selector)
  } catch {
    return false
  }
}

const closestSafe = (element: Element, selector: string): Element | null => {
  try {
    return typeof element.closest === 'function' ? element.closest(selector) : null
  } catch {
    return null
  }
}

const queryAllSafe = (root: Document | Element, selector: string): Element[] => {
  try {
    return typeof root.querySelectorAll === 'function' ? [...root.querySelectorAll(selector)] : []
  } catch {
    return []
  }
}

const querySafe = (root: Document | Element, selector: string): Element | null => {
  try {
    return typeof root.querySelector === 'function' ? root.querySelector(selector) : null
  } catch {
    return null
  }
}

export const isMaycurNgDocument = (document: Document): boolean => (
  querySafe(document, MAYCUR_NG_HOST_SELECTOR) !== null
)

const fieldLabelFor = (element: Element): string | undefined => {
  const mkbsItem = closestSafe(element, '.mkbs-form-item')
  if (mkbsItem) {
    const label = cleanText(querySafe(mkbsItem, '.mkbs-form-item-label')?.textContent)
    if (label) return label
  }
  const antItem = closestSafe(element, '.ant-form-item')
  if (antItem) {
    const label = cleanText(querySafe(antItem, '.ant-form-item-label label, .ant-form-item-label')?.textContent)
    if (label) return label.replace(/[:：]\s*$/, '')
  }
  return undefined
}

const normalizeDateTitle = (raw: string): string | undefined => {
  const trimmed = raw.trim()
  const iso = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  if (iso) {
    return `${iso[1]}年${Number(iso[2])}月${Number(iso[3])}日`
  }
  const zh = trimmed.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日?$/)
  if (zh) {
    return `${zh[1]}年${Number(zh[2])}月${Number(zh[3])}日`
  }
  return undefined
}

const extractTargetValue = (action: RuntimePageAction): string | undefined => {
  if (action.type === 'select' || action.type === 'input') return cleanText(action.value)
  return undefined
}

const findElementByHandle = (observation: PageObservation, target: { elementId: string }): PageElement | undefined => (
  observation.elements.find((el) => el.handle.elementId === target.elementId)
)

const findDateGridCell = (observation: PageObservation, dateTitle: string): PageElement | undefined => (
  observation.elements.find((el) => (
    el.role === 'gridcell'
    && !el.state?.disabled
    && cleanText(el.accessibleName) === dateTitle
  ))
)

const normalizeChoiceText = (value: string): string => value.replace(/\s+/g, '').trim().toLowerCase()
const stripCitySuffix = (value: string): string => value.replace(/(自治州|自治县|特别行政区|地区|市|县|区|旗)$/, '')

const parseCityPairValue = (raw: string): [string, string] | undefined => {
  const parts = raw.split(/\s*(?:->|→|~|～|—|–|-|,|，|、|到|至)\s*/).map((part) => part.trim()).filter(Boolean)
  if (parts.length !== 2) return undefined
  // Avoid mistaking ISO dates like 2026-12-09 (length 3) or numeric ranges for city pairs.
  if (/^\d+$/.test(parts[0]!) || /^\d+$/.test(parts[1]!)) return undefined
  return [parts[0]!, parts[1]!]
}

const findCitySlot = (observation: PageObservation, slot: 'departure' | 'destination'): PageElement | undefined => {
  const keyword = slot === 'departure' ? '出发地' : '目的地'
  const other = slot === 'departure' ? '目的地' : '出发地'
  const isExactSlot = (el: PageElement) => {
    const name = cleanText(el.accessibleName) ?? ''
    return name.includes(keyword) && !name.includes(other)
  }
  return observation.elements.find((el) => el.role === 'combobox' && isExactSlot(el))
    ?? observation.elements.find(isExactSlot)
}

const findCitySearchInput = (observation: PageObservation): PageElement | undefined => (
  observation.elements.find((el) => {
    if (el.state?.disabled || el.state?.readOnly) return false
    const tag = el.tagName.toLowerCase()
    if (tag !== 'input' && el.role !== 'textbox' && el.role !== 'searchbox') return false
    const name = cleanText(el.accessibleName) ?? ''
    return /城市|拼音|city/i.test(name)
  })
)

const isEditableInput = (el: PageElement): boolean => {
  if (el.state?.disabled || el.state?.readOnly) return false
  const tag = el.tagName.toLowerCase()
  return tag === 'input' || el.role === 'textbox' || el.role === 'searchbox'
}

const findLastMatch = <T>(items: T[], predicate: (item: T) => boolean): T | undefined => {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (predicate(items[i]!)) return items[i]
  }
  return undefined
}

const findTransferSearchInput = (observation: PageObservation): PageElement | undefined => (
  findLastMatch(observation.elements, (el) => {
    if (!isEditableInput(el)) return false
    const name = cleanText(el.accessibleName) ?? ''
    return /员工姓名|找不到部门|按回车搜索|尝试搜索/.test(name)
  })
)

const findReceiptSearchInput = (observation: PageObservation): PageElement | undefined => (
  findLastMatch(observation.elements, (el) => {
    if (!isEditableInput(el)) return false
    const name = cleanText(el.accessibleName) ?? ''
    return /搜索单据|事由、提单人、单据号|单据号/.test(name)
  })
)

const findDropdownSearchInput = (observation: PageObservation, excludeElementId: string): PageElement | undefined => (
  findLastMatch(observation.elements, (el) => {
    if (el.handle.elementId === excludeElementId || !isEditableInput(el)) return false
    const name = cleanText(el.accessibleName) ?? ''
    return /搜索|查找|公司|抬头|费用|名称|关键词|关键字/i.test(name)
  })
)

const findSearchIconButton = (observation: PageObservation): PageElement | undefined => (
  findLastMatch(observation.elements, (el) => {
    if (el.state?.disabled) return false
    const name = cleanText(el.accessibleName) ?? ''
    return name === '图标: search' || name === 'search' || name === '搜索'
  })
)

const findModalConfirmButton = (observation: PageObservation): PageElement | undefined => (
  findLastMatch(observation.elements, (el) => {
    if (el.state?.disabled) return false
    const norm = normalizeChoiceText(cleanText(el.accessibleName) ?? '')
    return norm === '确定' && (el.role === 'button' || el.tagName.toLowerCase() === 'button')
  })
)

const findClearButton = (observation: PageObservation): PageElement | undefined => (
  findLastMatch(observation.elements, (el) => {
    if (el.state?.disabled) return false
    return normalizeChoiceText(cleanText(el.accessibleName) ?? '') === '清空'
  })
)

const findReceiptRowCheckbox = (observation: PageObservation, desired: string): PageElement | undefined => {
  const target = normalizeChoiceText(desired)
  if (!target) return undefined
  const matches = observation.elements.filter((el) => {
    if (el.state?.disabled || el.role !== 'checkbox') return false
    const name = cleanText(el.accessibleName) ?? ''
    if (!name.startsWith('选择单据')) return false
    return normalizeChoiceText(name).includes(target)
  })
  if (matches.length === 0) return undefined
  // Prefer the inner checkbox/label/input over the outer <td> cell so AntD v3 selection handler triggers reliably.
  return matches.find((el) => el.tagName.toLowerCase() !== 'td') ?? matches[0]
}

const TRANSFER_CHROME_NAMES = new Set(['确定', '取消', '清空', '模糊搜索', '精确搜索', '通讯录', '搜索', '图标:search', '图标:down'])

const findChoiceOption = (
  observation: PageObservation,
  desired: string,
  excludeElementId: string,
): PageElement | undefined => {
  const target = normalizeChoiceText(desired)
  const targetCore = stripCitySuffix(target)
  if (!target) return undefined

  const candidates = observation.elements.filter((el) => {
    if (el.handle.elementId === excludeElementId || el.state?.disabled) return false
    const tag = el.tagName.toLowerCase()
    if (tag === 'input' || tag === 'textarea') return false
    const text = cleanText(el.accessibleName)
    if (!text || text.length > 64) return false
    if (TRANSFER_CHROME_NAMES.has(normalizeChoiceText(text))) return false
    return true
  })

  const isOptionRole = (el: PageElement) => (
    el.role === 'option' || el.role === 'menuitem' || Boolean(el.optionFor)
  )

  const matchesExact = (text: string) => {
    const norm = normalizeChoiceText(text)
    return norm === target || (targetCore.length >= 2 && stripCitySuffix(norm) === targetCore)
  }

  const exactOption = candidates.find((el) => isOptionRole(el) && matchesExact(el.accessibleName!))
  if (exactOption) return exactOption

  // Maycur city picker items render as plain divs/spans without role="option"; match exact leaf text (or city name without 市).
  const exactAny = candidates.find((el) => el.role !== 'combobox' && (cleanText(el.accessibleName)?.length ?? 0) <= 24 && matchesExact(el.accessibleName!))
  if (exactAny) return exactAny

  // Maycur city/staff/entity search results often include suffixes (e.g. "吴柯250022", "杭州每刻科技有限公司", "婺源县中国大陆及港澳台/...").
  // Pick the shortest matching candidate so we click the leaf option rather than an enclosing list container.
  if (targetCore.length >= 2) {
    const searchMatches = candidates.filter((el) => {
      if (el.role === 'combobox') return false
      const norm = normalizeChoiceText(el.accessibleName!)
      return norm.startsWith(targetCore)
        || norm.endsWith(`/${target}`)
        || norm.endsWith(`/${targetCore}市`)
        || norm.endsWith(`/${targetCore}县`)
        || norm.endsWith(`/${targetCore}区`)
        || norm.endsWith(`/${targetCore}`)
    })
    if (searchMatches.length > 0) {
      searchMatches.sort((a, b) => (cleanText(a.accessibleName)?.length ?? 999) - (cleanText(b.accessibleName)?.length ?? 999))
      return searchMatches[0]
    }
  }

  const fuzzyOption = candidates.find((el) => {
    if (!isOptionRole(el)) return false
    const text = normalizeChoiceText(el.accessibleName!)
    return text.includes(target) || target.includes(text)
  })
  if (fuzzyOption) return fuzzyOption

  return candidates.find((el) => {
    if (el.role === 'combobox') return false
    const text = normalizeChoiceText(el.accessibleName!)
    return (el.role === 'button' || el.role === 'listitem' || el.tagName.toLowerCase() === 'li')
      && (text.includes(target) || target.includes(text))
  })
}

const buildCitySlotPrimitives = (
  slot: 'departure' | 'destination',
  cityName: string,
  fallbackTargetId: string,
): PageAdapterPrimitive[] => {
  let picked = false
  let waitAttempts = 0
  return [
    (obs) => {
      const slotEl = findCitySlot(obs, slot)
      return slotEl ? { type: 'click', target: slotEl.handle } : undefined
    },
    (obs) => {
      const slotEl = findCitySlot(obs, slot)
      const excludeId = slotEl?.handle.elementId ?? fallbackTargetId
      const direct = findChoiceOption(obs, cityName, excludeId)
      if (direct) {
        picked = true
        return { type: 'click', target: direct.handle }
      }
      const searchInput = findCitySearchInput(obs)
      if (searchInput) {
        return { type: 'input', target: searchInput.handle, value: cityName }
      }
      return undefined
    },
    (obs) => {
      if (picked) return 'skip'
      const slotEl = findCitySlot(obs, slot)
      const excludeId = slotEl?.handle.elementId ?? fallbackTargetId
      const option = findChoiceOption(obs, cityName, excludeId)
      if (!option) {
        if (waitAttempts < 2) {
          waitAttempts += 1
          return { waitMs: 250 }
        }
        return undefined
      }
      picked = true
      return { type: 'click', target: option.handle }
    },
  ]
}

export const maycurWebPageAdapter: PageAdapter = {
  manifest: {
    id: 'maycur-ng-web',
    version: '0.1.0',
    apiVersion: 1,
  },
  platform: 'maycur-ng-web',

  observePage(document: Document): PageAdapterPageSupplement {
    if (!isMaycurNgDocument(document)) return { matched: false }

    const isLoading = queryAllSafe(document, LOADING_SELECTOR).some((el) => isVisibleElement(el))

    const visibleModals = queryAllSafe(document, '.ant-modal-wrap, .maycur-modal-wrap').filter((el) => isVisibleElement(el))
    const visibleDrawers = queryAllSafe(document, '.ant-drawer-open, .maycur-drawer-open').filter((el) => isVisibleElement(el))
    let activeLayer: PageAdapterPageSupplement['activeLayer'] = { kind: 'main' }
    if (visibleModals.length > 0) {
      const topModal = visibleModals[visibleModals.length - 1]!
      let label = cleanText(querySafe(topModal, '.ant-modal-title, .maycur-modal-title')?.textContent)
      if (label && /行程/.test(label)) {
        const tripHeader = cleanText(querySafe(document, '[data-test="receipt-travelRouteList"] .list-title-header')?.textContent)
        const countMatch = tripHeader?.match(/[（(](\d+)[）)]/)
        const savedCount = countMatch ? Number(countMatch[1]) : 0
        label = `${label}（主表已保存 ${savedCount} 条行程）`
      }
      activeLayer = { kind: 'modal', ...(label ? { label } : {}) }
    } else if (visibleDrawers.length > 0) {
      const topDrawer = visibleDrawers[visibleDrawers.length - 1]!
      const label = cleanText(querySafe(topDrawer, '.ant-drawer-title, .maycur-drawer-title')?.textContent)
      activeLayer = { kind: 'drawer', ...(label ? { label } : {}) }
    }

    const validationErrors: Array<{ message: string }> = []
    const seen = new Set<string>()
    for (const el of queryAllSafe(document, VALIDATION_ERROR_SELECTOR)) {
      if (!isVisibleElement(el)) continue
      const message = cleanText(el.textContent)
      if (!message || seen.has(message)) continue
      seen.add(message)
      validationErrors.push({ message })
    }

    return {
      matched: true,
      ...(isLoading ? { state: 'loading' as const } : {}),
      ...(validationErrors.length > 0 ? { validationErrors } : {}),
      activeLayer,
    }
  },

  supplement(element: Element, current): PageAdapterSupplement | undefined {
    // 1. Date picker input (.mkbs-date-field / .ant-calendar-picker)
    if (matchesSafe(element, 'input.ant-calendar-picker-input')) {
      const label = fieldLabelFor(element) ?? current.accessibleName
      return {
        ...(label ? { accessibleName: label } : {}),
        role: 'combobox',
        affordances: [clickAffordance, selectAffordance],
      }
    }

    // 2a. City pair composite container (.mkbs-city-pair-field) supports one-shot "出发地->目的地" select
    if (matchesSafe(element, '.mkbs-city-pair-field')) {
      const label = fieldLabelFor(element) ?? '起止城市'
      return {
        accessibleName: `${label}（出发地->目的地）`,
        role: 'combobox',
        affordances: [clickAffordance, selectAffordance],
      }
    }

    // 2b. City pair display slots (.mkbs-city-pair-field_departure / _destination)
    if (matchesSafe(element, '.mkbs-city-field-display-value')) {
      const label = fieldLabelFor(element)
      const isDeparture = Boolean(closestSafe(element, '.mkbs-city-pair-field_departure'))
      const isDestination = Boolean(closestSafe(element, '.mkbs-city-pair-field_destination'))
      const slotName = isDeparture ? '出发地' : isDestination ? '目的地' : undefined
      const selectedCity = cleanText(querySafe(element, '.city-names')?.textContent)
      const baseName = label && slotName ? `${label} - ${slotName}` : (slotName ?? label ?? current.accessibleName)
      const accessibleName = baseName && selectedCity ? `${baseName}（当前：${selectedCity}）` : baseName
      return {
        ...(accessibleName ? { accessibleName } : {}),
        ...(selectedCity ? { value: selectedCity } : {}),
        role: 'combobox',
        affordances: [clickAffordance, selectAffordance],
      }
    }

    // 3. AntD v3 select combobox (.ant-select-selection[role="combobox"])
    if (matchesSafe(element, '.ant-select-selection[role="combobox"]')) {
      const label = fieldLabelFor(element)
      return {
        ...(label ? { accessibleName: label } : {}),
        role: 'combobox',
        affordances: [clickAffordance, selectAffordance],
      }
    }

    // 4. Staff selector trigger (.mkbs-staff-field-select)
    if (matchesSafe(element, '.mkbs-staff-field-select')) {
      const label = fieldLabelFor(element) ?? current.accessibleName
      const currentValue = cleanText(querySafe(element, '.user-info span')?.textContent)
      const accessibleName = label && currentValue && !label.includes(currentValue)
        ? `${label}（当前：${currentValue}）`
        : (label ?? currentValue)
      return {
        ...(accessibleName ? { accessibleName } : {}),
        ...(currentValue ? { value: currentValue } : {}),
        role: 'combobox',
        affordances: [clickAffordance, selectAffordance],
      }
    }

    // 5. Department selector trigger (.department-field-select)
    if (matchesSafe(element, '.department-field-select')) {
      const label = fieldLabelFor(element) ?? current.accessibleName
      const currentValue = cleanText(querySafe(element, '.view-field-full-name-popover, .ant-view-input')?.textContent)
      const accessibleName = label && currentValue && !label.includes(currentValue)
        ? `${label}（当前：${currentValue}）`
        : (label ?? currentValue)
      return {
        ...(accessibleName ? { accessibleName } : {}),
        ...(currentValue ? { value: currentValue } : {}),
        role: 'combobox',
        affordances: [clickAffordance, selectAffordance],
      }
    }

    // 6. Maycur composite select triggers (.mkbs-select / .fee-type-picker / receipt-legalEntity)
    if (matchesSafe(element, '.mkbs-select') || matchesSafe(element, 'input.mkbs-select-field')) {
      const inFeeType = Boolean(closestSafe(element, '.fee-type-picker'))
      const label = fieldLabelFor(element) ?? (inFeeType ? '费用类型' : undefined)
      const fieldEl = matchesSafe(element, 'input.mkbs-select-field')
        ? element
        : querySafe(element, '.mkbs-select-field')
      const rawValue = fieldEl && 'value' in fieldEl && typeof (fieldEl as HTMLInputElement).value === 'string'
        ? cleanText((fieldEl as HTMLInputElement).value)
        : cleanText(fieldEl?.textContent)
      const currentValue = rawValue && !/^请选择/.test(rawValue) ? rawValue : undefined
      const baseName = label ?? current.accessibleName
      const accessibleName = baseName && currentValue && !baseName.includes(currentValue)
        ? `${baseName}（当前：${currentValue}）`
        : (baseName ?? currentValue)
      return {
        ...(accessibleName ? { accessibleName } : {}),
        ...(currentValue ? { value: currentValue } : {}),
        role: 'combobox',
        affordances: [clickAffordance, selectAffordance],
      }
    }

    // 7. Transfer picker search input (.mkbs-department-picker-transfer .search-box input) — enable Enter pressKey
    if (matchesSafe(element, 'input') && closestSafe(element, '.mkbs-department-picker-transfer .search-box')) {
      return {
        ...(current.accessibleName ? { accessibleName: current.accessibleName } : {}),
        role: 'textbox',
        affordances: [clickAffordance, inputAffordance, pressKeyAffordance],
      }
    }

    // 8. Linked receipt picker trigger ("关联申请单") & modal search input / row checkboxes
    if (matchesSafe(element, 'button') && cleanText(element.textContent) === '关联申请单') {
      return {
        accessibleName: '关联申请单',
        role: 'button',
        affordances: [clickAffordance, selectAffordance],
      }
    }

    if (matchesSafe(element, 'input') && closestSafe(element, '.receipt-table-receipt-table-search')) {
      return {
        accessibleName: '搜索单据（事由、提单人、单据号）',
        role: 'combobox',
        affordances: [clickAffordance, inputAffordance, selectAffordance, pressKeyAffordance],
      }
    }

    if (
      closestSafe(element, '.receipt-table-receipt-table')
      && (
        matchesSafe(element, 'td.ant-table-selection-column')
        || matchesSafe(element, '.ant-table-selection-column .ant-checkbox-wrapper')
        || matchesSafe(element, '.ant-table-selection-column input[type="checkbox"]')
        || matchesSafe(element, '.ant-table-selection-column input[type="radio"]')
      )
    ) {
      const row = closestSafe(element, 'tr')
      const cell = closestSafe(element, 'td.ant-table-selection-column') ?? element
      const inputEl = matchesSafe(element, 'input') ? element : querySafe(cell, 'input')
      const checked = Boolean(
        querySafe(cell, '.ant-checkbox-checked, .ant-radio-checked')
        || matchesSafe(element, '.ant-checkbox-checked, .ant-radio-checked')
        || element.getAttribute('aria-checked') === 'true'
        || (inputEl && ((inputEl as HTMLInputElement).checked === true || inputEl.hasAttribute('checked'))),
      )
      const rowSummary = cleanText(row?.textContent)?.slice(0, 80) ?? ''
      const accessibleName = rowSummary
        ? `选择单据 ${rowSummary}（${checked ? '已勾选' : '未勾选'}）`
        : `选择单据（${checked ? '已勾选' : '未勾选'}）`
      return {
        accessibleName,
        role: 'checkbox',
        affordances: [clickAffordance],
      }
    }

    // 9. TooltipCopy receipt/code copy trigger (avoid mistaking copy-to-clipboard for opening detail)
    if (matchesSafe(element, '.copy-popover-TooltipCopy') || closestSafe(element, '.copy-popover-TooltipCopy')) {
      const text = current.accessibleName ?? cleanText(element.textContent)
      const label = text && !text.startsWith('复制') ? `复制单据号 ${text}（仅复制文本，非打开详情）` : (text ?? '复制文本')
      return {
        accessibleName: label,
        role: 'button',
        affordances: [clickAffordance],
      }
    }

    return undefined
  },

  plan(action: RuntimePageAction, observation: PageObservation): PageAdapterPrimitive[] | undefined {
    if (action.type !== 'select' && action.type !== 'input') return undefined
    const desired = extractTargetValue(action)
    if (!desired) return undefined
    const targetElement = findElementByHandle(observation, action.target)
    if (!targetElement) return undefined

    // Plan A: Date picker (select/input with a date value targeting a combobox/readonly date input)
    const dateTitle = normalizeDateTitle(desired)
    if (dateTitle && (targetElement.role === 'combobox' || targetElement.state?.readOnly)) {
      // If the calendar popup is already open (e.g., Maycur auto-advances from startDate to endDate),
      // click the visible target gridcell directly instead of clicking the occluded trigger input.
      const alreadyVisibleCell = findDateGridCell(observation, dateTitle)
      if (alreadyVisibleCell) {
        return [() => ({ type: 'click', target: alreadyVisibleCell.handle })]
      }
      return [
        () => ({ type: 'click', target: action.target }),
        (nextObservation) => {
          const cell = findDateGridCell(nextObservation, dateTitle)
          return cell ? { type: 'click', target: cell.handle } : undefined
        },
      ]
    }

    // Plan B: One-shot city-pair composite select ("杭州->上海" or non-hot "台州->诸暨" via search fallback)
    const cityPair = action.type === 'select' ? parseCityPairValue(desired) : undefined
    const targetName = cleanText(targetElement.accessibleName) ?? ''
    if (cityPair && (targetName.includes('起止城市') || targetName.includes('出发地'))) {
      const [departureCity, destinationCity] = cityPair
      return [
        ...buildCitySlotPrimitives('departure', departureCity, action.target.elementId),
        ...buildCitySlotPrimitives('destination', destinationCity, action.target.elementId),
      ]
    }

    // Plan C: Single city slot select with search fallback
    if (action.type === 'select' && (targetName.includes('出发地') || targetName.includes('目的地'))) {
      const slot: 'departure' | 'destination' = targetName.includes('出发地') ? 'departure' : 'destination'
      return buildCitySlotPrimitives(slot, desired, action.target.elementId)
    }

    // Plan D: Linked receipt picker ("关联申请单" trigger or open "选择单据" search input)
    if (action.type === 'select' && (targetName.includes('关联申请单') || targetName.includes('搜索单据'))) {
      let alreadyVisible = false
      let loadWaits = 0
      let resultWaits = 0
      let searched = false
      return [
        (obs) => (findReceiptSearchInput(obs) ? 'skip' : { type: 'click', target: action.target }),
        (obs) => {
          if (obs.state === 'loading' && loadWaits < 2) {
            loadWaits += 1
            return { waitMs: 300 }
          }
          if (findReceiptRowCheckbox(obs, desired)) {
            alreadyVisible = true
            return 'skip'
          }
          const searchInput = findReceiptSearchInput(obs)
          if (!searchInput) return undefined
          searched = true
          return { type: 'input', target: searchInput.handle, value: desired }
        },
        (obs) => {
          if (alreadyVisible || !searched) return 'skip'
          const searchIcon = findSearchIconButton(obs)
          if (searchIcon) return { type: 'click', target: searchIcon.handle }
          const searchInput = findReceiptSearchInput(obs)
          return searchInput ? { type: 'pressKey', target: searchInput.handle, key: 'Enter' } : 'skip'
        },
        (obs) => {
          const checkbox = findReceiptRowCheckbox(obs, desired)
          if (!checkbox) {
            if (resultWaits < 2) {
              resultWaits += 1
              return { waitMs: 300 }
            }
            return undefined
          }
          if (cleanText(checkbox.accessibleName)?.includes('已勾选')) return 'skip'
          return { type: 'click', target: checkbox.handle }
        },
        (obs) => {
          const confirmBtn = findModalConfirmButton(obs)
          return confirmBtn ? { type: 'click', target: confirmBtn.handle } : undefined
        },
      ]
    }

    // Plan E: Unified Maycur combobox select (AntD v3 select, mkbs-entity, fee-type-picker, and staff/dept transfer modals)
    if (action.type === 'select' && targetElement.role === 'combobox' && !targetElement.choices?.length) {
      let picked = false
      let isTransferModal = false
      let searched = false
      let waitAttempts = 0
      return [
        () => ({ type: 'click', target: action.target }),
        (obs) => {
          const transferSearch = findTransferSearchInput(obs)
          isTransferModal = Boolean(transferSearch)
          if (isTransferModal) {
            const isStaffModal = /员工姓名/.test(cleanText(transferSearch?.accessibleName) ?? '')
            const clearBtn = isStaffModal ? findClearButton(obs) : undefined
            if (clearBtn) return { type: 'click', target: clearBtn.handle }
          }
          return 'skip'
        },
        (obs) => {
          const direct = findChoiceOption(obs, desired, action.target.elementId)
          if (direct) {
            picked = true
            return { type: 'click', target: direct.handle }
          }
          const searchInput = findTransferSearchInput(obs) ?? findDropdownSearchInput(obs, action.target.elementId)
          if (searchInput) {
            searched = true
            return { type: 'input', target: searchInput.handle, value: desired }
          }
          return undefined
        },
        (obs) => {
          if (picked || !searched) return 'skip'
          if (isTransferModal) {
            const searchInput = findTransferSearchInput(obs)
            if (searchInput) return { type: 'pressKey', target: searchInput.handle, key: 'Enter' }
            const searchIcon = findSearchIconButton(obs)
            if (searchIcon) return { type: 'click', target: searchIcon.handle }
          }
          return 'skip'
        },
        (obs) => {
          if (picked) return 'skip'
          const option = findChoiceOption(obs, desired, action.target.elementId)
          if (!option) {
            if (waitAttempts < 3) {
              waitAttempts += 1
              return { waitMs: 500 }
            }
            return undefined
          }
          picked = true
          return { type: 'click', target: option.handle }
        },
        (obs) => {
          if (!isTransferModal) return 'skip'
          const confirmBtn = findModalConfirmButton(obs)
          return confirmBtn ? { type: 'click', target: confirmBtn.handle } : 'skip'
        },
      ]
    }

    return undefined
  },
}

export default maycurWebPageAdapter
