import { createPageRuntime } from '../../../src/web/sdk-runtime/PageRuntime.js'
import { UserTakeoverDetector } from '../../../src/web/sdk-runtime/UserTakeoverDetector.js'

export type CalendarShape = 'portal' | 'dual' | 'inline' | 'dialog'
export type CalendarLanguage = 'en' | 'zh'
export type CalendarOptions = { shape: CalendarShape; language: CalendarLanguage }

const words = {
  en: { start: 'Arrival', end: 'Departure', previous: 'Earlier', next: 'Later', close: 'Dismiss', open: 'Reopen', edit: 'Change arrival', lookup: 'Search choices', help: 'Guidance', grid: 'Available choices', heading: 'Selection period' },
  zh: { start: '借用起日', end: '归还日期', previous: '往前', next: '往后', close: '收起', open: '重新展开', edit: '调整起日', lookup: '筛选选项', help: '操作说明', grid: '可用选项', heading: '选择区间' },
}

export const labelsFor = (language: CalendarLanguage) => words[language]
const iso = (value: Date) => value.toISOString().slice(0, 10)

export function mountCalendar(options: CalendarOptions) {
  const labels = labelsFor(options.language)
  document.body.innerHTML = `
    <style>
      body { margin: 16px; font-family: sans-serif; }
      fieldset { display: grid; grid-template-columns: repeat(12, 60px); gap: 2px; padding: 4px; }
      fieldset input { width: 48px; height: 18px; }
      [data-calendar-boundary] { background: white; border: 1px solid; padding: 8px; width: max-content; }
      [data-calendar-boundary] input { width: 140px; }
      [data-panels] { display: flex; gap: 12px; }
      [role=row] { display: flex; }
      [role=gridcell] { width: 40px; height: 28px; border: 1px solid #ccc; }
      [role=gridcell][aria-disabled] { opacity: .5; }
      [data-calendar-boundary] h2 { margin: 4px; }
    </style>
    <h1>${options.language === 'en' ? 'Equipment allocation' : '设施预订'}</h1>
    <fieldset><legend>Section A</legend></fieldset><fieldset><legend>Section B</legend></fieldset>
    <input id="range-start" aria-label="${labels.start}" readonly>
    <input id="range-end" aria-label="${labels.end}" readonly>
    <input id="unrelated-date" aria-label="Existing record" value="2024-02-03" readonly>
    <button id="reopen" type="button">${labels.open}</button><div id="calendar-host"></div>`
  for (const [sectionIndex, section] of [...document.querySelectorAll('fieldset')].entries()) {
    for (let fieldIndex = 0; fieldIndex < 60; fieldIndex += 1) {
      const field = document.createElement('input')
      field.setAttribute('aria-label', `Background ${sectionIndex}-${fieldIndex}`)
      section.append(field)
    }
  }
  let month = 10
  let endpoint: 'start' | 'end' = 'start'
  let generation = 0
  const events: Array<{ kind: string; value: string; generation: number }> = []
  const field = (name: 'start' | 'end') => document.querySelector<HTMLInputElement>(`#range-${name}`)!
  const record = (kind: string, value: string) => events.push({ kind, value, generation })
  const select = (value: string) => {
    field(endpoint).value = value
    record(endpoint, value)
    endpoint = 'end'
    render()
  }
  const button = (name: string, action: () => void) => {
    const result = document.createElement('button')
    result.type = 'button'
    result.textContent = name
    result.dataset.expectedTarget = name
    result.onclick = action
    return result
  }
  const host = document.getElementById('calendar-host')!
  const close = () => {
    record('close', '')
    host.replaceChildren()
  }
  function render() {
    generation += 1
    host.replaceChildren()
    const boundary = document.createElement(options.shape === 'dialog' ? 'dialog' : 'div')
    boundary.dataset.calendarBoundary = ''
    boundary.className = options.language === 'en' ? 'allocation-surface' : 'neutral-choice-surface'
    if (options.shape === 'portal' || options.shape === 'dual') boundary.style.cssText = 'position:absolute;top:390px;left:20px'
    const heading = document.createElement('h2')
    heading.textContent = `${labels.heading} ${iso(new Date(Date.UTC(2026, month, 1))).slice(0, 7)}`
    boundary.append(heading)
    const activeEndpoint = document.createElement('p')
    activeEndpoint.textContent = `${endpoint === 'start' ? labels.start : labels.end}: ${field(endpoint).value || '—'}`
    boundary.append(activeEndpoint)
    const controls = document.createElement('div')
    const lookup = document.createElement('input')
    lookup.setAttribute('aria-label', labels.lookup)
    lookup.dataset.expectedTarget = labels.lookup
    const link = document.createElement('a')
    link.href = '#guidance'
    link.textContent = labels.help
    link.dataset.expectedTarget = labels.help
    link.onclick = event => event.preventDefault()
    controls.append(
      lookup, link,
      button(labels.previous, () => { month -= 1; record('navigate', String(month + 1)); render() }),
      button(labels.next, () => { month += 1; record('navigate', String(month + 1)); render() }),
      button(labels.edit, () => { endpoint = 'start'; record('edit', 'start'); render() }),
      button(labels.close, close),
    )
    const panels = document.createElement('div')
    panels.dataset.panels = ''
    for (let panelIndex = 0; panelIndex < (options.shape === 'dual' ? 2 : 1); panelIndex += 1) {
      const grid = document.createElement('div')
      grid.setAttribute('role', 'grid')
      const name = `${labels.grid} ${panelIndex + 1}`
      grid.setAttribute('aria-label', name)
      grid.dataset.expectedTarget = name
      grid.onkeydown = event => { if (event.key === 'ArrowRight') record('keyboard', name) }
      const first = new Date(Date.UTC(2026, month + panelIndex, 1))
      const offset = first.getUTCDay()
      for (let week = 0; week < 6; week += 1) {
        const row = document.createElement('div')
        row.setAttribute('role', 'row')
        for (let weekday = 0; weekday < 7; weekday += 1) {
          const date = new Date(Date.UTC(2026, month + panelIndex, 1 - offset + week * 7 + weekday))
          const value = iso(date)
          const cell = document.createElement('div')
          cell.setAttribute('role', 'gridcell')
          const cellName = `${panelIndex + 1} / ${value}`
          cell.setAttribute('aria-label', cellName)
          cell.textContent = String(date.getUTCDate())
          cell.dataset.date = value
          cell.dataset.panel = String(panelIndex + 1)
          if (week === 0 && weekday === 4) cell.setAttribute('aria-disabled', 'true')
          else {
            cell.dataset.expectedTarget = cellName
            cell.onclick = () => select(value)
          }
          row.append(cell)
        }
        grid.append(row)
      }
      if (options.shape === 'inline') {
        grid.prepend(heading, activeEndpoint, controls)
      }
      panels.append(grid)
    }
    if (options.shape !== 'inline') boundary.append(controls)
    boundary.append(panels)
    host.append(boundary)
    if (boundary instanceof HTMLDialogElement) boundary.show()
    lookup.focus()
  }
  document.getElementById('reopen')!.onclick = () => { record('open', ''); render() }
  render()
  return { events, close, reopen: render }
}

