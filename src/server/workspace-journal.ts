export type WorkspaceScope = {
  workspaceId: string
  taskId: string
  sessionId: string
}

export type JournalObservation = {
  documentId: string
  observationId: string
  pageRevision: number
  elementCount: number
}

export type JournalAction = {
  type: string
  targetId?: string
  targetName?: string
  value?: string
}

export type JournalActionResult = {
  status: string
  effect?: string
  failureCode?: string
  dispatch?: string
  duplicate?: boolean
  message?: string
  semanticIntent?: unknown
  semanticProgress?: 'changed' | 'unchanged' | 'unknown'
}

export type JournalReflection = {
  evaluationPreviousGoal: string
  memory: string
  nextGoal: string
}

export type JournalEntry =
  | ({ type: 'observation' } & JournalObservation & { sequence: number })
  | ({ type: 'action'; actionType: string; targetId?: string; targetName?: string; value?: string } & { sequence: number })
  | ({ type: 'action.result' } & JournalActionResult & { sequence: number })

export type JournalTransaction = {
  scope: WorkspaceScope
  reflection?: JournalReflection
  entries: JournalEntry[]
  pageDelta?: {
    added: Array<{ key: string; role?: string; name?: string; value?: unknown }>
    removed: Array<{ key: string; role?: string; name?: string }>
    changed: Array<{ key: string; before?: unknown; after?: unknown }>
  }
  progress?: 'changed' | 'unchanged' | 'unknown'
  semanticIntent?: unknown
  semanticProgress?: 'changed' | 'unchanged' | 'unknown'
  batchPolicy?: {
    actionCount: number
    executedCount: number
    attemptedCount?: number
    deferredCount: number
    boundary: string
    batchBoundary?: string
  }
}

export type ContextCheckpoint = {
  revision: number
  goal?: string
  confirmedState?: string
  completedActions: string[]
  blockedOrFailedActions?: string[]
  pendingWork?: string[]
  nextStep?: string
}

export class WorkspaceJournal {
  private sequence = 0
  private taskId?: string
  private currentRun?: WorkspaceScope
  private pendingAction?: JournalEntry[]
  private pendingReflection?: JournalReflection
  private currentObservation?: JournalObservation
  private taskBaseline?: JournalObservation
  private currentCheckpoint?: ContextCheckpoint
  private readonly transactions: JournalTransaction[] = []

  constructor(private readonly workspace: Pick<WorkspaceScope, 'workspaceId'>) {}

  startRun(scope: Omit<WorkspaceScope, 'workspaceId'>): void {
    if (this.taskId !== undefined && this.taskId !== scope.taskId) {
      this.transactions.length = 0
      this.currentCheckpoint = undefined
      this.taskBaseline = undefined
      this.sequence = 0
    }
    this.taskId = scope.taskId
    this.currentRun = { workspaceId: this.workspace.workspaceId, ...scope }
    this.pendingAction = undefined
    this.pendingReflection = undefined
    this.currentObservation = undefined
  }

  recordObservation(observation: JournalObservation): void {
    this.currentObservation = {
      documentId: observation.documentId,
      observationId: observation.observationId,
      pageRevision: observation.pageRevision,
      elementCount: observation.elementCount,
    }
    this.taskBaseline ??= this.currentObservation
    const entry: JournalEntry = { type: 'observation', sequence: this.nextSequence(), ...this.currentObservation }
    if (!this.pendingAction || !this.currentRun) return
    this.pendingAction.push(entry)
    this.transactions.push({
      scope: this.currentRun,
      ...(this.pendingReflection ? { reflection: this.pendingReflection } : {}),
      entries: this.pendingAction,
    })
    this.pendingAction = undefined
    this.pendingReflection = undefined
  }

  recordReflection(reflection: JournalReflection): void {
    this.pendingReflection = { ...reflection }
  }

  recordAction(action: JournalAction): void {
    this.recordActions([action])
  }

  recordActions(actions: JournalAction[]): void {
    this.pendingAction = actions.map((action) => ({
      type: 'action',
      sequence: this.nextSequence(),
      actionType: action.type,
      targetId: action.targetId,
      targetName: action.targetName,
      value: action.value,
    }))
  }

  recordActionResult(result: JournalActionResult): void {
    if (!this.pendingAction) return
    this.pendingAction.push({ type: 'action.result', sequence: this.nextSequence(), ...result })
  }

  recentTransactions(limit: number): JournalTransaction[] {
    return this.transactions.slice(Math.max(0, this.transactions.length - limit))
  }

  annotateLatestTransaction(annotation: Pick<JournalTransaction, 'pageDelta' | 'progress' | 'semanticIntent' | 'semanticProgress'>): void {
    const transaction = this.transactions.at(-1)
    if (transaction) Object.assign(transaction, annotation)
  }

  annotateLatestBatchPolicy(batchPolicy: NonNullable<JournalTransaction['batchPolicy']>): void {
    const transaction = this.transactions.at(-1)
    if (transaction) transaction.batchPolicy = { ...batchPolicy, batchBoundary: batchPolicy.batchBoundary ?? batchPolicy.boundary }
  }

  replaceCheckpoint(checkpoint: ContextCheckpoint): void {
    this.currentCheckpoint = checkpoint
  }

  checkpoint(): ContextCheckpoint | undefined {
    return this.currentCheckpoint
  }

  latestObservation(): JournalObservation | undefined {
    return this.currentObservation
  }

  baseline(): JournalObservation | undefined {
    return this.taskBaseline
  }

  canDispatchAction(): boolean {
    return Boolean(this.currentRun && this.currentObservation)
  }

  private nextSequence(): number {
    this.sequence += 1
    return this.sequence
  }
}
