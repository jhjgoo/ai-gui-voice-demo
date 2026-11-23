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

export type JournalTransactionIntegrity = 'complete-action-result-observation' | 'atomic-unknown-dispatch' | 'action-result-without-observation'

export type JournalUserModification = JournalUserChange & {
  appliedToTransactionSequence: number
}

export type JournalEntry =
  | ({ type: 'observation' } & JournalObservation & { sequence: number })
  | ({ type: 'action'; actionType: string; targetId?: string; targetName?: string; value?: string } & { sequence: number })
  | ({ type: 'action.result' } & JournalActionResult & { sequence: number })

export type JournalTransaction = {
  scope: WorkspaceScope
  reflection?: JournalReflection
  entries: JournalEntry[]
  integrity?: JournalTransactionIntegrity
  userModification?: JournalUserModification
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

export type JournalUserChange = {
  userTurnId: string
  text: string
  retiredGoalIds: string[]
}

export type RetiredGoalEvidence = {
  materialVersion: number
  goalIds: string[]
  userTurnId: string
  userText: string
}

export type ObjectBindingInput = {
  materialVersion: number
  goalId: string
  objectRef: string
  ownerIdentity: string
  ownerInstanceId?: string
  ownerContext?: string
  anchors: string[]
}

export type ObjectBindingEvidence = ObjectBindingInput & {
  documentId: string
  observationId: string
  pageRevision: number
  transactionSequence: number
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
  private pendingUserModification?: JournalUserChange
  private readonly transactions: JournalTransaction[] = []
  private readonly userChanges = new Map<string, JournalUserChange>()
  private readonly retiredGoalEvidence: RetiredGoalEvidence[] = []
  private readonly objectBindings = new Map<string, ObjectBindingEvidence>()
  private readonly objectBindingsHistory: ObjectBindingEvidence[] = []

  constructor(private readonly workspace: Pick<WorkspaceScope, 'workspaceId'>) {}

  startRun(scope: Omit<WorkspaceScope, 'workspaceId'>): void {
    if (this.taskId !== undefined && this.taskId !== scope.taskId) {
      this.transactions.length = 0
      this.currentCheckpoint = undefined
      this.taskBaseline = undefined
      this.sequence = 0
      this.userChanges.clear()
      this.pendingUserModification = undefined
      this.retiredGoalEvidence.length = 0
      this.objectBindings.clear()
      this.objectBindingsHistory.length = 0
    }
    this.taskId = scope.taskId
    this.currentRun = { workspaceId: this.workspace.workspaceId, ...scope }
    this.pendingAction = undefined
    this.pendingReflection = undefined
    this.pendingUserModification = undefined
    this.currentObservation = undefined
  }

  recordObservation(observation: JournalObservation | null): void {
    this.currentObservation = observation ? {
      documentId: observation.documentId,
      observationId: observation.observationId,
      pageRevision: observation.pageRevision,
      elementCount: observation.elementCount,
    } : undefined
    this.taskBaseline ??= this.currentObservation
    const entry: JournalEntry | undefined = this.currentObservation
      ? { type: 'observation', sequence: this.nextSequence(), ...this.currentObservation }
      : undefined
    if (!this.pendingAction || !this.currentRun) return
    if (entry) this.pendingAction.push(entry)
    const hasUnknownDispatch = this.pendingAction.some(item => item.type === 'action.result' && item.dispatch === 'unknown')
    const userModification = this.pendingUserModification
      ? { ...this.pendingUserModification, retiredGoalIds: [...this.pendingUserModification.retiredGoalIds], appliedToTransactionSequence: this.pendingAction[0]!.sequence }
      : undefined
    this.transactions.push({
      scope: this.currentRun,
      ...(this.pendingReflection ? { reflection: this.pendingReflection } : {}),
      entries: this.pendingAction,
      integrity: !entry ? 'action-result-without-observation'
        : hasUnknownDispatch ? 'atomic-unknown-dispatch' : 'complete-action-result-observation',
      ...(userModification ? { userModification } : {}),
    })
    this.pendingAction = undefined
    this.pendingReflection = undefined
    this.pendingUserModification = undefined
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

  recordUserChange(change: JournalUserChange): void {
    const recorded = {
      ...change,
      retiredGoalIds: [...new Set(change.retiredGoalIds)],
    }
    this.userChanges.set(change.userTurnId, recorded)
    this.pendingUserModification = recorded
  }

  userModifications(): JournalUserChange[] {
    return [...this.userChanges.values()].map(change => ({ ...change, retiredGoalIds: [...change.retiredGoalIds] }))
  }

  retireGoals(materialVersion: number, goalIds: string[], userTurnId: string): boolean {
    const change = this.userChanges.get(userTurnId)
    const unique = [...new Set(goalIds)]
    if (!change || !unique.length || unique.some(id => !change.retiredGoalIds.includes(id))) return false
    this.retiredGoalEvidence.push({ materialVersion, goalIds: unique, userTurnId, userText: change.text })
    return true
  }

  retiredGoals(): RetiredGoalEvidence[] {
    return this.retiredGoalEvidence.map(evidence => ({ ...evidence, goalIds: [...evidence.goalIds] }))
  }

  recordObjectBinding(input: ObjectBindingInput): boolean {
    if (!this.currentRun || !this.currentObservation) return false
    const anchors = [...new Set(input.anchors.map(value => value.trim()).filter(Boolean))]
    if (!input.goalId.trim() || !input.objectRef.trim() || !input.ownerIdentity.trim() || !anchors.length) return false
    const evidence: ObjectBindingEvidence = {
      ...input,
      goalId: input.goalId.trim(),
      objectRef: input.objectRef.trim(),
      ownerIdentity: input.ownerIdentity.trim(),
      ...(input.ownerContext?.trim() ? { ownerContext: input.ownerContext.trim() } : {}),
      anchors,
      documentId: this.currentObservation.documentId,
      observationId: this.currentObservation.observationId,
      pageRevision: this.currentObservation.pageRevision,
      transactionSequence: this.sequence,
    }
    this.objectBindings.set(evidence.goalId, evidence)
    this.objectBindingsHistory.push(evidence)
    return true
  }

  objectBinding(goalId: string): ObjectBindingEvidence | undefined {
    const evidence = this.objectBindings.get(goalId)
    return evidence ? { ...evidence, anchors: [...evidence.anchors] } : undefined
  }

  clearObjectBinding(goalId: string): void {
    this.objectBindings.delete(goalId)
  }

  objectBindingHistory(): ObjectBindingEvidence[] {
    return this.objectBindingsHistory.map(evidence => ({ ...evidence, anchors: [...evidence.anchors] }))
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
