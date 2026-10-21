import type { HumanHandoff, HumanHandoffEntry } from '../../shared/runtime-protocol.js'

type HumanInteraction = {
  eventType: HumanHandoffEntry['eventType']
  target: EventTarget | null
}

export class HumanHandoffJournal {
  private readonly records = new Map<string, HumanInteraction>()

  constructor(private readonly describe: (target: EventTarget | null) => Omit<HumanHandoffEntry, 'eventType'>) {}

  record(event: HumanInteraction): void {
    const fact = this.describe(event.target)
    const key = JSON.stringify([fact.target.name ?? '', fact.target.role ?? ''])
    this.records.delete(key)
    this.records.set(key, event)
    while (this.records.size > 20) this.records.delete(this.records.keys().next().value!)
  }

  freeze(): HumanHandoff {
    return {
      entries: [...this.records.values()].map(({ eventType, target }) => ({ eventType, ...this.describe(target) })),
    }
  }

  clear(): void {
    this.records.clear()
  }
}