export const readCalendarOracle = () => {
  const visible = (element: HTMLElement) => element.checkVisibility({ checkVisibilityCSS: true })
  const boundary = document.querySelector<HTMLElement>('[data-calendar-boundary]')
  return {
    targets: [...document.querySelectorAll<HTMLElement>('[data-expected-target]')]
      .filter(visible).map(element => element.dataset.expectedTarget!).sort(),
    dates: [...document.querySelectorAll<HTMLElement>('[data-date]')].filter(visible).map(element => ({
      name: element.getAttribute('aria-label')!, value: element.dataset.date!,
      disabled: element.getAttribute('aria-disabled') === 'true',
    })),
    headings: [...(boundary?.querySelectorAll('h2') ?? [])].map(element => element.textContent ?? ''),
    fields: {
      start: document.querySelector<HTMLInputElement>('#range-start')?.value ?? '',
      end: document.querySelector<HTMLInputElement>('#range-end')?.value ?? '',
      unrelated: document.querySelector<HTMLInputElement>('#unrelated-date')?.value ?? '',
    },
    background: document.querySelectorAll('fieldset input').length,
  }
}

export async function mountAntd() {
  const [{ createElement, useState }, { createRoot }, { DatePicker }, { default: dayjs }] = await Promise.all([
    import('react'), import('react-dom/client'), import('antd'), import('dayjs'),
  ])
  document.getElementById('calendar-host')!.replaceChildren()
  const host = document.createElement('div')
  document.body.append(host)
  function Picker() {
    const [value, setValue] = useState<ReturnType<typeof dayjs> | null>(null)
    return createElement(DatePicker<ReturnType<typeof dayjs>>, {
      'aria-label': 'Installed component date',
      value,
      defaultPickerValue: dayjs('2026-11-01'),
      open: true,
      onChange: date => {
        setValue(date)
        document.querySelector<HTMLInputElement>('#range-start')!.value = date?.format('YYYY-MM-DD') ?? ''
      },
    })
  }
  createRoot(host).render(createElement(Picker))
}

export async function createFixtureRuntime() {
  let runtime: Awaited<ReturnType<typeof createPageRuntime>>
  const detector = new UserTakeoverDetector(document, event => runtime.invalidateForUserTakeover(event.target))
  runtime = await createPageRuntime(document, action => detector.withAiAction(action))
  detector.start()
  return runtime
}
