export type RuntimeSession = {
  sessionId: string
  revision: number
  status: 'executing' | 'waiting_user' | 'ready_for_submit' | 'failed'
}

export class SessionCoordinator {
  private lastTakeoverRevision = -1
  private session: RuntimeSession

  constructor(session: RuntimeSession) {
    this.session = structuredClone(session)
  }

  snapshot(): RuntimeSession {
    return structuredClone(this.session)
  }

  takeover(pageRevision: number): RuntimeSession | null {
    if (pageRevision <= this.lastTakeoverRevision) return null
    this.lastTakeoverRevision = pageRevision
    return this.transition('waiting_user')
  }

  pause(): RuntimeSession {
    if (this.session.status !== 'executing') throw new Error('Session must be executing before pause')
    return this.transition('waiting_user')
  }

  resume(): RuntimeSession {
    if (this.session.status !== 'waiting_user') throw new Error('Session must be waiting_user before resume')
    return this.transition('executing')
  }

  finishResume(): RuntimeSession {
    if (this.session.status !== 'executing') throw new Error('Session must be executing before resume observation completes')
    return this.transition('waiting_user')
  }

  private transition(status: RuntimeSession['status']): RuntimeSession {
    this.session.revision += 1
    this.session.status = status
    return this.snapshot()
  }
}
